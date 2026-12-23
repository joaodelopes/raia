"""Os petiscos e a vila bonita (usado por edificios.py): queijaria, fumeiro e adega; fonte, pelourinho, cruzeiro e jardim.

Mesmas convenções: frente em -y, edifícios com a porta nesse lado.
Referências: queijarias de ovelha de Nisa e de Serpa (queijos a curar em prateleiras), fumeiros de porco preto com
chaminé larga, adegas de vinho de talha de Vila de Frades, a Fonte da Vila de Castelo de Vide (telheiro de pedra sobre
colunas), os pelourinhos manuelinos de Elvas e de Castelo de Vide e os jardins de buxo com tanque dos solares.
"""
import math, random
from geo2 import *
from common import Geo
import casas

WARM = (1.16, 1.1, 1.0)
MARBLE = (1.3, 1.26, 1.18)
# Pedra lisa das peças pequenas: a cantaria de blocos, ao perto, ficava miudinha demais.
SMOOTH = (0.96, 0.94, 0.89)     # mármore
HEWN = (0.8, 0.75, 0.66)        # granito aparelhado
GOLD = (0.95, 0.72, 0.2)
VINE = (0.25, 0.52, 0.13)
BUXO = (0.2, 0.44, 0.15)
WATER = (0.3, 0.64, 0.8)
CHEESE = (0.98, 0.84, 0.46)
TALHA = (0.78, 0.4, 0.22)
SAUSAGE = (0.6, 0.15, 0.09)


