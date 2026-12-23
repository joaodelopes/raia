"""O que um edifício ganha quando é melhorado (usado por edificios.py).

As casas começam pobres, de pedra solta (uma de telha, outra de colmo), passam à casa caiada de sempre e acabam em
solar: dois pisos, cunhais e cornija de granito, armas da família e, num deles, a torre. As oficinas ganham anexos no
quintal: telheiro, armazém, pombal, latada, cavalariça e parada; a torre de vigia ganha um varandim de madeira e um
telhado. Mesmas convenções: frente em -y.
"""
import math, random
from geo2 import *
from common import Geo
from mathutils import Vector
import casas

SCHIST = (1.42, 1.12, 0.8)     # pedra solta, quente ao sol
WARM = (1.16, 1.1, 1.0)        # cantaria dos solares
VINE = (0.25, 0.52, 0.13)
GOLD = (0.95, 0.72, 0.2)


def install(edif):
    """Recebe o módulo edificios (casa, bandeira, mula…) e devolve os modelos novos."""
    house, posts, chimney_top, pinnacle, flag, rack, mula, geranium_pot = (
        edif['house'], edif['posts'], edif['chimney_top'], edif['pinnacle'], edif['flag'], edif['rack'], edif['mula'], edif['geranium_pot'])

    # ------------------------------------------------------------------ telhados

    def hip(G, w, d, h, rh, high, rng):
        """Telhado de quatro águas sobre w × d, com a cumeeira ao longo de x e o beirado à portuguesa."""
        o = 0.6
        X, Y = w / 2 + o, d / 2 + o
        tan = rh / (d / 2); zE = h - o * tan; H = h + rh - zE
        for s in (-1, 1):
            up = Vector((0, -s * Y, H)); L = up.length
            slope(G, (-X, s * Y, zE), (X, s * Y, zE), up, L, high, rng, Y / L, Y / L)
            up = Vector((-s * Y, 0, H)); L = up.length
            slope(G, (s * X, -Y, zE), (s * X, Y, zE), up, L, high, rng, Y / L, Y / L)
        t = h + rh + 0.1
        ridge(G, (-X + Y, 0, t), (X - Y, 0, t))
        for sx in (-1, 1):
            for sy in (-1, 1): ridge(G, (sx * X, sy * Y, zE + 0.1), (sx * (X - Y), 0, t), 0.18, (0.72, 0.37, 0.22))

    def thatch(G, w, d, h, rh, high, rng):
        """Colmo: duas águas grossas de palha, às camadas, com a cumeeira atada."""
        X, Z, T = w / 2 + 0.4, d / 2 + 0.7, 0.42
        tan = rh / (d / 2); zE = h + rh - Z * tan; L = math.hypot(Z, Z * tan)
        for s in (-1, 1):
            dn = Vector((0, s * Z, -Z * tan)).normalized(); n = Vector((0, s * Z * tan, Z)).normalized()
            A, B = Vector((-X, 0, h + rh)), Vector((X, 0, h + rh))
            a0, b0, a1, b1 = A + n * T, B + n * T, A + dn * L + n * T * 0.8, B + dn * L + n * T * 0.8
            if not high: face_out(G, [a0, b0, b1, a1], n, ROUGH, STRAW)
            face_out(G, [A + dn * L, B + dn * L, b1, a1], dn, ROUGH, (0.6, 0.45, 0.22))
            face_out(G, [A, B, B + dn * L, A + dn * L], -n, SOFFIT, (0.4, 0.28, 0.18))
            for e, q in ((-1, (A, a0, a1, A + dn * L)), (1, (B, b0, b1, B + dn * L))): face_out(G, list(q), (e, 0, 0), ROUGH, (0.66, 0.5, 0.25))
            if high:
                rows, cols = 7, int(2 * X / 0.13)
                for r in range(rows):
                    for c in range(cols):
                        x = -X + (c + 0.5) * 2 * X / cols + rng.uniform(-0.03, 0.03)
                        t0, t1 = r * L / rows, min(L + 0.12, (r + 1.25) * L / rows + rng.uniform(-0.08, 0.1))
                        g = rng.uniform(0.74, 1.12); k = 0.075
                        p0 = Vector((x, 0, h + rh)) + dn * t0 + n * (T - 0.02); p1 = Vector((x + rng.uniform(-0.05, 0.05), 0, h + rh)) + dn * t1 + n * (T * 0.86 + 0.09)
                        col = (STRAW[0] * g, STRAW[1] * g * rng.uniform(0.92, 1.0), STRAW[2] * g * rng.uniform(0.7, 1.0))
                        face_out(G, [p0 - Vector((k, 0, 0)), p0 + Vector((k, 0, 0)), p1 + Vector((k, 0, 0)), p1 - Vector((k, 0, 0))], n, ROUGH, col)
                        face_out(G, [p1 - Vector((k, 0, 0)), p1 + Vector((k, 0, 0)), p1 + Vector((k, 0, 0)) - n * 0.12, p1 - Vector((k, 0, 0)) - n * 0.12], dn, ROUGH, tuple(v * 0.55 for v in col))
        tube(G, (-X - 0.05, 0, h + rh + T * 0.72), (X + 0.05, 0, h + rh + T * 0.72), 0.34, 9 if high else 6, ROUGH, (0.72, 0.55, 0.28))
        for k in range(5): tube(G, (-X + 0.3 + k * (2 * X - 0.6) / 4 - 0.05, 0, h + rh + T * 0.72), (-X + 0.3 + k * (2 * X - 0.6) / 4 + 0.05, 0, h + rh + T * 0.72), 0.39, 9 if high else 6, WOOD, WOOD_D)

    def stone_house(G, V, high, rng):
        """Casa de pedra solta: a de casas.py sem cal, com a pedra mais quente."""
        n = len(G.f)
        house(G, 0, 0, V, high, rng, granite=True)
        for i in range(n, len(G.f)):
            idx, mat, col, sm = G.f[i]
            if mat == GRANITE: G.f[i] = (idx, mat, tuple(a * b for a, b in zip(col, SCHIST)), sm)
        w, d, h = V['w'], V['d'], V['h']
        rr = random.Random(int(w * 10))
        for sx in (-1, 1):  # pedras grandes nos cantos
            for sy in (-1, 1):
                for k in range(6):
                    big = k % 2 == 0
                    G.box((sx * (w / 2 - 0.2), sy * (d / 2 - 0.2), 0.25 + k * (h - 0.4) / 6), ((0.72 if big else 0.52), (0.52 if big else 0.72), (h - 0.4) / 6 - 0.04), ROCK, tuple(c * rr.uniform(0.95, 1.2) for c in (1.3, 1.12, 0.88)))

    # ------------------------------------------------------------------ casas pobres

    V_POBRE = dict(w=7.0, d=5.8, h=3.0, rh=1.6, chimney=None, shutter=casas.BROWN, door=(0.46, 0.27, 0.14), pots=0, ops=[(-1, 0.3, 0.0, 1.45, 2.1, 'door'), (-1, -2.3, 1.2, -1.5, 2.0, 'win')])
    V_COLMO = dict(w=6.8, d=5.6, h=2.8, rh=2.3, chimney=None, shutter=casas.GREEN, door=(0.5, 0.3, 0.16), pots=0, ops=[(-1, -1.7, 0.0, -0.55, 2.0, 'door'), (-1, 1.3, 1.15, 2.1, 1.95, 'win')])

    def casa_pobre(high, rng):
        """Casa de pedra e telha com um telheiro de paus encostado, um cepo e uma pipa."""
        G = Geo()
        stone_house(G, V_POBRE, high, rng)
        lean_to(G, 3.5, 5.6, -1.6, 2.2, 1.9, 2.6, high, rng, '+x', og=0.15)
        posts(G, [(5.4, -1.4), (5.4, 2.0)], 1.9, 0.09, base=False)
        logs(G, (4.5, 0.6, 0), 4, 0.17, 2.4, high, axis='y', rows=3, seed=4)
        barrel(G, (-3.0, -3.35, 0), 0.32, 0.75, water=True)
        tube(G, (2.6, -3.7, 0), (2.6, -3.7, 0.5), 0.3, 8, WOOD, (0.4, 0.3, 0.2), cap_col=(0.75, 0.6, 0.42))
        if high: beam(G, (2.6, -3.7, 0.5), (3.0, -3.9, 1.0), 0.05, 0.05, WOOD, WOOD_L)
        boulder(G, (-3.5, 3.0, 0.1), (0.6, 0.5, 0.4), 5, 3 if high else 1, col=(1.2, 1.1, 0.95))
        return G

    def casa_colmo(high, rng):
        """Casa de pedra com telhado de colmo, banco à porta e meda de palha."""
        G = Geo()
        stone_house(G, dict(V_COLMO, roof=thatch), high, rng)
        G.box((1.5, -3.3, 0.42), (1.7, 0.4, 0.12), WOOD, WOOD_L)
        for x in (0.85, 2.15): G.box((x, -3.3, 0.18), (0.16, 0.34, 0.36), ROCK, (1.2, 1.1, 0.95), skip=('-z',))
        lathe(G, (-4.4, 0.6, 0), [(0.0, -0.1), (0.95, -0.1), (1.1, 0.7), (0.8, 1.5), (0.0, 2.3)], 12 if high else 8, ROUGH, STRAW)
        tube(G, (-4.4, 0.6, 2.1), (-4.4, 0.6, 2.8), 0.06, 5, WOOD, WOOD_D)
        sack(G, (2.9, -3.2, 0), (0.55, 0.42, 0.62), rz=0.4)
        return G

    # ------------------------------------------------------------------ solares

    def quoins(G, x0, x1, y0, y1, z0, z1, n):
        """Cunhais de cantaria, com as pedras a alternar."""
        for x, sx in ((x0, 1), (x1, -1)):
            for y, sy in ((y0, 1), (y1, -1)):
                for k in range(n):
                    a, b = (0.78, 0.5) if k % 2 else (0.5, 0.78)
                    H = (z1 - z0) / n
                    G.box((x + sx * (a / 2 - 0.06), y + sy * (b / 2 - 0.06), z0 + (k + 0.5) * H), (a, b, H - 0.03), GRANITE, WARM, skip=('-z',) if k == 0 else ())

    def arms(G, c, s, high):
        """Armas da família: escudo esquartelado de vermelho e ouro, com coroa e folhagem de pedra."""
        x, y, z = c
        pts = [(-0.62, 0.7), (0.62, 0.7), (0.62, -0.1), (0.36, -0.58), (0, -0.82), (-0.36, -0.58), (-0.62, -0.1)]
        G.box((x, y + 0.04, z), (1.9 * s, 0.1, 2.0 * s), GRANITE, (1.24, 1.18, 1.06), skip=('+y',))
        face_out(G, [(x + px * s * 1.18, y - 0.03, z + pz * s * 1.15) for px, pz in pts], (0, -1, 0), METAL, GOLD)
        face_out(G, [(x + px * s, y - 0.06, z + pz * s) for px, pz in pts], (0, -1, 0), ROUGH, (0.8, 0.1, 0.08))
        for a, b in (((-0.62, 0.7), (0, 0.02)), ((0, 0.02), (0.62, -0.5))):
            G.quad_out([(x + a[0] * s, y - 0.07, z + a[1] * s), (x + b[0] * s, y - 0.07, z + a[1] * s), (x + b[0] * s, y - 0.07, z + b[1] * s), (x + a[0] * s, y - 0.07, z + b[1] * s)], (0, -1, 0), ROUGH, (0.98, 0.8, 0.2) if a[0] < 0 else (0.12, 0.26, 0.68))
        for k in range(5): G.box((x + (k - 2) * 0.27 * s, y - 0.05, z + (0.98 + 0.12 * (k % 2 == 0)) * s), (0.14 * s, 0.12, (0.3 + 0.14 * (k % 2 == 0)) * s), METAL, GOLD, skip=('+y',))
        G.box((x, y - 0.05, z + 0.84 * s), (1.3 * s, 0.13, 0.14 * s), METAL, GOLD, skip=('+y',))

    def iron_balcony(G, x, y, z, w, high):
        """Varanda de sacada: laje e cachorros de granito, guarda de ferro."""
        G.box((x, y - 0.5, z - 0.1), (w, 1.0, 0.2), GRANITE, WARM, skip=('+y',))
        n = max(2, int(w / 1.5))
        for k in range(n): G.box((x - w / 2 + 0.3 + k * (w - 0.6) / (n - 1), y - 0.3, z - 0.36), (0.28, 0.6, 0.34), GRANITE, WARM, skip=('+y',))
        G.box((x, y - 0.94, z + 0.95), (w, 0.09, 0.09), METAL, IRON)
        for s in (-1, 1): G.box((x + s * (w / 2 - 0.04), y - 0.48, z + 0.95), (0.08, 0.96, 0.08), METAL, IRON)
        m = int(w / 0.17) if high else int(w / 0.5)
        for k in range(m + 1): G.box((x - w / 2 + w * k / m, y - 0.94, z + 0.47), (0.045 if high else 0.07, 0.05, 0.94), METAL, IRON, skip=('+z', '-z'))
        for k in (-1, 1): geranium_pot(G, (x + k * (w / 2 - 0.4), y - 0.7, z), 1.3, (0.95, 0.18, 0.22) if k < 0 else (0.98, 0.42, 0.6), seed=int(k + 3))

    W1, D1, H1 = 10.4, 7.4, 6.9
    F1 = 3.5  # cota do andar nobre
    WIN = lambda x, z, w=0.9, h=1.25: (-1, x - w / 2, z, x + w / 2, z + h, 'win')
    V_SOLAR = dict(w=W1, d=D1, h=H1, rh=2.3, storeys=2, chimney=3.1, shutter=casas.GREEN, door=(0.55, 0.13, 0.08), pots=0, barra=1.0, hip=True, roof=hip, big=True,
                   ops=[(-1, -0.8, 0.0, 0.8, 2.7, 'door'), WIN(-3.6, 1.3), WIN(-2.1, 1.3, 0.8), WIN(2.1, 1.3, 0.8), WIN(3.6, 1.3), (-1, -0.6, F1 + 0.05, 0.6, F1 + 2.3, 'win'), WIN(-3.6, F1 + 0.8), WIN(-2.1, F1 + 0.8, 0.8), WIN(2.1, F1 + 0.8, 0.8), WIN(3.6, F1 + 0.8)])

    def solar(high, rng):
        """Solar: dois pisos caiados com cunhais e cornija de granito, portal, varanda e frontão com as armas da família."""
        G = Geo()
        house(G, 0, 0, V_SOLAR, high, rng)
        quoins(G, -W1 / 2, W1 / 2, -D1 / 2, D1 / 2, 0.0, H1 - 0.35, 11)
        band(G, 0, 0, W1 + 0.45, D1 + 0.45, H1 - 0.42, H1 - 0.06, GRANITE, WARM, inner=0.22, top=False)
        y = -D1 / 2
        for s in (-1, 1):
            G.box((s * 1.08, y - 0.1, 1.45), (0.42, 0.24, 2.9), GRANITE, WARM, skip=('+y', '-z'))
            G.box((s * 1.08, y - 0.14, 0.2), (0.56, 0.34, 0.4), GRANITE, WARM, skip=('+y', '-z'))
        G.box((0, y - 0.13, 2.98), (2.8, 0.32, 0.34), GRANITE, WARM, skip=('+y',))
        iron_balcony(G, 0, y, F1, 3.2, high)
        # Frontão por cima da varanda, a romper o telhado, com as armas e pináculos.
        B = 3.2; z0, z1 = H1 - 0.1, H1 + 1.15
        block(G, 0, y + 0.75, B, 1.7, z0, z1, CAL, top=False)
        for x in (-B / 2, B / 2): G.box((x, y - 0.02, (z0 + z1) / 2), (0.34, 0.3, z1 - z0), GRANITE, WARM)
        for ys, out in ((y - 0.1, -1), (y + 1.6, 1)): face_out(G, [(-B / 2, ys, z1), (B / 2, ys, z1), (0, ys, z1 + 0.95)], (0, out, 0), CAL)
        for s in (-1, 1):
            beam(G, (s * (B / 2 + 0.2), y - 0.12, z1 + 0.0), (0, y - 0.12, z1 + 1.06), 0.4, 0.22, GRANITE, WARM)
            face_out(G, [(s * (B / 2 + 0.2), y - 0.15, z1 + 0.06), (0, y - 0.15, z1 + 1.12), (0, y + 1.65, z1 + 1.12), (s * (B / 2 + 0.2), y + 1.65, z1 + 0.06)], (s, 0, 2), TILE, (0.76, 0.38, 0.22))
            pinnacle(G, s * (B / 2 + 0.05), y - 0.05, z1 + 0.1, 0.34, GRANITE, WARM)
        pinnacle(G, 0, y - 0.05, z1 + 1.02, 0.36, GRANITE, WARM)
        arms(G, (0, y - 0.16, z0 + 0.86), 0.66, high)
        G.box((0, y - 0.6, 0.09), (3.0, 1.2, 0.18), GRANITE, WARM, skip=('-z', '+y'))
        for s in (-1, 1): geranium_pot(G, (s * 1.75, y - 0.45, 0), 2.2, (0.95, 0.18, 0.22), seed=8 + s)
        return G

    XB = -2.0
    V_SOLAR2 = dict(w=7.4, d=7.0, h=6.2, rh=2.2, storeys=2, chimney=-2.0, shutter=casas.BLUE, door=casas.GREEN, pots=2, barra=1.0, hip=True, roof=hip,
                    ops=[(-1, -0.9, 0.0, 0.5, 2.5, 'door'), WIN(-2.5, 1.3), WIN(1.9, 1.3, 0.8), WIN(-2.5, F1 + 0.55, 0.9, 1.2), (-1, -0.75, F1 + 0.05, 0.35, F1 + 2.0, 'win'), WIN(1.9, F1 + 0.55, 0.8, 1.2)])

    def solar_torre(high, rng):
        """Casa-torre: o corpo caiado com varanda e, ao lado, a torre velha da família, com as armas e uma galeria no alto."""
        G = Geo()
        house(G, XB, 0, V_SOLAR2, high, rng)
        w, d, h = V_SOLAR2['w'], V_SOLAR2['d'], V_SOLAR2['h']
        quoins(G, XB - w / 2, XB + w / 2, -d / 2, d / 2, 0.0, h - 0.35, 10)
        band(G, XB, 0, w + 0.4, d + 0.4, h - 0.4, h - 0.06, GRANITE, WARM, inner=0.2, top=False)
        for s in (-1, 1): G.box((XB - 0.2 + s * 0.92, -d / 2 - 0.1, 1.35), (0.36, 0.22, 2.7), GRANITE, WARM, skip=('+y', '-z'))
        G.box((XB - 0.2, -d / 2 - 0.12, 2.8), (2.4, 0.28, 0.32), GRANITE, WARM, skip=('+y',))
        iron_balcony(G, XB - 0.2, -d / 2, F1, 2.5, high)
        T, HT, tx, ty = 4.4, 10.6, 3.7, -0.9
        for k, (a, out) in enumerate(((0.0, 0), (math.pi / 2, 1), (math.pi, 2), (-math.pi / 2, 3))):
            sub = Geo()
            top = [dict(x=x, w=0.95, sill=HT - 2.1, spring=HT - 1.0, kind='round', depth=0.4) for x in (-0.85, 0.85)]
            wall(sub, -T / 2, T / 2, -2.0, HT - 2.6, [dict(x=0.0, w=0.8, sill=4.3, spring=5.5, kind='rect', depth=0.35)] if k == 0 else [], 0.35, CAL)
            wall(sub, -T / 2, T / 2, HT - 2.6, HT, top, 0.4, CAL)
            for o in top:
                archivolt(sub, o['x'], 0.95, HT - 1.0, 'round', 1, y0=-0.04, step=0.2, proud=0.0, mat=GRANITE, col=WARM, z0=HT - 2.1)
            sub.box((0, -0.08, HT - 2.25), (T + 0.2, 0.2, 0.22), GRANITE, WARM, skip=('+y',))
            if k == 0: frame(sub, 0.0, 0.8, 4.3, 5.5, y=-0.03, m=0.16, col=WARM); arms(sub, (0, -0.1, 7.0), 0.62, high)
            merge(G, sub, tx + math.sin(a) * T / 2, ty - math.cos(a) * T / 2, 0, a)
        quoins(G, tx - T / 2, tx + T / 2, ty - T / 2, ty + T / 2, 0.0, HT - 2.5, 14)
        block(G, tx, ty, T + 0.06, T + 0.06, -0.4, 1.0, TRIM, top=False)
        band(G, tx, ty, T + 0.6, T + 0.6, HT - 0.3, HT, GRANITE, WARM, inner=0.3, top=False)
        pyramid_roof(G, tx, ty, T + 0.4, HT - 0.02, 2.2, high, rng)
        tube(G, (tx, ty, HT + 2.0), (tx, ty, HT + 3.4), 0.05, 5, METAL, IRON)
        face_out(G, [(tx, ty - 0.03, HT + 3.35), (tx, ty - 0.03, HT + 2.75), (tx + 1.25, ty - 0.03, HT + 3.05)], (0, -1, 0), CLOTH, (0.12, 0.3, 0.72))
        face_out(G, [(tx, ty + 0.03, HT + 3.35), (tx, ty + 0.03, HT + 2.75), (tx + 1.25, ty + 0.03, HT + 3.05)], (0, 1, 0), CLOTH, (0.12, 0.3, 0.72))
        return G

    # ------------------------------------------------------------------ anexos das oficinas

    def telheiro(high, rng):
        """Telheiro de quatro esteios com caixotes, sacos e pipas."""
        G = Geo()
        gable_roof(G, 0, 0, 5.2, 3.6, 2.5, 1.1, high, rng, og=0.35, oe=0.45)
        posts(G, [(x, y) for x in (-2.4, 0, 2.4) for y in (-1.6, 1.6)], 2.5, 0.11)
        for y in (-1.6, 1.6): beam(G, (-2.6, y, 2.42), (2.6, y, 2.42), 0.16, 0.18, WOOD, WOOD_D)
        for x in (-2.4, 2.4): beam(G, (x, -1.6, 2.42), (x, 1.6, 2.42), 0.14, 0.16, WOOD, WOOD_D); face_out(G, [(x, -1.7, 2.5), (x, 1.7, 2.5), (x, 0, 3.5)], (x, 0, 0), WOOD, WOOD_L)
        crate(G, (-1.7, 0.4, 0), (1.1, 0.9, 0.8), high, 0.05); crate(G, (-1.6, 0.5, 0.8), (0.9, 0.7, 0.6), high, 0.25, fill=(0.9, 0.5, 0.14), seed=3)
        crate(G, (-0.4, 0.7, 0), (0.9, 0.8, 0.7), high, -0.1, fill=(0.72, 0.16, 0.12), seed=5)
        for x, y in ((0.8, 0.6), (1.5, 0.9), (1.25, 0.1)): barrel(G, (x, y, 0), 0.36, 0.92)
        for k, (x, y) in enumerate(((-0.6, -0.7), (0.0, -0.9), (-0.2, -0.4))): sack(G, (x, y, 0), (0.6, 0.45, 0.66), rz=k)
        return G

    V_ARMZ = dict(w=5.8, d=4.6, h=3.3, rh=1.6, chimney=None, shutter=casas.OCHRE, door=(0.62, 0.36, 0.14), pots=0, barra=0.85, ops=[(-1, -1.05, 0.0, 1.05, 2.5, 'door'), (-1, -2.5, 1.5, -1.9, 2.2, 'win'), (-1, 1.9, 1.5, 2.5, 2.2, 'win')])

    def armazem(high, rng):
        """Armazém caiado de portão largo, com roldana, pipas e caixotes à porta."""
        G = Geo()
        house(G, 0, 0, V_ARMZ, high, rng)
        frame(G, 0.0, 2.1, 0.0, 2.5, y=-2.34, m=0.22, col=WARM, sill=False)
        beam(G, (0, -2.2, 4.1), (0, -3.5, 4.1), 0.16, 0.18, WOOD, WOOD_D)
        tube(G, (0, -3.35, 4.0), (0, -3.35, 2.3), 0.025, 4, ROUGH, (0.7, 0.6, 0.42), caps=False)
        sack(G, (0, -3.35, 1.65), (0.6, 0.5, 0.75))
        for x in (-2.3, -1.6): barrel(G, (x, -2.9, 0), 0.34, 0.86)
        crate(G, (2.0, -2.95, 0), (0.95, 0.8, 0.7), high, 0.2, fill=(0.95, 0.62, 0.14), seed=8); crate(G, (2.7, -2.7, 0), (0.7, 0.6, 0.55), high, -0.2)
        return G

    def pombal(high, rng):
        """Pombal redondo e caiado, com telhado em bico e pombas brancas."""
        G = Geo()
        R, H = 1.75, 3.9; n = 18 if high else 12
        lathe(G, (0, 0, 0), [(R, -1.0), (R, 0.0), (R, 0.9), (R * 0.98, H)], n, CAL, smooth=True, cols=[(1, 1, 1)] * 3)
        lathe(G, (0, 0, 0), [(R + 0.03, 0.0), (R + 0.03, 0.8), (R - 0.05, 0.8)], n, TRIM, (0.93, 0.92, 0.9))
        lathe(G, (0, 0, 0), [(R - 0.1, H * 0.62), (R + 0.2, H * 0.62), (R + 0.2, H * 0.62 + 0.14), (R - 0.1, H * 0.62 + 0.14)], n, GRANITE, WARM)
        lathe(G, (0, 0, 0), [(R + 0.4, H - 0.1), (R + 0.4, H + 0.12), (0.45, H + 1.5), (0.45, H + 1.5)], n, TILE, (0.8, 0.4, 0.23))
        lathe(G, (0, 0, 0), [(0.0, H - 0.12), (R + 0.4, H - 0.1)], n, SOFFIT, (0.4, 0.28, 0.18))
        if high:
            for k in range(26):
                a = 2 * math.pi * k / 26
                beam(G, (math.cos(a) * (R + 0.42), math.sin(a) * (R + 0.42), H + 0.17), (math.cos(a) * 0.45, math.sin(a) * 0.45, H + 1.54), 0.17, 0.1, TILE, tuple(c * rng.uniform(0.85, 1.12) for c in (0.8, 0.4, 0.23)))
        lathe(G, (0, 0, 0), [(0.4, H + 1.4), (0.4, H + 2.0), (0.6, H + 2.0), (0.0, H + 2.7)], 10 if high else 7, CAL, cols=[(1, 1, 1), TILE_COL, TILE_COL])
        for row, z in enumerate((H * 0.62 + 0.45, H * 0.62 + 0.9)):
            for k in range(10):
                a = 2 * math.pi * (k + 0.5 * row) / 10; c, s = math.cos(a), math.sin(a)
                box_rot(G, (c * R * 0.985, s * R * 0.985, z), (0.08, 0.26, 0.28), DARK, (0.1, 0.09, 0.09), rz=a)
        G.box((0, -R + 0.02, 0.85), (0.85, 0.16, 1.75), WOOD, (0.14, 0.36, 0.66), skip=('+y', '-z'))
        for k, (a, z, r) in enumerate(((-2.1, H * 0.62 + 0.14, R + 0.08), (-1.2, H * 0.62 + 0.14, R + 0.1), (-0.4, H * 0.62 + 0.14, R + 0.08), (-1.9, H + 0.35, R + 0.1), (0.9, H * 0.62 + 0.14, R + 0.1))):
            p = (math.cos(a) * r, math.sin(a) * r, z + 0.13); q = a + 0.7
            ellipsoid(G, p, 0.2, 0.13, 0.13, ROUGH, (0.98, 0.97, 0.95), 7 if high else 5, 3)
            ellipsoid(G, (p[0] + math.cos(q) * 0.16, p[1] + math.sin(q) * 0.16, p[2] + 0.14), 0.075, 0.075, 0.08, ROUGH, (0.98, 0.97, 0.95), 6 if high else 4, 3 if high else 2)
        return G

    def latada(high, rng):
        """Pátio empedrado com latada de vinha, mesa comprida, bancos e uma talha."""
        G = Geo()
        for i in range(3):
            for j in range(2): G.box((-1.7 + i * 1.7, -0.85 + j * 1.7, 0.03), (1.66, 1.66, 0.1), GRANITE, tuple(c * (0.94 + 0.1 * ((i * 3 + j * 5) % 3)) for c in WARM), skip=('-z',))
        X, Y, Z = 2.4, 1.6, 2.5
        for x in (-X, 0, X):
            for y in (-Y, Y): G.box((x, y, Z / 2), (0.3, 0.3, Z), CAL, (0.97, 0.97, 0.95), skip=('-z',))
        for y in (-Y, Y): beam(G, (-X - 0.35, y, Z + 0.05), (X + 0.35, y, Z + 0.05), 0.13, 0.13, WOOD, WOOD_D)
        for k in range(7): beam(G, (-X + k * X / 3, -Y - 0.4, Z + 0.16), (-X + k * X / 3, Y + 0.4, Z + 0.16), 0.09, 0.09, WOOD, WOOD_D)
        rr = random.Random(12)
        if high:
            for k in range(110):
                g = rr.uniform(0.75, 1.2)
                ellipsoid(G, (rr.uniform(-X - 0.4, X + 0.4), rr.uniform(-Y - 0.4, Y + 0.4), Z + 0.34 + rr.uniform(-0.08, 0.16)), 0.36, 0.33, 0.17, ROUGH, tuple(c * g for c in VINE), 7, 3)
            for k in range(22):
                x, y = rr.uniform(-X, X), rr.uniform(-Y, Y)
                for j in range(5): ellipsoid(G, (x + rr.uniform(-0.05, 0.05), y + rr.uniform(-0.05, 0.05), Z - 0.02 - j * 0.07), 0.09 - j * 0.012, 0.09 - j * 0.012, 0.07, ROUGH, (0.4, 0.14, 0.44), 6, 3)
            for x in (-X, X):
                for k in range(9): ellipsoid(G, (x + rr.uniform(-0.2, 0.2), -Y + rr.uniform(-0.2, 0.2), rr.uniform(0.3, Z)), 0.26, 0.24, 0.24, ROUGH, tuple(c * rr.uniform(0.8, 1.1) for c in VINE), 6, 3)
        else:
            for x in (-1.35, 1.35): ellipsoid(G, (x, 0, Z + 0.3), 1.65, Y + 0.6, 0.38, ROUGH, VINE, 10, 4)
            for x in (-X, X): ellipsoid(G, (x, -Y, Z * 0.52), 0.42, 0.4, Z * 0.52, ROUGH, VINE, 6, 3)
        G.box((0, 0, 0.8), (3.0, 0.9, 0.1), WOOD, WOOD_L)
        for x in (-1.2, 1.2): G.box((x, 0, 0.4), (0.14, 0.7, 0.8), WOOD, WOOD_D, skip=('-z',))
        for y in (-0.85, 0.85):
            G.box((0, y, 0.45), (2.9, 0.32, 0.08), WOOD, WOOD_L)
            for x in (-1.2, 1.2): G.box((x, y, 0.22), (0.12, 0.26, 0.42), WOOD, WOOD_D, skip=('-z',))
        for x, col in ((-0.9, (0.8, 0.38, 0.2)), (0.7, (0.95, 0.93, 0.88))): lathe(G, (x, 0.05, 0.85), [(0.0, 0.0), (0.1, 0.0), (0.16, 0.16), (0.08, 0.3), (0.1, 0.34), (0.0, 0.32)], 8, ROUGH, col)
        if high:
            for k in range(3): ellipsoid(G, (-0.2 + k * 0.28, -0.1, 0.9), 0.14, 0.1, 0.08, ROUGH, (0.82, 0.5, 0.22), 7, 3)
        return G

    def cavalarica(high, rng):
        """Cavalariça de três baias, com as mulas a espreitar, fardos e bebedouro."""
        G = Geo()
        W, D, H = 7.6, 3.6, 2.9
        block(G, 0, D / 2 - 0.15, W, 0.3, -1.0, H + 0.6, CAL, top=False)
        for x in (-W / 2 + 0.15, W / 2 - 0.15): block(G, x, 0, 0.3, D, -1.0, H, CAL, top=False)
        for x in (-W / 6, W / 6): block(G, x, 0.3, 0.16, D - 0.8, -0.2, 1.6, WOOD, WOOD_L)
        block(G, 0, D / 2 + 0.01, W + 0.02, 0.04, -0.2, 0.9, TRIM, top=False)
        lean_to(G, -W / 2, W / 2, -D / 2 - 0.5, D / 2 + 0.1, H - 0.1, H + 1.0, high, rng, '-y', og=0.3)
        posts(G, [(x, -D / 2 - 0.2) for x in (-W / 2 + 0.1, -W / 6, W / 6, W / 2 - 0.1)], H - 0.1, 0.11)
        beam(G, (-W / 2 - 0.1, -D / 2 - 0.2, H - 0.16), (W / 2 + 0.1, -D / 2 - 0.2, H - 0.16), 0.18, 0.2, WOOD, WOOD_D)
        for x, y in ((-W / 3, 0.3), (0.05, 0.2)): merge(G, mula(high, rng), x, y, 0, math.pi)
        for k, (x, y, z) in enumerate(((2.2, 0.6, 0.3), (3.0, 0.7, 0.3), (2.6, 0.65, 0.88), (2.4, -0.4, 0.3))): box_rot(G, (x, y, z), (0.8, 0.6, 0.56), ROUGH, tuple(c * (1.0 - 0.06 * (k % 3)) for c in STRAW), rz=0.1 * k)
        block(G, 2.4, -3.1, 2.0, 0.7, -0.2, 0.6, GRANITE, WARM)
        G.quad_out([(1.5, -3.36, 0.62), (3.3, -3.36, 0.62), (3.3, -2.84, 0.62), (1.5, -2.84, 0.62)], (0, 0, 1), DARK, (0.3, 0.5, 0.58))
        return G

    def parada(high, rng):
        """Parada dos soldados: terreiro empedrado com a bandeira ao alto, armeiros e alvo de tiro."""
        G = Geo()
        lathe(G, (0, 0, 0), [(3.4, -0.4), (3.4, 0.1), (0.0, 0.1)], 16, GRANITE, WARM)
        lathe(G, (0, 0, 0), [(1.0, 0.1), (1.0, 0.45), (0.65, 0.45), (0.65, 0.8), (0.0, 0.8)], 8, GRANITE, (1.24, 1.18, 1.06), smooth=False)
        tube(G, (0, 0, 0.8), (0, 0, 9.6), 0.11, 8, WOOD, (0.86, 0.8, 0.7), r1=0.06)
        ellipsoid(G, (0, 0, 9.7), 0.17, 0.17, 0.17, METAL, GOLD, 8, 4)
        flag(G, 0.08, 7.3, 3.0, 2.0, 0.0, high)
        rack(G, (-2.0, 1.6, 0.1), 0.5); rack(G, (2.1, 1.5, 0.1), -0.5)
        for x, y in ((-2.4, -1.5), (-1.9, -1.9)): barrel(G, (x, y, 0.1), 0.3, 0.75)
        for r, col in ((0.75, (0.9, 0.86, 0.76)), (0.55, (0.76, 0.14, 0.1)), (0.34, (0.95, 0.92, 0.84)), (0.14, (0.76, 0.14, 0.1))):
            tube(G, (2.3, -1.6, 1.2), (2.3, -1.62 - (0.75 - r) * 0.08, 1.2), r, 16 if high else 10, CLOTH, col, smooth=False)
        for s in (-1, 1): beam(G, (2.3 + s * 0.4, -1.55, 0.1), (2.3 + s * 0.1, -1.55, 1.8), 0.09, 0.09, WOOD, WOOD_D)
        return G

    # ------------------------------------------------------------------ torre de vigia

    def torre_galeria(high, rng):
        """Varandim de madeira à volta da torre, com telhadinho: daqui atira-se para todos os lados."""
        G = Geo()
        I, O, Z = 3.02, 4.25, 8.1
        for k in range(4):
            a = k * math.pi / 2; sub = Geo()
            sub.box((0, -(I + O) / 2, Z), (2 * O, O - I, 0.16), WOOD, WOOD_L)
            for x in (-2.6, 0.0, 2.6): beam(sub, (x, -I, Z - 1.3), (x, -O + 0.2, Z - 0.1), 0.2, 0.22, WOOD, WOOD_D)
            sub.box((0, -O + 0.06, Z + 0.62), (2 * O, 0.12, 1.1), WOOD, (0.6, 0.4, 0.24))
            if high:
                for j in range(26): sub.box((-O + (j + 0.5) * 2 * O / 26, -O - 0.01, Z + 0.62), (2 * O / 26 - 0.03, 0.05, 1.12), WOOD, tuple(c * (0.86 + 0.26 * ((j * 7) % 5) / 5) for c in (0.64, 0.43, 0.26)), skip=('+y',))
            for x in (-O + 0.1, -1.5, 1.5): sub.box((x, -O + 0.08, Z + 1.35), (0.16, 0.16, 2.5), WOOD, WOOD_D, skip=('-z', '+z'))
            up = Vector((0, O + 0.35 - I, 1.25)); L = up.length; inn = (O + 0.35 - I) / L
            slope(sub, (-O - 0.35, -O - 0.35, Z + 2.45), (O + 0.35, -O - 0.35, Z + 2.45), up, L, high, rng, inn, inn)
            if k % 2 == 0: shield(sub, (0, -O - 0.05, Z + 0.62), (0, -1, 0), 0.5, (0.12, 0.26, 0.66), (0.95, 0.92, 0.85))
            merge(G, sub, 0, 0, 0, a)
        return G

    def torre_telhado(high, rng):
        """Mirante coberto no alto da torre: esteios sobre as ameias, telhado em bico e pendão."""
        G = Geo()
        Z = 17.4
        for x in (-2.7, 2.7):
            for y in (-2.7, 2.7): G.box((x, y, (13.4 + Z) / 2), (0.34, 0.34, Z - 13.4), WOOD, WOOD_D, skip=('-z', '+z'))
        for s in (-1, 1):
            beam(G, (-3.0, s * 2.7, Z - 0.1), (3.0, s * 2.7, Z - 0.1), 0.24, 0.26, WOOD, WOOD_D); beam(G, (s * 2.7, -3.0, Z - 0.1), (s * 2.7, 3.0, Z - 0.1), 0.24, 0.26, WOOD, WOOD_D)
        pyramid_roof(G, 0, 0, 5.8, Z, 3.3, high, rng, o=0.75)
        tube(G, (0, 0, Z + 3.1), (0, 0, Z + 5.6), 0.07, 6, METAL, IRON)
        for s in (-1, 1): face_out(G, [(0.05, s * 0.03, Z + 5.5), (0.05, s * 0.03, Z + 4.2), (2.3, s * 0.03 + 0.15, Z + 4.9)], (0, s, 0), CLOTH, (0.12, 0.28, 0.72))
        return G

    edif.update(hip=hip, quoins=quoins, arms=arms, iron_balcony=iron_balcony)  # também servem ao que vem dos privilégios
    shed = dict(ext=0.12, ray=0.4, ao_samples=24)
    return [
        ('casa_pobre', casa_pobre, 1024, dict(ext=0.18)),
        ('casa_colmo', casa_colmo, 1024, dict(ext=0.25, ray=0.7)),
        ('solar', solar, 1024, dict(smoke=chimney_top(V_SOLAR, 0.0, 0.0), wobble=0.03)),
        ('solar_torre', solar_torre, 1024, dict(smoke=chimney_top(V_SOLAR2, XB, 0.0), wobble=0.03)),
        ('telheiro', telheiro, 512, shed),
        ('armazem', armazem, 512, shed),
        ('pombal', pombal, 512, dict(shed, wobble=0.02)),
        ('latada', latada, 512, dict(shed, wobble=0.0, lean=0.0)),
        ('cavalarica', cavalarica, 1024, shed),
        ('parada', parada, 512, dict(shed, wobble=0.0, lean=0.0)),
        ('torre_galeria', torre_galeria, 512, dict(shed, wobble=0.0, lean=0.0, hidden=lambda c, n: False)),
        ('torre_telhado', torre_telhado, 512, dict(shed, wobble=0.0, lean=0.0, hidden=lambda c, n: False)),
    ]
