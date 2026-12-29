"""O que enche a vila entre as casas (usado por edificios.py): candeeiro, canteiro, cipreste, sebe, cão, gato e criança.

Peças pequenas, de poucos triângulos, que o jogo repete muitas vezes. Frente em -y; bichos e gente virados para +y.
Referências: as candeias de ferro forjado de Marvão e de Castelo de Vide, os canteiros de sardinheiras e alfazema à porta
das casas, os ciprestes dos adros e o rafeiro alentejano.
"""
import math, random
from geo2 import *
from common import Geo

HEWN = (0.84, 0.79, 0.7)
LEAF = (0.27, 0.55, 0.15)
BUXO = (0.22, 0.47, 0.16)


def install(edif):
    SKIN = edif['SKIN']

    def candeeiro(high, rng):
        """Candeeiro: poste de madeira em base de pedra, braço de ferro e lanterna de vidro cor de mel."""
        G = Geo()
        block(G, 0, 0, 0.62, 0.62, -0.5, 0.28, ROUGH, HEWN)
        tube(G, (0, 0, 0.2), (0, 0, 3.7), 0.12, 7, WOOD, WOOD_D, r1=0.085)
        beam(G, (0, 0, 3.45), (0, -0.85, 3.55), 0.07, 0.07, METAL, IRON)
        beam(G, (0, -0.05, 2.9), (0, -0.6, 3.5), 0.05, 0.05, METAL, IRON)
        tube(G, (0, -0.78, 3.5), (0, -0.78, 3.3), 0.03, 5, METAL, IRON)
        lathe(G, (0, -0.78, 2.58), [(0.0, 0.0), (0.15, 0.0), (0.24, 0.5), (0.0, 0.5)], 6, ROUGH, (1.0, 0.84, 0.42), smooth=False)
        lathe(G, (0, -0.78, 3.06), [(0.31, 0.0), (0.12, 0.2), (0.0, 0.28)], 6, METAL, IRON, smooth=False)
        lathe(G, (0, -0.78, 2.5), [(0.0, 0.0), (0.17, 0.02), (0.17, 0.09), (0.0, 0.09)], 6, METAL, IRON, smooth=False)
        if high:
            for k in range(6):
                a = k * math.pi / 3
                beam(G, (math.cos(a) * 0.155, -0.78 + math.sin(a) * 0.155, 2.58), (math.cos(a) * 0.245, -0.78 + math.sin(a) * 0.245, 3.08), 0.03, 0.03, METAL, IRON)
        return G

    def canteiro(high, rng):
        """Canteiro de pedra com sardinheiras vermelhas e cor-de-rosa, alfazema e malmequeres."""
        G = Geo(); rr = random.Random(11)
        W, D = 3.0, 1.25
        n = 7
        for s in (-1, 1):
            for k in range(n):
                g = rr.uniform(0.88, 1.08)
                G.box((-W / 2 + (k + 0.5) * W / n, s * D / 2, 0.12), (W / n - 0.03, 0.26, 0.5 + rr.uniform(-0.03, 0.05)), ROUGH, tuple(c * g for c in HEWN))
            for k in range(2):
                g = rr.uniform(0.88, 1.08)
                G.box((s * W / 2, -D / 4 + k * D / 2, 0.12), (0.26, D / 2 - 0.03, 0.5), ROUGH, tuple(c * g for c in HEWN))
        G.quad_out([(-W / 2, -D / 2, 0.3), (W / 2, -D / 2, 0.3), (W / 2, D / 2, 0.3), (-W / 2, D / 2, 0.3)], (0, 0, 1), ROUGH, (0.36, 0.25, 0.16))
        kinds = [((0.96, 0.16, 0.14), 0.34), ((0.62, 0.42, 0.92), 0.42), ((1.0, 0.5, 0.68), 0.34), ((1.0, 0.8, 0.14), 0.3), ((0.96, 0.16, 0.14), 0.34)]
        for k, (col, h) in enumerate(kinds):
            x = -W / 2 + 0.34 + k * (W - 0.68) / 4
            ellipsoid(G, (x, 0, 0.36), 0.33, 0.44, h, ROUGH, LEAF, 9 if high else 7, 4 if high else 3)
            for j in range(22 if high else 0):
                u, v = rr.uniform(0, 2 * math.pi), rr.uniform(0.25, 1.5)
                p = (x + math.cos(u) * math.cos(v) * 0.34, math.sin(u) * math.cos(v) * 0.45, 0.36 + math.sin(v) * h)
                r = rr.uniform(0.06, 0.085)
                ellipsoid(G, p, r, r, r * 0.8, ROUGH, tuple(c * rr.uniform(0.88, 1.08) for c in col), 6, 3)
        return G

    def cipreste(high, rng):
        """Cipreste: um fuso verde-escuro, alto e estreito, feito de tufos."""
        G = Geo(); rr = random.Random(3)
        tube(G, (0, 0, -0.3), (0, 0, 1.0), 0.16, 6, WOOD, (0.42, 0.32, 0.23))
        prof = [(0.0, 0.55), (0.62, 0.8), (0.95, 1.9), (0.98, 3.2), (0.8, 4.9), (0.5, 6.6), (0.18, 7.9), (0.0, 8.5)]
        lathe(G, (0, 0, 0), prof, 12 if high else 8, ROUGH, (0.2, 0.42, 0.17))
        def rad(z):
            for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
                if z0 <= z <= z1: return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
            return 0.1
        for k in range(150 if high else 0):
            z = 0.8 + (k + rr.random()) / 150 * 7.3; a = rr.uniform(0, 2 * math.pi); r = rad(z)
            g = rr.uniform(0.8, 1.35)
            ellipsoid(G, (math.cos(a) * r * 0.94, math.sin(a) * r * 0.94, z), 0.17, 0.17, 0.34, ROUGH, (0.2 * g, 0.43 * g, 0.16 * g), 6, 3)
        return G

    def sebe(high, rng):
        """Sebe de buxo aparada, com 3,2 m, para fechar um quintal a direito."""
        G = Geo(); rr = random.Random(8)
        L, W, H = 3.2, 0.78, 0.95
        n = 8 if high else 4
        for k in range(n):
            g = rr.uniform(0.92, 1.12)
            G.box((-L / 2 + (k + 0.5) * L / n, 0, H / 2 - 0.12), (L / n + 0.01, W, H + 0.24), ROUGH, tuple(c * g for c in BUXO))
        for k in range(240 if high else 0):
            f = rr.randrange(4); u, v = rr.uniform(-L / 2, L / 2), rr.random()
            p = {0: (u, -W / 2, v * H), 1: (u, W / 2, v * H), 2: (u, (v - 0.5) * W, H), 3: (u, (v - 0.5) * W, H)}[f]
            g = rr.uniform(0.85, 1.4)
            ellipsoid(G, p, 0.1, 0.1, 0.1, ROUGH, tuple(c * g for c in BUXO), 5, 3)
        return G

    def cao(high, rng):
        """Rafeiro alentejano: corpo cor de mel com malhas brancas, orelhas caídas e cauda no ar; virado para +y."""
        G = Geo()
        F, WHI, DK = (0.88, 0.6, 0.3), (1.0, 0.96, 0.88), (0.13, 0.1, 0.09)
        n, m = (10, 5) if high else (7, 3)
        ellipsoid(G, (0, -0.02, 0.62), 0.24, 0.5, 0.25, ROUGH, F, n, m)
        ellipsoid(G, (0, 0.3, 0.62), 0.21, 0.24, 0.27, ROUGH, WHI, n, m)
        tube(G, (0, 0.32, 0.72), (0, 0.5, 1.02), 0.15, 7 if high else 5, ROUGH, WHI, r1=0.14)
        ellipsoid(G, (0, 0.56, 1.1), 0.21, 0.22, 0.2, ROUGH, F, n, m)
        tube(G, (0, 0.68, 1.06), (0, 0.9, 1.02), 0.1, 6 if high else 5, ROUGH, WHI, r1=0.08)
        ellipsoid(G, (0, 0.91, 1.06), 0.05, 0.04, 0.04, DARK, DK, 6, 3)
        for s in (-1, 1):
            box_rot(G, (s * 0.2, 0.5, 1.08), (0.05, 0.17, 0.28), ROUGH, (0.55, 0.34, 0.17), ry=s * -0.35)
            for y, c in ((0.3, WHI), (-0.34, F)):
                tube(G, (s * 0.13, y, 0.0), (s * 0.13, y, 0.5), 0.06, 6 if high else 4, ROUGH, c, r1=0.08)
            if high:
                ellipsoid(G, (s * 0.09, 0.735, 1.16), 0.032, 0.022, 0.038, DARK, DK, 6, 3)
        p = [(0, -0.46, 0.74), (0, -0.62, 0.92), (0, -0.62, 1.14), (0, -0.5, 1.26)]
        for k, (a, b) in enumerate(zip(p, p[1:])): tube(G, a, b, 0.07 - k * 0.01, 5, ROUGH, WHI if k == 2 else F, r1=0.06 - k * 0.012)
        return G

    def gato(high, rng):
        """Gato malhado sentado, com a cauda enrolada; virado para +y."""
        G = Geo()
        F, WHI, DK = (0.95, 0.56, 0.22), (1.0, 0.96, 0.9), (0.1, 0.09, 0.08)
        n, m = (9, 5) if high else (7, 3)
        ellipsoid(G, (0, -0.05, 0.27), 0.19, 0.24, 0.3, ROUGH, F, n, m)
        ellipsoid(G, (0, 0.1, 0.32), 0.12, 0.14, 0.2, ROUGH, WHI, n, m)
        ellipsoid(G, (0, 0.12, 0.66), 0.17, 0.15, 0.15, ROUGH, F, n, m)
        ellipsoid(G, (0, 0.25, 0.62), 0.07, 0.05, 0.05, ROUGH, WHI, 6, 3)
        for s in (-1, 1):
            face_out(G, [(s * 0.05, 0.12, 0.77), (s * 0.17, 0.1, 0.74), (s * 0.13, 0.11, 0.93)], (0, 1, 0), ROUGH, F)
            face_out(G, [(s * 0.05, 0.09, 0.77), (s * 0.17, 0.07, 0.74), (s * 0.13, 0.11, 0.93)], (0, -1, 0), ROUGH, F)
            tube(G, (s * 0.07, 0.17, 0.0), (s * 0.07, 0.12, 0.3), 0.045, 5, ROUGH, WHI)
            if high: ellipsoid(G, (s * 0.065, 0.262, 0.69), 0.024, 0.014, 0.034, DARK, DK, 6, 3)
        if high:
            for k in range(4): box_rot(G, (0, -0.2 - 0.02 * (2 - abs(k - 1)), 0.16 + k * 0.1), (0.3, 0.05, 0.035), ROUGH, (0.7, 0.34, 0.12))
        p = [(0.05, -0.27, 0.06), (0.26, -0.22, 0.05), (0.31, 0.0, 0.05), (0.2, 0.18, 0.06)]
        for a, b in zip(p, p[1:]): tube(G, a, b, 0.05, 5, ROUGH, F, r1=0.045)
        return G

    def crianca(high, rng):
        """Criança: cabeça grande, camisa pintável, calção e pé descalço; braços no ar, a brincar."""
        G = Geo()
        n, m = (10, 5) if high else (8, 4)
        for s, f in ((-1, 1), (1, -1)):
            ellipsoid(G, (s * 0.11, f * 0.1 + 0.04, 0.0), 0.08, 0.14, 0.1, ROUGH, SKIN, 6, 3, bottom=0.0)
            tube(G, (s * 0.11, f * 0.1, 0.06), (s * 0.1, f * 0.03, 0.42), 0.065, 6, ROUGH, SKIN)
            tube(G, (s * 0.1, f * 0.05, 0.3), (s * 0.1, 0, 0.55), 0.1, 6, CLOTH, (0.42, 0.32, 0.22), r1=0.115)
        lathe(G, (0, 0, 0), [(0.0, 0.46), (0.25, 0.46), (0.27, 0.62), (0.23, 0.92), (0.12, 1.02), (0.0, 1.04)], 9, TRIM, (0.95, 0.93, 0.9), sy=0.8)
        for s in (-1, 1):
            sh, hand = Vector((s * 0.22, 0, 0.92)), Vector((s * 0.5, 0.12, 1.12))
            tube(G, sh, hand + (sh - hand).normalized() * 0.07, 0.07, 6, TRIM, (0.95, 0.93, 0.9), r1=0.06)
            ellipsoid(G, tuple(hand), 0.075, 0.075, 0.075, ROUGH, SKIN, 6, 3)
        ellipsoid(G, (0, 0, 1.33), 0.31, 0.3, 0.32, ROUGH, SKIN, n, m)
        ellipsoid(G, (0, 0.28, 1.29), 0.045, 0.05, 0.05, ROUGH, (0.86, 0.6, 0.47), 6, 3)
        ellipsoid(G, (0, -0.05, 1.42), 0.335, 0.31, 0.27, ROUGH, (0.36, 0.2, 0.1), n, 4, bottom=-0.15)
        ellipsoid(G, (0.12, 0.14, 1.62), 0.15, 0.16, 0.1, ROUGH, (0.36, 0.2, 0.1), 6, 3)
        if high:
            for s in (-1, 1):
                ellipsoid(G, (s * 0.1, 0.272, 1.36), 0.036, 0.02, 0.048, DARK, (0.05, 0.04, 0.04), 6, 3)
                ellipsoid(G, (s * 0.17, 0.235, 1.25), 0.045, 0.02, 0.03, ROUGH, (0.98, 0.52, 0.42), 6, 3)
            box_rot(G, (0, 0.285, 1.2), (0.13, 0.02, 0.03), ROUGH, (0.72, 0.28, 0.24))
        return G

    small = dict(ext=0.05, ray=0.15, float=True, ao_samples=16)
    prop = dict(ext=0.08, ray=0.25, wobble=0.0, lean=0.0, bevel=0.02, ao_samples=16)
    return [
        ('candeeiro', candeeiro, 256, dict(prop)),
        ('canteiro', canteiro, 512, dict(prop, ext=0.12, ray=0.3, cavity=0.3, floor=0.4)),
        ('cipreste', cipreste, 512, dict(prop, ext=0.3, ray=0.7, bevel=0.0, cavity=0.3, floor=0.4)),
        ('sebe', sebe, 256, dict(prop, ext=0.15, ray=0.35, bevel=0.0, cavity=0.3, floor=0.45)),
        ('cao', cao, 256, dict(small)),
        ('gato', gato, 256, dict(small)),
        ('crianca', crianca, 256, dict(small)),
    ]
