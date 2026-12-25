"""Fragas da serra de São Mamede (usado por edificios.py): os afloramentos de quartzito em que Marvão assenta.

Blocos grandes e facetados, com as camadas todas inclinadas para o mesmo lado, fendas fundas, líquenes cor de ferrugem e
erva nas prateleiras. A frente (-y) é a que se vê, virada para baixo da encosta; a traseira e o pé ficam enterrados no
declive, por isso o modelo começa em z = 0 e o jogo afunda-o alguns metros.
"""
import math, random
from geo2 import *
from common import Geo

# As camadas sobem para a direita e um pouco para trás: é o que faz a crista parecer uma serra a romper do chão.
BED = (0.34, -0.12)
PEDRA = [(1.75, 1.5, 1.18), (1.56, 1.4, 1.2), (1.86, 1.52, 1.1), (1.42, 1.3, 1.16)]
ERVA = (0.4, 0.52, 0.17)


def install(edif):
    def bloco(G, high, cx, cy, r, h, seed, grass=False, sy=0.85, lean=(0.05, 0.05)):
        """Um bloco: polígono irregular que sobe em camadas, com o topo chanfrado e inclinado como as camadas."""
        rr = random.Random(seed); n = rr.choice((5, 6, 6, 7)); a0 = rr.uniform(0, 6.28)
        P = []
        for k in range(n):
            a = a0 + (k + rr.uniform(-0.28, 0.28)) * 2 * math.pi / n; q = r * rr.uniform(0.82, 1.14)
            P.append((math.cos(a) * q, math.sin(a) * q * sy))
        col = tuple(c * rr.uniform(0.92, 1.08) for c in PEDRA[seed % len(PEDRA)])
        lx, ly = lean[0] + rr.uniform(-0.05, 0.05), lean[1] + rr.uniform(-0.05, 0.05)
        def ring(z, k):
            """Anel à altura z (do eixo) e com o raio k; quanto mais alto, mais segue a inclinação das camadas."""
            t = min(1.0, z / h) ** 1.5
            return [(cx + x * k + lx * z, cy + y * k + ly * z, z + (BED[0] * x + BED[1] * y) * k * t) for x, y in P]
        ch = min(0.55, r * 0.22)
        prof = [(0.0, 1.1), (h * 0.5, 1.03), (h - ch, 0.97), (h, 0.74)]
        if high:
            # Camadas a sério: cada uma recua ou avança um palmo sobre a de baixo, com uma fenda pelo meio.
            prof, z = [(0.0, 1.1)], 0.0
            while True:
                z2 = z + rr.uniform(0.7, 1.7)
                if z2 > h - ch - 0.35: break
                k = 1.1 - 0.13 * z2 / (h - ch) + rr.uniform(-0.035, 0.035)
                prof += [(z2 - 0.1, k + 0.012), (z2, k - 0.055), (z2 + 0.06, k - 0.05), (z2 + 0.16, k + rr.uniform(-0.02, 0.02))]
                z = z2 + 0.16
            prof += [(h - ch, 0.97), (h - ch * 0.35, 0.9), (h, 0.74)]
        R = [ring(*q) for q in prof]
        for A, B in zip(R[:-1], R[1:]):
            for k in range(n):
                j = (k + 1) % n; g = 1 + 0.06 * math.sin(k * 2.3 + seed)
                m = ((A[k][0] + A[j][0]) / 2 - cx, (A[k][1] + A[j][1]) / 2 - cy, 0.35)
                face_out(G, [A[k], A[j], B[j], B[k]], m, ROCK, tuple(c * g for c in col))
        top = R[-1]
        face_out(G, top, (0, 0, 1), ROUGH if grass else ROCK, ERVA if grass else tuple(c * 1.08 for c in col))
        if grass and high:
            # A erva transborda da prateleira em tufos.
            for k in range(n):
                a, b = Vector(top[k]), Vector(top[(k + 1) % n])
                for i in range(max(2, int((b - a).length / 0.34))):
                    p = a.lerp(b, (i + rr.random()) / max(2, int((b - a).length / 0.34))); g = rr.uniform(0.8, 1.25)
                    ellipsoid(G, (p.x, p.y, p.z - 0.04), rr.uniform(0.18, 0.32), rr.uniform(0.18, 0.32), rr.uniform(0.14, 0.26), ROUGH, tuple(c * g for c in ERVA), 6, 3)
            for _ in range(int(r * r * 9)):
                a, q = rr.uniform(0, 6.28), math.sqrt(rr.random()) * r * 0.6; x, y = math.cos(a) * q, math.sin(a) * q * sy; g = rr.uniform(0.75, 1.3)
                ellipsoid(G, (cx + x + lx * h, cy + y + ly * h, h + BED[0] * x + BED[1] * y), 0.2, 0.2, 0.14, ROUGH, tuple(c * g for c in ERVA), 5, 3)

    def fraga_alta(high, rng):
        """Esporão alto: três agulhas atrás e degraus à frente."""
        G = Geo()
        for k, (x, y, r, h, g) in enumerate([(-0.8, 1.6, 3.7, 12.4, 0), (3.6, 1.9, 3.0, 9.8, 1), (-4.6, 1.4, 2.6, 8.2, 1), (1.2, -1.5, 2.8, 7.9, 0),
                                             (-2.8, -1.6, 2.2, 6.0, 1), (5.0, -0.9, 2.1, 6.2, 0), (-6.6, -0.2, 1.5, 5.2, 0), (2.9, -3.5, 1.7, 4.9, 1)]):
            bloco(G, high, x, y, r, h, 31 + k, bool(g))
        return G

    def fraga_larga(high, rng):
        """Banco comprido, como um degrau da serra."""
        G = Geo()
        for k, (x, y, r, h, g) in enumerate([(-6.4, 1.1, 3.1, 7.0, 1), (-1.4, 1.5, 3.4, 8.8, 0), (4.0, 1.4, 3.6, 8.0, 1), (8.3, 0.8, 2.3, 6.2, 0),
                                             (-4.0, -1.5, 2.2, 5.6, 0), (1.3, -1.6, 2.5, 5.9, 1), (6.3, -1.4, 2.0, 5.2, 0), (-9.0, -0.2, 1.6, 4.9, 0)]):
            bloco(G, high, x, y, r, h, 57 + k, bool(g), sy=0.72)
        return G

    def fraga_solta(high, rng):
        """Penedos tombados ao pé da encosta."""
        G = Geo()
        for k, (x, y, r, h, g) in enumerate([(-0.4, 0.5, 2.3, 6.5, 0), (2.4, 0.1, 1.7, 5.3, 1), (-2.8, -0.3, 1.5, 5.0, 0), (0.9, -2.0, 1.2, 4.5, 0), (-1.5, -2.1, 0.9, 4.2, 0)]):
            bloco(G, high, x, y, r, h, 83 + k, bool(g), lean=(0.09, -0.04))
        return G

    o = dict(ext=0.4, ray=0.9, float=True, wobble=0.0, lean=0.0, bevel=0.09, ao_samples=24, cavity=0.7, sat=1.35)
    return [('fraga_alta', fraga_alta, 1024, o), ('fraga_larga', fraga_larga, 1024, o), ('fraga_solta', fraga_solta, 512, o)]
