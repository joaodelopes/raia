"""Árvores da Raia: esqueleto de ramos que cresce por espécie e cachos de folhas (cartões com o
atlas de tools/blender/folhas.py). A oclusão de ambiente é calculada com raios (BVH do Blender)
e guardada na cor dos vértices; as normais das folhas apontam para fora da copa (luz suave e redonda).

Saída: public/models/arv_<espécie>.bin (perto), arv_<espécie>_m.bin (perto, telemóvel) e
arv_<espécie>_l.bin (longe), formato RAI2:
uint32 'RAI2', uint32 vértices da casca, uint32 vértices das folhas, depois float32 posições,
normais, uv e cores (rgb), em triângulos soltos e já em coordenadas do Babylon (y para cima).
As medidas são as do jogo antes da escala 1,6 aplicada às árvores.

Correr: ~/bpyenv/bin/python tools/blender/arvores.py
"""
import os, math, struct, random, json
import numpy as np
import bpy  # noqa: F401  (o módulo bpy traz o mathutils)
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models')

# Copa: elipsoide (rx, ry, rz) centrado em cy. Folhas: linha do atlas e tinta.
SPECIES = {
    'sobreiro': dict(trunk=(2.1, 0.3, 0.08), limbs=(4, 5), limb_ang=(0.75, 1.05), limb_len=(2.3, 3.0), levels=3, child=(2, 3),
                     child_ang=(0.45, 0.85), len_ratio=0.62, r_ratio=0.62, up=0.12, crown=(3.9, 1.7, 3.6, 4.7),
                     card=1.45, per_tip=5, row=0, tint=(0.95, 1.0, 0.92), bark=(0.5, 0.45, 0.4), stripped=1.9, seed=11),
    'azinheira': dict(trunk=(1.7, 0.26, 0.06), limbs=(4, 5), limb_ang=(0.55, 0.9), limb_len=(1.8, 2.4), levels=3, child=(2, 3),
                      child_ang=(0.5, 0.9), len_ratio=0.62, r_ratio=0.6, up=0.25, crown=(3.0, 2.2, 3.0, 4.2),
                      card=1.35, per_tip=5, row=0, tint=(0.78, 0.86, 0.8), bark=(0.36, 0.34, 0.31), stripped=0, seed=23),
    'oliveira': dict(trunk=(1.1, 0.24, 0.25), limbs=(3, 4), limb_ang=(0.45, 0.8), limb_len=(1.2, 1.6), levels=2, child=(2, 3),
                     child_ang=(0.5, 0.9), len_ratio=0.65, r_ratio=0.55, up=0.3, crown=(2.0, 1.35, 1.9, 2.7),
                     card=1.1, per_tip=5, row=1, tint=(1.0, 1.0, 1.0), bark=(0.48, 0.46, 0.41), stripped=0, seed=5),
    'castanheiro': dict(trunk=(3.6, 0.38, 0.05), limbs=(4, 5), limb_ang=(0.5, 0.8), limb_len=(3.0, 3.8), levels=3, child=(2, 3),
                        child_ang=(0.45, 0.8), len_ratio=0.62, r_ratio=0.6, up=0.35, crown=(3.9, 3.7, 3.9, 7.6),
                        card=1.7, per_tip=5, row=2, tint=(1.0, 1.0, 1.0), bark=(0.4, 0.35, 0.3), stripped=0, seed=31),
    'freixo': dict(trunk=(4.0, 0.24, 0.04), limbs=(3, 4), limb_ang=(0.35, 0.6), limb_len=(2.6, 3.4), levels=3, child=(2, 3),
                   child_ang=(0.4, 0.75), len_ratio=0.62, r_ratio=0.6, up=0.5, crown=(2.6, 3.5, 2.6, 7.3),
                   card=1.5, per_tip=5, row=3, tint=(1.0, 1.0, 1.0), bark=(0.58, 0.56, 0.52), stripped=0, seed=17),
}


