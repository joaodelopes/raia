"""Árvores de desenho animado: copas em bolas de folhagem maciças (sem folhas recortadas), cada bola
clara e amarelada em cima e funda e azulada em baixo, com tufos soltos a picar a silhueta, e troncos
grossos de pé alargado. As cinco espécies da Raia continuam a reconhecer-se: o sobreiro largo com o
tronco cor de tijolo (cortiça tirada), a azinheira redonda e escura, a oliveira prateada e torcida, o
castanheiro alto em andares e o freixo esguio das ribeiras.

Escreve os mesmos ficheiros que arvores.py (RAI2: arv_<espécie>[_m|_l].bin) e a textura copa.jpg.
O brilho e a sombra vão na cor dos vértices; a textura só dá o desenho das folhas.

Correr: ~/bpyenv/bin/python tools/blender/copas.py
"""
import os, math, random, struct
import numpy as np
import bpy  # noqa: F401
import bmesh
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter
from arvores import OUT, tube, ambient

# bolas: (x, y, z, rx, ry, rz); cores: fundo, meio, luz; tronco: altura, raio, desvio
SPECIES = {
    'sobreiro': dict(trunk=(2.6, 0.44, 0.35), bark=(0.62, 0.52, 0.42), stripped=2.0, tufts=70, seed=11, uv=2.4,
                     cols=((0.13, 0.33, 0.14), (0.36, 0.60, 0.15), (0.72, 0.86, 0.28)),
                     puffs=[(0, 4.5, 0, 2.3, 1.55, 2.2), (2.2, 4.0, 0.5, 1.7, 1.15, 1.6), (0.5, 3.9, 2.2, 1.65, 1.1, 1.6),
                            (-2.1, 4.15, 0.9, 1.75, 1.2, 1.6), (-0.9, 3.95, -2.0, 1.7, 1.15, 1.6), (1.4, 4.2, -1.6, 1.5, 1.1, 1.5), (0.3, 5.6, 0.2, 1.45, 1.0, 1.4)]),
    'azinheira': dict(trunk=(2.0, 0.38, 0.2), bark=(0.5, 0.43, 0.36), stripped=0, tufts=60, seed=23, uv=2.2,
                      cols=((0.10, 0.27, 0.16), (0.24, 0.47, 0.18), (0.54, 0.72, 0.30)),
                      puffs=[(0, 3.7, 0, 2.0, 1.9, 2.0), (1.5, 3.1, 0.4, 1.4, 1.3, 1.4), (-0.4, 3.0, 1.5, 1.4, 1.25, 1.35),
                             (-1.5, 3.3, -0.4, 1.4, 1.35, 1.4), (0.3, 3.1, -1.5, 1.4, 1.3, 1.35), (0.2, 5.0, 0.1, 1.3, 1.1, 1.3)]),
    'oliveira': dict(trunk=(1.35, 0.4, 0.3), bark=(0.6, 0.54, 0.45), stripped=0, tufts=44, seed=5, uv=1.8,
                     cols=((0.24, 0.38, 0.24), (0.47, 0.61, 0.35), (0.80, 0.88, 0.58)),
                     puffs=[(0.1, 2.75, 0, 1.3, 1.0, 1.25), (1.2, 2.3, 0.3, 0.95, 0.75, 0.9), (-1.05, 2.35, 0.55, 1.0, 0.8, 0.95), (-0.2, 2.25, -1.1, 1.0, 0.75, 0.95)]),
    'castanheiro': dict(trunk=(3.4, 0.5, 0.25), bark=(0.52, 0.4, 0.3), stripped=0, tufts=90, seed=31, uv=2.6,
                        cols=((0.14, 0.38, 0.12), (0.42, 0.68, 0.14), (0.80, 0.92, 0.30)),
                        puffs=[(0, 6.3, 0, 2.7, 2.4, 2.7), (2.3, 5.2, 0.4, 1.8, 1.45, 1.7), (0.4, 5.0, 2.3, 1.8, 1.4, 1.75), (-2.2, 5.3, 0.7, 1.8, 1.5, 1.75),
                               (-0.9, 5.0, -2.2, 1.8, 1.4, 1.7), (1.5, 5.5, -1.7, 1.6, 1.4, 1.6), (0.9, 7.8, 0.5, 1.7, 1.35, 1.6), (-0.8, 8.4, -0.3, 1.5, 1.3, 1.5)]),
    'freixo': dict(trunk=(3.2, 0.32, 0.2), bark=(0.68, 0.64, 0.55), stripped=0, tufts=56, seed=17, uv=2.2,
                   cols=((0.18, 0.42, 0.14), (0.50, 0.74, 0.18), (0.88, 0.95, 0.38)),
                   puffs=[(0, 5.1, 0, 1.9, 1.8, 1.9), (1.1, 4.4, 0.6, 1.25, 1.1, 1.2), (-1.0, 4.5, -0.7, 1.3, 1.15, 1.25), (0.1, 7.0, 0, 1.65, 1.6, 1.6), (0.0, 8.7, 0.1, 1.1, 1.25, 1.1)]),
}


