"""Casas alentejanas modeladas e 'cozidas' no Blender.

Para cada variante: malha leve (jogo) + modelo de alto pormenor (telhas de canudo uma a uma,
molduras, peitoris, portadas, soleiras, chaminé com aberturas). Do alto pormenor para a malha leve
cozem-se: cor, oclusão de ambiente e relevo (mapa de normais). A máscara das partes pintadas
(barra, cunhais, molduras), que o jogo tinge por casa (azul, ocre, cinzento), é calculada
exatamente a partir da posição de cada texel.

Saída: public/models/casa_<i>.bin, casa_<i>.webp (cor × oclusão, alfa = máscara), casa_<i>_s.webp
(meia resolução), casa_<i>_n.jpg
e public/models/casas.json com as medidas de cada variante.
"""
import sys, os, math, json, random, time
sys.path.insert(0, os.path.dirname(__file__))
from common import *
from PIL import Image
from geo2 import tube, lathe, ellipsoid, beam, merge, archivolt, arch_pts, arch_apex

SIZE = int(os.environ.get('RAIA_TEX', '1024'))

# material slots (alto pormenor)
CAL, TRIM, TILE, STONE, WOOD, DARK, SOFFIT = range(7)

# Cores vivas, de livro ilustrado: portadas e portas pintadas, sardinheiras, cegonhas nalgumas chaminés.
GREEN, BLUE, RED, OCHRE, BROWN = (0.06, 0.46, 0.2), (0.08, 0.3, 0.72), (0.7, 0.1, 0.07), (0.9, 0.62, 0.12), (0.55, 0.28, 0.1)
VARIANTS = [
    # w (cumeeira), d, h (parede), rh (altura do telhado), andares, chaminé (x) ou None, portadas, porta,
    # vasos (janelas da frente com vasos), cegonha (ninho na chaminé), vasos grandes à porta
    dict(w=6.6, d=6.6, h=3.7, rh=1.8, storeys=1, chimney=1.4, shutter=GREEN, door=BLUE, pots=2, stork=False, doorpots=True, oven=1),
    dict(w=8.2, d=7.0, h=4.1, rh=2.0, storeys=1, chimney=-2.2, shutter=BROWN, door=GREEN, pots=2, stork=False, doorpots=False, vine=True),
    dict(w=11.0, d=6.4, h=3.8, rh=1.8, storeys=1, chimney=3.6, shutter=GREEN, door=RED, pots=3, stork=True, doorpots=True, oven=-1),
    dict(w=7.2, d=7.4, h=6.1, rh=2.2, storeys=2, chimney=-1.6, shutter=BLUE, door=OCHRE, pots=4, stork=False, doorpots=False, vine=True),
    dict(w=9.0, d=7.2, h=6.3, rh=2.3, storeys=2, chimney=2.4, shutter=BROWN, door=BLUE, pots=2, stork=True, doorpots=True),
    dict(w=7.6, d=8.0, h=4.8, rh=2.2, storeys=1, chimney=None, shutter=RED, door=GREEN, pots=2, stork=False, doorpots=True, oven=1),
]

# Uma casa própria de cada terra (casas_<terra>.json), nas medidas da casa do jogador para caber no mesmo lote.
OWN = [
    # Castelo de Vide: portais góticos de granito (a vila tem dezenas) e vasos por toda a rua
    dict(name='gotica', set='vide', w=8.2, d=7.0, h=5.9, rh=2.1, storeys=2, chimney=-2.2, shutter=BROWN, door=BROWN, pots=4, stork=False, doorpots=True, gothic=True),
    # Elvas: dois pisos, varanda de ferro sobre cachorros de mármore e faixa pintada por baixo do beirado
    dict(name='varanda', set='elvas', w=8.2, d=7.0, h=6.3, rh=2.0, storeys=2, chimney=2.3, shutter=GREEN, door=GREEN, pots=2, stork=False, doorpots=False, balcony=True, frieze=0.7),
    # Campo Maior: casa térrea de chaminé enorme, com grinaldas de flores de papel à porta (as Festas do Povo)
    dict(name='florida', set='campomaior', w=8.2, d=7.0, h=3.9, rh=2.0, storeys=1, chimney=2.2, shutter=BLUE, door=BLUE, pots=2, stork=False, doorpots=True, big=True, garland=True, barra=1.25),
]

POT = (0.8, 0.38, 0.2)
FLOWERS = [(0.95, 0.1, 0.12), (0.98, 0.32, 0.6), (0.97, 0.95, 0.9), (0.92, 0.16, 0.36), (0.98, 0.5, 0.12)]
LEAF = (0.2, 0.5, 0.14)


