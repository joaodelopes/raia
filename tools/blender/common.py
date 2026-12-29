"""Utilitários para gerar modelos do Raia com o Blender (módulo bpy, sem ecrã).

Instalar uma vez:  python3 -m venv ~/bpyenv && ~/bpyenv/bin/pip install bpy
Correr:            ~/bpyenv/bin/python tools/blender/casas.py
"""
import bpy, bmesh, math, os, json, struct
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TEX = os.path.join(ROOT, 'public', 'tex')
OUT = os.path.join(ROOT, 'public', 'models')
os.makedirs(OUT, exist_ok=True)

# Estilo "livro ilustrado": paredes ligeiramente tortas (wobble, em metros), inclinação (lean, m por m de
# altura), arestas arredondadas no relevo cozido (bevel, raio em m). O mesmo deslocamento é aplicado ao
# modelo de alto pormenor e à malha leve (é função só da posição), por isso a cozedura continua alinhada.
STYLE = dict(wobble=0.0, lean=0.0, seed=0, ramp=2.0, bevel=0.0)


def _deformer():
    import random as _r
    if STYLE['wobble'] <= 0 and STYLE['lean'] <= 0: return None
    rng = _r.Random(STYLE['seed'])
    waves = []
    for axis, amp in ((0, 1.0), (1, 1.0), (2, 0.35)):
        for k in range(3):
            d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.6, 0.6))).normalized()
            waves.append((axis, amp / 3 * (1.6 if k == 0 else 0.7), d * rng.uniform(0.45, 1.1), rng.uniform(0, 6.283)))
    la = rng.uniform(0, 6.283)
    lean = Vector((math.cos(la), math.sin(la), 0)) * STYLE['lean']
    A, R = STYLE['wobble'], STYLE['ramp']

    def f(p):
        x, y, z = p
        if z <= 0: return p
        t = min(1.0, z / R); t = t * t * (3 - 2 * t)
        d = [0.0, 0.0, 0.0]
        for axis, amp, k, ph in waves:
            d[axis] += amp * math.sin(k.x * x + k.y * y + k.z * z + ph)
        return (x + (A * d[0] * t + lean.x * z), y + (A * d[1] * t + lean.y * z), z + A * d[2] * t)
    return f


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = False
    return sc


class Geo:
    """Acumula faces (com material e cor por face) para criar um objeto no fim."""

    def __init__(self):
        self.v = []      # posições
        self.f = []      # (índices, material, cor rgb, suave)

    def face(self, pts, mat, col=(1, 1, 1), smooth=False):
        base = len(self.v)
        self.v.extend([tuple(p) for p in pts])
        self.f.append((list(range(base, base + len(pts))), mat, col, smooth))

    def quad_out(self, pts, out, mat, col=(1, 1, 1)):
        """Quadrilátero/polígono plano com a normal virada para 'out'."""
        a, b, c = Vector(pts[0]), Vector(pts[1]), Vector(pts[2])
        n = (b - a).cross(c - a)
        if n.dot(Vector(out)) < 0: pts = list(reversed(pts))
        self.face(pts, mat, col)

    def box(self, c, s, mat, col=(1, 1, 1), rz=0.0, skip=()):
        """Caixa centrada em c com tamanho s (rotação rz em torno de z). skip: faces a omitir ('-z', ...)."""
        cx, cy, cz = c; sx, sy, sz = s[0] / 2, s[1] / 2, s[2] / 2
        R = Matrix.Rotation(rz, 3, 'Z')
        P = lambda x, y, z: tuple(Vector((cx, cy, cz)) + R @ Vector((x, y, z)))
        faces = {
            '+x': ([P(sx, -sy, -sz), P(sx, sy, -sz), P(sx, sy, sz), P(sx, -sy, sz)], R @ Vector((1, 0, 0))),
            '-x': ([P(-sx, -sy, -sz), P(-sx, -sy, sz), P(-sx, sy, sz), P(-sx, sy, -sz)], R @ Vector((-1, 0, 0))),
            '+y': ([P(-sx, sy, -sz), P(-sx, sy, sz), P(sx, sy, sz), P(sx, sy, -sz)], R @ Vector((0, 1, 0))),
            '-y': ([P(-sx, -sy, -sz), P(sx, -sy, -sz), P(sx, -sy, sz), P(-sx, -sy, sz)], R @ Vector((0, -1, 0))),
            '+z': ([P(-sx, -sy, sz), P(sx, -sy, sz), P(sx, sy, sz), P(-sx, sy, sz)], Vector((0, 0, 1))),
            '-z': ([P(-sx, -sy, -sz), P(-sx, sy, -sz), P(sx, sy, -sz), P(sx, -sy, -sz)], Vector((0, 0, -1))),
        }
        for k, (pts, out) in faces.items():
            if k in skip: continue
            self.quad_out(pts, out, mat, col)

    def build(self, name, mats):
        me = bpy.data.meshes.new(name)
        deform = _deformer()
        me.from_pydata([deform(p) for p in self.v] if deform else self.v, [], [fc[0] for fc in self.f])
        me.update()
        if deform:  # posição antes de entortar: as máscaras exatas (barra, cunhais) calculam-se nela
            orig = me.attributes.new('orig', 'FLOAT_VECTOR', 'POINT')
            orig.data.foreach_set('vector', [c for p in self.v for c in p])
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        for m in mats: me.materials.append(m)
        attr = me.color_attributes.new('col', 'FLOAT_COLOR', 'CORNER')
        k = 0
        for poly, (idx, mat, col, smooth) in zip(me.polygons, self.f):
            poly.material_index = mat
            poly.use_smooth = smooth
            for li in poly.loop_indices:
                attr.data[li].color = (col[0], col[1], col[2], 1)
        # junta vértices coincidentes (as faces foram criadas soltas)
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(me); bm.free()
        return ob


