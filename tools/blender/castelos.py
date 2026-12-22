"""Torres e paços próprios de cada castelo da raia, para juntar aos módulos de muralhas.py.

O que cada um tem de seu (inventário do património, SIPA, e as descrições das câmaras):
  Castelo de Vide  torre de menagem retangular no ângulo sul, com janelões de assento em três faces, ameias
                   estreitas de remate piramidal e duas saídas telhadas no eirado
  Elvas            torre de menagem de 9 × 8 varas com ameias largas, torre mais baixa do outro lado da porta e balcão
                   entre as duas, torre poligonal de nove faces com dois níveis de troneiras, cúpula de pedra e
                   lanternim (1488-90), torres lisas e casa do alcaide
  Campo Maior      torres retangulares com ameias chanfradas, uma com janela manuelina, a torre facetada
                   da porta da vila com as armas de D. Manuel, e a torre de menagem que explodiu em 1732. Dela só se
                   sabe que era grande: aqui segue as torres dionisinas de Beja e Estremoz.
Depois conferido com as fotografias do Wikimedia Commons (categorias «Castelo de Elvas» e «Castelo de Campo Maior»).

Mesmas convenções de muralhas.py: a face de fora é -y e o módulo entra 4 m no chão.
Saída: public/models/forte_<i>.* e fortes_<castelo>.json
Correr: ~/bpyenv/bin/python tools/blender/castelos.py     (RAIA_ONLY=nome,nome refaz alguns)
"""
import sys, os, math, json, random, time
sys.path.insert(0, os.path.dirname(__file__))
import edificios
from edificios import make, posts
from common import *
from geo2 import *
from PIL import Image

BURY, UVB = -4.0, -1.5
ASHLAR = (1.2, 1.17, 1.1)          # cantaria aparelhada, mais clara
MARBLE = (0.95, 0.93, 0.88)
LIME = (0.97, 0.96, 0.92)
OUT4 = [(0, -1, 0), (1, 0, 0), (0, 1, 0), (-1, 0, 0)]


def ring4(w, d, o=0.0):
    return [(-w / 2 - o, -d / 2 - o), (w / 2 + o, -d / 2 - o), (w / 2 + o, d / 2 + o), (-w / 2 - o, d / 2 + o)]


def body(G, W, D, H, ops=({}, {}, {}, {}), zb=1.8, batter=0.8, high=False):
    """Corpo de torre: talude até zb, e quatro panos lisos com os vãos dados por face (frente, +x, trás, -x)."""
    mid = batter * (zb - UVB) / (zb - BURY)
    for (za, oa), (zc, oc) in (((BURY, batter), (UVB, mid)), ((UVB, mid), (zb, 0.0))):
        A, B = ring4(W, D, oa), ring4(W, D, oc)
        for k in range(4):
            k1 = (k + 1) % 4
            G.quad_out([(*A[k], za), (*A[k1], za), (*B[k1], zc), (*B[k], zc)], OUT4[k], GRANITE)
    for k in range(4):
        L, off = (W, D / 2) if k % 2 == 0 else (D, W / 2)
        sub = Geo()
        wall(sub, -L / 2, L / 2, zb, H, list(ops[k]) if ops[k] else [], 0.7, GRANITE)
        for o in ops[k] or []:
            if o.get('trim'): dress(sub, o, high)
        merge(G, merge(Geo(), sub, 0, -off), 0, 0, 0, k * math.pi / 2)
    if high:
        quoins(G, W, D, zb - 0.6, H - 0.3)


def dress(G, o, high):
    """Cantaria à volta de um vão; 'mainel' põe um colunelo ao meio com dois arquinhos (janelão)."""
    x, w, sill, spring, kind = o['x'], o['w'], o.get('sill', 0.0), o['spring'], o.get('kind', 'rect')
    mat, col = (ROUGH, MARBLE) if o['trim'] == 'marmore' else (GRANITE, ASHLAR)
    archivolt(G, x, w, spring, kind, o.get('rings', 1), y0=-0.06, step=0.3, proud=0.06, mat=mat, col=col, z0=sill)
    if sill > 0.3: G.box((x, -0.12, sill - 0.12), (w + 0.9, 0.3, 0.24), mat, col, skip=('+y',))
    if o.get('mainel'):
        zt = arch_apex(w, spring, kind)
        tube(G, (x, 0.22, sill), (x, 0.22, spring - 0.05), 0.09, 8 if high else 5, mat, col, smooth=False)
        G.box((x, 0.22, spring), (0.34, 0.3, 0.16), mat, col)
        for s in (-1, 1):  # arquinhos: duas aduelas grossas de cada lado
            beam(G, (x + s * w / 2, 0.22, spring - 0.05), (x + s * w / 4, 0.22, spring + w * 0.24), 0.16, 0.2, mat, col)
            beam(G, (x + s * w / 4, 0.22, spring + w * 0.24), (x, 0.22, spring + 0.05), 0.16, 0.2, mat, col)
        G.box((x, 0.24, (spring + w * 0.24 + zt) / 2), (0.16, 0.16, zt - spring - w * 0.24), mat, col)


