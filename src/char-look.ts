import { MaterialPluginBase, StandardMaterial, type AbstractMesh, type Material } from '@babylonjs/core';
import { skins } from './skins';

/**
 * Um edifício que ardeu: fuligem por cima do que está pintado e, quando os estragos são grandes, buracos no telhado e
 * nas paredes com a borda em carvão. O desenho dos buracos vem de um ruído no espaço do modelo, mais forte em cima,
 * e muda de casa para casa. Com a fase −1 não ardeu nada: é uma oficina parada, com as cores apagadas.
 */
class CharPlugin extends MaterialPluginBase {
  constructor(material: Material, private stage: number) {
    super(material, 'Char', 220, { CHAR: 0 });
    this._enable(true);
  }
  getClassName() { return 'CharPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.CHAR = this.stage; }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: '#if CHAR > 0\nvarying vec4 vChar;\n#endif\n',
      CUSTOM_VERTEX_MAIN_END: '#if CHAR > 0\nvChar = vec4(position, fract(sin(dot(finalWorld[3].xz, vec2(39.35, 11.13))) * 4375.85) * 40.0);\n#endif\n'
    };
    if (this.stage < 0) return { CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#if CHAR < 0
baseColor.rgb = mix(vec3(dot(baseColor.rgb, vec3(0.3, 0.55, 0.15))) * vec3(0.93, 0.97, 1.1), baseColor.rgb, 0.34) * 0.7;
#endif
` };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#if CHAR > 0
varying vec4 vChar;
float chHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float chNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(chHash(i), chHash(i + vec3(1,0,0)), f.x), mix(chHash(i + vec3(0,1,0)), chHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(chHash(i + vec3(0,0,1)), chHash(i + vec3(1,0,1)), f.x), mix(chHash(i + vec3(0,1,1)), chHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
#endif
`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#if CHAR > 0
{
  vec3 q = vChar.xyz + vChar.w;
  float n = chNoise(q * 0.42) * 0.62 + chNoise(q * 1.3) * 0.26 + chNoise(q * 3.7) * 0.12, up = smoothstep(0.8, 6.5, vChar.y);
#if CHAR == 1
  float soot = smoothstep(0.52, 0.72, n + up * 0.12) * 0.8;
#else
#if CHAR == 2
  float edge = 0.76 - up * 0.17;
#else
  float edge = 0.62 - up * 0.16;
#endif
  if (n > edge && vChar.y > 0.7) discard;
  float soot = max(smoothstep(edge - 0.3, edge - 0.05, n), 0.25);
#endif
  float grey = dot(baseColor.rgb, vec3(0.3, 0.55, 0.15));
  baseColor.rgb = mix(baseColor.rgb, vec3(0.13, 0.1, 0.085) + grey * 0.16, soot);
#if CHAR > 1
  // Pela borda dos buracos vê-se o avesso das paredes, tudo em carvão.
  if (dot(vNormalW, viewDirectionW) < 0.0) baseColor.rgb = vec3(0.1, 0.075, 0.06);
#endif
}
#endif
`
    };
  }
}

const made = new Map<string, { mat: StandardMaterial; from: StandardMaterial }>();
/** Veste um edifício conforme os estragos (0: como novo; −1: parado). `dress` faz um material igual a este, com o que os modelos levam. */
export function char(meshes: AbstractMesh[], stage: number, dress: (from: StandardMaterial) => StandardMaterial) {
  for (const m of meshes) {
    const now = m.material as StandardMaterial | null, meta = (m.reservedDataStore ??= {}) as { whole?: StandardMaterial };
    if (!(now instanceof StandardMaterial)) continue;
    const from = (meta.whole ??= now);
    if (!stage) { m.material = from; delete meta.whole; continue; }
    const key = `${from.uniqueId}/${stage}`;
    let e = made.get(key);
    if (!e) {
      void skins.wear(from);
      const mat = dress(from);
      mat.name = `${from.name}_ardido${stage}`;
      new CharPlugin(mat, stage);
      if (stage > 1) mat.backFaceCulling = false;
      made.set(key, e = { mat, from });
    }
    m.material = e.mat;
  }
}
/** As imagens de um modelo podem chegar depois: os ardidos seguem o inteiro. */
export function syncChar() {
  for (const { mat, from } of made.values()) if (mat.diffuseTexture !== from.diffuseTexture) { mat.diffuseTexture = from.diffuseTexture; mat.bumpTexture = from.bumpTexture; }
}
