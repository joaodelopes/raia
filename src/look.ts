import '@babylonjs/core/Shaders/default.fragment';
import {
  Scene, Color3, Color4, Vector3, HemisphericLight, DirectionalLight, CascadedShadowGenerator, ShadowGenerator,
  DefaultRenderingPipeline, Frustum, ImageProcessingConfiguration, Matrix, Camera, Mesh, MeshBuilder, StandardMaterial, DynamicTexture,
  Texture, AbstractMesh, ColorCurves, VertexData, SSAO2RenderingPipeline, ArcRotateCamera, Constants, Effect, PostProcess, SmartArray, type Material
} from '@babylonjs/core';

/** Raio máximo (px a 720p) do desfoque ao longe no efeito miniatura (?dof= para afinar). */
const MINIATURE = Number(new URLSearchParams(location.search).get('dof')) || 2.6;

/**
 * Acabamento, numa só passagem (cada uma a mais copia o ecrã inteiro):
 * - contorno a tinta, como num desenho animado: onde a profundidade salta (silhueta de casas, árvores, gente contra o chão)
 *   escurece a orla num castanho quente. Usa 1/z, que é linear nos planos, para o chão em rasante não ganhar riscos;
 * - desfoque por profundidade só para lá do alvo: disco de 16 amostras, sem puxar cor dos objetos nítidos.
 */
