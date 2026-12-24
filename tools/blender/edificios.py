"""Igreja, cisterna e edifícios do jogador, modelados e 'cozidos' no Blender.

Cada modelo é feito duas vezes pela mesma função: com alto pormenor (telha de canudo uma a uma,
tábuas, toros, pranchas de cortiça, espigas de trigo, cantaria procedimental) e leve (a malha do
jogo). Do alto para o leve cozem-se a cor, a oclusão de ambiente e o relevo; as partes pintadas
(barras e molduras, material TRIM) vão para o alfa como máscara de tinta, como nas casas.

Saída: public/models/edif_<i>.bin, edif_<i>.webp, edif_<i>_s.webp, edif_<i>_n.jpg e
public/models/edificios.json (nome, triângulos, saída do fumo e eixo das velas, em coordenadas do jogo).
Correr: ~/bpyenv/bin/python tools/blender/edificios.py   (RAIA_ONLY=igreja,moinho para alguns)
"""
import sys, os, math, json, random, time
sys.path.insert(0, os.path.dirname(__file__))
from common import *
from geo2 import *
from PIL import Image
from mathutils import noise as mnoise
import casas, muralhas

SIZE = int(os.environ.get('RAIA_TEX', '1024'))


# ------------------------------------------------------------------ materiais

