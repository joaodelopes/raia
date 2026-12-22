"""O mapa da raia que se vê ao escolher um capítulo da campanha: relevo sombreado, rios e fronteira.

Uso: python3 tools/mapa_raia.py <pasta com os n3?w00?.tif do Copernicus e ne_borders.json>  ->  public/ui/raia.webp
Fronteira: Natural Earth 1:10m (domínio público, ne_10m_admin_0_boundary_lines_land).
"""
import json, math, os, sys
import numpy as np
import tifffile
from PIL import Image, ImageDraw, ImageFilter
from rivers import drain

LON0, LON1, LAT0, LAT1 = -7.98, -6.58, 38.80, 39.50  # mais largo do que RAIA_MAP (src/game/lobby.ts), com o mesmo centro e a mesma altura
H = 1000
K = math.cos(math.radians((LAT0 + LAT1) / 2))
W = round(H * (LON1 - LON0) * K / (LAT1 - LAT0))


def main():
    folder = sys.argv[1]
    t = lambda f: tifffile.imread(os.path.join(folder, f)).astype(np.float32)
    a = np.vstack([np.hstack([t('n39w008.tif'), t('n39w007.tif')]), np.hstack([t('n38w008.tif'), t('n38w007.tif')])])
    h, w = a.shape[0] / 2, a.shape[1] / 2
    box = a[int((40 - LAT1) * h):int((40 - LAT0) * h), int((LON0 + 8) * w):int((LON1 + 8) * w)]
    z = np.asarray(Image.fromarray(box, mode='F').resize((W, H), Image.LANCZOS))
    m = (LAT1 - LAT0) * 111320 / H
    gy, gx = np.gradient(z, m)
    shade = np.clip(1 + (gx - gy) * -2.6, 0.62, 1.32)
    u = np.clip((z - 160) / 640, 0, 1)
    stops = [(0, (146, 178, 98)), (0.12, (178, 190, 108)), (0.3, (212, 192, 120)), (0.6, (196, 152, 100)), (1, (222, 208, 186))]
    rgb = np.stack([np.interp(u, [s[0] for s in stops], [s[1][k] for s in stops]) for k in range(3)], -1) * shade[..., None]

    # Rios: as células que drenam muita terra.
    q = 3
    small = z[:H // q * q, :W // q * q].reshape(H // q, q, W // q, q).min(axis=(1, 3)).astype(np.float64)
    _, down, acc = drain(small, m * q, m * q)
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).resize((W * 2, H * 2), Image.BICUBIC)
    dr = ImageDraw.Draw(im)
    for r in range(small.shape[0]):
        for c in range(small.shape[1]):
            rr, cc = down[r, c]
            if rr >= 0 and acc[r, c] > 45e6:
                e = min(9, 2 + 0.17 * math.sqrt(acc[r, c] / 1e6))
                dr.line([((c + .5) * q * 2, (r + .5) * q * 2), ((cc + .5) * q * 2, (rr + .5) * q * 2)], fill=(74, 132, 176), width=round(e))

    # Do outro lado da raia, a terra fica mais apagada; por cima da linha, um traço vermelho.
    P = lambda p: ((p[0] - LON0) / (LON1 - LON0) * W * 2, (LAT1 - p[1]) / (LAT1 - LAT0) * H * 2)
    line = []
    for f in json.load(open(os.path.join(folder, 'ne_borders.json')))['features']:
        if {f['properties'].get('ADM0_LEFT'), f['properties'].get('ADM0_RIGHT')} != {'Portugal', 'Spain'}: continue
        g = f['geometry']
        for part in g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]:
            seg = [c for c in part if LAT0 - 0.25 < c[1] < LAT1 + 0.25 and -7.7 < c[0] < -6.75]
            if seg: line.append(seg if seg[0][1] < seg[-1][1] or seg[0][1] < 38.7 else seg[::-1])
    line.sort(key=lambda s: min(c[1] for c in s))  # de sul para norte
    pts = [P(c) for s in line for c in s]
    mask = Image.new('L', im.size, 0)
    ImageDraw.Draw(mask).polygon(pts + [(W * 2 + 400, pts[-1][1]), (W * 2 + 400, pts[0][1])], fill=255)
    dull = Image.blend(im, Image.new('RGB', im.size, (188, 120, 84)), 0.34)
    im = Image.composite(dull, im, mask.filter(ImageFilter.GaussianBlur(5)))
    dr = ImageDraw.Draw(im)
    dr.line(pts, fill=(255, 238, 200), width=11, joint='curve')
    d = 0
    for p, r in zip(pts, pts[1:]):
        n = max(1, int(math.dist(p, r)))
        for i in range(n):
            if (d + i) % 34 < 20:
                x, y = p[0] + (r[0] - p[0]) * i / n, p[1] + (r[1] - p[1]) * i / n
                dr.ellipse([x - 3, y - 3, x + 3, y + 3], fill=(186, 48, 34))
        d += n
    im.resize((W, H), Image.LANCZOS).save(os.path.join(os.path.dirname(__file__), '..', 'public', 'ui', 'raia.webp'), quality=82)
    print(W, H)


main()
