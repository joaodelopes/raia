import { BoundingInfo, Frustum, Mesh, Matrix, Plane, Quaternion, Vector3, VertexData, Scene, type Camera } from '@babylonjs/core';
import { SHADOW_ONLY } from './look';
import { Builder, v, RGB } from './builder';
import { Terrain, smoothstep } from './terrain';
import { fbm, Rng } from './noise';
import type { TreeKit, HouseKit } from './models';
import { zone } from './poly';
import { boundsOf, stamp } from './stamp';

/** Espécies da Raia em S. Mamede. Modelos de poucos polígonos, desenhados por instâncias. */
type Plant = 'sobreiro' | 'azinheira' | 'oliveira' | 'castanheiro' | 'freixo' | 'esteva' | 'rocha';
/** Fragas: os afloramentos de quartzito das encostas a pique (tools/blender/fragas.py). Só existem com os modelos do Blender. */
type Crag = 'fraga_alta' | 'fraga_larga' | 'fraga_solta';
type Species = Plant | Crag;
const CRAGS: Crag[] = ['fraga_alta', 'fraga_larga', 'fraga_solta'];
const isCrag = (s: Species): s is Crag => (CRAGS as Species[]).includes(s);

const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Copa em cachos: um núcleo escuro e várias bolas sobre um elipsoide, cada uma clara em cima
 * e escura em baixo, e as de baixo mais escuras que as de cima. É o que dá o ar de árvore pintada.
 */
function crown(b: Builder, rng: Rng, c: Vector3, r: Vector3, count: number, dark: RGB, light: RGB, sd = 1) {
  b.slot = 'folha';
  b.puff(c, new Vector3(r.x * 1.75, r.y * 1.75, r.z * 1.75), dark, mixRGB(dark, light, 0.45), 1, 0.04);
  for (let i = 0; i < count; i++) {
    const th = (i / count) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const y = i < 2 ? rng.range(0.55, 0.95) : rng.range(-0.5, 0.75);
    const rr = Math.sqrt(1 - y * y);
    const p = new Vector3(c.x + Math.cos(th) * rr * r.x * 0.72, c.y + y * r.y * 0.72, c.z + Math.sin(th) * rr * r.z * 0.72);
    const k = rng.range(0.95, 1.35);
    const h = (y + 1) / 2;
    b.puff(p, new Vector3(r.x * k, r.y * k * 0.85, r.z * k), mixRGB(dark, light, 0.1 + 0.35 * h), mixRGB(dark, light, 0.55 + 0.45 * h), i < count * 0.6 ? sd : 1, 0.05);
  }
  b.slot = null;
}

function model(sp: Plant, scene: Scene, sd: number): Mesh {
  const b = new Builder();
  const rng = new Rng(sp.length * 977 + sd);
  const many = sd > 1 ? 1 : 0.6; // menos cachos em telemóvel
  const n = (k: number) => Math.max(3, Math.round(k * many));
  const stone = (...a: Parameters<Builder['blob']>) => { b.slot = 'rocha'; b.blob(...a); b.slot = null; };
  switch (sp) {
    case 'sobreiro': {
      // Sobreiro: tronco descortiçado cor de tijolo, braços abertos e copa larga e achatada.
      b.cylinder(v(0, 1.2, 0), 1.05, 2.4, [0.66, 0.28, 0.14], 7, 0.75);
      b.cylinder(v(0.6, 3.0, 0.25), 0.6, 2.0, [0.44, 0.38, 0.32], 6, 0.6, 0.3);
      b.cylinder(v(-0.7, 2.9, -0.35), 0.55, 1.9, [0.44, 0.38, 0.32], 6, 0.6);
      crown(b, rng, v(0, 4.5, 0), v(3.4, 1.6, 3.1), n(8), [0.1, 0.2, 0.06], [0.46, 0.62, 0.22], sd);
      break;
    }
    case 'azinheira': {
      b.cylinder(v(0, 1.4, 0), 0.85, 2.8, [0.4, 0.36, 0.31], 7, 0.65);
      crown(b, rng, v(0, 4.1, 0), v(2.7, 2.1, 2.7), n(7), [0.09, 0.17, 0.08], [0.38, 0.52, 0.24], sd);
      break;
    }
    case 'oliveira': {
      b.cylinder(v(0.1, 0.8, 0), 0.6, 1.6, [0.42, 0.37, 0.3], 6, 0.75);
      b.cylinder(v(0.35, 1.9, 0.1), 0.35, 1.0, [0.42, 0.37, 0.3], 5, 0.7);
      crown(b, rng, v(0, 2.6, 0), v(1.8, 1.2, 1.7), n(5), [0.2, 0.28, 0.13], [0.5, 0.62, 0.32], 1);
      break;
    }
    case 'castanheiro': {
      b.cylinder(v(0, 2.3, 0), 0.9, 4.6, [0.36, 0.26, 0.18], 7, 0.6);
      crown(b, rng, v(0, 7.6, 0), v(3.6, 3.5, 3.6), n(9), [0.1, 0.22, 0.05], [0.52, 0.74, 0.24], sd);
      break;
    }
    case 'freixo': {
      // Freixo das margens: tronco claro e alto, copa oval verde-clara.
      b.cylinder(v(0, 2.4, 0), 0.7, 4.8, [0.5, 0.47, 0.42], 7, 0.6);
      crown(b, rng, v(0, 7.2, 0), v(2.5, 3.3, 2.5), n(7), [0.12, 0.25, 0.07], [0.56, 0.74, 0.28], sd);
      break;
    }
    case 'esteva': {
      // Esteva com flores brancas de pétalas grandes.
      crown(b, rng, v(0, 0.7, 0), v(1.1, 0.6, 1.0), 2, [0.14, 0.24, 0.1], [0.36, 0.5, 0.24]);
      for (let k = 0; k < 3; k++) b.blob(v(Math.cos(k * 1.7) * 0.7, 1.2, Math.sin(k * 1.7) * 0.6), v(0.35, 0.12, 0.35), [0.98, 0.97, 0.92], 0, 0);
      break;
    }
    case 'rocha': {
      stone(v(0, 0.4, 0), v(3.5, 2.2, 2.6), [0.6, 0.58, 0.54], 0.15, 1);
      stone(v(1.4, 0.3, 0.6), v(2.0, 1.6, 1.8), [0.54, 0.53, 0.5], 0.15, 1);
      b.slot = 'folha';
      b.puff(v(-1.2, 0.2, 0.8), v(1.6, 0.6, 1.4), [0.3, 0.42, 0.18], [0.45, 0.58, 0.25], 1); // musgo/erva junto à rocha
      b.slot = null;
      break;
    }
  }
  const m = b.build(`m_${sp}`, scene);
  m.isPickable = false;
  m.setEnabled(false);
  return m;
}