def vcol_mat(name, noise_scale=0.0, noise_amt=0.0, bump=0.0, bump_scale=10.0):
    """Cor por face × ruído suave, com relevo de ruído."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree; N = nt.nodes; L = nt.links
    bsdf = N.get('Principled BSDF')
    ca = N.new('ShaderNodeVertexColor'); ca.layer_name = 'col'
    tc = N.new('ShaderNodeTexCoord')
    col = ca.outputs['Color']
    if noise_amt > 0:
        nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = noise_scale; nz.inputs['Detail'].default_value = 6.0
        L.new(tc.outputs['Object'], nz.inputs['Vector'])
        mr = N.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.3; mr.inputs['From Max'].default_value = 0.7
        mr.inputs['To Min'].default_value = 1 - noise_amt; mr.inputs['To Max'].default_value = 1 + noise_amt * 0.6
        L.new(nz.outputs['Fac'], mr.inputs['Value'])
        cc = N.new('ShaderNodeCombineColor')
        for k in ('Red', 'Green', 'Blue'): L.new(mr.outputs['Result'], cc.inputs[k])
        mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1.0
        L.new(col, mix.inputs['A']); L.new(cc.outputs['Color'], mix.inputs['B'])
        col = mix.outputs['Result']
    L.new(col, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    if bump > 0:
        nb = N.new('ShaderNodeTexNoise'); nb.inputs['Scale'].default_value = bump_scale; nb.inputs['Detail'].default_value = 8.0
        L.new(tc.outputs['Object'], nb.inputs['Vector'])
        bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.03
        L.new(nb.outputs['Fac'], bp.inputs['Height']); L.new(bp.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def rock_mat():
    """Granito em penedo (sem juntas): manchas, grão escuro, líquenes e relevo."""
    m = bpy.data.materials.new('penedo')
    nt = m.node_tree; N = nt.nodes; L = nt.links
    bsdf = N.get('Principled BSDF')
    tc = N.new('ShaderNodeTexCoord')
    n1 = N.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 0.9; n1.inputs['Detail'].default_value = 8.0
    L.new(tc.outputs['Object'], n1.inputs['Vector'])
    ramp = N.new('ShaderNodeValToRGB'); cr = ramp.color_ramp
    cr.elements[0].position = 0.3; cr.elements[0].color = (0.3, 0.29, 0.27, 1)
    cr.elements[1].position = 0.7; cr.elements[1].color = (0.58, 0.55, 0.5, 1)
    L.new(n1.outputs['Fac'], ramp.inputs['Fac'])
    sp = N.new('ShaderNodeTexNoise'); sp.inputs['Scale'].default_value = 55.0; sp.inputs['Detail'].default_value = 2.0
    L.new(tc.outputs['Object'], sp.inputs['Vector'])
    spm = N.new('ShaderNodeMapRange'); spm.inputs['From Min'].default_value = 0.56; spm.inputs['From Max'].default_value = 0.64
    spm.inputs['To Min'].default_value = 0.0; spm.inputs['To Max'].default_value = 0.45
    L.new(sp.outputs['Fac'], spm.inputs['Value'])
    speck = N.new('ShaderNodeMix'); speck.data_type = 'RGBA'; speck.blend_type = 'MIX'
    speck.inputs['B'].default_value = (0.14, 0.14, 0.14, 1)
    L.new(spm.outputs['Result'], speck.inputs['Factor']); L.new(ramp.outputs['Color'], speck.inputs['A'])
    nl = N.new('ShaderNodeTexNoise'); nl.inputs['Scale'].default_value = 2.4; nl.inputs['Detail'].default_value = 6.0
    L.new(tc.outputs['Object'], nl.inputs['Vector'])
    ml = N.new('ShaderNodeMapRange'); ml.inputs['From Min'].default_value = 0.6; ml.inputs['From Max'].default_value = 0.68
    ml.inputs['To Max'].default_value = 0.6
    L.new(nl.outputs['Fac'], ml.inputs['Value'])
    lich = N.new('ShaderNodeMix'); lich.data_type = 'RGBA'; lich.blend_type = 'MIX'
    lich.inputs['B'].default_value = (0.78, 0.66, 0.36, 1)
    L.new(ml.outputs['Result'], lich.inputs['Factor']); L.new(speck.outputs['Result'], lich.inputs['A'])
    ca = N.new('ShaderNodeVertexColor'); ca.layer_name = 'col'
    fin = N.new('ShaderNodeMix'); fin.data_type = 'RGBA'; fin.blend_type = 'MULTIPLY'; fin.inputs['Factor'].default_value = 1.0
    L.new(lich.outputs['Result'], fin.inputs['A']); L.new(ca.outputs['Color'], fin.inputs['B'])
    L.new(fin.outputs['Result'], bsdf.inputs['Base Color'])
    nb = N.new('ShaderNodeTexNoise'); nb.inputs['Scale'].default_value = 1.8; nb.inputs['Detail'].default_value = 10.0; nb.inputs['Roughness'].default_value = 0.62
    L.new(tc.outputs['Object'], nb.inputs['Vector'])
    bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.85; bp.inputs['Distance'].default_value = 0.12
    L.new(nb.outputs['Fac'], bp.inputs['Height']); L.new(bp.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def mats_high():
    ms = casas.mats_high()
    ms.append(muralhas.masonry_mat('cantaria'))
    ms.append(vcol_mat('pano', 40.0, 0.07, 0.12, 160.0))
    ms.append(rock_mat())
    ms.append(vcol_mat('rugoso', 5.0, 0.22, 0.45, 22.0))
    ms.append(vcol_mat('metal', 9.0, 0.14, 0.15, 30.0))
    assert len(ms) == NMAT
    return ms


def flat_mat(white):
    m = bpy.data.materials.new('mascara')
    b = m.node_tree.nodes.get('Principled BSDF')
    v = 1.0 if white else 0.0
    b.inputs['Base Color'].default_value = (v, v, v, 1)
    return m


# ------------------------------------------------------------------ igreja

def buttress(G, x, w, depth, z_top, z_wall, mat=CAL, cap=GRANITE):
    """Contraforte encostado a uma parede em y = 0 (sai para -y), com topo inclinado de cantaria."""
    y = -depth
    vquad(G, (x - w / 2, y), (x + w / 2, y), -2.0, z_top, (0, -1, 0), mat)
    for s in (-1, 1):
        xs = x + s * w / 2
        G.quad_out([(xs, y, -2.0), (xs, 0, -2.0), (xs, 0, 0), (xs, y, 0)], (s, 0, 0), mat)
        G.quad_out([(xs, y, 0), (xs, 0, 0), (xs, 0, z_wall), (xs, y, z_top)], (s, 0, 0), mat)
    G.quad_out([(x - w / 2, y, z_top), (x + w / 2, y, z_top), (x + w / 2, 0, z_wall), (x - w / 2, 0, z_wall)], (0, -(z_wall - z_top), depth), cap, (1.08, 1.06, 1.0))


def pinnacle(G, x, y, z, s=0.6, mat=CAL, col=(1, 1, 1)):
    G.box((x, y, z + s * 0.4), (s, s, s * 0.8), mat, col, skip=('-z',))
    tube(G, (x, y, z + s * 0.8), (x, y, z + s * 2.6), s * 0.42, 8, mat, col, r1=0.0)
    ellipsoid(G, (x, y, z + s * 2.6), s * 0.14, s * 0.14, s * 0.14, mat, col, 6, 3)


def bell(G, c):
    x, y, z = c
    prof = [(0.0, 0.0), (0.42, 0.0), (0.4, 0.07), (0.3, 0.3), (0.25, 0.58), (0.14, 0.68), (0.0, 0.7)]
    cols = [(0.08, 0.07, 0.06)] + [(0.5, 0.37, 0.2)] * 5
    lathe(G, (x, y, z), prof, 12, METAL, cols=cols)


def igreja(high, rng):
    """Igreja matriz alentejana: nave caiada com contrafortes, cunhais e cornija de granito, portal ogival
    com arquivoltas, óculo, capela-mor mais baixa e torre sineira com coruchéu e pináculos."""
    G = Geo()
    W, D, H, RH = 22.0, 10.0, 9.0, 3.0
    win = lambda x: dict(x=x, w=1.0, sill=4.8, spring=7.0, kind='round', depth=0.7)
    for side in (-1, 1):
        sub = Geo()
        xs = [-7.0, -2.0, 3.0] if side == -1 else [-7.0, -2.0, 3.0, 8.0]
        lx = [x if side == -1 else -x for x in xs]
        wall(sub, -W / 2, W / 2, -2.0, H, [win(x) for x in lx], 0.7, CAL)
        for x in lx:
            archivolt(sub, x, 1.0, 7.0, 'round', 1, y0=-0.04, step=0.2, proud=0.0, z0=4.8)
            sub.box((x, -0.08, 4.72), (1.6, 0.16, 0.16), GRANITE, (1.1, 1.08, 1.02), skip=('+y',))
            if high:  # vidraça de chumbo: grade fina
                for k in (-1, 0, 1):
                    sub.box((x + k * 0.25, 0.64, 5.9), (0.03, 0.03, 2.2), METAL, IRON)
        for bx in ([-4.5, 0.5] if side == -1 else [-4.5, 0.5, 5.5]):
            buttress(sub, bx if side == -1 else -bx, 1.0, 1.2, 6.0, 7.0)
        merge(G, sub, 0, side * D / 2, 0, 0 if side == -1 else math.pi)
    # Fachada principal (+x): portal ogival com três arquivoltas e colunelos, óculo por cima.
    sub = Geo()
    wall(sub, -D / 2, D / 2, -2.0, H, [dict(x=0.0, w=2.6, spring=3.7, kind='pointed', depth=0.9, sill=0.2, back=WOOD, back_col=(0.36, 0.22, 0.13))], 0.9, CAL)
    sub.quad_out([(-D / 2, 0, H), (D / 2, 0, H), (0, 0, H + RH - 0.15)], (0, -1, 0), CAL)
    archivolt(sub, 0.0, 2.6, 3.7, 'pointed', 3, y0=-0.05, step=0.24, proud=0.06, z0=0.2)
    door_leaf(sub, 0.0, 2.6, 3.7, 0.899, high, (0.36, 0.22, 0.13), studs=True)
    if high:
        for s in (-1, 1):
            for k in range(3):
                xx = s * (1.3 + 0.12 + k * 0.24); yy = -0.11 - k * 0.06
                tube(sub, (xx, yy, 0.35), (xx, yy, 3.55), 0.085, 8, GRANITE, (1.12, 1.1, 1.04))
                sub.box((xx, yy, 3.62), (0.26, 0.26, 0.16), GRANITE, (1.12, 1.1, 1.04))
                sub.box((xx, yy, 0.3), (0.24, 0.24, 0.2), GRANITE, (1.12, 1.1, 1.04))
    tube(sub, (0, 0.0, 7.5), (0, -0.12, 7.5), 0.95, 18, GRANITE, (1.1, 1.08, 1.02), smooth=False)
    tube(sub, (0, -0.12, 7.5), (0, -0.14, 7.5), 0.62, 18, DARK, BLACK, smooth=False)
    if high:
        for k in range(6):
            a = k * math.pi / 6
            box_rot(sub, (0, -0.15, 7.5), (1.22, 0.04, 0.07), GRANITE, (1.1, 1.08, 1.02), ry=a)
        tube(sub, (0, -0.14, 7.5), (0, -0.18, 7.5), 0.16, 10, GRANITE, (1.1, 1.08, 1.02), smooth=False)
    for s in (-1, 1):  # embasamento de granito dos lados do portal
        x0, x1 = (-D / 2, -2.1) if s < 0 else (2.1, D / 2)
        sub.box(((x0 + x1) / 2, -0.04, 0.25), (x1 - x0, 0.08, 0.7), GRANITE, (1.0, 0.98, 0.94), skip=('+y',))
    merge(G, sub, W / 2, 0, 0, math.pi / 2)
    # Empena de trás (escondida em baixo pela capela-mor)
    sub = Geo()
    wall(sub, -D / 2, D / 2, -2.0, H, [], 0.5, CAL)
    sub.quad_out([(-D / 2, 0, H), (D / 2, 0, H), (0, 0, H + RH - 0.15)], (0, -1, 0), CAL)
    merge(G, sub, -W / 2, 0, 0, -math.pi / 2)
    # Cunhais, embasamento e cornija de granito
    for sx in (-1, 1):
        for sy in (-1, 1):
            G.box((sx * (W / 2 - 0.34), sy * (D / 2 - 0.34), (H - 0.45 - 1.0) / 2), (0.8, 0.8, H - 0.45 + 1.0), GRANITE, (1.04, 1.02, 0.98), skip=('-z', '+z'))
    for sy in (-1, 1):
        G.box((0, sy * (D / 2 + 0.04), 0.25), (W, 0.08, 0.7), GRANITE, (1.0, 0.98, 0.94), skip=('-z',))
    band(G, 0, 0, W + 0.5, D + 0.5, H - 0.45, H, GRANITE, (1.06, 1.04, 1.0), inner=0.25, top=False)
    gable_roof(G, 0, 0, W + 0.5, D + 0.5, H, RH, high, rng, og=0.2, oe=0.35)
    # Cruz de pedra e pináculos na fachada
    G.box((W / 2 + 0.05, 0, H + RH + 0.85), (0.24, 0.24, 1.5), GRANITE, (1.1, 1.08, 1.02))
    G.box((W / 2 + 0.05, 0, H + RH + 1.15), (0.24, 0.85, 0.24), GRANITE, (1.1, 1.08, 1.02))
    for sy in (-1, 1):
        pinnacle(G, W / 2 - 0.34, sy * (D / 2 - 0.34), H, 0.7, GRANITE, (1.08, 1.06, 1.0))
    # Degraus do adro
    G.box((W / 2 + 0.45, 0, 0.1), (0.9, 4.4, 0.2), GRANITE, (1.06, 1.04, 0.98), skip=('-z',))
    G.box((W / 2 + 1.15, 0, 0.05), (0.5, 5.0, 0.1), GRANITE, (1.06, 1.04, 0.98), skip=('-z',))
    # Capela-mor: mais baixa e estreita, atrás
    cw, cd, ch = 6.5, 7.0, 7.0
    ccx = -W / 2 - cw / 2
    for side in (-1, 1):
        sub = Geo()
        wall(sub, -cw / 2, cw / 2, -2.0, ch, [dict(x=0.0, w=0.8, sill=3.6, spring=5.2, kind='round', depth=0.6)], 0.6, CAL)
        archivolt(sub, 0.0, 0.8, 5.2, 'round', 1, y0=-0.04, step=0.18, proud=0.0, z0=3.6)
        merge(G, sub, ccx, side * cd / 2, 0, 0 if side == -1 else math.pi)
    sub = Geo()
    wall(sub, -cd / 2, cd / 2, -2.0, ch, [], 0.5, CAL)
    sub.quad_out([(-cd / 2, 0, ch), (cd / 2, 0, ch), (0, 0, ch + 2.3 - 0.15)], (0, -1, 0), CAL)
    merge(G, sub, -W / 2 - cw, 0, 0, -math.pi / 2)
    for sy in (-1, 1):
        G.box((-W / 2 - cw + 0.34, sy * (cd / 2 - 0.34), (ch - 0.4 - 1.0) / 2), (0.8, 0.8, ch - 0.4 + 1.0), GRANITE, (1.04, 1.02, 0.98), skip=('-z', '+z'))
    band(G, ccx - 0.25, 0, cw + 0.5, cd + 0.5, ch - 0.4, ch, GRANITE, (1.06, 1.04, 1.0), inner=0.25, top=False)
    gable_roof(G, ccx - 0.1, 0, cw + 0.3, cd + 0.5, ch, 2.3, high, rng, og=0.2, oe=0.35)
    # Torre sineira encostada à fachada, do lado -y
    T = 5.2
    tx, ty = W / 2 - T / 2, -D / 2 - T / 2
    HS, HB = 14.0, 17.4
    sub = Geo()
    for k, (a, b, out) in enumerate((((-T / 2, -T / 2), (T / 2, -T / 2), (0, -1, 0)), ((T / 2, -T / 2), (T / 2, T / 2), (1, 0, 0)), ((T / 2, T / 2), (-T / 2, T / 2), (0, 1, 0)), ((-T / 2, T / 2), (-T / 2, -T / 2), (-1, 0, 0)))):
        vquad(sub, a, b, H - 0.5 if k == 2 else -2.0, HS, out, CAL)
    for sx in (-1, 1):
        for sy in (-1, 1):
            sub.box((sx * (T / 2 - 0.3), sy * (T / 2 - 0.3), (HS - 1.0) / 2), (0.7, 0.7, HS + 1.0), GRANITE, (1.04, 1.02, 0.98), skip=('-z', '+z'))
    for z, out, (x, y) in ((5.5, (0, -1, 0), (0, -T / 2)), (10.0, (0, -1, 0), (0, -T / 2)), (10.0, (1, 0, 0), (T / 2, 0)), (10.0, (-1, 0, 0), (-T / 2, 0))):
        o = Vector(out)
        c = Vector((x, y, z)) + o * 0.02
        t = Vector((-o.y, o.x, 0))
        face_out(sub, [c - t * 0.14 + Vector((0, 0, -0.55)), c + t * 0.14 + Vector((0, 0, -0.55)), c + t * 0.14 + Vector((0, 0, 0.55)), c - t * 0.14 + Vector((0, 0, 0.55))], o, DARK, BLACK)
        face_out(sub, [c - t * 0.3 + o * 0.03 + Vector((0, 0, -0.75)), c + t * 0.3 + o * 0.03 + Vector((0, 0, -0.75)), c + t * 0.3 + o * 0.03 + Vector((0, 0, -0.55)), c - t * 0.3 + o * 0.03 + Vector((0, 0, -0.55))], o, GRANITE, (1.1, 1.08, 1.02))
    band(sub, 0, 0, T + 0.4, T + 0.4, HS - 0.4, HS, GRANITE, (1.06, 1.04, 1.0), inner=0.2, top=True)
    # sineiras: quatro arcos de volta perfeita, com sinos
    for k in range(4):
        bs = Geo()
        wall(bs, -T / 2, T / 2, HS, HB, [dict(x=0.0, w=1.9, sill=HS + 0.5, spring=HS + 2.15, kind='round', depth=0.6, through=True)], 0.6, CAL)
        archivolt(bs, 0.0, 1.9, HS + 2.15, 'round', 1, y0=-0.04, step=0.22, proud=0.0, z0=HS + 0.5)
        bs.box((0, -0.1, HS + 0.42), (2.6, 0.2, 0.16), GRANITE, (1.1, 1.08, 1.02), skip=('+y',))
        bs.quad_out([(-T / 2 + 0.6, 0.6, HS + 0.5), (T / 2 - 0.6, 0.6, HS + 0.5), (T / 2 - 0.6, 0.6, HB), (-T / 2 + 0.6, 0.6, HB)], (0, 1, 0), DARK, (0.2, 0.19, 0.18))
        if k in (0, 1):
            bell(bs, (0, 0.3, HS + 1.1))
            bs.box((0, 0.3, HS + 1.9), (1.95, 0.16, 0.16), WOOD, WOOD_D)
        merge(sub, merge(Geo(), bs, 0, -T / 2), 0, 0, 0, k * math.pi / 2)
    merge(G, sub, tx, ty)
    band(G, tx, ty, T + 0.45, T + 0.45, HB - 0.05, HB + 0.4, GRANITE, (1.06, 1.04, 1.0), inner=0.25, top=True)
    # coruchéu caiado com pináculos e cruz de ferro
    apex = Vector((tx, ty, HB + 4.4))
    base = [Vector((tx + sx * 2.3, ty + sy * 2.3, HB + 0.4)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for k in range(4):
        face_out(G, [base[k], base[(k + 1) % 4], apex], ((base[k] + base[(k + 1) % 4]) / 2 - Vector((tx, ty, HB - 1))), CAL)
    for b in base:
        pinnacle(G, b.x + (0.15 if b.x > tx else -0.15), b.y + (0.15 if b.y > ty else -0.15), HB + 0.4, 0.55)
    beam(G, apex - Vector((0, 0, 0.2)), apex + Vector((0, 0, 1.5)), 0.07, 0.07, METAL, IRON)
    beam(G, apex + Vector((-0.38, 0, 1.05)), apex + Vector((0.38, 0, 1.05)), 0.06, 0.06, METAL, IRON)
    # cegonha no ninho, no cimo da empena de trás (como em tantas igrejas do Alentejo)
    casas.stork_nest(G, -W / 2 + 0.45, 0.0, H + RH - 0.3, high, random.Random(5))
    out = Geo()
    merge(out, G, 2.8, 2.3)
    return out


# ------------------------------------------------------------------ casa da câmara

def camara(high, rng):
    """Casa da Câmara (Paços do Concelho): dois pisos caiados com arcada de granito, varanda corrida com
    três janelas, armas do reino e torre do relógio com sino. É o edifício com que o jogo começa."""
    G = Geo()
    W, D, H, RH = 12.0, 8.4, 7.4, 2.5
    F1 = 4.1  # cota do andar nobre
    xs = (-3.7, 0.0, 3.7)
    # Fachada (-y): arcada em baixo, janelas de sacada em cima
    sub = Geo()
    wall(sub, -W / 2, W / 2, -2.0, F1, [dict(x=x, w=2.3, spring=2.1, kind='round', depth=1.3, sill=0.15, back=WOOD if x == 0 else CAL,
                                              back_col=(0.42, 0.26, 0.15) if x == 0 else (0.82, 0.8, 0.76)) for x in xs], 1.3, CAL)
    wall(sub, -W / 2, W / 2, F1, H, [dict(x=x, w=1.15, sill=F1 + 0.15, spring=F1 + 2.25, kind='rect', depth=0.35, back=DARK, back_col=(0.1, 0.13, 0.18)) for x in xs], 0.35, CAL)
    for x in xs:
        archivolt(sub, x, 2.3, 2.1, 'round', 1, y0=-0.05, step=0.34, proud=0.0, z0=0.15)
        frame(sub, x, 1.15, F1 + 0.15, F1 + 2.25, y=-0.04, m=0.2, sill=False)
        sub.box((x, -0.1, F1 + 2.62), (1.9, 0.26, 0.16), GRANITE, (1.1, 1.08, 1.02), skip=('+y',))
        if high:  # caixilhos
            for z in (F1 + 0.8, F1 + 1.5):
                sub.box((x, 0.31, z), (1.1, 0.05, 0.07), WOOD, (0.9, 0.88, 0.82), skip=('+y',))
            sub.box((x, 0.31, F1 + 1.2), (0.09, 0.05, 2.1), WOOD, (0.9, 0.88, 0.82), skip=('+y',))
    door_leaf(sub, 0.0, 1.5, 2.3, 1.27, high, (0.5, 0.16, 0.12), studs=True)
    # varanda de granito com guarda de ferro
    sub.box((0, -0.5, F1), (9.8, 1.0, 0.22), GRANITE, (1.1, 1.08, 1.02), skip=('+y',))
    for x in (-4.4, -1.85, 1.85, 4.4):
        sub.box((x, -0.35, F1 - 0.28), (0.3, 0.7, 0.36), GRANITE, (1.04, 1.02, 0.98), skip=('+y',))
    sub.box((0, -0.94, F1 + 1.05), (9.8, 0.09, 0.09), METAL, IRON)
    n = 28 if high else 9
    for k in range(n + 1):
        sub.box((-4.86 + 9.72 * k / n, -0.94, F1 + 0.58), (0.05 if high else 0.07, 0.05, 0.95), METAL, IRON, skip=('+z', '-z'))
    for x in (-3.7, 3.7):
        geranium_pot(sub, (x - 0.55, -0.72, F1 + 0.11), 1.1, seed=int(x * 10) + 50)
        geranium_pot(sub, (x + 0.55, -0.72, F1 + 0.11), 1.1, (0.95, 0.4, 0.5), seed=int(x * 10) + 70)
    # degraus
    sub.box((0, -0.55, 0.06), (8.6, 1.1, 0.16), GRANITE, (1.06, 1.04, 0.98), skip=('-z', '+y'))
    merge(G, sub, 0, -D / 2, 0, 0)
    # Costas e empena livre
    sub = Geo()
    wall(sub, -W / 2, W / 2, -2.0, H, [dict(x=x, w=0.9, sill=F1 + 0.6, spring=F1 + 1.9, kind='rect', depth=0.3, back=WOOD, back_col=(0.13, 0.3, 0.2)) for x in xs], 0.3, CAL)
    for x in xs: frame(sub, x, 0.9, F1 + 0.6, F1 + 1.9, y=-0.03, m=0.16)
    merge(G, sub, 0, D / 2, 0, math.pi)
    for s in (-1, 1):
        sub = Geo()
        wall(sub, -D / 2, D / 2, -2.0, H, [dict(x=0.0, w=0.9, sill=F1 + 0.6, spring=F1 + 1.9, kind='rect', depth=0.3, back=WOOD, back_col=(0.13, 0.3, 0.2))] if s < 0 else [], 0.3, CAL)
        if s < 0: frame(sub, 0.0, 0.9, F1 + 0.6, F1 + 1.9, y=-0.03, m=0.16)
        sub.quad_out([(-D / 2, 0, H), (D / 2, 0, H), (0, 0, H + RH - 0.12)], (0, -1, 0), CAL)
        merge(G, sub, s * W / 2, 0, 0, s * math.pi / 2)
    # Cunhais, barra pintada e cornija
    for sx in (-1, 1):
        for sy in (-1, 1):
            G.box((sx * (W / 2 - 0.26), sy * (D / 2 - 0.26), (H - 1.4) / 2), (0.64, 0.64, H + 0.6), GRANITE, (1.06, 1.04, 1.0), skip=('-z', '+z'))
    block(G, -W / 2 - 0.02, 0.3, 0.06, D - 1.6, -0.2, 0.9, TRIM)
    block(G, 0, D / 2 + 0.02, W - 1.4, 0.06, -0.2, 0.9, TRIM)
    band(G, 0, 0, W + 0.5, D + 0.5, H - 0.36, H, GRANITE, (1.08, 1.06, 1.0), inner=0.25, top=False)
    gable_roof(G, 0, 0, W + 0.4, D + 0.4, H, RH, high, rng, og=0.2, oe=0.4)
    # Armas do reino, por cima da varanda
    shield(G, (0, -D / 2 - 0.12, F1 + 3.02 + 0.55), (0, -1, 0), 0.62, (0.12, 0.2, 0.6), (0.95, 0.93, 0.88))
    # Torre do relógio, encostada do lado +x
    T, HS, HB = 3.8, 11.0, 13.6
    tx, ty = W / 2 + T / 2 - 0.3, -D / 2 + T / 2 - 0.25
    sub = Geo()
    for a, b, out in (((-T / 2, -T / 2), (T / 2, -T / 2), (0, -1, 0)), ((T / 2, -T / 2), (T / 2, T / 2), (1, 0, 0)), ((T / 2, T / 2), (-T / 2, T / 2), (0, 1, 0)), ((-T / 2, T / 2), (-T / 2, -T / 2), (-1, 0, 0))):
        vquad(sub, a, b, -2.0, HS, out, CAL)
    for sx in (-1, 1):
        for sy in (-1, 1):
            sub.box((sx * (T / 2 - 0.22), sy * (T / 2 - 0.22), (HS - 1.0) / 2), (0.54, 0.54, HS + 1.0), GRANITE, (1.06, 1.04, 1.0), skip=('-z', '+z'))
    for k in (0, 1):  # mostrador do relógio, na frente e no lado
        cs = Geo()
        tube(cs, (0, -T / 2, 9.0), (0, -T / 2 - 0.14, 9.0), 1.08, 20, GRANITE, (1.1, 1.08, 1.02), smooth=False)
        tube(cs, (0, -T / 2 - 0.14, 9.0), (0, -T / 2 - 0.17, 9.0), 0.86, 20, CLOTH, (0.97, 0.95, 0.88), smooth=False)
        if high:
            for h in range(12):
                a = h * math.pi / 6
                box_rot(cs, (math.sin(a) * 0.7, -T / 2 - 0.18, 9.0 + math.cos(a) * 0.7), (0.07, 0.03, 0.18), METAL, IRON, ry=a)
        box_rot(cs, (0.14, -T / 2 - 0.2, 9.24), (0.1, 0.03, 0.62), METAL, IRON, ry=0.52)
        box_rot(cs, (0.2, -T / 2 - 0.21, 8.89), (0.08, 0.03, 0.5), METAL, IRON, ry=2.1)
        frame(cs, 0.0, 0.7, 4.6, 6.0, y=-T / 2 - 0.03, m=0.16)
        cs.quad_out([(-0.35, -T / 2 - 0.012, 4.6), (0.35, -T / 2 - 0.012, 4.6), (0.35, -T / 2 - 0.012, 6.0), (-0.35, -T / 2 - 0.012, 6.0)], (0, -1, 0), WOOD, (0.13, 0.3, 0.2))
        merge(sub, cs, 0, 0, 0, k * math.pi / 2)
    band(sub, 0, 0, T + 0.4, T + 0.4, HS - 0.35, HS, GRANITE, (1.08, 1.06, 1.0), inner=0.2, top=True)
    for k in range(4):
        bs = Geo()
        t = T - 0.3
        wall(bs, -t / 2, t / 2, HS, HB, [dict(x=0.0, w=1.5, sill=HS + 0.35, spring=HS + 1.45, kind='round', depth=0.45, through=True)], 0.45, CAL)
        archivolt(bs, 0.0, 1.5, HS + 1.45, 'round', 1, y0=-0.04, step=0.18, proud=0.0, z0=HS + 0.35)
        if k == 0:
            bell(bs, (0, t / 2, HS + 0.75))
            bs.box((0, t / 2, HS + 1.5), (t - 0.4, 0.14, 0.14), WOOD, WOOD_D)
        merge(sub, merge(Geo(), bs, 0, -t / 2), 0, 0, 0, k * math.pi / 2)
    band(sub, 0, 0, T + 0.2, T + 0.2, HB - 0.05, HB + 0.3, GRANITE, (1.08, 1.06, 1.0), inner=0.25, top=True)
    merge(G, sub, tx, ty)
    pyramid_roof(G, tx, ty, T - 0.1, HB + 0.3, 2.6, high, rng, o=0.15)
    beam(G, (tx, ty, HB + 2.7), (tx, ty, HB + 4.2), 0.07, 0.07, METAL, IRON)
    # Bandeira do reino num mastro à frente, do outro lado
    tube(G, (-W / 2 - 1.1, -D / 2 - 1.2, 0), (-W / 2 - 1.1, -D / 2 - 1.2, 10.4), 0.1, 8, WOOD, WOOD_L, r1=0.06)
    G.box((-W / 2 - 1.1, -D / 2 - 1.2, 0.2), (0.8, 0.8, 0.4), GRANITE, (1.05, 1.03, 0.98), skip=('-z',))
    ellipsoid(G, (-W / 2 - 1.1, -D / 2 - 1.2, 10.5), 0.15, 0.15, 0.15, METAL, (0.8, 0.65, 0.25), 8, 4)
    flag(G, -W / 2 - 1.02, 8.0, 3.2, 2.1, -D / 2 - 1.2, high)
    out = Geo()
    merge(out, G, -1.2, 0.2)
    return out


# ------------------------------------------------------------------ cisterna

def cisterna(high, rng):
    """Cisterna abobadada (como a do castelo de Marvão): paredes de granito, abóbada rebocada e caiada,
    contrafortes, porta em arco e dois bocais com arco de ferro e roldana."""
    G = Geo()
    L, Wd, Hw, rise = 14.0, 8.0, 2.2, 1.5
    for side in (-1, 1):
        vquad(G, (-L / 2, side * Wd / 2), (L / 2, side * Wd / 2), -2.0, Hw, (0, side, 0), GRANITE)
    for sx in (-1, 1):
        sub = Geo()
        ops = [dict(x=0.0, w=1.3, spring=1.35, kind='round', depth=0.8, back=DARK, back_col=(0.05, 0.05, 0.06))] if sx == 1 else []
        wall(sub, -Wd / 2, Wd / 2, -2.0, Hw, ops, 0.8, GRANITE)
        if sx == 1:
            archivolt(sub, 0.0, 1.3, 1.35, 'round', 1, y0=-0.05, step=0.22, proud=0.0)
        merge(G, sub, sx * L / 2, 0, 0, sx * math.pi / 2)
    R = ((Wd / 2) ** 2 + rise ** 2) / (2 * rise)
    cz = Hw + rise - R
    a0 = math.asin((Wd / 2 + 0.25) / R)
    n = 14
    arc = [(R * math.sin(-a0 + 2 * a0 * k / n), cz + R * math.cos(-a0 + 2 * a0 * k / n)) for k in range(n + 1)]
    X = L / 2 + 0.2
    lime = (0.95, 0.94, 0.9)
    for (y0, z0), (y1, z1) in zip(arc[:-1], arc[1:]):
        my, mz = (y0 + y1) / 2, (z0 + z1) / 2
        face_out(G, [(-X, y0, z0), (X, y0, z0), (X, y1, z1), (-X, y1, z1)], (0, my, mz - cz), CAL, lime, True)
    for sx in (-1, 1):
        # espessura da abóbada à vista nas pontas e tímpano de granito
        inner = [(y * (R - 0.3) / R, cz + (z - cz) * (R - 0.3) / R) for y, z in arc]
        for (y0, z0), (y1, z1), (i0, j0), (i1, j1) in zip(arc[:-1], arc[1:], inner[:-1], inner[1:]):
            face_out(G, [(sx * X, y0, z0), (sx * X, y1, z1), (sx * X, i1, j1), (sx * X, i0, j0)], (sx, 0, 0), CAL, lime)
        pts = [(sx * L / 2, y, z) for y, z in inner if z >= Hw - 1e-3]
        tymp = [(sx * L / 2, -Wd / 2, Hw)] + [p for p in pts] + [(sx * L / 2, Wd / 2, Hw)]
        face_out(G, tymp, (sx, 0, 0), GRANITE)
    for side in (-1, 1):  # beirado da abóbada sobre as paredes compridas
        y0, z0 = arc[0] if side == -1 else arc[-1]
        face_out(G, [(-X, y0, z0), (X, y0, z0), (X, y0, z0 - 0.3), (-X, y0, z0 - 0.3)], (0, side, 0), CAL, lime)
        face_out(G, [(-X, y0, z0 - 0.3), (X, y0, z0 - 0.3), (X, side * Wd / 2, Hw - 0.3), (-X, side * Wd / 2, Hw - 0.3)], (0, 0, -1), CAL, lime)
        sub = Geo()
        for bx in (-4.4, 0.0, 4.4):
            buttress(sub, bx, 1.0, 1.0, 1.2, Hw - 0.1, GRANITE, GRANITE)
        merge(G, sub, 0, side * Wd / 2, 0, 0 if side == -1 else math.pi)
    # bocais
    for bx in (-3.2, 3.2):
        zt = Hw + rise
        lathe(G, (bx, 0, 0), [(0.62, zt - 0.15), (0.62, zt + 0.65), (0.42, zt + 0.65), (0.42, zt + 0.2), (0.0, zt + 0.2)], 14, GRANITE,
              cols=[(1.08, 1.06, 1.0), (1.12, 1.1, 1.04), (0.9, 0.88, 0.85), (0.06, 0.07, 0.08)])
        pts = [(bx - 0.55, 0, zt + 0.6), (bx - 0.45, 0, zt + 1.5), (bx, 0, zt + 1.85), (bx + 0.45, 0, zt + 1.5), (bx + 0.55, 0, zt + 0.6)]
        for a, b in zip(pts[:-1], pts[1:]):
            beam(G, a, b, 0.06, 0.06, METAL, IRON)
        tube(G, (bx, -0.06, zt + 1.55), (bx, 0.06, zt + 1.55), 0.16, 10, WOOD, WOOD_D, smooth=False)
        tube(G, (bx, 0, zt + 1.4), (bx, 0, zt + 0.95), 0.012, 4, ROUGH, (0.6, 0.5, 0.35))
        barrel(G, (bx + 0.05, 0, zt + 0.6), 0.16, 0.32, (0.5, 0.36, 0.22))
    # degraus à porta
    G.box((L / 2 + 0.5, 0, 0.08), (1.0, 2.2, 0.16), GRANITE, (1.04, 1.02, 0.98), skip=('-z',))
    return G


# ------------------------------------------------------------------ edifícios do jogador

def house(G, x, y, V, high, rng, granite=False, rz=0.0):
    """Casa de casas.py (caiada; ou de granito, sem tinta) colocada em (x, y)."""
    V = dict(dict(storeys=1, chimney=None, shutter=casas.GREEN, door=casas.BLUE, pots=2, stork=False, doorpots=False), **V)
    merge(G, casas.house(V, rng, high), x, y, 0, rz, remap=GRANITE_REMAP if granite else None)


def chimney_top(V, x, y):
    return (x + V['chimney'], y + 0.9, V['h'] + V['rh'] * (1 - 0.9 / (V['d'] / 2)) + 2.6)


def posts(G, pts, z1, r=0.1, base=True):
    for x, y in pts:
        tube(G, (x, y, 0.0), (x, y, z1), r, 6, WOOD, WOOD_D)
        if base: G.box((x, y, 0.12), (0.34, 0.34, 0.24), GRANITE, (1.05, 1.03, 0.98), skip=('-z',))


V_LENH = dict(w=5.8, d=5.0, h=3.1, rh=1.6, chimney=-1.4, shutter=casas.GREEN, door=casas.OCHRE, pots=1)


def lenhador(high, rng):
    """Casa do lenhador com alpendre cheio de lenha, pilha de toros, cepo com machado, tronco abatido e carroça."""
    G = Geo()
    house(G, -2.2, 1.4, V_LENH, high, rng)
    lean_to(G, 0.7, 3.95, -1.3, 4.0, 2.25, 3.0, high, rng, '+x')
    posts(G, [(3.75, -1.1), (3.75, 1.35), (3.75, 3.8)], 2.25, 0.09, base=False)
    beam(G, (3.75, -1.35, 2.2), (3.75, 4.05, 2.2), 0.14, 0.14, WOOD, WOOD_D)
    logs(G, (2.25, 1.35, 0), 7, 0.19, 4.6, high, axis='y', rows=4, seed=1)
    logs(G, (4.2, -3.6, 0), 5, 0.2, 3.0, high, axis='x', rows=3, seed=2)
    # cepo e machado
    tube(G, (0.6, -3.6, 0), (0.6, -3.6, 0.55), 0.36, 9, WOOD, (0.4, 0.3, 0.2), cap_col=(0.8, 0.64, 0.44))
    beam(G, (0.62, -3.55, 0.5), (1.0, -3.35, 1.25), 0.05, 0.05, WOOD, WOOD_L)
    box_rot(G, (1.03, -3.33, 1.25), (0.08, 0.26, 0.16), METAL, (0.5, 0.5, 0.52), rx=0.45)
    rr = random.Random(5)
    for k in range(7):  # achas rachadas
        a = rr.random() * 6.28
        box_rot(G, (0.6 + math.cos(a) * 0.8, -3.6 + math.sin(a) * 0.8, 0.07), (0.45, 0.13, 0.12), WOOD, (0.82, 0.66, 0.45), rz=rr.random() * 3)
    # tronco abatido com ramos cortados
    tube(G, (-4.6, -4.6, 0.3), (-0.6, -5.2, 0.26), 0.3, 10, WOOD, (0.38, 0.29, 0.21), r1=0.24, cap_col=(0.8, 0.64, 0.44))
    for t, a in ((0.3, 0.9), (0.6, -0.7), (0.8, 1.2)):
        p = Vector((-4.6, -4.6, 0.3)).lerp(Vector((-0.6, -5.2, 0.26)), t)
        tube(G, p, p + Vector((math.cos(a) * 0.15, math.sin(a) * 0.6, 0.35)), 0.08, 6, WOOD, (0.38, 0.29, 0.21), cap_col=(0.8, 0.64, 0.44))
    cart(G, (-6.2, -1.6, 0), -math.pi / 2 + 0.2, high, load='logs', seed=4)
    return G


def pedreira(high, rng):
    """Pedreira de granito: penedo talhado em degraus, blocos cortados, cábrea com bloco suspenso, banca e carroça."""
    G = Geo()
    s = 4 if high else 3
    boulder(G, (0.6, 2.0, -0.7), (4.8, 3.4, 3.7), 1, s, cuts=[((1, 0, 0), 2.5), ((0, -1, 0), 1.5), ((0, 0, 1), 2.6), ((1, -1, 1.2), 3.4)])
    boulder(G, (-4.4, -0.2, -0.4), (2.2, 2.0, 1.7), 2, s - 1)
    boulder(G, (4.4, 4.2, -0.3), (1.9, 1.6, 1.4), 3, s - 1, cuts=[((-1, 0, 0), 1.0)])
    cut = (1.06, 1.04, 0.98)
    for i in range(3):
        G.box((3.0 + i * 1.28, -3.4, 0.35), (1.2, 0.8, 0.7), ROCK, cut, skip=('-z',))
    for i in range(2):
        G.box((3.65 + i * 1.28, -3.4, 1.05), (1.2, 0.8, 0.7), ROCK, cut, skip=('-z',))
    G.box((0.9, -3.0, 0.35), (1.6, 0.9, 0.7), ROCK, cut, skip=('-z',))
    if high:
        for k in range(4):
            G.box((0.3 + k * 0.38, -3.0, 0.72), (0.05, 0.12, 0.1), METAL, IRON)
    # cábrea: mastro, lança, corda e bloco suspenso; sarilho na base
    tube(G, (-1.4, -2.3, 0), (-1.4, -2.3, 5.4), 0.13, 7, WOOD, WOOD_D)
    beam(G, (-1.4, -2.3, 1.2), (1.9, -4.4, 4.6), 0.14, 0.14, WOOD, WOOD_D)
    tube(G, (1.9, -4.4, 4.5), (1.9, -4.4, 2.1), 0.025, 4, ROUGH, (0.66, 0.58, 0.44), caps=False)
    G.box((1.9, -4.4, 1.7), (0.9, 0.7, 0.7), ROCK, cut)
    for a in (0.6, 2.6, 4.4):
        tube(G, (-1.4, -2.3, 5.3), (-1.4 + math.cos(a) * 4.2, -2.3 + math.sin(a) * 4.2, 0.05), 0.02, 4, ROUGH, (0.66, 0.58, 0.44), caps=False)
    for y in (-2.75, -1.85):
        G.box((-2.4, y, 0.5), (0.14, 0.14, 1.0), WOOD, WOOD_D, skip=('-z',))
    tube(G, (-2.4, -2.85, 0.85), (-2.4, -1.75, 0.85), 0.16, 8, WOOD, WOOD_L)
    table(G, (-4.2, -3.4, 0), 1.8, 0.8)
    G.box((-4.5, -3.4, 0.92), (0.3, 0.16, 0.16), WOOD, WOOD_L)
    beam(G, (-4.4, -3.4, 0.92), (-4.0, -3.2, 0.96), 0.04, 0.04, WOOD, WOOD_D)
    for k in range(3):
        beam(G, (-3.8 + k * 0.12, -3.6, 0.9), (-3.8 + k * 0.12, -3.2, 0.9), 0.03, 0.03, METAL, IRON)
    barrel(G, (-5.6, -2.4, 0), water=True)
    rr = random.Random(7)
    for k in range(14):  # lascas
        a = rr.uniform(-2.6, -0.4); d = rr.uniform(2.6, 5.0)
        box_rot(G, (0.6 + math.cos(a) * d, 0.6 + math.sin(a) * d, 0.06), (rr.uniform(0.15, 0.4), rr.uniform(0.12, 0.3), 0.12), ROCK, cut, rz=rr.random() * 3, skip=('-z',))
    cart(G, (-1.6, -6.2, 0), 0.15, high, load='stone')
    return G


def ears(G, x0, x1, y0, y1, zc, ztop, seed, tile=None, dx=0.075, dy=0.06):
    """Espigas de trigo (uma a uma), papoilas e alguns saramagos. tile = lado do ladrilho: cada espiga
    repete-se a ±tile para o ladrilho emendar sem costura."""
    rr = random.Random(seed)
    T = tile or 0.0
    offs = [(i * T, j * T) for i in (-1, 0, 1) for j in (-1, 0, 1)] if tile else [(0.0, 0.0)]
    x = x0 + dx / 2
    while x < x1:
        y = y0 + dy / 2
        while y < y1:
            px, py = x + rr.uniform(-0.4, 0.4) * dx, y + rr.uniform(-0.4, 0.4) * dy
            patch = 0.5 + 0.5 * mnoise.noise(Vector((px * 0.9, py * 0.9, 0.0)))
            g = rr.uniform(0.88, 1.1) * (0.92 + 0.16 * patch)
            u = rr.random()
            top = rr.uniform(zc + 0.06, ztop + 0.12)
            d = Vector((rr.uniform(-0.7, 0.7), rr.uniform(-0.7, 0.7), 1)).normalized()
            col = (min(1, 1.0 * g), min(1, 0.7 * g), 0.2 * g) if patch > 0.3 else (0.9 * g, 0.72 * g, 0.24 * g)
            for ox, oy in offs:
                qx, qy = px + ox, py + oy
                if tile and not (-T * 0.75 < qx < T * 0.75 and -T * 0.75 < qy < T * 0.75): continue
                if u < 0.004:
                    ellipsoid(G, (qx, qy, ztop + 0.02), 0.045, 0.045, 0.015, ROUGH, (0.85, 0.1, 0.06), 7, 2)
                elif u < 0.0055:
                    ellipsoid(G, (qx, qy, ztop), 0.035, 0.035, 0.012, ROUGH, (0.3, 0.38, 0.85), 7, 2)
                else:
                    tp = Vector((qx, qy, top))
                    bot = tp - d * 0.13; mid = tp - d * 0.07
                    side = d.orthogonal().normalized(); s2 = d.cross(side)
                    ring = [mid + (side * math.cos(k * 1.5708) + s2 * math.sin(k * 1.5708)) * 0.03 for k in range(4)]
                    for k in range(4):
                        G.face([tuple(bot), tuple(ring[(k + 1) % 4]), tuple(ring[k])], ROUGH, col)
                        G.face([tuple(ring[k]), tuple(ring[(k + 1) % 4]), tuple(tp)], ROUGH, col)
            y += dy
        x += dx


def seara_tile(size=512, T=4.0):
    """Ladrilho de seara (T × T metros, repetível) visto de cima: cor × oclusão e relevo.
    Saída: public/models/seara.webp e seara_n.jpg."""
    reset()
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w
    w.light_settings.distance = 0.07
    zc, zt = 0.6, 0.74
    H = Geo()
    H.quad_out([(-T, -T, zc), (T, -T, zc), (T, T, zc), (-T, T, zc)], (0, 0, 1), ROUGH, (0.32, 0.23, 0.08))
    ears(H, -T / 2, T / 2, -T / 2, T / 2, zc, zt, 11, tile=T)
    hi = H.build('alto', mats_high())
    Lg = Geo()
    Lg.quad_out([(-T / 2, -T / 2, zt), (T / 2, -T / 2, zt), (T / 2, T / 2, zt), (-T / 2, T / 2, zt)], (0, 0, 1), ROUGH)
    lo = Lg.build('leve', [bake_target_mat(f'alvo{k}', None) for k in range(NMAT)])
    uv = lo.data.uv_layers.new(name='uv')
    for poly in lo.data.polygons:
        for li in poly.loop_indices:
            co = lo.data.vertices[lo.data.loops[li].vertex_index].co
            uv.data[li].uv = ((co.x + T / 2) / T, (co.y + T / 2) / T)
    col = new_image('cor', size); ao = new_image('ao', size, True); nm = new_image('nor', size, True)
    bake(lo, hi, 'DIFFUSE', col, 0.3, 0.7, samples=1, pass_filter={'COLOR'})
    bake(lo, hi, 'AO', ao, 0.3, 0.7, samples=32)
    bake(lo, hi, 'NORMAL', nm, 0.3, 0.7, samples=1)
    c = pixels(col)[::-1, :, :3]; a = pixels(ao)[::-1, :, 0]; n = pixels(nm)[::-1, :, :3]
    rgb = np.clip(c * (0.62 + 0.38 * a[..., None]), 0, 1)
    Image.fromarray((rgb * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'seara.webp'), quality=88, method=5)
    Image.fromarray((np.clip(n, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'seara_n.jpg'), quality=88)
    print('seara: ladrilho', size, flush=True)


V_QUINTA = dict(w=12.0, d=6.2, h=3.5, rh=1.7, chimney=-4.3, shutter=casas.BLUE, door=casas.GREEN, pots=3, doorpots=True)


def quinta(high, rng):
    """Monte alentejano caiado com chaminé grande, eira de granito, palheiro, poço de cegonha e carroça."""
    G = Geo()
    house(G, -6.5, 1.0, V_QUINTA, high, rng)
    # (a seara, de x 1,5 a 14,5 e y -10 a 10, é feita no jogo a acompanhar o relevo: ver seara_tile)
    lathe(G, (-7.0, -6.8, 0), [(2.9, -0.3), (2.9, 0.12), (0.0, 0.12)], 24, GRANITE, (1.1, 1.08, 1.02))
    if high:
        for k in range(28):
            a = k * 2 * math.pi / 28
            box_rot(G, (-7.0 + math.cos(a) * 2.75, -6.8 + math.sin(a) * 2.75, 0.18), (0.28, 0.42, 0.16), GRANITE, (1.0, 0.98, 0.94), rz=a)
    lathe(G, (-11.4, -5.4, 0), [(0.0, 0.0), (1.5, 0.0), (1.62, 0.9), (1.35, 1.9), (0.7, 2.6), (0.1, 2.9), (0.0, 2.92)], 12, ROUGH, STRAW)
    tube(G, (-11.4, -5.4, 2.8), (-11.4, -5.4, 3.5), 0.05, 5, WOOD, WOOD_D)
    # poço com cegonha (picota)
    lathe(G, (-2.4, -6.4, 0), [(0.75, -0.2), (0.75, 0.75), (0.55, 0.75), (0.55, 0.3), (0.0, 0.3)], 12, GRANITE,
          cols=[(1.08, 1.06, 1.0), (1.12, 1.1, 1.04), (0.85, 0.83, 0.8), (0.08, 0.1, 0.1)])
    tube(G, (-1.2, -6.0, 0), (-1.2, -6.0, 3.0), 0.12, 7, WOOD, WOOD_D)
    beam(G, (-4.6, -7.2, 4.6), (2.0, -4.9, 1.6), 0.1, 0.1, WOOD, WOOD_L)
    G.box((2.0, -4.9, 1.35), (0.5, 0.5, 0.45), ROCK, (1.05, 1.02, 0.96))
    tube(G, (-4.6, -7.2, 4.55), (-4.6, -7.2, 2.4), 0.015, 4, ROUGH, (0.66, 0.58, 0.44), caps=False)
    barrel(G, (-4.6, -7.2, 2.0), 0.16, 0.36, (0.5, 0.36, 0.22))
    cart(G, (-0.4, -1.2, 0), math.pi / 2 + 0.15, high, load='sacks')
    return G


def moinho(high, rng):
    """Moinho de vento português: torre caiada com barra pintada, capelo de madeira, eixo, rabo e mós."""
    G = Geo()
    n = 20
    r0 = -math.pi / 2 - math.pi / n
    R = lambda z: 3.1 - 0.35 * z / 8.4
    lathe(G, (0, 0, 0), [(3.1 + 0.35 * 2 / 8.4, -2.0), (3.1, 0.0), (2.75, 8.4)], n, CAL, rot0=r0)
    lathe(G, (0, 0, 0), [(2.75, 8.4), (2.95, 8.45), (2.95, 8.62), (2.6, 8.66)], n, CAL, rot0=r0)
    lathe(G, (0, 0, 0), [(2.7, 8.6), (3.2, 8.72), (0.0, 11.7)], n, WOOD, (0.42, 0.31, 0.22), rot0=r0)
    ellipsoid(G, (0, 0, 11.65), 0.16, 0.16, 0.2, WOOD, WOOD_D, 6, 3)
    if high:
        lathe(G, (0, 0, 0), [(3.115, 0.0), (3.115 - 0.35 * 0.75 / 8.4, 0.75)], n, TRIM, (0.95, 0.95, 0.93), rot0=r0)
        for k in range(28):
            a = k * 2 * math.pi / 28
            d = Vector((math.cos(a), math.sin(a), 0))
            beam(G, d * 3.2 + Vector((0, 0, 8.76)), d * 0.25 + Vector((0, 0, 11.45)), 0.06, 0.04, WOOD, (0.34, 0.25, 0.18))
    # porta (face da frente, -y) com moldura pintada; duas janelas pequenas
    def on_face(ang, z0, z1, w, mat, col, off):
        c = math.cos(math.pi / n)
        d = Vector((math.cos(ang), math.sin(ang), 0)); t = Vector((-d.y, d.x, 0))
        P = lambda z, s: d * (R(z) * c + off) + t * s * w / 2 + Vector((0, 0, z))
        face_out(G, [P(z0, -1), P(z0, 1), P(z1, 1), P(z1, -1)], d, mat, col)
    on_face(-math.pi / 2, 0.0, 1.95, 0.9, WOOD, (0.38, 0.25, 0.15), 0.02)
    for ang, z in ((math.pi / 2 + 0.95, 4.6), (-math.pi / 2 - 1.6, 6.4), (-math.pi / 2 + 1.25, 3.2)):
        on_face(ang, z, z + 0.6, 0.45, DARK, BLACK, 0.02)
        if high:
            for (z0, z1, w) in ((z - 0.1, z + 0.7, 0.65),):
                on_face(ang, z0, z0 + 0.1, w, TRIM, (0.95, 0.95, 0.93), 0.035)
                on_face(ang, z1 - 0.1, z1, w, TRIM, (0.95, 0.95, 0.93), 0.035)
    if high:
        on_face(-math.pi / 2, 1.95, 2.1, 1.2, TRIM, (0.95, 0.95, 0.93), 0.035)
        for s in (-1, 1):
            a = -math.pi / 2 + s * 0.17
            on_face(a, 0.0, 2.1, 0.14, TRIM, (0.95, 0.95, 0.93), 0.035)
    G.box((0, -3.4, 0.1), (1.4, 0.7, 0.2), GRANITE, (1.06, 1.04, 0.98), skip=('-z',))
    # eixo das velas e rabo
    tube(G, (0, 1.2, 9.9), (0, 3.05, 9.9), 0.22, 8, WOOD, WOOD_D)
    beam(G, (0, -2.2, 9.3), (0, -6.4, 0.6), 0.16, 0.16, WOOD, WOOD_D)
    beam(G, (-0.7, -6.2, 0.9), (0.7, -6.2, 0.9), 0.1, 0.1, WOOD, WOOD_D)
    # mós e sacos
    tube(G, (2.9, -2.6, 0), (2.9, -2.6, 0.28), 0.72, 14, ROCK, (1.08, 1.05, 0.98), smooth=False)
    tube(G, (2.9, -2.6, 0.28), (2.9, -2.6, 0.29), 0.14, 8, DARK, BLACK)
    tube(G, (-3.6, -0.6, 0.7), (-3.4, -0.62, 0.72), 0.72, 14, ROCK, (1.08, 1.05, 0.98), smooth=False)
    sack(G, (-1.4, -3.5, 0), col=(0.88, 0.85, 0.78)); sack(G, (-0.8, -3.9, 0), col=(0.88, 0.85, 0.78), rz=0.5)
    return G


def sail(G, A, B, C, high, col=(0.93, 0.9, 0.82)):
    A, B, C = Vector(A), Vector(B), Vector(C)
    th = Vector((0, 0.015, 0))
    if not high:
        face_out(G, [A - th, B - th, C - th], (0, -1, 0), CLOTH, col)
        face_out(G, [A + th, B + th, C + th], (0, 1, 0), CLOTH, col)
        for p, q in ((A, B), (B, C), (C, A)):
            m = (p + q) / 2 - (A + B + C) / 3
            face_out(G, [p - th, q - th, q + th, p + th], m, CLOTH, col)
        return
    k = 8
    def P(i, j, s):
        u, v = i / k, j / k; w = 1 - u - v
        p = A * w + B * u + C * v
        bul = 0.22 * 27 * u * v * w
        return p + Vector((0, -bul, 0)) + th * s
    for s in (-1, 1):
        for i in range(k):
            for j in range(k - i):
                face_out(G, [P(i, j, s), P(i + 1, j, s), P(i, j + 1, s)], (0, s, 0), CLOTH, col)
                if i + j < k - 1:
                    face_out(G, [P(i + 1, j, s), P(i + 1, j + 1, s), P(i, j + 1, s)], (0, s, 0), CLOTH, col)
    # costuras
    for j in range(1, 4):
        a = A.lerp(C, j / 4); b = B.lerp(C, j / 4)
        tube(G, a + Vector((0, -0.05, 0)), b + Vector((0, -0.05, 0)), 0.008, 4, CLOTH, (0.7, 0.66, 0.58), caps=False)


def velas(high, rng):
    """Velas do moinho (rodam em torno de y): cubo, oito varas, velas triangulares de pano, cordas e búzios."""
    G = Geo()
    tube(G, (0, -0.35, 0), (0, 0.3, 0), 0.34, 10, WOOD, WOOD_D)
    tube(G, (0, 0.3, 0), (0, 1.7, 0), 0.06, 6, WOOD, WOOD_D)
    for k in range(8):
        a = k * math.pi / 4
        d = Vector((math.cos(a), 0, math.sin(a)))
        beam(G, d * 0.25, d * 6.2, 0.13, 0.13, WOOD, WOOD_L, up=(0, 1, 0))
        d2 = Vector((math.cos(a + 0.42), 0, math.sin(a + 0.42)))
        sail(G, d * 1.0 + Vector((0, -0.1, 0)), d * 5.9 + Vector((0, -0.1, 0)), d2 * 5.0 + Vector((0, -0.1, 0)), high)
        tip = d * 6.1
        tube(G, Vector((0, 1.65, 0)), tip, 0.018, 4, ROUGH, (0.75, 0.68, 0.55), caps=False)
        q = Vector((0, 1.65, 0)).lerp(tip, 0.8)
        lathe(G, q - Vector((0, 0, 0.12)), [(0.0, 0.0), (0.07, 0.02), (0.1, 0.1), (0.06, 0.2), (0.0, 0.2)], 8, ROUGH, CLAY)
    return G


V_PAD = dict(w=7.4, d=6.4, h=3.7, rh=1.8, chimney=None, shutter=casas.RED, door=casas.BLUE, pots=2, doorpots=True)


def padaria(high, rng):
    """Padaria: casa caiada com forno de cúpula ao lado, chaminé do forno, lenha, mesa com pães e sacos de farinha."""
    G = Geo()
    house(G, -2.4, 0.4, V_PAD, high, rng)
    block(G, 3.4, 0.9, 3.4, 3.6, -2.0, 1.1, CAL)
    if high:
        band(G, 3.4, 0.9, 3.43, 3.63, -0.5, 0.75, TRIM, (0.95, 0.95, 0.93))
    ellipsoid(G, (3.4, 0.9, 1.1), 1.55, 1.65, 1.35, CAL, (0.9, 0.88, 0.84), 12, 5, bottom=0.0)
    band(G, 3.4, 0.9, 3.5, 3.7, 1.0, 1.18, GRANITE, (1.04, 1.02, 0.98), inner=0.05)
    sub = Geo()
    sub.quad_out([(-0.38, -0.01, 0.45), (0.38, -0.01, 0.45), (0.38, -0.01, 0.95), (-0.38, -0.01, 0.95)], (0, -1, 0), DARK, (0.05, 0.04, 0.04))
    if high:
        sub.quad_out([(-0.3, -0.02, 0.47), (0.3, -0.02, 0.47), (0.3, -0.02, 0.6), (-0.3, -0.02, 0.6)], (0, -1, 0), ROUGH, (1.0, 0.45, 0.12))
    frame(sub, 0.0, 0.76, 0.45, 0.95, y=-0.02, m=0.14)
    merge(G, sub, 3.4, 0.9 - 1.8)
    block(G, 3.4, -0.55, 0.6, 0.6, 1.0, 2.9, CAL)
    G.box((3.4, -0.55, 3.0), (0.8, 0.8, 0.2), CAL, (0.97, 0.97, 0.95))
    G.box((3.4, -0.55, 3.25), (0.4, 0.4, 0.3), CAL, (0.97, 0.97, 0.95), skip=('-z',))
    logs(G, (5.9, 2.4, 0), 4, 0.11, 1.6, high, axis='y', rows=4, seed=3)
    table(G, (-1.6, -4.6, 0), 2.0, 0.9)
    rr = random.Random(9)
    for k in range(6):
        ellipsoid(G, (-2.3 + (k % 3) * 0.6 + rr.uniform(-0.05, 0.05), -4.75 + (k // 3) * 0.35, 0.85), 0.17, 0.16, 0.11, ROUGH, (0.8, 0.52, 0.25), 8, 3, bottom=0.0)
    lathe(G, (0.0, -4.4, 0), [(0.0, 0.0), (0.3, 0.0), (0.38, 0.32), (0.34, 0.32), (0.0, 0.22)], 10, ROUGH, (0.7, 0.55, 0.32))
    sack(G, (0.6, -3.7, 0), col=(0.88, 0.85, 0.78)); sack(G, (1.1, -3.5, 0), col=(0.88, 0.85, 0.78), rz=0.4)
    beam(G, (1.95, -1.25, 0.0), (1.55, -1.3, 2.0), 0.05, 0.05, WOOD, WOOD_L)
    box_rot(G, (1.98, -1.25, 0.25), (0.06, 0.4, 0.45), WOOD, WOOD_L, ry=-0.2)
    return G


def cork_pile(G, c, s, high, seed):
    """Pilha de pranchas de cortiça (barriga para cima). Na malha leve é um bloco."""
    cx, cy, cz = c
    if not high:
        block(G, cx, cy, s[0], s[1], 0.0, s[2], ROUGH, (0.6, 0.42, 0.28))
        return
    rr = random.Random(seed)
    n = max(1, int(s[0] / 0.95)); m = max(1, int(s[1] / 0.55)); layers = max(1, int(s[2] / 0.085))
    for i in range(n):
        for j in range(m):
            for l in range(layers):
                edge = i in (0, n - 1) or j in (0, m - 1) or l == layers - 1
                if not edge: continue
                x = cx - s[0] / 2 + (i + 0.5) * s[0] / n + rr.uniform(-0.06, 0.06)
                y = cy - s[1] / 2 + (j + 0.5) * s[1] / m + rr.uniform(-0.04, 0.04)
                z = cz + l * s[2] / layers
                cork_plank(G, (x, y, z), s[0] / n * 1.02, 0.5, 1.0, 0.05, rr.uniform(-0.08, 0.08), rr)


def cork_plank(G, c, L, R, span, th, rz, rr):
    sub = Geo()
    k = 5
    inner = (0.8 * rr.uniform(0.9, 1.08), 0.52 * rr.uniform(0.9, 1.08), 0.3)
    outer = (0.4 * rr.uniform(0.85, 1.1), 0.33, 0.27)
    def pt(a, r, x):
        return Vector((x, r * math.sin(a), R - r * math.cos(a)))
    angs = [-span / 2 + span * t / k for t in range(k + 1)]
    for a0, a1 in zip(angs[:-1], angs[1:]):
        face_out(sub, [pt(a0, R, -L / 2), pt(a1, R, -L / 2), pt(a1, R, L / 2), pt(a0, R, L / 2)], (0, -math.sin((a0 + a1) / 2), math.cos((a0 + a1) / 2)), ROUGH, inner)
        face_out(sub, [pt(a0, R + th, -L / 2), pt(a1, R + th, -L / 2), pt(a1, R + th, L / 2), pt(a0, R + th, L / 2)], (0, math.sin((a0 + a1) / 2), -math.cos((a0 + a1) / 2)), ROUGH, outer)
        for x, o in ((-L / 2, -1), (L / 2, 1)):
            face_out(sub, [pt(a0, R, x), pt(a1, R, x), pt(a1, R + th, x), pt(a0, R + th, x)], (o, 0, 0), ROUGH, (0.66, 0.42, 0.26))
    for a in (angs[0], angs[-1]):
        face_out(sub, [pt(a, R, -L / 2), pt(a, R, L / 2), pt(a, R + th, L / 2), pt(a, R + th, -L / 2)], (0, math.sin(a) * 10, 0), ROUGH, (0.66, 0.42, 0.26))
    merge(G, sub, c[0], c[1], c[2] + th, rz)


def corticeiro(high, rng):
    """Corticeiro: alpendre de telha com pilhas de pranchas de cortiça, caldeira de cozer e balança de tripé."""
    G = Geo()
    gable_roof(G, -1.5, 1.0, 7.0, 5.0, 2.9, 1.1, high, rng, og=0.3, oe=0.4)
    P = [(-1.5 + dx, 1.0 + dy) for dx in (-3.3, 0.0, 3.3) for dy in (-2.3, 2.3)]
    posts(G, P, 2.9, 0.11)
    for dy in (-2.3, 2.3):
        beam(G, (-5.0, 1.0 + dy, 2.85), (2.0, 1.0 + dy, 2.85), 0.18, 0.2, WOOD, WOOD_D)
    for dx in (-3.3, 0.0, 3.3):
        beam(G, (-1.5 + dx, -1.5, 2.95), (-1.5 + dx, 3.5, 2.95), 0.14, 0.16, WOOD, WOOD_D)
    cork_pile(G, (-1.5, 1.0, 0), (5.6, 3.4, 1.35), high, 1)
    cork_pile(G, (4.3, -1.8, 0), (2.0, 1.3, 1.0), high, 2)
    cork_pile(G, (4.3, 1.2, 0), (2.0, 1.3, 0.75), high, 3)
    # caldeira: fornalha de granito, tanque de cobre com água e chaminé de ferro
    block(G, -1.0, -4.3, 2.6, 1.6, -1.0, 0.8, GRANITE)
    sub = Geo()
    sub.quad_out([(-0.4, -0.01, 0.1), (0.4, -0.01, 0.1), (0.4, -0.01, 0.6), (-0.4, -0.01, 0.6)], (0, -1, 0), DARK, (0.05, 0.04, 0.04))
    sub.quad_out([(-0.32, -0.02, 0.12), (0.32, -0.02, 0.12), (0.32, -0.02, 0.28), (-0.32, -0.02, 0.28)], (0, -1, 0), ROUGH, (1.0, 0.45, 0.12))
    merge(G, sub, -1.0, -5.1)
    band(G, -1.0, -4.3, 2.3, 1.3, 0.8, 1.35, METAL, (0.62, 0.36, 0.2), inner=0.08, under=False, top=True)
    G.quad_out([(-2.07, -4.87, 1.25), (0.07, -4.87, 1.25), (0.07, -3.73, 1.25), (-2.07, -3.73, 1.25)], (0, 0, 1), DARK, (0.18, 0.22, 0.2))
    if high:
        for k in range(3):
            cork_plank(G, (-1.5 + k * 0.5, -4.3, 1.18), 0.9, 0.5, 0.9, 0.05, 1.5, random.Random(k))
    tube(G, (-2.6, -3.7, 0.0), (-2.6, -3.7, 3.6), 0.16, 8, METAL, IRON)
    # balança de tripé
    tripod(G, (5.4, -4.6, 3.0), 1.3, rot=0.4)
    beam(G, (4.6, -4.6, 2.75), (6.2, -4.6, 2.75), 0.08, 0.08, WOOD, WOOD_L)
    tube(G, (5.4, -4.6, 3.1), (5.4, -4.6, 2.75), 0.02, 4, METAL, IRON, caps=False)
    tube(G, (4.7, -4.6, 2.7), (4.7, -4.6, 1.55), 0.015, 4, ROUGH, (0.66, 0.58, 0.44), caps=False)
    cork_pile(G, (4.7, -4.6, 1.15), (0.9, 0.55, 0.4), high, 4)
    G.box((6.1, -4.6, 2.5), (0.2, 0.2, 0.3), METAL, IRON)
    return G


def awning(G, x0, x1, yb, zb, yf, zf, cols, high, val=0.25):
    """Toldo de pano às riscas, inclinado de trás (yb, zb) para a frente (yf, zf), com sanefa recortada."""
    th = 0.03
    n = 8 if high else 1
    fy = -1 if yf < yb else 1
    for k in range(n):
        a = x0 + (x1 - x0) * k / n; b = x0 + (x1 - x0) * (k + 1) / n
        col = cols[k % 2] if high else tuple((p + q) / 2 for p, q in zip(*cols))
        face_out(G, [(a, yb, zb + th), (b, yb, zb + th), (b, yf, zf + th), (a, yf, zf + th)], (0, fy * (zb - zf), abs(yb - yf)), CLOTH, col)
        face_out(G, [(a, yb, zb), (b, yb, zb), (b, yf, zf), (a, yf, zf)], (0, 0, -1), CLOTH, col)
        if high:
            m = 3
            for j in range(m):
                u0 = a + (b - a) * j / m; u1 = a + (b - a) * (j + 1) / m
                for s in (-1, 1):
                    face_out(G, [(u0, yf + s * 0.005, zf), (u1, yf + s * 0.005, zf), ((u0 + u1) / 2, yf + s * 0.005, zf - val)], (0, s, 0), CLOTH, col)
        else:
            for s in (-1, 1):
                face_out(G, [(a, yf + s * 0.005, zf), (b, yf + s * 0.005, zf), (b, yf + s * 0.005, zf - val * 0.6), (a, yf + s * 0.005, zf - val * 0.6)], (0, s, 0), CLOTH, col)


def stall(G, x, y, rz, cols, goods, high, seed):
    sub = Geo()
    table(sub, (0, 0, 0), 2.6, 1.1)
    for px, py, h in ((-1.35, -0.6, 2.2), (1.35, -0.6, 2.2), (-1.35, 0.65, 2.6), (1.35, 0.65, 2.6)):
        tube(sub, (px, py, 0), (px, py, h), 0.05, 5, WOOD, WOOD_D)
    awning(sub, -1.5, 1.5, 0.75, 2.62, -1.0, 2.12, cols, high)
    rr = random.Random(seed)
    for k, g in enumerate(goods):
        crate(sub, (-0.85 + k * 0.85, -0.15 + rr.uniform(-0.05, 0.05), 0.85), (0.62, 0.42, 0.24), high, rz=rr.uniform(-0.1, 0.1), fill=g, seed=seed * 10 + k)
    sack(sub, (1.7, 0.2, 0), rz=0.3)
    crate(sub, (-1.8, 0.3, 0), (0.6, 0.45, 0.4), high, rz=0.4, fill=goods[0], seed=seed * 10 + 7)
    merge(G, sub, x, y, 0, rz)


def talha(G, c, s=1.0):
    lathe(G, c, [(0.0, 0.0), (0.18 * s, 0.0), (0.38 * s, 0.35 * s), (0.4 * s, 0.55 * s), (0.3 * s, 0.85 * s), (0.14 * s, 1.0 * s), (0.17 * s, 1.08 * s), (0.12 * s, 1.08 * s), (0.0, 1.0 * s)], 10, ROUGH, CLAY)


def mercado(high, rng):
    """Mercado: terreiro com pelourinho manuelino (coluna torsa e esfera armilar), quatro bancas
    com toldos às riscas, caixotes de fruta e legumes, talhas, pipas, sacos e uma carroça."""
    G = Geo()
    lathe(G, (0, 0, 0), [(1.6, -0.4), (1.6, 0.35), (1.2, 0.35), (1.2, 0.6), (0.85, 0.6), (0.85, 0.85), (0.0, 0.85)], 8, GRANITE, (1.1, 1.08, 1.02), rot0=math.pi / 8)
    G.box((0, 0, 1.05), (0.62, 0.62, 0.4), GRANITE, (1.12, 1.1, 1.04), skip=('-z',))
    if high:
        rings = 18
        for j in range(rings):
            z0 = 1.25 + 2.95 * j / rings; z1 = 1.25 + 2.95 * (j + 1) / rings
            lathe(G, (0, 0, 0), [(0.21, z0), (0.21, z1)], 8, GRANITE, (1.12, 1.1, 1.04), smooth=False, rot0=j * 0.35)
    else:
        tube(G, (0, 0, 1.25), (0, 0, 4.2), 0.21, 8, GRANITE, (1.12, 1.1, 1.04), caps=False)
    lathe(G, (0, 0, 0), [(0.22, 4.2), (0.4, 4.45), (0.4, 4.62), (0.0, 4.62)], 8, GRANITE, (1.12, 1.1, 1.04))
    gold = (0.78, 0.62, 0.26)
    tube(G, (0, 0, 4.62), (0, 0, 5.5), 0.04, 5, METAL, IRON)
    for plane in (0, 1, 2):
        pts = []
        for k in range(13):
            a = k * 2 * math.pi / 12
            p = (math.cos(a) * 0.34, 0, math.sin(a) * 0.34) if plane == 0 else ((0, math.cos(a) * 0.34, math.sin(a) * 0.34) if plane == 1 else (math.cos(a) * 0.34, math.sin(a) * 0.34, 0))
            pts.append(Vector(p) + Vector((0, 0, 5.1)))
        for a, b in zip(pts[:-1], pts[1:]): beam(G, a, b, 0.035, 0.035, METAL, gold)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        beam(G, (0, 0, 4.5), (math.cos(a) * 0.7, math.sin(a) * 0.7, 4.75), 0.05, 0.05, METAL, IRON)
    stall(G, -5.6, -2.8, 0.0, [(0.75, 0.16, 0.12), (0.93, 0.9, 0.82)], [(0.95, 0.55, 0.1), (0.75, 0.15, 0.1), (0.45, 0.62, 0.28)], high, 1)
    stall(G, 5.6, -2.8, 0.0, [(0.18, 0.32, 0.62), (0.93, 0.9, 0.82)], [(0.42, 0.6, 0.25), (0.9, 0.78, 0.3), (0.55, 0.25, 0.45)], high, 2)
    stall(G, -5.6, 2.8, math.pi, [(0.3, 0.5, 0.25), (0.93, 0.9, 0.82)], [(0.85, 0.65, 0.3), (0.95, 0.55, 0.1), (0.4, 0.3, 0.2)], high, 3)
    stall(G, 5.6, 2.8, math.pi, [(0.82, 0.58, 0.18), (0.93, 0.9, 0.82)], [(0.75, 0.15, 0.1), (0.45, 0.62, 0.28), (0.9, 0.82, 0.55)], high, 4)
    for k, (x, y) in enumerate(((2.2, 4.2), (2.85, 4.4), (2.5, 3.6))):
        talha(G, (x, y, 0.0), 1.0 - 0.1 * k)
    barrel(G, (-2.4, 4.0, 0.0)); barrel(G, (-1.75, 4.3, 0.0))
    sack(G, (-2.6, -4.1, 0.0)); sack(G, (-2.1, -4.4, 0.0), rz=0.6)
    cart(G, (7.0, 0.0, 0.0), math.pi / 2, high, load='sacks')
    # bandeirinhas de festa do pelourinho às bancas
    flags = [(0.9, 0.12, 0.1), (0.98, 0.78, 0.12), (0.12, 0.38, 0.8), (0.2, 0.6, 0.22), (0.97, 0.95, 0.9)]
    for k, (x, y) in enumerate(((-4.1, -2.2), (4.1, -2.2), (-4.1, 2.2), (4.1, 2.2))):
        bunting(G, (0.0, 0.0, 4.4), (x, y, 2.55), 7, flags[k:] + flags[:k])
    return G


def bunting(G, p0, p1, n, cols, sag=0.55):
    """Fio com bandeirinhas triangulares de cores alternadas, com uma barriga a meio."""
    p0, p1 = Vector(p0), Vector(p1)
    pts = []
    for k in range(n + 1):
        t = k / n
        p = p0.lerp(p1, t); p.z -= sag * 4 * t * (1 - t)
        pts.append(p)
    for a, b in zip(pts[:-1], pts[1:]):
        beam(G, a, b, 0.03, 0.03, ROUGH, (0.86, 0.8, 0.68))
    for k, (a, b) in enumerate(zip(pts[:-1], pts[1:])):
        m = (a + b) / 2; d = (b - a).normalized() * 0.22; tip = m + Vector((0, 0, -0.48))
        nrm = d.cross(tip - m).normalized() * 0.012
        col = cols[k % len(cols)]
        for sgn in (1, -1):  # duas faces afastadas, para a cozedura não as confundir
            o = nrm * sgn
            face_out(G, [m - d + o, m + d + o, tip + o], o, CLOTH, col)


V_ARM = dict(w=7.4, d=6.2, h=3.8, rh=1.9, chimney=2.2, shutter=casas.BROWN, door=casas.RED, pots=1)


def rack(G, c, rz, n=6, shields=True):
    sub = Geo()
    for s in (-1, 1):
        tube(sub, (s * 1.1, 0, 0), (s * 1.1, 0, 1.7), 0.06, 5, WOOD, WOOD_D)
    beam(sub, (-1.2, 0, 1.6), (1.2, 0, 1.6), 0.08, 0.08, WOOD, WOOD_D)
    beam(sub, (-1.2, 0.0, 0.3), (1.2, 0.0, 0.3), 0.08, 0.08, WOOD, WOOD_D)
    for k in range(n):
        x = -0.9 + k * 1.8 / (n - 1)
        spear(sub, (x, 0.25, 0.02), (x + 0.05, -0.08, 2.2))
    if shields:
        shield(sub, (-0.6, -0.35, 0.5), (0.0, -1, 0.35))
        shield(sub, (0.55, -0.35, 0.5), (0.0, -1, 0.35), col=(0.2, 0.3, 0.6))
    merge(G, sub, c[0], c[1], c[2], rz)


def armeiro(high, rng):
    """Armeiro (ferreiro): casa de granito com chaminé, forja no alpendre com fole e bigorna, pia de têmpera,
    armeiro com lanças e escudos e uma mó de afiar."""
    G = Geo()
    house(G, 1.4, 0.8, V_ARM, high, rng, granite=True)
    lean_to(G, -6.2, -2.3, -2.2, 3.8, 2.4, 3.3, high, rng, '-x')
    posts(G, [(-6.0, -2.0), (-6.0, 0.9), (-6.0, 3.6)], 2.4, 0.1)
    beam(G, (-6.0, -2.3, 2.35), (-6.0, 3.9, 2.35), 0.16, 0.16, WOOD, WOOD_D)
    block(G, -4.0, 2.4, 2.0, 1.3, -0.5, 0.9, GRANITE)
    G.quad_out([(-4.8, 1.95, 0.92), (-3.2, 1.95, 0.92), (-3.2, 2.85, 0.92), (-4.8, 2.85, 0.92)], (0, 0, 1), ROUGH, (0.25, 0.2, 0.18))
    if high:
        rr = random.Random(3)
        for k in range(40):
            hot = rr.random() < 0.55
            G.box((-4.0 + rr.uniform(-0.7, 0.7), 2.4 + rr.uniform(-0.35, 0.35), 0.95), (0.1, 0.1, 0.07), ROUGH, (1.0, 0.48, 0.12) if hot else (0.12, 0.1, 0.1), rz=rr.random())
    block(G, -4.0, 3.25, 1.1, 0.8, 0.9, 5.4, GRANITE)
    block(G, -4.0, 2.75, 1.7, 0.6, 1.9, 2.5, GRANITE)
    box_rot(G, (-5.4, 2.0, 1.05), (1.0, 0.55, 0.22), ROUGH, (0.36, 0.23, 0.15), ry=0.15)
    beam(G, (-4.95, 2.0, 1.0), (-4.75, 2.2, 0.95), 0.06, 0.06, METAL, IRON)
    # bigorna cá fora, à frente do alpendre, para se ver o ferreiro a malhar
    tube(G, (-3.4, -3.3, 0), (-3.4, -3.3, 0.5), 0.28, 8, WOOD, (0.4, 0.3, 0.2), cap_col=(0.75, 0.6, 0.42))
    G.box((-3.4, -3.3, 0.58), (0.28, 0.24, 0.16), METAL, IRON)
    G.box((-3.4, -3.3, 0.72), (0.62, 0.22, 0.12), METAL, IRON)
    tube(G, (-3.09, -3.3, 0.72), (-2.8, -3.3, 0.74), 0.07, 6, METAL, IRON, r1=0.0)
    barrel(G, (-5.3, -1.2, 0), 0.32, 0.7, water=True)
    rack(G, (1.4, -3.4, 0), 0.0)
    # mó de afiar
    for s in (-1, 1):
        G.box((4.6 + s * 0.15, -3.6, 0.45), (0.08, 0.5, 0.9), WOOD, WOOD_D, skip=('-z',))
    tube(G, (4.53, -3.6, 0.75), (4.67, -3.6, 0.75), 0.45, 14, ROCK, (1.05, 1.02, 0.95), smooth=False)
    tube(G, (4.4, -3.6, 0.75), (4.85, -3.6, 0.75), 0.03, 4, METAL, IRON)
    return G


def flag(G, x0, z0, w, h, y, high):
    """Bandeira das armas de Portugal (escudetes azuis em cruz, bordadura vermelha com castelos)."""
    white = (0.95, 0.94, 0.9); red = (0.7, 0.1, 0.08); blue = (0.12, 0.2, 0.55); gold = (0.92, 0.76, 0.22)
    if not high:
        G.box((x0 + w / 2, y, z0 + h / 2), (w, 0.04, h), CLOTH, white)
        return
    k = 12
    wave = lambda x: 0.14 * math.sin((x - x0) * 2.4) * (x - x0) / w
    def P(u, v, s):
        x = x0 + u * w
        return (x, y + wave(x) + s * 0.02, z0 + v * h)
    def rect(u0, v0, u1, v1, col, off):
        for s in (-1, 1):
            n = 3
            for i in range(n):
                a, b = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n
                pa = P(a, v0, s); pb = P(b, v0, s); pc = P(b, v1, s); pd = P(a, v1, s)
                o = (0, s * off, 0)
                face_out(G, [tuple(Vector(p) + Vector(o)) for p in (pa, pb, pc, pd)], (0, s, 0), CLOTH, col)
    for i in range(k):
        rect(i / k, 0, (i + 1) / k, 1, white, 0.0)
    rect(0, 0, 1, 0.12, red, 0.005); rect(0, 0.88, 1, 1, red, 0.005)
    rect(0, 0.12, 0.08, 0.88, red, 0.005); rect(0.92, 0.12, 1, 0.88, red, 0.005)
    for u, v in ((0.04, 0.3), (0.04, 0.7), (0.5, 0.06), (0.25, 0.06), (0.75, 0.06), (0.25, 0.94), (0.75, 0.94)):
        rect(u - 0.025, v - 0.035, u + 0.025, v + 0.035, gold, 0.008)
    for u, v in ((0.5, 0.5), (0.5, 0.74), (0.5, 0.26), (0.32, 0.5), (0.68, 0.5)):
        rect(u - 0.05, v - 0.09, u + 0.05, v + 0.09, blue, 0.008)


V_QUART = dict(w=12.4, d=7.2, h=6.3, rh=2.4, storeys=2, chimney=3.8, shutter=casas.BLUE, door=casas.RED, pots=3)


def quartel(high, rng):
    """Quartel: casa de granito de dois pisos, mastro com a bandeira de Portugal, alvo de tiro com arco,
    estafermo, armeiro de lanças e bebedouro."""
    G = Geo()
    house(G, 0, 2.2, V_QUART, high, rng, granite=True)
    tube(G, (7.6, -2.6, 0), (7.6, -2.6, 12.0), 0.1, 8, WOOD, WOOD_L, r1=0.06)
    G.box((7.6, -2.6, 0.2), (0.7, 0.7, 0.4), GRANITE, (1.05, 1.03, 0.98), skip=('-z',))
    ellipsoid(G, (7.6, -2.6, 12.1), 0.14, 0.14, 0.14, METAL, (0.8, 0.65, 0.25), 8, 4)
    flag(G, 7.68, 9.6, 3.0, 2.0, -2.6, high)
    # alvo
    for a in (-0.35, 0.35):
        beam(G, (-5.0 + a * 1.6, -5.2, 0), (-5.0 + a * 0.4, -5.3, 2.0), 0.08, 0.08, WOOD, WOOD_D)
    beam(G, (-5.0, -4.3, 0), (-5.0, -5.1, 1.8), 0.08, 0.08, WOOD, WOOD_D)
    tube(G, (-5.0, -5.15, 1.35), (-5.0, -5.5, 1.35), 0.72, 14, ROUGH, STRAW, smooth=False)
    if high:
        for r, col in ((0.56, (0.92, 0.9, 0.82)), (0.4, (0.75, 0.12, 0.1)), (0.24, (0.92, 0.9, 0.82)), (0.1, (0.1, 0.1, 0.1))):
            tube(G, (-5.0, -5.5, 1.35), (-5.0, -5.51 - (0.56 - r) * 0.01, 1.35), r, 16, CLOTH, col, smooth=False)
        for dx, dz in ((0.15, 0.1), (-0.2, -0.05), (0.05, -0.25)):
            beam(G, (-5.0 + dx, -5.5, 1.35 + dz), (-5.0 + dx + 0.05, -6.1, 1.4 + dz), 0.02, 0.02, WOOD, WOOD_L)
    # estafermo
    tube(G, (3.4, -5.6, 0), (3.4, -5.6, 2.3), 0.12, 7, WOOD, WOOD_D)
    beam(G, (2.3, -5.6, 2.1), (4.5, -5.6, 2.1), 0.1, 0.1, WOOD, WOOD_L)
    shield(G, (2.35, -5.75, 1.75), (0, -1, 0.1), 0.38)
    tube(G, (4.45, -5.6, 2.05), (4.45, -5.6, 1.6), 0.015, 4, ROUGH, (0.66, 0.58, 0.44), caps=False)
    sack(G, (4.45, -5.6, 1.0), (0.4, 0.35, 0.6))
    rack(G, (-1.6, -2.6, 0), 0.0, 7, False)
    block(G, -6.6, -2.4, 2.2, 0.8, -0.3, 0.6, GRANITE)
    G.quad_out([(-7.55, -2.65, 0.55), (-5.65, -2.65, 0.55), (-5.65, -2.15, 0.55), (-7.55, -2.15, 0.55)], (0, 0, 1), DARK, (0.18, 0.22, 0.2))
    return G


def torre(high, rng):
    """Atalaia: torre quadrada de granito com talude, cordão, matacães e ameias; porta alta com escada de madeira."""
    G = Geo()
    merge(G, muralhas.square_tower(6.0, 14.0, True, (10.0,), 2, 2.0), remap=FORT_REMAP)
    sub = Geo()
    sub.quad_out([(-0.5, -0.012, 4.2), (0.5, -0.012, 4.2), (0.5, -0.012, 6.2), (-0.5, -0.012, 6.2)], (0, -1, 0), WOOD, (0.36, 0.24, 0.15))
    frame(sub, 0.0, 1.0, 4.2, 6.2, y=-0.02, m=0.2, sill=False)
    merge(G, sub, 3.0, 0.0, 0, math.pi / 2)
    G.box((3.9, 0.0, 4.05), (1.3, 1.8, 0.14), WOOD, WOOD_L)
    for y in (-0.8, 0.8):
        tube(G, (4.45, y, 0), (4.45, y, 4.0), 0.08, 6, WOOD, WOOD_D)
    nst = 13
    for k in range(nst):
        t = (k + 0.5) / nst
        G.box((3.95, -4.6 + t * 3.75, 4.0 * t), (1.1, 0.3, 0.06), WOOD, WOOD_L)
    for x in (3.38, 4.52):
        beam(G, (x, -4.7, 0.0), (x, -0.9, 4.05), 0.06, 0.22, WOOD, WOOD_D)
        beam(G, (x, -4.6, 0.9), (x, -0.9, 4.9), 0.05, 0.05, WOOD, WOOD_D)
    tube(G, (4.52, -4.6, 0), (4.52, -4.6, 0.95), 0.05, 5, WOOD, WOOD_D)
    # pendão no topo
    tube(G, (1.6, 1.6, 13.0), (1.6, 1.6, 17.5), 0.06, 6, WOOD, WOOD_D)
    if high:
        for s in (-1, 1):
            face_out(G, [(1.66, 1.6 + s * 0.015, 17.4), (1.66, 1.6 + s * 0.015, 16.4), (4.2, 1.6 + s * 0.015 + 0.2, 16.95)], (0, s, 0), CLOTH, (0.75, 0.12, 0.1))
    else:
        for s in (-1, 1):
            face_out(G, [(1.66, 1.6 + s * 0.015, 17.4), (1.66, 1.6 + s * 0.015, 16.4), (4.2, 1.6 + s * 0.015, 16.95)], (0, s, 0), CLOTH, (0.75, 0.12, 0.1))
    return G


# ------------------------------------------------------------------ pessoas

SKIN = (0.86, 0.64, 0.5)


def person(G, high, tunic, trousers, sleeves=None, hat='palha', hair=(0.28, 0.18, 0.11), stride=0.13, arms='swing', tunic_mat=CLOTH, right_arm=True):
    """Figura atarracada (cabeça grande, para se ler de longe), virada para +y, com 2,3 m de altura no modelo."""
    sleeves = sleeves or tunic
    boot = (0.3, 0.2, 0.13)
    for s, f in ((-1, 1), (1, -1)):
        x = s * 0.15; y = f * stride
        ellipsoid(G, (x, y + 0.05, 0.0), 0.12, 0.19, 0.16, ROUGH, boot, 7, 3, bottom=0.0)
        tube(G, (x, y, 0.12), (s * 0.14, f * stride * 0.3, 0.74), 0.11, 7, CLOTH, trousers, r1=0.13)
    lathe(G, (0, 0, 0), [(0.0, 0.6), (0.33, 0.6), (0.38, 0.72), (0.35, 1.05), (0.36, 1.3), (0.3, 1.5), (0.15, 1.6), (0.0, 1.62)], 10, tunic_mat, tunic, sy=0.78)
    lathe(G, (0, 0, 0), [(0.365, 0.95), (0.365, 1.05)], 10, ROUGH, (0.32, 0.2, 0.12), sy=0.8)
    if high:
        G.box((0, 0.29, 1.0), (0.1, 0.03, 0.08), METAL, (0.7, 0.62, 0.35))
    for s in (() if arms == 'none' else (-1, 1) if right_arm else (-1,)):
        sw = (0.16 if arms == 'swing' else 0.0) * s
        sh = Vector((s * 0.34, 0, 1.45)); hand = Vector((s * 0.43, sw, 0.92))
        if arms == 'spear' and s == 1: hand = Vector((0.42, 0.18, 1.1))
        if arms == 'shield' and s == -1: hand = Vector((-0.44, 0.15, 1.08))
        tube(G, sh, hand + (sh - hand).normalized() * 0.08, 0.1, 6, CLOTH, sleeves, r1=0.085)
        ellipsoid(G, tuple(hand), 0.1, 0.1, 0.1, ROUGH, SKIN, 6, 3)
    tube(G, (0, 0, 1.55), (0, 0, 1.7), 0.12, 6, ROUGH, SKIN)
    ellipsoid(G, (0, 0.0, 1.97), 0.34, 0.32, 0.36, ROUGH, SKIN, 10, 5)
    ellipsoid(G, (0, 0.3, 1.93), 0.06, 0.07, 0.08, ROUGH, (0.84, 0.58, 0.45), 6, 3)
    ellipsoid(G, (0, -0.05, 2.05), 0.355, 0.33, 0.3, ROUGH, hair, 10, 4, bottom=-0.2)
    if high:
        for s in (-1, 1):
            ellipsoid(G, (s * 0.11, 0.29, 2.0), 0.035, 0.02, 0.045, DARK, (0.05, 0.04, 0.04), 6, 3)
            box_rot(G, (s * 0.11, 0.29, 2.08), (0.1, 0.02, 0.025), ROUGH, hair, ry=s * 0.15)
        box_rot(G, (0, 0.3, 1.82), (0.14, 0.02, 0.025), ROUGH, (0.6, 0.32, 0.26))
    if hat == 'palha':
        lathe(G, (0, 0, 0), [(0.0, 2.17), (0.6, 2.17), (0.62, 2.2), (0.33, 2.24), (0.3, 2.42), (0.0, 2.45)], 12, ROUGH, (0.86, 0.72, 0.42))
        if high: lathe(G, (0, 0, 0), [(0.315, 2.24), (0.315, 2.3)], 12, CLOTH, (0.5, 0.18, 0.12))
    elif hat == 'capacete':
        lathe(G, (0, 0, 0), [(0.0, 2.12), (0.56, 2.12), (0.56, 2.15), (0.36, 2.2), (0.34, 2.36), (0.18, 2.48), (0.0, 2.5)], 12, METAL, (0.62, 0.63, 0.66))
    elif hat == 'morriao':
        lathe(G, (0, 0, 0), [(0.0, 2.1), (0.5, 2.1), (0.36, 2.2), (0.36, 2.36), (0.2, 2.48), (0.0, 2.5)], 12, METAL, (0.62, 0.63, 0.66), sy=1.35)
        G.box((0, 0, 2.5), (0.04, 0.5, 0.12), METAL, (0.62, 0.63, 0.66))


def colono(high, rng):
    G = Geo()
    # túnica pintável: o jogo dá a cada colono a sua cor (vermelho, azul, verde, ocre...)
    person(G, high, (0.95, 0.93, 0.9), (0.36, 0.26, 0.18), sleeves=(0.95, 0.92, 0.84), tunic_mat=TRIM)
    return G


def soldado(high, rng):
    """Peão português: capacete de ferro, sobreveste branca com a cruz da Ordem de Cristo, lança e escudo."""
    G = Geo()
    person(G, high, (0.92, 0.9, 0.84), (0.2, 0.26, 0.45), sleeves=(0.5, 0.52, 0.56), hat='capacete', arms='spear')
    red = (0.72, 0.1, 0.08)
    if high:
        for (w, h, z) in ((0.12, 0.52, 1.22), (0.4, 0.12, 1.3)):
            box_rot(G, (0, 0.3, z), (w, 0.03, h), CLOTH, red, rx=-0.1)
    else:
        G.quad_out([(-0.08, 0.31, 0.98), (0.08, 0.31, 0.98), (0.08, 0.31, 1.46), (-0.08, 0.31, 1.46)], (0, 1, 0), CLOTH, red)
    spear(G, (0.44, 0.2, 0.05), (0.38, 0.12, 3.2), 0.035)
    shield(G, (-0.5, 0.24, 1.15), (-0.3, 1, 0.1), 0.42, (0.92, 0.9, 0.84), (0.16, 0.25, 0.6))
    return G


def castelhano(high, rng):
    """Peão castelhano: morrião, sobreveste vermelha com castelo de ouro, lança e escudo de Castela."""
    G = Geo()
    red = (0.68, 0.12, 0.1); gold = (0.92, 0.74, 0.2)
    person(G, high, red, (0.42, 0.32, 0.2), sleeves=(0.5, 0.52, 0.56), hat='morriao', arms='spear', hair=(0.12, 0.09, 0.07))
    if high:
        G.box((0, 0.3, 1.2), (0.3, 0.03, 0.22), CLOTH, gold)
        for x in (-0.11, 0.0, 0.11):
            G.box((x, 0.3, 1.36), (0.07, 0.03, 0.12), CLOTH, gold)
    else:
        G.quad_out([(-0.15, 0.31, 1.08), (0.15, 0.31, 1.08), (0.15, 0.31, 1.42), (-0.15, 0.31, 1.42)], (0, 1, 0), CLOTH, gold)
    spear(G, (0.44, 0.2, 0.05), (0.38, 0.12, 3.2), 0.035)
    shield(G, (-0.5, 0.24, 1.15), (-0.3, 1, 0.1), 0.42, red, gold)
    return G


def carga(high, rng):
    """Fardo às costas do carregador: saco atado sobre uma armação de madeira."""
    G = Geo()
    sub = Geo()
    sack(sub, (0, 0, 0), (0.7, 0.45, 0.75), SACK)
    merge(G, sub, 0, -0.5, 1.05)
    for s in (-1, 1):
        beam(G, (s * 0.28, -0.25, 1.0), (s * 0.28, -0.25, 1.75), 0.05, 0.05, WOOD, WOOD_D)
    beam(G, (-0.35, -0.3, 1.05), (0.35, -0.3, 1.05), 0.05, 0.05, WOOD, WOOD_D)
    return G


# ------------------------------------------------------------------ mato e penedos (vegetação)

def blob_pts(c, r, k, seed):
    """Pontos à superfície de um elipsoide com relevo (para cobrir de folhas)."""
    rr = random.Random(seed)
    out = []
    for _ in range(k):
        z = rr.uniform(-0.25, 1.0); a = rr.uniform(0, 2 * math.pi)
        q = math.sqrt(max(0.0, 1 - z * z))
        n = Vector((q * math.cos(a), q * math.sin(a), z))
        out.append((Vector(c) + Vector((n.x * r[0], n.y * r[1], n.z * r[2])), n))
    return out


ESTEVA_BLOBS = [((0.0, 0.0, 0.55), (0.75, 0.7, 0.55)), ((0.45, 0.25, 0.75), (0.5, 0.48, 0.45)), ((-0.42, -0.2, 0.7), (0.5, 0.5, 0.42)),
                ((0.1, -0.35, 0.95), (0.42, 0.4, 0.36)), ((-0.15, 0.38, 0.95), (0.4, 0.38, 0.35))]


def esteva(high, rng):
    """Esteva (Cistus ladanifer): moita de folha estreita verde-escura e flores brancas com a mancha cor de vinho."""
    G = Geo()
    for k, (c, r) in enumerate(ESTEVA_BLOBS):
        ellipsoid(G, c, r[0], r[1], r[2], ROUGH, (0.18, 0.27, 0.11) if high else (0.26, 0.36, 0.16), 9, 4, bottom=-0.6)
    tube(G, (0, 0, -0.2), (0, 0, 0.35), 0.06, 5, WOOD, (0.35, 0.25, 0.18))
    if not high: return G
    rr = random.Random(21)
    for k, (c, r) in enumerate(ESTEVA_BLOBS):
        for p, n in blob_pts(c, (r[0] + 0.03, r[1] + 0.03, r[2] + 0.03), 420, k):
            t = n.orthogonal().normalized(); t2 = n.cross(t)
            a = rr.uniform(0, math.pi); d = t * math.cos(a) + t2 * math.sin(a); e = n.cross(d)
            L, W = rr.uniform(0.09, 0.15), rr.uniform(0.025, 0.035)
            g = rr.uniform(0.75, 1.2)
            col = (0.26 * g, 0.38 * g, 0.16 * g) if rr.random() < 0.8 else (0.38 * g, 0.46 * g, 0.22 * g)
            q = p + n * rr.uniform(-0.03, 0.05)
            face_out(G, [q - d * L / 2 - e * W / 2, q + d * L / 2 - e * W / 2, q + d * L / 2 + e * W / 2, q - d * L / 2 + e * W / 2], n, ROUGH, col)
    for k, (c, r) in enumerate(ESTEVA_BLOBS):
        for p, n in blob_pts(c, (r[0] + 0.07, r[1] + 0.07, r[2] + 0.07), 7, 50 + k):
            if n.z < 0.1: continue
            t = n.orthogonal().normalized(); t2 = n.cross(t)
            R = 0.085
            for j in range(5):
                a0 = j * 2 * math.pi / 5; a1 = a0 + 2 * math.pi / 5
                P = lambda a, rad: p + (t * math.cos(a) + t2 * math.sin(a)) * rad
                face_out(G, [P(a0, 0.02), P(a0 + 0.05, R), P((a0 + a1) / 2, R * 1.1), P(a1 - 0.05, R)], n, CLOTH, (0.96, 0.95, 0.92))
                face_out(G, [P(a0 + 0.3, 0.03) + n * 0.003, P(a0 + 0.55, 0.045) + n * 0.003, P(a0 + 0.95, 0.03) + n * 0.003], n, CLOTH, (0.38, 0.07, 0.12))
            ellipsoid(G, tuple(p + n * 0.005), 0.022, 0.022, 0.012, ROUGH, (0.95, 0.78, 0.2), 6, 2)
    return G


def penedo(high, rng):
    """Penedos de granito arredondados (como os da serra de São Mamede), com erva e musgo na base."""
    G = Geo()
    s = 5 if high else 3
    boulder(G, (0.0, 0.0, -0.35), (1.5, 1.2, 1.1), 11, s)
    boulder(G, (1.35, 0.55, -0.25), (0.75, 0.65, 0.6), 12, s - 1)
    boulder(G, (-1.0, 0.8, -0.3), (0.6, 0.55, 0.5), 13, s - 1)
    if high:
        rr = random.Random(4)
        for k in range(260):
            a = rr.uniform(0, 2 * math.pi); d = rr.uniform(0.9, 1.8)
            x, y = math.cos(a) * d * 1.2, math.sin(a) * d
            g = rr.uniform(0.8, 1.15)
            box_rot(G, (x, y, 0.05), (0.04, 0.04, rr.uniform(0.12, 0.3)), ROUGH, (0.36 * g, 0.48 * g, 0.18 * g), rx=rr.uniform(-0.4, 0.4), ry=rr.uniform(-0.4, 0.4))
    return G


# ------------------------------------------------------------------ pipeline

def porco(high, rng):
    """Porco preto alentejano (de montado), virado para +y."""
    G = Geo()
    C_, SN = (0.21, 0.18, 0.19), (0.44, 0.32, 0.33)
    ellipsoid(G, (0, 0, 0.62), 0.37, 0.66, 0.37, ROUGH, C_, 10 if high else 7, 5 if high else 3)
    ellipsoid(G, (0, 0.62, 0.68), 0.26, 0.27, 0.25, ROUGH, C_, 8 if high else 6, 4 if high else 3)
    tube(G, (0, 0.8, 0.64), (0, 1.02, 0.58), 0.13, 8 if high else 5, ROUGH, SN, r1=0.115)
    for sx in (-1, 1):
        box_rot(G, (sx * 0.17, 0.76, 0.86), (0.17, 0.22, 0.035), ROUGH, C_, rx=0.7, ry=sx * 0.5)
        for sy in (-1, 1):
            tube(G, (sx * 0.19, sy * 0.38, 0.0), (sx * 0.19, sy * 0.38, 0.42), 0.075, 6 if high else 4, ROUGH, C_, r1=0.095)
    if high:
        for sx in (-1, 1):
            ellipsoid(G, (sx * 0.13, 0.84, 0.77), 0.035, 0.025, 0.035, DARK, (0.02, 0.02, 0.02), 6, 3)
            ellipsoid(G, (sx * 0.045, 1.025, 0.6), 0.025, 0.012, 0.03, DARK, (0.1, 0.06, 0.06), 6, 3)
        pts = [Vector((0.07 * math.cos(t * 9), -0.66 - 0.03 * t, 0.72 + 0.07 * math.sin(t * 9))) for t in [i / 8 for i in range(9)]]
        for a, b in zip(pts[:-1], pts[1:]): beam(G, a, b, 0.035, 0.035, ROUGH, C_)
    return G


def ovelha(high, rng):
    """Ovelha merina de lã aos caracóis, virada para +y."""
    G = Geo()
    WOOL, FACE, LEG = (1.0, 0.97, 0.88), (0.95, 0.86, 0.76), (0.28, 0.24, 0.22)
    if high:
        ellipsoid(G, (0, 0, 0.74), 0.4, 0.58, 0.36, ROUGH, WOOL, 10, 5)
        k = 0
        while k < 90:
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
            if d.z < -0.35: continue
            k += 1
            c = Vector((d.x * 0.4, d.y * 0.58, 0.74 + d.z * 0.36))
            r = rng.uniform(0.09, 0.14)
            ellipsoid(G, tuple(c), r, r, r * 0.9, ROUGH, tuple(v * rng.uniform(0.9, 1.04) for v in WOOL), 6, 3)
        for sx in (-1, 1):
            ellipsoid(G, (sx * 0.08, 0.86, 0.96), 0.03, 0.02, 0.035, DARK, (0.03, 0.03, 0.03), 6, 3)
            box_rot(G, (sx * 0.2, 0.7, 1.0), (0.18, 0.08, 0.03), ROUGH, FACE, ry=sx * 0.3)
        ellipsoid(G, (0, 0.66, 1.08), 0.15, 0.15, 0.1, ROUGH, WOOL, 6, 3)
    else:
        ellipsoid(G, (0, 0, 0.74), 0.5, 0.68, 0.46, ROUGH, WOOL, 7, 3)
        for sx in (-1, 1):
            box_rot(G, (sx * 0.2, 0.7, 1.0), (0.18, 0.08, 0.03), ROUGH, FACE, ry=sx * 0.3)
    ellipsoid(G, (0, 0.74, 0.96), 0.14, 0.2, 0.15, ROUGH, FACE, 8 if high else 5, 4 if high else 3)
    for sx in (-1, 1):
        for sy in (-1, 1):
            tube(G, (sx * 0.17, sy * 0.33, 0.0), (sx * 0.17, sy * 0.33, 0.5), 0.045, 6 if high else 4, ROUGH, LEG)
    return G


def mula(high, rng):
    """Mula de almocreve com albarda, manta às riscas e dois ceirões carregados, virada para +y."""
    G = Geo()
    HIDE, DARKH, NOSE, HOOF = (0.62, 0.44, 0.30), (0.26, 0.17, 0.12), (0.93, 0.84, 0.72), (0.17, 0.14, 0.13)
    STRAW, ROPE, RED, CREAM = (0.90, 0.72, 0.40), (0.62, 0.46, 0.26), (0.80, 0.20, 0.13), (0.98, 0.90, 0.72)
    n, m = (10, 5) if high else (7, 3)
    ellipsoid(G, (0, 0, 1.06), 0.34, 0.74, 0.36, ROUGH, HIDE, n, m)
    ellipsoid(G, (0, 0.5, 1.12), 0.28, 0.34, 0.34, ROUGH, HIDE, n, m)
    tube(G, (0, 0.62, 1.18), (0, 0.98, 1.66), 0.22, 8 if high else 5, ROUGH, HIDE, r1=0.16)
    # cabeça grande e orelhas compridas
    ellipsoid(G, (0, 1.06, 1.74), 0.18, 0.24, 0.2, ROUGH, HIDE, n, m)
    tube(G, (0, 1.12, 1.70), (0, 1.44, 1.52), 0.15, 8 if high else 5, ROUGH, HIDE, r1=0.125)
    ellipsoid(G, (0, 1.46, 1.52), 0.135, 0.12, 0.125, ROUGH, NOSE, n, m)
    for sx in (-1, 1):
        tube(G, (sx * 0.09, 0.98, 1.88), (sx * 0.17, 0.90, 2.28), 0.065, 6 if high else 4, ROUGH, HIDE, r1=0.02)
        for sy in (-1, 1):
            tube(G, (sx * 0.19, sy * 0.46, 0.12), (sx * 0.2, sy * 0.46, 0.95), 0.065, 6 if high else 4, ROUGH, HIDE, r1=0.12)
            tube(G, (sx * 0.19, sy * 0.46, 0.0), (sx * 0.19, sy * 0.46, 0.13), 0.085, 6 if high else 4, ROUGH, HOOF, r1=0.07)
    # crina e cauda
    beam(G, (0, 0.60, 1.44), (0, 0.98, 1.92), 0.07, 0.14, ROUGH, DARKH)
    tube(G, (0, -0.70, 1.20), (0, -0.92, 0.62), 0.05, 5 if high else 4, ROUGH, DARKH, r1=0.09)
    # manta às riscas por cima da albarda (a riscada muda de cor de mula para mula)
    for k, c in enumerate((RED, CREAM, None, CREAM, RED)):
        y = -0.36 + k * 0.18
        tube(G, (0, y - 0.092, 1.13), (0, y + 0.092, 1.13), 0.405, 12 if high else 8, TRIM if c is None else ROUGH, c or (0.9, 0.9, 0.9))
    # ceirões de esparto com a carga: rolos de cortiça de um lado, sacos do outro
    for sx in (-1, 1):
        ellipsoid(G, (sx * 0.56, -0.02, 0.98), 0.23, 0.42, 0.34, ROUGH, STRAW, n, m)
        beam(G, (sx * 0.2, 0.2, 1.52), (sx * 0.74, 0.2, 1.1), 0.05, 0.05, ROUGH, ROPE)
        beam(G, (sx * 0.2, -0.24, 1.52), (sx * 0.74, -0.24, 1.1), 0.05, 0.05, ROUGH, ROPE)
    for k in range(3):
        tube(G, (0.50 + (k % 2) * 0.13, -0.34 + 0.02 * k, 1.30 + 0.13 * (k // 2)), (0.50 + (k % 2) * 0.13, 0.32 + 0.02 * k, 1.30 + 0.13 * (k // 2)), 0.095, 7 if high else 5, ROUGH, (0.76, 0.45, 0.27))
    for k in range(2):
        ellipsoid(G, (-0.56, -0.17 + k * 0.33, 1.34), 0.18, 0.18, 0.17, ROUGH, (0.96, 0.90, 0.76), n, m)
    if high:
        for sx in (-1, 1):
            ellipsoid(G, (sx * 0.155, 1.15, 1.80), 0.035, 0.03, 0.045, DARK, (0.03, 0.02, 0.02), 6, 3)
            ellipsoid(G, (sx * 0.05, 1.575, 1.55), 0.022, 0.012, 0.028, DARK, (0.2, 0.1, 0.09), 6, 3)
            for k in range(7):
                a = -0.5 + k * 0.16
                beam(G, (sx * 0.775, -0.36 + k * 0.11, 0.84), (sx * 0.775, -0.3 + k * 0.11, 1.12), 0.018, 0.03, ROUGH, ROPE)
        beam(G, (-0.17, 1.22, 1.62), (0.17, 1.22, 1.62), 0.03, 0.05, ROUGH, RED)
        beam(G, (-0.16, 1.3, 1.72), (0.16, 1.3, 1.72), 0.03, 0.05, ROUGH, RED)
        for k in range(5): ellipsoid(G, (-0.12 + k * 0.06, 0.93, 1.33 - 0.03 * (2 - abs(k - 2))), 0.03, 0.03, 0.035, ROUGH, (0.95, 0.72, 0.2), 6, 3)
    return G


def galinha(high, rng):
    """Galinha ruiva, virada para +y."""
    G = Geo()
    B, T, Y, R = (0.7, 0.34, 0.12), (0.18, 0.12, 0.08), (0.95, 0.68, 0.12), (0.88, 0.1, 0.08)
    ellipsoid(G, (0, 0, 0.42), 0.19, 0.27, 0.21, ROUGH, B, 8 if high else 6, 4 if high else 3)
    tube(G, (0, -0.16, 0.48), (0, -0.34, 0.74), 0.13, 6 if high else 4, ROUGH, T, r1=0.03)
    ellipsoid(G, (0, 0.22, 0.68), 0.1, 0.11, 0.12, ROUGH, B, 6 if high else 5, 3)
    G.box((0, 0.22, 0.83), (0.035, 0.13, 0.08), ROUGH, R)
    tube(G, (0, 0.31, 0.68), (0, 0.42, 0.66), 0.035, 4, ROUGH, Y, r1=0.0, caps=False)
    if high:
        ellipsoid(G, (0, 0.3, 0.6), 0.03, 0.025, 0.05, ROUGH, R, 6, 3)
        for sx in (-1, 1):
            ellipsoid(G, (sx * 0.08, 0.27, 0.72), 0.02, 0.015, 0.02, DARK, (0.02, 0.02, 0.02), 6, 3)
            ellipsoid(G, (sx * 0.17, -0.02, 0.44), 0.05, 0.2, 0.12, ROUGH, tuple(c * 0.8 for c in B), 6, 3)
    for sx in (-1, 1):
        tube(G, (sx * 0.07, 0, 0.0), (sx * 0.07, 0, 0.26), 0.022, 4, ROUGH, Y)
    return G


def marco(high, rng):
    """Marco da fronteira: mastro de madeira em base de granito, com a bandeira das armas de Portugal."""
    G = Geo()
    lathe(G, (0, 0, 0), [(0.42, -0.4), (0.42, 0.22), (0.3, 0.32), (0.0, 0.34)], 8, GRANITE, (1.1, 1.08, 1.02))
    tube(G, (0, 0, 0.3), (0, 0, 5.4), 0.075, 6, WOOD, WOOD_D)
    lathe(G, (0, 0, 0), [(0.0, 5.35), (0.12, 5.45), (0.0, 5.65)], 6, METAL, (0.92, 0.76, 0.22))
    flag(G, 0.08, 3.7, 1.9, 1.3, 0.0, high)
    return G


# ------------------------------------------------------------------ trabalhadores animados
# O corpo vem sem o braço direito; o braço (com a ferramenta) é um modelo à parte com o ombro na
# origem, que o jogo roda à volta do ombro (0,34; 0; 1,45 no corpo) para rachar, martelar, cavar...

def obreiro(high, rng):
    G = Geo()
    person(G, high, (0.95, 0.93, 0.9), (0.36, 0.26, 0.18), sleeves=(0.95, 0.92, 0.84), tunic_mat=TRIM, right_arm=False, stride=0.0, arms='still')
    return G


def recruta(high, rng):
    G = Geo()
    person(G, high, (0.95, 0.93, 0.9), (0.2, 0.26, 0.45), sleeves=(0.5, 0.52, 0.56), hat='capacete', tunic_mat=TRIM, right_arm=False, stride=0.0, arms='shield')
    red = (0.72, 0.1, 0.08)
    if high:
        for (w, h, z) in ((0.12, 0.52, 1.22), (0.4, 0.12, 1.3)):
            box_rot(G, (0, 0.3, z), (w, 0.03, h), CLOTH, red, rx=-0.1)
    else:
        G.quad_out([(-0.08, 0.31, 0.98), (0.08, 0.31, 0.98), (0.08, 0.31, 1.46), (-0.08, 0.31, 1.46)], (0, 1, 0), CLOTH, red)
    shield(G, (-0.5, 0.24, 1.15), (-0.3, 1, 0.1), 0.42, (0.92, 0.9, 0.84), (0.16, 0.25, 0.6))
    return G


def mulher(high, rng):
    """Mulher alentejana: saia rodada e blusa (pintáveis), avental, lenço na cabeça e cesto no braço."""
    G = Geo()
    lathe(G, (0, 0, 0), [(0.0, 0.02), (0.5, 0.02), (0.47, 0.3), (0.4, 0.75), (0.33, 1.05), (0.0, 1.08)], 12, TRIM, (0.95, 0.93, 0.9), sy=0.85)
    if high:
        for k in range(12):
            a = k * math.pi / 6
            beam(G, (math.cos(a) * 0.49, math.sin(a) * 0.42, 0.04), (math.cos(a) * 0.38, math.sin(a) * 0.33, 0.8), 0.04, 0.04, TRIM, (0.82, 0.8, 0.78))
    box_rot(G, (0, 0.36, 0.62), (0.5, 0.04, 0.8), CLOTH, (0.96, 0.94, 0.88), rx=-0.12)
    lathe(G, (0, 0, 0), [(0.0, 1.0), (0.33, 1.0), (0.35, 1.25), (0.3, 1.5), (0.15, 1.6), (0.0, 1.62)], 10, TRIM, (0.82, 0.8, 0.76), sy=0.78)
    for s in (-1, 1):
        sh = Vector((s * 0.33, 0, 1.45)); hand = Vector((s * 0.42, 0.12, 0.95))
        tube(G, sh, hand + (sh - hand).normalized() * 0.08, 0.095, 6, TRIM, (0.82, 0.8, 0.76), r1=0.08)
        ellipsoid(G, tuple(hand), 0.09, 0.09, 0.09, ROUGH, SKIN, 6, 3)
    # cesto de vime ao braço esquerdo, com pão e fruta
    lathe(G, (-0.55, 0.2, 0.72), [(0.0, 0.0), (0.18, 0.0), (0.24, 0.22), (0.0, 0.22)], 10, ROUGH, (0.72, 0.55, 0.3))
    if high:
        for k, col in enumerate(((0.85, 0.6, 0.3), (0.9, 0.2, 0.1), (0.95, 0.7, 0.15))):
            ellipsoid(G, (-0.6 + k * 0.06, 0.15 + k * 0.05, 0.98), 0.08, 0.08, 0.06, ROUGH, col, 6, 3)
        tube(G, (-0.72, 0.2, 0.92), (-0.38, 0.2, 0.92), 0.015, 4, ROUGH, (0.6, 0.45, 0.25))
    tube(G, (0, 0, 1.55), (0, 0, 1.7), 0.11, 6, ROUGH, SKIN)
    ellipsoid(G, (0, 0.0, 1.95), 0.32, 0.3, 0.34, ROUGH, SKIN, 10, 5)
    ellipsoid(G, (0, 0.28, 1.91), 0.05, 0.06, 0.07, ROUGH, (0.84, 0.58, 0.45), 6, 3)
    if high:
        for sx in (-1, 1):
            ellipsoid(G, (sx * 0.1, 0.27, 1.98), 0.032, 0.02, 0.042, DARK, (0.05, 0.04, 0.04), 6, 3)
        box_rot(G, (0, 0.28, 1.8), (0.12, 0.02, 0.025), ROUGH, (0.7, 0.3, 0.28))
    # lenço atado (escuro com pintas), a tapar o cabelo
    ellipsoid(G, (0, -0.06, 2.02), 0.35, 0.34, 0.32, CLOTH, (0.16, 0.14, 0.2), 10, 4, bottom=-0.25)
    tube(G, (0, -0.25, 1.85), (0, -0.4, 1.55), 0.12, 5, CLOTH, (0.16, 0.14, 0.2), r1=0.02)
    return G


def arm(G, sleeve=(0.95, 0.92, 0.84)):
    tube(G, (0, 0, 0), (0.05, 0.0, -0.5), 0.1, 6, CLOTH, sleeve, r1=0.085)
    ellipsoid(G, (0.05, 0.0, -0.58), 0.1, 0.1, 0.1, ROUGH, SKIN, 6, 3)


def tool_arm(kind):
    def fn(high, rng):
        G = Geo()
        arm(G, (0.5, 0.52, 0.56) if kind == 'lanca' else (0.95, 0.92, 0.84))
        hx = 0.05
        if kind == 'machado':
            tube(G, (hx, 0, -0.45), (hx, 0, -1.4), 0.035, 6, WOOD, WOOD_L)
            box_rot(G, (hx, 0.1, -1.3), (0.05, 0.3, 0.2), METAL, (0.62, 0.62, 0.66))
        elif kind == 'marreta':
            tube(G, (hx, 0, -0.45), (hx, 0, -1.3), 0.04, 6, WOOD, WOOD_L)
            G.box((hx, 0.0, -1.32), (0.18, 0.38, 0.18), METAL, (0.4, 0.4, 0.43))
        elif kind == 'martelo':
            tube(G, (hx, 0, -0.45), (hx, 0, -0.95), 0.03, 6, WOOD, WOOD_L)
            G.box((hx, 0.04, -0.97), (0.11, 0.3, 0.11), METAL, (0.3, 0.3, 0.33))
        elif kind == 'enxada':
            tube(G, (hx, 0, -0.45), (hx, 0, -1.55), 0.035, 6, WOOD, WOOD_L)
            box_rot(G, (hx, 0.14, -1.52), (0.28, 0.3, 0.035), METAL, (0.55, 0.55, 0.58), rx=0.25)
        elif kind == 'pa':
            tube(G, (hx, 0, -0.45), (hx, 0, -2.0), 0.03, 6, WOOD, WOOD_L)
            G.box((hx, 0.0, -2.18), (0.4, 0.03, 0.4), WOOD, (0.78, 0.62, 0.42))
        elif kind == 'lanca':
            spear(G, (hx, 0, 0.2), (hx, 0, -2.5), 0.03)
        return G
    return fn


# ------------------------------------------------------------------ horta, curral e cegonha a voar

def fence(G, pts, h=1.0, gap=None, step=1.1, rails=2):
    """Cerca de estacas e travessas ao longo de pts (fechada); gap = índice do lado com cancela aberta."""
    for k in range(len(pts)):
        a, b = Vector(pts[k]), Vector(pts[(k + 1) % len(pts)])
        L = (b - a).length; n = max(1, int(L / step))
        for i in range(n + 1):
            p = a.lerp(b, i / n)
            if gap == k and 0.35 < i / n < 0.65: continue
            tube(G, (p.x, p.y, -0.6), (p.x, p.y, h + 0.12), 0.06, 5, WOOD, WOOD_D)
        for r in range(rails):
            z = h * (0.45 + 0.5 * r / max(1, rails - 1))
            if gap == k:
                m1, m2 = a.lerp(b, 0.35), a.lerp(b, 0.65)
                beam(G, (a.x, a.y, z), (m1.x, m1.y, z), 0.06, 0.08, WOOD, WOOD_L)
                beam(G, (m2.x, m2.y, z), (b.x, b.y, z), 0.06, 0.08, WOOD, WOOD_L)
            else:
                beam(G, (a.x, a.y, z), (b.x, b.y, z), 0.06, 0.08, WOOD, WOOD_L)


def horta(high, rng):
    """Horta cercada: canteiros de couves, alfaces, feijoeiros em armação e abóboras, com espantalho."""
    G = Geo()
    W, D = 7.0, 5.2
    SOIL = (0.4, 0.24, 0.13)
    rows = [-1.65, -0.55, 0.55, 1.65]
    for k, y in enumerate(rows):
        block(G, 0.0, y, W - 1.4, 0.75, -0.3, 0.16, ROUGH, SOIL)
        rr = random.Random(10 + k)
        xs = [-2.6 + i * 0.58 for i in range(10)]
        for x in xs:
            x += rr.uniform(-0.06, 0.06)
            if k == 0:   # couves
                ellipsoid(G, (x, y, 0.22), 0.24, 0.24, 0.2, ROUGH, (0.32, 0.56, 0.38), 8 if high else 5, 3 if high else 2)
                if high:
                    for a in range(5):
                        aa = a * 1.257 + rr.random()
                        ellipsoid(G, (x + math.cos(aa) * 0.2, y + math.sin(aa) * 0.2, 0.22), 0.16, 0.16, 0.05, ROUGH, (0.26, 0.5, 0.32), 6, 2)
            elif k == 1:  # alfaces
                ellipsoid(G, (x, y, 0.18), 0.19, 0.19, 0.15, ROUGH, (0.55, 0.82, 0.3), 8 if high else 5, 3 if high else 2)
            elif k == 2:  # feijoeiros: as armações vêm a seguir
                pass
            else:        # abóboras entre a rama
                if rr.random() < 0.5:
                    ellipsoid(G, (x, y, 0.3), 0.26, 0.24, 0.2, ROUGH, (0.95, 0.5, 0.1), 8 if high else 5, 3 if high else 2)
                ellipsoid(G, (x + 0.25, y + 0.1, 0.2), 0.22, 0.2, 0.08, ROUGH, (0.25, 0.5, 0.18), 6 if high else 4, 2)
    for x in (-2.4, -0.8, 0.8, 2.4):   # armações de canas com feijoeiro
        y = rows[2]
        for dy in (-0.28, 0.28):
            beam(G, (x - 0.4, y + dy, 0.1), (x, y, 1.6), 0.03, 0.03, WOOD, WOOD_L)
            beam(G, (x + 0.4, y + dy, 0.1), (x, y, 1.6), 0.03, 0.03, WOOD, WOOD_L)
        ellipsoid(G, (x, y, 0.9), 0.42, 0.3, 0.62, ROUGH, (0.24, 0.52, 0.2), 8 if high else 5, 3 if high else 2)
        if high:
            rr = random.Random(int(x * 10) + 50)
            for k in range(6):
                ellipsoid(G, (x + rr.uniform(-0.35, 0.35), y + rr.uniform(-0.3, 0.3), rr.uniform(0.4, 1.3)), 0.05, 0.05, 0.05, ROUGH, (0.95, 0.95, 0.9), 6, 3)
    fence(G, [(-W / 2, -D / 2), (W / 2, -D / 2), (W / 2, D / 2), (-W / 2, D / 2)], 0.95, gap=0)
    # espantalho
    ex, ey = 2.9, 1.1
    tube(G, (ex, ey, -0.3), (ex, ey, 1.9), 0.05, 5, WOOD, WOOD_D)
    beam(G, (ex - 0.75, ey, 1.45), (ex + 0.75, ey, 1.45), 0.05, 0.05, WOOD, WOOD_D)
    lathe(G, (ex, ey, 0), [(0.0, 0.85), (0.34, 0.85), (0.3, 1.25), (0.22, 1.5), (0.0, 1.55)], 8, CLOTH, (0.8, 0.18, 0.12), sy=0.7)
    for sgn in (-1, 1):
        tube(G, (ex + sgn * 0.2, ey, 1.47), (ex + sgn * 0.7, ey, 1.42), 0.09, 6, CLOTH, (0.8, 0.18, 0.12), r1=0.07)
        ellipsoid(G, (ex + sgn * 0.8, ey, 1.4), 0.1, 0.08, 0.14, ROUGH, STRAW, 6, 3)
    ellipsoid(G, (ex, ey, 1.78), 0.2, 0.18, 0.22, CLOTH, (0.9, 0.82, 0.6), 8, 4)
    lathe(G, (ex, ey, 0), [(0.0, 1.92), (0.5, 1.92), (0.52, 1.95), (0.25, 2.0), (0.22, 2.2), (0.0, 2.22)], 10, ROUGH, (0.86, 0.72, 0.42))
    return G


def curral(high, rng):
    """Curral das ovelhas: cerca de três travessas, telheiro num canto, manjedoura com feno e bebedouro."""
    G = Geo()
    W, D = 10.0, 8.0
    fence(G, [(-W / 2, -D / 2), (W / 2, -D / 2), (W / 2, D / 2), (-W / 2, D / 2)], 1.1, gap=0, rails=3)
    # telheiro
    posts(G, [(2.0, 1.6), (4.6, 1.6)], 1.9, 0.08, base=False)
    for x in (2.0, 4.6):
        tube(G, (x, 3.7, -0.3), (x, 3.7, 2.4), 0.08, 6, WOOD, WOOD_D)
    lean_to(G, 1.7, 4.9, 1.3, 4.0, 1.9, 2.45, high, rng, '-y')
    if high:
        rr = random.Random(3)
        for k in range(50):
            box_rot(G, (rr.uniform(2.0, 4.6), rr.uniform(1.8, 3.7), 0.04), (0.6, 0.03, 0.03), ROUGH, STRAW, rz=rr.random() * 3)
    block(G, 3.3, 2.7, 2.6, 2.1, -0.2, 0.05, ROUGH, STRAW)
    # manjedoura com feno
    G.box((-2.5, 3.2, 0.45), (2.4, 0.6, 0.5), WOOD, WOOD_L, skip=('+z',))
    G.box((-2.5, 3.2, 0.72), (2.2, 0.45, 0.1), ROUGH, STRAW)
    if high:
        rr = random.Random(5)
        for k in range(30):
            box_rot(G, (-2.5 + rr.uniform(-1.0, 1.0), 3.2 + rr.uniform(-0.18, 0.18), 0.8), (0.5, 0.025, 0.025), ROUGH, STRAW, rz=rr.random() * 3, ry=rr.uniform(-0.4, 0.4))
    # bebedouro de pedra
    block(G, -3.6, -2.6, 1.6, 0.6, -0.2, 0.45, GRANITE)
    G.quad_out([(-4.3, -2.82, 0.4), (-2.9, -2.82, 0.4), (-2.9, -2.38, 0.4), (-4.3, -2.38, 0.4)], (0, 0, 1), DARK, (0.25, 0.4, 0.45))
    return G


def cegonha_voo(high, rng):
    """Cegonha a planar: asas abertas brancas com as penas de voo pretas, pescoço esticado, patas para trás."""
    G = Geo()
    WHITE, BLACK_, RED_ = (0.98, 0.97, 0.94), (0.08, 0.08, 0.09), (0.92, 0.24, 0.1)
    ellipsoid(G, (0, 0, 0), 0.17, 0.5, 0.16, DARK, WHITE, 8 if high else 6, 4 if high else 3)
    tube(G, (0, 0.42, 0.03), (0, 0.85, 0.06), 0.06, 6 if high else 4, DARK, WHITE, r1=0.05)
    ellipsoid(G, (0, 0.9, 0.07), 0.07, 0.1, 0.07, DARK, WHITE, 6, 3)
    tube(G, (0, 0.98, 0.06), (0, 1.32, 0.0), 0.035, 5 if high else 3, DARK, RED_, r1=0.004, caps=False)
    for sx in (-1, 1):
        tube(G, (sx * 0.05, -0.35, -0.05), (sx * 0.06, -1.05, -0.1), 0.02, 4 if high else 3, DARK, RED_, caps=False)
        # asa: parte de dentro branca, penas de voo pretas e "dedos" na ponta
        G.box((sx * 0.55, 0.02, 0.02), (0.8, 0.48, 0.05), DARK, WHITE)
        G.box((sx * 1.2, -0.04, 0.02), (0.5, 0.5, 0.045), DARK, BLACK_)
        if high:
            for k in range(5):
                box_rot(G, (sx * 1.52, -0.22 + k * 0.1, 0.02), (0.22, 0.07, 0.03), DARK, BLACK_, rz=sx * (0.3 - k * 0.12))
        else:
            G.box((sx * 1.53, -0.02, 0.02), (0.2, 0.42, 0.03), DARK, BLACK_)
        G.box((sx * 0.5, -0.12, 0.0), (0.7, 0.2, 0.04), DARK, BLACK_)
    box_rot(G, (0, -0.55, 0.0), (0.28, 0.2, 0.03), DARK, WHITE)
    return G


def default_boost(c, n, mat):
    if mat == TILE and n.z > 0.5: return 1.35
    return 1.0


# ------------------------------------------------------------------ adereços das vilas
# Pequenas coisas que enchem quintais, ruas e portas: lenha, barris, bancos com vasos, roupa a secar,
# poço de picota, carroça e laranjeira. Frente = -y.

def geranium_pot(G, c, s=1.0, col=(0.88, 0.16, 0.2), seed=0):
    x, y, z = c
    lathe(G, (x, y, z), [(0.0, 0.0), (0.13 * s, 0.0), (0.18 * s, 0.26 * s), (0.2 * s, 0.28 * s), (0.0, 0.28 * s)], 8, ROUGH, CLAY)
    ellipsoid(G, (x, y, z + 0.36 * s), 0.24 * s, 0.24 * s, 0.16 * s, ROUGH, (0.24, 0.5, 0.2), 7, 3)
    rr = random.Random(seed)
    for k in range(6):
        a = k * 1.05 + rr.random() * 0.5
        ellipsoid(G, (x + math.cos(a) * 0.16 * s, y + math.sin(a) * 0.16 * s, z + 0.44 * s + rr.uniform(0, 0.06) * s), 0.075 * s, 0.075 * s, 0.06 * s, ROUGH, col, 6, 3)


def lenha(high, rng):
    """Lenha empilhada contra a parede, seguras por estacas, com o cepo e o machado espetado."""
    G = Geo()
    logs(G, (0, 0.2, 0), 6, 0.12, 2.0, high, axis='x', rows=5, seed=4)
    for sx in (-1.15, 1.15):   # estacas a segurar a pilha
        tube(G, (sx, 0.2, -0.2), (sx, 0.2, 1.25), 0.05, 6, WOOD, WOOD_D)
    logs(G, (0, 0.85, 0), 4, 0.1, 1.6, high, axis='x', rows=3, seed=7, col_bark=(0.5, 0.38, 0.26))
    lathe(G, (0.0, -1.0, 0), [(0.0, 0.0), (0.3, 0.0), (0.27, 0.42), (0.0, 0.42)], 9, WOOD, WOOD_D, cols=None)
    lathe(G, (0.0, -1.0, 0.0), [(0.26, 0.425), (0.0, 0.43)], 9, ROUGH, (0.8, 0.64, 0.44))
    beam(G, (0.02, -1.0, 0.4), (0.3, -1.1, 0.95), 0.04, 0.04, WOOD, WOOD_L)
    G.box((0.02, -1.0, 0.43), (0.05, 0.18, 0.12), METAL, IRON)
    for k in range(5):   # achas soltas
        a = rng.random() * 3.0
        beam(G, (0.6 + 0.08 * k, -0.9, 0.05), (0.6 + 0.08 * k + math.cos(a) * 0.4, -0.9 + math.sin(a) * 0.4, 0.05), 0.08, 0.08, WOOD, (0.78, 0.6, 0.4))
    return G


def barris(high, rng):
    """Barris, um caixote de laranjas e sacas encostados à parede."""
    G = Geo()
    barrel(G, (-0.55, 0.1, 0), 0.34, 0.9)
    barrel(G, (0.2, 0.25, 0), 0.3, 0.8, col=(0.6, 0.42, 0.24), water=True)
    crate(G, (0.85, -0.2, 0), (0.6, 0.45, 0.36), high, rz=0.2, fill=(1.0, 0.55, 0.08), seed=2)
    sack(G, (-0.1, -0.45, 0), (0.42, 0.36, 0.5), rz=0.4)
    talha(G, (-1.15, -0.2, 0), 0.75)
    return G


def banco(high, rng):
    """Banco de granito à porta, com vasos de sardinheiras e um cântaro de barro."""
    G = Geo()
    for sx in (-0.65, 0.65):
        block(G, sx, 0, 0.22, 0.38, -0.2, 0.4, GRANITE, (1.1, 1.08, 1.02))
    block(G, 0, 0, 1.7, 0.46, 0.4, 0.5, GRANITE, (1.12, 1.1, 1.04))
    geranium_pot(G, (-1.15, 0.05, 0), 1.0, (0.9, 0.14, 0.18), 1)
    geranium_pot(G, (1.15, 0.1, 0), 0.9, (0.95, 0.4, 0.62), 2)
    geranium_pot(G, (0.45, 0.0, 0.5), 0.7, (0.92, 0.2, 0.2), 3)
    talha(G, (1.55, -0.25, 0), 0.6)
    return G


def estendal(high, rng):
    """Roupa a secar numa corda entre dois paus, com o cesto de verga no chão."""
    G = Geo()
    for sx in (-1.9, 1.9):
        tube(G, (sx, 0, -0.2), (sx, 0, 1.95), 0.05, 6, WOOD, WOOD_D)
    beam(G, (-1.9, 0, 1.85), (1.9, 0, 1.78), 0.025, 0.025, CLOTH, (0.85, 0.82, 0.74))
    cols = [(0.96, 0.95, 0.9), (0.3, 0.45, 0.78), (0.9, 0.9, 0.86), (0.82, 0.25, 0.18), (0.95, 0.8, 0.35), (0.96, 0.95, 0.9)]
    x = -1.6
    for k, c in enumerate(cols):
        w = [0.5, 0.42, 0.7, 0.36, 0.5, 0.55][k]; h = [0.8, 0.6, 0.55, 0.7, 0.45, 0.9][k]
        zt = 1.84 - (x + w / 2 + 1.9) / 3.8 * 0.07
        G.box((x + w / 2, 0, zt - h / 2), (w, 0.03, h), CLOTH, c)
        if high:
            for e in (x + 0.05, x + w - 0.05):
                G.box((e, 0, zt + 0.02), (0.03, 0.05, 0.1), WOOD, WOOD_L)
        x += w + 0.08
    lathe(G, (1.2, -0.6, 0), [(0.0, 0.0), (0.26, 0.0), (0.34, 0.28), (0.0, 0.28)], 10, ROUGH, STRAW)
    ellipsoid(G, (1.2, -0.6, 0.3), 0.24, 0.22, 0.08, CLOTH, (0.94, 0.93, 0.88), 8, 3)
    return G


def poco(high, rng):
    """Poço caiado com picota: o pau de balanço com a pedra de contrapeso e o balde na ponta."""
    G = Geo()
    lathe(G, (0, 0, 0), [(0.95, -0.2), (0.95, 0.85), (0.72, 0.9), (0.68, 0.3)], 14, CAL, (1.0, 1.0, 0.98))
    lathe(G, (0, 0, 0), [(0.98, 0.75), (0.98, 0.92), (0.7, 0.95)], 14, GRANITE, (1.1, 1.08, 1.02))
    lathe(G, (0, 0, 0), [(0.97, -0.2), (0.97, 0.22)], 14, CAL, (0.3, 0.45, 0.8))      # barra azul
    lathe(G, (0, 0, 0), [(0.68, 0.3), (0.0, 0.28)], 12, DARK, (0.08, 0.12, 0.14))
    px, pz = 1.6, 2.7
    tube(G, (px, 0, -0.2), (px, 0, pz), 0.11, 7, WOOD, WOOD_D)
    tip, back = (-0.1, 0, 4.4), (px + 1.5, 0, pz - 1.5)
    tube(G, back, tip, 0.065, 6, WOOD, WOOD_L, r1=0.045)
    boulder(G, (back[0] + 0.05, 0, back[2] - 0.25), (0.38, 0.34, 0.32), 5, 2 if high else 1)
    beam(G, tip, (-0.1, 0, 1.6), 0.02, 0.02, CLOTH, (0.6, 0.52, 0.4))
    barrel(G, (-0.1, 0, 1.25), 0.17, 0.35, col=(0.5, 0.36, 0.22))
    geranium_pot(G, (0.0, -0.92, 0), 0.9, (0.9, 0.16, 0.2), 5)
    return G


def carroca(high, rng):
    """Carroça parada com sacas de farinha, varais no chão."""
    G = Geo()
    cart(G, (-0.4, 0, 0), 0.0, high, load='sacks', seed=6)
    return G


def laranjeira(high, rng):
    """Laranjeira de quintal: copa redonda, escura e cheia de laranjas."""
    G = Geo()
    tube(G, (0, 0, -0.2), (0.05, 0, 1.2), 0.11, 7, WOOD, (0.4, 0.32, 0.24), r1=0.08)
    for a in (0.3, 2.4, 4.4):
        tube(G, (0.05, 0, 1.0), (0.05 + math.cos(a) * 0.5, math.sin(a) * 0.5, 1.6), 0.06, 5, WOOD, (0.4, 0.32, 0.24))
    rr = random.Random(9)
    blobs = [((0, 0, 2.05), (1.15, 1.1, 0.95)), ((0.5, 0.3, 1.8), (0.7, 0.7, 0.62)), ((-0.5, -0.3, 1.85), (0.7, 0.7, 0.6)), ((0.1, -0.4, 2.55), (0.6, 0.6, 0.5))]
    for (c, r) in blobs:
        ellipsoid(G, c, r[0], r[1], r[2], ROUGH, (0.16, 0.36, 0.14), 12 if high else 8, 6 if high else 4)
    for k in range(26 if high else 0):
        u = rr.uniform(0, 2 * math.pi); v = rr.uniform(-0.6, 0.9)
        cx, cy, cz = math.cos(u) * math.cos(v) * 1.1, math.sin(u) * math.cos(v) * 1.05, 2.05 + math.sin(v) * 0.9
        ellipsoid(G, (cx, cy, cz), 0.09, 0.09, 0.09, ROUGH, (1.0, 0.52, 0.06), 6, 3)
    return G


MODELS = []   # (nome, função, tamanho da textura, opções)
# edifícios com cal e telha que levam o pormenor pintado (reboco estalado, musgo nas telhas)
DETAILED = {'igreja', 'cisterna', 'lenhador', 'pedreira', 'quinta', 'moinho', 'padaria', 'corticeiro', 'mercado', 'armeiro', 'quartel', 'torre', 'poco', 'camara',
            'lagar', 'misericordia', 'polvorista', 'fundicao', 'guarita',
            'casa_pobre', 'casa_colmo', 'solar', 'solar_torre', 'telheiro', 'armazem', 'pombal', 'cavalarica', 'torre_telhado',
            'estalagem', 'comenda', 'paco', 'queijaria', 'tiro', 'cavalos'}


def make(name, fn, size, o):
    reset()
    seed = sum(map(ord, name))
    # paredes um pouco tortas nos edifícios; pessoas, animais, velas e plantas ficam direitos
    STYLE.update(wobble=o.get('wobble', 0.0 if o.get('float') else 0.06), lean=o.get('lean', 0.0 if o.get('float') else 0.005),
                 seed=seed, ramp=1.2, bevel=o.get('bevel', 0.02 if o.get('float') else 0.045))
    hi = fn(True, random.Random(seed)).build('alto', mats_high())
    lo = fn(False, random.Random(seed)).build('leve', [bake_target_mat(f'alvo{k}', None) for k in range(NMAT)])
    bpy.ops.mesh.primitive_plane_add(size=90, location=(0, 0, -0.03))  # chão para a oclusão
    hidden = None if o.get('float') else o.get('hidden', lambda c, n: c.z < -0.05 or (n.z < -0.9 and c.z < 0.12))
    unwrap(lo, 0.003, hidden=hidden, boost=o.get('boost', default_boost))
    col = new_image('cor', size); ao = new_image('ao', size, True); nm = new_image('nor', size, True); mk = new_image('mascara', size, True)
    ext, ray = o.get('ext', 0.15), o.get('ray', 0.5)
    bake(lo, hi, 'DIFFUSE', col, ext, ray, samples=1, pass_filter={'COLOR'})
    bake(lo, hi, 'AO', ao, ext, ray, samples=o.get('ao_samples', 32))
    bake(lo, hi, 'NORMAL', nm, ext, ray, samples=1)
    for k in range(NMAT): hi.data.materials[k] = flat_mat(k in o.get('tint', (TRIM,)))
    bake(lo, hi, 'DIFFUSE', mk, ext, ray, samples=1, pass_filter={'COLOR'})
    P = bake_geometry(lo, 'pos', size); N = bake_geometry(lo, 'nor', size)
    c = pixels(col)[::-1, :, :3]; a = pixels(ao)[::-1, :, 0]; n = pixels(nm)[::-1, :, :3]; m = pixels(mk)[::-1, :, 0]
    wallish = np.abs(N[..., 2]) < 0.3
    grime = 1 - 0.14 * np.clip(1 - P[..., 2] / 0.7, 0, 1) * wallish
    rgb = stylize(c, a, n, sat=o.get('sat', 1.25), cavity=o.get('cavity', 0.5), floor=o.get('floor', 0.0)) * grime[..., None]
    mask = np.clip((m - 0.5) * 4 + 0.5, 0, 1)
    if name in DETAILED: rgb = cartoon_detail(rgb, P, N, mask, seed=seed)
    rgba = np.dstack([np.clip(rgb, 0, 1), 0.5 + 0.5 * mask])
    return lo, rgba, np.clip(n, 0, 1)


def babylon(p):
    return [round(p[0], 3), round(p[2], 3), round(p[1], 3)]


def main():
    only = os.environ.get('RAIA_ONLY')
    path = os.path.join(OUT, 'edificios.json')
    info = json.load(open(path)) if os.path.exists(path) else []
    byname = {e['name']: e for e in info}
    for i, m in enumerate(MODELS):
        if m is None: continue
        name, fn, size, o = m
        if only is not None and name not in only.split(','): continue
        t0 = time.time()
        size = min(size, SIZE * size // 1024) if SIZE < 1024 else size
        lo, rgba, n = make(name, fn, size, o)
        im = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8))
        im.save(os.path.join(OUT, f'edif_{i}.webp'), quality=88, method=5, exact=True)
        im.resize((size // 2, size // 2), Image.LANCZOS).save(os.path.join(OUT, f'edif_{i}_s.webp'), quality=85, method=5, exact=True)
        Image.fromarray((n * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, f'edif_{i}_n.jpg'), quality=88)
        tris = export_mesh(lo, os.path.join(OUT, f'edif_{i}.bin'))
        e = dict(i=i, name=name, tris=tris)
        if 'smoke' in o: e['smoke'] = babylon(o['smoke'])
        if 'pivot' in o: e['pivot'] = babylon(o['pivot'])
        byname[name] = e
        print(f'{name}: {tris} triângulos, {time.time() - t0:.1f} s', flush=True)
    names = [m[0] for m in MODELS if m]
    json.dump([byname[k] for k in names if k in byname], open(path, 'w'), indent=1)
    if only is None or 'seara' in only.split(','):
        seara_tile()


MODELS += [
    ('igreja', igreja, 2048, {}),
    ('cisterna', cisterna, 1024, {}),
    ('lenhador', lenhador, 1024, dict(smoke=chimney_top(V_LENH, -2.2, 1.4))),
    ('pedreira', pedreira, 1024, dict(ext=0.35, ray=0.9)),
    ('quinta', quinta, 1024, dict(smoke=chimney_top(V_QUINTA, -6.5, 1.0))),
    ('moinho', moinho, 1024, dict(pivot=(0.0, 3.3, 9.9), wobble=0.03, lean=0.0)),
    ('moinho_velas', velas, 512, dict(ext=0.35, ray=0.8, float=True)),
    ('padaria', padaria, 1024, dict(smoke=(3.4, -0.55, 3.5))),
    ('corticeiro', corticeiro, 1024, dict(smoke=(-2.6, -3.7, 3.7))),
    ('mercado', mercado, 1024, {}),
    ('armeiro', armeiro, 1024, dict(smoke=(-4.0, 3.25, 5.7))),
    ('quartel', quartel, 1024, dict(smoke=chimney_top(V_QUART, 0.0, 2.2))),
    ('torre', torre, 1024, {}),
    ('colono', colono, 512, dict(ext=0.05, ray=0.15, float=True, ao_samples=16)),
    ('soldado', soldado, 512, dict(ext=0.05, ray=0.15, float=True, ao_samples=16)),
    ('castelhano', castelhano, 512, dict(ext=0.05, ray=0.15, float=True, ao_samples=16)),
    ('carga', carga, 256, dict(ext=0.05, ray=0.15, float=True, ao_samples=16)),
    ('esteva', esteva, 512, dict(ext=0.15, ray=0.4, ao_samples=24, wobble=0.0, lean=0.0, bevel=0.02)),
    ('penedo', penedo, 512, dict(ext=0.35, ray=0.8, wobble=0.0, lean=0.0)),
    ('porco', porco, 256, dict(ext=0.05, ray=0.15, float=True, ao_samples=16)),
    ('ovelha', ovelha, 256, dict(ext=0.12, ray=0.3, float=True, ao_samples=16, cavity=0.2, floor=0.62)),
    ('galinha', galinha, 256, dict(ext=0.04, ray=0.12, float=True, ao_samples=16)),
    ('marco', marco, 256, dict(ext=0.08, ray=0.25, wobble=0.0, lean=0.0, bevel=0.02, ao_samples=16)),
    ('obreiro', obreiro, 512, dict(ext=0.05, ray=0.15, float=True, ao_samples=16)),
    ('recruta', recruta, 512, dict(ext=0.05, ray=0.15, float=True, ao_samples=16)),
    ('mulher', mulher, 512, dict(ext=0.05, ray=0.15, float=True, ao_samples=16)),
    ('braco', tool_arm('nada'), 128, dict(ext=0.04, ray=0.1, float=True, ao_samples=8)),
    ('braco_machado', tool_arm('machado'), 128, dict(ext=0.04, ray=0.1, float=True, ao_samples=8)),
    ('braco_marreta', tool_arm('marreta'), 128, dict(ext=0.04, ray=0.1, float=True, ao_samples=8)),
    ('braco_martelo', tool_arm('martelo'), 128, dict(ext=0.04, ray=0.1, float=True, ao_samples=8)),
    ('braco_enxada', tool_arm('enxada'), 128, dict(ext=0.04, ray=0.1, float=True, ao_samples=8)),
    ('braco_pa', tool_arm('pa'), 128, dict(ext=0.04, ray=0.1, float=True, ao_samples=8)),
    ('braco_lanca', tool_arm('lanca'), 128, dict(ext=0.04, ray=0.1, float=True, ao_samples=8)),
    ('horta', horta, 1024, dict(ext=0.1, ray=0.3, wobble=0.0, lean=0.0, bevel=0.03)),
    ('curral', curral, 1024, dict(ext=0.12, ray=0.35, wobble=0.04, lean=0.0, bevel=0.03)),
    ('cegonha_voo', cegonha_voo, 256, dict(ext=0.04, ray=0.12, float=True, ao_samples=8)),
    ('lenha', lenha, 512, dict(ext=0.08, ray=0.25, wobble=0.02, lean=0.0, bevel=0.02, ao_samples=16)),
    ('barris', barris, 512, dict(ext=0.06, ray=0.2, wobble=0.0, lean=0.0, bevel=0.02, ao_samples=16)),
    ('banco', banco, 512, dict(ext=0.06, ray=0.2, wobble=0.01, lean=0.0, bevel=0.02, ao_samples=16)),
    ('estendal', estendal, 512, dict(ext=0.05, ray=0.15, wobble=0.0, lean=0.0, bevel=0.01, ao_samples=16)),
    ('poco', poco, 512, dict(ext=0.08, ray=0.25, wobble=0.02, lean=0.0, bevel=0.02, ao_samples=16)),
    ('carroca', carroca, 512, dict(ext=0.06, ray=0.2, wobble=0.0, lean=0.0, bevel=0.02, ao_samples=16)),
    ('laranjeira', laranjeira, 512, dict(ext=0.12, ray=0.35, wobble=0.0, lean=0.0, bevel=0.0, ao_samples=24, cavity=0.3)),
    ('camara', camara, 2048, dict(wobble=0.04, lean=0.003)),
    ('mula', mula, 512, dict(ext=0.08, ray=0.25, float=True, ao_samples=16)),
]

# épocas seguintes (sempre no fim da lista: o jogo guarda os modelos pelo número)
import epocas, cerco, niveis, privilegios, beleza, tropa, vila
MODELS += epocas.install(globals())
MODELS += cerco.install(globals())
MODELS += niveis.install(globals())
MODELS += privilegios.install(globals())
MODELS += beleza.install(globals())
MODELS += tropa.install(globals())
MODELS += vila.install(globals())

if __name__ == '__main__':
    main()