def install(edif):
    house, posts, chimney_top, geranium_pot, laranjeira, ovelha, porco, fence, quoins = (
        edif[k] for k in ('house', 'posts', 'chimney_top', 'geranium_pot', 'laranjeira', 'ovelha', 'porco', 'fence', 'quoins'))

    def cheese(G, c, r=0.3, h=0.2, col=CHEESE):
        x, y, z = c
        lathe(G, (x, y, z), [(0.0, 0.0), (r * 0.94, 0.0), (r, h * 0.3), (r, h * 0.7), (r * 0.9, h), (0.0, h)], 12, ROUGH, col)

    # ------------------------------------------------------------------ queijaria

    V_QUEI = dict(w=7.2, d=5.8, h=3.6, rh=1.8, chimney=2.0, shutter=casas.BLUE, door=casas.BLUE, pots=2)

    def queijaria(high, rng):
        """Queijaria: casa caiada com alpendre de prateleiras cheias de queijos a curar, mesa de coalhar, cântaros de
        leite e o bardo com três ovelhas à espera da ordenha."""
        G = Geo(); rr = random.Random(5)
        hx, hy = -2.6, 1.0
        house(G, hx, hy, V_QUEI, high, rng)
        # alpendre das prateleiras
        x0, x1, y0, y1 = hx + 3.6, hx + 8.6, hy - 2.7, hy + 2.6
        block(G, (x0 + x1) / 2, y1 + 0.1, x1 - x0, 0.36, -1.4, 3.1, CAL)
        lean_to(G, x0, x1 + 0.1, y0, y1 + 0.1, 2.5, 3.5, high, rng, '-y')
        posts(G, [(x, y0 + 0.2) for x in (x0 + 0.4, (x0 + x1) / 2, x1 - 0.2)], 2.5, 0.12)
        beam(G, (x0, y0 + 0.2, 2.47), (x1 + 0.1, y0 + 0.2, 2.47), 0.18, 0.18, WOOD, WOOD_D)
        for k, z in enumerate((0.55, 1.2, 1.85)):
            y = y1 - 0.55
            G.box(((x0 + x1) / 2, y, z), (x1 - x0 - 0.5, 0.85, 0.09), WOOD, WOOD_L)
            for i in range(6):
                x = x0 + 0.65 + i * (x1 - x0 - 1.3) / 5
                cheese(G, (x + rr.uniform(-0.05, 0.05), y - 0.05, z + 0.045), 0.33, 0.24, tuple(c * rr.uniform(0.86, 1.06) for c in CHEESE))
        for x in (x0 + 0.3, x1 - 0.3): block(G, x, y1 - 0.55, 0.12, 0.8, 0.0, 2.2, WOOD, WOOD_D)
        # mesa de coalhar, com um queijo enorme partido
        mx, my = (x0 + x1) / 2, y0 + 0.9
        table(G, (mx, my, 0), 2.5, 1.0)
        cheese(G, (mx - 0.6, my, 0.85), 0.46, 0.34); cheese(G, (mx + 0.35, my + 0.1, 0.85), 0.34, 0.24, (1.0, 0.92, 0.7)); cheese(G, (mx + 0.35, my + 0.1, 1.09), 0.3, 0.2, (0.95, 0.72, 0.36))
        lathe(G, (mx + 1.0, my, 0.85), [(0.0, 0.0), (0.16, 0.0), (0.24, 0.2), (0.2, 0.2), (0.0, 0.14)], 9, ROUGH, (0.98, 0.96, 0.9))
        # cântaros de leite e a tabuleta: um queijo com uma fatia a menos
        for x, y, s in ((x0 - 0.4, y0 - 0.5, 1.0), (x0 + 0.3, y0 - 0.75, 0.85), (x0 - 1.1, y0 - 0.9, 0.9)):
            lathe(G, (x, y, 0), [(0.0, 0.0), (0.22 * s, 0.0), (0.36 * s, 0.4 * s), (0.17 * s, 0.75 * s), (0.22 * s, 0.9 * s), (0.0, 0.88 * s)], 10, ROUGH, TALHA)
            lathe(G, (x, y, 0), [(0.16 * s, 0.9 * s), (0.0, 0.93 * s)], 8, ROUGH, (1.0, 0.98, 0.94))
        yf = hy - V_QUEI['d'] / 2
        tube(G, (hx + 1.6, yf, 3.05), (hx + 1.6, yf - 1.35, 3.05), 0.05, 6, METAL, IRON)
        for s in (-1, 1):
            pts = [(0.0, 0.0)] + [(math.cos(a) * 0.5, math.sin(a) * 0.5) for a in [0.9 + k * (2 * math.pi - 0.8) / 14 for k in range(15)]]
            for k in range(1, 15): face_out(G, [(hx + 1.6 + s * 0.09, yf - 0.8 + u, 2.45 + v) for u, v in (pts[0], pts[k], pts[k + 1])], (s, 0, 0), WOOD, (1.0, 0.8, 0.3))
        for k in range(1, 15):
            a, b = pts[k], pts[k + 1]; m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            face_out(G, [(hx + 1.51, yf - 0.8 + a[0], 2.45 + a[1]), (hx + 1.69, yf - 0.8 + a[0], 2.45 + a[1]), (hx + 1.69, yf - 0.8 + b[0], 2.45 + b[1]), (hx + 1.51, yf - 0.8 + b[0], 2.45 + b[1])], (0, m[0], m[1]), WOOD, (0.8, 0.5, 0.16))
        # bardo das ovelhas
        fence(G, [(-6.1, -5.3), (-1.7, -5.3), (-1.7, -2.6), (-6.1, -2.6)], 0.95, gap=0, rails=2)
        for x, y, r in ((-5.0, -3.6, 0.6), (-3.5, -4.3, -1.2), (-2.6, -3.4, 2.2)): merge(G, ovelha(high, rng), x, y, 0, r)
        block(G, -3.9, -2.95, 1.7, 0.45, -0.1, 0.42, WOOD, WOOD_L)
        out = Geo(); merge(out, G, 0.0, 0.4)
        return out

    # ------------------------------------------------------------------ fumeiro

    V_FUM = dict(w=6.6, d=5.8, h=3.5, rh=1.8, chimney=None, shutter=casas.RED, door=casas.BROWN, pots=1)

    def fumeiro(high, rng):
        """Fumeiro: casa de pedra com a chaminé larga à alentejana, varais de enchidos ao ar no alpendre, lenha de
        azinho e a pocilga dos porcos pretos."""
        G = Geo(); rr = random.Random(8)
        hx, hy = 2.0, 1.2
        house(G, hx, hy, V_FUM, high, rng, granite=True)
        # chaminé larga, caiada, com barra
        cx, cy = hx - 1.9, hy - 2.75
        block(G, cx, cy, 2.3, 1.3, -1.4, 5.7, CAL)
        band(G, cx, cy, 2.36, 1.36, 0.0, 0.5, TRIM, (0.86, 0.3, 0.2))
        band(G, cx, cy, 2.36, 1.36, 4.7, 5.0, TRIM, (0.86, 0.3, 0.2))
        G.box((cx, cy, 5.78), (2.6, 1.6, 0.2), CAL, (0.97, 0.97, 0.95))
        for x in (-0.95, 0.0, 0.95): G.box((cx + x, cy, 6.1), (0.3, 1.2, 0.5), CAL, (1, 1, 1), skip=('-z',))
        G.box((cx, cy, 6.44), (2.6, 1.6, 0.2), CAL, (0.97, 0.97, 0.95)); gable_roof(G, cx, cy, 2.5, 1.4, 6.5, 0.5, high, random.Random(3), og=0.06, oe=0.1)
        # alpendre com os varais
        x0, x1, y0, y1 = hx - 8.4, hx - 3.3, hy - 1.9, hy + 2.9
        lean_to(G, x0, x1, y0, y1, 2.9, 3.9, high, rng, '-y')
        block(G, (x0 + x1) / 2, y1 - 0.1, x1 - x0, 0.36, -1.4, 3.5, GRANITE, WARM)
        posts(G, [(x, y0 + 0.2) for x in (x0 + 0.3, (x0 + x1) / 2, x1 - 0.3)], 2.9, 0.13)
        beam(G, (x0, y0 + 0.2, 2.87), (x1, y0 + 0.2, 2.87), 0.18, 0.18, WOOD, WOOD_D)
        for r, y in enumerate((y0 + 0.75, y0 + 1.9, y0 + 3.05)):
            tube(G, (x0 + 0.2, y, 2.45), (x1 - 0.2, y, 2.45), 0.05, 6, WOOD, WOOD_L)
            for k in range(9 if high or r == 0 else 5):
                n = 9 if high or r == 0 else 5
                x = x0 + 0.5 + k * (x1 - x0 - 1.0) / (n - 1); col = tuple(c * rr.uniform(0.8, 1.25) for c in (SAUSAGE if k % 3 else (0.34, 0.1, 0.1)))
                if k % 4 == 3:  # paio grosso
                    ellipsoid(G, (x, y, 1.95), 0.17, 0.17, 0.45, ROUGH, col, 8, 4)
                else:           # chouriço em ferradura
                    p = [(x - 0.17, y, 2.42), (x - 0.21, y, 1.95), (x - 0.12, y, 1.62), (x + 0.12, y, 1.62), (x + 0.21, y, 1.95), (x + 0.17, y, 2.42)]
                    for a, b in zip(p, p[1:]): tube(G, a, b, 0.09, 6, ROUGH, col)
        # brasido por baixo, com lume
        lathe(G, ((x0 + x1) / 2, y0 + 1.9, 0), [(0.75, -0.1), (0.75, 0.3), (0.55, 0.36), (0.5, 0.2), (0.0, 0.2)], 10, GRANITE, WARM)
        for k in range(5): a = k * 1.25; tube(G, ((x0 + x1) / 2 + math.cos(a) * 0.4, y0 + 1.9 + math.sin(a) * 0.4, 0.24), ((x0 + x1) / 2 - math.cos(a) * 0.1, y0 + 1.9 - math.sin(a) * 0.1, 0.5), 0.08, 6, WOOD, (0.3, 0.2, 0.14))
        ellipsoid(G, ((x0 + x1) / 2, y0 + 1.9, 0.3), 0.3, 0.3, 0.2, ROUGH, (1.0, 0.45, 0.1), 7, 3)
        # lenha de azinho, mesa com enchidos cortados
        logs(G, (hx + 3.95, hy + 0.6, 0), 4, 0.16, 3.6, high, axis='y', rows=4, seed=6)
        table(G, (hx + 1.2, hy - 4.3, 0), 1.9, 0.9)
        for k in range(4): tube(G, (hx + 0.6 + k * 0.38, hy - 4.6, 0.95), (hx + 0.7 + k * 0.38, hy - 4.0, 0.95), 0.1, 7, ROUGH, SAUSAGE if k % 2 else (0.36, 0.11, 0.1))
        ellipsoid(G, (hx + 2.4, hy - 4.2, 0.0), 0.32, 0.32, 0.5, ROUGH, CLAY, 9, 4, bottom=0.0)
        # pocilga
        px, py = -4.0, -3.7
        fence(G, [(px - 2.3, py - 1.4), (px + 2.3, py - 1.4), (px + 2.3, py + 1.2), (px - 2.3, py + 1.2)], 0.9, gap=None, rails=3)
        lathe(G, (px, py - 0.1, 0), [(1.7, 0.0), (1.5, 0.05), (0.0, 0.06)], 14, ROUGH, (0.42, 0.27, 0.17), sy=0.6)
        for x, y, r in ((px - 1.1, py + 0.1, 0.9), (px + 0.9, py - 0.3, -1.9)): merge(G, porco(high, rng), x, y, 0.02, r, 1.12)
        block(G, px + 0.2, py + 0.95, 1.6, 0.4, 0.0, 0.4, WOOD, WOOD_L)
        out = Geo(); merge(out, G, 0.6, 0.4)
        return out

    # ------------------------------------------------------------------ adega

    V_ADE = dict(w=8.2, d=6.2, h=4.2, rh=1.9, chimney=None, shutter=casas.GREEN, door=(0.42, 0.1, 0.16), pots=0,
                 ops=[(-1, -1.15, 0.0, 1.15, 2.9, 'door'), (-1, -3.2, 1.7, -2.3, 2.9, 'win'), (-1, 2.3, 1.7, 3.2, 2.9, 'win')])

    def talha(G, c, h, high, seal=True):
        x, y, z = c; r = h * 0.36
        lathe(G, (x, y, z), [(0.0, 0.0), (r * 0.42, 0.0), (r * 0.8, h * 0.22), (r, h * 0.52), (r * 0.86, h * 0.78), (r * 0.42, h * 0.93), (r * 0.5, h), (0.0, h)], 14 if high else 10, ROUGH, TALHA)
        lathe(G, (x, y, z), [(r * 1.015, h * 0.5), (r * 1.03, h * 0.54), (r * 0.99, h * 0.58)], 14 if high else 10, ROUGH, (0.6, 0.28, 0.15))
        if seal: lathe(G, (x, y, z), [(r * 0.54, h), (r * 0.5, h * 1.05), (0.0, h * 1.07)], 10, CLOTH, (0.95, 0.9, 0.78))

    def adega(high, rng):
        """Adega: casa de portão largo, talhas de barro mais altas do que uma pessoa, latada carregada de uvas, lagareta
        de pisar e pipas."""
        G = Geo(); rr = random.Random(21)
        hx, hy = -1.8, 1.7
        house(G, hx, hy, V_ADE, high, rng)
        quoins(G, hx - 4.1, hx + 4.1, hy - 3.1, hy + 3.1, 0.0, 3.8, 6)
        yf = hy - 3.1
        sub = Geo(); archivolt(sub, 0.0, 2.3, 1.75, 'round', 1, y0=-0.06, step=0.34, proud=0.04, col=WARM); merge(G, sub, hx, yf)
        # talhas à porta e ao longo da casa
        for x, y, h in ((hx - 2.75, yf - 0.95, 2.3), (hx - 1.65, yf - 1.25, 1.75), (hx + 2.0, yf - 1.05, 2.1), (hx + 3.15, yf - 0.9, 2.4)): talha(G, (x, y, 0), h, high)
        # latada
        x0, x1, y0, y1 = hx + 4.4, hx + 8.8, hy - 4.4, hy + 2.8
        posts(G, [(x, y) for x in (x0 + 0.3, x1 - 0.3) for y in (y0 + 0.3, (y0 + y1) / 2, y1 - 0.3)], 2.75, 0.13)
        for x in (x0 + 0.3, x1 - 0.3): beam(G, (x, y0, 2.78), (x, y1, 2.78), 0.17, 0.17, WOOD, WOOD_D)
        for k in range(7): y = y0 + 0.4 + k * (y1 - y0 - 0.8) / 6; beam(G, (x0, y, 2.95), (x1, y, 2.95), 0.11, 0.11, WOOD, WOOD_L)
        for x, y in ((x0 + 0.3, y0 + 0.3), (x1 - 0.3, y1 - 0.3), (x1 - 0.3, y0 + 0.3)): tube(G, (x + 0.16, y, 0), (x - 0.1, y + 0.1, 2.9), 0.1, 6, WOOD, (0.4, 0.28, 0.18), r1=0.07)
        for k in range(30 if high else 14):
            ellipsoid(G, (rr.uniform(x0 + 0.2, x1 - 0.2), rr.uniform(y0 + 0.2, y1 - 0.2), 3.1 + rr.uniform(-0.05, 0.12)), rr.uniform(0.5, 0.85), rr.uniform(0.5, 0.85), rr.uniform(0.17, 0.3), ROUGH, tuple(c * rr.uniform(0.8, 1.35) for c in VINE), 8 if high else 6, 3)
        for k in range(16):
            x, y, c = rr.uniform(x0 + 0.5, x1 - 0.5), rr.uniform(y0 + 0.3, y1 - 0.5), (0.45, 0.14, 0.45) if k % 3 else (0.72, 0.82, 0.3)
            if high:
                for j in range(8): ellipsoid(G, (x + rr.uniform(-0.1, 0.1), y + rr.uniform(-0.1, 0.1), 2.72 - j * 0.065), 0.11, 0.11, 0.11, ROUGH, c, 6, 3)
            else: ellipsoid(G, (x, y, 2.5), 0.17, 0.17, 0.32, ROUGH, c, 6, 3)
        # lagareta de pisar, cheia de uvas, e pipas por baixo da latada
        lx, ly = (x0 + x1) / 2, y0 + 1.7
        lathe(G, (lx, ly, 0), [(1.3, -0.1), (1.42, 0.85), (1.26, 0.87), (1.2, 0.6), (0.0, 0.6)], 14, WOOD, (0.62, 0.42, 0.25))
        for z in (0.2, 0.65): lathe(G, (lx, ly, 0), [(1.345 + z * 0.14, z - 0.05), (1.37 + z * 0.14, z), (1.355 + z * 0.14, z + 0.05)], 14, METAL, IRON)
        ellipsoid(G, (lx, ly, 0.56), 1.2, 1.2, 0.22, ROUGH, (0.4, 0.1, 0.32), 12, 3, bottom=0.0)
        if high:
            for k in range(46): a, r = rr.uniform(0, 6.28), 1.1 * math.sqrt(rr.random()); ellipsoid(G, (lx + math.cos(a) * r, ly + math.sin(a) * r, 0.76 - r * 0.06), 0.1, 0.1, 0.09, ROUGH, tuple(c * rr.uniform(0.7, 1.5) for c in (0.42, 0.12, 0.38)), 6, 3)
        for x, y in ((x0 + 1.0, hy + 1.6), (x0 + 1.9, hy + 1.8), (x0 + 2.8, hy + 1.6)): barrel(G, (x, y, 0), 0.42, 1.0, (0.62, 0.38, 0.22))
        for x in (x0 + 1.4, x0 + 2.4): barrel(G, (x, hy + 1.7, 1.0), 0.38, 0.9, (0.6, 0.36, 0.2))
        # cestos de uvas à porta
        for x, y, c in ((hx - 0.2, yf - 2.6, (0.42, 0.12, 0.38)), (hx + 0.8, yf - 2.9, (0.7, 0.8, 0.3))):
            lathe(G, (x, y, 0), [(0.0, 0.0), (0.33, 0.0), (0.45, 0.45), (0.4, 0.45), (0.0, 0.3)], 11, ROUGH, (0.74, 0.55, 0.3)); ellipsoid(G, (x, y, 0.4), 0.38, 0.38, 0.22, ROUGH, c, 9, 3, bottom=0.0)
        out = Geo(); merge(out, G, -0.6, 0.6)
        return out

    # ------------------------------------------------------------------ a vila bonita

    def steps(G, n, r, sides=8, h=0.24, col=HEWN):
        for k in range(n): lathe(G, (0, 0, 0), [(r - k * 0.44, k * h - (0.6 if k == 0 else 0.0)), (r - k * 0.44, (k + 1) * h - 0.03), (r - k * 0.44 - 0.03, (k + 1) * h), (0.0, (k + 1) * h)], sides, ROUGH, tuple(c * (1.04 - 0.1 * (k % 2)) for c in col), smooth=False, rot0=math.pi / sides)
        return n * h

    def fonte(high, rng):
        """Fonte da Vila: tanque de mármore, coluna com quatro bicas e um telheiro de pedra em seis colunas."""
        G = Geo()
        lathe(G, (0, 0, 0), [(3.05, -0.6), (3.05, 0.13), (3.0, 0.16), (0.0, 0.16)], 8, ROUGH, HEWN, smooth=False, rot0=math.pi / 8)
        lathe(G, (0, 0, 0), [(2.35, 0.1), (2.35, 0.95), (2.46, 1.0), (2.46, 1.12), (2.05, 1.12), (2.02, 0.7)], 8, ROUGH, SMOOTH, smooth=False, rot0=math.pi / 8)
        lathe(G, (0, 0, 0), [(2.06, 0.86), (0.0, 0.88)], 8, DARK, WATER, rot0=math.pi / 8)
        # urna das bicas
        lathe(G, (0, 0, 0), [(0.62, 0.5), (0.62, 1.1), (0.4, 1.25), (0.34, 1.7), (0.62, 2.05), (0.66, 2.35), (0.42, 2.55), (0.16, 2.7), (0.22, 2.86), (0.0, 3.05)], 12, ROUGH, SMOOTH)
        for k in range(4):
            a = k * math.pi / 2 + math.pi / 4; u = (math.cos(a), math.sin(a))
            tube(G, (u[0] * 0.55, u[1] * 0.55, 2.15), (u[0] * 0.98, u[1] * 0.98, 2.12), 0.06, 6, METAL, GOLD)
            p = [(0.98, 2.1), (1.15, 1.95), (1.28, 1.6), (1.36, 0.86)]
            for (r0, z0), (r1, z1) in zip(p, p[1:]): tube(G, (u[0] * r0, u[1] * r0, z0), (u[0] * r1, u[1] * r1, z1), 0.065, 6, DARK, (0.62, 0.86, 0.96), caps=False)
            lathe(G, (u[0] * 1.36, u[1] * 1.36, 0.88), [(0.3, 0.0), (0.16, 0.05), (0.0, 0.06)], 9, DARK, (0.86, 0.96, 1.0))
        # colunas e telheiro
        for k in range(6):
            a = k * math.pi / 3 + math.pi / 6; x, y = math.cos(a) * 2.24, math.sin(a) * 2.24
            G.box((x, y, 1.2), (0.42, 0.42, 0.2), ROUGH, SMOOTH, rz=a); tube(G, (x, y, 1.3), (x, y, 3.65), 0.16, 9, ROUGH, SMOOTH, r1=0.135)
            G.box((x, y, 3.74), (0.44, 0.44, 0.2), ROUGH, SMOOTH, rz=a)
        lathe(G, (0, 0, 0), [(2.0, 3.84), (2.62, 3.84), (2.62, 4.08), (2.76, 4.14), (2.76, 4.24), (2.0, 4.24)], 6, ROUGH, SMOOTH, smooth=False, rot0=math.pi / 6)
        lathe(G, (0, 0, 0), [(2.0, 3.85), (0.0, 3.85)], 6, ROUGH, (1.0, 0.98, 0.94), smooth=False, rot0=math.pi / 6)
        lathe(G, (0, 0, 0), [(2.7, 4.24), (1.7, 4.75), (0.75, 5.25), (0.0, 5.5)], 6, TILE, TILE_COL, smooth=False, rot0=math.pi / 6)
        for k in range(6): a = k * math.pi / 3 + math.pi / 6; ridge(G, (math.cos(a) * 2.75, math.sin(a) * 2.75, 4.27), (0, 0, 5.52), 0.13)
        lathe(G, (0, 0, 0), [(0.34, 5.4), (0.2, 5.65), (0.3, 5.8), (0.3, 6.0), (0.0, 6.35)], 8, ROUGH, SMOOTH)
        for k in range(8):
            a = k * math.pi / 4
            if k % 2 == 0: geranium_pot(G, (math.cos(a) * 2.72, math.sin(a) * 2.72, 0.16), 1.15, (0.95, 0.2, 0.24) if k % 4 else (1.0, 0.5, 0.7), seed=k)
        lathe(G, (-0.7, -2.7, 0.16), [(0.0, 0.0), (0.17, 0.0), (0.28, 0.32), (0.13, 0.6), (0.18, 0.72), (0.0, 0.7)], 9, ROUGH, TALHA)
        return G

    def pelourinho(high, rng):
        """Pelourinho manuelino: degraus oitavados, coluna torsa, capitel com as armas, ferros e esfera armilar."""
        G = Geo()
        z = steps(G, 4, 2.9)
        lathe(G, (0, 0, 0), [(0.62, z), (0.62, z + 0.3), (0.5, z + 0.4), (0.44, z + 0.62), (0.3, z + 0.7)], 8, ROUGH, HEWN, smooth=False)
        top = 6.0
        tube(G, (0, 0, z + 0.6), (0, 0, top), 0.24, 10, ROUGH, HEWN)
        n = 26 if high else 12
        for s in range(3):  # cordões a subir em espiral
            p = [(math.cos(s * 2.094 + t * 7.5) * 0.25, math.sin(s * 2.094 + t * 7.5) * 0.25, z + 0.66 + t * (top - z - 0.7)) for t in [k / n for k in range(n + 1)]]
            for a, b in zip(p, p[1:]): tube(G, a, b, 0.12, 6, ROUGH, SMOOTH, caps=False)
        for zz in (3.3,): lathe(G, (0, 0, 0), [(0.3, zz - 0.14), (0.46, zz - 0.06), (0.46, zz + 0.06), (0.3, zz + 0.14)], 12, ROUGH, HEWN)
        lathe(G, (0, 0, 0), [(0.3, top - 0.05), (0.62, top + 0.28), (0.62, top + 0.95), (0.74, top + 1.0), (0.74, top + 1.14), (0.3, top + 1.3), (0.2, top + 1.5), (0.0, top + 1.5)], 8, ROUGH, HEWN, smooth=False, rot0=math.pi / 8)
        for k in range(4):
            a = k * math.pi / 2; d = (math.cos(a), math.sin(a))
            shield(G, (d[0] * 0.63, d[1] * 0.63, top + 0.62), (d[0], d[1], 0), 0.27, (0.76, 0.1, 0.08) if k % 2 else (0.12, 0.26, 0.64), (0.96, 0.94, 0.88))
            a += math.pi / 4; d = (math.cos(a), math.sin(a))     # ferros recurvados
            p = [(0.55, top + 0.3), (1.1, top + 0.36), (1.32, top + 0.6), (1.16, top + 0.78)]
            for (r0, z0), (r1, z1) in zip(p, p[1:]): tube(G, (d[0] * r0, d[1] * r0, z0), (d[0] * r1, d[1] * r1, z1), 0.05, 6, METAL, IRON)
        c = top + 2.0
        for k in range(3 if not high else 4):
            a = k * math.pi / (3 if not high else 4); m = 14
            q = [(math.cos(a) * math.cos(t) * 0.52, math.sin(a) * math.cos(t) * 0.52, c + math.sin(t) * 0.52) for t in [j * 2 * math.pi / m for j in range(m + 1)]]
            for u, v in zip(q, q[1:]): tube(G, u, v, 0.04, 5, METAL, GOLD, caps=False)
        for zz, r in ((0.0, 0.53), (0.26, 0.45), (-0.26, 0.45)):
            q = [(math.cos(j * math.pi / 8) * r, math.sin(j * math.pi / 8) * r, c + zz) for j in range(17)]
            for u, v in zip(q, q[1:]): tube(G, u, v, 0.045, 5, METAL, GOLD, caps=False)
        ellipsoid(G, (0, 0, c), 0.16, 0.16, 0.16, METAL, GOLD, 8, 4)
        tube(G, (0, 0, c + 0.5), (0, 0, c + 1.3), 0.045, 6, METAL, IRON); G.box((0, 0, c + 1.05), (0.5, 0.07, 0.09), METAL, IRON)
        for x, y in ((-1.5, -1.6), (1.6, -1.5)): geranium_pot(G, (x, y, 0.24), 1.2, (0.95, 0.22, 0.22), seed=int(x * 3) + 9)
        return G

    def cruzeiro(high, rng):
        """Cruzeiro: três degraus quadrados, fuste oitavado, cruz trevada de granito e flores deixadas ao pé."""
        G = Geo()
        for k in range(3): block(G, 0, 0, 4.8 - k * 1.05, 4.8 - k * 1.05, -0.6 if k == 0 else k * 0.28, (k + 1) * 0.28, ROUGH, tuple(c * (1.04 - 0.1 * (k % 2)) for c in HEWN))
        z = 0.84
        block(G, 0, 0, 1.25, 1.25, z, z + 1.05, ROUGH, HEWN); G.box((0, 0, z + 1.12), (1.5, 1.5, 0.18), ROUGH, HEWN)
        for s in (-1, 1): G.box((0, s * 0.63, z + 0.55), (0.8, 0.03, 0.66), ROUGH, (0.9, 0.86, 0.8), skip=('+y' if s < 0 else '-y',))
        z += 1.2
        tube(G, (0, 0, z), (0, 0, z + 3.0), 0.27, 8, ROUGH, HEWN, r1=0.21, smooth=False)
        lathe(G, (0, 0, 0), [(0.22, z + 2.95), (0.45, z + 3.15), (0.45, z + 3.32), (0.0, z + 3.36)], 8, ROUGH, HEWN, smooth=False)
        c = z + 4.55
        G.box((0, 0, c - 0.05), (0.32, 0.28, 2.3), ROUGH, SMOOTH); G.box((0, 0, c + 0.22), (1.6, 0.28, 0.32), ROUGH, SMOOTH)
        for x, zz in ((0, c + 1.12), (-0.82, c + 0.22), (0.82, c + 0.22)):
            for dx, dz in ((0.16, 0.0), (-0.16, 0.0), (0.0, 0.16), (0.0, -0.16)): ellipsoid(G, (x + dx, 0, zz + dz), 0.16, 0.15, 0.16, ROUGH, SMOOTH, 8, 4)
        rr = random.Random(4)
        for k in range(20):
            x = rr.uniform(-1.4, 1.4); ellipsoid(G, (x, -1.05 - rr.uniform(0, 0.25), 0.62 + rr.uniform(0, 0.16)), 0.13, 0.13, 0.11, ROUGH, rr.choice(((0.96, 0.2, 0.26), (1.0, 0.82, 0.2), (0.98, 0.95, 0.9), (0.95, 0.45, 0.7))), 6, 3)
        for k in range(8): ellipsoid(G, (-1.3 + k * 0.37, -1.16, 0.58), 0.24, 0.16, 0.1, ROUGH, VINE, 7, 3)
        for s in (-1, 1): geranium_pot(G, (s * 1.95, -1.95, 0.28), 1.2, (0.95, 0.2, 0.24), seed=s + 20)
        return G

    def cypress(G, x, y, h, high):
        tube(G, (x, y, -0.3), (x, y, 0.6), 0.14, 6, WOOD, (0.42, 0.3, 0.2))
        lathe(G, (x, y, 0), [(0.0, 0.4), (0.5, 0.6), (0.66, h * 0.3), (0.56, h * 0.6), (0.3, h * 0.86), (0.0, h)], 10 if high else 7, ROUGH, (0.15, 0.36, 0.15))
        if high:
            rr = random.Random(int(x * 13 + y * 7))
            for k in range(26):
                t, a = rr.uniform(0.1, 0.85), rr.uniform(0, 6.28); r = 0.6 * (1 - t) ** 0.5 + 0.06
                ellipsoid(G, (x + math.cos(a) * r, y + math.sin(a) * r, 0.5 + t * (h - 0.6)), 0.17, 0.17, 0.34, ROUGH, (0.17 * rr.uniform(0.8, 1.3), 0.4 * rr.uniform(0.85, 1.2), 0.15), 6, 3)

    def jardim(high, rng):
        """Jardim de solar: quatro canteiros de buxo com flores, tanque redondo com repuxo, laranjeiras, ciprestes,
        bancos de azulejo e um muro baixo com pérgola de rosas ao fundo."""
        G = Geo(); rr = random.Random(33)
        R = 7.2
        # chão de saibro com guia de pedra
        block(G, 0, 0, 2 * R, 2 * R, -0.8, 0.1, GRANITE, WARM); block(G, 0, 0, 2 * R - 0.7, 2 * R - 0.7, 0.0, 0.13, ROUGH, (0.93, 0.79, 0.56))
        for sx in (-1, 1):
            for sy in (-1, 1):
                cx, cy = sx * 3.95, sy * 3.95; w = 4.7
                block(G, cx, cy, w, w, 0.0, 0.26, ROUGH, (0.44, 0.28, 0.16))
                # sebe de buxo à volta, com o canto de dentro cortado para o tanque
                for x, y, a, b in ((cx, cy + sy * w / 2, w + 0.4, 0.5), (cx + sx * w / 2, cy, 0.5, w + 0.4), (cx + sx * 0.75, cy - sy * w / 2, w - 1.1, 0.5), (cx - sx * w / 2, cy + sy * 0.75, 0.5, w - 1.1)):
                    G.box((x, y, 0.42), (a, b, 0.72), ROUGH, tuple(c * rr.uniform(0.92, 1.1) for c in BUXO), skip=('-z',))
                beam(G, (cx - sx * (w / 2 - 1.45), cy - sy * w / 2, 0.42), (cx - sx * w / 2, cy - sy * (w / 2 - 1.45), 0.42), 0.5, 0.72, ROUGH, BUXO)
                for x, y in ((cx + sx * w / 2, cy + sy * w / 2), (cx - sx * w / 2, cy + sy * w / 2), (cx + sx * w / 2, cy - sy * w / 2)): ellipsoid(G, (x, y, 0.98), 0.46, 0.46, 0.46, ROUGH, (0.22, 0.48, 0.17), 10 if high else 7, 5 if high else 4)
                # flores às riscas, uma cor por canteiro
                cols = {(-1, -1): ((0.96, 0.2, 0.26), (1.0, 0.86, 0.3)), (1, -1): ((1.0, 0.76, 0.16), (0.98, 0.96, 0.9)), (-1, 1): ((0.7, 0.36, 0.82), (0.98, 0.96, 0.9)), (1, 1): ((0.98, 0.45, 0.68), (0.96, 0.2, 0.26))}[(sx, sy)]
                n = 8 if high else 5
                for i in range(n):
                    for j in range(n):
                        x, y = cx + (i / (n - 1) - 0.5) * (w - 1.2), cy + (j / (n - 1) - 0.5) * (w - 1.2)
                        if (x * x + y * y) ** 0.5 < 3.5 or ((x - cx) ** 2 + (y - cy) ** 2) < 0.7: continue
                        s = 0.23 if high else 0.36
                        ellipsoid(G, (x + rr.uniform(-0.06, 0.06), y + rr.uniform(-0.06, 0.06), 0.36), s * 1.25, s * 1.25, 0.2, ROUGH, (0.26, 0.54, 0.2), 6, 3)
                        ellipsoid(G, (x, y, 0.53), s, s, 0.14, ROUGH, cols[(i if sx > 0 else j) % 2], 7 if high else 6, 3)
                if sy > 0: cypress(G, cx, cy, 6.4, high)
                else: sub = laranjeira(high, rng); merge(G, sub, cx, cy, 0.2, sx * 1.3, 1.05)
        # tanque com repuxo de duas taças
        lathe(G, (0, 0, 0), [(2.05, 0.0), (2.05, 0.66), (2.2, 0.72), (2.2, 0.86), (1.8, 0.86), (1.76, 0.5)], 16, GRANITE, MARBLE)
        lathe(G, (0, 0, 0), [(1.8, 0.66), (0.0, 0.68)], 14, DARK, WATER)
        lathe(G, (0, 0, 0), [(0.34, 0.5), (0.2, 1.0), (0.24, 1.35), (0.95, 1.66), (1.02, 1.8), (0.9, 1.8), (0.0, 1.7)], 14, GRANITE, MARBLE)
        lathe(G, (0, 0, 0), [(0.9, 1.76), (0.0, 1.78)], 12, DARK, WATER)
        lathe(G, (0, 0, 0), [(0.16, 1.7), (0.12, 2.2), (0.46, 2.42), (0.5, 2.52), (0.0, 2.5)], 12, GRANITE, MARBLE)
        lathe(G, (0, 0, 0), [(0.1, 2.5), (0.13, 2.8), (0.05, 3.15), (0.0, 3.2)], 8, DARK, (0.84, 0.95, 1.0))
        for k in range(8):
            a = k * math.pi / 4; u = (math.cos(a), math.sin(a)); p = [(1.0, 1.8), (1.2, 1.66), (1.34, 1.3), (1.42, 0.68)]
            for (r0, z0), (r1, z1) in zip(p, p[1:]): tube(G, (u[0] * r0, u[1] * r0, z0), (u[0] * r1, u[1] * r1, z1), 0.05, 5, DARK, (0.66, 0.88, 0.97), caps=False)
        # muro do fundo com pérgola de rosas e bancos de azulejo
        block(G, 0, R - 0.25, 2 * R, 0.4, -0.8, 1.9, CAL); band(G, 0, R - 0.25, 2 * R + 0.02, 0.44, 0.1, 0.55, TRIM, (0.24, 0.4, 0.78)); G.box((0, R - 0.25, 1.96), (2 * R + 0.2, 0.62, 0.14), GRANITE, WARM)
        for x in (-2.6, -0.9, 0.9, 2.6): tube(G, (x, R - 1.5, 0), (x, R - 1.5, 2.9), 0.15, 9, CAL, (1, 1, 1)); G.box((x, R - 1.5, 2.96), (0.44, 0.44, 0.14), GRANITE, WARM)
        for y in (R - 1.5, R - 0.35): beam(G, (-3.0, y, 3.1), (3.0, y, 3.1), 0.16, 0.16, WOOD, WOOD_D)
        for k in range(8): beam(G, (-2.8 + k * 0.8, R - 1.85, 3.24), (-2.8 + k * 0.8, R - 0.05, 3.24), 0.1, 0.12, WOOD, WOOD_L)
        for x in (-2.6, 2.6): tube(G, (x, R - 0.35, 1.9), (x, R - 0.35, 3.1), 0.1, 6, WOOD, WOOD_D)
        for k in range(24 if high else 12):
            x, y = rr.uniform(-3.0, 3.0), R - rr.uniform(0.1, 1.8); ellipsoid(G, (x, y, 3.36 + rr.uniform(-0.05, 0.1)), rr.uniform(0.4, 0.62), rr.uniform(0.35, 0.55), rr.uniform(0.15, 0.24), ROUGH, tuple(c * rr.uniform(0.85, 1.25) for c in (0.24, 0.5, 0.17)), 8 if high else 6, 3)
        for k in range(44 if high else 14):
            x, y = rr.uniform(-3.1, 3.1), R - rr.uniform(0.0, 2.0); s = 0.12 if high else 0.2; ellipsoid(G, (x, y, 3.54 + rr.uniform(-0.2, 0.08)), s, s, s, ROUGH, (0.98, 0.32, 0.5) if k % 3 else (1.0, 0.9, 0.86), 6, 3)
        for x, r in ((-R + 0.75, math.pi / 2), (R - 0.75, -math.pi / 2)):
            sub = Geo(); block(sub, 0, 0, 2.4, 0.55, 0.0, 0.55, CAL); G2 = (0.2, 0.36, 0.76)
            for k in range(6): sub.box((-1.0 + k * 0.4, -0.285, 0.32), (0.3, 0.03, 0.3), CAL, G2 if k % 2 else (0.96, 0.8, 0.3), skip=('+y',))
            sub.box((0, 0, 0.6), (2.6, 0.66, 0.1), GRANITE, MARBLE); merge(G, sub, x, 0, 0, r)
        return G

    deco = dict(wobble=0.0, lean=0.0, bevel=0.03)
    return [
        ('queijaria', queijaria, 1024, dict(smoke=chimney_top(V_QUEI, -2.6, 1.4))),
        ('fumeiro', fumeiro, 1024, dict(smoke=(0.7, -1.15, 7.2))),
        ('adega', adega, 1024, {}),
        ('fonte', fonte, 1024, deco),
        ('pelourinho', pelourinho, 512, dict(deco, ao_samples=24)),
        ('cruzeiro', cruzeiro, 512, dict(deco, ao_samples=24)),
        ('jardim', jardim, 1024, dict(deco, ext=0.1, ray=0.3)),
    ]