/** Versão leve para longe: uma só copa de poucos polígonos e um tronco simples. */
function liteModel(sp: Plant, scene: Scene): Mesh {
  const b = new Builder();
  const leaf = (...a: Parameters<Builder['puff']>) => { b.slot = 'folha'; b.puff(...a); b.slot = null; };
  const stone = (...a: Parameters<Builder['blob']>) => { b.slot = 'rocha'; b.blob(...a); b.slot = null; };
  const trunk = (h: number, d: number, col: RGB) => b.cylinder(v(0, h / 2, 0), d, h, col, 5, 0.7);
  switch (sp) {
    case 'sobreiro': trunk(3, 0.8, [0.66, 0.28, 0.14]); leaf(v(0, 4.3, 0), v(7, 3.4, 6.4), [0.16, 0.3, 0.1], [0.42, 0.58, 0.22], 1, 0); break;
    case 'azinheira': trunk(2.6, 0.7, [0.4, 0.36, 0.31]); leaf(v(0, 4.0, 0), v(5.8, 4.2, 5.8), [0.16, 0.28, 0.12], [0.38, 0.52, 0.24], 1, 0); break;
    case 'oliveira': trunk(1.6, 0.6, [0.42, 0.37, 0.3]); leaf(v(0, 2.6, 0), v(3.6, 2.5, 3.4), [0.24, 0.32, 0.16], [0.5, 0.62, 0.32], 1, 0); break;
    case 'freixo': trunk(4.8, 0.7, [0.5, 0.47, 0.42]); leaf(v(0, 7.2, 0), v(5.4, 7, 5.4), [0.12, 0.25, 0.07], [0.56, 0.74, 0.28], 1, 0); break;
    case 'castanheiro': trunk(5, 0.9, [0.36, 0.26, 0.18]); leaf(v(0, 8, 0), v(7.6, 8, 7.6), [0.14, 0.3, 0.08], [0.44, 0.66, 0.2], 1, 0); break;
    case 'esteva': leaf(v(0, 0.6, 0), v(2.2, 1.3, 2.0), [0.18, 0.28, 0.12], [0.36, 0.5, 0.24], 2, 0); break;
    case 'rocha': stone(v(0, 0.4, 0), v(3.5, 2.2, 2.6), [0.6, 0.58, 0.54], 0.15, 2); break;
  }
  const m = b.build(`l_${sp}`, scene);
  m.isPickable = false;
  m.setEnabled(false);
  return m;
}

/**
 * Versão mínima para muito longe: a silhueta da copa em 36 triângulos, com a cor média de cada altura.
 * Tira-se do modelo leve, por isso a árvore não muda de feitio nem de cor ao passar de um para o outro.
 */