class Tree:
    def __init__(self, P, rng):
        self.P, self.rng = P, rng
        self.branches = []   # (pontos, raios, nível)
        self.tips = []       # (ponto, direção)
        rx, ry, rz, cy = P['crown']
        self.C = Vector((0, cy, 0)); self.R = Vector((rx, ry, rz))

    def ell(self, p):
        d = p - self.C
        return (d.x / self.R.x) ** 2 + (d.y / self.R.y) ** 2 + (d.z / self.R.z) ** 2

    def clamp(self, p):
        e = self.ell(p)
        if e <= 1: return p
        return self.C + (p - self.C) / math.sqrt(e)

    def grow(self, p, d, length, r0, level, segs=5):
        rng, P = self.rng, self.P
        pts, rads = [p.copy()], [r0]
        r1 = r0 * (0.55 if level < P['levels'] else 0.3)
        for i in range(1, segs + 1):
            bend = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))) * 0.22
            out = Vector((p.x, 0, p.z)); out = out.normalized() * 0.15 if out.length > 1e-3 else Vector()
            d = (d + bend + Vector((0, P['up'] * 0.3, 0)) + out * (1 if level else 0)).normalized()
            p = p + d * (length / segs)
            if level > 0: p = self.clamp(p)
            pts.append(p.copy()); rads.append(r0 + (r1 - r0) * i / segs)
        self.branches.append((pts, rads, level))
        if level >= P['levels']:
            self.tips.append((p, d))
            self.tips.append((pts[-3], d))
            return
        n = rng.randint(*P['child'])
        for k in range(n):
            # filhos a sair do fim e um pouco antes do fim
            j = len(pts) - 1 - (k % 2) * 2
            base = pts[j]
            ax = d.orthogonal().normalized()
            ax.rotate(Matrix.Rotation(rng.uniform(0, 2 * math.pi), 3, d))
            ang = rng.uniform(*P['child_ang'])
            cd = d.copy(); cd.rotate(Matrix.Rotation(ang, 3, ax))
            self.grow(base, cd, length * P['len_ratio'] * rng.uniform(0.85, 1.15), rads[j] * P['r_ratio'], level + 1, 4)

    def build(self):
        P, rng = self.P, self.rng
        th, tr, lean = P['trunk']
        top = Vector((rng.uniform(-lean, lean), th, rng.uniform(-lean, lean)))
        # tronco (nível 0): ligeiramente torto
        pts = [Vector((0, -0.4, 0))]; rads = [tr * 1.25]
        for i in range(1, 6):
            t = i / 5
            q = top * t + Vector((math.sin(t * 5 + P['seed']) * lean * 0.6, 0, math.cos(t * 4 + P['seed']) * lean * 0.6))
            q.y = -0.4 + (th + 0.4) * t
            pts.append(q); rads.append(tr * (1.15 - 0.25 * t))
        self.branches.append((pts, rads, 0))
        n = rng.randint(*P['limbs'])
        a0 = rng.uniform(0, 2 * math.pi)
        for k in range(n):
            az = a0 + k / n * 2 * math.pi + rng.uniform(-0.35, 0.35)
            el = rng.uniform(*P['limb_ang'])  # ângulo a partir da vertical
            d = Vector((math.sin(el) * math.cos(az), math.cos(el), math.sin(el) * math.sin(az)))
            self.grow(pts[-1] - Vector((0, rng.uniform(0, 0.5), 0)), d, rng.uniform(*P['limb_len']), tr * 0.62, 1)


def tube(V, pts, rads, sides, col_fn, uv_scale=1.0):
    """Tubo ao longo dos pontos (triângulos soltos). V: dict de listas pos/nor/uv/col."""
    rings = []
    prev_n = None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if prev_n is None:
            prev_n = t.orthogonal().normalized()
        n = (prev_n - t * prev_n.dot(t)).normalized()
        prev_n = n
        b = t.cross(n)
        ring = []
        for j in range(sides + 1):
            a = 2 * math.pi * j / sides
            dirv = n * math.cos(a) + b * math.sin(a)
            ring.append((p + dirv * rads[i], dirv))
        rings.append(ring)
    L = [0.0]
    for i in range(1, len(pts)): L.append(L[-1] + (pts[i] - pts[i - 1]).length)
    circ = max(1, round(2 * math.pi * rads[0] / 0.6))
    for i in range(len(pts) - 1):
        for j in range(sides):
            a, b_, c, d = rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]
            ua, ub = j / sides * circ, (j + 1) / sides * circ
            va, vb = L[i] / uv_scale, L[i + 1] / uv_scale
            quad = [(a, ua, va, pts[i]), (b_, ub, va, pts[i]), (c, ub, vb, pts[i + 1]), (d, ua, vb, pts[i + 1])]
            for tri in ((0, 2, 1), (0, 3, 2)):   # sentido da frente no Babylon (mão esquerda)
                for k in tri:
                    (pp, nn), u, v, axis = quad[k]
                    V['pos'].append(tuple(pp)); V['nor'].append(tuple(nn)); V['uv'].append((u, v)); V['col'].append(col_fn(pp))