def flowerpot(G, x, y, z, high, rng, s=1.0):
    """Vaso de barro com sardinheira em flor, assente em (x, y, z)."""
    h = 0.17 * s
    if high:
        lathe(G, (x, y, z), [(0.0, 0), (0.075 * s, 0), (0.1 * s, h - 0.03 * s), (0.118 * s, h - 0.02 * s), (0.118 * s, h + 0.01 * s), (0.1 * s, h + 0.01 * s), (0.0, h - 0.01 * s)], 10, DARK, POT)
        for k in range(9):
            a = rng.uniform(0, 6.283); r = rng.uniform(0.02, 0.16) * s
            ellipsoid(G, (x + math.cos(a) * r, y + math.sin(a) * r, z + h + rng.uniform(0.02, 0.1) * s), 0.07 * s, 0.07 * s, 0.045 * s, DARK,
                      tuple(c * rng.uniform(0.8, 1.15) for c in LEAF), n=6, m=3)
        fc = rng.choice(FLOWERS)
        for k in range(rng.randint(4, 6)):
            a = rng.uniform(0, 6.283); r = rng.uniform(0.0, 0.13) * s
            ellipsoid(G, (x + math.cos(a) * r, y + math.sin(a) * r, z + h + rng.uniform(0.1, 0.2) * s), 0.05 * s, 0.05 * s, 0.045 * s, DARK,
                      tuple(min(1, c * rng.uniform(0.9, 1.1)) for c in fc), n=6, m=3)
    else:
        lathe(G, (x, y, z), [(0.08 * s, 0), (0.118 * s, h + 0.01 * s)], 5, DARK, POT, smooth=False)
        ellipsoid(G, (x, y, z + h + 0.01 * s), 0.2 * s, 0.2 * s, 0.24 * s, DARK, LEAF, n=6, m=2, bottom=0.0)


def stork_nest(G, x, y, z, high, rng):
    """Ninho de cegonha (ramos) com uma cegonha de pé, em cima de (x, y, z)."""
    STICK = (0.46, 0.34, 0.2)
    if high:
        for k in range(60):
            a = rng.uniform(0, 6.283); r = rng.uniform(0.35, 0.72); zz = z + rng.uniform(0.0, 0.38)
            t = Vector((-math.sin(a), math.cos(a), rng.uniform(-0.3, 0.3))).normalized() * rng.uniform(0.35, 0.6)
            c = Vector((x + math.cos(a) * r, y + math.sin(a) * r, zz))
            beam(G, c - t, c + t, 0.05, 0.05, WOOD, tuple(v * rng.uniform(0.75, 1.2) for v in STICK))
        lathe(G, (x, y, z), [(0.0, 0.05), (0.55, 0.05), (0.68, 0.3), (0.5, 0.34), (0.0, 0.26)], 12, WOOD, STICK)
    else:
        lathe(G, (x, y, z), [(0.52, 0.0), (0.76, 0.36), (0.0, 0.3)], 7, WOOD, STICK, smooth=False)
    # cegonha: corpo branco, asas pretas, bico e patas vermelhos
    zc = z + 0.3
    a = rng.uniform(0, 6.283); fwd = Vector((math.cos(a), math.sin(a), 0)); side = Vector((-fwd.y, fwd.x, 0))
    WHITE, BLACK_, RED_ = (0.98, 0.97, 0.94), (0.08, 0.08, 0.09), (0.9, 0.22, 0.1)
    body = Vector((x, y, zc + 0.62 * 1.7))
    sub = Geo()
    ellipsoid(sub, (0, 0, 0), 0.34, 0.17, 0.2, DARK, WHITE, n=8 if high else 6, m=4 if high else 3)
    if high:
        for sgn in (-1, 1):
            ellipsoid(sub, (-0.1, sgn * 0.14, 0.03), 0.3, 0.05, 0.14, DARK, BLACK_, n=8, m=3)
        tube(sub, (0.25, 0, 0.08), (0.36, 0, 0.42), 0.055, 6, DARK, WHITE)
        ellipsoid(sub, (0.38, 0, 0.47), 0.08, 0.065, 0.07, DARK, WHITE, n=8, m=4)
        tube(sub, (0.44, 0, 0.46), (0.68, 0, 0.36), 0.03, 6, DARK, RED_, r1=0.004)
        for sgn in (-1, 1):
            tube(sub, (0.0, sgn * 0.07, -0.12), (0.0, sgn * 0.08, -0.62), 0.018, 5, DARK, RED_)
    else:
        tube(sub, (0.25, 0, 0.08), (0.38, 0, 0.5), 0.06, 4, DARK, WHITE)
        tube(sub, (0.4, 0, 0.47), (0.68, 0, 0.36), 0.04, 3, DARK, RED_, r1=0.0, caps=False)
        tube(sub, (0.0, 0, -0.12), (0.0, 0, -0.62), 0.05, 3, DARK, RED_, caps=False)
    R = Matrix.Rotation(a, 3, 'Z')
    base = len(G.v)
    for q in sub.v: G.v.append(tuple(body + R @ (Vector(q) * 1.7)))  # cegonha exagerada, para se ver de cima
    for idx, m_, col_, sm in sub.f: G.f.append(([i + base for i in idx], m_, col_, sm))


def back_openings(V):
    h = V['h']
    return [(1, x - 0.4, z, x + 0.4, z + 1.0, 'win') for x in (-2.1, 2.1) for z in ((1.35, h - 2.0) if V['storeys'] > 1 else (1.35,))]


def gothic_openings(V):
    """Porta larga da oficina e porta estreita da casa, as duas em arco quebrado, com janelas por cima."""
    h = V['h']
    return [(-1, -2.75, 0.0, -1.15, 2.45, 'door'), (-1, 1.45, 0.0, 2.55, 2.35, 'door'), (-1, -0.45, 1.2, 0.45, 2.25, 'win')] + \
           [(-1, x - 0.42, h - 2.05, x + 0.42, h - 0.95, 'win') for x in (-2.0, 0.0, 2.0)] + back_openings(V)