function tinyModel(src: Mesh, name: string, scene: Scene): Mesh {
  const P = src.getVerticesData('position')!, N = src.getVerticesData('normal')!, C = src.getVerticesData('color')!, leaves = src.getIndices()!.slice((src.metadata?.leaf as number) ?? 0);
  let lo = Infinity, hi = -Infinity;
  for (const i of leaves) { lo = Math.min(lo, P[i * 3 + 1]); hi = Math.max(hi, P[i * 3 + 1]); }
  // Raio e cor de uma faixa da copa; contam sobretudo as faces viradas para cima, que é de onde se olha.
  const band = (f0: number, f1: number) => {
    const y0 = lo + (hi - lo) * f0, y1 = lo + (hi - lo) * f1, rs: number[] = [], c = [0, 0, 0];
    let w = 0;
    for (const i of leaves) {
      const y = P[i * 3 + 1];
      if (y < y0 || y > y1) continue;
      rs.push(Math.hypot(P[i * 3], P[i * 3 + 2]));
      const k = 0.25 + Math.max(0, N[i * 3 + 1]); w += k;
      for (let j = 0; j < 3; j++) c[j] += C[i * 4 + j] * k;
    }
    rs.sort((a, b) => a - b);
    return { r: rs[Math.floor(rs.length * 0.85)] ?? 1, c: c.map(v => v / (w || 1)) };
  };
  const S = 6, rings = [{ y: 0, r: 0.25, c: [0.3, 0.24, 0.16] }, { y: lo + (hi - lo) * 0.2, ...band(0, 0.4) }, { y: lo + (hi - lo) * 0.65, ...band(0.4, 0.85) }];
  const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  rings.forEach((q, k) => {
    for (let i = 0; i < S; i++) {
      const a = ((i + k * 0.5) / S) * Math.PI * 2, up = [-0.2, 0.25, 0.75][k];
      pos.push(Math.cos(a) * q.r, q.y, Math.sin(a) * q.r); col.push(q.c[0], q.c[1], q.c[2], 1); uv.push(i / S * 3, k);
      const l = Math.hypot(1, up); nor.push(Math.cos(a) / l, up / l, Math.sin(a) / l);
    }
    if (k) for (let i = 0; i < S; i++) { const b = (k - 1) * S, j = (i + 1) % S; idx.push(b + i, b + S + i, b + j, b + j, b + S + i, b + S + j); }
  });
  const top = band(0.7, 1).c, t = pos.length / 3;
  pos.push(0, hi, 0); nor.push(0, 1, 0); col.push(top[0], top[1], top[2], 1); uv.push(0, 3);
  for (let i = 0; i < S; i++) idx.push(t - S + i, t, t - S + (i + 1) % S);
  const vd = new VertexData();
  vd.positions = pos; vd.normals = nor; vd.colors = col; vd.uvs = uv; vd.indices = idx;
  const m = new Mesh(name, scene);
  vd.applyToMesh(m);
  m.material = src.material;
  m.isPickable = false;
  m.setEnabled(false);
  return m;
}

export interface Exclusion { x: number; z: number; r: number; }

export interface VegetationOptions {
  density: number;       // 1 = alta, 0.5 = telemóvel fraco
  chunkSize: number;     // metros
  detail: number;        // subdivisão das copas ao perto (2 = alta, 1 = telemóvel)
  /** Até que distância da câmara (m) cada árvore usa o modelo completo. */
  nearDist: number;
  /** Até onde (m, do centro da vista) as árvores fazem sombra. */
  shadeDist: number;
  /** Para lá disto (m) da câmara, uma quadrícula inteira usa o modelo mínimo. */
  tinyDist: number;
  /** Até onde (m, do centro da vista) se veem as fragas. */
  cragDist: number;
  exclusions: Exclusion[];
  /** Contornos de muralhas: sem árvores lá dentro nem encostadas a elas. */
  walls?: { x: number; z: number }[][];
  villages: { x: number; z: number }[]; // onde há olival à volta
  /** Parcelas cultivadas (seara, lavrado, vinha): sem árvores nem mato. */
  cultivated?: (x: number, z: number) => boolean;
  /** Pontos junto aos muros dos campos onde crescem sebes. */
  hedges?: { x: number; z: number }[];
  /** Rios: sem árvores na água e galeria de freixos nas margens. */
  rivers?: { lines: { x: number; z: number; w: number }[][]; distToWater(x: number, z: number): number };
  /** Árvores modeladas no Blender (se carregaram). */
  trees?: TreeKit;
  /** Esteva e penedos modelados no Blender (edificios.json), se carregaram. */
  props?: HouseKit;
}

