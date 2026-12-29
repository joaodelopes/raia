import { MaterialPluginBase, type Material, type UniformBuffer } from '@babylonjs/core';
import { hour } from './daylight';

/**
 * O que se vê das estações: um só estado, lido por todos os materiais que mudam com o ano (chão, copas, telhados,
 * searas), e quem mais quiser mudar com ele (luz, ervas, bichos) inscreve-se em `onSeason`.
 */
export const seen = {
  /** Peso de cada estação (primavera, verão, outono, inverno); somam 1. */
  w: [1, 0, 0, 0] as [number, number, number, number],
  /** Neve no chão, de 0 a 1: só cai no inverno, e muito mais na serra do que na planície. */
  snow: 0,
  /** Alturas (m) onde a neve começa a pegar e onde já cobre quase tudo. */
  low: 0, high: 1
};
const heard: (() => void)[] = [];
export const onSeason = (f: () => void) => { heard.push(f); f(); };

/** `index` é a estação de agora e `turn` (0 a 1) quanto já se nota da seguinte; `cold` diz quanta neve cai nesta terra. */
export function showSeason(index: number, turn: number, cold: number) {
  const k = turn * turn * (3 - 2 * turn), w = [0, 0, 0, 0] as typeof seen.w;
  w[index % 4] += 1 - k; w[(index + 1) % 4] += k;
  if (w.every((v, i) => Math.abs(v - seen.w[i]) < 0.004)) return;
  seen.w = w; seen.snow = w[3] * cold;
  for (const f of heard) f();
}
/** Cor da sombra de uma nuvem a passar (no chão, nas casas e nas copas): um pouco azulada. */
export const CLOUD = 'vec3(0.83, 0.87, 0.94)';
/** O valor de cada estação, misturado como a paisagem o está. */
export const blend = (v: readonly number[]) => v.reduce((a, x, i) => a + x * seen.w[i], 0);

/** Neve por cima do que estiver virado para o céu, em manchas; partilhada por telhados, copas e pedras. */
const SNOW = `
float snHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float snNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(snHash(i), snHash(i + vec2(1.0, 0.0)), u.x), mix(snHash(i + vec2(0.0, 1.0)), snHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

/** Neve nos telhados, nas ameias e nas pedras. */
export class SnowPlugin extends MaterialPluginBase {
  constructor(material: Material, private amount = 1) {
    super(material, 'Snow', 210, { SNOWY: false });
    this._enable(true);
  }
  getClassName() { return 'SnowPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.SNOWY = true; }
  getUniforms() { return { ubo: [{ name: 'snowK', size: 4, type: 'vec4' }], fragment: '#ifdef SNOWY\nuniform vec4 snowK;\n#endif\n' }; }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat4('snowK', seen.snow * this.amount, seen.low, seen.high, seen.w[3]); }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef SNOWY\n${SNOW}\n#endif\n`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#ifdef SNOWY