def balcony_openings(V):
    h = V['h']
    return [(-1, -0.6, 0.0, 0.6, 2.35, 'door'), (-1, -2.85, 1.15, -1.95, 2.3, 'win'), (-1, 1.95, 1.15, 2.85, 2.3, 'win'),
            (-1, -0.55, h - 2.75, 0.55, h - 0.85, 'win'), (-1, -2.8, h - 2.1, -2.0, h - 0.95, 'win'), (-1, 2.0, h - 2.1, 2.8, h - 0.95, 'win')] + back_openings(V)


def portal(G, x0, x1, high):
    """Portal gótico de granito: ombreiras e arco quebrado salientes, com o canto por cima do arco também de pedra."""
    cx, w = (x0 + x1) / 2, x1 - x0
    top = arch_apex(w, 0.0, 'pointed'); spring = 2.3 - top
    pts = arch_pts(w, spring, 'pointed', 8)
    y = -D2 - 0.01
    for (xa, za), (xb, zb) in zip(pts[:-1], pts[1:]):
        G.quad_out([(cx + xa, y, za), (cx + xb, y, zb), (cx + xb, y, 2.5), (cx + xa, y, 2.5)], (0, -1, 0), STONE, (0.62, 0.58, 0.52))
    sub = Geo()
    archivolt(sub, 0.0, w, spring, 'pointed', 1, y0=-0.09, step=0.3, proud=0.0, mat=STONE, col=(0.98, 0.93, 0.83))
    if high:
        for s in (-1, 1):  # impostas
            sub.box((s * (w / 2 + 0.15), -0.1, spring), (0.42, 0.12, 0.14), STONE, (1.0, 0.95, 0.86), skip=('+y',))
    merge(G, sub, cx, -D2, 0)


def balcony(G, z, high):
    """Varanda de sacada: laje de mármore em cachorros e guarda de ferro."""
    M, I = (0.93, 0.91, 0.86), (0.14, 0.14, 0.16)
    G.box((0, -D2 - 0.5, z - 0.08), (2.5, 1.0, 0.16), STONE, M, skip=('+y',))
    for x in (-0.95, 0.95): G.box((x, -D2 - 0.3, z - 0.32), (0.24, 0.6, 0.32), STONE, M, skip=('+y',))
    for zz in (z + 0.95, z + 0.12):
        G.box((0, -D2 - 0.94, zz), (2.4, 0.07, 0.07), DARK, I)
        for x in (-1.17, 1.17): G.box((x, -D2 - 0.47, zz), (0.07, 0.94, 0.07), DARK, I)
    n = 15 if high else 7
    for k in range(n + 1): G.box((-1.17 + 2.34 * k / n, -D2 - 0.94, z + 0.53), (0.05 if high else 0.06, 0.05, 0.84), DARK, I, skip=('+z', '-z'))
    for x in (-1.17, 1.17):
        for k in range(1, 5 if high else 3): G.box((x, -D2 - 0.94 * k / (5 if high else 3), z + 0.53), (0.05, 0.05, 0.84), DARK, I, skip=('+z', '-z'))


def garland(G, h, high):
    """Grinaldas de flores de papel, de lado a lado da fachada e à volta da porta."""
    rng = random.Random(4)
    C5 = [(0.98, 0.3, 0.55), (1.0, 0.82, 0.12), (0.96, 0.95, 0.92), (0.95, 0.16, 0.14), (0.42, 0.3, 0.86), (1.0, 0.52, 0.1)]
    X, y = 3.9, -D2 - 0.42
    for k in range(3):
        x0, x1 = -X + 2 * X * k / 3, -X + 2 * X * (k + 1) / 3
        n = 13 if high else 5
        for j in range(n):
            t = (j + 0.5) / n; x = x0 + (x1 - x0) * t; z = h - 0.55 - 0.62 * 4 * t * (1 - t)
            r = 0.17 if high else 0.3
            ellipsoid(G, (x, y, z), r, r * 0.8, r, DARK, rng.choice(C5), n=7 if high else 5, m=4 if high else 2)
            if high and j % 2: ellipsoid(G, (x + 0.05, y + 0.06, z - 0.16), 0.12, 0.08, 0.12, DARK, (0.2, 0.56, 0.18), n=5, m=2)