const TREE_SHOWN = 0x0fffffff;
/** Mato e pedras: distância do modelo completo e até onde se veem. */
const SMALL = { near: 190, far: 850 };
/** Quanto (m) o pé das fragas chega para lá do seu ponto. */
const CRAG = { reach: 5 };

/** Uma espécie numa quadrícula. */
interface Patch {
  sp: Species; small: boolean; crag: boolean;
  /** Todas as plantas, por ordem de criação: matriz (16) e cor (4). As cortadas ficam com escala zero. */
  mats: Float32Array; cols: Float32Array;
  far: Mesh; tiny: Mesh | null;
  /** Cópia para o modelo leve: primeiro as que estão longe da câmara, no fim as que se veem com o modelo completo. */
  fm: Float32Array; fc: Float32Array;
  /** Quantas do modelo leve se desenham no ecrã, e quantas ao todo (para a sombra). */
  shown: number; alive: number;
  c: Vector3; r: number; info: BoundingInfo;
  dirty: boolean; split: boolean;
}

/**
 * Coloca a vegetação por manchas realistas e agrupa-a em quadrículas,
 * para que o motor só desenhe as que estão à vista.
 *
 * Três níveis de pormenor: ao pé da câmara, árvore a árvore, o modelo completo (uma malha por espécie, só com
 * as que estão no ecrã); à volta, o modelo leve por quadrícula; ao longe, o mínimo. A sombra é sempre a do leve.
 */
export class Vegetation {
  /** Malhas que projetam sombra (arbustos e pedras pequenas não). */
  casters: Mesh[] = [];
  private patches: Patch[] = [];
  private near = new Map<Species, { mesh: Mesh; mats: Float32Array; cols: Float32Array; pick: [Patch, number][]; size?: number }>();
  /** De onde se dividiu pela última vez o perto do longe. */
  private eye = new Vector3(Infinity, 0, 0);
  private view = new Matrix();
  private fresh = false;
  count = 0;
  /** Quantas de cada espécie se plantaram. */
  tally: Partial<Record<Species, number>> = {};
  /** Outras coisas a cortar no mesmo sítio (ex.: muros dos campos). */
  onClear: ((x: number, z: number, r: number) => void)[] = [];

  constructor(private scene: Scene, private terrain: Terrain, private opt: VegetationOptions) {}

