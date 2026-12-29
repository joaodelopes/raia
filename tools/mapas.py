"""Relevo e rios dos mapas da campanha: Castelo de Vide, Campo Maior e Elvas (Copernicus DEM GLO-30).

Uso: python3 tools/mapas.py <pasta com n38w008.tif e n39w008.tif> [id …]  ->  public/data/mapa_<id>.json
Cada ficheiro traz os limites, as alturas (centímetros acima do ponto mais baixo, em diferenças de 16 bits,
base64) e as linhas de água. O mapa de Marvão continua em terrain.f32 e rios.json (tools/dem.py e rivers.py).
"""
import base64, json, math, os, sys
import numpy as np
from PIL import Image
from rivers import drain, trace

N = 512
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'data')
SOURCE = 'Copernicus DEM GLO-30 (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA'
# lon0, lon1, lat0, lat1
MAPS = {
    'vide': (-7.530, -7.365, 39.372, 39.460),
    'campomaior': (-7.190, -7.027, 38.985, 39.092),
    'elvas': (-7.295, -7.119, 38.835, 38.925),
}
TOWNS = {'vide': (-7.4565, 39.4165), 'campomaior': (-7.0715, 39.0125), 'elvas': (-7.1636, 38.8805)}
# Bacias a montante, em grosso, para os rios que já entram grandes no mapa (Caia, Xévora, Sever).
WIDE, STEP = (-7.75, -7.0, 38.75, 39.5), 4


def tiles(folder):
    """As duas quadrículas de 1°, empilhadas: linha 0 = 40° N, coluna 0 = 8° O."""
    import tifffile
    return np.vstack([tifffile.imread(os.path.join(folder, f)).astype(np.float32) for f in ('n39w008.tif', 'n38w008.tif')])


def cut(a, box):
    lon0, lon1, lat0, lat1 = box
    h, w = a.shape[0] / 2, a.shape[1]
    r = lambda lat: int(round((40 - lat) * h))
    c = lambda lon: int(round((lon + 8) * w))
    return a[r(lat1):r(lat0), c(lon0):c(lon1)]


def metres(box):
    lon0, lon1, lat0, lat1 = box
    return (lon1 - lon0) * 111320.0 * math.cos(math.radians((lat0 + lat1) / 2)), (lat1 - lat0) * 111320.0


def upstream(a):
    """Área drenada numa zona grande, para saber quanta água já traz cada rio ao entrar num mapa."""
    big = cut(a, WIDE)
    h, w = big.shape[0] // STEP, big.shape[1] // STEP
    H = big[:h * STEP, :w * STEP].reshape(h, STEP, w, STEP).min(axis=(1, 3)).astype(np.float64)
    W, D = metres(WIDE)
    _, down, acc = drain(H, W / w, D / h)
    return down, acc


def inflow(box, H, down, acc):
    """O que entra pela beira do mapa: em cada sítio por onde passa um rio de fora para dentro, a área que ele já drenou."""
    lon0, lon1, lat0, lat1 = WIDE
    h, w = acc.shape
    out = np.zeros((N, N))
    at = lambda r, c: ((c + 0.5) / w * (lon1 - lon0) + lon0, lat1 - (r + 0.5) / h * (lat1 - lat0))
    inside = lambda p: box[0] < p[0] < box[1] and box[2] < p[1] < box[3]
    for r in range(h):
        for c in range(w):
            rr, cc = down[r, c]
            if rr < 0 or acc[r, c] < 6e6 or inside(at(r, c)) or not inside(at(rr, cc)): continue
            lon, lat = at(rr, cc)
            i, j = round((box[3] - lat) / (box[3] - box[2]) * (N - 1)), round((lon - box[0]) / (box[1] - box[0]) * (N - 1))
            # A célula da beira mais baixa ali ao pé.
            edge = [(q, 0) for q in range(N)] + [(q, N - 1) for q in range(N)] + [(0, q) for q in range(N)] + [(N - 1, q) for q in range(N)]
            near = [e for e in edge if abs(e[0] - i) < 16 and abs(e[1] - j) < 16]
            if near:
                e = min(near, key=lambda e: H[e])
                out[e] = max(out[e], acc[r, c])
                print('entra um rio com', round(acc[r, c] / 1e6), 'km² em', round(lon, 3), round(lat, 3))
    return out


