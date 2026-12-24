"""As duas casas da tropa que faltavam (usado por edificios.py): o campo de tiro, onde se fazem besteiros (e mais tarde
arcabuzeiros e mosqueteiros), e a cavalariça, onde se fazem cavaleiros. O quartel fica só com quem leva lança.

De longe têm de se distinguir umas das outras: o quartel é a casa alta de pedra com a bandeira, o campo de tiro vê-se
pelos alvos grandes e a cavalariça pelos arcos com cavalos e pelo cercado. Mesmas convenções: a frente em -y.
Referências: as barreiras de tiro das vilas medievais, as cavalariças dos castelos e as coudelarias do Alentejo (Alter).
"""
import math, random
from geo2 import *
from common import Geo
import casas

WARM = (1.16, 1.1, 1.0)
GOLD = (0.95, 0.72, 0.2)
CREAM = (0.96, 0.92, 0.82)
RED = (0.8, 0.13, 0.1)
BLUE = (0.14, 0.3, 0.66)
GRASS = (0.36, 0.56, 0.2)


def install(edif):
    house, posts, chimney_top, standing_horse, geranium_pot, fence = (edif[k] for k in ('house', 'posts', 'chimney_top', 'standing_horse', 'geranium_pot', 'fence'))

    # ------------------------------------------------------------------ campo de tiro

    def butt(G, x, y, z, r, high, bolts=0, seed=1):
        """Alvo de palha num cavalete, pintado às rodas, virado para -y."""
        for s in (-1, 1): beam(G, (x + s * r * 0.95, y + 0.05, 0), (x + s * r * 0.3, y + 0.25, z + r * 1.15), 0.15, 0.15, WOOD, WOOD_D)
        beam(G, (x, y + 1.5, 0), (x, y + 0.35, z + r * 0.9), 0.14, 0.14, WOOD, WOOD_D)
        beam(G, (x - r * 0.95, y + 0.05, z - r * 0.8), (x + r * 0.95, y + 0.05, z - r * 0.8), 0.13, 0.13, WOOD, WOOD_L)
        n = 24 if high else 14
        tube(G, (x, y + 0.3, z), (x, y - 0.2, z), r, n, ROUGH, STRAW, smooth=False)
        for k, (q, col) in enumerate(((0.9, CREAM), (0.68, RED), (0.46, CREAM), (0.24, GOLD))):
            tube(G, (x, y - 0.18, z), (x, y - 0.215 - k * 0.012, z), r * q, n, CLOTH, col, smooth=False)
        rr = random.Random(seed)
        for _ in range(bolts):
            a, d = rr.uniform(0, 6.28), rr.uniform(0.1, 0.62) * r
            p = (x + math.cos(a) * d, y - 0.2, z + math.sin(a) * d); e = (p[0] + rr.uniform(-0.1, 0.1), y - 1.0, p[2] + 0.1)
            tube(G, p, e, 0.035, 5, WOOD, WOOD_L)
            for s in (-1, 1): face_out(G, [(e[0], e[1] + 0.28, e[2]), (e[0], e[1], e[2]), (e[0] + s * 0.11, e[1] - 0.04, e[2]), (e[0] + s * 0.11, e[1] + 0.22, e[2])], (0, 0, 1), CLOTH, RED)

    V_TIRO = dict(w=6.6, d=5.4, h=3.5, rh=1.8, chimney=-1.7, shutter=casas.GREEN, door=casas.RED, pots=1)

    def tiro(high, rng):
        """Campo de tiro: a casa dos besteiros à esquerda, três alvos grandes contra um talude com muro e, à frente, a
        bancada coberta por um toldo às riscas onde se armam as bestas."""
        G = Geo()
        hx, hy = -5.0, 2.7
        house(G, hx, hy, V_TIRO, high, rng)
        # a tabuleta por cima da porta: um alvo com uma besta
        yf = hy - 2.7
        beam(G, (hx + 1.9, yf, 3.0), (hx + 1.9, yf - 1.5, 3.0), 0.12, 0.12, WOOD, WOOD_D)
        for s in (-1, 1):
            tube(G, (hx + 1.9 + s * 0.02, yf - 0.9, 2.25), (hx + 1.9 + s * 0.07, yf - 0.9, 2.25), 0.62, 18 if high else 12, CLOTH, CREAM, smooth=False)
            tube(G, (hx + 1.9 + s * 0.06, yf - 0.9, 2.25), (hx + 1.9 + s * 0.09, yf - 0.9, 2.25), 0.42, 18 if high else 12, CLOTH, RED, smooth=False)
            tube(G, (hx + 1.9 + s * 0.08, yf - 0.9, 2.25), (hx + 1.9 + s * 0.11, yf - 0.9, 2.25), 0.2, 12 if high else 8, CLOTH, GOLD, smooth=False)
        # talude de terra com relva, e o muro que para os virotes
        x0, x1, yb = -1.0, 8.8, 5.2
        block(G, (x0 + x1) / 2, yb + 0.6, x1 - x0, 0.6, -1.0, 3.1, GRANITE, WARM)
        for k in range(6): G.box((x0 + 0.8 + k * (x1 - x0 - 1.6) / 5, yb + 0.6, 3.35), (0.95, 0.7, 0.55), GRANITE, WARM, skip=('-z',))
        for a, b, z, c in ((x0, x1, 1.25, GRASS),):
            face_out(G, [(a, yb + 0.32, z), (b, yb + 0.32, z), (b, yb - 1.1, 0.0), (a, yb - 1.1, 0.0)], (0, -1, 1), ROUGH, c)
            for x, s in ((a, -1), (b, 1)): face_out(G, [(x, yb + 0.32, z), (x, yb - 1.1, 0.0), (x, yb + 0.32, 0.0)], (s, 0, 0), ROUGH, (0.5, 0.36, 0.2))
        for k, (x, r, z, n) in enumerate(((0.9, 1.2, 1.75, 2), (4.0, 1.55, 2.25, 4), (7.2, 1.2, 1.75, 3))): butt(G, x, 3.3 - 0.4 * (k == 1), z, r, high, n, seed=5 + k)
        # bancada coberta
        a, b, y, h = 0.0, 8.0, -3.6, 2.9
        posts(G, [(x, y - 0.9) for x in (a, (a + b) / 2, b)], h - 0.35, 0.12); posts(G, [(x, y + 0.9) for x in (a, (a + b) / 2, b)], h + 0.25, 0.12)
        n = 9
        for k in range(n):
            u0, u1 = a - 0.35 + k * (b - a + 0.7) / n, a - 0.35 + (k + 1) * (b - a + 0.7) / n; col = CREAM if k % 2 else BLUE
            q = [(u0, y - 1.35, h - 0.45), (u1, y - 1.35, h - 0.45), (u1, y + 1.2, h + 0.4), (u0, y + 1.2, h + 0.4)]
            face_out(G, q, (0, -0.3, 1), CLOTH, col); face_out(G, [(p[0], p[1], p[2] - 0.05) for p in q], (0, 0.3, -1), CLOTH, tuple(c * 0.7 for c in col))
            for s in (-1, 1): face_out(G, [(u0, y - 1.35 + s * 0.02, h - 0.45), (u1, y - 1.35 + s * 0.02, h - 0.45), (u1, y - 1.35 + s * 0.02, h - 0.72), ((u0 + u1) / 2, y - 1.35 + s * 0.02, h - 0.95), (u0, y - 1.35 + s * 0.02, h - 0.72)], (0, s, 0), CLOTH, col)
        G.box(((a + b) / 2, y - 0.75, 1.0), (b - a - 0.5, 0.55, 0.12), WOOD, WOOD_L)
        for x in (a + 0.9, (a + b) / 2 - 1.2, (a + b) / 2 + 1.2, b - 0.9): G.box((x, y - 0.75, 0.48), (0.14, 0.45, 0.94), WOOD, WOOD_D, skip=('-z',))
        for k, x in enumerate((1.5, 3.1, 5.4, 6.7)):      # bestas em cima da bancada
            q = 0.25 * (k - 1.5)
            box_rot(G, (x, y - 0.75, 1.13), (0.11, 0.95, 0.1), WOOD, (0.5, 0.3, 0.16), rz=q)
            box_rot(G, (x + math.sin(q) * -0.35, y - 0.75 + 0.35, 1.17), (0.9, 0.08, 0.07), METAL, (0.55, 0.56, 0.6), rz=q)
        for x, yy in ((-0.9, -4.0), (-1.4, -3.3)): barrel(G, (x, yy, 0), 0.34, 0.85)
        for k in range(7): tube(G, (-0.9 + 0.16 * math.cos(k), -4.0 + 0.16 * math.sin(k), 0.7), (-0.9 + 0.24 * math.cos(k), -4.0 + 0.24 * math.sin(k), 1.45), 0.03, 4, WOOD, WOOD_L)
        # bandeirola que mostra o vento
        tube(G, (8.6, -5.6, 0), (8.6, -5.6, 6.4), 0.09, 7, WOOD, WOOD_L, r1=0.06); ellipsoid(G, (8.6, -5.6, 6.5), 0.14, 0.14, 0.14, METAL, GOLD, 8, 4)
        for s in (-1, 1): face_out(G, [(8.55, -5.6 + s * 0.02, 6.3), (8.55, -5.6 + s * 0.02, 5.1), (6.1, -5.6 + s * 0.02 + 0.2, 5.6)], (0, s, 0), CLOTH, RED)
        geranium_pot(G, (hx - 1.6, yf - 0.4, 0), 2.0, (0.95, 0.2, 0.22), seed=31)
        return G

    # ------------------------------------------------------------------ cavalariça

    def cavalos(high, rng):
        """Cavalariça: corpo caiado de quatro arcos com cavalos a espreitar, palheiro no meio com a roldana, e à frente um
        cercado com um cavalo branco, fardos e bebedouro."""
        G = Geo()
        W, D, H, cx, cy = 15.6, 5.6, 3.6, 0.0, 3.0
        xs = [-6.0, -3.0, 3.0, 6.0]
        yf = cy - D / 2
        sub = Geo()
        ops = [dict(x=x, w=2.1, sill=0.0, spring=1.75, kind='round', depth=0.5, back=DARK, back_col=(0.13, 0.09, 0.07)) for x in xs]
        wall(sub, -W / 2, W / 2, -1.2, H, ops, 0.5, CAL)
        for x in xs: archivolt(sub, x, 2.1, 1.75, 'round', 1, y0=-0.05, step=0.3, proud=0.0, col=WARM)
        merge(G, sub, cx, yf)
        block(G, cx, cy, W, D, -1.2, H, CAL, top=False, sides=(1, 2, 3))
        for x in (-W / 2 - 0.01, W / 2 + 0.01): block(G, x, cy, 0.04, D + 0.04, -0.2, 0.9, TRIM, top=False)
        block(G, cx, cy + D / 2 + 0.01, W, 0.04, -0.2, 0.9, TRIM, top=False)
        edges = [-W / 2] + [e for x in xs for e in (x - 1.36, x + 1.36)] + [W / 2]
        for k in range(0, len(edges), 2):
            u0, u1 = edges[k], edges[k + 1]
            if u1 - u0 > 0.1: G.box(((u0 + u1) / 2, yf - 0.02, 0.35), (u1 - u0, 0.06, 1.1), TRIM, (1, 1, 1), skip=('+y', '-z'))
        gable_roof(G, cx, cy, W, D, H, 1.9, high, rng, og=0.35, oe=0.55)
        for s in (-1, 1): face_out(G, [(s * W / 2, cy - D / 2, H), (s * W / 2, cy + D / 2, H), (s * W / 2, cy, H + 1.9)], (s, 0, 0), CAL)
        # palheiro: corpo mais alto ao meio, com a porta do feno e a roldana
        PW, PH = 3.7, 6.2
        block(G, cx, cy - 0.15, PW, D + 0.5, -1.2, PH, CAL, top=False)
        block(G, cx, cy - 0.15, PW + 0.06, D + 0.56, -0.2, 0.9, TRIM, top=False)
        yp = cy - 0.15 - (D + 0.5) / 2
        door = Geo(); door.box((0, -0.03, 1.2), (1.9, 0.1, 2.4), WOOD, (0.62, 0.16, 0.1), skip=('+y', '-z')); frame(door, 0.0, 1.9, 0.0, 2.4, y=-0.06, m=0.24, col=WARM, sill=False)
        for s in (-1, 1): beam(door, (-0.85 * s, -0.1, 0.2), (0.85 * s, -0.1, 2.2), 0.14, 0.05, WOOD, CREAM)
        door.box((0, -0.03, 4.55), (1.5, 0.1, 1.6), DARK, (0.14, 0.09, 0.06), skip=('+y',)); frame(door, 0.0, 1.5, 3.75, 5.35, y=-0.05, m=0.2, col=WARM)
        merge(G, door, cx, yp)
        for k in range(5): ellipsoid(G, (cx - 0.55 + k * 0.28, yp - 0.12, 4.0 + 0.12 * (k % 2)), 0.3, 0.28, 0.24, ROUGH, STRAW, 7 if high else 5, 3)
        roof = Geo(); gable_roof(roof, 0, 0, D + 0.5, PW, PH, 1.5, high, rng, og=0.4, oe=0.5); merge(G, roof, cx, cy - 0.15, 0, math.pi / 2)
        for s, y in ((-1, yp), (1, yp + D + 0.5)): face_out(G, [(cx - PW / 2, y, PH), (cx + PW / 2, y, PH), (cx, y, PH + 1.5)], (0, s, 0), CAL)
        beam(G, (cx, yp + 0.2, PH + 0.75), (cx, yp - 1.5, PH + 0.75), 0.2, 0.22, WOOD, WOOD_D)
        tube(G, (cx, yp - 1.3, PH + 0.65), (cx, yp - 1.3, 4.0), 0.03, 4, ROUGH, (0.7, 0.6, 0.42), caps=False)
        box_rot(G, (cx, yp - 1.3, 3.65), (1.0, 0.7, 0.65), ROUGH, STRAW, rz=0.3)
        # catavento: um cavalo dourado no alto
        t = PH + 1.5
        tube(G, (cx, cy, t - 0.1), (cx, cy, t + 1.5), 0.05, 5, METAL, IRON)
        for u, v, su, sv in ((0, 1.75, 1.15, 0.34), (0.6, 2.08, 0.3, 0.55), (0.82, 2.36, 0.42, 0.22), (-0.62, 1.7, 0.16, 0.6), (0.42, 1.38, 0.13, 0.5), (-0.4, 1.38, 0.13, 0.5)): G.box((cx + u, cy, t + v), (su, 0.08, sv), METAL, GOLD)
        # cavalos nas baias, de cabeça de fora
        hides = (((0.45, 0.24, 0.13), (0.13, 0.09, 0.08)), ((0.86, 0.84, 0.8), (0.62, 0.6, 0.58)), ((0.68, 0.42, 0.2), (0.93, 0.86, 0.7)), ((0.24, 0.16, 0.13), (0.08, 0.06, 0.06)))
        for x, (hide, mane) in zip(xs, hides): merge(G, standing_horse(high, hide, mane, None), cx + x, yf + 0.75, 0, math.pi)
        for x in xs: G.box((cx + x, yf - 0.1, 0.55), (2.0, 0.12, 0.2), WOOD, WOOD_L)
        # cercado, com o cavalo de batalha
        px0, px1, py0, py1 = -7.6, -1.2, -6.6, -1.9
        fence(G, [(px0, py0, 0), (px1, py0, 0), (px1, py1, 0), (px0, py1, 0)], 1.15, gap=1, step=1.5)
        merge(G, standing_horse(high, (0.95, 0.93, 0.9), (0.72, 0.7, 0.68), BLUE), -4.4, -4.3, 0, -2.0, 1.12)
        # bebedouro, fardos e uma sela
        block(G, 4.6, -4.4, 2.8, 0.9, -0.2, 0.7, GRANITE, WARM)
        G.quad_out([(3.35, -4.72, 0.72), (5.85, -4.72, 0.72), (5.85, -4.08, 0.72), (3.35, -4.08, 0.72)], (0, 0, 1), DARK, (0.3, 0.52, 0.62))
        for k, (x, y, z) in enumerate(((7.0, -1.9, 0.33), (7.0, -2.8, 0.33), (7.05, -2.3, 0.98))): box_rot(G, (x, y, z), (1.15, 0.78, 0.64), ROUGH, tuple(c * (1.0 - 0.06 * (k % 3)) for c in STRAW), rz=0.12 * (k - 1))
        for x in (1.3, 2.5): tube(G, (x, -5.6, 0), (x, -5.6, 1.15), 0.08, 5, WOOD, WOOD_D)
        beam(G, (1.0, -5.6, 1.15), (2.8, -5.6, 1.15), 0.14, 0.14, WOOD, WOOD_L)
        ellipsoid(G, (1.9, -5.6, 1.36), 0.42, 0.34, 0.2, ROUGH, (0.46, 0.22, 0.12), 9 if high else 6, 4); G.box((1.9, -5.6, 1.2), (0.95, 0.66, 0.1), CLOTH, RED)
        return G

    return [
        ('tiro', tiro, 1024, dict(smoke=chimney_top(V_TIRO, -5.0, 2.7))),
        ('cavalos', cavalos, 1024, dict(ext=0.12, ray=0.4)),
    ]
