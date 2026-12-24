"""O que os privilégios do reino trazem (usado por edificios.py): a estalagem dos almocreves, a comenda da ordem
militar e o paço onde se recebe quem vem de fora; e a tropa da Idade Média que faltava, besteiros e cavaleiros.

Mesmas convenções: edifícios com a frente em -y; pessoas e cavalos virados para +y.
Referências: estalagens de pátio e portão de carros do Alentejo, a comenda e a torre da Flor da Rosa (Crato), os
paços manuelinos de Évora e de Sintra (loggia, janelas geminadas) e as iluminuras das Cantigas de Santa Maria.
"""
import math, random
from geo2 import *
from common import Geo
from mathutils import Vector
import casas, muralhas

WARM = (1.16, 1.1, 1.0)
GOLD = (0.95, 0.72, 0.2)
VINE = (0.25, 0.52, 0.13)
GREEN_X = (0.1, 0.46, 0.2)      # cruz verde de Avis
RED_X = (0.76, 0.1, 0.08)
BLUE = (0.14, 0.3, 0.66)
STEEL = (0.62, 0.63, 0.66)


def install(edif):
    house, posts, chimney_top, person, bell, pinnacle, flag, rack, mula, geranium_pot, laranjeira, horse, hip, quoins, arms, iron_balcony, aim_arms, SKIN = (
        edif[k] for k in ('house', 'posts', 'chimney_top', 'person', 'bell', 'pinnacle', 'flag', 'rack', 'mula', 'geranium_pot', 'laranjeira', 'horse', 'hip', 'quoins', 'arms', 'iron_balcony', 'aim_arms', 'SKIN'))

    def yard_wall(G, x0, x1, y, h, col=WARM, t=0.45, gate=None, high=True):
        """Muro de pátio virado para -y, com portão de arco (`gate`: x, largura) e capa de telha."""
        sub = Geo()
        ops = [dict(x=gate[0], w=gate[1], spring=h - 0.55 - gate[1] / 2 + 0.55, kind='round', depth=t, through=True)] if gate else []
        wall(sub, x0, x1, -1.4, h, ops, t, CAL)
        merge(G, sub, 0, y - t / 2)
        back = Geo()
        wall(back, -x1, -x0, -1.4, h, [dict(o, x=-o['x']) for o in ops], t, CAL)
        merge(G, back, 0, y + t / 2, 0, math.pi)
        for x, s in ((x0, -1), (x1, 1)): vquad(G, (x, y - t / 2), (x, y + t / 2), -1.4, h, (s, 0, 0), CAL)
        if gate:
            for s, yy in ((0, y - t / 2), (math.pi, y + t / 2)):
                a = Geo(); archivolt(a, 0.0, gate[1], ops[0]['spring'], 'round', 1, y0=-0.05, step=0.32, proud=0.0, col=col); merge(G, a, gate[0], yy, 0, s)
        # capa: duas águas curtas de telha
        gable_roof(G, (x0 + x1) / 2, y, x1 - x0, t, h, 0.28, high, random.Random(int(x0 * 7 + 40)), og=0.08, oe=0.26)

    def banner(G, x, y, z0, z1, w, cloth, cross, high):
        """Pendão comprido pendurado numa haste, com uma cruz florida ao meio (virado para -y)."""
        tube(G, (x - w * 0.62, y, z1), (x + w * 0.62, y, z1), 0.06, 6, WOOD, WOOD_D)
        for s in (-1, 1): ellipsoid(G, (x + s * w * 0.62, y, z1), 0.1, 0.1, 0.1, METAL, GOLD, 6, 3)
        h = z1 - z0; m = (z0 + z1) / 2 + h * 0.05
        for s in (-1, 1):
            o = s * 0.02
            face_out(G, [(x - w / 2, y + o, z1), (x + w / 2, y + o, z1), (x + w / 2, y + o, z0 + h * 0.16), (x, y + o, z0), (x - w / 2, y + o, z0 + h * 0.16)], (0, s, 0), CLOTH, cloth)
        G.box((x, y - 0.03, m), (w * 0.15, 0.02, h * 0.5), CLOTH, cross, skip=('+y',)); G.box((x, y - 0.03, m + h * 0.05), (w * 0.62, 0.02, w * 0.15), CLOTH, cross, skip=('+y',))
        if high:
            for px, pz in ((0, m + h * 0.25), (0, m - h * 0.25), (w * 0.31, m + h * 0.05), (-w * 0.31, m + h * 0.05)):
                for a in (-1, 1):
                    G.box((x + px + (a * w * 0.08 if px == 0 else 0), y - 0.035, pz + (0 if px == 0 else a * w * 0.08)), (w * 0.12, 0.02, w * 0.12), CLOTH, cross, skip=('+y',))

    # ------------------------------------------------------------------ estalagem

    V_EST = dict(w=8.6, d=6.6, h=6.2, rh=2.0, storeys=2, chimney=-2.6, shutter=casas.GREEN, door=(0.62, 0.3, 0.12), pots=2, barra=1.0,
                 ops=[(-1, -0.75, 0.0, 0.75, 2.5, 'door'), (-1, -3.3, 1.2, -2.3, 2.35, 'win'), (-1, 2.2, 1.2, 3.2, 2.35, 'win'), (-1, -3.2, 4.15, -2.3, 5.35, 'win'), (-1, -0.5, 4.15, 0.5, 5.35, 'win'), (-1, 2.3, 4.15, 3.2, 5.35, 'win')])

    def estalagem(high, rng):
        """Estalagem: casa de dois pisos com alpendre de latada e mesas, pátio com portão de carros, cavalariça com
        mulas e a tabuleta do sol a balouçar por cima da porta."""
        G = Geo()
        hx, hy = -4.4, 1.6
        house(G, hx, hy, V_EST, high, rng)
        quoins(G, hx - 4.3, hx + 4.3, hy - 3.3, hy + 3.3, 0.0, 5.8, 10)
        # latada à frente, com as mesas
        yf = hy - 3.3
        posts(G, [(hx + x, yf - 3.0) for x in (-3.9, -1.3, 1.3, 3.9)], 2.7, 0.12)
        beam(G, (hx - 4.2, yf - 3.0, 2.72), (hx + 4.2, yf - 3.0, 2.72), 0.18, 0.2, WOOD, WOOD_D)
        for k in range(8): beam(G, (hx - 3.9 + k * 7.8 / 7, yf - 3.35, 2.9), (hx - 3.9 + k * 7.8 / 7, yf, 3.15), 0.12, 0.12, WOOD, WOOD_L)
        rr = random.Random(12)
        for k in range(34 if high else 15):
            x, y = hx + rr.uniform(-4.0, 4.0), yf - rr.uniform(0.3, 3.3)
            ellipsoid(G, (x, y, 3.08 + rr.uniform(-0.05, 0.12)), rr.uniform(0.45, 0.8), rr.uniform(0.45, 0.75), rr.uniform(0.16, 0.28), ROUGH, tuple(c * rr.uniform(0.8, 1.3) for c in VINE), 8 if high else 6, 3)
        for k in range(11 if high else 4):
            x, y = hx + rr.uniform(-3.7, 3.7), yf - rr.uniform(0.6, 3.1)
            for j in range(5 if high else 1): ellipsoid(G, (x + rr.uniform(-0.08, 0.08), y + rr.uniform(-0.08, 0.08), 2.72 - j * 0.08), 0.1, 0.1, 0.1, ROUGH, (0.42, 0.14, 0.42), 6, 3)
        for x, y, r in ((hx - 2.4, yf - 1.8, 0.0), (hx + 2.5, yf - 1.7, 0.12)):
            table(G, (x, y, 0), 1.9, 0.95, rz=r)
            for s in (-1, 1): G.box((x, y + s * 0.85, 0.24), (1.7, 0.34, 0.48), WOOD, (0.6, 0.42, 0.26), rz=r, skip=('-z',))
            for px, col in ((-0.5, (0.62, 0.3, 0.16)), (0.1, (0.9, 0.86, 0.76)), (0.55, (0.72, 0.5, 0.24))): lathe(G, (x + px, y, 0.85), [(0.0, 0.0), (0.12, 0.0), (0.15, 0.14), (0.08, 0.26), (0.0, 0.26)], 8, ROUGH, col)
        # tabuleta do sol
        tube(G, (hx + 1.15, yf - 0.05, 3.75), (hx + 1.15, yf - 1.5, 3.75), 0.05, 6, METAL, IRON)
        for y in (-0.45, -1.3): tube(G, (hx + 1.15, yf + y, 3.75), (hx + 1.15, yf + y, 3.5), 0.02, 4, METAL, IRON, caps=False)
        G.box((hx + 1.15, yf - 0.88, 3.05 + 0.02), (0.1, 1.15, 0.95), WOOD, (0.2, 0.42, 0.72))
        for s in (-1, 1):
            tube(G, (hx + 1.15 + s * 0.05, yf - 0.88, 3.07), (hx + 1.15 + s * 0.09, yf - 0.88, 3.07), 0.24, 12, METAL, GOLD, smooth=False)
            for k in range(8):
                a = k * math.pi / 4
                box_rot(G, (hx + 1.15 + s * 0.065, yf - 0.88 + math.cos(a) * 0.34, 3.07 + math.sin(a) * 0.34), (0.03, 0.16, 0.06), METAL, GOLD, rx=a)
        # pátio: muro com o portão de carros e a cavalariça ao fundo
        px0, px1 = hx + 4.3, 9.4
        yard_wall(G, px0, px1, yf + 0.5, 3.5, gate=((px0 + px1) / 2 + 0.2, 2.9), high=high)
        block(G, px1 - 0.2, hy + 0.5, 0.4, 5.6, -1.4, 2.9, CAL)
        block(G, (px0 + px1) / 2, hy + 3.4, px1 - px0, 0.4, -1.4, 4.2, CAL)
        lean_to(G, px0 + 0.1, px1 + 0.1, hy + 0.5, hy + 3.7, 2.7, 4.0, high, rng, '-y')
        for x in (px0 + 3.1, px0 + 6.3): block(G, x, hy + 2.2, 0.16, 2.0, -0.2, 1.6, WOOD, WOOD_L)
        posts(G, [(x, hy + 0.7) for x in (px0 + 0.4, px0 + 3.1, px0 + 6.3, px1 - 0.4)], 2.7, 0.12)
        for x in (px0 + 1.7, px0 + 4.8): merge(G, mula(high, rng), x, hy + 1.9, 0, math.pi)
        for k, (x, y, z) in enumerate(((px0 + 7.4, hy + 2.2, 0.3), (px0 + 8.2, hy + 2.4, 0.3), (px0 + 7.8, hy + 2.3, 0.86))): box_rot(G, (x, y, z), (0.8, 0.6, 0.56), ROUGH, tuple(c * (1 - 0.06 * k) for c in STRAW), rz=0.15 * k)
        # cá fora: a carroça que chegou, pipas, sacos e o bebedouro
        cart(G, (px1 - 1.2, yf - 2.3, 0), 0.35, high, load='sacks')
        for x, y in ((px0 + 0.8, yf - 0.6), (px0 + 1.6, yf - 0.8), (px0 + 1.2, yf - 1.5)): barrel(G, (x, y, 0), 0.36, 0.9, (0.6, 0.36, 0.2))
        barrel(G, (px0 + 1.25, yf - 0.95, 0.9), 0.32, 0.8, (0.6, 0.36, 0.2))
        for k, (x, y) in enumerate(((px0 + 2.7, yf - 0.4), (px0 + 2.4, yf - 1.0))): sack(G, (x, y, 0), (0.6, 0.45, 0.66), rz=k)
        for x in (hx - 1.15, hx + 0.75): geranium_pot(G, (x, yf - 0.4, 0), 2.0, (0.95, 0.2, 0.22), seed=int(x * 5) + 30)
        out = Geo(); merge(out, G, 0.2, 0.7)
        return out

    # ------------------------------------------------------------------ comenda

    V_COM = dict(w=8.8, d=6.6, h=4.6, rh=2.2, storeys=1, chimney=2.6, shutter=(0.1, 0.36, 0.18), door=(0.5, 0.14, 0.1), pots=0,
                 ops=[(-1, -0.95, 0.0, 0.95, 2.9, 'door'), (-1, -3.3, 1.6, -2.5, 3.2, 'win'), (-1, 2.5, 1.6, 3.3, 3.2, 'win')])

    def comenda(high, rng):
        """Comenda de uma ordem militar: torre de menagem baixa com pendões da ordem, sala dos freires em granito com
        portal, sineira, cavalo selado à porta, lanças e um estafermo para treinar."""
        G = Geo()
        tx, ty, T, HT = -6.2, 1.4, 5.6, 11.6
        merge(G, muralhas.square_tower(T, HT, True, (8.2,), 2, 2.0), tx, ty, remap=FORT_REMAP)
        # por cima das ameias, telhado de quatro águas recolhido e a bandeira
        block(G, tx, ty, 3.2, 3.2, HT - 1.0, HT + 1.9, GRANITE, WARM, top=False)
        pyramid_roof(G, tx, ty, 3.2, HT + 1.9, 1.9, high, rng, o=0.45)
        tube(G, (tx, ty, HT + 3.5), (tx, ty, HT + 7.4), 0.07, 6, WOOD, WOOD_D)
        ellipsoid(G, (tx, ty, HT + 7.5), 0.13, 0.13, 0.13, METAL, GOLD, 8, 4)
        for s in (-1, 1):
            o = s * 0.02
            face_out(G, [(tx + 0.07, ty + o, HT + 7.2), (tx + 0.07, ty + o, HT + 5.3), (tx + 3.0, ty + o + 0.12, HT + 5.4), (tx + 2.5, ty + o + 0.1, HT + 6.25), (tx + 3.0, ty + o + 0.12, HT + 7.1)], (0, s, 0), CLOTH, (0.96, 0.95, 0.9))
            G.box((tx + 1.25, ty + s * 0.09, HT + 6.25), (0.2, 0.03, 1.25), CLOTH, GREEN_X); G.box((tx + 1.25, ty + s * 0.09, HT + 6.25), (1.25, 0.03, 0.2), CLOTH, GREEN_X)
        for x in (tx - 1.55, tx + 1.55): banner(G, x, ty - T / 2 - 0.42, 3.2, 7.0, 1.15, (0.96, 0.95, 0.9), GREEN_X, high)
        # sala dos freires
        hx, hy = 1.4, 1.8
        house(G, hx, hy, V_COM, high, rng, granite=True)
        quoins(G, hx - 4.4, hx + 4.4, hy - 3.3, hy + 3.3, 0.0, 4.3, 7)
        yf = hy - 3.3
        sub = Geo()
        archivolt(sub, 0.0, 1.9, 1.95, 'round', 2, y0=-0.05, step=0.3, proud=0.1, col=WARM)
        shield(sub, (0, -0.24, 4.05), (0, -1, 0), 0.62, (0.96, 0.95, 0.9), GREEN_X)
        merge(G, sub, hx, yf)
        G.box((hx, yf - 0.6, 0.09), (3.4, 1.2, 0.2), GRANITE, WARM, skip=('-z', '+y'))
        # sineira de empena
        bs = Geo(); z = 6.3
        for s, y in ((0, 0.0), (math.pi, 0.6)):
            a = Geo(); wall(a, -1.0, 1.0, z - 0.8, z + 2.1, [dict(x=0.0, w=1.0, sill=z + 0.2, spring=z + 1.1, kind='round', depth=0.6, through=True)], 0.6, GRANITE, WARM); merge(bs, a, 0, y, 0, s)
        for s in (-1, 1): vquad(bs, (s, 0), (s, 0.6), z - 0.8, z + 2.1, (s, 0, 0), GRANITE, WARM)
        band(bs, 0, 0.3, 2.3, 0.9, z + 2.05, z + 2.3, GRANITE, WARM, inner=0.1, top=True)
        bell(bs, (0, 0.3, z + 0.5)); bs.box((0, 0.3, z + 1.2), (1.05, 0.13, 0.13), WOOD, WOOD_D)
        bs.box((0, 0.3, z + 2.85), (0.16, 0.16, 1.1), GRANITE, WARM); bs.box((0, 0.3, z + 3.0), (0.62, 0.16, 0.16), GRANITE, WARM)
        merge(G, bs, hx - 2.7, hy - 0.3)
        # telheiro das lanças e dos cavalos
        lean_to(G, hx + 4.4, hx + 8.0, hy - 2.6, hy + 3.2, 2.5, 3.6, high, rng, '+x')
        posts(G, [(hx + 7.8, y) for y in (hy - 2.4, hy + 0.3, hy + 3.0)], 2.5, 0.13)
        beam(G, (hx + 7.8, hy - 2.7, 2.45), (hx + 7.8, hy + 3.3, 2.45), 0.18, 0.18, WOOD, WOOD_D)
        for y in (hy + 0.3,): block(G, hx + 6.2, y, 3.2, 0.16, -0.2, 1.5, WOOD, WOOD_L)
        merge(G, standing_horse(high, (0.42, 0.26, 0.17), (0.12, 0.09, 0.08), None), hx + 6.4, hy + 1.8, 0, -math.pi / 2)
        block(G, hx + 7.9, hy - 3.6, 0.8, 1.9, -0.2, 0.6, GRANITE, WARM)
        G.quad_out([(hx + 7.65, hy - 4.4, 0.62), (hx + 8.15, hy - 4.4, 0.62), (hx + 8.15, hy - 2.8, 0.62), (hx + 7.65, hy - 2.8, 0.62)], (0, 0, 1), DARK, (0.3, 0.5, 0.58))
        # à frente: o cavalo do comendador, lanças e o estafermo
        merge(G, standing_horse(high, (0.92, 0.9, 0.87), (0.66, 0.64, 0.62), GREEN_X), hx + 2.9, yf - 2.0, 0, 1.9)
        rack(G, (hx - 2.6, yf - 0.7, 0), 0.0, 7, True)
        ex, ey = tx + 0.3, yf - 2.6
        tube(G, (ex, ey, 0), (ex, ey, 2.5), 0.13, 7, WOOD, WOOD_D); G.box((ex, ey, 0.15), (0.8, 0.8, 0.3), GRANITE, WARM, skip=('-z',))
        beam(G, (ex - 1.3, ey, 2.3), (ex + 1.3, ey, 2.3), 0.12, 0.12, WOOD, WOOD_L)
        shield(G, (ex - 1.25, ey - 0.12, 1.85), (0, -1, 0.1), 0.48, RED_X, GOLD)
        tube(G, (ex + 1.25, ey, 2.25), (ex + 1.25, ey, 1.6), 0.02, 4, ROUGH, (0.66, 0.58, 0.44), caps=False); sack(G, (ex + 1.25, ey, 0.95), (0.42, 0.36, 0.64))
        out = Geo(); merge(out, G, -0.6, 0.6)
        return out

    def standing_horse(high, hide, mane, cloth):
        """Cavalo de pé, selado (com gualdrapa da ordem, se houver)."""
        G = Geo(); n, m = (11, 6) if high else (8, 4); hoof = (0.16, 0.13, 0.12)
        ellipsoid(G, (0, -0.42, 1.3), 0.42, 0.62, 0.46, ROUGH, hide, n, m); ellipsoid(G, (0, 0.42, 1.3), 0.38, 0.56, 0.44, ROUGH, hide, n, m)
        tube(G, (0, 0.66, 1.4), (0, 1.05, 2.1), 0.29, 8, ROUGH, hide, r1=0.19); ellipsoid(G, (0, 1.1, 2.17), 0.19, 0.24, 0.2, ROUGH, hide, n, m)
        tube(G, (0, 1.12, 2.14), (0, 1.5, 1.78), 0.16, 8, ROUGH, hide, r1=0.12); ellipsoid(G, (0, 1.52, 1.77), 0.13, 0.11, 0.12, ROUGH, tuple(c * 0.7 for c in hide), n, m)
        for sx in (-1, 1):
            tube(G, (sx * 0.1, 1.03, 2.29), (sx * 0.13, 1.01, 2.53), 0.06, 5, ROUGH, hide, r1=0.015)
            for y in (0.6, -0.66):
                tube(G, (sx * 0.2, y, 1.15), (sx * 0.2, y + 0.03, 0.6), 0.14, 7 if high else 5, ROUGH, hide, r1=0.085); tube(G, (sx * 0.2, y + 0.03, 0.6), (sx * 0.2, y, 0.12), 0.08, 7 if high else 5, ROUGH, hide, r1=0.07)
                tube(G, (sx * 0.2, y, 0.14), (sx * 0.2, y + 0.02, 0.0), 0.08, 6, ROUGH, hoof, r1=0.1)
        beam(G, (0, 0.55, 1.72), (0, 0.95, 2.37), 0.1, 0.2, ROUGH, mane)
        tube(G, (0, -0.98, 1.5), (0, -1.12, 1.35), 0.08, 6, ROUGH, mane, r1=0.13); tube(G, (0, -1.12, 1.35), (0, -1.14, 0.62), 0.13, 6, ROUGH, mane, r1=0.04)
        if cloth:
            for w, r, c in ((0.95, 0.475, (0.96, 0.95, 0.9)), (0.86, 0.485, (0.96, 0.95, 0.9))): tube(G, (0, -0.05 - w, 1.3), (0, -0.05 + w, 1.3), r, 14 if high else 9, CLOTH, c)
            for s in (-1, 1): G.box((s * 0.5, -0.5, 1.2), (0.02, 0.42, 0.12), CLOTH, cloth); G.box((s * 0.5, -0.5, 1.2), (0.02, 0.12, 0.46), CLOTH, cloth)
        else:
            tube(G, (0, -0.5, 1.3), (0, 0.3, 1.3), 0.48, 14 if high else 9, CLOTH, (0.75, 0.2, 0.14))
        ellipsoid(G, (0, -0.1, 1.74), 0.26, 0.38, 0.13, ROUGH, (0.42, 0.24, 0.14), n, m)
        if high:
            for sx in (-1, 1): ellipsoid(G, (sx * 0.16, 1.23, 2.2), 0.035, 0.03, 0.045, DARK, (0.03, 0.02, 0.02), 6, 3)
            beam(G, (-0.16, 1.4, 1.86), (0.16, 1.4, 1.86), 0.035, 0.05, ROUGH, (0.3, 0.17, 0.1))
        return G

    # ------------------------------------------------------------------ paço

    def ajimez(G, x, z0, z1, high):
        """Janela geminada manuelina: dois arcos com um colunelo, moldura e cordão de pedra."""
        w = 0.78
        for s in (-1, 1): archivolt(G, x + s * 0.5, w, z1 - w / 2, 'round', 1, y0=-0.05, step=0.17, proud=0.0, col=WARM, z0=z0)
        tube(G, (x, -0.1, z0), (x, -0.1, z1 - w / 2), 0.09, 8, GRANITE, WARM); G.box((x, -0.1, z1 - w / 2 + 0.06), (0.3, 0.24, 0.16), GRANITE, WARM, skip=('+y',))
        G.box((x, -0.1, z0 - 0.1), (2.3, 0.3, 0.2), GRANITE, WARM, skip=('+y',))
        for s in (-1, 1): G.box((x + s * 1.15, -0.08, (z0 + z1) / 2 + 0.2), (0.16, 0.18, z1 - z0 + 0.7), GRANITE, WARM, skip=('+y',))
        G.box((x, -0.08, z1 + 0.62), (2.46, 0.18, 0.16), GRANITE, WARM, skip=('+y',))
        shield(G, (x, -0.1, z1 + 0.28), (0, -1, 0), 0.24, (0.12, 0.24, 0.62), (0.96, 0.94, 0.88))

    def paco(high, rng):
        """Paço: galeria de cinco arcos no andar térreo, janelas geminadas no nobre, torre de quatro águas ao lado,
        armas reais no frontão, bandeiras, e um jardim com fonte e laranjeiras."""
        G = Geo()
        W, D, H, F, RH = 13.0, 7.6, 7.6, 3.9, 2.4
        cx, cy = -2.4, 2.2
        xs = [-5.0, -2.5, 0.0, 2.5, 5.0]
        front = Geo()
        wall(front, -W / 2, W / 2, -2.0, F, [dict(x=x, w=1.9, spring=2.0, kind='round', depth=1.6, sill=0.14, back=WOOD if x == 0 else CAL, back_col=(0.46, 0.18, 0.12) if x == 0 else (0.86, 0.84, 0.8)) for x in xs], 1.6, CAL)
        up = (-4.4, 0.0, 4.4)
        wall(front, -W / 2, W / 2, F, H, [dict(x=x + s * 0.5, w=0.78, sill=F + 0.9, spring=F + 2.0, kind='round', depth=0.3, back=WOOD, back_col=(0.14, 0.32, 0.6)) for x in up for s in (-1, 1)], 0.3, CAL)
        for x in xs: archivolt(front, x, 1.9, 2.0, 'round', 1, y0=-0.05, step=0.27, proud=0.0, col=WARM, z0=0.14)
        for x in (-3.75, -1.25, 1.25, 3.75):
            tube(front, (x, -0.12, 0.3), (x, -0.12, 1.85), 0.2, 9, GRANITE, WARM); G2 = (x, -0.12)
            for z, h in ((0.16, 0.32), (1.98, 0.24)): front.box((G2[0], G2[1], z), (0.56, 0.4, h), GRANITE, WARM, skip=('-z',))
        door_leaf(front, 0.0, 1.5, 2.6, 1.58, high, (0.52, 0.2, 0.12), studs=True)
        for x in up: ajimez(front, x, F + 0.9, F + 2.4, high)
        front.box((0, -0.06, F), (W, 0.14, 0.26), GRANITE, WARM, skip=('+y',))
        for x in (-2.2, 2.2): shield(front, (x, -0.1, F + 1.9), (0, -1, 0), 0.46, RED_X if x < 0 else (0.12, 0.24, 0.62), (0.96, 0.94, 0.88))
        front.box((0, -0.8, 0.07), (W - 0.6, 1.6, 0.18), GRANITE, (1.08, 1.05, 0.98), skip=('-z', '+y'))
        merge(G, front, cx, cy - D / 2)
        back = Geo()
        wall(back, -W / 2, W / 2, -2.0, H, [dict(x=x, w=0.9, sill=F + 0.8, spring=F + 2.1, kind='rect', depth=0.3, back=WOOD, back_col=(0.14, 0.32, 0.6)) for x in up], 0.3, CAL)
        for x in up: frame(back, x, 0.9, F + 0.8, F + 2.1, y=-0.03, m=0.16, col=WARM)
        merge(G, back, cx, cy + D / 2, 0, math.pi)
        for s in (-1, 1):
            side = Geo(); wall(side, -D / 2, D / 2, -2.0, H, [dict(x=0.0, w=0.9, sill=F + 0.8, spring=F + 2.1, kind='rect', depth=0.3, back=WOOD, back_col=(0.14, 0.32, 0.6))], 0.3, CAL)
            frame(side, 0.0, 0.9, F + 0.8, F + 2.1, y=-0.03, m=0.16, col=WARM); merge(G, side, cx + s * W / 2, cy, 0, s * math.pi / 2)
        quoins(G, cx - W / 2, cx + W / 2, cy - D / 2, cy + D / 2, 0.0, H - 0.4, 11)
        band(G, cx, cy, W + 0.5, D + 0.5, H - 0.42, H - 0.02, GRANITE, WARM, inner=0.25, top=False)
        roof = Geo(); hip(roof, W + 0.2, D + 0.2, H, RH, high, rng); merge(G, roof, cx, cy)
        # frontão com as armas do rei
        B, y0 = 3.4, cy - D / 2
        block(G, cx, y0 + 0.7, B, 1.6, H - 0.1, H + 1.6, CAL, top=False)
        for x in (-B / 2, B / 2): G.box((cx + x, y0 - 0.1, H + 0.75), (0.36, 0.3, 1.7), GRANITE, WARM); pinnacle(G, cx + x, y0 - 0.05, H + 1.6, 0.36, GRANITE, WARM)
        G.box((cx, y0 - 0.02, H + 1.72), (B + 0.5, 1.9, 0.24), GRANITE, WARM)
        lathe(G, (cx, y0 + 0.1, 0), [(1.1, H + 1.8), (0.95, H + 2.25), (0.5, H + 2.6), (0.0, H + 2.7)], 14, CAL, sy=0.6); pinnacle(G, cx, y0 + 0.05, H + 2.55, 0.34, GRANITE, WARM)
        arms(G, (cx, y0 - 0.16, H + 0.78), 0.72, high)
        # torre
        T, HT, tx, ty = 4.6, 11.2, cx + W / 2 + 1.9, cy + 0.9
        for k in range(4):
            a = k * math.pi / 2; sub = Geo()
            top = [dict(x=x, w=1.0, sill=HT - 2.4, spring=HT - 1.2, kind='round', depth=0.45) for x in (-0.95, 0.95)]
            wall(sub, -T / 2, T / 2, -2.0, HT - 3.0, [dict(x=0.0, w=0.85, sill=4.6, spring=5.9, kind='rect', depth=0.3, back=WOOD, back_col=(0.14, 0.32, 0.6))] if k < 2 else [], 0.3, CAL)
            wall(sub, -T / 2, T / 2, HT - 3.0, HT, top, 0.45, CAL)
            for o in top: archivolt(sub, o['x'], 1.0, HT - 1.2, 'round', 1, y0=-0.04, step=0.2, proud=0.0, col=WARM, z0=HT - 2.4)
            sub.box((0, -0.08, HT - 2.58), (T + 0.2, 0.2, 0.22), GRANITE, WARM, skip=('+y',))
            if k < 2: frame(sub, 0.0, 0.85, 4.6, 5.9, y=-0.03, m=0.16, col=WARM)
            merge(G, sub, tx + math.sin(a) * T / 2, ty - math.cos(a) * T / 2, 0, a)
        quoins(G, tx - T / 2, tx + T / 2, ty - T / 2, ty + T / 2, 0.0, HT - 2.8, 13)
        band(G, tx, ty, T + 0.6, T + 0.6, HT - 0.32, HT, GRANITE, WARM, inner=0.3, top=False)
        pyramid_roof(G, tx, ty, T + 0.3, HT - 0.02, 3.4, high, rng, o=0.35)
        tube(G, (tx, ty, HT + 3.2), (tx, ty, HT + 6.6), 0.06, 6, METAL, IRON); ellipsoid(G, (tx, ty, HT + 6.7), 0.12, 0.12, 0.12, METAL, GOLD, 8, 4)
        flag(G, tx + 0.06, HT + 4.5, 2.7, 1.8, ty, high)
        for x in (cx - 3.2, cx + 3.2): banner(G, x, y0 - 0.32, F + 0.55, F + 3.3, 0.8, BLUE, (0.97, 0.95, 0.9), high)
        # jardim: fonte de duas taças, laranjeiras em caixa e buxo aparado
        fx, fy = tx + 0.2, y0 - 1.9
        lathe(G, (fx, fy, 0), [(1.55, -0.3), (1.55, 0.55), (1.3, 0.62), (1.25, 0.35), (0.0, 0.35)], 8, GRANITE, WARM, smooth=False)
        lathe(G, (fx, fy, 0), [(1.26, 0.47), (0.0, 0.5)], 12, DARK, (0.3, 0.62, 0.78))
        lathe(G, (fx, fy, 0), [(0.22, 0.4), (0.16, 1.3), (0.62, 1.6), (0.68, 1.72), (0.0, 1.62)], 10, GRANITE, WARM)
        tube(G, (fx, fy, 1.6), (fx, fy, 2.2), 0.1, 6, GRANITE, WARM); ellipsoid(G, (fx, fy, 2.3), 0.2, 0.2, 0.2, GRANITE, WARM, 8, 4)
        for x, y in ((cx - W / 2 - 0.4, y0 - 1.5), (cx - 3.75, y0 - 2.5), (cx + 3.75, y0 - 2.5)):
            G.box((x, y, 0.35), (1.0, 1.0, 0.7), WOOD, (0.62, 0.4, 0.24), skip=('-z',))
            sub = laranjeira(high, rng); merge(G, sub, x, y, 0.45, x * 1.7, 0.92)
        for x0, x1 in ((cx - 5.9, cx - 4.6), (cx - 2.9, cx - 1.4), (cx + 1.4, cx + 2.9), (cx + 4.6, cx + 5.9)): G.box(((x0 + x1) / 2, y0 - 2.5, 0.3), (x1 - x0, 0.6, 0.62), ROUGH, (0.2, 0.42, 0.14), skip=('-z',))
        for s in (-1, 1): geranium_pot(G, (cx + s * 1.25, y0 - 1.3, 0.1), 2.4, (0.95, 0.2, 0.24), seed=60 + s)
        out = Geo(); merge(out, G, 0.4, 0.4)
        return out

    # ------------------------------------------------------------------ tropa

    def besteiro(ours):
        def f(high, rng):
            """Besteiro: gibão almofadado, bacinete, aljava à cinta e a besta armada, apontada em frente."""
            G = Geo()
            coat, trim = ((0.2, 0.42, 0.24), (0.95, 0.93, 0.86)) if ours else ((0.95, 0.72, 0.2), (0.72, 0.12, 0.1))
            person(G, high, coat, (0.34, 0.26, 0.2) if ours else (0.36, 0.12, 0.1), sleeves=trim, hat=None, hair=(0.28, 0.18, 0.11) if ours else (0.12, 0.09, 0.07), arms='none')
            # bacinete com capuz de malha
            lathe(G, (0, 0, 0), [(0.41, 1.72), (0.41, 1.95), (0.37, 2.2), (0.24, 2.4), (0.0, 2.5)], 12, METAL, STEEL, sy=0.98)
            face_out(G, [(-0.22, 0.4, 1.78), (0.22, 0.4, 1.78), (0.24, 0.4, 2.12), (-0.24, 0.4, 2.12)], (0, 1, 0), ROUGH, SKIN)
            for s in (-1, 1): ellipsoid(G, (s * 0.1, 0.41, 2.0), 0.04, 0.02, 0.05, DARK, (0.05, 0.04, 0.04), 6, 3)
            lathe(G, (0, 0, 0), [(0.45, 1.44), (0.36, 1.62), (0.3, 1.74)], 11, METAL, (0.5, 0.51, 0.54), sy=0.85)
            if high:  # costuras do gibão
                for k in range(5): G.box((-0.24 + k * 0.12, 0.28, 1.2), (0.02, 0.03, 0.42), CLOTH, tuple(c * 0.72 for c in coat))
            aim_arms(G, trim)
            # besta: coronha, arco, corda e virote
            a, b = Vector((0.24, -0.3, 1.42)), Vector((0.2, 1.15, 1.6)); d = (b - a).normalized()
            beam(G, a, b, 0.11, 0.13, WOOD, (0.56, 0.35, 0.19))
            c = b - d * 0.12
            for s in (-1, 1):
                p = [c + Vector((0, 0, 0.05)), c + Vector((s * 0.4, -0.05, 0.05)), c + Vector((s * 0.74, -0.24, 0.05))]
                beam(G, p[0], p[1], 0.07, 0.11, METAL, (0.42, 0.43, 0.47)); beam(G, p[1], p[2], 0.055, 0.09, METAL, (0.42, 0.43, 0.47))
                tube(G, p[2], a + d * 0.55 + Vector((0, 0, 0.1)), 0.016, 4, ROUGH, (0.95, 0.9, 0.78), caps=False)
            tube(G, a + d * 0.55 + Vector((0, 0, 0.11)), b + d * 0.16 + Vector((0, 0, 0.09)), 0.024, 5, WOOD, (0.9, 0.78, 0.55))
            tube(G, b + d * 0.14 + Vector((0, 0, 0.09)), b + d * 0.34 + Vector((0, 0, 0.09)), 0.05, 5, METAL, (0.8, 0.82, 0.86), r1=0.0)
            # aljava com virotes
            tube(G, (0.42, -0.14, 0.62), (0.38, -0.2, 1.1), 0.1, 7, ROUGH, (0.42, 0.24, 0.14), r1=0.13)
            for k in range(4): tube(G, (0.36 + 0.05 * (k % 2), -0.24 + 0.05 * (k // 2), 1.05), (0.34 + 0.05 * (k % 2), -0.27 + 0.05 * (k // 2), 1.32), 0.02, 4, ROUGH, trim)
            return G
        return f

    def cavaleiro_m(ours):
        def f(high, rng):
            """Cavaleiro medieval: elmo de grade com penacho, sobreveste da ordem, escudo e lança em riste."""
            G, P = Geo(), Geo()
            coat, mark = ((0.95, 0.94, 0.89), GREEN_X) if ours else ((0.72, 0.12, 0.1), (0.95, 0.75, 0.2))
            horse(G, high, (0.88, 0.86, 0.83) if ours else (0.2, 0.15, 0.13), (0.6, 0.58, 0.57) if ours else (0.07, 0.06, 0.06), coat, mark)
            # gualdrapa comprida
            for s in (-1, 1):
                face_out(G, [(s * 0.5, -0.95, 1.45), (s * 0.5, 0.6, 1.45), (s * 0.52, 0.5, 0.78), (s * 0.52, -0.9, 0.7)], (s, 0, 0), CLOTH, coat); face_out(G, [(s * 0.485, -0.95, 1.45), (s * 0.485, 0.6, 1.45), (s * 0.505, 0.5, 0.78), (s * 0.505, -0.9, 0.7)], (-s, 0, 0), CLOTH, tuple(c * 0.7 for c in coat))
                G.box((s * 0.525, -0.52, 1.1), (0.02, 0.1, 0.42), CLOTH, mark); G.box((s * 0.525, -0.52, 1.12), (0.02, 0.38, 0.1), CLOTH, mark)
            person(P, high, coat, coat, sleeves=STEEL, hat=None, hair=(0.3, 0.18, 0.1), arms='none')
            if high: P.box((0, 0.31, 1.24), (0.1, 0.03, 0.46), CLOTH, mark); P.box((0, 0.31, 1.28), (0.34, 0.03, 0.1), CLOTH, mark)
            lathe(P, (0, 0, 0), [(0.4, 1.62), (0.41, 2.05), (0.37, 2.32), (0.0, 2.38)], 12, METAL, (0.7, 0.71, 0.75))
            P.box((0, 0.4, 2.04), (0.5, 0.05, 0.07), DARK, BLACK, skip=('-y',)); P.box((0, 0.42, 1.95), (0.07, 0.05, 0.5), METAL, GOLD, skip=('-y',))
            for k in range(3): ellipsoid(P, (0, -0.05 - 0.14 * k, 2.52 - 0.06 * k), 0.12, 0.16, 0.18, CLOTH, mark, 7, 4)
            merge(G, P, 0, -0.1, 1.02)
            for s in (-1, 1):
                hip_, knee, foot = Vector((s * 0.2, -0.05, 1.72)), Vector((s * 0.55, 0.22, 1.36)), Vector((s * 0.58, 0.12, 0.8))
                tube(G, hip_, knee, 0.17, 7, METAL, STEEL, r1=0.15); tube(G, knee + Vector((0, 0, 0.1)), foot, 0.16, 7, METAL, STEEL, r1=0.1); ellipsoid(G, tuple(foot + Vector((0, 0.1, -0.04))), 0.1, 0.2, 0.1, METAL, (0.5, 0.51, 0.54), 7, 3)
            # escudo na esquerda, lança em riste na direita
            tube(G, (-0.34, -0.1, 2.5), (-0.5, 0.2, 2.15), 0.11, 6, METAL, STEEL)
            pts = [(-0.4, 0.5), (0.4, 0.5), (0.38, 0.0), (0.0, -0.62), (-0.38, 0.0)]
            q = lambda u, v, o: (-0.66 - o * 0.9 + u * 0.35, 0.32 + o * 0.4 + u * 0.92, 2.1 + v)
            face_out(G, [q(u, v, 0.0) for u, v in pts], (-0.9, 0.4, 0), WOOD, coat); face_out(G, [q(u, v, -0.05) for u, v in pts], (0.9, -0.4, 0), WOOD, WOOD_D)
            face_out(G, [q(-0.07, 0.4, 0.01), q(0.07, 0.4, 0.01), q(0.07, -0.42, 0.01), q(-0.07, -0.42, 0.01)], (-0.9, 0.4, 0), CLOTH, mark); face_out(G, [q(-0.3, 0.24, 0.015), q(0.3, 0.24, 0.015), q(0.3, 0.1, 0.015), q(-0.3, 0.1, 0.015)], (-0.9, 0.4, 0), CLOTH, mark)
            hand = Vector((0.5, 0.16, 2.22)); tube(G, (0.34, -0.1, 2.5), hand, 0.12, 6, METAL, STEEL, r1=0.1); ellipsoid(G, tuple(hand), 0.12, 0.12, 0.12, METAL, (0.5, 0.51, 0.54), 6, 3)
            t0, t1 = Vector((0.52, -0.9, 2.02)), Vector((0.4, 2.55, 2.66)); dd = (t1 - t0).normalized()
            tube(G, t0, t1, 0.05, 6, WOOD, (0.86, 0.72, 0.5) if ours else (0.8, 0.2, 0.14)); tube(G, t1, t1 + dd * 0.34, 0.1, 5, METAL, (0.85, 0.87, 0.92), r1=0.0); lathe(G, tuple(hand + dd * 0.2), [(0.14, -0.1), (0.05, 0.1)], 7, METAL, STEEL)
            for s in (-1, 1): face_out(G, [tuple(t1 - dd * 0.1 + Vector((s * 0.015, 0, 0.04))), tuple(t1 - dd * 0.8 + Vector((s * 0.015, 0, 0.04))), tuple(t1 - dd * 0.9 + Vector((s * 0.015, 0, -0.3))), tuple(t1 - dd * 0.15 + Vector((s * 0.015, 0, -0.2)))], (s, 0, 0), CLOTH, mark)
            return G
        return f

    edif.update(standing_horse=standing_horse)  # também serve à cavalariça
    men = dict(ext=0.05, ray=0.15, float=True, ao_samples=16)
    return [
        ('estalagem', estalagem, 1024, dict(smoke=chimney_top(V_EST, -4.2, 2.3))),
        ('comenda', comenda, 1024, dict(smoke=chimney_top(V_COM, 0.8, 2.4))),
        ('paco', paco, 1024, dict(wobble=0.04, lean=0.003)),
        ('besteiro', besteiro(True), 512, men),
        ('besteiro_c', besteiro(False), 512, men),
        ('cavaleiro_m', cavaleiro_m(True), 512, dict(men, ext=0.06, ray=0.18)),
        ('cavaleiro_m_c', cavaleiro_m(False), 512, dict(men, ext=0.06, ray=0.18)),
    ]
