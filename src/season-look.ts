import { MaterialPluginBase, type Material, type UniformBuffer } from '@babylonjs/core';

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
export const CLOUD = 'vec3(0.75, 0.8, 0.88)';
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
  float up = smoothstep(0.42, 0.72, normalize(vNormalW).y);
  float n = snNoise(vPositionW.xz * 0.45) * 0.6 + snNoise(vPositionW.xz * 1.7 + vPositionW.y) * 0.4;
  float k = snowK.x * (0.85 + 0.35 * smoothstep(snowK.y, snowK.z, vPositionW.y));
  baseColor.rgb = mix(baseColor.rgb, vec3(0.93, 0.96, 1.0), up * smoothstep(0.92 - k, 1.12 - k, n + 0.12) * 0.94);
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
  getUniforms() { return { ubo: [{ name: 'leafS', size: 4, type: 'vec4' }, { name: 'leafN', size: 4, type: 'vec4' }], fragment: '#ifdef LEAFSEASON\nuniform vec4 leafS;\nuniform vec4 leafN;\n#endif\n' }; }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat4('leafS', ...seen.w); ubo.updateFloat4('leafN', seen.snow, seen.low, seen.high, 0); }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: '#ifdef LEAFSEASON\nvarying vec4 vLeafO;\nvarying float vLeafK;\n#endif\n',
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
    if (kind < 0.65) {
      // De folha caduca: cada árvore com o seu tom, entre o amarelo, o laranja e o vermelho tijolo.
      vec3 fall = id < 0.45 ? mix(vec3(2.05, 1.38, 0.24), vec3(2.0, 0.95, 0.18), id / 0.45) : mix(vec3(2.0, 0.95, 0.18), vec3(1.55, 0.5, 0.2), (id - 0.45) / 0.55);
      fall *= 0.78 + 0.5 * n;
      vec3 bud = baseColor.rgb * vec3(1.16, 1.14, 0.86);
      if (kind < 0.45 && id < 0.5) bud = mix(bud, (id < 0.25 ? vec3(2.1, 1.42, 1.62) : vec3(2.0, 1.92, 1.86)) * (0.45 + 0.5 * lum), smoothstep(0.32, 0.5, n) * 0.92); // fruteiras em flor
      vec3 bare = vec3(1.02, 0.72, 0.5) * (0.35 + 0.75 * lum);
      baseColor.rgb = bud * leafS.x + baseColor.rgb * leafS.y + fall * (0.3 + 0.95 * lum) * leafS.z + bare * leafS.w;
      if (n < 0.62 * leafS.w + 0.2 * leafS.z - 0.06) discard;
    } else {
      baseColor.rgb *= vec3(1.05, 1.06, 0.98) * leafS.x + vec3(1.06, 0.96, 0.8) * leafS.y + vec3(0.98, 0.84, 0.76) * leafS.z + vec3(0.74, 0.78, 0.98) * leafS.w;
    }
    if (leafN.x > 0.004) {
      float k = leafN.x * (0.7 + 0.45 * smoothstep(leafN.y, leafN.z, vPositionW.y));
      baseColor.rgb = mix(baseColor.rgb, vec3(0.93, 0.96, 1.0) * 0.86, smoothstep(0.3, 0.75, normalize(vNormalW).y) * smoothstep(0.86 - k, 1.08 - k, n + 0.14) * 0.9);
    }
  }
}
#endif
`
    };
  }
}
