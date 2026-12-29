"""Peças de geometria para os edifícios do Raia (sobre a classe Geo de common.py).

Convenções (coordenadas do Blender): x para a direita, y para trás, z para cima; a frente dos
edifícios é -y. Tudo o que fica abaixo de z = 0 vai para debaixo do chão (sem área na textura).
"""
import math, random
import bmesh
from mathutils import Vector, Matrix
from mathutils import noise as mnoise
from common import Geo

# Materiais (os 7 primeiros são os de casas.py)
CAL, TRIM, TILE, STONE, WOOD, DARK, SOFFIT = range(7)
GRANITE, CLOTH, ROCK, ROUGH, METAL = range(7, 12)
NMAT = 12

TILE_COL = (0.8, 0.42, 0.24)
WOOD_D = (0.42, 0.3, 0.2)
WOOD_L = (0.72, 0.56, 0.38)
IRON = (0.17, 0.17, 0.18)
BLACK = (0.07, 0.07, 0.08)
STRAW = (0.84, 0.7, 0.4)
CLAY = (0.72, 0.42, 0.27)
SACK = (0.74, 0.64, 0.47)

GRANITE_REMAP = {CAL: GRANITE, TRIM: None}   # casa de granito a partir de casas.house
FORT_REMAP = {0: GRANITE, 1: DARK}           # módulos de muralhas.py


def merge(G, sub, x=0.0, y=0.0, z=0.0, rz=0.0, s=1.0, remap=None):
    """Junta 'sub' a G, rodado rz em torno de z, escalado e deslocado; remap troca materiais (None apaga)."""
    R = Matrix.Rotation(rz, 3, 'Z'); t = Vector((x, y, z))
    S = (s, s, s) if isinstance(s, (int, float)) else s
    base = len(G.v)
    for p in sub.v:
        G.v.append(tuple(t + R @ Vector((p[0] * S[0], p[1] * S[1], p[2] * S[2]))))
    for idx, mat, col, sm in sub.f:
        if remap is not None and mat in remap:
            mat = remap[mat]
            if mat is None: continue
        G.f.append(([i + base for i in idx], mat, col, sm))
    return G


def face_out(G, pts, out, mat, col=(1, 1, 1), smooth=False):
    """Polígono com a normal (Newell) virada para 'out'."""
    P = [Vector(p) for p in pts]
    n = Vector((0, 0, 0))
    for i in range(len(P)): n += P[i].cross(P[(i + 1) % len(P)])
    if n.dot(Vector(out)) < 0: P = P[::-1]
    G.face([tuple(p) for p in P], mat, col, smooth)


def vquad(G, a, b, za, zb, out, mat, col=(1, 1, 1)):
    """Retângulo vertical de a=(x, y) a b=(x, y), de za a zb, dividido em z = 0."""
    cuts = [za] + ([0.0] if za < 0 < zb else []) + [zb]
    for z0, z1 in zip(cuts[:-1], cuts[1:]):
        G.quad_out([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], out, mat, col)


def block(G, cx, cy, w, d, z0, z1, mat, col=(1, 1, 1), top=True, rz=0.0, sides=(0, 1, 2, 3), top_col=None):
    """Bloco vertical (paredes divididas em z = 0) com tampo; sides: 0 frente (-y), 1 +x, 2 trás, 3 -x."""
    sub = Geo()
    P = [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)]
    O = [(0, -1, 0), (1, 0, 0), (0, 1, 0), (-1, 0, 0)]
    for k in sides: vquad(sub, P[k], P[(k + 1) % 4], z0, z1, O[k], mat, col)
    if top: sub.quad_out([(p[0], p[1], z1) for p in P], (0, 0, 1), mat, top_col or col)
    merge(G, sub, cx, cy, 0, rz)


def band(G, cx, cy, w, d, z0, z1, mat, col=(1, 1, 1), inner=0.0, under=True, top=True, rz=0.0):
    """Faixa saliente à volta de um retângulo (cornija, embasamento): faces de fora e, se inner > 0,
    a parte de baixo e de cima que sobressai 'inner' metros."""
    sub = Geo()
    P = [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)]
    I = [(-w / 2 + inner, -d / 2 + inner), (w / 2 - inner, -d / 2 + inner), (w / 2 - inner, d / 2 - inner), (-w / 2 + inner, d / 2 - inner)]
    O = [(0, -1, 0), (1, 0, 0), (0, 1, 0), (-1, 0, 0)]
    for k in range(4):
        vquad(sub, P[k], P[(k + 1) % 4], z0, z1, O[k], mat, col)
        if inner > 0:
            k1 = (k + 1) % 4
            if under: sub.quad_out([(P[k][0], P[k][1], z0), (P[k1][0], P[k1][1], z0), (I[k1][0], I[k1][1], z0), (I[k][0], I[k][1], z0)], (0, 0, -1), mat, col)
            if top: sub.quad_out([(P[k][0], P[k][1], z1), (P[k1][0], P[k1][1], z1), (I[k1][0], I[k1][1], z1), (I[k][0], I[k][1], z1)], (0, 0, 1), mat, col)
    merge(G, sub, cx, cy, 0, rz)


