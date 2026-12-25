import { MaterialPluginBase, StandardMaterial, Scene, Texture, UniformBuffer, Color3 } from '@babylonjs/core';
import { tex } from './textures';
import { CLOUD, seen } from './season-look';

/**
 * Mistura de texturas do terreno (erva, erva seca, terra e rocha), com pesos por vértice
 * no atributo "splat" (x = erva seca, y = terra, z = rocha, w = chão cuidado, sem mato; o resto é erva).
 * Cada textura é lida a duas escalas para não se ver a repetição; a rocha é projetada
 * pelos três eixos nas encostas (só em qualidade alta).
 */
class SplatPlugin extends MaterialPluginBase {
  constructor(material: StandardMaterial, private t: Texture[], private high: boolean, private nt: Texture[] = [], private fields?: TerrainFields) {
    super(material, 'Splat', 200, { SPLAT: false, SPLAT_HIGH: false, SPLAT_FIELDS: false });
    this._enable(true);
  }
  getClassName() { return 'SplatPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.SPLAT = true; defines.SPLAT_HIGH = this.high; defines.SPLAT_FIELDS = !!this.fields; }
  getAttributes(attributes: string[]) { attributes.push('splat'); }
  getSamplers(samplers: string[]) {
    samplers.push('spGrass', 'spDry', 'spDirt', 'spRock', 'spMantle');
    if (this.high) samplers.push('spGrassN', 'spDryN', 'spDirtN', 'spRockN');
    if (this.fields) samplers.push('fdTex');
  }
  getUniforms() {
    return {
      ubo: [{ name: 'spScale', size: 4, type: 'vec4' }, { name: 'spTime', size: 1, type: 'float' }, { name: 'fdGrid', size: 4, type: 'vec4' }, { name: 'fdSize', size: 4, type: 'vec4' }, { name: 'spYear', size: 4, type: 'vec4' }, { name: 'spSnow', size: 4, type: 'vec4' }],
      fragment: '#ifdef SPLAT\nuniform vec4 spScale;\nuniform float spTime;\nuniform vec4 fdGrid;\nuniform vec4 fdSize;\nuniform vec4 spYear;\nuniform vec4 spSnow;\n#endif\n'
    };
  }
  bindForSubMesh(ubo: UniformBuffer) {
    ubo.updateFloat4('spScale', 1 / 7, 1 / 37, 1 / 16, 1.0);
    ubo.updateFloat('spTime', performance.now() / 1000);
    ubo.updateFloat4('spYear', ...seen.w);
    ubo.updateFloat4('spSnow', seen.snow, seen.low, seen.high, 0);
    ubo.setTexture('spGrass', this.t[0]);
    ubo.setTexture('spDry', this.t[1]);
    ubo.setTexture('spDirt', this.t[2]);
    ubo.setTexture('spRock', this.t[3]);
    ubo.setTexture('spMantle', this.t[4]);
    if (this.fields) {
      ubo.setTexture('fdTex', this.fields.tex);
      ubo.updateFloat4('fdGrid', ...this.fields.grid);
      ubo.updateFloat4('fdSize', ...this.fields.size);
    }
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
uniform sampler2D spMantle;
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
#ifdef SPLAT_FIELDS
uniform sampler2D fdTex;
// Parcela em p (metros): x = tipo, y = tom, z = ângulo dos regos, w = distância à fronteira (m).
float fdS(float x, float per) { return mod(x, per * 6.2831853) / per; }
vec4 fdField(vec2 p0) {
  // mesma deformação que warp() em fields.ts (argumentos reduzidos para o seno ser exato em float)
  vec2 p = p0 + vec2(9.0 * sin(fdS(p0.y, 41.0) + 1.3) + 3.2 * sin(fdS(p0.x, 13.0) + fdS(p0.y, 17.0)),
                     9.0 * sin(fdS(p0.x, 37.0) + 0.7) + 3.2 * sin(fdS(p0.y, 11.0) - fdS(p0.x, 15.0)));
  vec2 g = (p - fdGrid.xy) / fdGrid.z;
  vec2 c = floor(g);
  float d1 = 1e9, d2 = 1e9;
  vec2 p1 = vec2(0.0), p2 = vec2(0.0);
  vec4 t1 = vec4(0.0);
  for (int dj = -1; dj <= 1; dj++) {
    for (int di = -1; di <= 1; di++) {
      vec2 ij = c + vec2(float(di), float(dj));
      if (ij.x < 0.0 || ij.y < 0.0 || ij.x >= fdSize.x || ij.y >= fdSize.y) continue;
      vec4 t = texture2D(fdTex, (ij + 0.5) * fdSize.zw);
      vec2 q = ij + 0.15 + 0.7 * t.rg;
      vec2 dv = q - g;
      float d = dot(dv, dv);
      if (d < d1) { d2 = d1; p2 = p1; d1 = d; p1 = q; t1 = t; }
      else if (d < d2) { d2 = d; p2 = q; }
    }
  }
  float edge = dot(g - (p1 + p2) * 0.5, normalize(p1 - p2)) * fdGrid.z;
  float b = floor(t1.b * 255.0 + 0.5);
  float type = floor(b / 16.0 + 0.01);
  return vec4(type, b - type * 16.0, t1.a * 3.14159, edge);
}
#endif
// Quatro ruídos independentes de uma vez, sem senos: custam quase o mesmo que um.
vec4 spHash(vec2 p) {
  vec4 q = fract(p.xyxy * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
vec4 spNoise4(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f);
  return mix(mix(spHash(i), spHash(i + vec2(1.0, 0.0)), u.x), mix(spHash(i + vec2(0.0, 1.0)), spHash(i + 1.0), u.x), u.y);
}
float spNoise(vec2 p) { return spNoise4(p).r; }
#endif
`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#ifdef SPLAT
{
  vec2 p = vSpPos.xz;
  vec3 g = spTwo(spGrass, p);
#ifdef SPLAT_HIGH
  vec3 d = spTwo(spDry, p + 17.0);
  vec3 e = spTwo(spDirt, p * 0.9 + 5.0);
  vec3 bw = pow(abs(normalW), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
  vec3 r = texture2D(spRock, vSpPos.zy * spScale.z).rgb * bw.x
         + texture2D(spRock, vSpPos.xz * spScale.z).rgb * bw.y
         + texture2D(spRock, vSpPos.xy * spScale.z).rgb * bw.z;
#else
  vec3 d = texture2D(spDry, (p + 17.0) * spScale.x).rgb;
  vec3 e = texture2D(spDirt, (p * 0.9 + 5.0) * spScale.x).rgb;
  vec3 r = texture2D(spRock, vSpPos.xz * spScale.z).rgb;
#endif
  vec4 w = vec4(max(0.0, 1.0 - vSplat.x - vSplat.y - vSplat.z), vSplat.x, vSplat.y, vSplat.z);
  // Variação em grande: o prado tem zonas mais verdes e frescas, outras mais amarelas, e manchas de erva seca.
  // (cinco leituras, da mancha maior para a mais pequena, servem para quase tudo o que varia no chão)
  vec4 nA = spNoise4(p / 330.0 + 1.9), nB = spNoise4(p / 135.0 + 3.7), nC = spNoise4(p / 66.0), nD = spNoise4(p / 28.0 + 7.3), nE = spNoise4(p / 9.0 + 3.1);
  float m1 = nC.r * 0.65 + nD.r * 0.35;
  float m2 = nD.g * 0.7 + nE.r * 0.3;
  // Prado de livro ilustrado: verde-azeitona ao sol e verde-fundo nas pregas, sem chegar ao verde fluorescente, para
  // as casas serem o que mais brilha.
  g = mix(vec3(spLum(g)), g, 0.94) * vec3(1.2, 1.2, 0.98);
  g *= mix(vec3(0.86, 0.98, 0.86), vec3(1.2, 1.1, 0.9), m1);
  // Granito quente e claro; ao longe a textura esbate-se para não se ver o ladrilho repetido.
  float rFar = smoothstep(180.0, 700.0, length(vSpPos - vEyePosition.xyz));
  r = mix(r, vec3(0.5, 0.47, 0.41) * (0.8 + 0.4 * nD.b), 0.25 + 0.55 * rFar) * vec3(1.28, 1.13, 0.95);
  e *= vec3(1.12, 0.98, 0.84);   // terra avermelhada do Alentejo
  d *= mix(vec3(0.95, 0.95, 0.98), vec3(1.06, 1.02, 0.9), m1);
  d = mix(d, g * vec3(1.32, 1.06, 0.86), 0.5) * vec3(1.0, 0.97, 1.08);   // erva seca dourada, ainda com verde
  // Estações (spYear = primavera, verão, outono, inverno): no verão o prado fica cor de palha, no outono apaga-se e no
  // inverno fica num verde fresco, um pouco pálido da geada.
  float su = spYear.y, au = spYear.z, wi = spYear.w;
  {
    float gl = spLum(g);
    vec3 straw = mix(vec3(1.22, 0.85, 0.42), vec3(1.18, 0.96, 0.52), m1) * (0.32 + 0.84 * gl);
    vec3 dull = mix(vec3(1.2, 0.8, 0.32), vec3(0.98, 0.86, 0.36), m1) * (0.3 + 0.9 * gl);
    vec3 frost = mix(vec3(0.62, 0.84, 0.46), vec3(0.96, 1.0, 0.7), m1) * (0.34 + 0.85 * gl);   // no Alentejo o inverno é verde
    g = mix(g * (1.0 + 0.1 * su), straw, su * (0.55 + 0.4 * smoothstep(0.3, 0.52, m2)));   // seca às manchas: nas baixas ainda há verde
    g = mix(g, dull, au * (0.3 + 0.6 * smoothstep(0.38, 0.62, m2)));   // com as primeiras chuvas volta o verde, às manchas
    g = mix(g, frost, wi * 0.7);
    d = mix(d, g * vec3(1.16, 1.02, 0.86), spYear.x * 0.45);   // na primavera até as encostas secas têm verde
    d = mix(d, d * vec3(1.06, 0.92, 0.72), au * 0.8);
    d = mix(d, vec3(1.0, 0.94, 0.66) * (0.4 + 0.8 * spLum(d)), wi * 0.6);
    e *= mix(vec3(1.0), vec3(0.84, 0.8, 0.8), au * 0.7 + wi * 0.6);   // terra molhada, mais escura
  }
  float dry = smoothstep(0.66 - 0.22 * su - 0.1 * au, 0.86 - 0.14 * su, m2) * (0.5 + 0.3 * su);
  w.y += w.x * dry; w.x *= 1.0 - dry;
  // Mistura por "altura": as zonas claras de cada textura ganham, para transições recortadas.
  vec4 h = vec4(spLum(g), spLum(d) * 0.9, spLum(e) * 1.1, spLum(r) * 1.2);
  w = max(vec4(0.0), w + h * 0.6 - 0.25);
  w = w * w * w;
  w /= max(1e-4, w.x + w.y + w.z + w.w);
  float spNear = 1.0 - smoothstep(70.0, 320.0, length(vSpPos - vEyePosition.xyz));
  // Tapetes de flores da primavera alentejana no prado: azedas amarelas, soagem roxa, margaças
  // brancas. De longe são manchas de cor; de perto, pintas.
  {
    float carpet = smoothstep(0.6, 0.78, nB.r * 0.7 + nC.g * 0.3);
    float kind = nA.r;
    vec3 fcol = kind < 0.45 ? vec3(1.05, 0.84, 0.16) : kind < 0.66 ? vec3(0.56, 0.3, 0.86) : vec3(0.98, 0.97, 0.9);
    float far = kind < 0.45 ? 0.2 : kind < 0.66 ? 0.16 : 0.07;          // de longe, o branco quase não se vê
    float sp = carpet * spNear > 0.0 ? smoothstep(0.55, 0.68, spNoise(p * 1.7 + 0.7)) * 0.9 + smoothstep(0.7, 0.8, spNoise(p * 4.3)) * 0.4 : 0.0;
    float amt = carpet * mix(far, sp * 0.85, spNear) * (1.0 - w.y * 0.7) * (spYear.x + 0.18 * su);
    g = mix(g, fcol * (0.75 + 0.35 * spLum(g)), amt);
  }
  // Tufos: o prado nunca é relva aparada; manchas mais escuras de erva alta e mais claras de rasa.
  if (spNear > 0.0) g *= mix(1.0, 0.82 + 0.3 * spNoise(p / 3.1 + 2.0), spNear * 0.8);
  vec3 mixC = g * w.x + d * w.y + e * w.z + r * w.w;
  // Manto da serra (tools/manto.py): relevo do prado e, de longe, as moitas que ao perto são plantas a sério.
  float spDist = length(vSpPos - vEyePosition.xyz), wild = 1.0 - vSplat.w;
  vec3 mt = texture2D(spMantle, p / 104.0).rgb, mt2 = texture2D(spMantle, vec2(p.y, -p.x) / 330.0 + 0.37).rgb;
  float relief = (mt.b - 0.5) * 0.55 + (mt2.b - 0.5) * 0.7;
  float bush = 0.0;
  float fType = 0.0, fk = 0.0, fu = 0.0;
  vec2 fdir = vec2(1.0, 0.0);
#ifdef SPLAT_FIELDS
  {
    // Campos em mosaico: cada parcela com a sua cultura e regos; orla de erva junto ao muro.
    vec4 fd = fdField(p);
    fType = fd.x;
    fk = smoothstep(1.3, 3.4, fd.w) * (1.0 - smoothstep(0.25, 0.5, vSplat.z)) * (1.0 - smoothstep(0.32, 0.55, vSplat.y));
    if (fType > 0.5 && fk > 0.0) {
      fdir = vec2(cos(fd.z), sin(fd.z));
      fu = dot(p, fdir);
      float fv = dot(p, vec2(-fdir.y, fdir.x));
      float lumG = spLum(g);
      vec3 fc = mixC;
      if (fType < 1.5) {
        fc = g * mix(vec3(0.9, 1.12, 0.84), vec3(1.0, 1.04, 0.9), su + wi);  // pasto viçoso
      } else if (fType < 2.5) {
        float aa = clamp(fwidth(fu) / 1.3, 0.0, 1.0);
        float st = mix(0.5 + 0.5 * sin(fu * 6.2832 / 1.3), 0.5, smoothstep(0.25, 0.6, aa));
        fc = d * vec3(1.2, 1.1, 0.7) * mix(0.86, 1.1, st);              // seara com regos
        fc = mix(fc, fc * vec3(0.92, 1.0, 0.8), smoothstep(0.35, 0.8, spNoise(p / 16.0 + fd.y)) * 0.5);
        // Verde na primavera, dourada no verão, restolho e terra virada no outono, e no inverno a nascer aos regos.
        vec3 young = vec3(0.46, 0.63, 0.2) * (0.55 + 0.9 * lumG) * mix(0.82, 1.12, st);
        vec3 stub = mix(e * vec3(0.98, 0.84, 0.72), d * vec3(1.02, 0.86, 0.6), smoothstep(0.42, 0.6, spNoise(p / 21.0 + fd.y * 1.7))) * mix(0.78, 1.06, st);
        vec3 shoot = mix(e * 0.92, vec3(0.38, 0.56, 0.2) * (0.6 + 0.7 * lumG), smoothstep(0.35, 0.85, st) * 0.62);
        fc = young * spYear.x + fc * vec3(1.16, 1.02, 0.78) * su + stub * au + shoot * wi;
      } else if (fType < 3.5) {
        float aa = clamp(fwidth(fu) / 0.95, 0.0, 1.0);
        float st = mix(sin(fu * 6.2832 / 0.95), 0.0, smoothstep(0.25, 0.6, aa));
        fc = e * vec3(0.96, 0.9, 0.84) * (0.72 + 0.38 * smoothstep(-0.7, 0.9, st));  // lavrado
        fc = mix(fc, g * 0.9, smoothstep(0.55 - 0.3 * su, 0.9 - 0.2 * su, spNoise(p / 9.0 + fd.y)) * (0.35 + 0.3 * su - 0.25 * au));  // erva a nascer
      } else if (fType < 4.5) {
        vec3 fl = fd.y < 7.0 ? vec3(1.0, 0.84, 0.16) : (fd.y < 12.0 ? vec3(0.68, 0.42, 0.9) : vec3(1.0, 0.98, 0.94));
        float cover = smoothstep(0.25, 0.65, spNoise(p * 0.09 + fd.y));
        float speck = smoothstep(0.58, 0.7, spNoise(p * 2.4 + fd.y * 3.1));
        float flower = mix(0.22, speck, spNear) * cover;                  // malmequeres, rosmaninho, margaças
        fc = mix(g * vec3(1.0, 1.08, 0.82), fl * (0.85 + 0.3 * lumG), flower * 0.8 * (spYear.x + 0.25 * su));
      } else {
        float dr = abs(fract(fu / 2.4) - 0.5) * 2.4;
        float dv = abs(fract(fv / 1.3) - 0.5) * 1.3;
        float plant = (1.0 - smoothstep(0.28, 0.46, dr)) * mix(0.55, 1.0, 1.0 - smoothstep(0.3, 0.55, dv));
        vec3 vine = vec3(0.42, 0.62, 0.15) * spYear.x + vec3(0.3, 0.5, 0.13) * su + mix(vec3(0.86, 0.3, 0.1), vec3(0.9, 0.62, 0.14), spNoise(p / 14.0 + fd.y)) * au + vec3(0.34, 0.25, 0.18) * wi;
        fc = mix(e * vec3(1.08, 0.9, 0.74), vine * (0.8 + 0.4 * lumG), plant * (1.0 - 0.45 * wi));  // vinha
      }
      fc *= 0.92 + fd.y * 0.012;                                         // cada parcela com o seu tom
      fc = mix(vec3(dot(fc, vec3(0.3, 0.55, 0.15))), fc, 0.78);          // menos berrante que o pasto
      mixC = mix(mixC, fc, fk);
    }
  }
#endif
  // (quem tem lavoura não tem mato; os pastos têm algum)
  float tilled = fType < 0.5 ? 0.0 : fk * (fType < 1.5 ? 0.6 : 1.0);
  mixC *= 1.0 + relief * (1.0 - 0.75 * tilled) * (1.0 - 0.5 * vSplat.w);
  {
    float heath = smoothstep(0.47, 0.62, nB.g * 0.6 + nD.a * 0.4 + 0.25 * vSplat.z);
    float wood = smoothstep(0.45, 0.7, nA.g * 0.65 + nC.b * 0.35);
    float s1 = heath * smoothstep(110.0, 260.0, spDist), s2 = wood * smoothstep(420.0, 1100.0, spDist), k1 = mt.r * s1, k2 = mt2.r * s2;
    float open_ = wild * (1.0 - tilled) * (1.0 - smoothstep(0.35, 0.6, vSplat.y));
    vec3 low = mix(vec3(0.15, 0.23, 0.12), vec3(0.2, 0.15, 0.08), au * 0.5 + wi * 0.3), up = mix(vec3(0.45, 0.56, 0.22), vec3(0.5, 0.4, 0.2), au * 0.6 + su * 0.35 + wi * 0.25);
    bush = max(k1, k2) * open_;
    mixC *= mix(1.0, mt.g, s1 * (1.0 - mt.r) * open_) * mix(1.0, mt2.g, s2 * (1.0 - mt2.r) * open_);
    mixC = mix(mixC, mix(low, up, k1 > k2 ? mt.g : mt2.g), bush * 0.92);
  }
  // Neve: manchas que crescem com a altura; não pega nas paredes de rocha nem na terra pisada.
  float sn = 0.0;
  if (spSnow.x > 0.004) {
    float hi = smoothstep(spSnow.y, spSnow.z, vSpPos.y);
    float k = spSnow.x * (0.7 + 0.42 * hi) * (1.0 - 0.35 * w.z) - 0.3 * (1.0 - smoothstep(spSnow.y - 110.0, spSnow.y + 20.0, vSpPos.y));   // na planície, em baixo, o inverno é verde
    float n = m1 * 0.38 + m2 * 0.32 + spNoise(p / 4.3 + 1.7) * 0.2 + spNoise(p / 1.3 + 4.0) * 0.1;
    // Manta de borda nítida, com uma sombra azulada à beira que lhe dá altura; por cima, branca e lisa.
    float e = n + 0.2 + k - 0.98;
    sn = smoothstep(0.0, 0.05, e) * smoothstep(0.5, 0.7, normalW.y);
    vec3 white = mix(vec3(0.7, 0.8, 1.0), vec3(0.98, 0.98, 1.02), smoothstep(0.02, 0.17, e)) * (0.94 + 0.08 * smoothstep(0.25, 0.7, spNoise(p / 6.5)));
    mixC = mix(mixC, white * 0.86, sn * 0.97);
  }
  baseColor.rgb *= mixC * spScale.w;
#ifdef SPLAT_HIGH
  // Relevo de cada textura (erva, terra, pedra) para o sol pegar nos tufos e nas pedras; some ao longe.
  vec3 nt = (texture2D(spGrassN, p * spScale.x).xyz * 2.0 - 1.0) * w.x
          + (texture2D(spDryN, (p + 17.0) * spScale.x).xyz * 2.0 - 1.0) * w.y
          + (texture2D(spDirtN, (p * 0.9 + 5.0) * spScale.x).xyz * 2.0 - 1.0) * w.z
          + (texture2D(spRockN, vSpPos.xz * spScale.z).xyz * 2.0 - 1.0) * w.w;
  vec3 spT = normalize(vec3(1.0, 0.0, 0.0) - normalW * normalW.x);
  vec3 spB = cross(spT, normalW);
  normalW = normalize(normalW + (spT * nt.x + spB * nt.y) * 1.1 * spNear);
  // regos em relevo no lavrado e na seara
  float fur = fType > 2.5 && fType < 3.5 ? 0.5 : (fType > 1.5 && fType < 2.5 ? 0.18 : 0.0);
  float per = fType > 2.5 ? 0.95 : 1.3;
  normalW = normalize(normalW + vec3(fdir.x, 0.0, fdir.y) * (-cos(fu * 6.2832 / per)) * fur * fk * spNear);
#endif
  // Vento: rajadas a varrer a erva, em faixas mais claras que passam depressa.
  vec2 wp = p + vec2(-9.0, -5.8) * spTime;
  float gust = spNoise(wp / 38.0) * 0.6 + spNoise(vec2(wp.x * 0.6 + wp.y * 0.8, wp.y * 0.6 - wp.x * 0.8) / 11.0 + 2.3) * 0.4;
  float sheen = smoothstep(0.56, 0.82, gust) * (w.x + w.y * 0.8) * (1.0 - sn);
  baseColor.rgb = mix(baseColor.rgb, baseColor.rgb * vec3(1.16, 1.18, 1.02) + vec3(0.015, 0.02, 0.0), sheen * 0.6);
  // Na seara o vento faz ondas a sério: uma faixa clara de espigas a dobrar com o vale escuro à frente.
  if (fType > 1.5 && fType < 2.5) {
    float go = dot(wp, vec2(0.842, 0.54)), side = dot(wp, vec2(-0.54, 0.842)); // ondas compridas, atravessadas ao vento
    float roll = spNoise(vec2(go / 13.0 + 0.8 * spNoise(p / 30.0), side / 44.0)) * 0.75 + gust * 0.25;
    float wave = smoothstep(0.48, 0.74, roll) - 0.4 * smoothstep(0.2, 0.36, roll) * (1.0 - smoothstep(0.38, 0.5, roll));
    baseColor.rgb *= 1.0 + wave * 0.36 * fk * (1.0 - 0.6 * (spYear.z + spYear.w)) * vec3(1.0, 0.96, 0.62);
  }
  // Sombras de nuvens a passar devagar com o vento (de sudoeste).
  vec2 cp = p + vec2(-5.0, -3.2) * spTime;
  float cl = spNoise(cp / 230.0) * 0.7 + spNoise(cp / 75.0 + 4.7) * 0.3;
  baseColor.rgb *= mix(vec3(1.0), ${CLOUD}, smoothstep(0.59, 0.73, cl));
}
#endif
`
    };
  }
}

/** Tabela das parcelas dos campos (ver fields.ts). */
export interface TerrainFields { tex: Texture; grid: [number, number, number, number]; size: [number, number, number, number] }

export function createTerrainMaterial(scene: Scene, high: boolean, fields?: TerrainFields): StandardMaterial {
  const m = new StandardMaterial('terreno', scene);
  m.specularColor = Color3.Black();
  m.diffuseColor = Color3.White();
  const t = ['erva', 'erva_seca', 'terra', 'rocha', 'manto'].map(n => tex(n, scene));
  const nt = high ? ['erva_n', 'erva_seca_n', 'terra_n', 'rocha_n'].map(n => tex(n, scene)) : [];
  new SplatPlugin(m, t, high, nt, fields);
  return m;
}
