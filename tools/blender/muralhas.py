"""Muralhas e castelo em módulos, modelados e cozidos no Blender.

Módulos (o jogo junta-os ao longo do contorno das muralhas, a seguir o relevo):
  0 pano    pano de muralha de 4 m com talude, cordão, adarve, parapeito, ameias e seteiras
  1 cubelo  torre redonda com talude, cordão, ameias e seteiras
  2 torre   torre quadrada com balcão de matacães
  3 menagem torre de menagem (inspirada na de Marvão): dois cordões, balcões, janelas, ameias
  4 porta   pano de 6 m com porta em arco quebrado e aduelas de granito

A cantaria é um material procedimental (granito em alvenaria irregular, argamassa, líquenes,
escorrências e sujidade na base) cozido na própria malha: cor × oclusão (com o chão) e mapa de
normais com o relevo das pedras. Coordenadas do Blender: x ao longo, -y para fora, z para cima.

Saída: public/models/forte_<i>.bin, forte_<i>.webp, forte_<i>_s.webp, forte_<i>_n.jpg, fortes.json
Correr: ~/bpyenv/bin/python tools/blender/muralhas.py
"""
import sys, os, math, json, time
sys.path.insert(0, os.path.dirname(__file__))
from common import *
from PIL import Image

SIZE = int(os.environ.get('RAIA_TEX', '1024'))
STONE, DARK = 0, 1
BURY = -4.0   # quanto o módulo entra no chão (declive)
UVB = -1.5    # abaixo disto as faces não ocupam textura