def dry(H, box):
    """Tira as barragens de agora: onde a água é um plano perfeito, volta a haver um vale com o rio ao fundo."""
    W, D = metres(box)
    cw, ch = W / (N - 1), D / (N - 1)
    flat = np.zeros((N, N), bool)
    same = lambda dr, dc: np.abs(H - np.roll(H, (dr, dc), (0, 1))) < 0.12
    flat[2:-2, 2:-2] = (same(0, 1) & same(1, 0) & same(0, -1) & same(-1, 0))[2:-2, 2:-2]
    left, lakes = set(zip(*np.nonzero(flat))), []
    while left:
        todo, lake = [left.pop()], []
        while todo:
            p = todo.pop(); lake.append(p)
            for q in ((p[0] + 1, p[1]), (p[0] - 1, p[1]), (p[0], p[1] + 1), (p[0], p[1] - 1)):
                if q in left: left.remove(q); todo.append(q)
        if len(lake) * cw * ch > 4e5: lakes.append(lake)
    for lake in lakes:
        level = float(np.median([H[p] for p in lake]))
        # As margens também ficam ao nível da água: junta-se tudo o que está à mesma cota.
        wet, todo = set(lake), list(lake)
        while todo:
            r, c = todo.pop()
            for q in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
                if q not in wet and 0 <= q[0] < N and 0 <= q[1] < N and H[q] < level + 0.4 and H[q] > level - 1: wet.add(q); todo.append(q)
        # O paredão: a passagem mais baixa e curta para terreno bem mais fundo.
        import heapq
        pq, dist, back = [(0.0, p) for p in wet], {p: 0.0 for p in wet}, {}
        heapq.heapify(pq); out = None
        while pq:
            d, p = heapq.heappop(pq)
            if d > dist[p]: continue
            if H[p] < level - 14: out = p; break
            for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                q = (p[0] + dr, p[1] + dc)
                if not (0 <= q[0] < N and 0 <= q[1] < N) or q in wet: continue
                e = d + math.hypot(dr * ch, dc * cw) + max(0, H[q] - level) * 40
                if e < dist.get(q, 1e18): dist[q] = e; back[q] = p; heapq.heappush(pq, (e, q))
        if out is None: continue
        foot, way = float(H[out]), [out]
        while way[-1] in back: way.append(back[way[-1]])
        print('barragem:', round(len(wet) * cw * ch / 1e6, 1), 'km², água a', round(level, 1), 'e rio cá em baixo a', round(foot, 1))
        # Distância pelo vale até ao paredão, e à margem.
        def spread(start, inside):
            pq, d = [(0.0, p) for p in start], {p: 0.0 for p in start}
            heapq.heapify(pq)
            while pq:
                e, p = heapq.heappop(pq)
                if e > d[p]: continue
                for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                    q = (p[0] + dr, p[1] + dc)
                    if q not in inside: continue
                    f = e + math.hypot(dr * ch, dc * cw)
                    if f < d.get(q, 1e18): d[q] = f; heapq.heappush(pq, (f, q))
            return d
        down = spread([way[-1]], wet)
        shore = spread([p for p in wet if any((p[0] + a, p[1] + b) not in wet for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)))], wet)
        far = max(down.values())
        # Ondas suaves no fundo do vale, para o rio serpentear em vez de seguir a direito.
        rng = np.random.default_rng(7)
        wave = lambda m: np.asarray(Image.fromarray(rng.standard_normal((int(D / m) + 2, int(W / m) + 2)).astype(np.float32), mode='F').resize((N, N), Image.BICUBIC))
        wavy = wave(420) * 1.5 + wave(170) * 0.7
        for p in wet:
            bed = foot + 1.5 + (level - foot - 1.5) * min(1, down.get(p, far) / far)
            H[p] = bed + (level - bed) * (1 - min(1, shore.get(p, 0) / 260)) ** 1.5 + wavy[p] * min(1, shore.get(p, 0) / 200)
        for k, p in enumerate(way):
            for a in (-1, 0, 1):
                for b in (-1, 0, 1):
                    q = (p[0] + a, p[1] + b)
                    if q not in wet and 0 <= q[0] < N and 0 <= q[1] < N: H[q] = min(H[q], foot + 1.5 * k / len(way) + (1.5 if a or b else 0))
    return H


def soften(H, box, lon, lat, reach=1100):
    """O relevo vem de radar e traz os telhados das vilas de agora: alisa-se um pouco o chão onde se vai construir."""
    W, D = metres(box)
    x = (np.arange(N) / (N - 1) - 0.5) * W - ((lon - box[0]) / (box[1] - box[0]) - 0.5) * W
    z = (0.5 - np.arange(N) / (N - 1)) * D - ((lat - box[2]) / (box[3] - box[2]) - 0.5) * D
    d = np.hypot(*np.meshgrid(x, z))
    k = np.clip((reach - d) / 300, 0, 1)
    for _ in range(2):
        p = np.pad(H, 1, mode='edge')
        m = (4 * H + 2 * (p[1:-1, :-2] + p[1:-1, 2:] + p[:-2, 1:-1] + p[2:, 1:-1]) + p[:-2, :-2] + p[:-2, 2:] + p[2:, :-2] + p[2:, 2:]) / 16
        H = H + (m - H) * k
    return H


def main():
    a = tiles(sys.argv[1])
    down, acc = upstream(a)
    for name in sys.argv[2:] or MAPS:
        box = MAPS[name]
        H = np.asarray(Image.fromarray(cut(a, box), mode='F').resize((N, N), Image.BICUBIC), dtype=np.float32).copy()
        H = soften(dry(H, box), box, *TOWNS[name]).astype(np.float32)
        W, D = metres(box)
        low = float(H.min())
        cm = np.round((H - low) * 100).astype(np.int64)
        H = low + cm / 100
        meta = dict(n=N, widthM=round(W, 2), depthM=round(D, 2), minH=low, maxH=float(H.max()), lat0=box[2], lat1=box[3], lon0=box[0], lon1=box[1], source=SOURCE)
        print(name, meta)
        lines = trace(H, meta, inflow(box, H, down, acc))
        flat = cm.ravel()
        diff = np.diff(flat, prepend=0).astype('<i2')  # diferenças pequenas: o ficheiro comprime-se muito melhor
        json.dump({'meta': meta, 'heights': base64.b64encode(diff.tobytes()).decode(), 'lines': lines},
                  open(os.path.join(OUT, f'mapa_{name}.json'), 'w'), separators=(',', ':'))


if __name__ == '__main__':
    main()