def tube(G, p0, p1, r0, n, mat, col=(1, 1, 1), r1=None, caps=True, smooth=True, cap_col=None, rot0=0.0):
    """Prisma / tronco de cone de n lados entre p0 e p1 (eixo qualquer)."""
    p0, p1 = Vector(p0), Vector(p1)
    a = p1 - p0; h = a.length; a.normalize()
    u = a.orthogonal().normalized(); v = a.cross(u)
    r1 = r0 if r1 is None else r1
    dirs = [u * math.cos(rot0 + 2 * math.pi * k / n) + v * math.sin(rot0 + 2 * math.pi * k / n) for k in range(n)]
    A = [p0 + d * r0 for d in dirs]; B = [p1 + d * r1 for d in dirs]
    for k in range(n):
        k1 = (k + 1) % n
        md = u * math.cos(rot0 + 2 * math.pi * (k + 0.5) / n) + v * math.sin(rot0 + 2 * math.pi * (k + 0.5) / n)
        out = md * h + a * (r0 - r1)
        if r1 < 1e-6: pts = [A[k], A[k1], p1]
        elif r0 < 1e-6: pts = [p0, B[k1], B[k]]
        else: pts = [A[k], A[k1], B[k1], B[k]]
        face_out(G, pts, out, mat, col, smooth)
    if caps:
        if r0 > 1e-6: face_out(G, A, -a, mat, cap_col or col)
        if r1 > 1e-6: face_out(G, B, a, mat, cap_col or col)


def lathe(G, c, prof, n, mat, col=(1, 1, 1), smooth=True, cols=None, sx=1.0, sy=1.0, rot0=0.0):
    """Sólido de revolução em torno de z: perfil [(raio, z), ...] de baixo para cima."""
    c = Vector(c)
    ang = [rot0 + 2 * math.pi * k / n for k in range(n)]
    R = [[c + Vector((math.cos(a) * r * sx, math.sin(a) * r * sy, z)) for a in ang] for r, z in prof]
    for j in range(len(prof) - 1):
        (r0, z0), (r1, z1) = prof[j], prof[j + 1]
        dz, dr = z1 - z0, r1 - r0
        cj = cols[j] if cols else col
        flat = abs(dz) < 1e-6
        for k in range(n):
            k1 = (k + 1) % n
            a = rot0 + 2 * math.pi * (k + 0.5) / n
            out = (math.cos(a) * dz, math.sin(a) * dz, -dr)
            if r0 < 1e-6 and r1 < 1e-6: continue
            if r0 < 1e-6: pts = [c + Vector((0, 0, z0)), R[j + 1][k1], R[j + 1][k]]
            elif r1 < 1e-6: pts = [R[j][k], R[j][k1], c + Vector((0, 0, z1))]
            else: pts = [R[j][k], R[j][k1], R[j + 1][k1], R[j + 1][k]]
            face_out(G, pts, out, mat, cj, smooth and not flat)


def ellipsoid(G, c, rx, ry, rz, mat, col=(1, 1, 1), n=8, m=4, bottom=-1.0):
    """Elipsoide (bottom = -1 inteiro; 0 = meia cúpula com base plana)."""
    prof = []
    a0 = math.asin(max(-1.0, min(1.0, bottom)))
    for j in range(m + 1):
        a = a0 + (math.pi / 2 - a0) * j / m
        prof.append((math.cos(a), math.sin(a)))
    if bottom > -1.0: prof = [(0.0, prof[0][1])] + prof
    lathe(G, (c[0], c[1], c[2]), [(r * 1.0, z * rz) for r, z in prof], n, mat, col, sx=rx, sy=ry)


def box_rot(G, c, s, mat, col=(1, 1, 1), rx=0.0, ry=0.0, rz=0.0, skip=()):
    """Caixa com rotação qualquer (Euler XYZ)."""
    sub = Geo()
    sub.box((0, 0, 0), s, mat, col, skip=skip)
    R = Matrix.Rotation(rz, 3, 'Z') @ Matrix.Rotation(ry, 3, 'Y') @ Matrix.Rotation(rx, 3, 'X')
    base = len(G.v)
    for p in sub.v: G.v.append(tuple(Vector(c) + R @ Vector(p)))
    for idx, m_, col_, sm in sub.f: G.f.append(([i + base for i in idx], m_, col_, sm))