def masonry_mat(name):
    """Granito em alvenaria: Voronoi 3D (pedras), distância à aresta (argamassa), ruídos para
    cor, líquenes e escorrências. Multiplicado pela cor por face ('col')."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree; N = nt.nodes; L = nt.links
    bsdf = N.get('Principled BSDF'); out = N.get('Material Output')
    tc = N.new('ShaderNodeTexCoord')
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.35, 1.35, 2.6)
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    vo = N.new('ShaderNodeTexVoronoi'); vo.feature = 'F1'; vo.inputs['Randomness'].default_value = 0.85
    L.new(mp.outputs['Vector'], vo.inputs['Vector'])
    ve = N.new('ShaderNodeTexVoronoi'); ve.feature = 'DISTANCE_TO_EDGE'; ve.inputs['Randomness'].default_value = 0.85
    L.new(mp.outputs['Vector'], ve.inputs['Vector'])
    # argamassa: 1 nas juntas
    mr = N.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.035; mr.inputs['From Max'].default_value = 0.1
    mr.inputs['To Min'].default_value = 1.0; mr.inputs['To Max'].default_value = 0.0
    L.new(ve.outputs['Distance'], mr.inputs['Value'])
    # cor por pedra: rampa de granitos (cinzento, bege, ocre)
    sep = N.new('ShaderNodeSeparateColor'); L.new(vo.outputs['Color'], sep.inputs['Color'])
    ramp = N.new('ShaderNodeValToRGB'); cr = ramp.color_ramp
    # pedras claras e quentes (bege, rosado, ocre), como pintadas à mão; juntas escuras contornam cada pedra
    cr.elements[0].position = 0.0; cr.elements[0].color = (0.56, 0.5, 0.45, 1)
    cr.elements[1].position = 1.0; cr.elements[1].color = (0.92, 0.86, 0.74, 1)
    e = cr.elements.new(0.4); e.color = (0.8, 0.7, 0.6, 1)
    e = cr.elements.new(0.62); e.color = (0.84, 0.77, 0.63, 1)
    e = cr.elements.new(0.85); e.color = (0.86, 0.72, 0.52, 1)
    L.new(sep.outputs['Red'], ramp.inputs['Fac'])
    # grão fino do granito
    nf = N.new('ShaderNodeTexNoise'); nf.inputs['Scale'].default_value = 60.0; nf.inputs['Detail'].default_value = 4.0
    L.new(tc.outputs['Object'], nf.inputs['Vector'])
    grain = N.new('ShaderNodeMix'); grain.data_type = 'RGBA'; grain.blend_type = 'MULTIPLY'; grain.inputs['Factor'].default_value = 0.18
    L.new(ramp.outputs['Color'], grain.inputs['A']); L.new(nf.outputs['Fac'], grain.inputs['B'])
    # argamassa clara
    mort = N.new('ShaderNodeMix'); mort.data_type = 'RGBA'; mort.blend_type = 'MIX'
    mort.inputs['B'].default_value = (0.3, 0.25, 0.21, 1)
    L.new(mr.outputs['Result'], mort.inputs['Factor']); L.new(grain.outputs['Result'], mort.inputs['A'])
    # líquenes (manchas amarelo-alaranjadas) por ruído
    nl = N.new('ShaderNodeTexNoise'); nl.inputs['Scale'].default_value = 3.5; nl.inputs['Detail'].default_value = 6.0
    L.new(tc.outputs['Object'], nl.inputs['Vector'])
    ml = N.new('ShaderNodeMapRange'); ml.inputs['From Min'].default_value = 0.62; ml.inputs['From Max'].default_value = 0.7
    L.new(nl.outputs['Fac'], ml.inputs['Value'])
    lich = N.new('ShaderNodeMix'); lich.data_type = 'RGBA'; lich.blend_type = 'MIX'
    lich.inputs['B'].default_value = (0.9, 0.68, 0.22, 1)
    ml2 = N.new('ShaderNodeMath'); ml2.operation = 'MULTIPLY'; ml2.inputs[1].default_value = 0.6
    L.new(ml.outputs['Result'], ml2.inputs[0]); L.new(ml2.outputs[0], lich.inputs['Factor'])
    L.new(mort.outputs['Result'], lich.inputs['A'])
    # escorrências: ruído esticado na vertical, mais forte em cima (por baixo das ameias)
    ms = N.new('ShaderNodeMapping'); ms.inputs['Scale'].default_value = (2.5, 2.5, 0.25)
    L.new(tc.outputs['Object'], ms.inputs['Vector'])
    ns = N.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = 2.0; ns.inputs['Detail'].default_value = 3.0
    L.new(ms.outputs['Vector'], ns.inputs['Vector'])
    st = N.new('ShaderNodeMapRange'); st.inputs['From Min'].default_value = 0.45; st.inputs['From Max'].default_value = 0.75
    st.inputs['To Min'].default_value = 1.0; st.inputs['To Max'].default_value = 0.86
    L.new(ns.outputs['Fac'], st.inputs['Value'])
    streak = N.new('ShaderNodeMix'); streak.data_type = 'RGBA'; streak.blend_type = 'MULTIPLY'; streak.inputs['Factor'].default_value = 1.0
    L.new(lich.outputs['Result'], streak.inputs['A'])
    cst = N.new('ShaderNodeCombineColor')
    for k in ('Red', 'Green', 'Blue'): L.new(st.outputs['Result'], cst.inputs[k])
    L.new(cst.outputs['Color'], streak.inputs['B'])
    # sujidade/musgo junto ao chão
    sepz = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sepz.inputs['Vector'])
    gz = N.new('ShaderNodeMapRange'); gz.inputs['From Min'].default_value = 0.0; gz.inputs['From Max'].default_value = 1.4
    gz.inputs['To Min'].default_value = 1.0; gz.inputs['To Max'].default_value = 0.0
    L.new(sepz.outputs['Z'], gz.inputs['Value'])
    dirt = N.new('ShaderNodeMix'); dirt.data_type = 'RGBA'; dirt.blend_type = 'MIX'
    dirt.inputs['B'].default_value = (0.34, 0.42, 0.16, 1)
    gz2 = N.new('ShaderNodeMath'); gz2.operation = 'MULTIPLY'; gz2.inputs[1].default_value = 0.35
    L.new(gz.outputs['Result'], gz2.inputs[0]); L.new(gz2.outputs[0], dirt.inputs['Factor'])
    L.new(streak.outputs['Result'], dirt.inputs['A'])
    # cor por face
    ca = N.new('ShaderNodeVertexColor'); ca.layer_name = 'col'
    fin = N.new('ShaderNodeMix'); fin.data_type = 'RGBA'; fin.blend_type = 'MULTIPLY'; fin.inputs['Factor'].default_value = 1.0
    L.new(dirt.outputs['Result'], fin.inputs['A']); L.new(ca.outputs['Color'], fin.inputs['B'])
    L.new(fin.outputs['Result'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.95
    # relevo: pedras abauladas (altura pela distância à junta), juntas fundas, grão
    pil = N.new('ShaderNodeMapRange'); pil.interpolation_type = 'SMOOTHSTEP'
    pil.inputs['From Min'].default_value = 0.02; pil.inputs['From Max'].default_value = 0.22
    L.new(ve.outputs['Distance'], pil.inputs['Value'])
    hgt = N.new('ShaderNodeMath'); hgt.operation = 'MULTIPLY_ADD'
    L.new(nf.outputs['Fac'], hgt.inputs[0]); hgt.inputs[1].default_value = 0.12
    L.new(pil.outputs['Result'], hgt.inputs[2])
    bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.9; bump.inputs['Distance'].default_value = 0.08
    L.new(hgt.outputs[0], bump.inputs['Height'])
    L.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    L.new(bsdf.outputs[0], out.inputs[0])
    tx = N.new('ShaderNodeTexImage'); N.active = tx
    return m


def dark_mat():
    m = bpy.data.materials.new('escuro')
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.05, 0.05, 0.05, 1)
    tx = m.node_tree.nodes.new('ShaderNodeTexImage'); m.node_tree.nodes.active = tx
    return m


# ---------------------------------------------------------------- geometria

def batter_box(G, cx, cy, w, d, z0, z1, zb, out_b, col=(1, 1, 1), sides=('-y', '+y', '-x', '+x')):
    """Caixa vertical de z0 a z1 com talude: abaixo de zb as faces abrem 'out_b' metros até z0."""
    def ring(z, o):
        return [(cx - w / 2 - o, cy - d / 2 - o, z), (cx + w / 2 + o, cy - d / 2 - o, z), (cx + w / 2 + o, cy + d / 2 + o, z), (cx - w / 2 - o, cy + d / 2 + o, z)]
    for (za, oa), (zc, oc) in (((z0, out_b), (UVB, out_b * (zb - UVB) / (zb - z0))), ((UVB, out_b * (zb - UVB) / (zb - z0)), (zb, 0.0)), ((zb, 0.0), (z1, 0.0))):
        A, B = ring(za, oa), ring(zc, oc)
        for k, nm in enumerate(('-y', '+x', '+y', '-x')):
            if nm not in sides: continue
            q = [A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k]]
            outv = {'-y': (0, -1, 0), '+x': (1, 0, 0), '+y': (0, 1, 0), '-x': (-1, 0, 0)}[nm]
            G.quad_out(q, outv, STONE, col)


def merlon_row(G, x0, x1, y0, y1, zb, zt, step=2.0, w=1.2, slits=True, axis='x'):
    """Ameias entre x0 e x1 (ou ao longo de y), com seteira escura na face de fora."""
    n = max(1, round((x1 - x0) / step))
    for i in range(n):
        c = x0 + (i + 0.5) * (x1 - x0) / n
        if axis == 'x':
            G.box((c, (y0 + y1) / 2, (zb + zt) / 2), (w, abs(y1 - y0), zt - zb), STONE, skip=('-z',))
            if slits:
                yo = min(y0, y1) - 0.012
                G.quad_out([(c - 0.06, yo, zb + 0.15), (c + 0.06, yo, zb + 0.15), (c + 0.06, yo, zt - 0.25), (c - 0.06, yo, zt - 0.25)], (0, -1, 0), DARK, (0.08, 0.08, 0.08))


def cordao(G, pts_out, z, out=0.18, h=0.22):
    """Cordão (moldura horizontal saliente) ao longo de um polígono fechado ou aberto de pontos (x, y, normal)."""
    for (x0, y0, n0), (x1, y1, n1) in zip(pts_out[:-1], pts_out[1:]):
        nx, ny = n0
        a = (x0, y0, z - h / 2); b = (x1, y1, z - h / 2)
        a2 = (x0 + nx * out, y0 + ny * out, z - h / 2); b2 = (x1 + nx * out, y1 + ny * out, z - h / 2)
        a3 = (x0 + nx * out, y0 + ny * out, z + h / 2); b3 = (x1 + nx * out, y1 + ny * out, z + h / 2)
        a4 = (x0, y0, z + h / 2); b4 = (x1, y1, z + h / 2)
        G.quad_out([a, b, b2, a2], (0, 0, -1), STONE, (0.92, 0.92, 0.92))
        G.quad_out([a2, b2, b3, a3], (nx, ny, 0), STONE, (1.08, 1.08, 1.06))
        G.quad_out([a3, b3, b4, a4], (0, 0, 1), STONE, (1.08, 1.08, 1.06))


def pano(L=4.0, T=2.4, walk=6.8):
    G = Geo()
    yo, yi = -T / 2, T / 2
    # face de fora com talude, face de dentro vertical (sem topos: os panos encostam uns aos outros)
    for (za, ya), (zc, yc) in (((BURY, yo - 0.8), (UVB, yo - 0.8 * (1.2 - UVB) / (1.2 - BURY))), ((UVB, yo - 0.8 * (1.2 - UVB) / (1.2 - BURY)), (1.2, yo)), ((1.2, yo), (walk + 1.0, yo))):
        G.quad_out([(-L / 2, ya, za), (L / 2, ya, za), (L / 2, yc, zc), (-L / 2, yc, zc)], (0, -1, 0.2), STONE)
    for za, zc in ((BURY, UVB), (UVB, walk)):
        G.quad_out([(-L / 2, yi, za), (L / 2, yi, za), (L / 2, yi, zc), (-L / 2, yi, zc)], (0, 1, 0), STONE)
    # adarve (caminho de ronda) e parapeito
    yp = yo + 0.7
    G.quad_out([(-L / 2, yp, walk), (L / 2, yp, walk), (L / 2, yi, walk), (-L / 2, yi, walk)], (0, 0, 1), STONE, (0.95, 0.93, 0.9))
    G.quad_out([(-L / 2, yp, walk), (L / 2, yp, walk), (L / 2, yp, walk + 1.0), (-L / 2, yp, walk + 1.0)], (0, 1, 0), STONE)
    G.quad_out([(-L / 2, yo, walk + 1.0), (L / 2, yo, walk + 1.0), (L / 2, yp, walk + 1.0), (-L / 2, yp, walk + 1.0)], (0, 0, 1), STONE, (1.05, 1.05, 1.03))
    merlon_row(G, -L / 2, L / 2, yo, yp, walk + 1.0, walk + 2.15)
    cordao(G, [(-L / 2, yo, (0, -1)), (L / 2, yo, (0, -1))], walk - 0.3)
    return G


def porta(L=6.0, T=2.4, walk=6.8, aw=3.4, ah=4.9):
    """Pano com porta em arco quebrado: pilares, tímpano por tiras verticais, túnel e aduelas."""
    G = Geo()
    yo, yi = -T / 2, T / 2
    n = 12
    # arco quebrado: dois arcos de raio r = 0,8 × largura, com centros na linha de nascença
    r = aw * 0.8
    spring = ah - math.sqrt(r * r - (r - aw / 2) ** 2)
    pts = []
    for k in range(n + 1):
        x = -aw / 2 + aw * k / n
        cxa = -aw / 2 + r if x <= 0 else aw / 2 - r
        pts.append((x, spring + math.sqrt(max(0.0, r * r - (x - cxa) ** 2))))
    top = walk + 1.0
    for y, outv in ((yo, (0, -1, 0)), (yi, (0, 1, 0))):
        zt = top if y == yo else walk
        # pilares
        for xa, xb in ((-L / 2, -aw / 2), (aw / 2, L / 2)):
            for za, zc in ((BURY, UVB), (UVB, zt)):
                G.quad_out([(xa, y, za), (xb, y, za), (xb, y, zc), (xa, y, zc)], outv, STONE)
        # tímpano: tiras verticais entre o arco e o topo
        for (x0, z0), (x1, z1) in zip(pts[:-1], pts[1:]):
            G.quad_out([(x0, y, z0), (x1, y, z1), (x1, y, zt), (x0, y, zt)], outv, STONE)
    # túnel: ombreiras e intradorso
    for x, outv in ((-aw / 2, (1, 0, 0)), (aw / 2, (-1, 0, 0))):
        G.quad_out([(x, yo, 0), (x, yi, 0), (x, yi, spring), (x, yo, spring)], outv, STONE, (0.9, 0.9, 0.88))
    for (x0, z0), (x1, z1) in zip(pts[:-1], pts[1:]):
        mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
        G.quad_out([(x0, yo, z0), (x1, yo, z1), (x1, yi, z1), (x0, yi, z0)], (-mx, 0, -(mz - spring) - 0.01), STONE, (0.82, 0.82, 0.8))
    # chão do túnel (lajeado)
    G.quad_out([(-aw / 2, yo - 0.5, 0.02), (aw / 2, yo - 0.5, 0.02), (aw / 2, yi + 0.5, 0.02), (-aw / 2, yi + 0.5, 0.02)], (0, 0, 1), STONE, (0.8, 0.78, 0.74))
    # aduelas: anel de granito claro saliente à volta do arco (face de fora)
    ring = 0.55
    ya = yo - 0.06
    for (x0, z0), (x1, z1) in zip(pts[:-1], pts[1:]):
        def offs(x, z):
            dx, dz = x, (z - spring) + 0.4
            l = math.hypot(dx, dz) or 1
            return x + dx / l * ring, z + dz / l * ring
        o0, o1 = offs(x0, z0), offs(x1, z1)
        G.quad_out([(x0, ya, z0), (x1, ya, z1), (o1[0], ya, o1[1]), (o0[0], ya, o0[1])], (0, -1, 0), STONE, (1.22, 1.2, 1.14))
    for x in (-aw / 2, aw / 2):
        s = -1 if x < 0 else 1
        G.quad_out([(x, ya, 0), (x + s * ring, ya, 0), (x + s * ring, ya, spring), (x, ya, spring)], (0, -1, 0), STONE, (1.22, 1.2, 1.14))
    # adarve, parapeito e ameias por cima
    yp = yo + 0.7
    G.quad_out([(-L / 2, yp, walk), (L / 2, yp, walk), (L / 2, yi, walk), (-L / 2, yi, walk)], (0, 0, 1), STONE, (0.95, 0.93, 0.9))
    G.quad_out([(-L / 2, yp, walk), (L / 2, yp, walk), (L / 2, yp, top), (-L / 2, yp, top)], (0, 1, 0), STONE)
    G.quad_out([(-L / 2, yo, top), (L / 2, yo, top), (L / 2, yp, top), (-L / 2, yp, top)], (0, 0, 1), STONE, (1.05, 1.05, 1.03))
    merlon_row(G, -L / 2, L / 2, yo, yp, top, top + 1.15)
    cordao(G, [(-L / 2, yo, (0, -1)), (L / 2, yo, (0, -1))], walk - 0.3)
    return G


def cubelo(D=6.5, H=10.5, n=16):
    G = Geo()
    R = D / 2
    def ring(z, r):
        return [(math.cos(2 * math.pi * k / n) * r, math.sin(2 * math.pi * k / n) * r, z) for k in range(n)]
    zb = 1.6
    rings = [(BURY, R + 0.9), (UVB, R + 0.9 * (zb - UVB) / (zb - BURY)), (zb, R), (H, R)]
    for (za, ra), (zc, rc) in zip(rings[:-1], rings[1:]):
        A, B = ring(za, ra), ring(zc, rc)
        for k in range(n):
            a = 2 * math.pi * (k + 0.5) / n
            G.quad_out([A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], (math.cos(a), math.sin(a), 0.1), STONE)
    # topo (adarve) e parapeito
    Ri = R - 0.7
    A, B = ring(H, R), ring(H, Ri)
    for k in range(n):
        G.quad_out([A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], (0, 0, 1), STONE, (1.05, 1.05, 1.03))
    A, B = ring(H - 1.0, Ri), ring(H, Ri)
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        G.quad_out([A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], (-math.cos(a), -math.sin(a), 0), STONE)
    C = ring(H - 1.0, 0)
    for k in range(n):
        G.quad_out([ring(H - 1.0, Ri)[k], ring(H - 1.0, Ri)[(k + 1) % n], C[0]], (0, 0, 1), STONE, (0.95, 0.93, 0.9))
    # ameias e seteiras
    m = 8
    for k in range(m):
        a = 2 * math.pi * (k + 0.25) / m
        cxm, cym = math.cos(a) * (R - 0.35), math.sin(a) * (R - 0.35)
        G.box((cxm, cym, H + 0.6), (0.7, 1.25, 1.2), STONE, rz=a, skip=('-z',))
        o = R + 0.012
        t = (-math.sin(a), math.cos(a))
        G.quad_out([(math.cos(a) * o - t[0] * 0.06, math.sin(a) * o - t[1] * 0.06, H + 0.15), (math.cos(a) * o + t[0] * 0.06, math.sin(a) * o + t[1] * 0.06, H + 0.15),
                    (math.cos(a) * o + t[0] * 0.06, math.sin(a) * o + t[1] * 0.06, H + 0.95), (math.cos(a) * o - t[0] * 0.06, math.sin(a) * o - t[1] * 0.06, H + 0.95)],
                   (math.cos(a), math.sin(a), 0), DARK, (0.08, 0.08, 0.08))
    for a in (-math.pi / 2 + 0.5, -math.pi / 2 - 0.9):
        o = R + 0.012; t = (-math.sin(a), math.cos(a))
        G.quad_out([(math.cos(a) * o - t[0] * 0.08, math.sin(a) * o - t[1] * 0.08, 4.0), (math.cos(a) * o + t[0] * 0.08, math.sin(a) * o + t[1] * 0.08, 4.0),
                    (math.cos(a) * o + t[0] * 0.08, math.sin(a) * o + t[1] * 0.08, 5.3), (math.cos(a) * o - t[0] * 0.08, math.sin(a) * o - t[1] * 0.08, 5.3)],
                   (math.cos(a), math.sin(a), 0), DARK, (0.08, 0.08, 0.08))
    ptsc = [(math.cos(2 * math.pi * k / n) * R, math.sin(2 * math.pi * k / n) * R, (math.cos(2 * math.pi * k / n), math.sin(2 * math.pi * k / n))) for k in range(n + 1)]
    cordao(G, ptsc, H - 1.4)
    return G


def square_tower(W=6.5, H=12.0, balcony=True, cords=(None,), windows=0, merl=2.1):
    G = Geo()
    batter_box(G, 0, 0, W, W, BURY, H, 1.8, 0.8)
    # topo: adarve e parapeito
    t = 0.7
    G.quad_out([(-W / 2 + t, -W / 2 + t, H - 1.0), (W / 2 - t, -W / 2 + t, H - 1.0), (W / 2 - t, W / 2 - t, H - 1.0), (-W / 2 + t, W / 2 - t, H - 1.0)], (0, 0, 1), STONE, (0.95, 0.93, 0.9))
    for (a, b, nrm) in (((-1, -1), (1, -1), (0, 1)), ((1, -1), (1, 1), (-1, 0)), ((1, 1), (-1, 1), (0, -1)), ((-1, 1), (-1, -1), (1, 0))):
        p0 = (a[0] * (W / 2 - t), a[1] * (W / 2 - t)); p1 = (b[0] * (W / 2 - t), b[1] * (W / 2 - t))
        G.quad_out([(p0[0], p0[1], H - 1.0), (p1[0], p1[1], H - 1.0), (p1[0], p1[1], H), (p0[0], p0[1], H)], (nrm[0], nrm[1], 0), STONE)
    for (a, b) in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
        o0 = (a[0] * W / 2, a[1] * W / 2); o1 = (b[0] * W / 2, b[1] * W / 2)
        i0 = (a[0] * (W / 2 - t), a[1] * (W / 2 - t)); i1 = (b[0] * (W / 2 - t), b[1] * (W / 2 - t))
        G.quad_out([(o0[0], o0[1], H), (o1[0], o1[1], H), (i1[0], i1[1], H), (i0[0], i0[1], H)], (0, 0, 1), STONE, (1.05, 1.05, 1.03))
    # ameias nas quatro faces, com seteira
    for side in range(4):
        R = Matrix.Rotation(side * math.pi / 2, 3, 'Z')
        n = max(2, round(W / merl))
        for i in range(n):
            c = -W / 2 + (i + 0.5) * W / n
            p = R @ Vector((c, -W / 2 + t / 2, H + 0.6))
            G.box(tuple(p), (1.15 if side % 2 == 0 else t, t if side % 2 == 0 else 1.15, 1.2), STONE, skip=('-z',))
            q = [R @ Vector((c - 0.06, -W / 2 - 0.012, H + 0.15)), R @ Vector((c + 0.06, -W / 2 - 0.012, H + 0.15)), R @ Vector((c + 0.06, -W / 2 - 0.012, H + 0.95)), R @ Vector((c - 0.06, -W / 2 - 0.012, H + 0.95))]
            G.quad_out([tuple(v) for v in q], tuple(R @ Vector((0, -1, 0))), DARK, (0.08, 0.08, 0.08))
        # seteiras e janelas ao longo da torre
        for k in range(windows):
            z = 3.5 + k * (H - 6) / max(1, windows - 1) if windows > 1 else H * 0.5
            wide = k == windows - 1 and windows > 2
            hw, hh = (0.35, 0.8) if wide else (0.08, 0.65)
            q = [R @ Vector((-hw, -W / 2 - 0.012, z - hh)), R @ Vector((hw, -W / 2 - 0.012, z - hh)), R @ Vector((hw, -W / 2 - 0.012, z + hh)), R @ Vector((-hw, -W / 2 - 0.012, z + hh))]
            G.quad_out([tuple(v) for v in q], tuple(R @ Vector((0, -1, 0))), DARK, (0.08, 0.08, 0.08))
    for z in cords:
        if z is None: continue
        for side in range(4):
            R = Matrix.Rotation(side * math.pi / 2, 3, 'Z')
            a = R @ Vector((-W / 2 - 0.18, -W / 2, 0)); b = R @ Vector((W / 2 + 0.18, -W / 2, 0)); nrm = R @ Vector((0, -1, 0))
            cordao(G, [(a.x, a.y, (nrm.x, nrm.y)), (b.x, b.y, (nrm.x, nrm.y))], z)
    if balcony:
        # balcão com matacães na face de fora (-y): caixa saliente sobre três mísulas
        bw, bd, bz = 2.6, 0.75, H - 2.6
        for side in ([0] if balcony is True else balcony):
            R = Matrix.Rotation(side * math.pi / 2, 3, 'Z')
            c = R @ Vector((0, -W / 2 - bd / 2, bz + 0.9))
            G.box(tuple(c), (bw, bd, 1.8) if side % 2 == 0 else (bd, bw, 1.8), STONE)
            for k in (-1, 0, 1):
                m = R @ Vector((k * (bw / 2 - 0.25), -W / 2 - 0.3, bz - 0.35))
                G.box(tuple(m), (0.35, 0.6, 0.7) if side % 2 == 0 else (0.6, 0.35, 0.7), STONE, (0.95, 0.95, 0.93))
            s = R @ Vector((0, -W / 2 - bd - 0.012, bz + 1.0))
            nrm = R @ Vector((0, -1, 0)); tng = R @ Vector((1, 0, 0))
            q = [s - tng * 0.07 + Vector((0, 0, -0.45)), s + tng * 0.07 + Vector((0, 0, -0.45)), s + tng * 0.07 + Vector((0, 0, 0.45)), s - tng * 0.07 + Vector((0, 0, 0.45))]
            G.quad_out([tuple(v) for v in q], tuple(nrm), DARK, (0.08, 0.08, 0.08))
    return G


MODULES = [
    ('pano', lambda: pano(), dict(L=4.0, T=2.4, walk=6.8)),
    ('cubelo', lambda: cubelo(), dict(D=6.5, H=10.5)),
    ('torre', lambda: square_tower(6.5, 12.0, True, (8.6,), 2), dict(W=6.5, H=12.0)),
    ('menagem', lambda: square_tower(11.0, 22.0, [0, 2], (9.0, 17.5), 3, 2.2), dict(W=11.0, H=22.0)),
    ('porta', lambda: porta(), dict(L=6.0, T=2.4, walk=6.8)),
]


def bake_self(ob, kind, img, samples=1, pass_filter=None):
    sc = bpy.context.scene
    sc.cycles.samples = samples
    for m in ob.data.materials:
        m.node_tree.nodes.active.image = img
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    kw = dict(type=kind, use_selected_to_active=False, margin=6)
    if pass_filter: kw['pass_filter'] = pass_filter
    undo = bevel_on(ob, STYLE['bevel']) if kind == 'NORMAL' and STYLE['bevel'] > 0 else None
    bpy.ops.object.bake(**kw)
    if undo: undo()


def make(i, name, fn, size):
    reset()
    STYLE.update(wobble=0.0, lean=0.0, bevel=0.06)
    ob = fn().build(name, [masonry_mat('cantaria'), dark_mat()])
    # chão para a oclusão junto à base
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    unwrap(ob, 0.004, hidden=lambda c, n: c.z < UVB + 1e-3,
           boost=lambda c, n, mat: 0.6 if n.z > 0.5 and c.z < 2 else 1.0)
    col = new_image('cor', size); ao = new_image('ao', size, True); nm = new_image('nor', size, True)
    bake_self(ob, 'DIFFUSE', col, pass_filter={'COLOR'})
    bake_self(ob, 'AO', ao, samples=32)
    bake_self(ob, 'NORMAL', nm, samples=4)
    c = pixels(col)[::-1, :, :3]; a = pixels(ao)[::-1, :, 0]; n = pixels(nm)[::-1, :, :3]
    rgb = stylize(c, a, n, sat=1.2)
    # Alfa 1: toda a cantaria leva o tom de cada terra (granito dourado, xisto, taipa), dado por instância.
    rgba = np.dstack([np.clip(rgb, 0, 1), np.ones(a.shape, np.float32)])
    return ob, rgba, np.clip(n, 0, 1)


def main():
    only = os.environ.get('RAIA_ONLY')
    info = []
    for i, (name, fn, dims) in enumerate(MODULES):
        if only is not None and str(i) not in only.split(','):
            continue
        t0 = time.time()
        ob, rgba, n = make(i, name, fn, SIZE)
        im = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8))
        im.save(os.path.join(OUT, f'forte_{i}.webp'), quality=88, method=5, exact=True)
        im.resize((SIZE // 2, SIZE // 2), Image.LANCZOS).save(os.path.join(OUT, f'forte_{i}_s.webp'), quality=85, method=5, exact=True)
        Image.fromarray((n * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, f'forte_{i}_n.jpg'), quality=72)
        tris = export_mesh(ob, os.path.join(OUT, f'forte_{i}.bin'))
        info.append(dict(i=i, name=name, tris=tris, **dims))
        print(f'{name}: {tris} triângulos, {time.time() - t0:.1f} s', flush=True)
    if only is None:
        json.dump(info, open(os.path.join(OUT, 'fortes.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
