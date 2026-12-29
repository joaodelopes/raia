"""O que um exército traz para um cerco (usado por edificios.py): cavalaria, tendas, linhas de terra com
gabiões, fogueiras do rancho e o monte de pedra que fica quando uma muralha cai.

Mesmas convenções: cavaleiros virados para +y; tenda com a porta em -y; as linhas correm ao longo de x e
têm os gabiões em -y (o lado do inimigo).
Referências: gravuras das Linhas de Elvas e da batalha do Ameixial, tratados de fortificação de Luís Serrão
Pimentel (gabiões, faxina, cavalos-de-frisa) e a cavalaria da Restauração, de couraça e chapéu de feltro.
"""
import math, random
from geo2 import *
from common import Geo

EARTH = (0.5, 0.33, 0.2)
EARTH_D = (0.4, 0.26, 0.16)
WICKER = (0.76, 0.58, 0.34)
WICKER_D = (0.55, 0.39, 0.22)
CREAM = (0.98, 0.94, 0.83)
RUBBLE = ((0.8, 0.74, 0.64), (0.7, 0.64, 0.56), (0.9, 0.85, 0.75), (0.74, 0.64, 0.5))


def install(edif):
    person, felt_hat, sash, SKIN = edif['person'], edif['felt_hat'], edif['sash'], edif['SKIN']

    # ------------------------------------------------------------------ cavalaria

    def horse(G, high, hide, mane, cloth, trim):
        """Cavalo a galope curto, atarracado como os bonecos: garupa redonda, pescoço em arco e manta com galão."""
        n, m = (11, 6) if high else (8, 4)
        hoof = (0.16, 0.13, 0.12)
        ellipsoid(G, (0, -0.42, 1.2), 0.42, 0.62, 0.46, ROUGH, hide, n, m)
        ellipsoid(G, (0, 0.42, 1.2), 0.38, 0.56, 0.44, ROUGH, hide, n, m)
        tube(G, (0, 0.66, 1.3), (0, 1.12, 1.95), 0.29, 9 if high else 6, ROUGH, hide, r1=0.19)
        ellipsoid(G, (0, 1.17, 2.02), 0.19, 0.24, 0.2, ROUGH, hide, n, m)
        tube(G, (0, 1.2, 1.99), (0, 1.62, 1.68), 0.16, 9 if high else 6, ROUGH, hide, r1=0.12)
        ellipsoid(G, (0, 1.64, 1.67), 0.13, 0.11, 0.12, ROUGH, tuple(c * 0.7 for c in hide), n, m)
        for sx in (-1, 1):
            tube(G, (sx * 0.1, 1.1, 2.14), (sx * 0.13, 1.08, 2.38), 0.06, 5, ROUGH, hide, r1=0.015)
            # mãos no ar e pés a empurrar
            for y0, knee, foot in ((0.56, (0.95 if sx > 0 else 0.86, 0.82), (0.78 if sx > 0 else 1.05, 0.42 if sx > 0 else 0.24)),
                                   (-0.62, (-0.82 if sx > 0 else -0.7, 0.62), (-1.05 if sx > 0 else -0.86, 0.12))):
                k, f = Vector((sx * 0.22, knee[0], knee[1])), Vector((sx * 0.22, foot[0], foot[1]))
                tube(G, (sx * 0.22, y0, 1.12), k, 0.15, 7 if high else 5, ROUGH, hide, r1=0.085)
                tube(G, k, f, 0.08, 7 if high else 5, ROUGH, hide, r1=0.065)
                tube(G, f, f + Vector((0, 0.02, -0.12)), 0.08, 6 if high else 5, ROUGH, hoof, r1=0.095)
        # crina e cauda ao vento
        beam(G, (0, 0.55, 1.62), (0, 1.02, 2.22), 0.1, 0.2, ROUGH, mane)
        tube(G, (0, -0.98, 1.42), (0, -1.3, 1.3), 0.08, 6, ROUGH, mane, r1=0.13)
        tube(G, (0, -1.3, 1.3), (0, -1.56, 0.86), 0.13, 6, ROUGH, mane, r1=0.03)
        # manta e sela
        for r, w, c in ((0.475, 0.42, trim), (0.485, 0.35, cloth)):
            tube(G, (0, -0.1 - w, 1.2), (0, -0.1 + w, 1.2), r, 14 if high else 9, CLOTH, c)
        ellipsoid(G, (0, -0.1, 1.62), 0.26, 0.38, 0.12, ROUGH, (0.42, 0.24, 0.14), n, m)
        if high:
            for sx in (-1, 1):
                ellipsoid(G, (sx * 0.16, 1.3, 2.05), 0.035, 0.03, 0.045, DARK, (0.03, 0.02, 0.02), 6, 3)
                beam(G, (sx * 0.15, 1.52, 1.74), (sx * 0.2, 0.3, 1.86), 0.03, 0.045, ROUGH, (0.3, 0.17, 0.1))
            beam(G, (-0.17, 1.38, 1.9), (0.17, 1.38, 1.9), 0.035, 0.05, ROUGH, trim)
            beam(G, (-0.15, 1.52, 1.76), (0.15, 1.52, 1.76), 0.035, 0.05, ROUGH, trim)

    def rider(ours):
        def f(high, rng):
            G, P = Geo(), Geo()
            coat = (0.16, 0.32, 0.68) if ours else (0.74, 0.13, 0.1)
            horse(G, high, (0.9, 0.88, 0.85) if ours else (0.36, 0.22, 0.15), (0.62, 0.6, 0.6) if ours else (0.1, 0.08, 0.08), coat, (0.98, 0.84, 0.36))
            # o cavaleiro é a figura de sempre, sentada: as pernas a sério vão de lado
            person(P, high, (0.6, 0.61, 0.65), coat, sleeves=coat, hat=None, hair=(0.3, 0.18, 0.1) if ours else (0.12, 0.09, 0.07), arms='none', tunic_mat=METAL)
            sash(P, (0.2, 0.58, 0.28) if ours else (0.95, 0.75, 0.2), high)
            felt_hat(P, (0.34, 0.24, 0.17) if ours else (0.16, 0.13, 0.13), (0.92, 0.75, 0.25), (0.98, 0.97, 0.94) if ours else (0.93, 0.2, 0.12))
            merge(G, P, 0, -0.1, 1.02)
            for s in (-1, 1):
                hip, knee, foot = Vector((s * 0.2, -0.05, 1.72)), Vector((s * 0.55, 0.22, 1.36)), Vector((s * 0.56, 0.05, 0.82))
                tube(G, hip, knee, 0.17, 7, CLOTH, coat, r1=0.15)
                tube(G, knee + Vector((0, 0, 0.1)), foot, 0.17, 7, ROUGH, (0.3, 0.19, 0.12), r1=0.1)
                ellipsoid(G, tuple(foot + Vector((0, 0.1, -0.04))), 0.1, 0.2, 0.1, ROUGH, (0.24, 0.15, 0.1), 7, 3)
            # rédea na esquerda, espada no ar na direita
            tube(G, (-0.32, -0.08, 2.5), (-0.24, 0.36, 2.05), 0.105, 6, CLOTH, coat, r1=0.09)
            ellipsoid(G, (-0.22, 0.42, 2.02), 0.1, 0.1, 0.1, ROUGH, SKIN, 6, 3)
            hand = Vector((0.62, 0.3, 2.92))
            tube(G, (0.32, -0.08, 2.5), hand, 0.11, 6, CLOTH, coat, r1=0.09)
            ellipsoid(G, tuple(hand), 0.11, 0.11, 0.11, ROUGH, SKIN, 6, 3)
            box_rot(G, tuple(hand + Vector((0, 0.02, 0.1))), (0.3, 0.3, 0.05), METAL, (0.9, 0.72, 0.3))
            beam(G, hand + Vector((0, 0, 0.1)), hand + Vector((0.14, 0.42, 1.2)), 0.035, 0.1, METAL, (0.88, 0.9, 0.95), up=(1, 0, 0))
            return G
        return f

    # ------------------------------------------------------------------ acampamento

    def tenda(high, rng):
        """Pavilhão redondo às riscas (a cor das riscas muda), com sanefa recortada, espias e a porta aberta."""
        G = Geo()
        N, R, E = 16, 2.6, 3.0
        at = lambda k, r, z: Vector((math.sin((k + 0.5) / N * 2 * math.pi) * r, -math.cos((k + 0.5) / N * 2 * math.pi) * r, z))
        for k in range(N):
            a, b = k - 1, k  # o pano 0 fica à frente
            col, mat = ((0.95, 0.95, 0.95), TRIM) if k % 2 else (CREAM, CLOTH)
            out = at(k - 0.5, 1, 0)
            if k not in (0,): face_out(G, [at(a, R, 0), at(b, R, 0), at(b, R * 0.97, 2.05), at(a, R * 0.97, 2.05)], out, mat, col)
            prof = [(E, 1.95), (1.75, 3.0), (0.72, 4.35), (0.0, 5.6)]
            for (r0, z0), (r1, z1) in zip(prof[:-1], prof[1:]):
                pts = [at(a, r0, z0), at(b, r0, z0), at(b, r1, z1)] + ([at(a, r1, z1)] if r1 else [])
                face_out(G, pts, out + Vector((0, 0, 0.7)), mat, col)
            # sanefa em bicos, com a cor trocada
            mat2, col2 = (CLOTH, CREAM) if k % 2 else (TRIM, (0.95, 0.95, 0.95))
            face_out(G, [at(a, E, 1.97), at(b, E, 1.97), at(b, E, 1.68), at(k - 0.5, E, 1.4), at(a, E, 1.68)], out, mat2, col2)
            face_out(G, [at(a, E - 0.02, 1.97), at(b, E - 0.02, 1.97), at(b, E - 0.02, 1.68), at(k - 0.5, E - 0.02, 1.4), at(a, E - 0.02, 1.68)], -out, mat2, tuple(c * 0.7 for c in col2))
        lathe(G, (0, 0, 0), [(R * 0.9, 0.02), (R * 0.9, 2.3), (0.0, 3.2)], 12, DARK, (0.16, 0.1, 0.08))
        for s, u in ((-1, -0.5), (1, 0.5)):  # abas da porta apanhadas para os lados
            p = at(u - 0.5, R, 0)
            tube(G, (p.x * 1.0, p.y - 0.05, 0.0), (p.x * 0.95, p.y, 2.0), 0.16, 6, CLOTH, CREAM, r1=0.1)
        tube(G, (0, 0, 5.4), (0, 0, 6.3), 0.06, 6, WOOD, WOOD_D)
        ellipsoid(G, (0, 0, 5.72), 0.2, 0.2, 0.2, METAL, (1.0, 0.78, 0.25), 8, 4)
        for k in range(0, N, 2 if high else 4):
            a, b = at(k + 0.5, E, 1.85), at(k + 0.5, E + 1.5, 0.0)
            tube(G, a, b, 0.025, 4, ROUGH, (0.72, 0.6, 0.4), caps=False)
            tube(G, b + Vector((0, 0, -0.05)), b + Vector((0, 0, 0.28)), 0.05, 5, WOOD, WOOD_D)
        return G

    def gabion(G, x, y, z, r, h, high, seed):
        """Cesto de vime sem fundo, cheio de terra."""
        n = 12 if high else 8
        rows = 7 if high else 1
        for k in range(rows):
            z0, z1 = z + h * k / rows, z + h * (k + 1) / rows
            w = 0.035 if high else 0.0
            lathe(G, (x, y, 0), [(r, z0), (r + w, (z0 + z1) / 2), (r, z1)] if high else [(r, z0), (r * 1.02, z1)], n, ROUGH, WICKER if k % 2 else tuple(c * 0.88 for c in WICKER))
        if high:
            for k in range(10):
                a = 2 * math.pi * k / 10 + seed
                tube(G, (x + math.cos(a) * r, y + math.sin(a) * r, z), (x + math.cos(a) * r, y + math.sin(a) * r, z + h + 0.12), 0.035, 5, WOOD, WICKER_D)
        lathe(G, (x, y, 0), [(r * 1.0, z + h * 0.98), (r * 0.55, z + h + 0.12), (0.0, z + h + 0.18)], n, ROUGH, EARTH)

    def trincheira(high, rng):
        """Seis metros de linha de cerco: banqueta de terra batida, cinco gabiões à frente e estacas aguçadas."""
        G = Geo()
        L, K = 6.3, 14 if high else 4
        prof = [(1.9, -0.3), (1.35, 0.5), (0.7, 0.95), (-0.35, 1.0), (-1.0, 0.75), (-1.9, -0.3)]  # (y, z), de trás para a frente
        r2 = random.Random(5)
        J = [[(r2.uniform(-0.08, 0.08), r2.uniform(-0.07, 0.07)) for _ in prof] for _ in range(K + 1)]
        for q in (0, K): J[q] = [(0, 0)] * len(prof)  # as pontas encaixam na peça seguinte
        P = lambda k, i: Vector((-L / 2 + L * k / K, prof[i][0] + J[k][i][0], prof[i][1] + J[k][i][1]))
        for k in range(K):
            for i in range(len(prof) - 1):
                (y0, z0), (y1, z1) = prof[i], prof[i + 1]
                g = r2.uniform(0.92, 1.08)
                face_out(G, [P(k, i), P(k + 1, i), P(k + 1, i + 1), P(k, i + 1)], Vector((0, z1 - z0, y0 - y1)), ROUGH, tuple(c * g for c in (EARTH if i else EARTH_D)), smooth=True)
        for k in range(5): gabion(G, -2.5 + k * 1.25, -0.72, 0.45 + 0.04 * (k % 2), 0.56, 1.15, high, k * 0.4)
        for k in range(6 if high else 5):  # estacas viradas ao inimigo
            x = -2.75 + k * (5.5 / (5 if high else 4))
            tube(G, (x, -1.05, 0.45), (x + (0.12 if k % 2 else -0.1), -2.55, 1.5), 0.1, 6, WOOD, WOOD_L, r1=0.085)
            tube(G, (x + (0.12 if k % 2 else -0.1), -2.55, 1.5), (x + (0.14 if k % 2 else -0.12), -2.95, 1.78), 0.085, 6, WOOD, (0.88, 0.74, 0.52), r1=0.005)
        return G

    def fogueira(high, rng):
        """Fogueira do rancho: pedras em roda, lenha a arder e a caldeira pendurada na trempe."""
        G = Geo()
        for k in range(9):
            a = 2 * math.pi * k / 9
            ellipsoid(G, (math.cos(a) * 0.85, math.sin(a) * 0.85, 0.08), 0.2, 0.18, 0.16, ROCK, (0.9, 0.88, 0.84), 6, 3)
        for k in range(5):
            a = k * 1.26 + 0.3
            tube(G, (math.cos(a) * 0.6, math.sin(a) * 0.6, 0.08), (math.cos(a) * 0.05, math.sin(a) * 0.05, 0.42), 0.09, 6, WOOD, (0.3, 0.2, 0.14))
        for k in range(6):
            a = k * 1.05; h = 0.6 + 0.25 * (k % 3)
            tube(G, (math.cos(a) * 0.22, math.sin(a) * 0.22, 0.15), (math.cos(a) * 0.08, math.sin(a) * 0.08, 0.15 + h), 0.17, 6, ROUGH, (1.4, 0.62 + 0.14 * (k % 3), 0.12), r1=0.01)
        tripod(G, (0, 0, 2.0), 1.15, rad=0.06)
        tube(G, (0, 0, 2.1), (0, 0, 1.45), 0.02, 4, METAL, IRON)
        lathe(G, (0, 0, 0), [(0.0, 0.92), (0.3, 0.96), (0.42, 1.15), (0.36, 1.42), (0.42, 1.46), (0.34, 1.44), (0.0, 1.38)], 10, METAL, (0.22, 0.2, 0.2))
        return G

    # ------------------------------------------------------------------ muralha caída

    def escombros(high, rng):
        """O que resta de um pano de muralha: monte de pedra solta, com blocos aparelhados e terra."""
        G = Geo()
        r2 = random.Random(9)
        boulder(G, (0, 0, -0.5), (3.3, 2.2, 1.35), 31, 4 if high else 2, col=(0.62, 0.5, 0.38), mat=ROUGH)
        boulder(G, (1.9, 0.5, -0.35), (1.7, 1.5, 0.95), 32, 3 if high else 1, col=(0.56, 0.45, 0.34), mat=ROUGH)
        for k in range(46 if high else 24):
            a, d = r2.uniform(0, 2 * math.pi), math.sqrt(r2.random())
            x, y = math.cos(a) * d * 3.6, math.sin(a) * d * 2.5
            z = max(0.05, 0.95 * (1 - d * d))
            s = r2.uniform(0.34, 0.85) * (1.0 if k < 14 else 0.7)
            box_rot(G, (x, y, z), (s * 1.35, s, s * 0.8), GRANITE if k % 3 == 0 else ROCK, RUBBLE[k % 4], rx=r2.uniform(-0.6, 0.6), ry=r2.uniform(-0.6, 0.6), rz=r2.uniform(0, 3.1))
        return G

    edif.update(horse=horse)
    men = dict(ext=0.06, ray=0.18, float=True, ao_samples=16)
    thing = dict(wobble=0.0, lean=0.0, bevel=0.02, ao_samples=16)
    return [
        ('cavaleiro', rider(True), 512, men),
        ('cavaleiro_c', rider(False), 512, men),
        ('tenda', tenda, 512, dict(thing, ext=0.08, ray=0.4)),
        ('trincheira', trincheira, 512, dict(thing, ext=0.15, ray=0.4)),
        ('fogueira', fogueira, 512, dict(thing, ext=0.06, ray=0.2)),
        ('escombros', escombros, 512, dict(thing, ext=0.3, ray=0.8)),
    ]