const FINISH_FS = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D depthSampler;
uniform vec2 texelSize;
uniform float width;
uniform float focus;
uniform float strength;
float wAt(vec2 uv) { float d = texture2D(depthSampler, uv).r; return d < 1.0 ? 1e-5 : 1.0 / d; }
float cocOf(float w) { return clamp((1.0 / w - focus * 1.45) / (focus * 3.0), 0.0, 1.0); }
void main(void) {
  vec4 c = texture2D(textureSampler, vUV);
  float w0 = wAt(vUV), coc = strength > 0.0 ? cocOf(w0) : 0.0;
  if (coc >= 0.02) {
    vec3 acc = c.rgb; float ws = 1.0;
    for (int i = 0; i < 16; i++) {
      float r = sqrt((float(i) + 0.5) / 16.0), a = float(i) * 2.39996;
      vec2 uv = vUV + vec2(cos(a), sin(a)) * r * coc * strength * texelSize;
      float w = max(0.05, cocOf(wAt(uv)));
      acc += texture2D(textureSampler, uv).rgb * w; ws += w;
    }
    c.rgb = acc / ws;
  }
  float ink = (1.0 - smoothstep(320.0, 1100.0, 1.0 / w0)) * (1.0 - coc);
  if (ink > 0.01) {
    vec2 o = texelSize * width;
    float lap = (wAt(vUV - vec2(o.x, 0.0)) + wAt(vUV + vec2(o.x, 0.0)) + wAt(vUV - vec2(0.0, o.y)) + wAt(vUV + vec2(0.0, o.y)) - 4.0 * w0) / w0;
    float e = min(smoothstep(0.05, 0.25, -lap) + smoothstep(0.12, 0.6, lap) * 0.35, 1.0) * ink;
    c.rgb = mix(c.rgb, c.rgb * vec3(0.3, 0.22, 0.17), e * 0.8);
  }
  gl_FragColor = c;
}`;
import { hash2 } from './noise';
import { blend, onSeason } from './season-look';
import { hour, onHour } from './daylight';

/**
 * Aspeto visual: luz de fim de tarde quente, sombras suaves, céu com nuvens,
 * tons e cores vivas. A ideia é a de um diorama pintado, com arte própria.
 */
export interface Look {
  /** Avisados antes (true) e depois (false) de desenhar as sombras. */
  onShadows: ((on: boolean) => void)[];
  sun: DirectionalLight;
  shadows?: ShadowGenerator;
  /** Luz pintada por cima do chão: não leva contorno a tinta à volta. */
  uninked(m: Material): void;
  addCaster(m: AbstractMesh): void;
  removeCaster(m: AbstractMesh): void;
  /** `ground`: chão (terra, ruas, terreiros). Em qualidade baixa só o chão recebe sombra: é a que assenta as coisas na terra. */
  addReceiver(m: AbstractMesh, ground?: boolean): void;
  attachCamera(camera: Camera): void;
  /** Vira o sol para a frente da vila (rotação da Casa da Câmara), para as fachadas ficarem à luz e não à sombra. */
  aim(rot: number): void;
  /** Tira pormenor à imagem quando o aparelho não acompanha: 0 = tudo, 3 = o mais leve sem mudar de qualidade. */
  ease(level: number): void;
}

/** Malhas com esta máscara só entram nas sombras: a câmara não as desenha. */
export const SHADOW_ONLY = 0x10000000;

/**
 * Cada faixa de sombra só desenha o que lhe pode fazer sombra. O Babylon desenha tudo em todas; aqui sai o que
 * fica fora da faixa, visto do sol, e aquilo cuja sombra nunca chega ao que a câmara vê.
 */
function cullCasters(csm: CascadedShadowGenerator, sun: DirectionalLight, scene: Scene) {
  const map = csm.getShadowMap()!, lists: AbstractMesh[][] = [[], [], []], planes = Frustum.GetPlanes(Matrix.Identity()), p = new Vector3();
  map.getCustomRenderList = (layer, all, count) => {
    const list = (lists[layer] ??= []), view = csm.getCascadeViewMatrix(layer), lo = csm.getCascadeMinExtents(layer), hi = csm.getCascadeMaxExtents(layer), cam = scene.activeCamera;
    if (!all || !view || !lo || !hi || !cam) return null;
    if (layer === 0) Frustum.GetPlanesToRef(cam.getTransformationMatrix(), planes);
    list.length = 0;
    const L = sun.direction, texel = (hi.x - lo.x) / csm.mapSize;
    next: for (let k = 0; k < count; k++) {
      const m = all[k];
      if (!m.isVisible || !m.isEnabled()) continue;
      if (!m.alwaysSelectAsActiveMesh) {
        const s = m.getBoundingInfo().boundingSphere, r = s.radiusWorld, c = s.centerWorld;
        if (r < texel * 1.5) continue;
        Vector3.TransformCoordinatesToRef(c, view, p);
        if (p.x + r < lo.x || p.x - r > hi.x || p.y + r < lo.y || p.y - r > hi.y || p.z - r > hi.z) continue;
        for (const q of planes) if (q.dotCoordinate(c) < -r && Vector3.Dot(q.normal, L) <= 0) continue next;
      }
      list.push(m);
    }
    return list;
  };
}

/**
 * A sombra do modo leve: um só mapa à volta do que se está a ver, refeito de poucas em poucas imagens. Não entra na conta
 * da luz das paredes, só no chão, e por isso custa uma leitura por píxel de terra.
 */
class GroundShadow {
  readonly gen: ShadowGenerator;
  /** De quantas em quantas imagens se refaz (0 = desligada). */
  every = 3;
  private wait = 0; private half = 0;
  private list: AbstractMesh[] = [];
  private mid = new Vector3(); private right = new Vector3(); private up = new Vector3();

  constructor(scene: Scene, private sun: DirectionalLight, private size = 1024) {
    const gen = this.gen = new ShadowGenerator(size, sun), map = gen.getShadowMap()!;
    gen.usePercentageCloserFiltering = true;
    gen.filteringQuality = ShadowGenerator.QUALITY_LOW;
    gen.bias = 0.0015;
    gen.darkness = 0.16;
    gen.frustumEdgeFalloff = 0.35; // esbate-se para a orla, para não se ver onde acaba
    sun.autoUpdateExtends = false; sun.autoCalcShadowZBounds = false;
    sun.shadowMinZ = 1; sun.shadowMaxZ = 1500;
    map.refreshRate = 0; // só quando `aim` manda, para a posição do sol e o desenho andarem sempre a par
    map.getCustomRenderList = (_layer, all, count) => {
      this.list.length = 0;
      const texel = (2 * this.half) / this.size;
      for (let k = 0; all && k < count; k++) {
        const m = all[k];
        if (!m.isVisible || !m.isEnabled() || (this.half > 130 && FINE.test(m.name))) continue;
        if (!m.alwaysSelectAsActiveMesh) {
          const s = m.getBoundingInfo().boundingSphere, r = s.radiusWorld, d = s.centerWorld.subtractToRef(this.mid, AWAY);
          if (r < texel * 1.5 || Math.abs(Vector3.Dot(d, this.right)) > this.half + r || Math.abs(Vector3.Dot(d, this.up)) > this.half + r) continue;
        }
        this.list.push(m);
      }
      return this.list;
    };
  }

  /** Aponta o mapa ao que a câmara vê, de texel em texel para a sombra não tremer. */
  aim(cam: ArcRotateCamera) {
    if (!this.every || --this.wait > 0) return;
    this.wait = this.every;
    const d = this.sun.direction, t = cam.target, STEP = 1.25;
    const half = this.half = Math.min(340, 60 * STEP ** Math.ceil(Math.log(Math.max(1, (cam.radius * 1.05) / 60)) / Math.log(STEP)));
    Vector3.CrossToRef(Vector3.UpReadOnly, d, this.right); this.right.normalize();
    Vector3.CrossToRef(d, this.right, this.up);
    // Um pouco para lá do centro do ecrã: para cima vê-se mais longe do que para baixo.
    const fx = t.x - cam.position.x, fz = t.z - cam.position.z, f = (0.3 * half) / (Math.hypot(fx, fz) || 1), texel = (2 * half) / this.size;
    this.mid.set(t.x + fx * f, t.y, t.z + fz * f);
    for (const a of [this.right, this.up]) { const k = Vector3.Dot(this.mid, a); this.mid.addInPlace(a.scale(Math.round(k / texel) * texel - k)); }
    this.sun.position = this.mid.subtract(d.scale(700));
    this.sun.orthoLeft = this.sun.orthoBottom = -half; this.sun.orthoRight = this.sun.orthoTop = half;
    this.gen.getShadowMap()!.resetRefreshCounter();
  }
}
const AWAY = new Vector3();
/** Gente, bichos, taludes e enfeites: de longe a sombra deles não chega a um ponto do ecrã. */
const FINE = /^(fig|animal|trab|terreno|vila_(colono|mulher)|enfeite|povo|galhardete|horta)/;

/**
 * O mapa tem milhares de malhas (cada espécie de árvore em cada quadrícula, cada muro), quase todas escondidas. O Babylon
 * fazia contas a todas em cada imagem; assim só vê as que alguém mandou mostrar.
 */
export function onlyShown(scene: Scene) {
  const list = new SmartArray<AbstractMesh>(1024);
  scene.getActiveMeshCandidates = () => {
    list.reset();
    for (const m of scene.meshes) if (m.isVisible) list.push(m);
    return list;
  };
}

export const HORIZON = new Color3(0.93, 0.88, 0.78);
const ZENITH = new Color3(0.32, 0.55, 0.86);

/**
 * O material do Babylon corta a luz em 1. Com sol e céu juntos quase tudo passava de 1: a parede virada ao sol ficava igual
 * à de lado e a sombra mal se notava. Aqui a luz forte é comprimida em vez de cortada, e as formas voltam a ver-se.
 */
function shapeLight() {
  const store = Effect.ShadersStore, KEY = 'defaultPixelShader', cut = 'clamp(diffuseBase*diffuseColor+emissiveColor+vAmbientColor,0.0,1.0)';
  if (!store[KEY].includes(cut)) return;
  store[KEY] = store[KEY].replace(cut, 'clamp(LUZ(diffuseBase)*diffuseColor+emissiveColor+vAmbientColor,0.0,1.0)')
    .replace('void main(', `#ifdef LIGHT0