def quoins(G, W, D, z0, z1, h=0.55):
    """Cunhais de cantaria: silhares alternados, compridos ora de um lado ora do outro."""
    n = int((z1 - z0) / h)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for k in range(n):
                a, b = (1.15, 0.62) if k % 2 else (0.62, 1.15)
                g = 0.94 + 0.12 * ((k * 7 + (sx + 1) * 3 + sy) % 5) / 4
                G.box((sx * (W / 2 - a / 2 + 0.05), sy * (D / 2 - b / 2 + 0.05), z0 + (k + 0.5) * h), (a, b, h - 0.06), GRANITE, tuple(c * g for c in ASHLAR))


def slit(G, side, off, u, z, hw=0.09, hh=0.7, cross=False):
    """Seteira escura na face `side` (0 frente...), a u metros do meio."""
    sub = Geo()
    y = -off - 0.012
    sub.quad_out([(u - hw, y, z - hh), (u + hw, y, z - hh), (u + hw, y, z + hh), (u - hw, y, z + hh)], (0, -1, 0), DARK, BLACK)
    if cross: sub.quad_out([(u - 0.34, y - 0.004, z + 0.12), (u + 0.34, y - 0.004, z + 0.12), (u + 0.34, y - 0.004, z + 0.3), (u - 0.34, y - 0.004, z + 0.3)], (0, -1, 0), DARK, BLACK)
    merge(G, sub, 0, 0, 0, side * math.pi / 2)


def terrace(G, W, D, H, t=0.7, drop=1.0, floor=GRANITE, col=(0.95, 0.93, 0.9)):
    """Eirado: chão recolhido, face de dentro do parapeito e capeamento."""
    O, I = ring4(W, D), ring4(W - 2 * t, D - 2 * t)
    G.quad_out([(*p, H - drop) for p in I], (0, 0, 1), floor, col)
    for k in range(4):
        k1 = (k + 1) % 4
        G.quad_out([(*I[k], H - drop), (*I[k1], H - drop), (*I[k1], H), (*I[k], H)], tuple(-c for c in OUT4[k]), GRANITE)
        G.quad_out([(*O[k], H), (*O[k1], H), (*I[k1], H), (*I[k], H)], (0, 0, 1), GRANITE, (1.05, 1.05, 1.03))