def openings(V, rng):
    """Vãos por fachada: lista de (fachada, x0, z0, x1, z1, tipo). Fachada -1 = rua (y = -d/2), +1 = traseira."""
    w, h = V['w'], V['h']
    out = []
    n = max(1, min(3, int((w - 1) // 2.6)))
    if V.get('gothic'): return gothic_openings(V)
    if V.get('balcony'): return balcony_openings(V)
    if V.get('ops'): return list(V['ops']) + back_openings(V)
    slots = [-w / 2 + (w / (n + 1)) * (i + 0.5) for i in range(n + 1)]
    door = rng.randrange(len(slots))
    for i, x in enumerate(slots):
        if i == door: out.append((-1, x - 0.55, 0.0, x + 0.55, 2.25, 'door'))
        else: out.append((-1, x - 0.45, 1.15, x + 0.45, 2.25, 'win'))
        if V['storeys'] > 1: out.append((-1, x - 0.42, h - 2.0, x + 0.42, h - 0.95, 'win'))
    back = [-w / 2 + (w / max(1, n - 1 + 1)) * (i + 0.5) for i in range(max(1, n))]
    for x in back:
        out.append((1, x - 0.4, 1.35, x + 0.4, 2.3, 'win'))
        if V['storeys'] > 1: out.append((1, x - 0.4, h - 2.0, x + 0.4, h - 0.95, 'win'))
    return out


def wall(G, side, w, h, ops, mat, depth):
    """Parede da fachada (y = side*d/2) com vãos recortados e recesso de 'depth'."""
    y = side * D2
    xs = sorted(set([-w / 2, w / 2] + [o[1] for o in ops] + [o[3] for o in ops]))
    out = (0, side, 0)
    for a, b in zip(xs[:-1], xs[1:]):
        inside = sorted([o for o in ops if o[1] <= a + 1e-6 and o[3] >= b - 1e-6], key=lambda o: o[2])
        G.quad_out([(a, y, -2.0), (b, y, -2.0), (b, y, 0.0), (a, y, 0.0)], out, mat)  # enterrado
        z = 0.0
        for o in inside:
            if o[2] > z + 1e-6: G.quad_out([(a, y, z), (b, y, z), (b, y, o[2]), (a, y, o[2])], out, mat)
            z = o[4]
        if h > z + 1e-6: G.quad_out([(a, y, z), (b, y, z), (b, y, h), (a, y, h)], out, mat)
    for o in ops:
        x0, z0, x1, z1 = o[1], o[2], o[3], o[4]
        yi = y - side * depth
        G.quad_out([(x0, y, z0), (x0, yi, z0), (x0, yi, z1), (x0, y, z1)], (1, 0, 0), mat)
        G.quad_out([(x1, y, z0), (x1, y, z1), (x1, yi, z1), (x1, yi, z0)], (-1, 0, 0), mat)
        G.quad_out([(x0, y, z1), (x0, yi, z1), (x1, yi, z1), (x1, y, z1)], (0, 0, -1), mat)
        G.quad_out([(x0, y, z0), (x1, y, z0), (x1, yi, z0), (x0, yi, z0)], (0, 0, 1), mat)


def house(V, rng, high):
    global D2
    w, d, h, rh = V['w'], V['d'], V['h'], V['rh']
    D2 = d / 2
    G = Geo()
    ops = openings(V, random.Random(V['w'] * 13 + V['h']))
    recess = 0.24
    for side in (-1, 1):
        wall(G, side, w, h, [o for o in ops if o[0] == side], CAL, recess)
        # fundo dos vãos
        for o in [o for o in ops if o[0] == side]:
            yi = side * (D2 - recess)
            if o[5] == 'door':
                G.quad_out([(o[1], yi, o[2]), (o[3], yi, o[2]), (o[3], yi, o[4]), (o[1], yi, o[4])], (0, side, 0), WOOD, V['door'])
            else:
                G.quad_out([(o[1], yi, o[2]), (o[3], yi, o[2]), (o[3], yi, o[4]), (o[1], yi, o[4])], (0, side, 0), DARK, (0.08, 0.09, 0.1))
                if high:  # caixilho de madeira com cruz
                    cx = (o[1] + o[3]) / 2; cz = (o[2] + o[4]) / 2
                    G.box((cx, yi + side * 0.03, cz), (0.05, 0.04, o[4] - o[2]), WOOD, (0.85, 0.82, 0.76))
                    G.box((cx, yi + side * 0.03, cz), (o[3] - o[1], 0.04, 0.05), WOOD, (0.85, 0.82, 0.76))
                    G.box((cx, yi + side * 0.03, o[4] - 0.03), (o[3] - o[1], 0.04, 0.06), WOOD, (0.85, 0.82, 0.76))
                    G.box((cx, yi + side * 0.03, o[2] + 0.03), (o[3] - o[1], 0.04, 0.06), WOOD, (0.85, 0.82, 0.76))
            if high and o[5] == 'door':  # almofadas e tábuas da porta
                for k in range(3):
                    G.box((o[1] + 0.18 + k * (o[3] - o[1] - 0.36) / 2, yi + side * 0.02, (o[2] + o[4]) / 2), (0.05, 0.03, o[4] - o[2] - 0.2), WOOD, tuple(c * 0.7 for c in V['door']))
    for sx in (-1, 1):  # paredes das empenas
        G.quad_out([(sx * w / 2, -D2, -2), (sx * w / 2, D2, -2), (sx * w / 2, D2, 0), (sx * w / 2, -D2, 0)], (sx, 0, 0), CAL)
        G.quad_out([(sx * w / 2, -D2, 0), (sx * w / 2, D2, 0), (sx * w / 2, D2, h), (sx * w / 2, -D2, h)], (sx, 0, 0), CAL)
        if not V.get('hip'): G.quad_out([(sx * w / 2, -D2, h), (sx * w / 2, D2, h), (sx * w / 2, 0, h + rh - 0.18)], (sx, 0, 0), CAL)

    # Peitoris de granito, portadas abertas e soleiras (também na malha leve: dão volume).
    for o in ops:
        side = o[0]; y = side * D2; cx = (o[1] + o[3]) / 2; ww = o[3] - o[1]
        if o[5] == 'win':
            G.box((cx, y + side * 0.06, o[2] - 0.06), (ww + 0.3, 0.2, 0.12), STONE, (0.72, 0.71, 0.68))
            for s in (-1, 1):
                G.box((cx + s * (ww / 2 + 0.17 + 0.05), y + side * 0.045, (o[2] + o[4]) / 2), (ww / 2 + 0.06, 0.06, o[4] - o[2] + 0.04), WOOD, V['shutter'])
        else:
            G.box((cx, y + side * 0.2, 0.06), (ww + 0.4, 0.42, 0.12), STONE, (0.7, 0.69, 0.66))

    # Sardinheiras nos peitoris da frente e vasos grandes ao lado da porta.
    prng = random.Random(int(V['w'] * 31 + V['h'] * 7))
    front = [o for o in ops if o[0] == -1 and o[5] == 'win']
    front.sort(key=lambda o: (o[2], abs((o[1] + o[3]) / 2)))
    if V.get('gothic'):
        for o in ops:
            if o[5] == 'door': portal(G, o[1], o[3], high)
    if V.get('balcony'): balcony(G, h - 2.75, high)
    if V.get('garland'): garland(G, h, high)
    if V.get('balcony'): front = [o for o in front if not (abs(o[1] + 0.55) < 0.01)]
    for o in front[:V['pots']]:
        cx = (o[1] + o[3]) / 2; ww = o[3] - o[1]
        for k in (-1, 1):
            flowerpot(G, cx + k * ww * 0.27, -D2 - 0.12, o[2], high, prng, s=1.3)
    if V['doorpots']:
        for o in ops:
            if o[5] != 'door': continue
            for k in (-1, 1):
                flowerpot(G, (o[1] + o[3]) / 2 + k * ((o[3] - o[1]) / 2 + 0.45), -D2 - 0.32, 0.0, high, prng, s=2.2)

    # Latada com parreira sobre a porta: dá sombra à soleira e um verde forte contra a cal.
    if V.get('vine'):
        door = next(o for o in ops if o[5] == 'door')
        cx = (door[1] + door[3]) / 2; W = 2.8; yf = -D2 - 1.8; zt = 2.6
        POST = (0.38, 0.28, 0.19)
        for sx in (-1, 1):
            tube(G, (cx + sx * W / 2, yf, -0.2), (cx + sx * W / 2, yf, zt), 0.075, 6, WOOD, POST)
        beam(G, (cx - W / 2 - 0.25, yf, zt), (cx + W / 2 + 0.25, yf, zt), 0.1, 0.1, WOOD, POST)
        for k in range(4):
            x = cx - W / 2 + k * W / 3
            beam(G, (x, yf - 0.25, zt + 0.08), (x, -D2, zt + 0.3), 0.07, 0.07, WOOD, POST)
        tube(G, (cx + W / 2 - 0.2, yf + 0.12, -0.2), (cx + W / 2 - 0.35, yf + 0.25, zt), 0.07, 5, WOOD, (0.32, 0.23, 0.15))
        yc = (yf - 0.1 - D2) / 2
        if high:
            vr = random.Random(int(V['w'] * 7))
            for k in range(46):
                x = cx + vr.uniform(-W / 2 - 0.3, W / 2 + 0.3); y = vr.uniform(yf - 0.3, -D2 - 0.1)
                g = vr.uniform(0.8, 1.15)
                ellipsoid(G, (x, y, zt + 0.22 + vr.uniform(-0.05, 0.2)), 0.36, 0.32, 0.2, DARK, (0.25 * g, 0.52 * g, 0.13 * g), n=7, m=3)
            for k in range(9):   # cachos de uvas pendurados
                x = cx + vr.uniform(-W / 2 + 0.2, W / 2 - 0.2); y = vr.uniform(yf + 0.1, -D2 - 0.4)
                for j in range(5):
                    ellipsoid(G, (x + vr.uniform(-0.05, 0.05), y + vr.uniform(-0.05, 0.05), zt - 0.05 - j * 0.06), 0.075 - j * 0.01, 0.075 - j * 0.01, 0.06, DARK, (0.34, 0.14, 0.4), n=6, m=3)
            for k in range(7):   # ramos a descer pelos postes
                ellipsoid(G, (cx + W / 2 - 0.25 + vr.uniform(-0.15, 0.15), yf + 0.15, vr.uniform(0.6, zt - 0.2)), 0.22, 0.2, 0.26, DARK, (0.24, 0.5, 0.14), n=6, m=3)
        else:
            ellipsoid(G, (cx, yc, zt + 0.3), W / 2 + 0.6, (D2 + yf) / -2 + 0.5, 0.42, DARK, (0.25, 0.52, 0.13), n=10, m=4)
            ellipsoid(G, (cx + W / 2 - 0.25, yf + 0.15, zt * 0.55), 0.35, 0.3, zt * 0.5, DARK, (0.24, 0.5, 0.14), n=6, m=3)

    # Forno de pão a sair da empena, caiado, com um capelo de telha (como nos montes alentejanos).
    if V.get('oven'):
        sx = V['oven']; sub = Geo()
        lathe(sub, (0, 0, 0), [(0.0, -0.2), (1.05, -0.2), (1.05, 0.9), (0.95, 1.35), (0.62, 1.72), (0.0, 1.86)], 12, CAL, (0.97, 0.97, 0.95))
        lathe(sub, (0, 0, 0), [(1.08, -0.2), (1.08, 0.5), (0.0, 0.5)], 12, TRIM, (0.93, 0.92, 0.9))
        lathe(sub, (0, 0, 0), [(0.0, 1.78), (0.8, 1.78), (0.0, 2.2)], 10, TILE, (0.78, 0.4, 0.22))
        merge(G, sub, sx * w / 2, 0.8, 0.0, s=(0.8, 1.0, 1.0))

    if high:
        # Barra, cunhais e molduras ligeiramente salientes (pintados: máscara de tinta).
        tcol = (0.93, 0.92, 0.9); BR = V.get('barra', 0.9)
        for side in (-1, 1):
            y = side * (D2 + 0.012)
            G.quad_out([(-w / 2, y, -2), (w / 2, y, -2), (w / 2, y, BR), (-w / 2, y, BR)], (0, side, 0), TRIM, tcol)
        for sx in (-1, 1):
            x = sx * (w / 2 + 0.012)
            G.quad_out([(x, -D2, -2), (x, D2, -2), (x, D2, BR), (x, -D2, BR)], (sx, 0, 0), TRIM, tcol)
            for side in (-1, 1):
                G.box((sx * (w / 2 - 0.17), side * (D2 - 0.17), h / 2 - 0.5), (0.37, 0.37, h + 1), TRIM, tcol, skip=('-z', '+z'))
        for o in ops:
            side = o[0]; y = side * (D2 + 0.015); m = 0.13
            x0, z0, x1, z1 = o[1] - m, o[2] - (m if o[5] == 'win' else 0), o[3] + m, o[4] + m
            for (a, b, c, e) in [(x0, z1 - m, x1, z1), (x0, z0, x1, z0 + m if o[5] == 'win' else z0), (x0, z0, x0 + m, z1), (x1 - m, z0, x1, z1)]:
                if c - a < 1e-3 or e - b < 1e-3: continue
                G.quad_out([(a, y, b), (c, y, b), (c, y, e), (a, y, e)], (0, side, 0), TRIM, tcol)

    # Cimalha (cornija caiada) a toda a volta.
    G.box((0, 0, h - 0.18), (w + 0.2, d + 0.2, 0.24), CAL, (0.97, 0.97, 0.95), skip=('-z', '+z'))

    (V.get('roof') or roof)(G, w, d, h, rh, high, rng)  # `roof`: outro telhado (colmo, quatro águas)

    if V['chimney'] is not None:
        cx = V['chimney']; cy = 0.9
        top = h + rh * (1 - cy / D2) + 1.9; big = 1.7 if V.get('big') else 1.0  # chaminé larga de Campo Maior
        G.box((cx, cy, (h + top) / 2), (1.35 * big, 1.05, top - h), CAL, (0.97, 0.97, 0.95), skip=('-z',))
        G.box((cx, cy, top + 0.12), (1.6 * big, 1.3, 0.24), CAL, (0.97, 0.97, 0.95))
        if V['stork']:
            stork_nest(G, cx, cy, top + 0.24, high, random.Random(int(V['w'] * 17)))
        else:
            G.box((cx, cy, top + 0.42), (0.7, 0.6, 0.36), CAL, (0.97, 0.97, 0.95), skip=('-z',))
        if high:
            for s in (-1, 1):
                G.box((cx, cy + s * 0.53, top - 0.45), (0.9, 0.02, 0.32), DARK, (0.06, 0.06, 0.06))
                G.box((cx + s * 0.68, cy, top - 0.45), (0.02, 0.6, 0.32), DARK, (0.06, 0.06, 0.06))
    return G


def roof(G, w, d, h, rh, high, rng):
    oe, og, t = 0.62, 0.42, 0.26   # beirados fundos e grossos: telhado de brinquedo
    X, Z = w / 2 + og, d / 2 + oe
    tan = rh / (d / 2)
    yE = h + rh - Z * tan
    for s in (-1, 1):
        out = (0, s * tan, 1)
        top = [(-X, s * Z, yE), (X, s * Z, yE), (X, 0, h + rh), (-X, 0, h + rh)]
        if not high:
            G.quad_out([(p[0], p[1], p[2] + 0.1) for p in top], out, TILE, (0.8, 0.42, 0.24))
        # Face de baixo só onde se vê: beirado (fora da parede) e beirais das empenas.
        W2, D2r = w / 2, d / 2
        zat = lambda y: h + rh - abs(y) * tan - t
        G.quad_out([(-X, s * Z, zat(Z)), (X, s * Z, zat(Z)), (X, s * D2r, zat(D2r)), (-X, s * D2r, zat(D2r))], (0, -s * tan, -1), SOFFIT, (0.4, 0.28, 0.18))
        for sx in (-1, 1):
            G.quad_out([(sx * W2, s * D2r, zat(D2r)), (sx * X, s * D2r, zat(D2r)), (sx * X, 0, zat(0)), (sx * W2, 0, zat(0))], (0, -s * tan, -1), SOFFIT, (0.4, 0.28, 0.18))
        G.quad_out([(-X, s * Z, yE + 0.1), (X, s * Z, yE + 0.1), (X, s * Z, yE - t), (-X, s * Z, yE - t)], (0, s, 0), TILE, (0.5, 0.25, 0.15))
        for sx in (-1, 1):
            G.quad_out([(sx * X, s * Z, yE + 0.1), (sx * X, 0, h + rh + 0.1), (sx * X, 0, h + rh - t), (sx * X, s * Z, yE - t)], (sx, 0, 0), TILE, (0.5, 0.25, 0.15))
        if high:
            tiles(G, X, Z, h, rh, yE, s, rng)
    # Cumeeira: meia cana ao longo da cumeeira.
    n = 6
    r = 0.2 if high else 0.21
    zc = h + rh + 0.12
    for k in range(n):
        a0, a1 = math.pi * k / n, math.pi * (k + 1) / n
        p = lambda a, x: (x, math.cos(a) * r, zc + math.sin(a) * r * 0.9)
        G.face([p(a0, -X), p(a1, -X), p(a1, X), p(a0, X)] if True else [], TILE, (0.74, 0.38, 0.22), smooth=True)
    # orientar as faces da cumeeira para fora
    for i in range(len(G.f) - n, len(G.f)):
        idx, mat, col, sm = G.f[i]
        a, b, c = (Vector(G.v[j]) for j in idx[:3])
        cen = (a + b + c) / 3
        nrm = (b - a).cross(c - a)
        if nrm.dot(cen - Vector((cen.x, 0, zc))) < 0: G.f[i] = (list(reversed(idx)), mat, col, sm)


def tiles(G, X, Z, h, rh, yE, s, rng):
    """Telha de canudo: canais côncavos e capas convexas, fiada a fiada, cada uma com cor própria."""
    slope_len = math.hypot(Z, h + rh - yE)
    L, Wc = 0.42, 0.24
    ncol = int(2 * X / Wc)
    nrow = int(slope_len / (L * 0.8)) + 1
    dirv = Vector((0, -s * Z, yE - (h + rh))).normalized()  # da cumeeira para o beiral
    up = Vector((0, s * (h + rh - yE), Z)).normalized()
    if up.z < 0: up = -up
    seg = 5
    for c in range(ncol):
        x = -X + (c + 0.5) * (2 * X / ncol)
        cover = c % 2 == 1
        for r in range(nrow):
            off = (0.5 if cover else 0.0)
            t0 = (r + off * 0.5) * L * 0.8
            if t0 > slope_len: continue
            t1 = min(slope_len + 0.08, t0 + L)
            base = Vector((x, 0, h + rh))
            p0 = base + dirv * t0; p1 = base + dirv * t1
            g = rng.uniform(0.78, 1.12)
            col = (0.84 * g + rng.uniform(-0.04, 0.04), 0.38 * g + rng.uniform(-0.03, 0.03), 0.18 * g)
            u = rng.random()
            if u < 0.015: col = (0.78, 0.62, 0.26)  # líquen amarelo
            elif u < 0.12: col = (col[0] * 0.72, col[1] * 0.68, col[2] * 0.66)  # telha velha, escurecida
            rad0, rad1 = Wc * 0.55, Wc * 0.62
            lift = 0.06 if cover else -0.02
            for k in range(seg):
                a0, a1 = math.pi * k / seg, math.pi * (k + 1) / seg
                def pt(p, a, rad):
                    if cover:
                        return p + Vector((math.cos(a) * rad, 0, 0)) + up * (math.sin(a) * rad * 0.8 + lift)
                    return p + Vector((math.cos(a) * rad, 0, 0)) + up * (-math.sin(a) * rad * 0.45 + 0.1 + lift)
                q = [pt(p0, a0, rad0), pt(p0, a1, rad0), pt(p1, a1, rad1), pt(p1, a0, rad1)]
                G.quad_out([tuple(v) for v in q], tuple(up), TILE, col)
            # boca da telha (ponta de baixo, mais escura)
            mid = p1 + up * (0.05 if cover else 0.02)
            G.quad_out([tuple(pt(p1, 0, rad1)), tuple(pt(p1, math.pi, rad1)), tuple(mid - up * 0.08)], tuple(dirv), TILE, (col[0] * 0.55, col[1] * 0.55, col[2] * 0.55))


def mats_high():
    return [
        # cal: a textura tem média ~0,91; o ganho põe a parede caiada em ~0,96 (cal fresca)
        image_node_mat('cal', 'cal', 1 / 3.2, gain=(1.08, 1.04, 0.95)),  # cal creme, quente ao sol
        image_node_mat('tinta', 'cal', 1 / 3.2, gain=1.05),
        image_node_mat('telha', None, 1.0, 0.0),
        image_node_mat('pedra', 'rocha', 1 / 2.0, 0.0),
        image_node_mat('madeira', 'madeira', 1 / 1.6, 0.0),
        image_node_mat('escuro', None, 1.0, 0.0),
        image_node_mat('beiral', 'madeira', 1 / 1.6, 0.0),
    ]


def paint_mask(P, N, V, ops):
    """Máscara exata das partes pintadas (barra, cunhais, molduras), a partir da posição e normal de cada texel."""
    w, d, h = V['w'], V['d'], V['h']
    D2, W2 = d / 2, w / 2
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    nx, ny = N[..., 0], N[..., 1]
    m = np.zeros(x.shape, bool)
    cun = 0.36; br, fr = V.get('barra', 0.9), V.get('frieze', 0.0)
    if not fr: fr = -9.0
    for side in (-1, 1):  # fachadas
        face = (ny * side > 0.7) & (np.abs(y - side * D2) < 0.03)
        t = (z < br) | (z > h - fr) | ((np.abs(x) > W2 - cun) & (z < h - 0.3))
        for o in ops:
            if o[0] != side: continue
            mm = 0.13
            z0 = o[2] - (mm if o[5] == 'win' else 0.0)
            t |= (x > o[1] - mm) & (x < o[3] + mm) & (z > z0) & (z < o[4] + mm)
        m |= face & t
    for sx in (-1, 1):  # empenas
        face = (nx * sx > 0.7) & (np.abs(x - sx * W2) < 0.03)
        m |= face & ((z < br) | ((z > h - fr) & (z < h)) | ((np.abs(y) > D2 - cun) & (z < h - 0.3)))
    return m


def make(i, V, size):
    """Constrói, coze e devolve (malha leve, rgba, normal)."""
    reset()
    STYLE.update(wobble=0.07, lean=0.006, seed=i * 7 + 3, ramp=1.2, bevel=0.045)
    hi = house(V, random.Random(100 + i), True).build('alto', mats_high())
    target = [bake_target_mat(f'alvo{k}', None) for k in range(7)]
    lo = house(V, random.Random(100 + i), False).build('leve', target)
    unwrap(lo, 0.004, hidden=lambda c, n: c.z < 1e-3 and abs(n.z) < 0.1,
           boost=lambda c, n, mat: 1.45 if mat == TILE and n.z > 0.5 else 1.0)
    col = new_image('cor', size); ao = new_image('ao', size, True); nm = new_image('nor', size, True)
    bake(lo, hi, 'DIFFUSE', col, pass_filter={'COLOR'}, samples=1)
    bake(lo, hi, 'AO', ao, samples=32)
    bake(lo, hi, 'NORMAL', nm, samples=1)
    P = bake_geometry(lo, 'pos', size); N = bake_geometry(lo, 'nor', size)
    c = pixels(col)[::-1, :, :3]; a = pixels(ao)[::-1, :, 0]; n = pixels(nm)[::-1, :, :3]
    ops = openings(V, random.Random(V['w'] * 13 + V['h']))
    mask = paint_mask(P, N, V, ops).astype(np.float32)
    # Sujidade junto ao chão nas paredes (salpicos da chuva) e um pouco por baixo do beiral.
    wallish = np.abs(N[..., 2]) < 0.3
    grime = 1 - 0.16 * np.clip(1 - P[..., 2] / 0.7, 0, 1) * wallish
    rgb = stylize(c, a, n) * grime[..., None]
    rgb = cartoon_detail(rgb, P, N, mask, seed=i * 31 + 7)
    # Alfa = 0,5 + 0,5 × máscara: nunca transparente, para os browsers que pré-multiplicam o alfa
    # ao descodificar não estragarem a cor (o jogo lê a máscara como 2a - 1).
    rgba = np.dstack([np.clip(rgb, 0, 1), 0.5 + 0.5 * mask])
    return lo, rgba, np.clip(n, 0, 1)


def main():
    only = os.environ.get('RAIA_ONLY')
    info = []
    for i, V in enumerate(VARIANTS + OWN):
        if only is not None and str(i) not in only.split(','): continue
        t0 = time.time()
        lo, rgba, n = make(i, V, SIZE)
        im = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8))
        nm = Image.fromarray((n * 255 + 0.5).astype(np.uint8))
        # Versão inteira (qualidade alta) e a meia resolução (qualidade baixa / telemóvel).
        im.save(os.path.join(OUT, f'casa_{i}.webp'), quality=88, method=5, exact=True)
        nm.save(os.path.join(OUT, f'casa_{i}_n.jpg'), quality=90)
        im.resize((SIZE // 2, SIZE // 2), Image.LANCZOS).save(os.path.join(OUT, f'casa_{i}_s.webp'), quality=85, method=5, exact=True)
        tris = export_mesh(lo, os.path.join(OUT, f'casa_{i}.bin'))
        e = dict(i=i, w=V['w'], d=V['d'], h=V['h'], rh=V['rh'], chimney=V['chimney'], tris=tris)
        if V['chimney'] is not None and not V['stork']:
            top = V['h'] + V['rh'] * (1 - 0.9 / (V['d'] / 2)) + 1.9
            e['smoke'] = [V['chimney'], round(top + 0.7, 3), 0.9]
        if 'name' in V: json.dump([dict(e, name=V['name'])], open(os.path.join(OUT, f"casas_{V['set']}.json"), 'w'), indent=1)
        else: info.append(e)
        print(f'casa {i}: {tris} triângulos, {time.time() - t0:.1f} s', flush=True)
    if only is None:
        json.dump(info, open(os.path.join(OUT, 'casas.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