if (snowK.x > 0.004) {
  // Uma manta quase inteira, que só abre em clareiras redondas; a borda, em sombra, dá-lhe grossura.
  float up = smoothstep(0.34, 0.5, normalize(vNormalW).y);
  float n = snNoise(vPositionW.xz * 0.32 + vPositionW.y * 0.2) * 0.75 + snNoise(vPositionW.xz * 1.1 + vPositionW.y) * 0.25;
  float k = snowK.x * (1.6 + 0.35 * smoothstep(snowK.y, snowK.z, vPositionW.y)) + n - 1.08;
  float c = up * smoothstep(0.0, 0.05, k);
  baseColor.rgb = mix(baseColor.rgb, mix(vec3(0.66, 0.75, 0.92), vec3(0.97, 0.97, 0.98), smoothstep(0.02, 0.2, k)) * (0.86 + 0.22 * smoothstep(0.1, 0.6, dot(baseColor.rgb, vec3(0.4, 0.5, 0.1)))), c * 0.95);
}
#endif
`
    };
  }
}

/**
 * Copas pelas estações. O alfa da cor dos vértices diz que árvore é (ver LEAF_KIND): as de folha caduca rebentam em
 * verde claro (e algumas em flor), douram no outono e no inverno ficam quase sem folha; sobreiros, azinheiras e
 * oliveiras são verdes todo o ano.
 */
export const LEAF_KIND: Record<string, number> = { sobreiro: 0.9, azinheira: 0.9, oliveira: 0.75, castanheiro: 0.55, freixo: 0.35 };
export class LeafSeasonPlugin extends MaterialPluginBase {
  constructor(material: Material) {
    super(material, 'LeafSeason', 205, { LEAFSEASON: false });
    this._enable(true);
  }
  getClassName() { return 'LeafSeasonPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.LEAFSEASON = true; }
  getUniforms() { return { ubo: [{ name: 'leafS', size: 4, type: 'vec4' }, { name: 'leafN', size: 4, type: 'vec4' }], vertex: '#ifdef LEAFSEASON\nuniform vec4 leafS;\n#endif\n', fragment: '#ifdef LEAFSEASON\nuniform vec4 leafS;\nuniform vec4 leafN;\n#endif\n' }; }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat4('leafS', ...seen.w); ubo.updateFloat4('leafN', seen.snow, seen.low, seen.high, hour.night); }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: '#ifdef LEAFSEASON\nvarying vec4 vLeafO;\nvarying float vLeafK;\n#endif\n',
      // No inverno as folhas somem-se de vez e ficam os ramos; no resto do ano são eles que se escondem dentro do tronco.
      CUSTOM_VERTEX_UPDATE_POSITION: '#ifdef LEAFSEASON\nif (color.a < 0.28) positionUpdated = mix(vec3(0.0, 2.0, 0.0), positionUpdated, smoothstep(0.12, 0.45, leafS.w)); else if (color.a < 0.65 && leafS.w > 0.9) positionUpdated = vec3(0.0);\n#endif\n',
      // (posição em relação ao pé da árvore, para os buracos da copa não andarem com o vento, e um número por árvore)
      CUSTOM_VERTEX_MAIN_END: '#ifdef LEAFSEASON\nvLeafO = vec4(positionUpdated * length(finalWorld[1].xyz), fract(sin(dot(floor(finalWorld[3].xz * 2.0), vec2(12.9898, 78.233))) * 43758.5453));\nvLeafK = color.a;\n#endif\n'
    };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef LEAFSEASON
varying vec4 vLeafO;
varying float vLeafK;
${SNOW}
#endif
`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#ifdef LEAFSEASON
{
  float kind = vLeafK, id = vLeafO.w, lum = dot(baseColor.rgb, vec3(0.3, 0.55, 0.15));
  if (kind < 0.97) {
    float n = snNoise(vLeafO.xz * 0.9 + vLeafO.y * 0.7) * 0.6 + snNoise(vLeafO.zy * 2.1 + vLeafO.x) * 0.4;
    if (kind < 0.28) baseColor.rgb = vec3(0.47, 0.37, 0.3) * (0.85 + 0.3 * id);
    else if (kind < 0.65) {
      // De folha caduca: cada árvore com o seu tom, entre o amarelo, o laranja e o vermelho tijolo.
      vec3 fall = id < 0.45 ? mix(vec3(1.78, 1.12, 0.2), vec3(1.72, 0.76, 0.14), id / 0.45) : mix(vec3(1.72, 0.76, 0.14), vec3(1.42, 0.4, 0.17), (id - 0.45) / 0.55);
      fall *= 0.68 + 0.42 * n;
      vec3 bud = baseColor.rgb * vec3(1.02, 0.95, 0.84);
      if (kind < 0.45 && id < 0.26) bud = mix(bud, vec3(1.75, 1.14, 1.28) * (0.42 + 0.5 * lum), smoothstep(0.36, 0.56, n) * 0.85); // amendoeiras em flor
      vec3 bare = vec3(0.88, 0.68, 0.53) * (0.35 + 0.75 * lum);
      baseColor.rgb = bud * leafS.x + baseColor.rgb * leafS.y + fall * (0.3 + 0.95 * lum) * leafS.z + bare * leafS.w;
      if (n < 1.15 * leafS.w + 0.2 * leafS.z - 0.06) discard;
    } else {
      baseColor.rgb *= vec3(1.05, 1.06, 0.98) * leafS.x + vec3(1.06, 0.96, 0.8) * leafS.y + vec3(0.98, 0.84, 0.76) * leafS.z + vec3(0.74, 0.78, 0.98) * leafS.w;
    }
    if (leafN.x > 0.004) {
      // Um barrete branco no alto de cada bola de folhas, com a borda aos recortes.
      float k = leafN.x * (0.8 + 0.4 * smoothstep(leafN.y, leafN.z, vPositionW.y)), up = normalize(vNormalW).y + (n - 0.5) * 0.7 - (1.15 - k * 0.9);
      baseColor.rgb = mix(baseColor.rgb, mix(vec3(0.6, 0.72, 0.9), vec3(0.95, 0.96, 0.97), smoothstep(0.02, 0.22, up)) * 0.9, smoothstep(0.0, 0.06, up) * 0.96);
    }
  }
  // De noite as copas apagam-se com o resto da paisagem (o verde delas parecia aceso).
  baseColor.rgb *= mix(vec3(1.0), vec3(0.46, 0.58, 0.8), leafN.w);
}
#endif
`
    };
  }
}
