import { Color3, Material, MaterialPluginBase, Matrix, Mesh, MultiMaterial, Quaternion, Scene, StandardMaterial, SubMesh, Texture, UniformBuffer, Vector3, VertexData } from '@babylonjs/core';
import type { RGB } from './builder';
import { loadPack } from './assets';
import { caricature, shapeOf, warpPoint } from './caricature';
import { hour } from './daylight';
import { dress, withTwigs } from './branches';
import { CLOUD, LEAF_KIND, LeafSeasonPlugin, SnowPlugin } from './season-look';
import type { Geo } from './pack';
import { skins } from './skins';

/** Modelos feitos no Blender (tools/blender), já em coordenadas do Babylon: a cor, a sombra (oclusão) e o relevo vêm cozidos nas texturas. */
function geoMesh(name: string, g: Geo, scene: Scene): Mesh {
  const m = new Mesh(name, scene), vd = new VertexData();
  // A troca y/z (Blender de mão direita → Babylon de mão esquerda) já deixa os triângulos no sentido certo.
  vd.positions = g.positions; vd.normals = g.normals; vd.uvs = g.uvs; vd.indices = g.indices;
  if (g.colors) vd.colors = g.colors;
  vd.applyToMesh(m, false);
  return m;
}

/**
 * Tinta por instância nas partes pintadas: o alfa da textura guarda a máscara (0,5 = cal, 1 = tinta),
 * e cada casa traz a sua cor no atributo 'tint' (barra azul, ocre ou cinzenta). De noite acendem-se os vãos
 * (`lit`): o escuro das janelas e das portas passa a luz de candeia, em cada casa à sua hora.
 */
