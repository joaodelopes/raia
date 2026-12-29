import { Color3, Mesh, MaterialPluginBase, Scene, StandardMaterial, VertexData, type Material, type UniformBuffer } from '@babylonjs/core';
import { hour, onHour } from './daylight';
import type { Look } from './look';
import type { Rivers } from './rivers';
import type { Terrain } from './terrain';

/** Lado de cada quadrado da neblina, até onde vai para cada lado do rio, e a altura de cada camada acima da água (m). */
const CELL = 26, REACH = 230, LAYERS = [9, 17], THIN = [12];

/**
 * Neblina da manhã deitada no vale do Sever e das ribeiras. É uma manta fina por camada, à altura certa em cada troço do
 * rio, que se desfaz onde o chão a atravessa (por isso não se vê nenhum corte na encosta). Junta-se antes de o sol nascer
 * e vai-se embora pela manhã; o resto do dia não se desenha.
 */
export function createMist(scene: Scene, look: Look, terrain: Terrain, rivers: Rivers, high: boolean): Mesh | null {
  const cells = new Set<number>(), W = 4096, n = Math.ceil(REACH / CELL), key = (i: number, j: number) => (i + W / 2) * W + j + W / 2;
  for (const l of rivers.lines) for (const p of l) {
    const ci = Math.round(p.x / CELL), cj = Math.round(p.z / CELL);
    if (cells.has(-key(ci, cj))) continue;
    cells.add(-key(ci, cj)); // (já se viu este sítio)
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) if (a * a + b * b <= n * n) cells.add(key(ci + a, cj + b));
  }
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (const h of high ? LAYERS : THIN) {
    const at = new Map<number, number>();
    const vertex = (i: number, j: number) => {
      const k = key(i, j); let v = at.get(k);
      if (v === undefined) {
        const x = i * CELL, z = j * CELL, q = rivers.level(x, z), deep = q ? q.y + h - terrain.heightAt(x, z) : 0;
        const soft = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
        v = pos.length / 3; at.set(k, v);
        pos.push(x, q ? q.y + h : 0, z); col.push(1, 1, 1, q ? soft(deep / 7.5) * soft((REACH - q.d) / 110) * soft(q.w / 9) : 0);
      }
      return v;
    };
    for (const k of cells) {
      if (k < 0) continue;
      const i = Math.floor(k / W) - W / 2, j = (k % W) - W / 2, q = [vertex(i, j), vertex(i + 1, j), vertex(i + 1, j + 1), vertex(i, j + 1)];
      if (q.some(v => col[v * 4 + 3] > 0.004)) idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  if (!idx.length) return null;
  // Só ficam os vértices que se usam.
  const keep = new Map<number, number>(), P: number[] = [], C: number[] = [], I = idx.map(v => {
    let q = keep.get(v);
    if (q === undefined) { keep.set(v, q = P.length / 3); P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); C.push(1, 1, 1, col[v * 4 + 3]); }
    return q;
  });
  const vd = new VertexData(); vd.positions = P; vd.indices = I; vd.colors = C; vd.normals = P.map((_, i) => (i % 3 === 1 ? 1 : 0));
  const mesh = new Mesh('neblina', scene), mat = new StandardMaterial('neblina', scene);
  vd.applyToMesh(mesh); mesh.hasVertexAlpha = true; mesh.isPickable = false; mesh.freezeWorldMatrix();
  mat.disableLighting = true; mat.specularColor = Color3.Black(); mat.backFaceCulling = false; mat.disableDepthWrite = true;
  new MistPlugin(mat); look.uninked(mat); mesh.material = mat;
  onHour(() => {
    const { mist, gold, night } = hour;
    mesh.setEnabled(mist > 0.01); mat.alpha = mist * (high ? 0.42 : 0.78);
    const k = high ? 0.8 : 0.96; mat.emissiveColor.set(k * (0.97 - 0.42 * night), k * (0.98 - 0.13 * gold - 0.36 * night), k * (1 - 0.27 * gold - 0.18 * night));
  });
  return mesh;
}

/** Rasga a manta em farrapos que deslizam devagar com o vento. */
class MistPlugin extends MaterialPluginBase {
  constructor(material: Material) { super(material, 'Mist', 172, { MIST: false }); this._enable(true); }
  getClassName() { return 'MistPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.MIST = true; }
  getUniforms() { return { ubo: [{ name: 'miT', size: 1, type: 'float' }], fragment: '#ifdef MIST\nuniform float miT;\n#endif\n' }; }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat('miT', (performance.now() / 1000) % 7200); }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: '#ifdef MIST\nvarying vec3 vMiPos;\n#endif\n', CUSTOM_VERTEX_MAIN_END: '#ifdef MIST\nvMiPos = worldPos.xyz;\n#endif\n' };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef MIST
varying vec3 vMiPos;
float miHash(vec2 p) { p = mod(p, 512.0); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float miNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(miHash(i), miHash(i + vec2(1.0, 0.0)), u.x), mix(miHash(i + vec2(0.0, 1.0)), miHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
#endif
`,
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `#ifdef MIST
{
  vec2 p = vMiPos.xz + vMiPos.y * 3.0;
  float n = miNoise(p / 95.0 + vec2(-miT * 0.02, miT * 0.012)) * 0.55 + miNoise(p / 37.0 + vec2(-miT * 0.05, -miT * 0.02) + 3.0) * 0.3 + miNoise(p / 14.0 - vec2(miT * 0.09, 0.0)) * 0.15;
  color.a *= smoothstep(0.3, 0.66, n);
}
#endif
`
    };
  }
}