def merlons(G, W, D, H, kind='larga', t=0.7):
    """Ameias nas quatro faces: 'larga' com seteira, 'piramide' estreita com remate piramidal, 'cunha' com o alto
    chanfrado e uma em cada canto (as de Campo Maior)."""
    if kind == 'cunha': return wedges(G, W, D, H, t)
    w, h, gap = (1.15, 1.2, 2.2) if kind == 'larga' else (0.85, 1.0, 1.6)
    for k in range(4):
        L, off = (W, D / 2) if k % 2 == 0 else (D, W / 2)
        n = max(2, round(L / gap))
        sub = Geo()
        for i in range(n):
            c = -L / 2 + (i + 0.5) * L / n
            if kind == 'larga':
                sub.box((c, -off + t / 2, H + h / 2), (w, t, h), GRANITE, skip=('-z',))
                sub.quad_out([(c - 0.06, -off - 0.012, H + 0.2), (c + 0.06, -off - 0.012, H + 0.2), (c + 0.06, -off - 0.012, H + 0.95), (c - 0.06, -off - 0.012, H + 0.95)], (0, -1, 0), DARK, BLACK)
            else:
                sub.box((c, -off + t / 2, H + h / 2), (w, t, h), GRANITE, skip=('-z', '+z'))
                b = [Vector((c + sx * (w / 2 + 0.06), -off + t / 2 + sy * (t / 2 + 0.06), H + h)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                ap = Vector((c, -off + t / 2, H + h + 0.65))
                for j in range(4): face_out(G=sub, pts=[b[j], b[(j + 1) % 4], ap], out=(b[j] + b[(j + 1) % 4]) / 2 - Vector((c, -off + t / 2, H + h - 0.5)), mat=GRANITE, col=ASHLAR)
        merge(G, sub, 0, 0, 0, k * math.pi / 2)


def wedges(G, W, D, H, t=0.7, w=0.95, h=0.85, c=0.62):
    def one(x, y, wx, wy, up):
        G.box((x, y, H + h * up / 2), (wx, wy, h * up), GRANITE, skip=('-z', '+z'))
        lo = [(x + sx * (wx / 2 + 0.07), y + sy * (wy / 2 + 0.07)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        hi = [(x + sx * wx * 0.3, y + sy * wy * 0.24) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        z = H + h * up
        for k in range(4):
            k1 = (k + 1) % 4
            G.quad_out([(*lo[k], z), (*lo[k1], z), (*hi[k1], z + c), (*hi[k], z + c)], OUT4[k], GRANITE, ASHLAR)
        G.quad_out([(*q, z + c) for q in hi], (0, 0, 1), GRANITE, ASHLAR)
    for sx in (-1, 1):
        for sy in (-1, 1): one(sx * (W / 2 - w / 2), sy * (D / 2 - w / 2), w, w, 1.18)
    for L, M, turn in ((W, D, False), (D, W, True)):
        n = max(1, round((L - 2 * w) / 1.75) - 1)
        for i in range(n):
            a = -L / 2 + w + (i + 1) * (L - 2 * w) / (n + 1)
            for s in (-1, 1):
                b = s * (M / 2 - t / 2)
                one(*((b, a, t, w * 0.86) if turn else (a, b, w * 0.86, t)), 1.0)


def cord(G, W, D, z, out=0.18, h=0.24, col=(1.12, 1.1, 1.04)):
    band(G, 0, 0, W + 2 * out, D + 2 * out, z - h / 2, z + h / 2, GRANITE, col, inner=out)


def balcony(G, side, off, z, w=2.6, d=0.8, high=False):
    """Balcão com matacães sobre três mísulas."""
    sub = Geo()
    sub.box((0, -off - d / 2, z + 0.95), (w, d, 1.9), GRANITE)
    sub.box((0, -off - d / 2 - 0.04, z + 1.95), (w + 0.16, d + 0.12, 0.14), GRANITE, ASHLAR, skip=('+y',))
    for k in (-1, 0, 1):
        sub.box((k * (w / 2 - 0.2), -off - d * 0.34, z - 0.3), (0.34, d * 0.68, 0.6), GRANITE, ASHLAR, skip=('+z', '+y'))
        if high: sub.box((k * (w / 2 - 0.2), -off - d * 0.2, z - 0.72), (0.34, d * 0.4, 0.36), GRANITE, ASHLAR, skip=('+z', '+y'))
    y = -off - d - 0.012
    for u in (-0.7, 0.7): sub.quad_out([(u - 0.07, y, z + 0.5), (u + 0.07, y, z + 0.5), (u + 0.07, y, z + 1.4), (u - 0.07, y, z + 1.4)], (0, -1, 0), DARK, BLACK)
    merge(G, sub, 0, 0, 0, side * math.pi / 2)


def arms(G, x, y, z, s=1.0, high=False, crown=True):
    """Armas reais numa lápide de mármore: escudo branco com cinco escudetes azuis e bordadura vermelha."""
    G.box((x, y - 0.1, z), (1.9 * s, 0.2, 2.3 * s), ROUGH, MARBLE, skip=('+y',))
    yy = y - 0.21
    def sh(w, h, dy, col, cz=0.0):
        pts = [(x - w, yy - dy, z + cz + h), (x + w, yy - dy, z + cz + h), (x + w, yy - dy, z + cz - h * 0.25), (x + w * 0.55, yy - dy, z + cz - h * 0.8), (x, yy - dy, z + cz - h), (x - w * 0.55, yy - dy, z + cz - h * 0.8), (x - w, yy - dy, z + cz - h * 0.25)]
        G.quad_out(pts, (0, -1, 0), CLOTH, col)
    sh(0.66 * s, 0.8 * s, 0.02, (0.78, 0.1, 0.08), -0.12 * s)
    sh(0.44 * s, 0.56 * s, 0.04, (0.97, 0.95, 0.9), -0.1 * s)
    for dx, dz in ((0, 0.02), (-0.24, 0.02), (0.24, 0.02), (0, 0.3), (0, -0.26)):
        G.box((x + dx * s, yy - 0.06, z + (dz - 0.12) * s), (0.17 * s, 0.04, 0.22 * s), CLOTH, (0.1, 0.24, 0.72), skip=('+y',))
    if high:
        for k in range(7):  # castelos de ouro na bordadura
            a = -0.5 + k * math.pi * 1.32 / 6
            G.box((x + math.cos(a) * 0.55 * s, yy - 0.05, z - 0.1 * s + math.sin(a) * 0.64 * s), (0.1 * s, 0.03, 0.12 * s), CLOTH, (0.98, 0.78, 0.2), skip=('+y',))
    if crown:
        G.box((x, yy - 0.05, z + 0.82 * s), (0.9 * s, 0.08, 0.16 * s), CLOTH, (0.98, 0.78, 0.2), skip=('+y',))
        for k in (-1, 0, 1): G.box((x + k * 0.34 * s, yy - 0.05, z + 1.0 * s), (0.14 * s, 0.08, 0.24 * s), CLOTH, (0.98, 0.78, 0.2), skip=('+y',))


# ------------------------------------------------------------------ Castelo de Vide

def menagem_vide(high, rng):
    """Retangular, no ângulo sul: maciça até ao adarve, sala abobadada com janelões e eirado com duas saídas telhadas."""
    G = Geo()
    W, D, H = 13.0, 10.5, 21.0
    big = lambda x: dict(x=x, w=2.0, sill=11.4, spring=14.0, kind='pointed', depth=1.0, trim='cantaria', mainel=True, rings=2)
    door = dict(x=2.6, w=1.4, sill=8.0, spring=10.2, kind='round', depth=0.9, trim='cantaria', back=WOOD, back_col=(0.42, 0.24, 0.12))
    body(G, W, D, H, ([big(0.0)], [big(0.0)], [door], [big(0.0)]), zb=2.4, batter=1.1, high=high)
    for k, off, u in ((0, D / 2, -4.2), (0, D / 2, 4.2), (1, W / 2, -3.2), (3, W / 2, 3.2), (2, D / 2, -3.6)):
        slit(G, k, off, u, 6.2)
        slit(G, k, off, u, 17.4)
    cord(G, W, D, H - 1.3)
    terrace(G, W, D, H, floor=TILE, col=(0.8, 0.46, 0.3))
    merlons(G, W, D, H, 'piramide')
    for sx in (-1, 1):  # saídas das duas escadas de caracol
        x, y = sx * (W / 2 - 2.2), D / 2 - 2.1
        block(G, x, y, 2.2, 2.2, H - 1.0, H + 1.5, GRANITE, top=False)
        G.quad_out([(x - 0.4, y - 1.112, H - 0.95), (x + 0.4, y - 1.112, H - 0.95), (x + 0.4, y - 1.112, H + 0.9), (x - 0.4, y - 1.112, H + 0.9)], (0, -1, 0), WOOD, (0.4, 0.24, 0.13))
        pyramid_roof(G, x, y, 2.2, H + 1.5, 1.5, high, rng, o=0.25)
    return G


# ------------------------------------------------------------------ Elvas

def menagem_elvas(high, rng):
    """Torre lisa de alvenaria dourada com cunhais, ameias largas e poucas frestas; a porta alta dá para o balcão."""
    G = Geo()
    W, D, H = 11.0, 10.0, 18.5
    door = dict(x=2.6, w=1.5, sill=9.0, spring=10.9, kind='round', depth=0.9, trim='cantaria', back=WOOD, back_col=(0.3, 0.18, 0.1))
    win = dict(x=0.0, w=1.1, sill=12.6, spring=14.0, kind='round', depth=0.8, trim='cantaria')
    # a face +x é a que olha para a porta do castelo quando a torre está virada para fora
    body(G, W, D, H, ([], [door], [win], []), zb=2.2, batter=0.9, high=high)
    for k in range(4):
        off = D / 2 if k % 2 == 0 else W / 2
        for u, z in ((-2.4, 7.4), (0.6, 14.9)): slit(G, k, off, u, z)
    terrace(G, W, D, H, drop=1.0)
    merlons(G, W, D, H)
    return G


def torre_porta(high, rng):
    """A torre mais baixa que, com a menagem, aperta a porta de Elvas."""
    G = Geo()
    W, D, H = 7.0, 6.4, 13.6
    body(G, W, D, H, zb=1.8, batter=0.7, high=high)
    for k in range(4): slit(G, k, D / 2 if k % 2 == 0 else W / 2, 0.4, 8.8)
    terrace(G, W, D, H)
    merlons(G, W, D, H)
    return G


def balcao(high, rng):
    """Balcão de matacães por cima da porta, de torre a torre: posto no mesmo sítio e rumo do módulo 'porta'."""
    G = Geo()
    w, y, z = 6.6, -1.2, 6.5
    for k in range(6): # mísulas de dois degraus
        x = -w / 2 + 0.55 + k * (w - 1.1) / 5
        G.box((x, y - 0.55, z - 0.2), (0.42, 1.1, 0.42), GRANITE, ASHLAR, skip=('+z', '+y'))
        G.box((x, y - 0.3, z - 0.58), (0.42, 0.6, 0.36), GRANITE, ASHLAR, skip=('+z', '+y'))
    G.box((0, y - 0.65, z + 0.12), (w, 1.3, 0.24), GRANITE, ASHLAR)
    G.box((0, y - 1.05, z + 0.72), (w, 0.5, 1.0), GRANITE, skip=('-z',))
    for k in range(4): G.box((-w / 2 + 0.55 + k * (w - 1.1) / 3, y - 1.05, z + 1.6), (0.9, 0.5, 0.8), GRANITE, skip=('-z',))
    return G


def prism(G, n, R, H, zb=1.8, batter=0.8, rot=0.0):
    """Corpo de torre facetada de n faces (uma delas virada para -y)."""
    a0 = -math.pi / 2 - math.pi / n + rot
    pt = lambda k, r, z: (math.cos(a0 + 2 * math.pi * k / n) * r, math.sin(a0 + 2 * math.pi * k / n) * r, z)
    mid = batter * (zb - UVB) / (zb - BURY)
    for (za, ra), (zc, rc) in (((BURY, R + batter), (UVB, R + mid)), ((UVB, R + mid), (zb, R)), ((zb, R), (H, R))):
        for k in range(n):
            a = a0 + 2 * math.pi * (k + 0.5) / n
            G.quad_out([pt(k, ra, za), pt(k + 1, ra, za), pt(k + 1, rc, zc), pt(k, rc, zc)], (math.cos(a), math.sin(a), 0.1), GRANITE)
    return pt, a0


def face_frame(n, R, a0, k):
    """Meio da face k: centro (distância ao eixo) e ângulo que leva -y para essa face."""
    a = a0 + 2 * math.pi * (k + 0.5) / n
    return R * math.cos(math.pi / n), a + math.pi / 2


def facet_top(G, pt, n, R, a0, H, t=0.75, drop=1.0, merl=2, kind='larga'):
    """Eirado, parapeito e ameias de uma torre facetada."""
    r = R - t / math.cos(math.pi / n)
    G.quad_out([pt(k, r, H - drop) for k in range(n)], (0, 0, 1), GRANITE, (0.95, 0.93, 0.9))
    side = 2 * R * math.sin(math.pi / n)
    for k in range(n):
        a = a0 + 2 * math.pi * (k + 0.5) / n
        G.quad_out([pt(k, r, H - drop), pt(k + 1, r, H - drop), pt(k + 1, r, H), pt(k, r, H)], (-math.cos(a), -math.sin(a), 0), GRANITE)
        G.quad_out([pt(k, R, H), pt(k + 1, R, H), pt(k + 1, r, H), pt(k, r, H)], (0, 0, 1), GRANITE, (1.05, 1.05, 1.03))
        off, rz = face_frame(n, R, a0, k)
        sub = Geo()
        for i in range(merl):
            c = (i + 0.5 - merl / 2) * side / merl
            sub.box((c, -off + t / 2, H + 0.6), (side / merl * (0.84 if kind == 'cega' else 0.6), t, 1.2), GRANITE, skip=('-z',))
            sub.quad_out([(c - 0.06, -off - 0.012, H + 0.2), (c + 0.06, -off - 0.012, H + 0.2), (c + 0.06, -off - 0.012, H + 0.95), (c - 0.06, -off - 0.012, H + 0.95)], (0, -1, 0), DARK, BLACK)
        merge(G, sub, 0, 0, 0, rz)


def troneira(G, off, u, z, high):
    """Troneira cruzetada: boca redonda para o trom e fresta em cruz por cima."""
    tube(G, (u, -off + 0.02, z), (u, -off - 0.07, z), 0.5, 14 if high else 8, GRANITE, ASHLAR, smooth=False)
    tube(G, (u, -off - 0.07, z), (u, -off - 0.085, z), 0.3, 14 if high else 8, DARK, BLACK, smooth=False)
    for w, h, dz in ((0.12, 1.0, 1.15), (0.6, 0.12, 1.25)):
        G.quad_out([(u - w / 2, -off - 0.012 - dz * 0.004, z + dz - h / 2), (u + w / 2, -off - 0.012 - dz * 0.004, z + dz - h / 2), (u + w / 2, -off - 0.012 - dz * 0.004, z + dz + h / 2), (u - w / 2, -off - 0.012 - dz * 0.004, z + dz + h / 2)], (0, -1, 0), DARK, BLACK)


def poligonal(high, rng):
    """Torre de nove faces de 1488-90: dois níveis de troneiras, cúpula de pedra e lanternim."""
    G = Geo()
    n, R, H = 9, 6.2, 10.5
    pt, a0 = prism(G, n, R, H, 2.0, 1.0)
    for k in range(n):
        off, rz = face_frame(n, R, a0, k)
        sub = Geo()
        for z in (3.0, 6.8): troneira(sub, off, 0.0, z, high)
        merge(G, sub, 0, 0, 0, rz)
    for z in (5.6, H - 1.0): lathe(G, (0, 0, 0), [(R, z - 0.12), (R + 0.2, z - 0.12), (R + 0.2, z + 0.12), (R, z + 0.12)], n, GRANITE, (1.12, 1.1, 1.04), smooth=False, rot0=a0)
    facet_top(G, pt, n, R, a0, H, drop=0.7, merl=1, kind='cega')
    # cúpula lisa de argamassa a nascer do eirado, e o lanternim de quatro pilastras
    m, stone = 20 if high else 12, (0.92, 0.9, 0.84)
    lathe(G, (0, 0, 0), [(4.75, H - 0.7), (4.75, H + 0.1), (4.5, H + 0.1)], m, GRANITE, stone)
    ellipsoid(G, (0, 0, H + 0.1), 4.5, 4.5, 3.5, GRANITE, stone, m, 7 if high else 4, bottom=0.0)
    z = H + 3.35
    lathe(G, (0, 0, 0), [(0.78, z), (0.78, z + 1.9), (1.05, z + 1.9), (1.05, z + 2.08), (0.0, z + 2.08)], 10 if high else 8, GRANITE, stone)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        G.box((math.cos(a) * 0.82, math.sin(a) * 0.82, z + 1.0), (0.34, 0.34, 2.0), GRANITE, stone, rz=a, skip=('-z', '+z'))
        sub = Geo(); sub.quad_out([(-0.09, -0.8, z + 0.6), (0.09, -0.8, z + 0.6), (0.09, -0.8, z + 1.6), (-0.09, -0.8, z + 1.6)], (0, -1, 0), DARK, BLACK)
        merge(G, sub, 0, 0, 0, k * math.pi / 2)
    ellipsoid(G, (0, 0, z + 2.05), 0.8, 0.8, 0.72, GRANITE, stone, 10 if high else 8, 4, bottom=0.0)
    return G


def torre_lisa(high, rng):
    """Torre retangular de parapeito liso, sem ameias, como as duas da frente noroeste de Elvas."""
    G = Geo()
    W, D, H = 6.2, 5.6, 12.0
    body(G, W, D, H, zb=1.8, batter=0.7, high=high)
    for k in range(4):
        off = D / 2 if k % 2 == 0 else W / 2
        slit(G, k, off, 0.0, 4.8); slit(G, k, off, 0.0, 9.6, cross=True)
    cord(G, W, D, H - 1.35)
    terrace(G, W, D, H)
    band(G, 0, 0, W + 0.24, D + 0.24, H - 0.05, H + 0.16, GRANITE, ASHLAR, inner=0.8)
    return G


def paco(high, rng):
    """Casa do alcaide: dois pisos caiados, alpendre de arcos em baixo e varanda de colunas em cima. Frente = -y."""
    G = Geo()
    W, D, H, F = 13.0, 6.4, 6.6, 3.4
    arcs = [dict(x=x, w=1.9, sill=0.1, spring=1.7, kind='round', depth=1.4, back=CAL if x else WOOD, back_col=(0.86, 0.84, 0.78) if x else (0.42, 0.24, 0.12)) for x in (-4.6, -2.3, 0.0)]
    wins = [dict(x=4.0, w=1.0, sill=1.1, spring=2.3, kind='rect', depth=0.35, back=WOOD, back_col=(0.12, 0.4, 0.24))]
    sub = Geo()
    wall(sub, -W / 2, W / 2, -2.0, F, arcs + wins, 1.4, CAL)
    for o in arcs: archivolt(sub, o['x'], 1.9, 1.7, 'round', 1, y0=-0.05, step=0.22, proud=0.0, z0=0.1)
    frame(sub, 4.0, 1.0, 1.1, 2.3, y=-0.03)
    up = [dict(x=x, w=1.0, sill=F + 0.9, spring=F + 2.2, kind='rect', depth=0.35, back=WOOD, back_col=(0.12, 0.4, 0.24)) for x in (3.1, 5.0)]
    wall(sub, 1.2, W / 2, F, H, up, 0.35, CAL)
    for o in up: frame(sub, o['x'], 1.0, F + 0.9, F + 2.2, y=-0.03)
    # varanda: guarda, colunas de mármore e parede recolhida
    vquad(sub, (-W / 2, 0), (1.2, 0), F, F + 0.95, (0, -1, 0), CAL)
    sub.box(((1.2 - W / 2) / 2, 0.12, F + 1.0), (W / 2 + 1.2, 0.4, 0.14), GRANITE, ASHLAR)
    sub.quad_out([(-W / 2, 1.9, F + 0.9), (1.2, 1.9, F + 0.9), (1.2, 1.9, H), (-W / 2, 1.9, H)], (0, -1, 0), CAL, (0.86, 0.84, 0.78))
    sub.quad_out([(1.2, 0, F + 0.9), (1.2, 1.9, F + 0.9), (1.2, 1.9, H), (1.2, 0, H)], (-1, 0, 0), CAL, (0.9, 0.88, 0.82))
    sub.quad_out([(-W / 2, 0, F + 0.95), (1.2, 0, F + 0.95), (1.2, 1.9, F + 0.95), (-W / 2, 1.9, F + 0.95)], (0, 0, 1), CAL, (0.7, 0.68, 0.64))
    sub.quad_out([(-3.4, 1.88, F + 0.95), (-2.4, 1.88, F + 0.95), (-2.4, 1.88, F + 2.7), (-3.4, 1.88, F + 2.7)], (0, -1, 0), WOOD, (0.42, 0.24, 0.12))
    for x in (-6.2, -4.1, -2.0, 0.1):
        tube(sub, (x, 0.18, F + 1.05), (x, 0.18, H - 0.35), 0.13, 8 if high else 6, ROUGH, MARBLE, smooth=False)
        sub.box((x, 0.18, H - 0.3), (0.4, 0.4, 0.2), ROUGH, MARBLE)
    sub.box(((1.2 - W / 2) / 2, 0.15, H - 0.1), (W / 2 + 1.2, 0.3, 0.24), WOOD, WOOD_D)
    merge(G, sub, 0, -D / 2)
    sub = Geo(); wall(sub, -W / 2, W / 2, -2.0, H, [dict(x=x, w=0.9, sill=F + 0.9, spring=F + 2.0, kind='rect', depth=0.3, back=WOOD, back_col=(0.12, 0.4, 0.24)) for x in (-3.5, 0.5, 4.0)], 0.3, CAL)
    merge(G, sub, 0, D / 2, 0, math.pi)
    for s in (-1, 1):
        sub = Geo(); wall(sub, -D / 2, D / 2, -2.0, H, [], 0.3, CAL)
        sub.quad_out([(-D / 2, 0, H), (D / 2, 0, H), (0, 0, H + 1.9)], (0, -1, 0), CAL)
        merge(G, sub, s * W / 2, 0, 0, s * math.pi / 2)
    block(G, 0, D / 2 + 0.02, W - 0.2, 0.06, -0.2, 0.85, TRIM); block(G, W / 2 + 0.02, 0, 0.06, D - 0.2, -0.2, 0.85, TRIM); block(G, -W / 2 - 0.02, 0, 0.06, D - 0.2, -0.2, 0.85, TRIM)
    gable_roof(G, 0, 0, W, D, H, 2.1, high, rng, og=0.3, oe=0.5)
    G.box((4.6, 1.2, H + 1.9), (1.3, 1.1, 2.6), CAL, LIME, skip=('-z',)); G.box((4.6, 1.2, H + 3.3), (1.6, 1.4, 0.24), CAL, LIME)
    return G


# ------------------------------------------------------------------ Campo Maior

def esbelta(window):
    def fn(high, rng):
        """Torre retangular mais alta do que a muralha, de alvenaria com cunhais de granito e ameias chanfradas."""
        G = Geo()
        W, D, H = 6.6, 6.0, 14.6
        ops = [[], [], [dict(x=0.0, w=1.0, sill=7.0, spring=8.7, kind='round', depth=0.7, back=WOOD, back_col=(0.42, 0.24, 0.12))], []]
        if window: ops[0] = [dict(x=0.0, w=1.5, sill=10.3, spring=12.0, kind='round', depth=0.6)]
        body(G, W, D, H, ops, zb=1.8, batter=0.7, high=high)
        for k in range(4):
            off = D / 2 if k % 2 == 0 else W / 2
            slit(G, k, off, 0.3, 5.4)
            if k % 2 or not window and k == 0: slit(G, k, off, -0.2, 11.2, hw=0.26, hh=0.55)
        if window:  # janela manuelina: moldura lavrada, arco conopial e peitoril de painel
            y = -D / 2
            for sx in (-1, 1):
                x = sx * 1.08
                G.box((x, y - 0.12, 11.25), (0.3, 0.26, 4.3), ROUGH, MARBLE, skip=('+y',))
                tube(G, (sx * 0.84, y - 0.16, 10.2), (sx * 0.84, y - 0.16, 12.1), 0.1, 8 if high else 5, ROUGH, MARBLE, smooth=False)
                beam(G, (sx * 0.84, y - 0.14, 12.1), (sx * 0.5, y - 0.14, 12.78), 0.2, 0.2, ROUGH, MARBLE)
                beam(G, (sx * 0.5, y - 0.14, 12.78), (0, y - 0.14, 13.3), 0.2, 0.2, ROUGH, MARBLE)
                ellipsoid(G, (x, y - 0.14, 13.55), 0.18, 0.18, 0.3, ROUGH, MARBLE, 7, 4)
            G.box((0, y - 0.16, 10.2), (2.5, 0.36, 0.2), ROUGH, MARBLE, skip=('+y',))
            G.box((0, y - 0.08, 9.65), (2.1, 0.18, 0.95), ROUGH, tuple(c * 0.86 for c in MARBLE), skip=('+y',))
            G.box((0, y - 0.14, 9.1), (2.5, 0.3, 0.2), ROUGH, MARBLE, skip=('+y',))
            G.box((0, y - 0.12, 13.4), (2.3, 0.24, 0.16), ROUGH, MARBLE, skip=('+y',))
            ellipsoid(G, (0, y - 0.16, 13.45), 0.2, 0.16, 0.34, ROUGH, MARBLE, 7, 4)
            if high:
                for k in range(6): ellipsoid(G, (-0.8 + k * 0.32, y - 0.18, 9.65), 0.12, 0.05, 0.26, ROUGH, MARBLE, 6, 3)
        terrace(G, W, D, H)
        merlons(G, W, D, H, 'cunha')
        return G
    return fn


def menagem_cm(high, rng):
    """A que explodiu em 1732. Ninguém a desenhou com medidas: corpo dionisino com balcões e um andar recolhido por cima."""
    G = Geo()
    W, H = 12.0, 18.0
    win = dict(x=0.0, w=1.5, sill=12.2, spring=14.2, kind='pointed', depth=0.9, trim='cantaria', mainel=True)
    door = dict(x=2.0, w=1.5, sill=7.0, spring=9.2, kind='pointed', depth=0.9, trim='cantaria', back=WOOD, back_col=(0.42, 0.24, 0.12))
    body(G, W, W, H, ([], [win], [door], [win]), zb=2.4, batter=1.1, high=high)
    for k in range(4):
        for u in (-3.6, 3.6): slit(G, k, W / 2, u, 6.0); slit(G, k, W / 2, u, 11.0)
    cord(G, W, W, 9.4); cord(G, W, W, H - 1.2)
    balcony(G, 0, W / 2, 12.4, 3.0, 0.95, high); balcony(G, 2, W / 2, 13.4, 3.0, 0.95, high)
    terrace(G, W, W, H)
    merlons(G, W, W, H, 'cunha')
    w, z0, z1 = 7.4, H - 1.0, H + 5.2
    sub = Geo()
    for k in range(4):
        s = Geo(); wall(s, -w / 2, w / 2, z0, z1, [dict(x=0.0, w=1.1, sill=H + 1.4, spring=H + 2.8, kind='pointed', depth=0.6, trim='cantaria')], 0.6, GRANITE)
        dress(s, dict(x=0.0, w=1.1, sill=H + 1.4, spring=H + 2.8, kind='pointed', trim='cantaria'), high)
        merge(sub, merge(Geo(), s, 0, -w / 2), 0, 0, 0, k * math.pi / 2)
    if high: quoins(sub, w, w, H - 0.6, z1 - 0.3)
    merge(G, sub)
    cord(G, w, w, z1 - 1.1); terrace(G, w, w, z1); merlons(G, w, w, z1, 'cunha')
    return G


def facetada(high, rng):
    """Torre oitavada da porta da vila velha, com as armas de D. Manuel."""
    G = Geo()
    n, R, H = 8, 4.0, 12.5
    pt, a0 = prism(G, n, R, H, 1.8, 0.8)
    for k in range(n):
        off, rz = face_frame(n, R, a0, k)
        sub = Geo()
        if k % 2 == 0:
            if k: troneira(sub, off, 0.0, 6.6, high)
        else:
            y = -off - 0.012
            for z in (4.4, 9.0): sub.quad_out([(-0.08, y, z - 0.65), (0.08, y, z - 0.65), (0.08, y, z + 0.65), (-0.08, y, z + 0.65)], (0, -1, 0), DARK, BLACK)
        merge(G, sub, 0, 0, 0, rz)
    off, _ = face_frame(n, R, a0, 0)
    arms(G, 0, -off, 7.4, 1.0, high)
    for z in (3.4, H - 1.3): lathe(G, (0, 0, 0), [(R, z - 0.12), (R + 0.2, z - 0.12), (R + 0.2, z + 0.12), (R, z + 0.12)], n, GRANITE, (1.12, 1.1, 1.04), smooth=False, rot0=a0)
    facet_top(G, pt, n, R, a0, H, merl=1)
    return G


def brasao(high, rng):
    """Lápide com as armas reais por cima de uma porta: posta no mesmo sítio e rumo do módulo 'porta'."""
    G = Geo()
    arms(G, 0, -1.2, 6.55, 0.78, high)
    return G


HID = lambda c, n: c.z < UVB + 1e-3
ST = dict(tint=(TRIM, GRANITE), hidden=HID, ext=0.2, ray=0.6, wobble=0.03, lean=0.0, sat=1.2, bevel=0.05)
# (nome, função, textura, opções, medidas); os números começam depois dos cinco módulos comuns.
MODULES = [
    ('menagem_vide', menagem_vide, 1024, ST, dict(W=13.0, D=10.5, H=21.0, floor=20.0)),
    ('menagem_elvas', menagem_elvas, 1024, ST, dict(W=11.0, D=10.0, H=18.5, floor=17.5)),
    ('poligonal', poligonal, 1024, ST, dict(D=12.4, H=10.5)),
    ('torre_lisa', torre_lisa, 1024, ST, dict(W=6.2, D=5.6, H=12.0, floor=11.0)),
    ('paco', paco, 1024, dict(wobble=0.05, lean=0.003), dict(W=13.0, D=6.4, H=6.6)),
    ('esbelta', esbelta(False), 1024, ST, dict(W=6.6, D=6.0, H=14.6, floor=13.6)),
    ('esbelta_janela', esbelta(True), 1024, ST, dict(W=6.6, D=6.0, H=14.6, floor=13.6)),
    ('menagem_cm', menagem_cm, 1024, ST, dict(W=12.0, D=12.0, H=23.2, floor=22.2)),
    ('facetada', facetada, 1024, ST, dict(D=8.0, H=12.5, floor=11.5)),
    ('brasao', brasao, 256, dict(float=True, ext=0.05, ray=0.15, ao_samples=16), {}),
    ('torre_porta', torre_porta, 1024, ST, dict(W=7.0, D=6.4, H=13.6, floor=12.6)),
    ('balcao', balcao, 512, dict(tint=(TRIM, GRANITE), float=True, ext=0.1, ray=0.4, sat=1.2, bevel=0.05), {}),
]
FIRST = 5
SETS = {'vide': ['menagem_vide', 'paco', 'brasao'], 'elvas': ['menagem_elvas', 'poligonal', 'torre_lisa', 'paco', 'torre_porta', 'balcao'],
        'campomaior': ['esbelta', 'esbelta_janela', 'menagem_cm', 'facetada', 'brasao']}


def main():
    only = os.environ.get('RAIA_ONLY')
    out = os.environ.get('RAIA_OUT', OUT)
    info = {e['name']: e for f in SETS for e in (json.load(open(os.path.join(out, f'fortes_{f}.json'))) if os.path.exists(os.path.join(out, f'fortes_{f}.json')) else [])}
    for k, (name, fn, size, o, dims) in enumerate(MODULES):
        if only is not None and name not in only.split(','): continue
        t0, i = time.time(), FIRST + k
        size = min(size, edificios.SIZE)
        lo, rgba, n = make(name, fn, size, o)
        im = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8))
        im.save(os.path.join(out, f'forte_{i}.webp'), quality=84, method=5, exact=True)
        im.resize((size // 2, size // 2), Image.LANCZOS).save(os.path.join(out, f'forte_{i}_s.webp'), quality=82, method=5, exact=True)
        Image.fromarray((n * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, f'forte_{i}_n.jpg'), quality=72)
        tris = export_mesh(lo, os.path.join(out, f'forte_{i}.bin'))
        info[name] = dict(i=i, name=name, tris=tris, **dims)
        print(f'{name}: {tris} triângulos, {time.time() - t0:.1f} s', flush=True)
    for f, names in SETS.items():
        json.dump([info[n] for n in names if n in info], open(os.path.join(out, f'fortes_{f}.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