#define LUZ(l) min((l)*1.1,(l)*0.46+0.38)
#else
#define LUZ(l) l
#endif
void main(`);
}

export function setupLook(scene: Scene, high: boolean): Look {
  // Céu e nevoeiro quentes, como poeira de verão alentejano ao longe.
  scene.clearColor = new Color4(HORIZON.r, HORIZON.g, HORIZON.b, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogColor = HORIZON.scale(0.97);
  shapeLight();
  scene.fogDensity = high ? 0.00016 : 0.0002; // perspetiva aérea: o longe esbate-se no ar quente
  scene.ambientColor = new Color3(0.25, 0.25, 0.28);

  const hemi = new HemisphericLight('ceu', new Vector3(0.2, 1, 0.1), scene);
  hemi.diffuse = new Color3(0.78, 0.84, 1.08);      // céu: as sombras ficam claras, num lilás suave
  hemi.groundColor = new Color3(0.74, 0.62, 0.44); // luz quente refletida pelo chão ensolarado
  hemi.specular = Color3.Black();
  hemi.intensity = 0.66; // sombras claras e alegres, como num livro ilustrado

  // Sol da tarde a sudoeste: sombras nítidas que dão volume sem escurecer as encostas.
  const sun = new DirectionalLight('sol', new Vector3(0.6, -0.8, 0.52).normalize(), scene);
  sun.diffuse = new Color3(1.0, 0.9, 0.7);  // sol dourado
  sun.specular = new Color3(0.3, 0.25, 0.2);
  sun.intensity = 1.25; // abaixo de 1 no total nas faces de lado: o material corta a luz em 1 e perdia-se a forma
  sun.position = new Vector3(-2000, 2000, -2000);

  // Correção de cor feita nos próprios materiais: barata, serve também para telemóvel.
  const ip = scene.imageProcessingConfiguration;
  ip.toneMappingEnabled = true;
  ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.exposure = 1.86;
  ip.contrast = 1.16;
  ip.colorCurvesEnabled = true;
  const curves = new ColorCurves();
  curves.globalSaturation = high ? 44 : 16; // sem sombras, o modo leve fica demasiado saturado
  curves.highlightsHue = 40; curves.highlightsDensity = 12; curves.highlightsSaturation = 20; // realces ligeiramente dourados
  curves.shadowsHue = 265; curves.shadowsDensity = 8; curves.shadowsSaturation = 20;           // sombras lilases, não cinzentas
  ip.colorCurves = curves;
  ip.vignetteEnabled = high;
  ip.vignetteWeight = 1.6;
  ip.vignetteColor = new Color4(0.15, 0.1, 0.05, 0);

  const sky = buildSky(scene, high);

  // A luz de cada estação (dourada e forte no verão, baixa e cor de mel no outono, pálida e azulada no inverno) e, por
  // cima dela, a da hora: o ouro do fim da tarde e um luar azul claro, em que se continua a ver tudo.
  type C3 = readonly [number, number, number];
  const mix = (l: C3[], k = 1) => new Color3(blend(l.map(c => c[0])) * k, blend(l.map(c => c[1])) * k, blend(l.map(c => c[2])) * k);
  const toned = (c: Color3, gold: C3, moon: C3) => {
    const g = hour.gold * 0.8, n = hour.night;
    return new Color3(...([c.r, c.g, c.b].map((v, i) => { const w = v + (gold[i] - v) * g; return w + (moon[i] - w) * n; }) as [number, number, number]));
  };
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  let front = Math.PI / 4;
  const relight = () => {
    const { night, gold } = hour;
    hemi.diffuse = toned(mix([[0.78, 0.84, 1.08], [0.84, 0.82, 0.98], [0.86, 0.8, 0.98], [0.78, 0.9, 1.16]]), [0.9, 0.74, 1], [0.46, 0.64, 1.25]);
    hemi.groundColor = toned(new Color3(1.3, 1.1, 0.94), [1.15, 0.78, 0.62], [0.28, 0.38, 0.66]);
    hemi.intensity = lerp(blend([0.78, 0.76, 0.75, 0.76]), 0.7, night);
    sun.diffuse = toned(mix([[1, 0.9, 0.7], [1, 0.87, 0.6], [1, 0.8, 0.54], [0.95, 0.93, 0.88]]), [1, 0.7, 0.42], [0.56, 0.72, 1]);
    sun.intensity = lerp(lerp(blend([1.2, 1.22, 1.12, 0.96]), 1.18, gold), 0.62, night);
    // O sol anda à frente da vila, da esquerda para a direita, nunca por trás dela.
    const az = front + 0.62 - hour.swing * 0.5, el = 0.44 + 0.5 * hour.high, c = Math.cos(el);
    sun.direction = new Vector3(-Math.sin(az) * c, -Math.sin(el), -Math.cos(az) * c);
    const fog = toned(mix([[HORIZON.r, HORIZON.g, HORIZON.b], [0.97, 0.88, 0.72], [0.95, 0.84, 0.72], [0.85, 0.89, 0.95]], 0.97), [0.98, 0.72, 0.5], [0.24, 0.33, 0.56]);
    scene.fogColor = fog;
    curves.globalSaturation = lerp(blend(high ? [38, 26, 32, 16] : [16, 12, 13, 2]) - 12 * gold, high ? 34 : 12, night);
    sky(blend([0, 6, -8, -46]), blend([1, 1.02, 0.98, 0.95]), fog, night, gold);
  };
  onSeason(relight);
  onHour(relight);

  const onShadows: Look['onShadows'] = [];
  let shadows: ShadowGenerator | undefined;
  if (high) {
    const csm = new CascadedShadowGenerator(2048, sun);
    csm.numCascades = 3;
    csm.lambda = 0.85;
    csm.shadowMaxZ = 1800;
    csm.stabilizeCascades = true;
    csm.usePercentageCloserFiltering = true;
    csm.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    csm.bias = 0.002;
    csm.normalBias = 0.02;
    csm.darkness = 0.12;
    csm.cascadeBlendPercentage = 0.1;
    csm.depthClamp = true;
    cullCasters(csm, sun, scene);
    csm.getShadowMap()!.onBeforeBindObservable.add(() => { for (const f of onShadows) f(true); });
    csm.getShadowMap()!.onAfterUnbindObservable.add(() => { for (const f of onShadows) f(false); });
    shadows = csm;
  }

  const low = high ? null : new GroundShadow(scene, sun);
  if (low) {
    const map = low.gen.getShadowMap()!;
    map.onBeforeBindObservable.add(() => { for (const f of onShadows) f(true); });
    map.onAfterUnbindObservable.add(() => { for (const f of onShadows) f(false); });
  }

  let ease = (level: number) => {
    if (!low) return;
    low.every = [3, 4, 8, 0][level];
    sun.shadowEnabled = low.every > 0;
  };
  return {
    onShadows,
    ease: level => ease(level),
    aim(rot) { front = rot + Math.PI; relight(); },
    sun,
    shadows,
    uninked(m) { scene.prePassRenderer?.excludedMaterials.push(m); },
    addCaster(m) { (shadows ?? low?.gen)?.addShadowCaster(m, false); },
    removeCaster(m) { (shadows ?? low?.gen)?.removeShadowCaster(m, false); },
    addReceiver(m, ground = false) { if (shadows || ground) m.receiveShadows = true; },
    attachCamera(camera) {
      if (low) { scene.onBeforeRenderObservable.add(() => low.aim(camera as ArcRotateCamera)); return; }
      // Pós-processamento só em qualidade alta: suavização de arestas e um brilho leve nas zonas claras.
      const pipe = new DefaultRenderingPipeline('pos', true, scene, [camera]);
      pipe.imageProcessingEnabled = false; // já tratado nos materiais
      pipe.fxaaEnabled = true;
      pipe.bloomEnabled = true;
      pipe.bloomThreshold = 0.75;
      pipe.bloomWeight = 0.34;
      pipe.bloomKernel = 48;
      pipe.bloomScale = 0.5;
      // Oclusão de ambiente: escurece cantos, beirais e o pé das paredes, o que dá o ar de maqueta.
      const ao = new SSAO2RenderingPipeline('ao', scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [camera], false);
      ao.radius = 3.5;
      ao.totalStrength = 0.95;
      ao.base = 0.12;
      ao.samples = 12;
      ao.maxZ = 900;
      ao.minZAspect = 0.5;
      ao.expensiveBlur = true;
      // Efeito miniatura (como nos jogos de construção de reinos): nítido do alvo da câmara para a
      // frente, desfocado ao longe, no alto do ecrã. A focagem acompanha a distância ao alvo.
      // A profundidade já sai do desenho da cena (é a que a oclusão usa): não se desenha tudo outra vez para a ter.
      const pre = scene.prePassRenderer!, depth = () => pre.getRenderTarget().textures[pre.getIndex(Constants.PREPASS_DEPTH_TEXTURE_TYPE)];
      Effect.ShadersStore.acabamentoFragmentShader = FINISH_FS;
      const pp = new PostProcess('acabamento', 'acabamento', ['texelSize', 'width', 'focus', 'strength'], ['depthSampler'], 1.0, camera);
      let blur = true;
      pp.onApply = eff => {
        const t = (camera as ArcRotateCamera).target;
        eff.setTexture('depthSampler', depth());
        eff.setFloat2('texelSize', 1 / pp.width, 1 / pp.height);
        eff.setFloat('width', Math.max(1, pp.height / 900));
        eff.setFloat('focus', t ? Vector3.Distance(camera.position, t) : 300);
        eff.setFloat('strength', blur ? MINIATURE * pp.height / 720 : 0);
      };
      ease = level => {
        blur = level < 2;
        ao.samples = level < 1 ? 12 : 6; ao.expensiveBlur = level < 2;
        pipe.bloomEnabled = level < 3;
        const map = shadows?.getShadowMap();
        if (map) map.refreshRate = level < 1 ? 2 : 3;
      };
      ease(0);
    }
  };
}

/** Cúpula do céu com gradiente e nuvens de algodão pintadas numa textura gerada. */
function buildSky(scene: Scene, high: boolean): (saturation: number, exposure: number, haze: Color3, night: number, gold: number) => void {
  const W = high ? 1024 : 512, H = W / 2;
  const tex = new DynamicTexture('ceuTex', { width: W, height: H }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const img = ctx.createImageData(W, H);
  // Ruído com período horizontal P, para a textura dar a volta ao céu sem costura.
  const noise = (x: number, y: number, seed: number, P: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const s = (t: number) => t * t * (3 - 2 * t);
    const h = (a: number, b: number) => hash2(((a % P) + P) % P, b, seed);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    const u = s(xf), v = s(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  for (let y = 0; y < H; y++) {
    const el = y / H; // tex.update(false) não inverte: linha 0 do canvas = v 0 = horizonte; última linha = zénite
    const g = Math.min(1, Math.pow(Math.max(0, el) / 0.6, 0.45)); // azul cedo: só uma faixa clara junto ao horizonte
    const base = Color3.Lerp(HORIZON, ZENITH, g);
    for (let x = 0; x < W; x++) {
      let n = 0, amp = 0.5, f = 1, norm = 0;
      for (let o = 0; o < 5; o++) {
        n += noise((x / W) * 12 * f, (y / H) * 5 * f, o * 13, 12 * f) * amp;
        norm += amp; amp *= 0.5; f *= 2;
      }
      n /= norm;
      // Nuvens mais densas a meia altura, quase nenhumas no zénite e no horizonte.
      const band = Math.sin(Math.min(1, Math.max(0, (el - 0.015) / 0.35)) * Math.PI); // a câmara vê sobretudo o céu baixo
      const cloud = Math.max(0, Math.min(1, (n - 0.52) * 4.2)) * band;
      const shade = 0.78 + 0.24 * Math.min(1, Math.max(0, (n - 0.52) * 2.5)); // nuvens brancas com base cinzenta-azulada
      const r = base.r * (1 - cloud) + shade * cloud;
      const gg = base.g * (1 - cloud) + shade * 0.98 * cloud;
      const b = base.b * (1 - cloud) + shade * 0.95 * cloud;
      const i = (y * W + x) * 4;
      img.data[i] = r * 255; img.data[i + 1] = gg * 255; img.data[i + 2] = b * 255; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  tex.update(false);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;

  // Meia esfera invertida com UV em longitude/elevação.
  const seg = 48, rings = 16, R = 7000;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const el = (j / rings) * (Math.PI / 2);
    for (let i = 0; i <= seg; i++) {
      const az = (i / seg) * Math.PI * 2;
      pos.push(Math.cos(az) * Math.cos(el) * R, Math.sin(el) * R - 350, Math.sin(az) * Math.cos(el) * R);
      uv.push(i / seg, j / rings);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + seg + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  // Saia abaixo do horizonte, na cor da névoa, para não haver buraco.
  const vd = new VertexData();
  vd.positions = pos; vd.indices = idx; vd.uvs = uv;
  const dome = new Mesh('ceu', scene);
  vd.applyToMesh(dome);
  const mat = new StandardMaterial('ceuMat', scene);
  mat.emissiveTexture = tex;
  mat.disableLighting = true;
  mat.backFaceCulling = false;
  mat.fogEnabled = false;
  const ip = mat.imageProcessingConfiguration = new ImageProcessingConfiguration(); // céu sem tone mapping, cores diretas
  ip.colorCurves = new ColorCurves(); ip.colorCurvesEnabled = true;
  dome.material = mat;
  dome.infiniteDistance = true;
  dome.isPickable = false;
  dome.applyFog = false;
  dome.renderingGroupId = 0;
  const skirt = MeshBuilder.CreateCylinder('saia', { height: 1200, diameter: R * 2, tessellation: seg, cap: 0, sideOrientation: Mesh.DOUBLESIDE }, scene);
  skirt.position.y = -930;
  const sm = new StandardMaterial('saiaMat', scene);
  sm.emissiveColor = HORIZON; sm.disableLighting = true; sm.fogEnabled = false;
  sm.imageProcessingConfiguration = mat.imageProcessingConfiguration;
  skirt.material = sm; skirt.infiniteDistance = true; skirt.isPickable = false;
  const curves = ip.colorCurves!;
  return (saturation, exposure, haze, night, gold) => {
    curves.globalSaturation = saturation + 25 * gold;
    curves.globalHue = 30 + 195 * Math.min(1, night * 3); curves.globalDensity = Math.max(55 * gold * (1 - night), 70 * night);
    ip.exposure = exposure * (1 - 0.62 * night) * (1 - 0.1 * gold);
    sm.emissiveColor = haze.scale(1 / 0.97 / (1 - 0.62 * night));
  };
}

/** Textura de pormenor do chão (tons de cinzento à volta de 1), multiplicada pela cor do terreno. */
export function groundDetailTexture(scene: Scene): DynamicTexture {
  const N = 512;
  const tex = new DynamicTexture('chaoTex', { width: N, height: N }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = 'rgb(215,215,205)';
  ctx.fillRect(0, 0, N, N);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Manchas suaves (terra e erva mais escura), repetidas nas bordas para tilar sem costura.
  const blot = (x: number, y: number, r: number, col: string) => {
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
      const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2); ctx.fill();
    }
  };
  for (let i = 0; i < 40; i++) blot(rnd() * N, rnd() * N, 20 + rnd() * 60, rnd() < 0.5 ? 'rgba(150,140,115,0.35)' : 'rgba(255,255,240,0.35)');
  // Tufos de erva: traços curtos claros e escuros.
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * N, y = rnd() * N, l = 2 + rnd() * 5, a = -Math.PI / 2 + (rnd() - 0.5) * 0.9;
    const light = rnd() < 0.5;
    ctx.strokeStyle = light ? `rgba(255,255,235,${0.35 + rnd() * 0.35})` : `rgba(70,75,50,${0.3 + rnd() * 0.3})`;
    ctx.lineWidth = 1 + rnd();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  // Pedrinhas.
  for (let i = 0; i < 500; i++) {
    const x = rnd() * N, y = rnd() * N, r = 0.8 + rnd() * 1.8;
    ctx.fillStyle = `rgba(${200 + rnd() * 40},${195 + rnd() * 40},${185 + rnd() * 40},0.7)`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  tex.update(true);
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  return tex;
}
