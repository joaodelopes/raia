"""Traça o rio Sever e as ribeiras a partir do relevo real (Copernicus DEM).

Uso: python3 tools/rivers.py  ->  public/data/rios.json
Enche as depressões (priority-flood), calcula a direção de escoamento D8 e a
área drenada; as linhas de água são as células com área acima de um limiar.
`tools/mapas.py` usa as mesmas contas para os outros mapas da campanha.
"""
import heapq, json, math, os
import numpy as np

NB = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
MIN_AREA = 2.5e6  # 2,5 km²: ribeiras com água visível no inverno

def drain(H, cw, ch, inflow=None):
    """Relevo cheio, direção de escoamento e área drenada (m²). `inflow`: o que já entra em cada célula vindo de fora."""
    n, w = H.shape
    cell_area = cw * ch
    DIST = [math.hypot(dr * ch, dc * cw) for dr, dc in NB]
    # 1) Priority-flood com epsilon: tudo escoa para o bordo.
    F = H.copy()
    seen = np.zeros((n, w), bool)
    pq = []
    for r in range(n):
        for c in (0, w - 1):
            heapq.heappush(pq, (F[r, c], r, c)); seen[r, c] = True
    for c in range(1, w - 1):
        for r in (0, n - 1):
            heapq.heappush(pq, (F[r, c], r, c)); seen[r, c] = True
    order = []
    while pq:
        h, r, c = heapq.heappop(pq)
        order.append((r, c))
        for dr, dc in NB:
            rr, cc = r + dr, c + dc
            if 0 <= rr < n and 0 <= cc < w and not seen[rr, cc]:
                seen[rr, cc] = True
                F[rr, cc] = max(F[rr, cc], h + 1e-3)
                heapq.heappush(pq, (F[rr, cc], rr, cc))

    # 2) Direção D8 (maior descida) sobre o relevo cheio.
    down = np.full((n, w, 2), -1, np.int32)
    for r in range(n):
        for c in range(w):
            best, bi = 0.0, -1
            for k, (dr, dc) in enumerate(NB):
                rr, cc = r + dr, c + dc
                if 0 <= rr < n and 0 <= cc < w:
                    s = (F[r, c] - F[rr, cc]) / DIST[k]
                    if s > best: best, bi = s, k
            if bi >= 0:
                down[r, c] = (r + NB[bi][0], c + NB[bi][1])

    # 3) Área drenada: das células mais altas para as mais baixas.
    acc = np.ones((n, w)) * cell_area
    if inflow is not None: acc += inflow
    for r, c in reversed(order):
        rr, cc = down[r, c]
        if rr >= 0: acc[rr, cc] += acc[r, c]
    return F, down, acc

def trace(H, meta, inflow=None):
    """Linhas de água de um relevo quadrado: [[x, z, nível, largura], …]."""
    n = meta['n']
    F, down, acc = drain(H, meta['widthM'] / (n - 1), meta['depthM'] / (n - 1), inflow)
    stream = acc >= MIN_AREA
    print('células de linha de água:', int(stream.sum()), 'área máx km²:', acc.max() / 1e6)

    def world(r, c):
        return ((c / (n - 1) - 0.5) * meta['widthM'], (0.5 - r / (n - 1)) * meta['depthM'])

    # Fontes: células de linha de água sem montante que também o seja.
    has_up = np.zeros((n, n), bool)
    for r in range(n):
        for c in range(n):
            if stream[r, c]:
                rr, cc = down[r, c]
                if rr >= 0: has_up[rr, cc] = True
    sources = [(r, c) for r in range(n) for c in range(n) if stream[r, c] and not has_up[r, c]]
    sources.sort(key=lambda rc: -acc[rc])  # irrelevante, só para determinismo

    visited = np.zeros((n, n), bool)
    lines = []
    # Traça das fontes mais altas para baixo; pára ao juntar-se a uma linha já traçada.
    for r, c in sorted(sources, key=lambda rc: -F[rc]):
        pts = []
        while True:
            pts.append((r, c))
            if visited[r, c]: break
            visited[r, c] = True
            rr, cc = down[r, c]
            if rr < 0: break
            r, c = rr, cc
        if len(pts) >= 3:
            lines.append(pts)

    def chaikin(p, it=2):
        for _ in range(it):
            q = [p[0]]
            for a, b in zip(p[:-1], p[1:]):
                q.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1], 0.75 * a[2] + 0.25 * b[2], 0.75 * a[3] + 0.25 * b[3]))
                q.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1], 0.25 * a[2] + 0.25 * b[2] + 0.5 * b[2], 0.25 * a[3] + 0.75 * b[3]))
            q.append(p[-1])
            p = q
        return p

    out = []
    for pts in lines:
        p = []
        for r, c in pts:
            x, z = world(r, c)
            area = acc[r, c] / 1e6
            # Nível da água: relevo cheio (desce sempre), largura pela área drenada (exagerada para se ver).
            width = min(26.0, 5.0 + 2.6 * math.sqrt(area))
            p.append((x, z, float(F[r, c] - meta['minH']), width))
        p = chaikin(p, 2)
        # O nível nunca sobe para jusante.
        lv = []
        m = 1e9
        for x, z, y, w in p:
            m = min(m, y); lv.append([round(x, 1), round(z, 1), round(m, 2), round(w, 1)])
        out.append(lv)
    print('linhas:', len(out), 'pontos:', sum(len(l) for l in out))
    return out

if __name__ == '__main__':
    D = os.path.join(os.path.dirname(__file__), '..', 'public', 'data')
    meta = json.load(open(os.path.join(D, 'terrain.json')))
    H = np.fromfile(os.path.join(D, 'terrain.f32'), dtype=np.float32).reshape(meta['n'], meta['n']).astype(np.float64)
    json.dump({'minArea': MIN_AREA, 'lines': trace(H, meta)}, open(os.path.join(D, 'rios.json'), 'w'), separators=(',', ':'))