def lerp3(cols, t):
    a, b, c = (np.array(k) for k in cols)
    return a + (b - a) * (t * 2) if t < 0.5 else b + (c - b) * (t * 2 - 1)


def puff(p, sub, rng, bumps=16, amp=0.13):
    """Bola de folhagem: icosfera com cachos arredondados. Devolve vértices, normais e triângulos."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    dirs = []
    for i in range(bumps):
        y = 1 - 2 * (i + 0.5) / bumps; a = i * 2.39996 + rng.uniform(-0.35, 0.35); r = math.sqrt(1 - y * y)
        dirs.append(Vector((math.cos(a) * r, y, math.sin(a) * r)))
    c, R = Vector(p[:3]), Vector(p[3:])
    rot = rng.uniform(0, 6.283)
    vs = []
    for v in bm.verts:
        d = v.co.normalized(); d = Vector((d.x * math.cos(rot) - d.z * math.sin(rot), d.y, d.x * math.sin(rot) + d.z * math.cos(rot)))
        k = max(d.dot(q) for q in dirs)                        # 1 no centro de um cacho, ~0,85 na junta
        f = 1 + amp * (min(1, max(0, (k - 0.82) / 0.16)) - 0.55)
        q = Vector((d.x * R.x, d.y * R.y * (0.78 if d.y < 0 else 1), d.z * R.z)) * f  # barriga mais chata
        vs.append(c + q)
    tris = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    nor = [Vector() for _ in vs]
    out = []
    for a, b, e in tris:
        n = (vs[b] - vs[a]).cross(vs[e] - vs[a])
        if n.dot((vs[a] + vs[b] + vs[e]) / 3 - c) < 0: b, e = e, b; n = -n
        out.append((a, b, e))
        for i in (a, b, e): nor[i] += n
    return vs, [n.normalized() for n in nor], out


def box_uv(p, n, s):
    ax = max(range(3), key=lambda k: abs(n[k]))
    return (p.z / s, p.y / s) if ax == 0 else (p.x / s, p.z / s) if ax == 1 else (p.x / s, p.y / s)


def make(sp, P, lod):
    """lod: 0 perto, 1 perto no telemóvel, 2 longe."""
    rng = random.Random(P['seed'])
    puffs = P['puffs']
    th, tr, bend = P['trunk']
    VB = dict(pos=[], nor=[], uv=[], col=[]); VL = dict(pos=[], nor=[], uv=[], col=[])

    # tronco: pé alargado, curva em S; pernadas até ao meio das bolas
    red = (0.86, 0.36, 0.17)
    def bark(p): return red if P['stripped'] and p.y < P['stripped'] else P['bark']
    segs = 2 if lod == 2 else 6
    pts, rad = [], []
    for i in range(segs + 1):
        t = i / segs
        pts.append(Vector((math.sin(t * 3.4) * bend, -0.45 + (th + 0.45) * t, math.sin(t * 2.2 + 1.0) * bend * 0.6 - 0.5 * bend)))
        rad.append(tr * (1 + 0.75 * (1 - t) ** 3.5 - 0.22 * t))
    tube(VB, pts, rad, 5 if lod == 2 else 7 if lod == 1 else 9, bark)
    if lod < 2:
        for p in puffs[:6 if lod == 0 else 4]:
            e = Vector((p[0], p[1] - p[4] * 0.35, p[2])); m = (pts[-1] + e) / 2 - Vector((0, 0.12, 0))
            tube(VB, [pts[-2], pts[-1], m, e], [tr * 0.6, tr * 0.55, tr * 0.38, tr * 0.24], 5 if lod == 0 else 4, bark)

    order = sorted(range(len(puffs)), key=lambda i: -puffs[i][3] * puffs[i][4])
    y0 = min(p[1] - p[4] for p in puffs); y1 = max(p[1] + p[4] for p in puffs)
    meta = []   # (altura relativa, virado para cima 0..1, tufo?)
    for i, p in enumerate(puffs):
        big = order.index(i)   # as bolas maiores levam mais malha
        sub = 3 if lod == 0 and big < 1 else 2 if lod == 0 or (lod == 1 and big < 2) else 1
        vs, ns, tris = puff(p, sub, random.Random(P['seed'] * 31 + i), 18 if lod < 2 else 10, 0.15 if lod < 2 else 0.08)
        others = [q for j, q in enumerate(puffs) if j != i]
        inside = [any(((v.x - q[0]) / q[3]) ** 2 + ((v.y - q[1]) / q[4]) ** 2 + ((v.z - q[2]) / q[5]) ** 2 < 0.8 for q in others) for v in vs]
        for t in tris:
            if all(inside[k] for k in t): continue
            fn = sum((ns[k] for k in t), Vector()).normalized()
            for k in (t[0], t[2], t[1]):                       # frente no Babylon (mão esquerda)
                v, n = vs[k], ns[k]
                g = Vector(((v.x) / 3.5, (v.y - (y0 + y1) / 2) / (y1 - y0) * 2, v.z / 3.5)).normalized()
                VL['pos'].append(tuple(v)); VL['nor'].append(tuple((n * 0.72 + g * 0.28).normalized())); VL['uv'].append(box_uv(v, fn, P['uv'])); VL['col'].append(None)
                meta.append(((v.y - y0) / (y1 - y0), n.y * 0.5 + 0.5, 0.0))
    # tufos: folhas em losango a sair da copa, mais claras, para picar a silhueta
    nt = int(P['tufts'] * (1 if lod == 0 else 0.4 if lod == 1 else 0))
    base = list(range(0, len(VL['pos']), 3))
    trng = random.Random(P['seed'] + 5)
    for _ in range(nt):
        i = trng.choice(base)
        a, b, c = (Vector(VL['pos'][i + k]) for k in range(3)); n = Vector(VL['nor'][i])
        if n.y < -0.35: continue
        o = (a + b + c) / 3
        side = n.cross(Vector((trng.uniform(-1, 1), trng.uniform(-1, 1), trng.uniform(-1, 1)))).normalized()
        L, W = trng.uniform(0.34, 0.58), trng.uniform(0.13, 0.2)
        for s in (-1, 1):
            d = (n * 0.62 + side.cross(n) * s * 0.7 + Vector((0, 0.15, 0))).normalized()
            q = [o - n * 0.06, o + d * L * 0.5 + side * W, o + d * L, o + d * L * 0.5 - side * W]
            for tri in ((0, 1, 2), (0, 2, 3)):
                for k in tri:
                    VL['pos'].append(tuple(q[k])); VL['nor'].append(tuple((n + Vector((0, 0.4, 0))).normalized()))
                    VL['uv'].append((0.5 + q[k].x * 0.02, 0.5 + q[k].z * 0.02)); VL['col'].append(None)
                    meta.append(((q[k].y - y0) / (y1 - y0), n.y * 0.5 + 0.5, 0.18 + (0.16 if k == 2 else 0)))
    nb = len(VB['pos'])
    ALL = dict(pos=VB['pos'] + VL['pos'], nor=VB['nor'] + VL['nor'])
    ao = ambient(ALL, None, rays=24 if lod == 0 else 14, seed=P['seed'])
    cols = [tuple(np.array(c) * (0.5 + 0.5 * ao[i]) * 1.15) for i, c in enumerate(VB['col'])]
    for i, (h, up, lift) in enumerate(meta):
        t = 0.62 * up ** 1.25 + 0.38 * h + lift
        t *= 0.5 + 0.5 * ao[nb + i]
        cols.append(tuple(lerp3(P['cols'], min(1, max(0, t)))))
    pos = np.array(VB['pos'] + VL['pos'], np.float32); nor = np.array(ALL['nor'], np.float32)
    uv = np.array(VB['uv'] + VL['uv'], np.float32); col = np.clip(np.array(cols, np.float32), 0, 1.2)
    with open(os.path.join(OUT, f'arv_{sp}{["", "_m", "_l"][lod]}.bin'), 'wb') as f:
        f.write(b'RAI2'); f.write(struct.pack('<II', nb, len(VL['pos'])))
        for a in (pos, nor, uv, col): f.write(a.tobytes())
    print(f'{sp} lod{lod}: casca {nb // 3}, copa {len(VL["pos"]) // 3} triângulos', flush=True)


def leaf_texture(N=512, seed=4):
    """Folhagem pintada em mosaico: folhas grandes em camadas, cada uma com sombra, corpo e um lado ao sol."""
    r = random.Random(seed); S = 2; M = N * S
    im = Image.new('RGB', (M, M), (150, 158, 150)); d = ImageDraw.Draw(im)
    def leaf(x, y, L, a, body, hi, sh):
        ca, sa = math.cos(a), math.sin(a)
        def P(u, v): return (x + (u * ca - v * sa) * L, y + (u * sa + v * ca) * L)
        out = [(0, 0), (0.22, 0.2), (0.5, 0.27), (0.78, 0.18), (1, 0), (0.78, -0.18), (0.5, -0.27), (0.22, -0.2)]
        for ox in (-M, 0, M):
            for oy in (-M, 0, M):
                T = lambda q, dx=0, dy=0: (q[0] + ox + dx, q[1] + oy + dy)
                if not (-L < x + ox < M + L and -L < y + oy < M + L): continue
                d.polygon([T(P(*q), L * 0.07, L * 0.11) for q in out], fill=sh)
                d.polygon([T(P(*q)) for q in out], fill=body)
                d.polygon([T(P(*q)) for q in [(0, 0), (0.22, -0.2), (0.5, -0.27), (0.78, -0.18), (1, 0)]], fill=hi)
    layers = 5
    for k in range(layers):
        t = k / (layers - 1)
        for _ in range(150):
            g = 168 + 62 * t + r.uniform(-14, 14)
            body = (int(g * 0.98), int(g), int(g * 0.9)); hi = tuple(min(255, int(c * 1.11) + 4) for c in body); sh = (int(g * 0.62), int(g * 0.72), int(g * 0.68))
            leaf(r.random() * M, r.random() * M, r.uniform(0.085, 0.14) * M, math.pi / 2 + r.gauss(0, 0.9), body, hi, sh)
    im = im.filter(ImageFilter.GaussianBlur(0.8)).resize((N, N), Image.LANCZOS)
    im.save(os.path.join(OUT, 'copa.jpg'), quality=88)
    print('copa.jpg', np.asarray(im).reshape(-1, 3).mean(0) / 255)


if __name__ == '__main__':
    leaf_texture()
    for sp, P in SPECIES.items():
        for lod in (0, 1, 2): make(sp, P, lod)