  build() {
    const t = this.terrain, o = this.opt;
    const species: Plant[] = ['sobreiro', 'azinheira', 'oliveira', 'castanheiro', 'freixo', 'esteva', 'rocha'];
    // Árvores, esteva e penedos modelados no Blender quando existem; senão, feitos em código.
    const kit = o.trees;
    const prop = (s: Species): Mesh | undefined => {
      const k = o.props ? o.props.index(s === 'rocha' ? 'penedo' : s) : -1;
      if (!o.props || k < 0) return undefined;
      const m = o.props.single(k, [1, 1, 1], this.scene, `${s}_modelo`);
      m.setEnabled(false);
      return m;
    };
    const bases = new Map<Species, Mesh>(species.map((s): [Species, Mesh] => [s, prop(s) ?? kit?.nearModel(s) ?? model(s, this.scene, o.detail)]));
    const lites = new Map<Species, Mesh>(species.map((s): [Species, Mesh] => [s, kit?.farModel(s) ?? liteModel(s, this.scene)]));
    const crags = CRAGS.filter(c => o.props && o.props.index(c) >= 0);
    for (const c of crags) lites.set(c, prop(c)!);
    const cs = o.chunkSize;
    const nx = Math.ceil(t.meta.widthM / cs), nz = Math.ceil(t.meta.depthM / cs);
    const buckets = new Map<string, number[]>();
    const colorBuckets = new Map<string, number[]>();
    const add = (sp: Species, x: number, z: number, scale: number, rot: number, color?: [number, number, number], sink = 0.3) => {
      const cx = Math.floor((x - t.xMin) / cs), cz = Math.floor((z - t.zMin) / cs);
      const key = `${sp}:${cx}:${cz}`;
      let arr = buckets.get(key);
      if (!arr) { arr = []; buckets.set(key, arr); }
      const S = scale * 1.45, y = t.heightAt(x, z) - sink; // árvores um pouco exageradas para se lerem bem, como nos jogos do género
      const m = Matrix.Compose(new Vector3(S, S, S), Quaternion.RotationAxis(Vector3.Up(), rot), new Vector3(x, y, z));
      arr.push(...m.asArray());
      // Variação de cor por árvore (umas mais amarelas, outras mais escuras).
      const tint = 0.86 + rng.next() * 0.28, warm = (rng.next() - 0.5) * 0.12;
      let carr = colorBuckets.get(key);
      if (!carr) { carr = []; colorBuckets.set(key, carr); }
      if (color) carr.push(color[0] * tint, color[1] * tint, color[2] * tint, 1);
      else carr.push(tint * (1 + warm), tint, tint * (1 - warm), 1);
      this.count++;
      this.tally[sp] = (this.tally[sp] ?? 0) + 1;
    };
    const inside = (o.walls ?? []).map(w => zone(w, 30));
    const excluded = (x: number, z: number) => o.exclusions.some(e => (x - e.x) ** 2 + (z - e.z) ** 2 < e.r * e.r)
      || inside.some(w => w(x, z))
      || (o.rivers ? o.rivers.distToWater(x, z) < 15 : false)
      || (o.cultivated ? o.cultivated(x, z) : false);
    const range = t.meta.maxH - t.meta.minH;
    const rng = new Rng(1234);
    // Mato em flor: esteva (branca), giesta (amarela) e rosmaninho (roxo), em manchas de cada um.
    const GIESTA: [number, number, number] = [1.75, 1.4, 0.3], ROSMANINHO: [number, number, number] = [1.1, 0.72, 1.45];
    const bush = (x: number, z: number, scale: number, rot: number) => {
      const k = fbm(x / 260, z / 260, 2, 77);
      add('esteva', x, z, scale, rot, k > 0.58 ? GIESTA : k < 0.36 ? ROSMANINHO : undefined);
    };

    // À volta das vilas o arvoredo é mais cerrado: é o que se tem sempre à vista.
    const home = (x: number, z: number) => { const d = Math.min(...o.villages.map(v => Math.hypot(v.x - x, v.z - z))); return smoothstep(90, 190, d) * (1 - smoothstep(900, 1700, d)); };

    // 1) Montado, castinçal, mato e rochas numa grelha com desvio aleatório.
    const step = 26 / Math.sqrt(o.density);
    for (let z = t.zMin + step / 2; z < t.zMax; z += step) {
      for (let x = t.xMin + step / 2; x < t.xMax; x += step) {
        const px = x + rng.range(-0.45, 0.45) * step, pz = z + rng.range(-0.45, 0.45) * step;
        if (excluded(px, pz)) continue;
        const h = t.heightAt(px, pz) / range, s = t.slopeAt(px, pz);
        const cover = fbm(px / 700, pz / 700, 4, 21);    // manchas de montado vs clareiras/searas
        const r = rng.next();
        if (s > 0.55) { if (r < 0.35) add('rocha', px, pz, rng.range(0.8, 2.2), r * 40); continue; }
        if (s > 0.38) {
          if (r < 0.5) bush(px, pz, rng.range(0.8, 1.5), r * 40);
          else if (r < 0.62) add('rocha', px, pz, rng.range(0.6, 1.6), r * 40);
          continue;
        }
        if (cover < 0.42) {
          const hm = home(px, pz);
          if (r < 0.07 + 0.2 * hm) bush(px, pz, rng.range(0.8, 1.4), r * 40);
          else if (r > 1 - 0.05 * hm) add(h > 0.5 ? 'castanheiro' : 'sobreiro', px, pz, rng.range(0.7, 1.2), r * 50); // árvores soltas nos prados
          continue;
        }
        // Castanheiros e carvalhos na serra, já à volta da vila; sobreiros a meia encosta; azinheiras no baixo, mais seco.
        const pCast = smoothstep(0.4, 0.72, h) * 0.9;
        const pSob = smoothstep(0.15, 0.35, h) * (1 - pCast);
        const pick = rng.next();
        const sp: Species = pick < pCast ? 'castanheiro' : pick < pCast + pSob ? 'sobreiro' : 'azinheira';
        const hm = home(px, pz), dens = (sp === 'castanheiro' ? 0.75 : 0.45 * smoothstep(0.42, 0.6, cover) + 0.15) * (1 + 0.45 * hm);
        // Arvoredo em grupos: uma árvore grande com uma a três mais novas encostadas, e clareiras entre eles.
        if (r < dens * 0.5) {
          add(sp, px, pz, rng.range(0.95, 1.3), r * 50);
          const n = Math.floor(1 + rng.next() * (4.2 + 4 * hm) * smoothstep(0.42, 0.66, cover)), a0 = rng.next() * 6.28;
          for (let k = 0; k < n; k++) {
            const a = a0 + k * 2.1 + rng.next() * 0.8, d = rng.range(7, 12) + 2.2 * Math.max(0, k - 2), qx = px + Math.cos(a) * d, qz = pz + Math.sin(a) * d;
            if (!excluded(qx, qz)) add(rng.next() < 0.72 ? sp : 'freixo', qx, qz, rng.range(0.55, 0.95), rng.next() * 6.28);
          }
        }
        else if (r < dens * 0.5 + 0.07 + 0.1 * hm) bush(px, pz, rng.range(0.9, 1.5), r * 50);
      }
    }

    // 1b) Fragas: nas encostas a pique a rocha rompe em bancadas, umas por cima das outras, viradas para baixo.
    // (com sorte própria: mexer nelas não pode mudar os pomares e olivais de sítio)
    const luck = new Rng(4307), near = (o.walls ?? []).map(w => zone(w, 7)), CELL = 48, STEP = o.density > 0.5 ? 12 : 15, set = new Map<string, [number, number, number][]>();
    if (crags.length) for (let Z = t.zMin + CELL; Z < t.zMax - CELL; Z += CELL) for (let X = t.xMin + CELL; X < t.xMax - CELL; X += CELL) {
      if (Math.max(t.slopeAt(X, Z), t.slopeAt(X + CELL / 2, Z), t.slopeAt(X, Z + CELL / 2), t.slopeAt(X + CELL / 2, Z + CELL / 2)) < 0.42) continue;
      for (let z = Z; z < Z + CELL; z += STEP) for (let x = X; x < X + CELL; x += STEP) {
        const px = x + rng.range(0.1, 0.9) * STEP, pz = z + rng.range(0.1, 0.9) * STEP, k = rng.next(), a = rng.next(), g = t.gradAt(px, pz), s = Math.hypot(g.x, g.z);
        const bare = smoothstep(0.46, 0.72, s), h = t.heightAt(px, pz);
        if (!bare) continue;
        // De 24 em 24 metros de altura, uma bancada, com falhas por onde se passa.
        const band = (((h + 26 * fbm(px / 130, pz / 130, 2, 41)) / 24) % 1 + 1) % 1, gap = fbm(px / 55, pz / 55, 2, 43);
        const p = band < 0.42 && gap > 0.4 ? 0.35 + 0.6 * bare : 0.07 * bare;
        if (k > p || near.some(w => w(px, pz)) || o.exclusions.some(e => (px - e.x) ** 2 + (pz - e.z) ** 2 < e.r * e.r) || (o.rivers ? o.rivers.distToWater(px, pz) < 12 : false) || o.cultivated?.(px, pz)) continue;
        // Grandes e pequenas, com espaço à volta de cada uma: empilhadas umas nas outras pareciam colunas.
        const S = (0.46 + 0.42 * bare) * (0.72 + 0.8 * luck.next() ** 2), room = S * 10.5, bx = Math.floor(px / 24), bz = Math.floor(pz / 24);
        let tight = false;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [qx, qz, r] of set.get(`${bx + i},${bz + j}`) ?? []) if (Math.hypot(qx - px, qz - pz) < (room + r) / 2) tight = true;
        if (tight) continue;
        const box = `${bx},${bz}`; (set.get(box) ?? set.set(box, []).get(box)!).push([px, pz, room]);
        const sp = crags[band >= 0.42 ? crags.length - 1 : a < 0.4 ? 0 : a < 0.85 ? 1 : crags.length - 1];
        add(sp, px, pz, S, Math.atan2(g.x, g.z) + luck.range(-0.3, 0.3), undefined, S * (3.4 + 3 * s));
      }
    }