class TintMaskPlugin extends MaterialPluginBase {
  /** Clareia a textura (a luz do material corta em 1 e não chega para isso): é o que dá o tom à pedra das muralhas. */
  gain: RGB = [1, 1, 1];
  constructor(material: Material, readonly lit = false) {
    super(material, 'TintMask', 200, { TINTMASK: false });
    this._enable(true);
  }
  getClassName() { return 'TintMaskPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.TINTMASK = true; }
  getAttributes(attributes: string[]) { attributes.push('tint'); }
  getUniforms() { return { ubo: [{ name: 'lampK', size: 4, type: 'vec4' }], fragment: '#ifdef TINTMASK\nuniform vec4 lampK;\n#endif\n' }; }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat4('lampK', this.lit ? hour.night : 0, ...this.gain); }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: '#ifdef TINTMASK\nattribute vec3 tint;\nvarying vec3 vTint;\nvarying float vTone;\n#endif\n',
      // Um número ao acaso por casa (da posição): cada telhado sai com o seu tom, do vermelho escuro ao laranja.
      CUSTOM_VERTEX_MAIN_END: '#ifdef TINTMASK\nvTint = tint;\nvTone = fract(sin(dot(finalWorld[3].xz, vec2(12.9898, 78.233))) * 43758.5453);\n#endif\n'
    };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: '#ifdef TINTMASK\nvarying vec3 vTint;\nvarying float vTone;\n#endif\n',
      CUSTOM_FRAGMENT_BEFORE_FOG: `#ifdef TINTMASK
color.rgb = mix(color.rgb, vec3(1.25, 0.72, 0.24), lampPane);
#endif
`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#ifdef TINTMASK
float lampPane = 0.0;
if (lampK.x > 0.01) {
  float top = max(baseColor.r, max(baseColor.g, baseColor.b));
  float at = fract(vTone * 7.13 + floor(vPositionW.y * 0.35) * 0.37) * 0.7;
  lampPane = (1.0 - smoothstep(0.24, 0.32, top)) * smoothstep(-0.03, 0.0, baseColor.b - baseColor.r) * (1.0 - smoothstep(0.3, 0.5, abs(normalize(vNormalW).y))) * smoothstep(at, at + 0.25, lampK.x);
}
baseColor.rgb *= lampK.yzw;
{
  float tm = clamp(baseColor.a * 2.0 - 1.0, 0.0, 1.0);
  baseColor.rgb *= mix(vec3(1.0), vTint, tm);
  float roof = smoothstep(0.15, 0.35, baseColor.r - baseColor.b) * smoothstep(0.08, 0.22, baseColor.r - baseColor.g) * (1.0 - tm);
  vec3 tone = vTone < 0.5 ? mix(vec3(0.8, 0.68, 0.7), vec3(1.0), vTone * 2.0) : mix(vec3(1.0), vec3(1.1, 1.06, 0.86), vTone * 2.0 - 1.0);
  baseColor.rgb *= mix(vec3(1.0), tone, roof);
  baseColor.a = 1.0;
}
#endif
`
    };
  }
}

export interface HouseVariant {
  i: number; w: number; d: number; h: number; rh: number; chimney: number | null; tris: number; storeys: number; name?: string;
  /** Edifícios (edificios.json): saída do fumo e eixo das velas do moinho, em coordenadas locais. */
  smoke?: [number, number, number]; pivot?: [number, number, number];
}

export interface HouseInstance { variant: number; x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number; tint: RGB; /** Inclinação para trás (rad), à volta do eixo da frente. */ tilt?: number }

/** Outro material igual a um dos modelos, com a tinta e a neve, para se poder mudar sem mexer nos outros. */
export function twin(from: StandardMaterial): StandardMaterial {
  const m = new StandardMaterial(from.name, from.getScene());
  m.diffuseTexture = from.diffuseTexture; m.bumpTexture = from.bumpTexture;
  m.diffuseColor = from.diffuseColor; m.specularColor = from.specularColor;
  m.invertNormalMapX = from.invertNormalMapX; m.invertNormalMapY = from.invertNormalMapY;
  new TintMaskPlugin(m).gain = (from.pluginManager!.getPlugin('TintMask') as TintMaskPlugin).gain; new SnowPlugin(m); // (casa ardida: às escuras)
  if (from.pluginManager!.getPlugin('Clouds')) new CloudPlugin(m);
  return m;
}

/** Kits carregados no arranque (os modelos do jogo vão buscá-los aqui): casas, edifícios e árvores. */
export const kitRef: { kit?: HouseKit; edif?: HouseKit; trees?: TreeKit } = {};

/** Dá um tom à textura toda deste material. */
function paint(m: StandardMaterial, c: Color3) { (m.pluginManager!.getPlugin('TintMask') as TintMaskPlugin).gain = [c.r, c.g, c.b]; }

/** Edifícios com gente dentro: de noite têm luz nas janelas. As casas (casas.json) têm-na todas. */
const LIT = new Set(['igreja', 'lenhador', 'quinta', 'moinho', 'padaria', 'corticeiro', 'quartel', 'torre', 'camara', 'lagar', 'misericordia', 'polvorista', 'fundicao', 'casa_pobre', 'casa_colmo', 'solar', 'solar_torre', 'estalagem', 'comenda', 'paco', 'tiro', 'cavalos', 'torre_galeria', 'menagem', 'porta']);

/** Coisas de madeira escura que andam espalhadas pela vila: clareiam-se, senão ao longe pareciam buracos no chão. */
const DARK = new Set(['lenha', 'barris', 'carroca']);
/** Os modelos que se veem em qualquer partida mal ela abre: as imagens destes pedem-se logo. */
const FIRST = ['camara', 'colono', 'carga', 'esteva', 'penedo', 'marco', 'fraga_alta', 'fraga_larga', 'fraga_solta'];

/** Índices dos módulos em fortes.json. */
export const FORT = { pano: 0, cubelo: 1, torre: 2, menagem: 3, porta: 4 } as const;

export interface KitPool { meshes: Mesh[]; set(list: HouseInstance[]): void }

/**
 * Conjunto de modelos cozidos do Blender, cada um com a sua malha e o seu material: as casas
 * alentejanas (casas.json, casa_<i>) e os módulos das muralhas e do castelo (fortes.json, forte_<i>).
 */
export class HouseKit {
  private constructor(readonly variants: HouseVariant[], private geos: Geo[], private mats: StandardMaterial[]) {}

  static async load(scene: Scene, base: string, high: boolean, set = 'casas', prefix = 'casa'): Promise<HouseKit> {
    const kit = new HouseKit([], [], []);
    await kit.add(scene, base, high, set, prefix);
    return kit;
  }

  /** Junta ao conjunto os modelos de mais um ficheiro, com as malhas do pacote `pack` (`shapes`: de que conjunto são as proporções). */
  async add(scene: Scene, base: string, high: boolean, set: string, prefix: string, shapes = set, pack = 'modelos') {
    const coming = loadPack(pack), res = await fetch(`${base}models/${set}.json`);
    coming.catch(() => {}); // (quem espera por ele, mais abaixo, é que trata da falha)
    if (!res.ok) throw new Error(`${set}.json: ${res.status}`);
    const info = (await res.json() as HouseVariant[]).filter(v => !v.name || this.index(v.name) < 0);
    const mats = info.map(v => {
      const m = new StandardMaterial(`${prefix}_${v.i}`, scene), file = `${base}models/${prefix}_${v.i}`;
      // As imagens chegam quando fazem falta (skins.ts).
      skins.add(m, v.name ?? m.name, `${file}${high ? '' : '_s'}.webp`, high ? `${file}_n.jpg` : undefined, high ? 8 : 4, high ? `${file}_s.webp` : undefined);
      m.specularColor = new Color3(0.05, 0.05, 0.05);
      // Mapa de normais do Blender (convenção OpenGL) numa cena de mão esquerda.
      m.invertNormalMapX = m.invertNormalMapY = high;
      const tint = new TintMaskPlugin(m, v.name ? LIT.has(v.name) : true);
      if (v.name && DARK.has(v.name)) tint.gain = [1.9, 1.75, 1.5];
      new SnowPlugin(m);
      if (high) new CloudPlugin(m);
      return m;
    });
    void skins.need(FIRST);
    const geo = await coming, geos = info.map(v => geo.mesh(`${prefix}_${v.i}`));
    info.forEach((v, i) => {
      v.storeys = v.h > 5.2 ? 2 : 1;
      // Proporções de desenho animado; o fumo e as velas do moinho acompanham.
      const s = shapeOf(shapes, v.name, v.h);
      if (!s) return;
      caricature(s, geos[i].positions);
      if (v.smoke) v.smoke = warpPoint(s, v.smoke);
      if (v.pivot) v.pivot = warpPoint(s, v.pivot);
    });
    if (this.mats.length) for (const m of mats) paint(m, this.tone);
    this.variants.push(...info); this.geos.push(...geos); this.mats.push(...mats);
  }
  /** Cor que multiplica os materiais do conjunto. */
  private tone = Color3.White();

  /** Multiplica a cor de todos os materiais do conjunto (p. ex. granito mais quente e claro). */
  tint(c: Color3) { this.tone = c; for (const m of this.mats) paint(m, c); }

  /** Clareia (ou escurece) um só modelo. */
  brighten(name: string, k: number) { const m = this.mats[this.index(name)]; if (m) m.diffuseColor = new Color3(k, k, k); }

  /** Índice do modelo com este nome (edificios.json), ou -1. */
  index(name: string): number {
    return this.variants.findIndex(v => v.name === name);
  }

  /** Uma casa solta (edifício do jogador), com a tinta fixa nos vértices. */
  single(k: number, tint: RGB, scene: Scene, name = `casa_${k}`): Mesh {
    const m = geoMesh(name, this.geos[k], scene);
    m.material = this.mats[k];
    const n = this.geos[k].positions.length / 3, t = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) t.set(tint, i * 3);
    m.setVerticesData('tint', t, false, 3);
    return m;
  }

  /** Ponto de saída do fumo da chaminé (coordenadas locais), ou null se a variante não tem chaminé. */
  chimneyTop(k: number): [number, number, number] | null {
    const V = this.variants[k];
    if (V.smoke) return V.smoke;
    if (V.chimney === null) return null;
    return [V.chimney, V.h + V.rh * (1 - 0.9 / (V.d / 2)) + 1.9 + 0.7, 0.9];
  }

  /** Malhas cujas instâncias mudam durante o jogo (as muralhas a crescer): uma por variante (ou só as de `only`), trocadas com `set`. */
  pool(name: string, scene: Scene, only: number[] = this.variants.map((_, k) => k)): KitPool {
    const q = new Quaternion(), s = new Vector3(), tr = new Vector3(), mat = new Matrix();
    const bufs = only.map(() => ({ mats: new Float32Array(0), tints: new Float32Array(0) }));
    const meshes = only.map(k => {
      const m = geoMesh(`${name}_${k}`, this.geos[k], scene);
      m.material = this.mats[k];
      m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
      m.setEnabled(false); // (sem instâncias não se liga: o material ficava sem a cor de cada uma)
      return m;
    });
    const set = (list: HouseInstance[]) => meshes.forEach((m, n) => {
      const mine = list.filter(h => h.variant === only[n]), b = bufs[n];
      m.setEnabled(mine.length > 0);
      if (!mine.length) return;
      const grow = mine.length * 16 > b.mats.length;
      if (grow) { const cap = Math.ceil(mine.length * 1.5 + 4); b.mats = new Float32Array(cap * 16); b.tints = new Float32Array(cap * 3); }
      mine.forEach((h, j) => {
        Quaternion.RotationYawPitchRollToRef(h.rot, h.tilt ?? 0, 0, q);
        s.set(h.sx, h.sy, h.sz); tr.set(h.x, h.y, h.z);
        Matrix.ComposeToRef(s, q, tr, mat);
        mat.copyToArray(b.mats, j * 16);
        b.tints.set(h.tint, j * 3);
      });
      if (grow) {
        m.thinInstanceSetBuffer('matrix', b.mats, 16, false);
        m.thinInstanceSetBuffer('tint', b.tints, 3, false);
      } else { m.thinInstanceBufferUpdated('matrix'); m.thinInstanceBufferUpdated('tint'); }
      m.thinInstanceCount = mine.length;
    });
    return { meshes, set };
  }

  /** Cria as malhas (uma por variante, com instâncias) debaixo de um nó vazio. */
  build(name: string, scene: Scene, list: HouseInstance[], frozen = true): Mesh {
    const root = new Mesh(name, scene);
    const q = new Quaternion(), s = new Vector3(), tr = new Vector3(), mat = new Matrix();
    this.variants.forEach((v, k) => {
      const mine = list.filter(h => h.variant === k);
      if (!mine.length) return;
      const m = geoMesh(`${name}_${k}`, this.geos[k], scene);
      m.material = this.mats[k];
      m.parent = root;
      const mats = new Float32Array(mine.length * 16), tints = new Float32Array(mine.length * 3);
      mine.forEach((h, j) => {
        Quaternion.RotationYawPitchRollToRef(h.rot, h.tilt ?? 0, 0, q);
        s.set(h.sx, h.sy, h.sz); tr.set(h.x, h.y, h.z);
        Matrix.ComposeToRef(s, q, tr, mat);
        mat.copyToArray(mats, j * 16);
        tints.set(h.tint, j * 3);
      });
      m.thinInstanceSetBuffer('matrix', mats, 16, true);
      m.thinInstanceSetBuffer('tint', tints, 3, true);
      m.thinInstanceRefreshBoundingInfo(false);
      m.isPickable = false;
      if (frozen) m.freezeWorldMatrix();
    });
    root.isPickable = false;
    return root;
  }
}

/**
 * Vento: as folhas (e a erva) baloiçam, mais quanto mais alto acima da base da planta.
 * Cada árvore tem a sua fase (da posição), para o campo não mexer todo ao mesmo tempo.
 */
export class SwayPlugin extends MaterialPluginBase {
  constructor(material: Material, private amp = 0.012, private base = 1.5) {
    super(material, 'Sway', 150, { SWAY: false });
    this._enable(true);
  }
  getClassName() { return 'SwayPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.SWAY = true; }
  getUniforms() {
    return {
      ubo: [{ name: 'swayT', size: 4, type: 'vec4' }],
      vertex: '#ifdef SWAY\nuniform vec4 swayT;\n#endif\n'
    };
  }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat4('swayT', performance.now() / 1000, this.amp, this.base, 0); }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType !== 'vertex') return null;
    return {
      CUSTOM_VERTEX_UPDATE_WORLDPOS: `#ifdef SWAY
{
  vec3 o = finalWorld[3].xyz;
  float h = max(0.0, worldPos.y - o.y - swayT.z);
  float ph = o.x * 0.043 + o.z * 0.051;
  float w = sin(swayT.x * 1.3 + ph + worldPos.x * 0.15) * 0.65 + sin(swayT.x * 3.1 + ph * 1.7 + worldPos.z * 0.4) * 0.25;
  worldPos.xz += vec2(w, w * 0.55) * h * swayT.y;
}
#endif
`
    };
  }
}

/** A mesma sombra das nuvens que passa no terreno (terrainMaterial.ts), agora também por cima das casas e das árvores. */
export class CloudPlugin extends MaterialPluginBase {
  constructor(material: Material) { super(material, 'Clouds', 210, { CLOUDS: false }); this._enable(true); }
  getClassName() { return 'CloudPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.CLOUDS = true; }
  getUniforms() { return { ubo: [{ name: 'clT', size: 1, type: 'float' }], fragment: '#ifdef CLOUDS\nuniform float clT;\n#endif\n' }; }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat('clT', performance.now() / 1000); }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    return shaderType === 'vertex' ? null : {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef CLOUDS
float clHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float clNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(clHash(i), clHash(i + vec2(1.0, 0.0)), u.x), mix(clHash(i + vec2(0.0, 1.0)), clHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
#endif
`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#ifdef CLOUDS
{ vec2 cp = vPositionW.xz + vec2(-5.0, -3.2) * clT; baseColor.rgb *= mix(vec3(1.0), ${CLOUD}, smoothstep(0.59, 0.73, clNoise(cp / 230.0) * 0.7 + clNoise(cp / 75.0 + 4.7) * 0.3)); }
#endif
`
    };
  }
}
/**
 * Rajadas de vento a varrer uma superfície (a seara): faixas mais claras que passam depressa,
 * com um vale mais escuro à frente, como as espigas a dobrar. Mesmo vento que a erva do terreno.
 */
export class GustPlugin extends MaterialPluginBase {
  constructor(material: Material, private amount = 0.35) {
    super(material, 'Gust', 160, { GUST: false });
    this._enable(true);
  }
  getClassName() { return 'GustPlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.GUST = true; }
  getUniforms() {
    return {
      ubo: [{ name: 'gustT', size: 2, type: 'vec2' }],
      fragment: '#ifdef GUST\nuniform vec2 gustT;\n#endif\n'
    };
  }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat2('gustT', performance.now() / 1000, this.amount); }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') {
      return {
        CUSTOM_VERTEX_DEFINITIONS: '#ifdef GUST\nvarying vec3 vGustPos;\n#endif\n',
        CUSTOM_VERTEX_MAIN_END: '#ifdef GUST\nvGustPos = worldPos.xyz;\n#endif\n'
      };
    }
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef GUST
varying vec3 vGustPos;
float guHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float guNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(guHash(i), guHash(i + vec2(1.0, 0.0)), u.x), mix(guHash(i + vec2(0.0, 1.0)), guHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
#endif
`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#ifdef GUST
{
  vec2 wp = vGustPos.xz + vec2(-9.0, -5.8) * gustT.x;
  float g = guNoise(wp / 38.0) * 0.6 + guNoise(vec2(wp.x * 0.6 + wp.y * 0.8, wp.y * 0.6 - wp.x * 0.8) / 11.0 + 2.3) * 0.4;
  float k = smoothstep(0.55, 0.8, g) - 0.45 * smoothstep(0.32, 0.47, g) * (1.0 - smoothstep(0.5, 0.6, g));
  baseColor.rgb *= 1.0 + k * gustT.y * vec3(1.0, 0.95, 0.6);
}
#endif
`
    };
  }
}

export const TREE_SPECIES = ['sobreiro', 'azinheira', 'oliveira', 'castanheiro', 'freixo'] as const;

/** Árvores modeladas: um modelo de perto e outro de longe por espécie, com casca e cachos de folhas. */
export class TreeKit {
  private constructor(private near: Map<string, Mesh>, private far: Map<string, Mesh>) {}

  static async load(scene: Scene, base: string, high: boolean): Promise<TreeKit> {
    const bark = new StandardMaterial('casca', scene);
    const bt = new Texture(`${base}models/casca.jpg`, scene);
    bark.diffuseTexture = bt;
    bark.specularColor = Color3.Black();
    bark.diffuseColor = new Color3(1.12, 1.0, 0.9);
    // Copas maciças em bolas de folhagem (copas.py): a cor vem dos vértices, a textura só desenha as folhas.
    const leaf = new StandardMaterial('folhas', scene);
    const lt = new Texture(`${base}models/copa.jpg`, scene);
    lt.anisotropicFilteringLevel = high ? 4 : 1;
    leaf.diffuseTexture = lt;
    leaf.backFaceCulling = false; // os tufos soltos são folhas finas, vistas dos dois lados
    leaf.specularColor = Color3.Black();
    leaf.emissiveColor = new Color3(0.1, 0.13, 0.05); // a luz atravessa as folhas: nunca há copas negras
    leaf.diffuseColor = new Color3(1.18, 1.18, 1.05);
    new SwayPlugin(leaf);
    if (high) new CloudPlugin(leaf);
    new LeafSeasonPlugin(leaf);
    const mm = new MultiMaterial('arvore', scene);
    mm.subMaterials.push(bark, leaf);
    // Ao longe o tronco usa o material das folhas (metade dos desenhos), com a cor média da casca nos vértices.
    const BARK = [138 / 209 * 1.12 / 1.18, 129 / 216 / 1.18, 118 / 198 * 0.9 / 1.05];
    const mk = (name: string, sp: string, src: Geo, lite = false) => {
      const leaves = src.positions.length / 3, [bark, cut] = src.bark!; // (primeiro a casca, depois as folhas)
      // Os ramos: de perto entre a casca e as folhas, ao longe antes de tudo (aí a casca e as folhas são uma parte só).
      const g = withTwigs(sp, src, lite ? 0 : high ? 2 : 1, lite ? 0 : cut), T = g.twigs, end = g.indices.length;
      const n = g.positions.length / 3, c = g.colors!;
      for (let i = bark; i < leaves; i++) c[i * 4 + 3] = LEAF_KIND[sp] ?? 0.9; // que árvore é
      if (lite) for (let i = 0; i < bark; i++) for (let j = 0; j < 3; j++) c[i * 4 + j] *= BARK[j];
      const m = geoMesh(name, g, scene);
      if (!lite) {
        m.subMeshes = [];
        new SubMesh(0, 0, n, 0, cut, m);
        new SubMesh(1, 0, n, cut, end - cut, m);
      }
      m.metadata = { leaf: cut + T, twigs: T ? { twig: lite ? 0 : cut, bare: lite ? T : cut + T, wood: cut + T, end } : undefined };
      m.material = lite ? leaf : mm;
      m.isPickable = false;
      m.setEnabled(false);
      dress(m);
      return m;
    };
    const near = new Map<string, Mesh>(), far = new Map<string, Mesh>();
    // Em qualidade baixa o modelo de perto tem menos cartões (maiores) e só as pernadas.
    const geo = await loadPack(high ? 'arvores' : 'arvores-leves');
    for (const sp of TREE_SPECIES) {
      near.set(sp, mk(`arv_${sp}`, sp, geo.mesh(`arv_${sp}${high ? '' : '_m'}`)));
      far.set(sp, mk(`arv_${sp}_l`, sp, geo.mesh(`arv_${sp}_l`), true));
    }
    return new TreeKit(near, far);
  }

  nearModel(sp: string): Mesh | undefined { return this.near.get(sp); }
  farModel(sp: string): Mesh | undefined { return this.far.get(sp); }
}
