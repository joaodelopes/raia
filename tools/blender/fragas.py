"""Fragas da serra de São Mamede (usado por edificios.py): os afloramentos de quartzito em que Marvão assenta.

Penedos talhados e facetados, com as camadas todas inclinadas para o mesmo lado, fendas fundas, líquenes cor de ferrugem e
erva nas prateleiras. A frente (-y) é a que se vê, virada para baixo da encosta; a traseira e o pé ficam enterrados no
declive, por isso o modelo começa em z = 0 e o jogo afunda-o alguns metros.
"""
import math, random
import bmesh
from geo2 import *
from common import Geo

# As camadas sobem para a direita e um pouco para trás: é o que faz a crista parecer uma serra a romper do chão.
BED = (0.34, -0.12)
PEDRA = [(1.74, 1.52, 1.16), (1.54, 1.42, 1.2), (1.8, 1.54, 1.08), (1.42, 1.33, 1.18)]
ERVA = (0.4, 0.52, 0.17)


def casco(pts):
    """Casco convexo de uma nuvem de pontos, com as faces quase no mesmo plano juntas numa só."""
    bm = bmesh.new()
    for p in pts: bm.verts.new(p)
    r = bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=[v for v in set(r['geom_interior'] + r['geom_unused']) if isinstance(v, bmesh.types.BMVert)], context='VERTS')
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(9), verts=bm.verts, edges=bm.edges)
    return bm


def lascas(bm, planos):
    """Parte o casco pelos planos (ponto, normal) e devolve os bocados, cada um encolhido um nada: ficam fendas entre eles."""
    out = [bm]
    for co, no in planos:
        nxt = []
        for b in out:
            for side in (0, 1):
                c = b.copy()
                r = bmesh.ops.bisect_plane(c, geom=c.verts[:] + c.edges[:] + c.faces[:], dist=1e-4, plane_co=co, plane_no=no, clear_outer=side == 0, clear_inner=side == 1)
                if len(c.verts) < 4: c.free(); continue
                edges = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
                if edges: bmesh.ops.contextual_create(c, geom=edges)
                nxt.append(c)
            b.free()
        out = nxt
    for c in out:
        m = sum((v.co for v in c.verts), Vector()) / len(c.verts); size = max((v.co - m).length for v in c.verts); k = 1 - min(0.03, 0.035 / size)
        for v in c.verts: v.co = m + (v.co - m) * k
    return out