    // 2) Olival em linhas à volta das vilas, em parcelas com orientação própria (com sorte própria, como as fragas).
    const grove = new Rng(71);
    for (const vil of o.villages) {
      for (let p = 0; p < 28 * o.density + 6; p++) {
        const ang = grove.next() * Math.PI * 2, dist = grove.range(250, 1100);
        const cx = vil.x + Math.cos(ang) * dist, cz = vil.z + Math.sin(ang) * dist;
        if (t.slopeAt(cx, cz) > 0.3) continue;
        const rot = grove.next() * Math.PI, w = grove.range(70, 160), d = grove.range(60, 140), sp = 8;
        const ca = Math.cos(rot), sa = Math.sin(rot);
        for (let i = -w / 2; i < w / 2; i += sp) for (let j = -d / 2; j < d / 2; j += sp) {
          const x = cx + i * ca - j * sa, z = cz + i * sa + j * ca;
          if (excluded(x, z) || t.slopeAt(x, z) > 0.35) continue;
          add('oliveira', x + grove.range(-0.6, 0.6), z + grove.range(-0.6, 0.6), grove.range(0.8, 1.15), grove.next() * 6);
        }
      }
    }

    // 2a) Sebes ao longo dos muros dos campos: mato em flor e uma ou outra árvore encostada à pedra.
    for (const hp of o.hedges ?? []) {
      if (excluded(hp.x, hp.z) && !(o.cultivated?.(hp.x, hp.z))) continue;
      const r = rng.next();
      if (r < 0.22) add(t.heightAt(hp.x, hp.z) / range > 0.55 ? 'castanheiro' : 'sobreiro', hp.x, hp.z, rng.range(0.7, 1.05), r * 60);
      else if (r < 0.28) add('rocha', hp.x, hp.z, rng.range(0.5, 1.0), r * 60);
      else bush(hp.x, hp.z, rng.range(0.8, 1.3), r * 60);
    }

