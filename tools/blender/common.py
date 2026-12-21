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
        me.from_pydata(self.v, [], [f[0] for f in self.f])
        me.update()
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
    g.inputs['B'].default_value = (gain, gain, gain, 1)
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


def bake(low, high, kind, img, extrusion=0.12, ray=0.4, samples=24, pass_filter=None):
    sc = bpy.context.scene
    sc.cycles.samples = samples
    for m in low.data.materials:
        m.node_tree.nodes.active.image = img
    bpy.ops.object.select_all(action='DESELECT')
    high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    kw = dict(type=kind, use_selected_to_active=True, cage_extrusion=extrusion, max_ray_distance=ray, margin=6)
    if pass_filter: kw['pass_filter'] = pass_filter
    bpy.ops.object.bake(**kw)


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
    nt.links.new(g.outputs['Position' if what == 'pos' else 'True Normal'], vm.inputs[0])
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