def install(edif):
    def bloco(G, high, cx, cy, r, h, seed, grass=False, sy=0.85, lean=(0.05, 0.05)):
        """
        Um penedo talhado: casco facetado de base larga que afina para um topo inclinado como as camadas, sem prateleiras
        a toda a volta. As camadas e as fendas são cortes a direito que só existem na versão que se coze nas texturas.
        """
        rr = random.Random(seed); a0 = rr.uniform(0, 6.28); P = []
        lx, ly = lean[0] + rr.uniform(-0.07, 0.07), lean[1] + rr.uniform(-0.05, 0.05)
        # Anéis de pontos, cada um torcido em relação ao de baixo: as arestas saem a direito em todas as direções.
        for t, k, n in ((0.0, 1.2, 6), (0.36, 1.14, 6), (0.74, 0.96, 5), (1.0, 0.62, 5)):
            a0 += rr.uniform(0.35, 0.9)
            for i in range(n):
                a = a0 + (i + rr.uniform(-0.3, 0.3)) * 2 * math.pi / n; q = r * k * rr.uniform(0.84, 1.12); x, y = math.cos(a) * q, math.sin(a) * q * sy
                z = h * t + (0 if t == 0 else (BED[0] * x + BED[1] * y) * (0.5 + 0.7 * t) + rr.uniform(-0.05, 0.05) * h)
                P.append((cx + x + lx * z, cy + y + ly * z, z))
        col = tuple(c * rr.uniform(0.92, 1.08) for c in PEDRA[seed % len(PEDRA)]); bm = casco(P); tops = []; bm.normal_update()
        meio = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
        cimo = [(f.calc_center_median(), n) for f in bm.faces for n in [f.normal if f.normal.dot(f.calc_center_median() - meio) > 0 else -f.normal] if n.z > 0.7]
        def deita(b, tom=1.0):
            b.normal_update(); m = sum((v.co for v in b.verts), Vector()) / len(b.verts)
            for f in b.faces:
                c = f.calc_center_median(); up = f.normal.z; n = f.normal if f.normal.dot(c - m) > 0 else -f.normal; up = n.z
                if up < -0.6: continue
                verde = grass and up > 0.7 and c.z > h * 0.5 and any(abs((c - q).dot(k)) < 0.3 for q, k in cimo)
                g = tom * (0.7 + 0.3 * min(1, c.z / h) + 0.1 * max(0, up))
                face_out(G, [tuple(v.co) for v in f.verts], n, ROUGH if verde else ROCK, ERVA if verde else tuple(q * g for q in col))
                if verde: tops.append([v.co.copy() for v in f.verts])
        if not high:
            deita(bm); bm.free(); return
        no = Vector((-BED[0] + rr.uniform(-0.08, 0.08), -BED[1] + rr.uniform(-0.08, 0.08), 1)).normalized(); planos, z = [], h * rr.uniform(0.3, 0.5)
        while z < h * 0.8:
            planos.append((Vector((cx, cy, z)), no)); z += h * rr.uniform(0.3, 0.45)
        a = rr.uniform(0, 3.14); planos.append((Vector((cx + rr.uniform(-0.3, 0.3) * r, cy, h * 0.5)), Vector((math.cos(a), math.sin(a), rr.uniform(-0.25, 0.25))).normalized()))
        for b in lascas(bm, planos): deita(b, rr.uniform(0.93, 1.07)); b.free()
        # A erva dos topos transborda em tufos.
        for f in tops:
            m = sum(f, Vector()) / len(f)
            for i, p in enumerate(f):
                q = f[(i + 1) % len(f)]; n = max(2, int((q - p).length / 0.36))
                for j in range(n):
                    e = p.lerp(q, (j + rr.random()) / n); g = rr.uniform(0.8, 1.25)
                    ellipsoid(G, (e.x, e.y, e.z - 0.04), rr.uniform(0.18, 0.32), rr.uniform(0.18, 0.32), rr.uniform(0.14, 0.26), ROUGH, tuple(c * g for c in ERVA), 6, 3)
                    if rr.random() < 0.7:
                        e = m.lerp(e, rr.uniform(0.2, 0.85)); ellipsoid(G, (e.x, e.y, e.z), 0.2, 0.2, 0.14, ROUGH, tuple(c * g for c in ERVA), 5, 3)

    def fraga_alta(high, rng):
        """Esporão alto: três agulhas atrás e degraus à frente."""
        G = Geo()
        for k, (x, y, r, h, g) in enumerate([(-0.8, 1.6, 4.3, 11.2, 0), (3.7, 1.7, 3.5, 8.6, 1), (-4.7, 1.2, 3.0, 7.4, 1), (1.0, -1.6, 3.3, 6.9, 0),
                                             (-2.9, -1.7, 2.6, 5.7, 1), (5.4, -0.9, 2.2, 5.6, 0), (-6.8, -0.3, 1.7, 4.9, 0), (3.0, -3.6, 1.8, 4.7, 1)]):
            bloco(G, high, x, y, r, h, 31 + k, bool(g))
        return G

    def fraga_larga(high, rng):
        """Banco comprido, como um degrau da serra."""
        G = Geo()
        for k, (x, y, r, h, g) in enumerate([(-6.2, 1.0, 3.7, 6.7, 1), (-1.4, 1.4, 4.0, 8.2, 0), (4.0, 1.2, 4.1, 7.2, 1), (8.4, 0.7, 2.6, 5.7, 0),
                                             (-3.9, -1.6, 2.5, 5.3, 0), (1.3, -1.7, 2.8, 5.4, 1), (6.2, -1.5, 2.2, 4.9, 0), (-9.2, -0.2, 1.8, 4.7, 0)]):
            bloco(G, high, x, y, r, h, 57 + k, bool(g), sy=0.72)
        return G

    def fraga_solta(high, rng):
        """Penedos tombados ao pé da encosta."""
        G = Geo()
        for k, (x, y, r, h, g) in enumerate([(-0.4, 0.5, 2.7, 6.0, 0), (2.5, 0.0, 1.9, 5.0, 1), (-2.9, -0.4, 1.7, 4.8, 0), (0.9, -2.1, 1.3, 4.4, 0), (-1.6, -2.2, 1.0, 4.2, 0)]):
            bloco(G, high, x, y, r, h, 83 + k, bool(g), lean=(0.09, -0.04))
        return G

    o = dict(ext=0.4, ray=0.9, float=True, wobble=0.0, lean=0.0, bevel=0.09, ao_samples=24, cavity=0.7, sat=1.35)
    return [('fraga_alta', fraga_alta, 1024, o), ('fraga_larga', fraga_larga, 1024, o), ('fraga_solta', fraga_solta, 512, o)]