def cards(V, tree, count_scale, size_scale, rng, every=1.0):
    """Cartões de folhas à volta das pontas (every > 1: só uma em cada 'every' pontas, um cartão cada)."""
    P = tree.P
    row = P['row']
    v0, v1 = 1 - (row + 1) / 4, 1 - row / 4
    tips = tree.tips if every <= 1 else [tree.tips[int(i * every)] for i in range(int(len(tree.tips) / every))]
    for (tip, d) in tips:
        for k in range(max(1, round(P['per_tip'] * count_scale)) if every <= 1 else 1):
            s = P['card'] * size_scale * rng.uniform(0.8, 1.2)
            c = tip + Vector((rng.gauss(0, 1), rng.gauss(0, 0.7), rng.gauss(0, 1))) * s * 0.35
            g = c - tree.C
            sph = Vector((g.x / tree.R.x ** 2, g.y / tree.R.y ** 2, g.z / tree.R.z ** 2)).normalized()
            nrm = (sph + Vector((rng.gauss(0, 1), rng.gauss(0, 1) + 0.6, rng.gauss(0, 1))) * 0.55).normalized()
            u = nrm.orthogonal().normalized()
            u.rotate(Matrix.Rotation(rng.uniform(0, 2 * math.pi), 3, nrm))
            w = nrm.cross(u)
            col = rng.randrange(4)
            u0, u1 = col / 4 + 0.004, (col + 1) / 4 - 0.004
            corners = [(c - u * s / 2 - w * s / 2, (u0, v0 + 0.004)), (c + u * s / 2 - w * s / 2, (u1, v0 + 0.004)),
                       (c + u * s / 2 + w * s / 2, (u1, v1 - 0.004)), (c - u * s / 2 + w * s / 2, (u0, v1 - 0.004))]
            for tri in ((0, 2, 1), (0, 3, 2)):
                for k2 in tri:
                    p, uv = corners[k2]
                    g = p - tree.C
                    sp = Vector((g.x / tree.R.x ** 2, g.y / tree.R.y ** 2, g.z / tree.R.z ** 2)).normalized()
                    V['pos'].append(tuple(p)); V['nor'].append(tuple((sp * 0.75 + nrm * 0.25).normalized())); V['uv'].append(uv)
                    V['col'].append(None)


def ambient(V_all, parts, rays=20, seed=1):
    """Oclusão por raios contra a árvore inteira. Devolve um fator por vértice."""
    pos = [Vector(p) for p in V_all['pos']]
    tris = [(i, i + 1, i + 2) for i in range(0, len(pos), 3)]
    bvh = BVHTree.FromPolygons(pos, tris, all_triangles=True)
    rng = np.random.default_rng(seed)
    dirs = rng.normal(size=(rays, 3)); dirs /= np.linalg.norm(dirs, axis=1)[:, None]
    out = np.ones(len(pos), np.float32)
    cache = {}
    for i, (p, n) in enumerate(zip(pos, V_all['nor'])):
        key = (round(p.x, 3), round(p.y, 3), round(p.z, 3))
        if key in cache: out[i] = cache[key]; continue
        n = Vector(n)
        hit = 0.0; tot = 0.0
        for dv in dirs:
            d = Vector(dv)
            c = d.dot(n)
            if c < 0: d = -d; c = -c
            w = c
            loc, _, _, dist = bvh.ray_cast(p + n * 0.06 + d * 0.02, d, 6.0)
            tot += w
            if loc is not None: hit += w * (0.55 if dist > 0.4 else 0.3)
        out[i] = cache[key] = 1 - min(0.85, hit / max(tot, 1e-6) * 1.35)
    return out