def image_node_mat(name, img_name, scale, emission=0.0, rough=0.9, gain=1.0):
    """Material de alto pormenor: cor por face × textura em projeção de caixa; emissão = máscara de tinta."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree; nodes = nt.nodes; links = nt.links
    bsdf = nodes.get('Principled BSDF') or nodes.new('ShaderNodeBsdfPrincipled')
    out = nodes.get('Material Output') or nodes.new('ShaderNodeOutputMaterial')
    links.new(bsdf.outputs[0], out.inputs[0])
    ca = nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'col'
    mix = nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1.0
    links.new(ca.outputs['Color'], mix.inputs['A'])
    if img_name:
        tc = nodes.new('ShaderNodeTexCoord')
        mp = nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale, scale)
        tx = nodes.new('ShaderNodeTexImage')
        tx.image = bpy.data.images.load(os.path.join(TEX, img_name + '.jpg'), check_existing=True)
        tx.projection = 'BOX'; tx.projection_blend = 0.25
        links.new(tc.outputs['Object'], mp.inputs['Vector']); links.new(mp.outputs['Vector'], tx.inputs['Vector'])
        links.new(tx.outputs['Color'], mix.inputs['B'])
    else:
        mix.inputs['B'].default_value = (1, 1, 1, 1)
    g = nodes.new('ShaderNodeMix'); g.data_type = 'RGBA'; g.blend_type = 'MULTIPLY'; g.inputs['Factor'].default_value = 1.0
    g.inputs['B'].default_value = (*gain, 1) if isinstance(gain, tuple) else (gain, gain, gain, 1)
    links.new(mix.outputs['Result'], g.inputs['A'])
    links.new(g.outputs['Result'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Emission Color'].default_value = (emission, emission, emission, 1)
    bsdf.inputs['Emission Strength'].default_value = 1.0
    return m


def bake_target_mat(name, img):
    m = bpy.data.materials.new(name)
    n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img
    m.node_tree.nodes.active = n
    return m


def new_image(name, size, data=False):
    img = bpy.data.images.new(name, size, size, alpha=False, float_buffer=False)
    if data: img.colorspace_settings.name = 'Non-Color'
    return img


def pixels(img):
    w, h = img.size
    return np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)


def unwrap(ob, margin=0.006, hidden=None, boost=None):
    """Desdobra a malha leve em UV.
    hidden(centro, normal) -> True: faces enterradas, sem área própria na textura; recebem as UV da
    face de cima com a mesma orientação (prolongam a cor da base da parede).
    boost(centro, normal, material) -> fator de escala da densidade de texels (ex.: telhado, que se vê mais)."""
    me = ob.data
    hid = [bool(hidden and hidden(p.center, p.normal)) for p in me.polygons]
    for p, hdn in zip(me.polygons, hid): p.select = not hdn
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=1.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = me.uv_layers.active.data
    if boost:
        for p, hdn in zip(me.polygons, hid):
            f = 1.0 if hdn else boost(p.center, p.normal, p.material_index)
            if f != 1.0:
                for li in p.loop_indices: uv[li].uv = uv[li].uv * f
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(rotate=True, margin=margin)
        bpy.ops.object.mode_set(mode='OBJECT')
        uv = me.uv_layers.active.data
    if any(hid):
        # UV de cada vértice (x, y) do chão, pela face visível de cima com a mesma orientação.
        top = {}
        for pi, (p, hdn) in enumerate(zip(me.polygons, hid)):
            if hdn: continue
            cen = sum((uv[li].uv for li in p.loop_indices), uv[p.loop_indices[0]].uv * 0) / len(p.loop_indices)
            for li in p.loop_indices:
                co = me.vertices[me.loops[li].vertex_index].co
                if abs(co.z) > 1e-3: continue
                top[(round(co.x, 3), round(co.y, 3), round(p.normal.x, 2), round(p.normal.y, 2))] = (pi, uv[li].uv.copy(), cen)
        for p, hdn in zip(me.polygons, hid):
            if not hdn: continue
            got = []
            for li in p.loop_indices:
                co = me.vertices[me.loops[li].vertex_index].co
                got.append(top.get((round(co.x, 3), round(co.y, 3), round(p.normal.x, 2), round(p.normal.y, 2))))
            if not any(got): continue
            if all(got) and len({g[0] for g in got}) == 1:
                for li, g in zip(p.loop_indices, got): uv[li].uv = g[1]
            else:
                # Por baixo de uma porta não há face visível: cor única, tirada junto a um canto.
                g = next(g for g in got if g)
                for li in p.loop_indices: uv[li].uv = g[1].lerp(g[2], 0.15)


def bevel_on(ob, radius):
    """Arestas arredondadas (nó Bevel do Cycles) no relevo de todos os materiais de ob; devolve como desfazer."""
    added = []
    for m in {m for m in ob.data.materials if m}:
        nt = m.node_tree
        for bsdf in [n for n in nt.nodes if n.type in ('BSDF_PRINCIPLED', 'BSDF_DIFFUSE')]:
            bv = nt.nodes.new('ShaderNodeBevel'); bv.samples = 8; bv.inputs['Radius'].default_value = radius
            inp = bsdf.inputs['Normal']
            old = inp.links[0].from_socket if inp.is_linked else None
            if old is not None: nt.links.new(old, bv.inputs['Normal'])
            nt.links.new(bv.outputs['Normal'], inp)
            added.append((nt, bv, inp, old))
    def undo():
        for nt, bv, inp, old in added:
            nt.nodes.remove(bv)
            if old is not None: nt.links.new(old, inp)
    return undo


def bake(low, high, kind, img, extrusion=0.12, ray=0.4, samples=24, pass_filter=None):
    sc = bpy.context.scene
    sc.cycles.samples = samples
    for m in low.data.materials:
        m.node_tree.nodes.active.image = img
    bpy.ops.object.select_all(action='DESELECT')
    high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    kw = dict(type=kind, use_selected_to_active=True, cage_extrusion=extrusion, max_ray_distance=ray, margin=6)
    if pass_filter: kw['pass_filter'] = pass_filter
    undo = bevel_on(high, STYLE['bevel']) if kind == 'NORMAL' and STYLE['bevel'] > 0 else None
    if undo: sc.cycles.samples = max(samples, 4)
    bpy.ops.object.bake(**kw)
    if undo: undo()


def bake_geometry(ob, what, size):
    """Coze a posição ou a normal (espaço do objeto) da própria malha leve para uma imagem float.
    Serve para calcular máscaras exatas em numpy a partir da forma conhecida do modelo."""
    img = bpy.data.images.new(what, size, size, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    saved = [m for m in ob.data.materials]
    m = bpy.data.materials.new('geo_' + what)
    nt = m.node_tree
    for nd in list(nt.nodes): nt.nodes.remove(nd)
    g = nt.nodes.new('ShaderNodeNewGeometry'); em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    # codificado em [0, 1] (a emissão não deve receber valores negativos)
    k = 1 / 32 if what == 'pos' else 0.5
    vm = nt.nodes.new('ShaderNodeVectorMath'); vm.operation = 'MULTIPLY_ADD'
    vm.inputs[1].default_value = (k, k, k); vm.inputs[2].default_value = (0.5, 0.5, 0.5)
    src = g.outputs['Position' if what == 'pos' else 'True Normal']
    if what == 'pos' and 'orig' in ob.data.attributes:
        at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'orig'; src = at.outputs['Vector']
    nt.links.new(src, vm.inputs[0])
    nt.links.new(vm.outputs[0], em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs[0])
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img; nt.nodes.active = tx
    for i in range(len(ob.data.materials)): ob.data.materials[i] = m
    bpy.context.scene.cycles.samples = 1
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=False, margin=6)
    for i, sm in enumerate(saved): ob.data.materials[i] = sm
    return (pixels(img)[::-1, :, :3] - 0.5) / k


def export_mesh(ob, path):
    """Triângulos soltos (posição, normal, uv) em coordenadas Babylon (y para cima): x, z, y do Blender."""
    me = ob.data
    me.calc_loop_triangles()
    uvl = me.uv_layers.active.data
    cn = me.corner_normals
    pos, nor, uv = [], [], []
    for tri in me.loop_triangles:
        for li in tri.loops:
            vtx = me.vertices[me.loops[li].vertex_index].co
            n = cn[li].vector
            pos += [vtx.x, vtx.z, vtx.y]; nor += [n.x, n.z, n.y]; uv += [uvl[li].uv.x, uvl[li].uv.y]
    n = len(pos) // 3
    with open(path, 'wb') as f:
        f.write(struct.pack('<I', n))
        f.write(np.array(pos, np.float32).tobytes()); f.write(np.array(nor, np.float32).tobytes()); f.write(np.array(uv, np.float32).tobytes())
    return n // 3


def _box(x, r):
    """Desfoque de caixa separável (r em píxeis) com somas acumuladas."""
    if r <= 0: return x
    for ax in (0, 1):
        c = np.cumsum(np.pad(x, [(r + 1, r) if a == ax else (0, 0) for a in range(x.ndim)], mode='edge'), axis=ax)
        n = x.shape[ax]
        x = (np.take(c, range(2 * r + 1, 2 * r + 1 + n), axis=ax) - np.take(c, range(0, n), axis=ax)) / (2 * r + 1)
    return x


def curvature(n, r=1):
    """Curvatura a partir do mapa de normais (espaço tangente, 0..1): > 0 convexo (arestas, topos), < 0 côncavo."""
    nx = _box(n[..., 0] * 2 - 1, r); ny = _box(n[..., 1] * 2 - 1, r)
    d = np.zeros_like(nx)
    d[:, 1:-1] += (nx[:, 2:] - nx[:, :-2]) * 0.5
    d[1:-1, :] -= (ny[2:, :] - ny[:-2, :]) * 0.5   # linhas de cima para baixo: v cresce para cima
    return d


SHADE = np.array([0.36, 0.27, 0.33], np.float32)  # cor das sombras cozidas: castanho-violeta, nunca cinzento


def stylize(c, a, n, sat=1.25, edge=0.28, cavity=0.5, k=3.0, floor=0.0):
    """Acabamento de pintura à mão: mais saturação, oclusão quente, arestas convexas claras e frinchas escuras."""
    lum = (c * np.array([0.3, 0.59, 0.11], np.float32)).sum(-1, keepdims=True)
    c = np.clip(lum + (c - lum) * sat, 0, 1)
    sh = SHADE + (1 - SHADE) * np.clip(a, 0, 1)[..., None] ** 0.9
    rgb = c * np.maximum(sh, floor)
    cv = np.clip(curvature(n) * k, -1, 1)[..., None]
    pos, neg = np.maximum(cv, 0), np.maximum(-cv, 0)
    lit = np.clip(a, 0, 1)[..., None] ** 2   # só nas arestas expostas
    rgb = rgb + pos * lit * edge * (np.minimum(rgb * 1.45 + 0.05, 1) - rgb)   # aresta: a mesma cor, mais clara
    rgb = rgb * (1 - neg * cavity)
    return np.clip(rgb, 0, 1)


# ------------------------------------------------------------------ pormenor pintado (estilo cartoon)

def _h3(i, j, k, seed):
    """Hash inteiro -> [0, 1) para arrays numpy."""
    h = (i.astype(np.int64) * 73856093) ^ (j.astype(np.int64) * 19349663) ^ (k.astype(np.int64) * 83492791) ^ (seed * 2654435761)
    h = (h ^ (h >> 13)) * 1274126177
    return ((h ^ (h >> 16)) & 0xFFFFFF).astype(np.float32) / 16777216.0


def vnoise3(p, seed=0):
    """Ruído de valor 3D suave (numpy), p em [..., 3]."""
    f = np.floor(p); t = p - f; t = t * t * (3 - 2 * t)
    i, j, k = f[..., 0].astype(np.int64), f[..., 1].astype(np.int64), f[..., 2].astype(np.int64)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (t[..., 0] if dx else 1 - t[..., 0]) * (t[..., 1] if dy else 1 - t[..., 1]) * (t[..., 2] if dz else 1 - t[..., 2])
                out = out + w * _h3(i + dx, j + dy, k + dz, seed)
    return out


def fbm3(p, octaves=3, seed=0):
    s, a, norm = 0, 0.5, 0
    for o in range(octaves):
        s = s + vnoise3(p * (2 ** o), seed + o * 7) * a; norm += a; a *= 0.5
    return s / norm


def cartoon_detail(rgb, P, N, mask=None, seed=1):
    """
    Pormenor pintado à mão por cima da cozedura, à maneira dos jogos de construção de reinos:
    - na cal: reboco estalado com a pedra à vista (fiadas com juntas escuras e um rebordo escuro),
      mais nos cunhais e junto ao chão, e manchas de humidade amareladas em baixo;
    - nas telhas: cada telha com o seu tom, musgo verde e líquen amarelo nas zonas baixas.
    P, N: posição e normal (Blender, z para cima) de cada texel; mask: partes pintadas (não mexer).
    """
    rgb = rgb.copy()
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    nx, ny, nz = N[..., 0], N[..., 1], N[..., 2]
    lum = rgb.mean(-1); mn = rgb.min(-1); mx = rgb.max(-1)
    painted = mask > 0.5 if mask is not None else np.zeros(x.shape, bool)
    # --- paredes caiadas (texels claros e pouco saturados, verticais)
    wall = (np.abs(nz) < 0.35) & (mn > 0.62) & (mx - mn < 0.16) & ~painted & (z > 0.05)
    u = np.where(np.abs(ny) >= np.abs(nx), x, y)
    n = fbm3(np.stack([x / 0.8, y / 0.8, z / 0.8], -1), 3, seed)
    low = np.clip(1 - z / 1.6, 0, 1)
    patch = n + 0.16 * low
    hole = wall & (patch > 0.67)
    rim = wall & (patch > 0.635) & ~hole
    # fiadas de pedra
    rh = 0.24; row = np.floor(z / rh)
    off = _h3(row.astype(np.int64), np.zeros_like(row, np.int64), np.zeros_like(row, np.int64), seed + 3)
    uu = u / 0.46 + off; col = np.floor(uu)
    fx, fz = uu - col, z / rh - row
    tone = 0.82 + 0.3 * _h3(col.astype(np.int64), row.astype(np.int64), np.zeros_like(row, np.int64), seed + 5)
    stone = np.stack([0.74 * tone, 0.66 * tone, 0.54 * tone], -1)
    joint = (fx < 0.09) | (fz < 0.14)
    stone = np.where(joint[..., None], np.array([0.36, 0.3, 0.26], np.float32), stone)
    rgb = np.where(hole[..., None], stone, rgb)
    rgb = np.where(rim[..., None], rgb * np.array([0.62, 0.56, 0.5], np.float32), rgb)
    # humidade e sujidade amarelada em baixo, às manchas
    damp = wall & ~hole & ~rim
    dn = fbm3(np.stack([x / 1.7, y / 1.7, z / 0.6], -1), 2, seed + 11)
    k = (np.clip((dn - 0.45) * 2.5, 0, 1) * low * 0.35)[..., None]
    rgb = np.where(damp[..., None], rgb * (1 - k) + rgb * np.array([0.88, 0.8, 0.6], np.float32) * k, rgb)
    # --- telhados (texels alaranjados virados para cima)
    roof = (nz > 0.3) & (rgb[..., 0] > rgb[..., 2] * 1.35) & (rgb[..., 0] > 0.3) & ~painted
    ti = np.floor(x / 0.42).astype(np.int64); tj = np.floor(y / 0.32).astype(np.int64)
    tt = _h3(ti, tj, np.floor(z / 2.0).astype(np.int64), seed + 17)
    tile = np.stack([0.86 + 0.26 * tt, 0.82 + 0.22 * tt, 0.8 + 0.18 * tt], -1)
    tile = np.where((tt > 0.86)[..., None], np.array([0.78, 0.62, 0.52], np.float32), tile)   # telha velha, desbotada
    rgb = np.where(roof[..., None], np.clip(rgb * tile, 0, 1), rgb)
    mn_ = fbm3(np.stack([x / 1.1, y / 1.1, z / 1.1], -1), 3, seed + 23)
    moss = roof & (mn_ > 0.6)
    km = np.clip((mn_ - 0.6) * 6, 0, 0.75)[..., None]
    rgb = np.where(moss[..., None], rgb * (1 - km) + np.array([0.38, 0.46, 0.16], np.float32) * km, rgb)
    sp = vnoise3(np.stack([x / 0.09, y / 0.09, z / 0.09], -1), seed + 29)
    lich = roof & (sp > 0.84)
    rgb = np.where(lich[..., None], rgb * 0.4 + np.array([0.86, 0.78, 0.36], np.float32) * 0.6, rgb)
    return np.clip(rgb, 0, 1).astype(np.float32)