    // 2b) Galeria ribeirinha: freixos e alguns sobreiros ao longo das margens.
    for (const l of o.rivers?.lines ?? []) {
      for (let i = 1; i < l.length - 1; i += 3) {
        const p = l[i], q = l[i + 1];
        const tl = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / tl, nz = (q.x - p.x) / tl;
        for (const side of [-1, 1]) {
          if (rng.next() > 0.45 * Math.sqrt(o.density / 0.6)) continue;
          const off = p.w / 2 + rng.range(17, 30);
          const x = p.x + nx * off * side + rng.range(-3, 3), z = p.z + nz * off * side + rng.range(-3, 3);
          if (excluded(x, z) || t.slopeAt(x, z) > 0.6) continue;
          add(rng.next() < 0.8 ? 'freixo' : 'sobreiro', x, z, rng.range(0.8, 1.2), rng.next() * 6);
        }
      }
    }

    // 3) Uma malha leve por espécie e quadrícula, com instâncias finas; de perto, uma só por espécie.
    const tinies = new Map<Species, Mesh>();
    for (const [key, arr] of buckets) {
      const sp = key.split(':')[0] as Species, small = sp === 'esteva' || sp === 'rocha', crag = isCrag(sp);
      const mats = new Float32Array(arr), cols = new Float32Array(colorBuckets.get(key)!);
      let info: BoundingInfo | undefined;
      const make = (src: Mesh, name: string, mm: Float32Array, cc: Float32Array, fixed: boolean) => {
        const m = stamp(src, name);
        m.doNotSyncBoundingInfo = true;
        // Buffer estático, mas recriado quando se cortam árvores (clearAround); sem isto a atualização era ignorada.
        m.thinInstanceAllowAutomaticStaticBufferRecreation = fixed;
        m.thinInstanceSetBuffer('matrix', mm, 16, fixed);
        m.thinInstanceSetBuffer('color', cc, 4, fixed);
        info ??= boundsOf(src, mm);
        m.setBoundingInfo(new BoundingInfo(info.minimum, info.maximum));
        m.isVisible = false;
        return m;
      };
      const lite = lites.get(sp)!, fm = mats.slice(), fc = cols.slice(), far = make(lite, `vegl_${key}`, fm, fc, false);
      if (!small && !crag && !tinies.has(sp)) tinies.set(sp, tinyModel(lite, `t_${sp}`, this.scene));
      const tiny = small || crag ? null : make(tinies.get(sp)!, `vegm_${key}`, mats, cols, true);
      if (!small) this.casters.push(far);
      const S = info!.boundingSphere, n = mats.length / 16;
      this.patches.push({ sp, small, crag, mats, cols, far, tiny, fm, fc, shown: n, alive: n, c: S.centerWorld.clone(), r: S.radiusWorld, info: info!, dirty: false, split: false });
    }
    for (const sp of species) {
      const mesh = bases.get(sp)!, cap = 256;
      mesh.name = `veg_${sp}`;
      mesh.alwaysSelectAsActiveMesh = true; // já só leva as que estão no ecrã
      this.near.set(sp, { mesh, mats: new Float32Array(cap * 16), cols: new Float32Array(cap * 4), pick: [] });
    }
    this.fresh = true;
  }

  /** Corta as árvores num círculo (ex.: onde se constrói um edifício). */
  clearAround(x: number, z: number, r: number) {
    for (const f of this.onClear) f(x, z, r);
    for (const p of this.patches) {
      const R = p.crag ? r + CRAG.reach : r;
      if (Math.hypot(p.c.x - x, p.c.z - z) > p.r + R) continue;
      let changed = false;
      for (let i = 0; i < p.mats.length; i += 16) {
        if (!p.mats[i + 5] || Math.hypot(p.mats[i + 12] - x, p.mats[i + 14] - z) > R) continue;
        for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) p.mats[i + k] = 0;
        changed = true;
      }
      if (!changed) continue;
      p.dirty = true; this.fresh = true;
      p.tiny?.thinInstanceBufferUpdated('matrix');
    }
  }

  /** Escolhe o que se desenha: `far` é a distância ao centro da vista a partir da qual o nevoeiro disfarça o corte. */
  cull(cam: Camera, target: Vector3, far: number) {
    if (!this.patches.length) return;
    const eye = cam.globalPosition, moved = this.fresh || Vector3.DistanceSquared(eye, this.eye) > 15 * 15;
    if (moved) {
      this.eye.copyFrom(eye); this.fresh = false;
      for (const n of this.near.values()) n.pick.length = 0;
    }
    for (const p of this.patches) {
      const flat = Math.max(0, Math.hypot(p.c.x - target.x, p.c.z - target.z) - p.r), full = p.crag ? 0 : p.small ? SMALL.near : this.opt.nearDist;
      if (moved) {
        const d = Vector3.Distance(p.c, this.eye);
        if (d - p.r < full) this.divide(p, full);
        else if (p.split || p.dirty) this.divide(p, 0);
      }
      const vis = flat < (p.crag ? Math.min(this.opt.cragDist, far) : p.small ? SMALL.far : far), tiny = vis && !!p.tiny && Vector3.Distance(p.c, eye) - p.r > this.opt.tinyDist;
      const show = vis && !tiny && p.shown > 0, shade = !p.small && p.alive > 0 && flat < (p.crag ? 0.55 : 1) * this.opt.shadeDist;
      if (p.tiny) p.tiny.isVisible = tiny;
      p.far.isVisible = show || shade;
      p.far.layerMask = show ? TREE_SHOWN : SHADOW_ONLY;
      p.far.thinInstanceCount = p.shown || p.alive;
    }
    const vp = cam.getTransformationMatrix();
    if (moved || !vp.equals(this.view)) { this.view.copyFrom(vp); this.fill(Frustum.GetPlanes(vp)); }
  }

  /** Na passagem das sombras entram todas as árvores da quadrícula, também as que no ecrã têm o modelo completo. */
  shadowPass(on: boolean) { for (const p of this.patches) if (p.split) p.far.thinInstanceCount = on ? p.alive : p.shown || p.alive; }

  /** Reparte uma quadrícula: a menos de `full` da câmara, modelo completo; o resto, modelo leve. */
  private divide(p: Patch, full: number) {
    const { mats, cols, fm, fc } = p, n = mats.length / 16, e = this.eye, pick = this.near.get(p.sp)?.pick, f2 = full * full;
    let a = 0, b = n;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      if (!mats[o + 5]) continue;
      const dx = mats[o + 12] - e.x, dy = mats[o + 13] - e.y, dz = mats[o + 14] - e.z, near = dx * dx + dy * dy + dz * dz < f2;
      if (near) pick?.push([p, i]);
      const q = near ? --b : a++;
      fm.set(mats.subarray(o, o + 16), q * 16); fc.set(cols.subarray(i * 4, i * 4 + 4), q * 4);
    }
    // As de perto encheram do fim para trás: encostam-se às outras (só há folga se houve cortes).
    const k = n - b;
    if (b > a) { fm.copyWithin(a * 16, b * 16, n * 16); fc.copyWithin(a * 4, b * 4, n * 4); }
    p.shown = a; p.alive = a + k; p.split = k > 0; p.dirty = false;
    if (!p.alive) return;
    p.far.thinInstanceCount = p.alive;
    p.far.thinInstanceBufferUpdated('matrix'); p.far.thinInstanceBufferUpdated('color');
  }

  /** Enche as malhas de perto com as árvores que estão no ecrã. */
  private fill(planes: Plane[]) {
    for (const q of this.near.values()) {
      let n = 0;
      for (const [p, i] of q.pick) {
        const o = i * 16, x = p.mats[o + 12], y = p.mats[o + 13] + 5, z = p.mats[o + 14];
        if (!p.mats[o + 5]) continue;
        let out = false;
        for (const f of planes) if (f.normal.x * x + f.normal.y * y + f.normal.z * z + f.d < -14) { out = true; break; }
        if (out) continue;
        if ((n + 1) * 16 > q.mats.length) {
          const m = new Float32Array(q.mats.length * 2), c = new Float32Array(q.cols.length * 2);
          m.set(q.mats); c.set(q.cols); q.mats = m; q.cols = c;
        }
        q.mats.set(p.mats.subarray(o, o + 16), n * 16); q.cols.set(p.cols.subarray(i * 4, i * 4 + 4), n * 4);
        n++;
      }
      q.mesh.setEnabled(n > 0);
      if (!n) continue;
      if (q.size !== q.mats.length) {
        q.size = q.mats.length;
        q.mesh.doNotSyncBoundingInfo = true;
        q.mesh.thinInstanceSetBuffer('matrix', q.mats, 16, false);
        q.mesh.thinInstanceSetBuffer('color', q.cols, 4, false);
        q.mesh.thinInstanceCount = n;
      } else {
        q.mesh.thinInstanceCount = n;
        q.mesh.thinInstanceBufferUpdated('matrix'); q.mesh.thinInstanceBufferUpdated('color');
      }
    }
  }
}
export type { RGB };
