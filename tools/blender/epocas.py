"""Edifícios, artilharia e tropa das épocas de quinhentos e da Restauração (usados por edificios.py).

Mesmas convenções: frente em -y para os edifícios; pessoas e canhões virados para +y.
Referências: lagares de vara do Alentejo, misericórdias manuelinas (Elvas, Olivença), a fábrica da pólvora
de Barcarena, a Fundição de Baixo em Lisboa e a tropa da Restauração (chapéu de feltro, bandoleira com os
"doze apóstolos", piques e mosquetes).
"""
import math, random
from geo2 import *
from common import Geo
import casas

BRONZE = (0.78, 0.55, 0.24)
BRONZE_L = (0.95, 0.72, 0.34)
BRICK = (0.72, 0.36, 0.24)
STEEL = (0.62, 0.63, 0.66)
POWDER = (0.12, 0.12, 0.13)
RED_PT = (0.72, 0.1, 0.08)


def install(edif):
    """Recebe o módulo edificios (casa, pessoa, bandeira…) e devolve os modelos novos."""
    house, posts, chimney_top, person, bell, buttress, pinnacle, talha = (
        edif['house'], edif['posts'], edif['chimney_top'], edif['person'], edif['bell'], edif['buttress'], edif['pinnacle'], edif['talha'])

    # ------------------------------------------------------------------ artilharia

    def wheel(G, c, r, high, w=0.14):
        """Roda de raios, com o eixo em x."""
        x, y, z = c
        n = 16 if high else 12
        for k in range(n):
            a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
            p = lambda q, rr: (y + math.cos(q) * rr, z + math.sin(q) * rr)
            (y0, z0), (y1, z1), (y2, z2), (y3, z3) = p(a, r), p(b, r), p(b, r * 0.78), p(a, r * 0.78)
            m = (a + b) / 2
            G.quad_out([(x - w / 2, y0, z0), (x + w / 2, y0, z0), (x + w / 2, y1, z1), (x - w / 2, y1, z1)], (0, math.cos(m), math.sin(m)), METAL, IRON)
            G.quad_out([(x - w / 2, y3, z3), (x + w / 2, y3, z3), (x + w / 2, y2, z2), (x - w / 2, y2, z2)], (0, -math.cos(m), -math.sin(m)), WOOD, WOOD_D)
            for s in (-1, 1):
                G.quad_out([(x + s * w / 2, y0, z0), (x + s * w / 2, y1, z1), (x + s * w / 2, y2, z2), (x + s * w / 2, y3, z3)], (s, 0, 0), WOOD, WOOD_L)
        for k in range(8 if high else 6):
            a = 2 * math.pi * k / (8 if high else 6) + 0.2
            beam(G, (x, y, z), (x, y + math.cos(a) * r * 0.82, z + math.sin(a) * r * 0.82), 0.08, 0.08, WOOD, WOOD_L, up=(1, 0, 0))
        tube(G, (x - w * 0.9, y, z), (x + w * 0.9, y, z), r * 0.2, 8, METAL, IRON)

    def barrel_gun(G, at, tilt, L, r, high, rz=0.0):
        """Cano de bronze: culatra redonda com botão, reforços, munhões e boca alargada. `at` = munhões."""
        c, s = math.cos(tilt), math.sin(tilt); cz, sz = math.cos(rz), math.sin(rz)
        def P(t, u=0.0, v=0.0):  # t ao longo do cano, u para o lado, v para cima
            y, z, x = t * c - v * s, t * s + v * c, u
            return Vector((at[0] + x * cz - y * sz, at[1] + x * sz + y * cz, at[2] + z))
        prof = [(-0.42, 1.0), (-0.38, 1.18), (-0.3, 1.18), (-0.28, 1.04), (-0.02, 0.96), (0.0, 1.06), (0.05, 1.06), (0.07, 0.88), (0.42, 0.72), (0.48, 0.78), (0.54, 1.0), (0.58, 1.0)]
        n = 14 if high else 9
        for (a, ra), (b, rb) in zip(prof[:-1], prof[1:]):
            tube(G, P(a * L), P(b * L), ra * r, n, METAL, BRONZE_L if (ra + rb) / 2 > 1.0 else BRONZE, r1=rb * r, caps=False)
        tube(G, P(-0.42 * L), P(-0.46 * L), r * 1.0, n, METAL, BRONZE, r1=r * 0.35)
        ellipsoid(G, tuple(P(-0.5 * L)), r * 0.42, r * 0.42, r * 0.42, METAL, BRONZE_L, 8, 4)
        tube(G, P(0.58 * L), P(0.585 * L), r * 1.0, n, METAL, BRONZE_L, r1=r * 0.6)
        tube(G, P(0.584 * L), P(0.59 * L), r * 0.58, n, DARK, BLACK)
        tube(G, P(0.0, -r * 1.9), P(0.0, r * 1.9), r * 0.34, 7, METAL, BRONZE)
        if high:  # golfinhos (as pegas) e escudo
            for u in (-0.45, 0.45):
                beam(G, P(0.03 * L, u * r, r * 0.95), P(0.1 * L, u * r, r * 1.35), 0.06, 0.06, METAL, BRONZE_L)
                beam(G, P(0.1 * L, u * r, r * 1.35), P(0.17 * L, u * r, r * 0.85), 0.06, 0.06, METAL, BRONZE_L)

    def gun(G, at, rz, high, s=1.0):
        """Peça de campanha no reparo de duas rodas, boca para +y (rodada `rz`)."""
        S = Geo()
        for x in (-0.36, 0.36):  # falcas do reparo, da boca à conteira
            beam(S, (x, 0.75, 1.02), (x, -0.5, 1.0), 0.16, 0.42, WOOD, (0.55, 0.3, 0.17))
            beam(S, (x, -0.45, 0.98), (x * 0.75, -2.5, 0.2), 0.16, 0.36, WOOD, (0.55, 0.3, 0.17))
            if high:
                for y in (0.55, 0.1, -0.35): S.box((x, y, 1.02), (0.2, 0.09, 0.47), METAL, IRON)
        for y, z in ((0.5, 0.95), (-1.2, 0.62), (-2.3, 0.26)): S.box((0, y, z), (0.66, 0.16, 0.18), WOOD, WOOD_D)
        tube(S, (-0.95, 0.1, 0.86), (0.95, 0.1, 0.86), 0.09, 6, WOOD, WOOD_D)
        for x in (-0.82, 0.82): wheel(S, (x, 0.1, 0.86), 0.86, high)
        barrel_gun(S, (0, 0.15, 1.38), 0.1, 3.5, 0.27, high)
        merge(G, S, at[0], at[1], at[2], rz, s)

    def balls(G, c, n, r=0.16):
        for k in range(n):
            for i in range(n - k):
                for j in range(n - k):
                    ellipsoid(G, (c[0] + (i + k / 2) * r * 2, c[1] + (j + k / 2) * r * 2, c[2] + r + k * r * 1.45), r, r, r, METAL, IRON, 7, 4)

    def canhao(high, rng):
        G = Geo()
        gun(G, (0, 0, 0), 0.0, high)
        return G

    def guarita(high, rng):
        """Guarita do bico do baluarte: mísula redonda, corpo com seteiras e cúpula com bola. z = 0 é a ponta da mísula."""
        G = Geo()
        n = 14 if high else 10
        lathe(G, (0, 0, 0), [(0.0, 0.0), (0.22, 0.05), (0.3, 0.35), (0.7, 0.75), (0.74, 0.95), (1.18, 1.4), (1.26, 1.6), (1.26, 1.78), (1.06, 1.8)], n, GRANITE, (1.06, 1.04, 0.98))
        lathe(G, (0, 0, 0), [(1.06, 1.8), (1.04, 3.75)], n, CAL)
        lathe(G, (0, 0, 0), [(1.04, 3.72), (1.3, 3.8), (1.3, 3.98), (1.05, 4.05)], n, GRANITE, (1.1, 1.08, 1.02))
        lathe(G, (0, 0, 0), [(1.06, 4.02), (0.98, 4.45), (0.72, 4.88), (0.3, 5.12), (0.0, 5.18)], n, CAL)
        lathe(G, (0, 0, 0), [(0.0, 5.12), (0.2, 5.14), (0.12, 5.35), (0.25, 5.55), (0.18, 5.75), (0.0, 5.82)], 8, GRANITE, (1.1, 1.08, 1.02))
        for k in range(5):
            a = (k - 2) * 1.0 + math.pi / 2  # seteiras viradas para fora (+y)
            d = Vector((math.cos(a), math.sin(a), 0)); t = Vector((-d.y, d.x, 0)); c = d * 1.075 + Vector((0, 0, 2.95))
            face_out(G, [c - t * 0.13 - Vector((0, 0, 0.38)), c + t * 0.13 - Vector((0, 0, 0.38)), c + t * 0.13 + Vector((0, 0, 0.38)), c - t * 0.13 + Vector((0, 0, 0.38))], d, DARK, BLACK)
        c = Vector((0, -1.09, 0)); 
        face_out(G, [c + Vector((-0.36, 0, 1.82)), c + Vector((0.36, 0, 1.82)), c + Vector((0.36, 0, 3.35)), c + Vector((0, 0, 3.6)), c + Vector((-0.36, 0, 3.35))], (0, -1, 0), DARK, BLACK)
        return G

    # ------------------------------------------------------------------ edifícios

    V_LAG = dict(w=7.0, d=6.0, h=3.6, rh=1.8, chimney=-1.8, shutter=casas.GREEN, door=casas.OCHRE, pots=1, doorpots=True)

    def lagar(high, rng):
        """Lagar de azeite: casa caiada, alpendre com a prensa de vara e o peso de pedra, moinho de galgas,
        talhas de barro e cestos de azeitona."""
        G = Geo()
        house(G, -3.2, 1.6, V_LAG, high, rng)
        lean_to(G, 0.3, 7.3, -1.4, 4.6, 2.7, 3.6, high, rng, '+x')
        posts(G, [(7.0, -1.2), (7.0, 1.6), (7.0, 4.3), (3.6, -1.2)], 2.8, 0.13)
        beam(G, (7.0, -1.5, 2.75), (7.0, 4.7, 2.75), 0.18, 0.18, WOOD, WOOD_D)
        # vara: um tronco inteiro que carrega sobre as seiras empilhadas
        beam(G, (1.0, 2.6, 1.95), (7.9, -2.9, 1.55), 0.42, 0.42, WOOD, (0.5, 0.33, 0.2))
        for x, y in ((0.8, 2.3), (1.25, 2.95)): beam(G, (x, y, -0.2), (x, y, 2.6), 0.24, 0.24, WOOD, WOOD_D)
        lathe(G, (3.2, 0.85, 0), [(1.15, 0.0), (1.15, 0.35), (1.0, 0.4), (0.95, 0.3), (0.0, 0.3)], 14, GRANITE, (1.08, 1.06, 1.0))
        for k in range(7): tube(G, (3.2, 0.85, 0.3 + k * 0.17), (3.2, 0.85, 0.45 + k * 0.17), 0.68 - 0.02 * (k % 2), 12, ROUGH, (0.62, 0.5, 0.28) if k % 2 else (0.5, 0.42, 0.22))
        tube(G, (3.2, 0.85, 1.48), (3.2, 0.85, 1.62), 0.62, 12, WOOD, WOOD_L)
        tube(G, (7.6, -2.65, 0.9), (7.6, -2.65, 2.6), 0.11, 7, WOOD, WOOD_L)
        tube(G, (7.6, -2.65, 0.0), (7.6, -2.65, 1.0), 0.72, 12, GRANITE, (1.06, 1.04, 0.98))
        # moinho de galgas cá fora, à frente da casa
        lathe(G, (-1.0, -4.6, 0), [(1.75, -0.3), (1.75, 0.55), (1.5, 0.62), (1.4, 0.45), (0.0, 0.45)], 16, GRANITE, (1.1, 1.08, 1.02))
        lathe(G, (-1.0, -4.6, 0), [(1.38, 0.5), (0.4, 0.62)], 14, ROUGH, (0.34, 0.38, 0.14))
        tube(G, (-1.0, -4.6, 0.4), (-1.0, -4.6, 2.3), 0.1, 7, WOOD, WOOD_D)
        beam(G, (-2.0, -4.6, 1.2), (1.9, -4.6, 1.2), 0.12, 0.12, WOOD, WOOD_L)
        for s in (-1, 1): tube(G, (-1.0 + s * 0.62, -4.6, 1.18), (-1.0 + s * 0.95, -4.6, 1.18), 0.68, 16, ROCK, (1.08, 1.05, 0.98), smooth=False)
        for k, (x, y, s) in enumerate(((3.4, -4.2, 1.25), (4.6, -4.6, 1.1), (5.7, -4.1, 1.2), (4.9, -3.5, 1.0))): talha(G, (x, y, 0), s)
        for k, (x, y) in enumerate(((-4.6, -4.0), (-5.5, -4.5), (-4.9, -5.1))):
            lathe(G, (x, y, 0), [(0.0, 0.0), (0.42, 0.0), (0.55, 0.6), (0.48, 0.6), (0.0, 0.5)], 11, ROUGH, (0.74, 0.58, 0.34))
            ellipsoid(G, (x, y, 0.55), 0.47, 0.47, 0.22, ROUGH, (0.33, 0.4, 0.14) if k % 2 else (0.2, 0.16, 0.22), 9, 3, bottom=0.0)
            if high:
                rr = random.Random(k)
                for i in range(26):
                    a, r = rr.uniform(0, 6.28), rr.uniform(0, 0.42)
                    ellipsoid(G, (x + math.cos(a) * r, y + math.sin(a) * r, 0.74 - r * r * 0.7), 0.06, 0.06, 0.06, ROUGH, rr.choice([(0.38, 0.46, 0.16), (0.22, 0.16, 0.24), (0.45, 0.5, 0.2)]), 5, 3)
        return G

    def twisted(G, x, y, z0, z1, r, high, col=(1.12, 1.1, 1.04)):
        """Coluna torsa manuelina."""
        if high:
            n = 14
            for j in range(n):
                lathe(G, (x, y, 0), [(r, z0 + (z1 - z0) * j / n), (r, z0 + (z1 - z0) * (j + 1) / n)], 6, GRANITE, col, smooth=False, rot0=j * 0.42)
        else:
            tube(G, (x, y, z0), (x, y, z1), r, 7, GRANITE, col, caps=False)
        for z in (z0, z1): lathe(G, (x, y, 0), [(r * 1.5, z - 0.12), (r * 1.7, z), (r * 1.5, z + 0.12)], 8, GRANITE, col)

    def misericordia(high, rng):
        """Misericórdia: capela com portal manuelino (colunas torsas, cruz e escudo) e sineira de empena;
        ao lado, o hospital de dois pisos com galeria de arcos, pátio com poço e banco."""
        G = Geo()
        W, D, H, RH = 8.4, 12.0, 8.0, 2.8
        cx, cy = -7.6, 0.8
        BLUE = (0.2, 0.42, 0.78)
        # capela, fachada em -y
        sub = Geo()
        wall(sub, -W / 2, W / 2, -2.0, H, [dict(x=0.0, w=1.9, spring=2.7, kind='pointed', depth=0.7, sill=0.15, back=WOOD, back_col=(0.42, 0.2, 0.13))], 0.7, CAL)
        sub.quad_out([(-W / 2, 0, H), (W / 2, 0, H), (0, 0, H + RH - 0.15)], (0, -1, 0), CAL)
        archivolt(sub, 0.0, 1.9, 2.7, 'pointed', 2, y0=-0.06, step=0.24, proud=0.08, z0=0.15)
        door_leaf(sub, 0.0, 1.9, 2.7, 0.69, high, (0.42, 0.2, 0.13), studs=True)
        for s in (-1, 1):
            twisted(sub, s * 1.75, -0.32, 0.55, 4.4, 0.2, high)
            sub.box((s * 1.75, -0.32, 0.25), (0.66, 0.6, 0.5), GRANITE, (1.1, 1.08, 1.02), skip=('-z',))
            pinnacle(sub, s * 1.75, -0.32, 4.5, 0.5, GRANITE, (1.12, 1.1, 1.04))
        shield(sub, (0, -0.2, 5.15), (0, -1, 0), 0.5, (0.12, 0.2, 0.6), (0.95, 0.93, 0.88))
        sub.box((0, -0.1, 6.5), (0.2, 0.2, 1.1), GRANITE, (1.12, 1.1, 1.04)); sub.box((0, -0.1, 6.65), (0.75, 0.2, 0.2), GRANITE, (1.12, 1.1, 1.04))
        for s in (-1, 1):
            tube(sub, (s * 2.6, 0.0, 5.9), (s * 2.6, -0.1, 5.9), 0.62, 14, GRANITE, (1.1, 1.08, 1.02), smooth=False)
            tube(sub, (s * 2.6, -0.1, 5.9), (s * 2.6, -0.13, 5.9), 0.42, 14, DARK, BLACK, smooth=False)
            # painéis de azulejo de cada lado da porta
            x0, x1 = (-W / 2 + 0.75, -2.25) if s < 0 else (2.25, W / 2 - 0.75)
            sub.box(((x0 + x1) / 2, -0.03, 1.75), (x1 - x0, 0.06, 1.9), CLOTH, (0.93, 0.95, 0.98), skip=('+y',))
            if high:
                nx = 5; nz = 6
                for i in range(nx):
                    for j in range(nz):
                        px = x0 + (i + 0.5) * (x1 - x0) / nx; pz = 0.8 + (j + 0.5) * 1.9 / nz
                        box_rot(sub, (px, -0.065, pz), (0.13, 0.02, 0.13), CLOTH, BLUE if (i + j) % 2 else (0.35, 0.58, 0.88), ry=math.pi / 4)
            else:
                sub.box(((x0 + x1) / 2, -0.06, 1.75), (x1 - x0 - 0.25, 0.02, 1.65), CLOTH, (0.45, 0.62, 0.88), skip=('+y',))
        merge(G, sub, cx, cy - D / 2)
        for side in (-1, 1):
            sub = Geo()
            wall(sub, -D / 2, D / 2, -2.0, H, [dict(x=x, w=0.9, sill=4.2, spring=6.0, kind='round', depth=0.6) for x in ((-3.4, 0.0, 3.4) if side < 0 else ())], 0.6, CAL)
            for x in ((-3.4, 0.0, 3.4) if side < 0 else ()): archivolt(sub, x, 0.9, 6.0, 'round', 1, y0=-0.04, step=0.18, proud=0.0, z0=4.2)
            if side < 0:
                for x in (-1.7, 1.7): buttress(sub, x, 0.8, 0.9, 5.4, 6.3)
            merge(G, sub, cx + side * W / 2, cy, 0, side * math.pi / 2)
        sub = Geo()
        wall(sub, -W / 2, W / 2, -2.0, H, [], 0.5, CAL)
        sub.quad_out([(-W / 2, 0, H), (W / 2, 0, H), (0, 0, H + RH - 0.15)], (0, -1, 0), CAL)
        merge(G, sub, cx, cy + D / 2, 0, math.pi)
        for sx in (-1, 1):
            for sy in (-1, 1): G.box((cx + sx * (W / 2 - 0.3), cy + sy * (D / 2 - 0.3), (H - 1.4) / 2), (0.72, 0.72, H + 0.6), GRANITE, (1.06, 1.04, 1.0), skip=('-z', '+z'))
        band(G, cx, cy, W + 0.5, D + 0.5, H - 0.4, H, GRANITE, (1.08, 1.06, 1.0), inner=0.25, top=False)
        merge_roof = Geo()
        gable_roof(merge_roof, 0, 0, D + 0.4, W + 0.4, H, RH, high, rng, og=0.15, oe=0.35)
        merge(G, merge_roof, cx, cy, 0, math.pi / 2)
        # sineira de empena, com o sino à vista
        bs = Geo()
        wall(bs, -1.1, 1.1, H + RH - 0.9, H + RH + 2.2, [dict(x=0.0, w=1.1, sill=H + RH + 0.2, spring=H + RH + 1.2, kind='round', depth=0.7, through=True)], 0.7, CAL)
        back = Geo(); wall(back, -1.1, 1.1, H + RH - 0.9, H + RH + 2.2, [dict(x=0.0, w=1.1, sill=H + RH + 0.2, spring=H + RH + 1.2, kind='round', depth=0.7, through=True)], 0.7, CAL)
        merge(bs, back, 0, 0.7, 0, math.pi)
        for s in (-1, 1): vquad(bs, (s * 1.1, 0), (s * 1.1, 0.7), H + RH - 0.9, H + RH + 2.2, (s, 0, 0), CAL)
        band(bs, 0, 0.35, 2.5, 1.0, H + RH + 2.15, H + RH + 2.4, GRANITE, (1.08, 1.06, 1.0), inner=0.1, top=True)
        bell(bs, (0, 0.35, H + RH + 0.55))
        bs.box((0, 0.35, H + RH + 1.3), (1.15, 0.14, 0.14), WOOD, WOOD_D)
        bs.box((0, 0.35, H + RH + 2.95), (0.16, 0.16, 1.1), GRANITE, (1.12, 1.1, 1.04)); bs.box((0, 0.35, H + RH + 3.1), (0.6, 0.16, 0.16), GRANITE, (1.12, 1.1, 1.04))
        merge(G, bs, cx, cy - D / 2 - 0.02)
        G.box((cx, cy - D / 2 - 0.55, 0.08), (4.6, 1.1, 0.18), GRANITE, (1.06, 1.04, 0.98), skip=('-z',))
        # hospital: dois pisos com galeria
        w, d, h, rh, f = 14.6, 7.6, 6.6, 2.2, 3.5
        hx, hy = cx + W / 2 + w / 2 - 0.1, cy + 1.6
        xs = [-5.4, -1.8, 1.8, 5.4]
        sub = Geo()
        wall(sub, -w / 2, w / 2, -2.0, f, [dict(x=x, w=2.5, spring=1.7, kind='round', depth=1.7, sill=0.12, back=CAL, back_col=(0.84, 0.82, 0.78)) for x in xs], 1.7, CAL)
        wall(sub, -w / 2, w / 2, f, h, [dict(x=x, w=0.95, sill=f + 0.75, spring=f + 2.1, kind='rect', depth=0.3, back=WOOD, back_col=(0.16, 0.34, 0.6)) for x in xs], 0.3, CAL)
        for x in xs:
            archivolt(sub, x, 2.5, 1.7, 'round', 1, y0=-0.05, step=0.3, proud=0.0, z0=0.12)
            frame(sub, x, 0.95, f + 0.75, f + 2.1, y=-0.03, m=0.17)
            geranium_box = edif['geranium_pot']
            geranium_box(sub, (x, -0.16, f + 0.72), 1.0, (0.95, 0.3, 0.35), seed=int(x * 7) + 90)
        for x, m in ((-5.4, 0), (1.8, 1)):  # portas do fundo da galeria
            sub.quad_out([(x - 0.55, 1.68, 0.12), (x + 0.55, 1.68, 0.12), (x + 0.55, 1.68, 2.2), (x - 0.55, 1.68, 2.2)], (0, -1, 0), WOOD, (0.16, 0.34, 0.6))
        sub.box((0, -0.05, f), (w, 0.1, 0.24), GRANITE, (1.08, 1.06, 1.0), skip=('+y',))
        merge(G, sub, hx, hy - d / 2)
        sub = Geo(); wall(sub, -w / 2, w / 2, -2.0, h, [dict(x=x, w=0.85, sill=f + 0.7, spring=f + 1.9, kind='rect', depth=0.28, back=WOOD, back_col=(0.16, 0.34, 0.6)) for x in xs], 0.28, CAL)
        merge(G, sub, hx, hy + d / 2, 0, math.pi)
        sub = Geo(); wall(sub, -d / 2, d / 2, -2.0, h, [dict(x=0.0, w=0.9, sill=f + 0.7, spring=f + 1.9, kind='rect', depth=0.28, back=WOOD, back_col=(0.16, 0.34, 0.6))], 0.28, CAL)
        sub.quad_out([(-d / 2, 0, h), (d / 2, 0, h), (0, 0, h + rh - 0.14)], (0, -1, 0), CAL)
        frame(sub, 0.0, 0.9, f + 0.7, f + 1.9, y=-0.03, m=0.16)
        merge(G, sub, hx + w / 2, hy, 0, math.pi / 2)
        for sy in (-1, 1): G.box((hx + w / 2 - 0.26, hy + sy * (d / 2 - 0.26), (h - 1.4) / 2), (0.64, 0.64, h + 0.6), GRANITE, (1.06, 1.04, 1.0), skip=('-z', '+z'))
        band(G, hx, hy, w + 0.4, d + 0.4, h - 0.34, h, GRANITE, (1.08, 1.06, 1.0), inner=0.25, top=False)
        gable_roof(G, hx + 0.1, hy, w + 0.3, d + 0.4, h, rh, high, rng, og=0.2, oe=0.4)
        block(G, hx + 3.6, hy + 1.6, 1.0, 0.8, h, h + rh + 1.6, CAL)
        G.box((hx + 3.6, hy + 1.6, h + rh + 1.7), (1.25, 1.05, 0.2), CAL, (0.97, 0.97, 0.95))
        # poço, banco e vasos no pátio
        px, py = hx + 1.2, hy - d / 2 - 3.6
        lathe(G, (px, py, 0), [(1.05, -0.3), (1.05, 0.85), (0.8, 0.85), (0.8, 0.3), (0.0, 0.3)], 14, GRANITE, (1.1, 1.08, 1.02))
        for s in (-1, 1): beam(G, (px + s * 0.95, py, 0.7), (px + s * 0.7, py, 2.6), 0.07, 0.07, METAL, IRON)
        beam(G, (px - 0.72, py, 2.6), (px + 0.72, py, 2.6), 0.07, 0.07, METAL, IRON)
        for x in (hx - 4.4, hx + 5.6):
            edif['geranium_pot'](G, (x, hy - d / 2 - 0.7, 0), 2.2, (0.95, 0.35, 0.4), seed=int(x * 3) + 9)
        out = Geo()
        merge(out, G, -0.6, 1.0)
        return out

    def polvorista(high, rng):
        """Casa da pólvora: paiol de granito de paredes grossas com abóbada e contrafortes, dentro do seu muro; galgas
        de pedra debaixo do telheiro, barris, carvão, salitre e uma bandeira encarnada."""
        G = Geo()
        # paiol
        w, d, h = 6.4, 5.4, 3.0
        x, y = -3.0, 2.2
        sub = Geo()
        wall(sub, -w / 2, w / 2, -2.0, h, [dict(x=0.0, w=1.2, spring=1.5, kind='round', depth=0.8, sill=0.1, back=WOOD, back_col=(0.42, 0.14, 0.1))], 0.8, GRANITE)
        archivolt(sub, 0.0, 1.2, 1.5, 'round', 1, y0=-0.06, step=0.3, proud=0.0, z0=0.1)
        door_leaf(sub, 0.0, 1.2, 1.5, 0.79, high, (0.5, 0.13, 0.1), studs=True)
        merge(G, sub, x, y - d / 2)
        block(G, x, y, w, d, -2.0, h, GRANITE, top=False, sides=(1, 2, 3))
        n = 9 if high else 7  # abóbada de berço, caiada para o calor não chegar à pólvora
        prev = None
        for k in range(n + 1):
            a = math.pi * k / n
            p = (y - math.cos(a) * (d / 2 + 0.12), h - 0.05 + math.sin(a) * 2.0)
            if prev:
                m = math.pi * (k - 0.5) / n
                G.quad_out([(x - w / 2 - 0.12, prev[0], prev[1]), (x + w / 2 + 0.12, prev[0], prev[1]), (x + w / 2 + 0.12, p[0], p[1]), (x - w / 2 - 0.12, p[0], p[1])], (0, -math.cos(m), math.sin(m)), CAL, (0.98, 0.97, 0.94))
            prev = p
        for s in (-1, 1):
            G.quad_out([(x + s * (w / 2 + 0.12), y - math.cos(math.pi * k / n) * (d / 2 + 0.12), h - 0.05 + math.sin(math.pi * k / n) * 2.0) for k in range(n + 1)], (s, 0, 0), CAL, (0.98, 0.97, 0.94))
            sub = Geo()
            for bx in (-1.5, 1.5): buttress(sub, bx, 0.8, 0.9, 1.9, 2.7, GRANITE)
            merge(G, sub, x + s * w / 2, y, 0, s * math.pi / 2)
        G.box((x, y, h + 2.15), (0.5, 0.5, 0.5), GRANITE, (1.1, 1.08, 1.02), skip=('-z',))
        # telheiro com as galgas e a roda
        for px, py in ((2.0, -3.4), (7.4, -3.4), (2.0, 1.6), (7.4, 1.6)): posts(G, [(px, py)], 3.2, 0.15)
        for py in (-3.4, 1.6): beam(G, (1.8, py, 3.15), (7.6, py, 3.15), 0.2, 0.2, WOOD, WOOD_D)
        gable_roof(G, 4.7, -0.9, 5.6, 5.4, 3.25, 1.7, high, rng, og=0.35, oe=0.4)
        lathe(G, (4.7, -0.9, 0), [(1.9, -0.3), (1.9, 0.5), (1.65, 0.6), (1.55, 0.42), (0.0, 0.42)], 16, GRANITE, (1.1, 1.08, 1.02))
        lathe(G, (4.7, -0.9, 0), [(1.52, 0.46), (0.3, 0.52)], 14, ROUGH, POWDER)
        tube(G, (4.7, -0.9, 0.4), (4.7, -0.9, 3.1), 0.13, 8, WOOD, WOOD_D)
        beam(G, (2.9, -0.9, 1.3), (6.5, -0.9, 1.3), 0.14, 0.14, WOOD, WOOD_L)
        for s in (-1, 1): tube(G, (4.7 + s * 0.65, -0.9, 1.28), (4.7 + s * 1.05, -0.9, 1.28), 0.82, 18, ROCK, (1.1, 1.07, 1.0), smooth=False)
        # barris cintados (com pólvora num aberto), salitre e carvão
        for k, (bx, by) in enumerate(((-6.6, -2.6), (-5.8, -2.9), (-6.2, -3.6), (-5.3, -3.7))): barrel(G, (bx, by, 0), 0.36, 0.85, (0.62, 0.3, 0.17))
        barrel(G, (-6.0, -3.0, 0.85), 0.33, 0.75, (0.62, 0.3, 0.17))
        tube(G, (-5.3, -3.7, 0.84), (-5.3, -3.7, 0.87), 0.3, 10, ROUGH, POWDER)
        lathe(G, (-2.6, -4.2, 0), [(1.15, 0.0), (0.75, 0.42), (0.25, 0.72), (0.0, 0.76)], 11, ROUGH, (0.96, 0.95, 0.9))
        lathe(G, (0.3, -4.5, 0), [(1.1, 0.0), (0.7, 0.4), (0.2, 0.62), (0.0, 0.64)], 9, ROUGH, (0.13, 0.12, 0.13))
        if high:
            rr = random.Random(4)
            for k in range(46):
                a, r = rr.uniform(0, 6.28), rr.uniform(0, 1.0)
                G.box((0.3 + math.cos(a) * r, -4.5 + math.sin(a) * r, 0.62 * (1 - r) + 0.08), (0.24, 0.11, 0.11), ROUGH, (0.1, 0.1, 0.11) if k % 3 else (0.2, 0.19, 0.2), rz=rr.uniform(0, 3))
        # muro baixo à volta do paiol, aberto à frente
        for (x0, y0, x1, y1) in ((-7.6, 5.9, 1.4, 5.9), (-7.6, -1.4, -7.6, 5.9), (1.4, 3.0, 1.4, 5.9)):
            L = math.hypot(x1 - x0, y1 - y0)
            block(G, (x0 + x1) / 2, (y0 + y1) / 2, L + 0.5, 0.5, -1.5, 1.25, GRANITE, (1.0, 0.98, 0.93), rz=math.atan2(y1 - y0, x1 - x0), top_col=(1.12, 1.1, 1.04))
        # bandeira encarnada: cuidado com o fogo
        tube(G, (-7.6, -1.6, 0), (-7.6, -1.6, 6.4), 0.07, 6, WOOD, WOOD_L)
        for s in (-1, 1): face_out(G, [(-7.52, -1.6 + s * 0.015, 6.3), (-7.52, -1.6 + s * 0.015, 5.1), (-5.9, -1.6 + s * 0.015, 5.1), (-5.9, -1.6 + s * 0.015, 6.3)], (0, s, 0), CLOTH, (0.86, 0.12, 0.08))
        return G

    def fundicao(high, rng):
        """Fundição: forno de tijolo com chaminé alta, telheiro com a cova de vazar, cabrilha a içar um cano,
        sinos velhos para derreter, canos acabados e uma peça já no reparo."""
        G = Geo()
        # forno
        block(G, -4.2, 2.6, 5.0, 4.6, -2.0, 3.4, GRANITE)
        band(G, -4.2, 2.6, 5.3, 4.9, 3.1, 3.5, GRANITE, (1.08, 1.06, 1.0), inner=0.3, top=True)
        lathe(G, (-4.2, 2.6, 0), [(2.05, 3.5), (1.95, 4.3), (1.45, 5.6), (1.05, 6.6), (0.92, 9.4), (1.15, 9.6), (1.15, 10.0), (0.75, 10.05), (0.7, 9.4)], 14, STONE, BRICK)
        if high:
            for k in range(22):
                z = 3.7 + k * 0.26; r = 2.02 - max(0, z - 4.0) * 0.36 if z < 6.6 else 0.95
                lathe(G, (-4.2, 2.6, 0), [(max(0.95, r) + 0.012, z), (max(0.95, r) + 0.012, z + 0.05)], 14, STONE, (0.56, 0.27, 0.18))
        sub = Geo()
        sub.quad_out([(-0.75, -0.02, 0.3), (0.75, -0.02, 0.3), (0.75, -0.02, 1.4), (0.45, -0.02, 1.8), (-0.45, -0.02, 1.8), (-0.75, -0.02, 1.4)], (0, -1, 0), ROUGH, (1.0, 0.5, 0.12))
        if high:
            sub.quad_out([(-0.5, -0.03, 0.35), (0.5, -0.03, 0.35), (0.3, -0.03, 1.2), (-0.3, -0.03, 1.2)], (0, -1, 0), ROUGH, (1.0, 0.85, 0.3))
        for s in (-1, 1): sub.box((s * 0.95, -0.08, 0.95), (0.38, 0.16, 1.9), GRANITE, (1.1, 1.08, 1.02), skip=('+y',))
        sub.box((0, -0.08, 2.0), (2.3, 0.16, 0.36), GRANITE, (1.1, 1.08, 1.02), skip=('+y',))
        merge(G, sub, -4.2, 0.3)
        # calha do bronze até à cova
        for s in (-1, 1): beam(G, (-4.2 + s * 0.28, 0.2, 0.42), (-2.0 + s * 0.28, -2.0, 0.24), 0.16, 0.3, GRANITE, (1.0, 0.98, 0.93))
        beam(G, (-4.2, 0.2, 0.36), (-2.0, -2.0, 0.2), 0.42, 0.12, ROUGH, (1.0, 0.56, 0.14))
        lathe(G, (-1.5, -2.6, 0), [(1.35, -0.3), (1.35, 0.4), (1.05, 0.45), (1.0, 0.16), (0.0, 0.16)], 14, GRANITE, (1.04, 1.02, 0.96))
        lathe(G, (-1.5, -2.6, 0), [(0.98, 0.2), (0.5, 0.22)], 12, ROUGH, (0.3, 0.22, 0.16)); tube(G, (-1.5, -2.6, 0.15), (-1.5, -2.6, 0.26), 0.45, 10, ROUGH, (1.0, 0.62, 0.18))
        # telheiro
        posts(G, [(0.4, 4.9), (4.0, 4.9), (7.4, 4.9), (0.4, 0.4), (7.4, 0.4)], 3.7, 0.16)
        for py in (0.4, 4.9): beam(G, (0.1, py, 3.65), (7.7, py, 3.65), 0.22, 0.22, WOOD, WOOD_D)
        gable_roof(G, 3.9, 2.65, 7.7, 5.0, 3.75, 1.8, high, rng, og=0.3, oe=0.45)
        # canos acabados em cavaletes, debaixo do telheiro
        for k, py in enumerate((1.5, 2.9, 4.1)):
            for px in (2.6, 5.2): beam(G, (px, py - 0.45, 0.0), (px, py + 0.45, 0.0), 0.2, 1.1, WOOD, WOOD_D)
            barrel_gun(G, (3.8, py, 0.92), 0.0, 4.2, 0.3, high, rz=-math.pi / 2)
        # cabrilha a tirar um cano da cova
        tripod(G, (-1.5, -2.6, 4.7), 2.2, rad=0.11)
        tube(G, (-1.5, -2.6, 4.6), (-1.5, -2.6, 3.4), 0.03, 4, ROUGH, (0.7, 0.6, 0.42), caps=False)
        G.box((-1.5, -2.6, 4.35), (0.3, 0.2, 0.36), WOOD, WOOD_L)
        barrel_gun(G, (-1.5, -2.6, 2.2), math.pi / 2, 2.7, 0.27, high)
        # sinos para derreter, balas, lenha e a peça pronta
        for bx, by, s in ((-6.6, -1.6, 0.9), (-5.6, -2.2, 0.75)):
            lathe(G, (bx, by, 0), [(0.62 * s, 0.0), (0.5 * s, 0.25 * s), (0.36 * s, 0.75 * s), (0.2 * s, 0.98 * s), (0.0, 1.0 * s)], 11, METAL, BRONZE)
        balls(G, (0.9, -4.7, 0), 3, 0.17)
        logs(G, (-7.4, 3.0, 0), 4, 0.13, 1.8, high, axis='y', rows=3, seed=8)
        gun(G, (4.6, -3.0, 0), math.pi * 0.86, high)
        return G

    # ------------------------------------------------------------------ tropa

    def breeches(G, col):
        for s in (-1, 1): ellipsoid(G, (s * 0.17, 0.0, 0.62), 0.21, 0.22, 0.24, CLOTH, col, 8, 4)

    def firearm(G, high, L=1.9):
        """Arma de fogo apontada em frente, com a coronha ao ombro."""
        a, b = Vector((0.3, -0.42, 1.36)), Vector((0.24, -0.42 + L, 1.62))
        m = a.lerp(b, 0.36)
        beam(G, a, m, 0.1, 0.2, WOOD, (0.5, 0.3, 0.16))
        beam(G, m, a.lerp(b, 0.92), 0.085, 0.1, WOOD, (0.55, 0.34, 0.19))
        tube(G, a.lerp(b, 0.3) + Vector((0, 0, 0.07)), b + Vector((0, 0, 0.07)), 0.045, 6, METAL, (0.4, 0.41, 0.44))
        if high: G.box(tuple(m + Vector((0.08, 0, 0.05))), (0.05, 0.24, 0.12), METAL, (0.75, 0.68, 0.4))

    def aim_arms(G, sleeves):
        for sh, hand in ((Vector((0.34, 0, 1.45)), Vector((0.33, 0.12, 1.33))), (Vector((-0.34, 0, 1.45)), Vector((0.12, 0.56, 1.44)))):
            el = (sh + hand) / 2 + Vector((0.12 if sh.x > 0 else -0.14, 0.0, -0.22))
            tube(G, sh, el, 0.13, 7, CLOTH, sleeves, r1=0.12); tube(G, el, hand, 0.11, 6, CLOTH, sleeves, r1=0.085)
            ellipsoid(G, tuple(hand), 0.1, 0.1, 0.1, ROUGH, edif['SKIN'], 6, 3)

    def torso_person(G, high, tunic, trousers, sleeves, hat, hair, mat=CLOTH, aim=True):
        """Pessoa sem braços (as armas de fogo levam os seus), por cima da figura comum."""
        person(G, high, tunic, trousers, sleeves=sleeves, hat=hat, hair=hair, arms='none' if aim else 'spear', tunic_mat=mat)

    def felt_hat(G, col, band_col, feather):
        """Chapéu de feltro de aba larga, com a aba presa de um lado e uma pluma."""
        lathe(G, (0, 0, 0), [(0.0, 2.16), (0.62, 2.2), (0.66, 2.26), (0.36, 2.26), (0.31, 2.5), (0.2, 2.58), (0.0, 2.6)], 12, CLOTH, col)
        lathe(G, (0, 0, 0), [(0.37, 2.27), (0.35, 2.36)], 12, CLOTH, band_col)
        pts = [Vector((-0.3, 0.1, 2.4)), Vector((-0.5, -0.12, 2.72)), Vector((-0.52, -0.45, 2.84)), Vector((-0.42, -0.74, 2.7))]
        for a, b, r in zip(pts[:-1], pts[1:], (0.07, 0.11, 0.1)): tube(G, a, b, r, 6, CLOTH, feather, r1=r * 0.9)

    def sash(G, col, high):
        """Banda a tiracolo e à cinta."""
        lathe(G, (0, 0, 0), [(0.385, 0.92), (0.4, 1.0), (0.385, 1.08)], 10, CLOTH, col, sy=0.82)
        beam(G, (-0.3, 0.27, 1.12), (0.22, 0.29, 1.5), 0.05, 0.16, CLOTH, col, up=(0, 1, 0)) if high else None
        G.box((-0.36, -0.1, 0.82), (0.08, 0.16, 0.34), CLOTH, col)

    def arcabuzeiro(ours):
        def f(high, rng):
            G = Geo()
            body, puff = ((0.16, 0.32, 0.68), (0.95, 0.93, 0.88)) if ours else ((0.72, 0.12, 0.1), (0.95, 0.76, 0.24))
            torso_person(G, high, body, (0.32, 0.25, 0.2) if ours else (0.3, 0.12, 0.1), puff, 'capacete' if ours else 'morriao', (0.25, 0.16, 0.1) if ours else (0.12, 0.09, 0.07))
            breeches(G, puff)
            aim_arms(G, puff)
            firearm(G, high, 1.75)
            if high:  # golpes do gibão e a cruz
                for x in (-0.2, 0.2): G.box((x, 0.27, 1.25), (0.05, 0.03, 0.36), CLOTH, puff)
            cross = RED_PT if ours else (0.95, 0.9, 0.8)
            for s in (-1, 1): beam(G, (-0.13 if ours else -0.13 * s, 0.31, 1.3 if ours else 1.16), (0.13 if ours else 0.13 * s, 0.31, 1.3 if ours else 1.42), 0.04, 0.09, CLOTH, cross, up=(0, 1, 0))
            if ours: G.box((0, 0.31, 1.26), (0.09, 0.04, 0.34), CLOTH, cross)
            ellipsoid(G, (0.36, -0.12, 0.88), 0.11, 0.09, 0.15, WOOD, (0.4, 0.26, 0.16), 7, 4)  # polvorinho
            return G
        return f

    def mosqueteiro(ours):
        def f(high, rng):
            G = Geo()
            coat = (0.14, 0.3, 0.66) if ours else (0.74, 0.13, 0.1)
            cuff = (0.95, 0.92, 0.85) if ours else (0.95, 0.76, 0.24)
            torso_person(G, high, coat, (0.55, 0.45, 0.32), coat, 'nenhum', (0.3, 0.18, 0.1) if ours else (0.12, 0.09, 0.07))
            lathe(G, (0, 0, 0), [(0.36, 1.0), (0.44, 0.72), (0.42, 0.7), (0.3, 0.8)], 10, CLOTH, coat, sy=0.85)  # abas da casaca
            aim_arms(G, coat)
            firearm(G, high, 2.1)
            felt_hat(G, (0.34, 0.24, 0.17) if ours else (0.16, 0.13, 0.13), cuff, (0.98, 0.97, 0.94) if ours else (0.93, 0.2, 0.12))
            sash(G, (0.2, 0.58, 0.28) if ours else (0.92, 0.12, 0.08), high)
            lathe(G, (0, 0, 0), [(0.34, 1.5), (0.27, 1.62), (0.13, 1.66)], 10, CLOTH, (0.97, 0.96, 0.92), sy=0.85)  # volta de linho
            for k in range(5 if high else 3):  # os doze apóstolos na bandoleira
                t = k / (4 if high else 2)
                tube(G, (0.24 - 0.46 * t, 0.31, 1.42 - 0.3 * t), (0.24 - 0.46 * t, 0.33, 1.26 - 0.3 * t), 0.045, 5, WOOD, (0.76, 0.54, 0.3))
            return G
        return f

    def piqueiro(ours):
        def f(high, rng):
            G = Geo()
            cloth = (0.16, 0.32, 0.68) if ours else (0.74, 0.13, 0.1)
            torso_person(G, high, STEEL, (0.55, 0.45, 0.32), cloth, 'morriao', (0.3, 0.18, 0.1) if ours else (0.12, 0.09, 0.07), METAL, aim=False)
            breeches(G, cloth)
            lathe(G, (0, 0, 0), [(0.37, 0.98), (0.47, 0.74), (0.44, 0.72)], 10, METAL, (0.55, 0.56, 0.6), sy=0.85)  # escarcelas
            sash(G, (0.2, 0.58, 0.28) if ours else (0.92, 0.12, 0.08), high)
            tube(G, (0.45, 0.2, 0.05), (0.36, 0.14, 4.7), 0.04, 5, WOOD, (0.66, 0.48, 0.3))
            lathe(G, (0.36, 0.14, 0), [(0.05, 4.65), (0.1, 4.8), (0.0, 5.15)], 6, METAL, (0.75, 0.76, 0.8))
            return G
        return f

    edif.update(felt_hat=felt_hat, sash=sash, aim_arms=aim_arms)  # também servem à cavalaria (cerco.py) e aos besteiros (privilegios.py)
    fig = dict(ext=0.05, ray=0.15, float=True, ao_samples=16)
    return [
        ('lagar', lagar, 1024, dict(smoke=chimney_top(V_LAG, -3.2, 1.6))),
        ('misericordia', misericordia, 2048, dict(wobble=0.04, lean=0.003, smoke=(6.5, 4.6, 10.8))),
        ('polvorista', polvorista, 1024, {}),
        ('fundicao', fundicao, 1024, dict(smoke=(-4.2, 2.6, 10.2))),
        ('canhao', canhao, 512, dict(ext=0.06, ray=0.2, wobble=0.0, lean=0.0, bevel=0.01, ao_samples=16, float=True)),
        ('guarita', guarita, 512, dict(ext=0.08, ray=0.25, wobble=0.0, lean=0.0, bevel=0.02, ao_samples=16, float=True)),
        ('arcabuzeiro', arcabuzeiro(True), 512, fig),
        ('arcabuzeiro_c', arcabuzeiro(False), 512, fig),
        ('mosqueteiro', mosqueteiro(True), 512, fig),
        ('mosqueteiro_c', mosqueteiro(False), 512, fig),
        ('piqueiro', piqueiro(True), 512, fig),
        ('piqueiro_c', piqueiro(False), 512, fig),
    ]