def beam(G, p0, p1, w, h, mat, col=(1, 1, 1), up=(0, 0, 1)):
    """Viga retangular de p0 a p1 (secção w × h)."""
    p0, p1 = Vector(p0), Vector(p1)
    a = (p1 - p0); L = a.length; a.normalize()
    upv = Vector(up)
    if abs(a.dot(upv)) > 0.95: upv = Vector((1, 0, 0)) if abs(a.x) < 0.9 else Vector((0, 1, 0))
    s = a.cross(upv).normalized(); u = s.cross(a)
    c = (p0 + p1) / 2
    corners = lambda e: [c + a * e * L / 2 + s * i * w / 2 + u * j * h / 2 for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    A, B = corners(-1), corners(1)
    for k in range(4):
        k1 = (k + 1) % 4
        mid = (A[k] + A[k1] + B[k1] + B[k]) / 4
        face_out(G, [A[k], A[k1], B[k1], B[k]], mid - (c + a * (mid - c).dot(a)), mat, col)
    face_out(G, A, -a, mat, col); face_out(G, B, a, mat, col)


# ------------------------------------------------------------------ vãos

def arch_pts(aw, spring, kind, n=10):
    if kind == 'rect':
        return [(-aw / 2, spring), (aw / 2, spring)]
    pts = []
    if kind == 'round':
        r = aw / 2
        for k in range(n + 1):
            a = math.pi * (1 - k / n)
            pts.append((math.cos(a) * r, spring + math.sin(a) * r))
    else:  # quebrado (ogival)
        r = aw * 0.8
        for k in range(n + 1):
            x = -aw / 2 + aw * k / n
            cxa = -aw / 2 + r if x <= 0 else aw / 2 - r
            pts.append((x, spring + math.sqrt(max(0.0, r * r - (x - cxa) ** 2))))
    return pts


def arch_centre(aw, spring, kind, x):
    if kind == 'rect': return (0.0, spring - 1.0)
    if kind == 'round': return (0.0, spring)
    r = aw * 0.8
    return ((-aw / 2 + r) if x <= 0 else (aw / 2 - r), spring)


def arch_apex(aw, spring, kind):
    return max(z for _, z in arch_pts(aw, spring, kind))


def opening_band(G, x, aw, z0, z1, sill, spring, kind, depth, mat, col=(1, 1, 1), back=DARK, back_col=(0.08, 0.08, 0.09), through=False):
    """Faixa de parede (face em y = 0, virada para -y) com um vão centrado em x: peitoril, arco, ombreiras,
    intradorso e fundo (a 'depth' metros)."""
    pts = [(x + px, pz) for px, pz in arch_pts(aw, spring, kind)]
    out = (0, -1, 0)
    xa, xb = x - aw / 2, x + aw / 2
    if sill > z0 + 1e-6: vquad(G, (xa, 0), (xb, 0), z0, sill, out, mat, col)
    for (x0, za), (x1, zb) in zip(pts[:-1], pts[1:]):
        if z1 > max(za, zb) + 1e-6:
            G.quad_out([(x0, 0, za), (x1, 0, zb), (x1, 0, z1), (x0, 0, z1)], out, mat, col)
    rc = tuple(c * 0.9 for c in col)
    G.quad_out([(xa, 0, sill), (xa, depth, sill), (xa, depth, spring), (xa, 0, spring)], (1, 0, 0), mat, rc)
    G.quad_out([(xb, 0, sill), (xb, 0, spring), (xb, depth, spring), (xb, depth, sill)], (-1, 0, 0), mat, rc)
    for (x0, za), (x1, zb) in zip(pts[:-1], pts[1:]):
        cx, cz = arch_centre(aw, spring, kind, (x0 + x1) / 2 - x)
        mx, mz = (x0 + x1) / 2, (za + zb) / 2
        G.quad_out([(x0, 0, za), (x1, 0, zb), (x1, depth, zb), (x0, depth, za)], (cx + x - mx, 0, cz - mz), mat, rc)
    G.quad_out([(xa, 0, sill), (xb, 0, sill), (xb, depth, sill), (xa, depth, sill)], (0, 0, 1), mat, rc)
    if not through:
        poly = [(xa, depth, sill), (xb, depth, sill)] + [(px, depth, pz) for px, pz in reversed(pts)]
        G.quad_out(poly, (0, -1, 0), back, back_col)


def wall(G, x0, x1, z0, z1, ops, depth, mat, col=(1, 1, 1)):
    """Parede plana em y = 0 (virada para -y) de x0 a x1 com vãos: dicts x, w, spring, kind, sill, back, back_col, through."""
    cur = x0
    for o in sorted(ops, key=lambda o: o['x']):
        xa = o['x'] - o['w'] / 2
        if xa > cur + 1e-6: vquad(G, (cur, 0), (xa, 0), z0, z1, (0, -1, 0), mat, col)
        opening_band(G, o['x'], o['w'], z0, z1, o.get('sill', 0.0), o['spring'], o.get('kind', 'rect'), o.get('depth', depth), mat, col,
                     o.get('back', DARK), o.get('back_col', (0.08, 0.08, 0.09)), o.get('through', False))
        cur = o['x'] + o['w'] / 2
    if x1 > cur + 1e-6: vquad(G, (cur, 0), (x1, 0), z0, z1, (0, -1, 0), mat, col)


def archivolt(G, x, aw, spring, kind, rings, y0=-0.04, step=0.26, proud=0.06, mat=GRANITE, col=(1.1, 1.08, 1.02), z0=0.0):
    """Arquivoltas: anéis de cantaria à volta do vão (face de fora), cada um mais saliente."""
    pts = arch_pts(aw, spring, kind, 12)
    for k in range(rings):
        o0, o1 = k * step, (k + 1) * step
        y = y0 - k * proud
        def off(px, pz, o):
            cx, cz = arch_centre(aw, spring, kind, px)
            d = Vector((px - cx, pz - cz)); d = d.normalized() if d.length > 1e-6 else Vector((0, 1))
            return (x + px + d.x * o, pz + d.y * o)
        for (xa, za), (xb, zb) in zip(pts[:-1], pts[1:]):
            a0, b0, b1, a1 = off(xa, za, o0), off(xb, zb, o0), off(xb, zb, o1), off(xa, za, o1)
            G.quad_out([(a0[0], y, a0[1]), (b0[0], y, b0[1]), (b1[0], y, b1[1]), (a1[0], y, a1[1])], (0, -1, 0), mat, col)
            # face exterior do anel (espessura)
            G.quad_out([(a1[0], y, a1[1]), (b1[0], y, b1[1]), (b1[0], 0.0, b1[1]), (a1[0], 0.0, a1[1])], (a1[0] + b1[0] - 2 * x, 0, a1[1] + b1[1] - 2 * spring), mat, col)
        for s in (-1, 1):  # ombreiras do anel até ao chão
            xa = x + s * (aw / 2 + o0); xb = x + s * (aw / 2 + o1)
            G.quad_out([(xa, y, z0), (xb, y, z0), (xb, y, spring), (xa, y, spring)], (0, -1, 0), mat, col)
            G.quad_out([(xb, y, z0), (xb, 0.0, z0), (xb, 0.0, spring), (xb, y, spring)], (s, 0, 0), mat, col)
            if z0 > 0.05: G.quad_out([(xa, y, z0), (xb, y, z0), (xb, 0.0, z0), (xa, 0.0, z0)], (0, 0, -1), mat, col)


def frame(G, x, w, z0, z1, y=-0.03, m=0.16, mat=GRANITE, col=(1.1, 1.08, 1.02), sill=True, lintel=True, proud=0.05):
    """Moldura retangular saliente à volta de um vão (padieira, ombreiras, peitoril)."""
    for s in (-1, 1):
        G.box((x + s * (w / 2 + m / 2), y + proud / 2 - proud, (z0 + z1) / 2 + (m / 2 if lintel else 0)), (m, proud, z1 - z0 + (m if lintel else 0)), mat, col, skip=('+y',))
    if lintel: G.box((x, y - proud / 2, z1 + m / 2), (w + 2 * m, proud, m), mat, col, skip=('+y',))
    if sill and z0 > 0.05: G.box((x, y - proud / 2 - 0.04, z0 - m / 2), (w + 2 * m + 0.1, proud + 0.08, m), mat, col, skip=('+y',))


def door_leaf(G, x, w, h, y, high, col=(0.4, 0.26, 0.16), studs=False):
    """Folha de porta de tábuas verticais (com pormenor no alto)."""
    G.quad_out([(x - w / 2, y, 0), (x + w / 2, y, 0), (x + w / 2, y, h), (x - w / 2, y, h)], (0, -1, 0), WOOD, col)
    if high:
        n = max(3, int(w / 0.22))
        for k in range(n):
            g = 0.9 + 0.2 * ((k * 37) % 7) / 7
            G.box((x - w / 2 + (k + 0.5) * w / n, y - 0.015, h / 2), (w / n - 0.02, 0.03, h - 0.04), WOOD, (col[0] * g, col[1] * g, col[2] * g), skip=('+y',))
        for z in (0.35, h - 0.45):
            G.box((x, y - 0.04, z), (w - 0.1, 0.03, 0.12), WOOD, (col[0] * 0.8, col[1] * 0.8, col[2] * 0.8), skip=('+y',))
        if studs:
            for i in range(4):
                for j in range(int(h / 0.5)):
                    G.box((x - w / 2 + (i + 0.5) * w / 4, y - 0.05, 0.3 + j * 0.5), (0.05, 0.03, 0.05), METAL, IRON, skip=('+y',))


# ------------------------------------------------------------------ telhados

def slope(G, e0, e1, up, L, high, rng, in0=0.0, in1=0.0, col=TILE_COL, under=True, t=0.18, edges=True):
    """Água de telhado de telha de canudo: beirado de e0 a e1, sobe 'L' metros ao longo de 'up' (unitário,
    no plano do telhado); in0/in1 recolhem os lados por metro de subida (águas de telhado de quatro águas)."""
    e0, e1, up = Vector(e0), Vector(e1), Vector(up).normalized()
    ex = e1 - e0; W = ex.length; ex.normalize()
    n = ex.cross(up)
    if n.z < 0: n = -n
    top0 = e0 + up * L + ex * (in0 * L); top1 = e1 + up * L - ex * (in1 * L)
    poly = [e0, e1, top1, top0] if (top1 - top0).length > 1e-3 else [e0, e1, top0]
    if not high:
        face_out(G, [p + n * 0.1 for p in poly], n, TILE, col)
    if under: face_out(G, [p - n * t for p in poly], -n, SOFFIT, (0.4, 0.28, 0.18))
    if edges:
        face_out(G, [e0 + n * 0.1, e1 + n * 0.1, e1 - n * t, e0 - n * t], -up, TILE, (0.5, 0.25, 0.15))
        if in0 == 0: face_out(G, [e0 + n * 0.1, top0 + n * 0.1, top0 - n * t, e0 - n * t], -ex, TILE, (0.5, 0.25, 0.15))
        if in1 == 0: face_out(G, [e1 + n * 0.1, top1 + n * 0.1, top1 - n * t, e1 - n * t], ex, TILE, (0.5, 0.25, 0.15))
    if not high: return
    Lt, Wc = 0.42, 0.24
    ncol = int(W / Wc)
    nrow = int(L / (Lt * 0.8)) + 1
    seg = 5
    for c in range(ncol):
        u = (c + 0.5) * W / ncol
        cover = c % 2 == 1
        for r in range(nrow):
            t0 = (r + (0.25 if cover else 0.0)) * Lt * 0.8   # a partir do topo
            if t0 > L: continue
            t1 = min(L + 0.08, t0 + Lt)
            s_top = L - t0
            if u - Wc * 0.3 < in0 * s_top or u + Wc * 0.3 > W - in1 * s_top: continue
            p0 = e0 + ex * u + up * (L - t0); p1 = e0 + ex * u + up * (L - t1)
            g = rng.uniform(0.78, 1.12)
            cc = (col[0] * g / 0.8 * 0.78 + rng.uniform(-0.04, 0.04), col[1] * g / 0.42 * 0.4 + rng.uniform(-0.03, 0.03), col[2] * g / 0.24 * 0.22)
            q = rng.random()
            if q < 0.035: cc = (0.6, 0.56, 0.4)
            elif q < 0.12: cc = (cc[0] * 0.72, cc[1] * 0.68, cc[2] * 0.66)
            rad0, rad1 = Wc * 0.55, Wc * 0.62
            lift = 0.06 if cover else -0.02
            def pt(p, a, rad):
                if cover: return p + ex * (math.cos(a) * rad) + n * (math.sin(a) * rad * 0.8 + lift)
                return p + ex * (math.cos(a) * rad) + n * (-math.sin(a) * rad * 0.45 + 0.1 + lift)
            for k in range(seg):
                a0, a1 = math.pi * k / seg, math.pi * (k + 1) / seg
                face_out(G, [pt(p0, a0, rad0), pt(p0, a1, rad0), pt(p1, a1, rad1), pt(p1, a0, rad1)], n, TILE, cc)
            mid = p1 + n * (0.05 if cover else 0.02)
            face_out(G, [pt(p1, 0, rad1), pt(p1, math.pi, rad1), mid - n * 0.08], -up, TILE, (cc[0] * 0.55, cc[1] * 0.55, cc[2] * 0.55))


def ridge(G, a, b, r=0.2, col=(0.74, 0.38, 0.22), n=6, mat=TILE):
    """Meia cana de telhas ao longo de uma cumeeira ou de um rincão."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    side = d.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
    upv = side.cross(d)
    if upv.z < 0: upv = -upv
    for k in range(n):
        a0, a1 = math.pi * k / n, math.pi * (k + 1) / n
        p = lambda ang, o: o + side * math.cos(ang) * r + upv * math.sin(ang) * r * 0.9
        am = (a0 + a1) / 2
        face_out(G, [p(a0, a), p(a1, a), p(a1, b), p(a0, b)], side * math.cos(am) + upv * math.sin(am), mat, col, True)


def gable_roof(G, cx, cy, w, d, h, rh, high, rng, og=0.3, oe=0.45, under=True, rz=0.0):
    """Telhado de duas águas (cumeeira ao longo de x) sobre um retângulo w × d com o beirado a 'h'."""
    sub = Geo()
    X, Z = w / 2 + og, d / 2 + oe
    tan = rh / (d / 2)
    zE = h - oe * tan
    for s in (-1, 1):
        L = math.hypot(Z, h + rh - zE)
        up = Vector((0, -s * Z, h + rh - zE)).normalized()
        e0, e1 = (-X, s * Z, zE), (X, s * Z, zE)
        slope(sub, e0, e1, up, L, high, rng, under=under)
    ridge(sub, (-X, 0, h + rh + 0.1), (X, 0, h + rh + 0.1))
    merge(G, sub, cx, cy, 0, rz)


def lean_to(G, x0, x1, y0, y1, z_low, z_high, high, rng, low_side='-y', og=0.25):
    """Alpendre de uma água entre x0..x1 e y0..y1: o lado baixo é 'low_side' ('-y', '+y', '-x', '+x')."""
    if low_side in ('-y', '+y'):
        ylo, yhi = (y0, y1) if low_side == '-y' else (y1, y0)
        up = Vector((0, yhi - ylo, z_high - z_low)); L = up.length
        slope(G, (x0 - og, ylo, z_low), (x1 + og, ylo, z_low), up, L, high, rng)
    else:
        xlo, xhi = (x0, x1) if low_side == '-x' else (x1, x0)
        up = Vector((xhi - xlo, 0, z_high - z_low)); L = up.length
        slope(G, (xlo, y0 - og, z_low), (xlo, y1 + og, z_low), up, L, high, rng)


def pyramid_roof(G, cx, cy, w, z0, hgt, high, rng, col=TILE_COL, o=0.3):
    """Telhado de quatro águas (pirâmide) sobre um quadrado w × w, beirado a z0."""
    W = w / 2 + o
    apex = Vector((cx, cy, z0 + hgt))
    corners = [Vector((cx - W, cy - W, z0)), Vector((cx + W, cy - W, z0)), Vector((cx + W, cy + W, z0)), Vector((cx - W, cy + W, z0))]
    for k in range(4):
        e0, e1 = corners[k], corners[(k + 1) % 4]
        mid = (e0 + e1) / 2
        up = (apex - mid); L = up.length
        inn = (W) / L
        slope(G, e0, e1, up, L, high, rng, inn, inn, col)
        ridge(G, e0 + Vector((0, 0, 0.12)), apex + Vector((0, 0, 0.12)), 0.17, (0.72, 0.37, 0.22))


# ------------------------------------------------------------------ objetos

def boulder(G, c, size, seed, subdiv, cuts=(), col=(1, 1, 1), cut_col=(1.22, 1.2, 1.14), mat=ROCK):
    """Penedo de granito (icosfera deformada por ruído); 'cuts' = planos (normal, d) que o talham (faces lisas e claras)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    off = Vector((seed * 7.13, seed * 3.31, seed * 1.71))
    flat = {}
    for v in bm.verts:
        p = v.co.copy()
        p *= 1 + 0.22 * mnoise.noise(p * 1.1 + off) + 0.07 * mnoise.noise(p * 3.1 + off)
        p = Vector((p.x * size[0], p.y * size[1], p.z * size[2]))
        hit = None
        for k, (nrm, d) in enumerate(cuts):
            nv = Vector(nrm).normalized()
            e = p.dot(nv) - d
            if e > 0: p -= nv * e; hit = k
        v.co = p
        flat[v.index] = hit
    bm.verts.index_update()
    for f in bm.faces:
        ks = {flat[v.index] for v in f.verts}
        cc = cut_col if (len(ks) == 1 and None not in ks) else col
        pts = [tuple(Vector(c) + v.co) for v in f.verts]
        G.face(pts, mat, cc, True)
    bm.free()


def logs(G, c, n_base, r, L, high, axis='y', col_bark=(0.42, 0.3, 0.2), col_end=(0.8, 0.64, 0.44), rows=None, seed=1):
    """Pilha de toros em pirâmide (n_base em baixo). Na malha leve é um prisma que a envolve."""
    rng = random.Random(seed)
    rows = rows or n_base
    cx, cy, cz = c
    def P(u, z, t):  # u: lateral, t: ao longo do toro
        return (cx + u, cy + t, cz + z) if axis == 'y' else (cx + t, cy + u, cz + z)
    if not high:
        w0 = n_base * 2 * r; w1 = max(2 * r, (n_base - rows + 1) * 2 * r); H = r * 2 + (rows - 1) * r * 1.73
        sub = Geo()
        prof = [(-w0 / 2, 0), (w0 / 2, 0), (w1 / 2, H), (-w1 / 2, H)]
        for t, o in ((-L / 2, -1), (L / 2, 1)):
            face_out(sub, [P(u, z, t) for u, z in prof], (0, o, 0) if axis == 'y' else (o, 0, 0), ROUGH, col_end)
        for (u0, z0), (u1, z1) in zip(prof, prof[1:] + prof[:1]):
            if z0 == 0 and z1 == 0: continue
            nu, nz = (z1 - z0), -(u1 - u0)
            face_out(sub, [P(u0, z0, -L / 2), P(u1, z1, -L / 2), P(u1, z1, L / 2), P(u0, z0, L / 2)], (nu, 0, nz) if axis == 'y' else (0, nu, nz), WOOD, col_bark)
        merge(G, sub)
        return
    for row in range(rows):
        k = n_base - row
        for i in range(k):
            u = (i - (k - 1) / 2) * 2 * r
            z = r + row * r * 1.73
            rr = r * rng.uniform(0.88, 1.0)
            dl = rng.uniform(-0.12, 0.12)
            a, b = P(u, z, -L / 2 + dl), P(u, z, L / 2 + dl)
            g = rng.uniform(0.85, 1.1)
            tube(G, a, b, rr, 9, WOOD, tuple(x * g for x in col_bark), cap_col=tuple(min(1, x * g) for x in col_end), rot0=rng.random())
            # anéis no topo
            for e, sg in ((a, -1), (b, 1)):
                d = Vector((0, sg * 0.004, 0)) if axis == 'y' else Vector((sg * 0.004, 0, 0))
                ax = Vector((0, sg, 0)) if axis == 'y' else Vector((sg, 0, 0))
                tube(G, Vector(e) + d, Vector(e) + d * 2, rr * 0.55, 9, ROUGH, (col_end[0] * 0.85, col_end[1] * 0.8, col_end[2] * 0.75), caps=True)


def crate(G, c, s, high, rz=0.0, fill=None, seed=0, col=WOOD_L):
    """Caixote de ripas; 'fill' = cor da fruta/legumes (no alto pormenor, bolas uma a uma)."""
    cx, cy, cz = c
    sub = Geo()
    sub.box((0, 0, s[2] / 2), s, WOOD, col, skip=('-z',))
    if high:
        for z in (0.25, 0.75):
            for side in (-1, 1):
                sub.box((0, side * (s[1] / 2 + 0.01), s[2] * z), (s[0] - 0.02, 0.02, s[2] * 0.08), WOOD, (col[0] * 0.75, col[1] * 0.75, col[2] * 0.75))
        if fill:
            rng = random.Random(seed)
            n = max(2, int(s[0] / 0.11)); m = max(2, int(s[1] / 0.11))
            for i in range(n):
                for j in range(m):
                    g = rng.uniform(0.85, 1.12)
                    ellipsoid(sub, (-s[0] / 2 + (i + 0.5) * s[0] / n + rng.uniform(-0.01, 0.01), -s[1] / 2 + (j + 0.5) * s[1] / m, s[2] - 0.02), 0.055, 0.055, 0.05,
                              ROUGH, tuple(min(1, x * g) for x in fill), 6, 3)
    elif fill:
        sub.quad_out([(-s[0] / 2, -s[1] / 2, s[2] + 0.02), (s[0] / 2, -s[1] / 2, s[2] + 0.02), (s[0] / 2, s[1] / 2, s[2] + 0.02), (-s[0] / 2, s[1] / 2, s[2] + 0.02)], (0, 0, 1), ROUGH, fill)
    merge(G, sub, cx, cy, cz, rz)


def barrel(G, c, r=0.33, h=0.85, col=(0.55, 0.38, 0.22), water=False):
    x, y, z = c
    prof = [(0.0, 0), (r * 0.86, 0), (r, h * 0.5), (r * 0.86, h), (0.0 if not water else r * 0.8, h)]
    lathe(G, (x, y, z), prof, 10, WOOD, col)
    if water: lathe(G, (x, y, z), [(r * 0.8, h), (0.0, h - 0.06)], 10, DARK, (0.12, 0.16, 0.17))
    for t in (0.18, 0.82):
        zz = h * t; rr = r * (0.86 + 0.14 * (1 - abs(t - 0.5) * 2)) + 0.012
        lathe(G, (x, y, z), [(rr, zz - 0.035), (rr, zz + 0.035)], 10, METAL, IRON, smooth=True)


def sack(G, c, s=(0.5, 0.36, 0.6), col=SACK, rz=0.0):
    sub = Geo()
    ellipsoid(sub, (0, 0, 0), s[0] / 2, s[1] / 2, s[2] * 0.75, CLOTH, col, 8, 4, bottom=0.0)
    tube(sub, (0, 0, s[2] * 0.7), (0, 0, s[2] * 0.92), 0.07, 6, CLOTH, col, r1=0.11)
    merge(G, sub, c[0], c[1], c[2], rz)


def cart(G, c, rz, high, load=None, load_col=None, seed=3):
    """Carroça de duas rodas com varais."""
    sub = Geo()
    L, W, zb = 2.2, 1.3, 0.75
    sub.box((0, 0, zb), (L, W, 0.1), WOOD, WOOD_L)
    for s in (-1, 1):
        sub.box((0, s * (W / 2 - 0.04), zb + 0.25), (L, 0.06, 0.4), WOOD, WOOD_L)
    for s in (-1, 1):
        sub.box((s * (L / 2 - 0.04), 0, zb + 0.25), (0.06, W, 0.4), WOOD, WOOD_L)
    for s in (-1, 1):
        tube(sub, (0, s * (W / 2 + 0.05), 0.62), (0, s * (W / 2 + 0.17), 0.62), 0.62, 14, WOOD, WOOD_D, smooth=False)
        if high:
            for k in range(6):
                a = k * math.pi / 6
                beam(sub, (math.cos(a) * 0.55, s * (W / 2 + 0.11) - s * 0.03, 0.62 + math.sin(a) * 0.55), (-math.cos(a) * 0.55, s * (W / 2 + 0.11) - s * 0.03, 0.62 - math.sin(a) * 0.55), 0.05, 0.05, WOOD, WOOD_D)
        beam(sub, (L / 2, s * 0.45, zb), (L / 2 + 1.8, s * 0.38, 0.45), 0.07, 0.07, WOOD, WOOD_D)
    tube(sub, (0, -W / 2 - 0.2, 0.62), (0, W / 2 + 0.2, 0.62), 0.05, 6, WOOD, WOOD_D)
    if load == 'logs':
        logs(sub, (0, 0, zb + 0.05), 4, 0.13, L - 0.2, high, axis='x', rows=3, seed=seed)
    elif load == 'stone':
        rng = random.Random(seed)
        for i in range(3):
            sub.box((-0.6 + i * 0.6, 0, zb + 0.3), (0.5, 0.8, 0.4), ROCK, (1.15, 1.12, 1.05))
    elif load == 'sacks':
        for i in range(3):
            sack(sub, (-0.6 + i * 0.6, 0.15 * (-1) ** i, zb + 0.05), (0.45, 0.4, 0.55), load_col or SACK, rz=0.3 * i)
    merge(G, sub, c[0], c[1], c[2], rz)


def tripod(G, apex, r, mat=WOOD, col=WOOD_D, rad=0.08, rot=0.0):
    ax, ay, az = apex
    for k in range(3):
        a = rot + k * 2 * math.pi / 3
        tube(G, (ax + math.cos(a) * r, ay + math.sin(a) * r, 0), (ax + math.cos(a) * 0.1, ay + math.sin(a) * 0.1, az + 0.25), rad, 6, mat, col)


def table(G, c, w, d, h=0.85, col=WOOD_L, rz=0.0):
    sub = Geo()
    sub.box((0, 0, h - 0.04), (w, d, 0.08), WOOD, col)
    for sx in (-1, 1):
        for sy in (-1, 1):
            sub.box((sx * (w / 2 - 0.08), sy * (d / 2 - 0.08), (h - 0.08) / 2), (0.08, 0.08, h - 0.08), WOOD, WOOD_D, skip=('-z',))
    merge(G, sub, c[0], c[1], c[2], rz)


def spear(G, base, top, r=0.025):
    base, top = Vector(base), Vector(top)
    d = (top - base).normalized()
    tube(G, base, top, r, 5, WOOD, WOOD_D)
    tube(G, top, top + d * 0.35, r * 2.6, 4, METAL, (0.62, 0.62, 0.64), r1=0.0)


def shield(G, c, normal, r=0.42, col=(0.62, 0.12, 0.1), col2=(0.92, 0.88, 0.78)):
    """Escudo redondo pintado com umbo de ferro."""
    n = Vector(normal).normalized(); c = Vector(c)
    tube(G, c - n * 0.03, c, r, 12, WOOD, col, smooth=False, cap_col=col)
    tube(G, c, c + n * 0.005, r * 0.62, 12, ROUGH, col2, caps=True, smooth=False)
    tube(G, c + n * 0.005, c + n * 0.008, r * 0.42, 12, ROUGH, col, caps=True, smooth=False)
    tube(G, c + n * 0.008, c + n * 0.09, r * 0.16, 8, METAL, (0.55, 0.55, 0.57), r1=r * 0.06)
