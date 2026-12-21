import { MaterialPluginBase, StandardMaterial, Scene, Texture, UniformBuffer, Color3 } from '@babylonjs/core';
import { tex } from './textures';

/**
 * Mistura de texturas do terreno (erva, erva seca, terra e rocha), com pesos por vértice
 * no atributo "splat" (x = erva seca, y = terra, z = rocha; o resto é erva).
 * Cada textura é lida a duas escalas para não se ver a repetição; a rocha é projetada
 * pelos três eixos nas encostas (só em qualidade alta).
 */
class SplatPlugin extends MaterialPluginBase {
  constructor(material: StandardMaterial, private t: Texture[], private high: boolean, private nt: Texture[] = []) {
    super(material, 'Splat', 200, { SPLAT: false, SPLAT_HIGH: false });
    this._enable(true);
  }
  getClassName() { return 'SplatPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.SPLAT = true; defines.SPLAT_HIGH = this.high; }
  getAttributes(attributes: string[]) { attributes.push('splat'); }
  getSamplers(samplers: string[]) {
    samplers.push('spGrass', 'spDry', 'spDirt', 'spRock');
    if (this.high) samplers.push('spGrassN', 'spDryN', 'spDirtN', 'spRockN');
  }
  getUniforms() {
    return {
      ubo: [{ name: 'spScale', size: 4, type: 'vec4' }, { name: 'spTime', size: 1, type: 'float' }],
      fragment: '#ifdef SPLAT\nuniform vec4 spScale;\nuniform float spTime;\n#endif\n'
    };
  }
  bindForSubMesh(ubo: UniformBuffer) {
    ubo.updateFloat4('spScale', 1 / 7, 1 / 37, 1 / 16, 1.0);
    ubo.updateFloat('spTime', performance.now() / 1000);
    ubo.setTexture('spGrass', this.t[0]);
    ubo.setTexture('spDry', this.t[1]);
    ubo.setTexture('spDirt', this.t[2]);
    ubo.setTexture('spRock', this.t[3]);
    if (this.high) {
      ubo.setTexture('spGrassN', this.nt[0]);
      ubo.setTexture('spDryN', this.nt[1]);
      ubo.setTexture('spDirtN', this.nt[2]);
      ubo.setTexture('spRockN', this.nt[3]);
    }
  }
  getCustomCode(shaderType: string): { [pointName: string]: string } {
    if (shaderType === 'vertex') {
      return {
        CUSTOM_VERTEX_DEFINITIONS: '#ifdef SPLAT\nattribute vec4 splat;\nvarying vec4 vSplat;\nvarying vec3 vSpPos;\n#endif\n',
        CUSTOM_VERTEX_MAIN_END: '#ifdef SPLAT\nvSplat = splat;\nvSpPos = worldPos.xyz;\n#endif\n'
      };
    }
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef SPLAT
varying vec4 vSplat;
varying vec3 vSpPos;
uniform sampler2D spGrass;
uniform sampler2D spDry;
uniform sampler2D spDirt;
uniform sampler2D spRock;
#ifdef SPLAT_HIGH
uniform sampler2D spGrassN;
uniform sampler2D spDryN;
uniform sampler2D spDirtN;
uniform sampler2D spRockN;
#endif
vec3 spTwo(sampler2D s, vec2 p) {
  vec3 a = texture2D(s, p * spScale.x).rgb;
  vec3 b = texture2D(s, vec2(p.y, -p.x) * spScale.y + 0.31).rgb;
  return mix(a, b, 0.45);
}
float spLum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }
float spHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float spNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(spHash(i), spHash(i + vec2(1.0, 0.0)), u.x), mix(spHash(i + vec2(0.0, 1.0)), spHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
#endif
`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#ifdef SPLAT
{
  vec2 p = vSpPos.xz;
  vec3 g = spTwo(spGrass, p);
  vec3 d = spTwo(spDry, p + 17.0);
  vec3 e = spTwo(spDirt, p * 0.9 + 5.0);
#ifdef SPLAT_HIGH
  vec3 bw = pow(abs(normalW), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
  vec3 r = texture2D(spRock, vSpPos.zy * spScale.z).rgb * bw.x
         + texture2D(spRock, vSpPos.xz * spScale.z).rgb * bw.y
         + texture2D(spRock, vSpPos.xy * spScale.z).rgb * bw.z;
#else
  vec3 r = texture2D(spRock, vSpPos.xz * spScale.z).rgb;
#endif
  vec4 w = vec4(max(0.0, 1.0 - vSplat.x - vSplat.y - vSplat.z), vSplat.x, vSplat.y, vSplat.z);
  // Variação em grande: o prado tem zonas mais verdes e frescas, outras mais amarelas, e manchas de erva seca.
  float m1 = spNoise(p / 70.0) * 0.65 + spNoise(p / 23.0) * 0.35;
  float m2 = spNoise(p / 31.0 + 7.3) * 0.7 + spNoise(p / 9.0 + 3.1) * 0.3;
  g *= mix(vec3(0.84, 0.98, 0.9), vec3(1.14, 1.06, 0.8), m1);
  r *= vec3(1.14, 1.07, 0.98);   // granito quente e claro, não cinzento-esverdeado
  e *= vec3(1.12, 0.98, 0.84);   // terra avermelhada do Alentejo
  d *= mix(vec3(0.95, 0.95, 0.98), vec3(1.06, 1.02, 0.9), m1);
  float dry = smoothstep(0.56, 0.78, m2) * 0.75;
  w.y += w.x * dry; w.x *= 1.0 - dry;
  // Mistura por "altura": as zonas claras de cada textura ganham, para transições recortadas.
  vec4 h = vec4(spLum(g), spLum(d) * 0.9, spLum(e) * 1.1, spLum(r) * 1.2);
  w = max(vec4(0.0), w + h * 0.6 - 0.25);
  w = w * w * w;
  w /= max(1e-4, w.x + w.y + w.z + w.w);
  baseColor.rgb *= (g * w.x + d * w.y + e * w.z + r * w.w) * spScale.w;
  float spNear = 1.0 - smoothstep(70.0, 320.0, length(vSpPos - vEyePosition.xyz));
#ifdef SPLAT_HIGH
  // Relevo de cada textura (erva, terra, pedra) para o sol pegar nos tufos e nas pedras; some ao longe.
  vec3 nt = (texture2D(spGrassN, p * spScale.x).xyz * 2.0 - 1.0) * w.x
          + (texture2D(spDryN, (p + 17.0) * spScale.x).xyz * 2.0 - 1.0) * w.y
          + (texture2D(spDirtN, (p * 0.9 + 5.0) * spScale.x).xyz * 2.0 - 1.0) * w.z
          + (texture2D(spRockN, vSpPos.xz * spScale.z).xyz * 2.0 - 1.0) * w.w;
  vec3 spT = normalize(vec3(1.0, 0.0, 0.0) - normalW * normalW.x);
  vec3 spB = cross(spT, normalW);
  normalW = normalize(normalW + (spT * nt.x + spB * nt.y) * 1.1 * spNear);
#endif
  // Vento: rajadas a varrer a erva, em faixas mais claras que passam depressa.
  vec2 wp = p + vec2(-9.0, -5.8) * spTime;
  float gust = spNoise(wp / 38.0) * 0.6 + spNoise(vec2(wp.x * 0.6 + wp.y * 0.8, wp.y * 0.6 - wp.x * 0.8) / 11.0 + 2.3) * 0.4;
  float sheen = smoothstep(0.56, 0.82, gust) * (w.x + w.y * 0.8);
  baseColor.rgb = mix(baseColor.rgb, baseColor.rgb * vec3(1.16, 1.18, 1.02) + vec3(0.015, 0.02, 0.0), sheen * 0.6);
  // Sombras de nuvens a passar devagar com o vento (de sudoeste).
  vec2 cp = p + vec2(-5.0, -3.2) * spTime;
  float cl = spNoise(cp / 230.0) * 0.7 + spNoise(cp / 75.0 + 4.7) * 0.3;
  baseColor.rgb *= mix(1.0, 0.74, smoothstep(0.58, 0.74, cl));
}
#endif
`
    };
  }
}

export function createTerrainMaterial(scene: Scene, high: boolean): StandardMaterial {
  const m = new StandardMaterial('terreno', scene);
  m.specularColor = Color3.Black();
  m.diffuseColor = Color3.White();
  const t = ['erva', 'erva_seca', 'terra', 'rocha'].map(n => tex(n, scene));
  const nt = high ? ['erva_n', 'erva_seca_n', 'terra_n', 'rocha_n'].map(n => tex(n, scene)) : [];
  new SplatPlugin(m, t, high, nt);
  return m;
}