def make(sp, P, far=False, mid=False):
    """far: modelo de longe; mid: modelo de perto para telemóvel (menos cartões, maiores)."""
    rng = random.Random(P['seed'] + (7 if far else 0))
    T = Tree(P, random.Random(P['seed']))
    T.build()
    bark_col = Vector(P['bark'])
    red = Vector((0.62, 0.27, 0.13))  # cortiça tirada: tronco cor de tijolo

    def bark_fn(p):
        if P['stripped'] and p.y < P['stripped'] and Vector((p.x, 0, p.z)).length < 1.2:
            return tuple(red)
        return tuple(bark_col)

    VB = dict(pos=[], nor=[], uv=[], col=[])
    thin = lambda a, step: a[::step] if (len(a) - 1) % step == 0 else a[::step] + [a[-1]]
    for pts, rads, level in T.branches:
        if level > (1 if far else 2): continue   # os raminhos finos ficam escondidos pelas folhas
        if far:
            # longe: tronco com 5 lados e 2 troços; pernadas com 3 lados e 1 troço
            if level == 0: tube(VB, thin(pts, 3), thin(rads, 3), 5, bark_fn)
            else: tube(VB, [pts[0], pts[-1]], [rads[0], rads[-1]], 3, bark_fn)
            continue
        if mid and level > 1: continue
        small = mid or P['levels'] == 2  # oliveira: há muitas, poupa-se na casca
        sides = (8 if level == 0 else 6 if level == 1 else 4) if not small else (7 if level == 0 else 5 if level == 1 else 3)
        step = 1 if level == 0 else 2
        tube(VB, thin(pts, step), thin(rads, step), sides, bark_fn)
    VL = dict(pos=[], nor=[], uv=[], col=[])
    cards(VL, T, 0.4 if mid else 1.0, 1.35 if mid else 1.0, rng, every=1) if not far else cards(VL, T, 1.0, 1.9, rng, every=2.5 if len(T.tips) > 30 else 1.5)
    # oclusão sobre a árvore inteira
    ALL = dict(pos=VB['pos'] + VL['pos'], nor=VB['nor'] + VL['nor'])
    ao = ambient(ALL, None, rays=12 if far or mid else 20, seed=P['seed'])
    nb = len(VB['pos'])
    ys = np.array([p[1] for p in VL['pos']]) if VL['pos'] else np.zeros(0)
    y0, y1 = (ys.min(), ys.max()) if len(ys) else (0, 1)
    tint = np.array(P['tint'])
    cols = []
    for i, c in enumerate(VB['col']):
        cols.append(tuple(np.array(c) * (0.35 + 0.65 * ao[i])))
    for i in range(len(VL['pos'])):
        h = (VL['pos'][i][1] - y0) / max(1e-3, y1 - y0)
        cols.append(tuple(tint * (0.5 + 0.5 * ao[nb + i]) * (0.9 + 0.25 * h)))
    pos = np.array(VB['pos'] + VL['pos'], np.float32)
    nor = np.array(VB['nor'] + VL['nor'], np.float32)
    uv = np.array(VB['uv'] + VL['uv'], np.float32)
    col = np.clip(np.array(cols, np.float32), 0, 1.2)
    name = f'arv_{sp}{"_l" if far else "_m" if mid else ""}.bin'
    with open(os.path.join(OUT, name), 'wb') as f:
        f.write(b'RAI2'); f.write(struct.pack('<II', nb, len(VL['pos'])))
        for a in (pos, nor, uv, col): f.write(a.tobytes())
    return dict(sp=sp, far=far, mid=mid, bark=nb // 3, leaves=len(VL['pos']) // 3, tips=len(T.tips))


def main():
    info = []
    for sp, P in SPECIES.items():
        for far, mid in ((False, False), (False, True), (True, False)):
            r = make(sp, P, far, mid)
            info.append(r)
            print(r, flush=True)


if __name__ == '__main__':
    main()
