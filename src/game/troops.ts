import { Color3, Mesh, MeshBuilder, Scene, StandardMaterial, VertexData } from '@babylonjs/core';
import { RAIA } from '../sim/castile';
import { CORPS, headcount, type Corps, type Mix } from '../sim/corps';
import { BALANCE } from '../sim/data';
import { CELL } from '../sim/grid';
import type { Game } from '../sim/game';
import { heads, inFight, type Band as Company } from '../sim/bands';
import { standing, type Raid, type Relief } from '../sim/war';
import type { Look } from '../look';
import type { Route } from '../roads';
import type { Cannons } from './cannons';
import { Builder, v as vec } from '../builder';
import { cargoModel, figureModel, type Figure } from './models';
import { kitRef } from '../models';
import { gallopMatrix, idleMatrix, walkMatrix } from './motion';
import { Passage, Trail, type Walker } from './passage';
import type { Puffs } from './pops';
import type { Ramparts } from './ramparts';
import type { Quarter } from './siege';

type P = { x: number; z: number };
export interface Slot extends P { yaw: number; y?: number }
/** Onde forma, em casa, o homem número `i` de cada tipo. */
export type Yard = (k: Corps, i: number) => Slot;
/** Um homem: onde está, para onde olha, a altura extra (em cima da muralha) e há quanto tempo caiu. */
export interface Man extends Walker { /** Escolhido com o rato. */ picked?: boolean; yaw: number; up: number; down: number; pace: number; seed: number; cycle?: number; /** O tipo de tropa; o povo não tem nenhum. */ kind?: Corps; /** O chefe da incursão: a cavalo, à frente da coluna e atrás das linhas. */ boss?: boolean; /** Acabado de chegar: aparece já no seu lugar. */ fresh?: boolean }
interface Arrow { ax: number; ay: number; az: number; bx: number; by: number; bz: number; t: number; dur: number }
/** Homens que se vão embora: castelhanos para nascente, rivais (e os nossos que os atacam) pelo seu rumo. */
interface Band { men: Man[]; dir: number; t: number; color?: RGB; ours?: boolean; /** Raio à volta da vila que contornam, e segundos até se irem de vista. */ clear?: number; gone?: number }
type RGB = [number, number, number];
/** Quem se desenha: os homens, se estão a lutar e a cor do pendão que levam. */
type Group = [men: Man[], fight: boolean, color?: RGB | RGB[], folk?: boolean, /** Levam o saque às costas. */ loot?: boolean];
/** O boneco de cada tipo de tropa em cada época, nossos e de Castela. */
const OURS: Record<Corps, Figure[]> = { lanca: ['soldado', 'soldado', 'piqueiro'], besta: ['besteiro', 'arcabuzeiro', 'mosqueteiro'], cavalo: ['cavaleiro_m', 'cavaleiro', 'cavaleiro'] };
const FOES: Record<Corps, Figure[]> = { lanca: ['castelhano', 'castelhano', 'piqueiro_c'], besta: ['besteiro_c', 'arcabuzeiro_c', 'mosqueteiro_c'], cavalo: ['cavaleiro_m_c', 'cavaleiro_c', 'cavaleiro_c'] };
/** Os bonecos de tropa de uma época (para as imagens chegarem antes deles). */
export const troopFigures = (era: number): Figure[] => CORPS.flatMap(k => [OURS[k][era], FOES[k][era]]);
/** De que gente são as colunas de que não se sabe a conta: guarnições de Castela, aliados e terços do socorro. */
const PATROL: Mix = { lanca: 0.5, besta: 0.35, cavalo: 0.15 }, FOOT: Mix = { lanca: 0.55, besta: 0.45, cavalo: 0 }, SPEARS: Mix = { lanca: 1, besta: 0, cavalo: 0 };
interface Side { kinds: Record<Corps, Figure[]>; coat: RGB; meshes: Map<Figure, { mesh: Mesh; buf: Float32Array; n: number }> }
/** Boca da arma (de fogo ou besta) no modelo: ao lado, em altura e à frente. */
const MUZZLE = [0.24, 1.62, 1.5];
/** Homens fora da vila: guarnições das atalaias, colunas em marcha e lutas ao longe. `yaw`: para onde olham (ou o rumo da luta). */
export interface Squad extends P { key: string; ours: boolean; n: number; yaw: number; form: 'ring' | 'column' | 'line'; r?: number; /** Homens a par na coluna. */ wide?: number; mix?: Mix }
/** Pendão dos homens de Castelo de Vide. */
const GREEN: RGB = [0.2, 0.75, 0.3];
/** O pendão da nossa tropa que anda fora da vila. */
export const BANNER: RGB = [0.35, 0.72, 1];
/** E o dos terços que vêm de Estremoz. */
const WHITE: RGB = [0.96, 0.96, 1];

const O: P = { x: 0, z: 0 };
const MAX = 256, ARROWS = 48, FLAGS = 160;
/** Segundos que um homem leva a cair e a desaparecer. */
const FALL = 2.4;
/**
 * Homens que se desenham por cada um que conta na luta (cada um vale por uma lança: ele e quem o segue). Uma incursão
 * nunca tem menos de `least` homens à vista, num cerco vê-se um exército, e no último o maior de todos.
 */
const CROWD = { raid: 2.6, least: 12, siege: 2.6, last: 3 };
/** Quem leva armas desenha-se maior do que quem trabalha, e os castelhanos ainda um pouco mais. */
const TALL = { ours: 1.28, foes: 1.42 };
/** Pendões de Castela nas lanças: vermelhos e dourados. */
const CASTILE: RGB[] = [[0.86, 0.08, 0.06], [1, 0.76, 0.12]];
/** O povo que acode de forquilha quando a vila é atacada: quantos por cada soldado, e no máximo. */
const FOLK = { per: 0.9, most: 36 };
/** Cavalos do socorro. */
const RIDERS = 26;

/**
 * Tropa e incursões à vista: marcham em coluna, formam em linha, lutam corpo a corpo e caem um a um. Com
 * muralha, os besteiros sobem às torres da porta e disparam. Cada homem corre para o seu lugar na formação,
 * por isso as mudanças de ordem veem-se como numa tropa a sério.
 */
export class Troops {
  private foes: Side = { kinds: FOES, coat: [0.7, 0.12, 0.1], meshes: new Map() }; private ours: Side = { kinds: OURS, coat: [0.16, 0.3, 0.6], meshes: new Map() };
  private arrowMesh: Mesh; private arrowBuf = new Float32Array(16 * ARROWS);
  private arrows: Arrow[] = [];
  private raids = new Map<number, Man[]>();
  private soldiers: Man[] = [];
  /** Soldados acabados de treinar, à porta do edifício deles: vão a pé para a formatura. */
  private born: (P & { kind: Corps })[] = [];
  /** Quem anda com cada companhia (e onde ela estava). */
  private troop = new Map<number, { men: Man[]; x: number; z: number }>();
  /** Na sala: de que cor é, e para que lado fica, cada lugar. */
  rival?: (seat: number) => { x: number; z: number; color: RGB };
  /** Tropa minha que já se viu sair. */
  private sent = new Set<number>();
  private from = new Map<number, { seat?: number; home?: P; crowd: number; clear?: number; dust?: number }>();
  /** Os quartéis em que se divide o exército que nos cerca. */
  quarters?: (r: Raid) => Quarter[];
  /** O exército de socorro: a pé e a cavalo. */
  private relief: { foot: Man[]; horse: Man[]; dir: number } | undefined;
  /** Quem anda longe da vila (só os que estão à vista da câmara). */
  squads?: () => Squad[];
  private away = new Map<string, { men: Man[]; ours: boolean }>();
  /** Os homens de Castelo de Vide, com pendões verdes nas lanças. */
  private allies: Man[] = []; private flag: Mesh; private flagBuf = new Float32Array(16 * FLAGS); private flagCol = new Float32Array(4 * FLAGS).fill(1);
  private bands: Band[] = [];
  /** O povo que acode à luta, com forquilhas. */
  private folk: Man[] = []; private fork: Mesh; private forkBuf = new Float32Array(16 * MAX); private forks = 0;
  /** Sacos às costas de quem saqueou, e a carroça com o resto. */
  private sack: Mesh; private sackBuf = new Float32Array(16 * MAX); private sacks = 0; private carts = new Map<number, { cart: Mesh; mule?: Mesh; at: Man }>();
  private time = 0; private last = -1; private shoot = 0; private dust = 0; private cheerT = 0;
  /** O caminho que cada coluna já fez, e por onde se dá a volta à muralha. */
  private trails = new Map<string, Trail>(); private pass: Passage;
  /** Quem cai, golpes e setas, para o som. */
  onHit?: (x: number, z: number, what: 'sword' | 'arrow' | 'fall') => void;

  constructor(private scene: Scene, private look: Look, private game: Game, private ground: (x: number, z: number) => number, private puffs: Puffs, private cannons: Cannons, private ramparts?: Ramparts, private west?: Route) {
    this.pass = new Passage(game);
    const a = MeshBuilder.CreateBox('setas', { width: 0.17, height: 0.17, depth: 2.6 }, scene), m = new StandardMaterial('setas', scene);
    m.diffuseColor = new Color3(0.35, 0.2, 0.1); m.emissiveColor = new Color3(0.25, 0.16, 0.1); m.specularColor = Color3.Black();
    a.material = m; a.isPickable = false; a.alwaysSelectAsActiveMesh = true;
    a.thinInstanceSetBuffer('matrix', this.arrowBuf, 16, false);
    a.thinInstanceCount = 0;
    this.arrowMesh = a;
    const f = new Mesh('pendoes', scene), v = new VertexData(), g = new StandardMaterial('pendoes', scene);
    v.positions = [0.38, 3.3, 0.12, 0.38, 2.45, 0.12, -1, 2.87, 0.12]; v.indices = [0, 1, 2]; v.normals = [0, 0, 1, 0, 0, 1, 0, 0, 1];
    v.applyToMesh(f); g.emissiveColor = new Color3(0.35, 0.35, 0.35); g.specularColor = Color3.Black(); g.backFaceCulling = false;
    f.material = g; f.isPickable = false; f.alwaysSelectAsActiveMesh = true;
    f.thinInstanceSetBuffer('matrix', this.flagBuf, 16, false); f.thinInstanceSetBuffer('color', this.flagCol, 4, false); f.thinInstanceCount = 0;
    f.setEnabled(false); // (com zero instâncias o material seria compilado sem a cor de cada uma)
    this.flag = f;
    this.fork = forkModel(scene); this.fork.thinInstanceSetBuffer('matrix', this.forkBuf, 16, false); this.fork.thinInstanceCount = 0;
    this.sack = cargoModel(scene); this.sack.makeGeometryUnique(); this.sack.alwaysSelectAsActiveMesh = true; this.sack.thinInstanceSetBuffer('matrix', this.sackBuf, 16, false); this.sack.thinInstanceCount = 0; look.addCaster(this.sack);
  }

  /** A malha de um tipo de soldado; só se faz quando aparece o primeiro. */
  private mesh(side: Side, kind: Figure) {
    let q = side.meshes.get(kind);
    if (q) return q;
    const mesh = figureModel(this.scene, side.coat, true, kind), buf = new Float32Array(16 * MAX);
    mesh.makeGeometryUnique();
    mesh.alwaysSelectAsActiveMesh = true; // mudam de sítio a cada frame
    mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
    mesh.thinInstanceCount = 0;
    this.look.addCaster(mesh);
    side.meshes.set(kind, q = { mesh, buf, n: 0 });
    return q;
  }
  /** Homens de pé de cada tipo (o chefe não conta). */
  private count(men: Man[]): Mix { const n: Mix = { lanca: 0, besta: 0, cavalo: 0 }; for (const m of men) if (!m.down && !m.boss) n[m.kind ?? 'lanca']++; return n; }
  /** Dá um tipo a quem ainda não o tem, pelo que falta; com `strict` acerta também os outros (não se faz a meio de uma luta). */
  private dress(men: Man[], mix: Mix, strict = false) {
    const live = men.filter(m => !m.down && !m.boss);
    if (!strict && live.every(m => m.kind)) return;
    const want = headcount(mix, live.length), have: Mix = { lanca: 0, besta: 0, cavalo: 0 }, free: Man[] = [];
    for (const m of live) if (m.kind && (!strict || have[m.kind] < want[m.kind])) have[m.kind]++; else free.push(m);
    for (const m of free) have[m.kind = CORPS.reduce((a, b) => (want[b] - have[b] > want[a] - have[a] ? b : a))]++;
  }
  /** Cada homem de pé no primeiro lugar vago do seu tipo; o chefe tem o dele. */
  private seats(men: Man[], by: Record<Corps, Slot[]>, boss?: Slot): Slot[] {
    const i: Mix = { lanca: 0, besta: 0, cavalo: 0 };
    return men.filter(m => !m.down).map(m => { const k = m.kind ?? 'lanca'; return (m.boss ? boss : undefined) ?? by[k][i[k]++] ?? by[k][by[k].length - 1] ?? m; });
  }

  /** Acabou de se treinar um homem deste tipo: sai por esta porta. */
  hatch(kind: Corps, at: P) { this.born.push({ kind, x: at.x, z: at.z }); }
  /** Vitória: saltam de contentes. */
  cheer(seconds = 4) { this.cheerT = seconds; }

  /** Coluna de três (ou de `wide`) a seguir o chefe. */
  private column(lead: P, yaw: number, n: number, gap: number, wide = 3): Slot[] {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    return Array.from({ length: n }, (_, i) => { const row = Math.floor(i / wide) * gap * 1.15, col = ((i % wide) - (wide - 1) / 2) * gap; return { x: lead.x - s * row + c * col, z: lead.z - c * row - s * col, yaw }; });
  }
  /** Linhas de `wide` homens viradas para `yaw`, com a primeira a `back` metros do ponto. */
  private lines(at: P, yaw: number, n: number, gap: number, wide: number, back: number, stretch = 1): Slot[] {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    return Array.from({ length: n }, (_, i) => {
      const r = Math.floor(i / wide), full = Math.min(wide, n - r * wide), col = ((i % wide) - (full - 1) / 2) * gap, row = back + r * gap * stretch;
      return { x: at.x - s * row + c * col, z: at.z - c * row - s * col, yaw };
    });
  }

  /** Coluna de marcha: os cavalos à frente, em filas mais largas, depois as lanças e no fim quem atira. */
  private march(lead: P, yaw: number, n: Mix, gap: number, wide = 3, key = ''): Record<Corps, Slot[]> {
    const w = Math.max(1, Math.round(wide * 0.6)), cavalo = this.lines(O, 0, n.cavalo, gap * 1.7, w, 0, 1.35), back = Math.ceil(n.cavalo / w) * gap * 1.7 * 1.35;
    const foot = this.column({ x: 0, z: -back }, 0, n.lanca + n.besta, gap, wide), all = this.follow(key, lead, yaw, [...cavalo, ...foot]), on = all.slice(n.cavalo);
    return { cavalo: all.slice(0, n.cavalo), lanca: on.slice(0, n.lanca), besta: on.slice(n.lanca) };
  }
  /** Lugares de uma fila que vai para norte a partir da origem, postos no caminho por onde o primeiro já passou. */
  private follow(key: string, lead: P, yaw: number, slots: Slot[]): Slot[] {
    let trail = this.trails.get(key);
    if (!trail) this.trails.set(key, trail = new Trail(yaw));
    trail.push(lead, 8 - Math.min(0, ...slots.map(q => q.z)));
    const head = { ...lead, yaw }, rows = new Map<number, P & { yaw: number }>();
    return slots.map(q => {
      let c = rows.get(q.z);
      if (!c) rows.set(q.z, c = q.z > -0.5 ? head : trail.at(-q.z));
      return { ...this.pass.aside(c, q.x), yaw: c.yaw };
    });
  }
  /** A formação de quem luta em `mid` virado para `yaw`, toda do lado da muralha em que eles estão. */
  private hem<T extends Record<string, Slot[]>>(mid: P, yaw: number, by: T): T {
    if (!this.pass.any) return by;
    const from = { x: mid.x - Math.sin(yaw) * 4.6, z: mid.z - Math.cos(yaw) * 4.6 };
    return Object.fromEntries(Object.entries(by).map(([k, l]) => [k, this.pass.fit(from, l)])) as T;
  }
  /**
   * Linhas de combate: lanças à frente, quem atira atrás delas e os cavalos nas alas, a carregar e a voltar atrás. Com
   * `narrow` (a uma porta) os cavalos esperam atrás. `more`: homens a pé de outra gente, no fim das linhas.
   */
  private battle(at: P, yaw: number, n: Mix, gap: number, wide: number, back: number, narrow = false, more = 0): Record<Corps, Slot[]> & { more: Slot[] } {
    const on = n.lanca + n.besta, foot = this.lines(at, yaw, on + more, gap, wide, back), deep = Math.ceil((on + more) / wide), s = Math.sin(yaw), c = Math.cos(yaw);
    let cavalo: Slot[];
    if (narrow) cavalo = this.lines(at, yaw, n.cavalo, gap * 1.6, Math.max(2, Math.round(wide * 0.6)), back + (deep + 0.8) * gap, 1.4);
    else {
      const file = Math.max(1, Math.ceil(n.cavalo / 6)), half = on + more ? (Math.min(wide, on + more) / 2 + 1.3) * gap : gap * 0.9;
      cavalo = Array.from({ length: n.cavalo }, (_, i) => {
        const side = i % 2 ? 1 : -1, k = i >> 1, u = side * (half + (k % file) * gap * 1.6), v = Math.sin(this.time * 0.8 + side) * 4.5 - back - Math.floor(k / file) * gap * 2.4;
        return { x: at.x + c * u + s * v, z: at.z - s * u + c * v, yaw };
      });
    }
    return { cavalo, lanca: foot.slice(0, n.lanca), besta: foot.slice(n.lanca, on), more: foot.slice(on) };
  }
  /** Os mesmos lugares para todos, sem olhar ao tipo. */
  private any(slots: Slot[], n: Mix): Record<Corps, Slot[]> { return { lanca: slots.slice(0, n.lanca), besta: slots.slice(n.lanca, n.lanca + n.besta), cavalo: slots.slice(n.lanca + n.besta) }; }

  /** Em rodas à volta de um ponto: de guarda (`out`: virados para fora) ou a descansar. */
  private rings(at: P, n: number, gap: number, r: number, out: boolean, skip = 0): Slot[] {
    const slots: Slot[] = [];
    for (let k = 0; slots.length < n; k++) {
      const R = r + k * gap * 1.6, fit = Math.max(3, Math.floor((Math.PI * 2 * R) / (gap * 2.1))), m = Math.min(fit, n - slots.length);
      for (let i = 0; i < m; i++) { const a = ((i + k * 0.5) / m) * Math.PI * 2 + skip; slots.push({ x: at.x + Math.sin(a) * R, z: at.z + Math.cos(a) * R, yaw: out ? a : a + Math.PI }); }
    }
    return slots;
  }

  /** Tropa ao longe. Quem chega a uma atalaia passa a guarnição, e quem sai dela passa a coluna: são os mesmos homens. */
  private syncAway(dt: number, gap: number, foes: Group[], ours: Group[]) {
    const list = this.squads?.() ?? [], keys = new Set(list.map(q => q.key)), loose = [...this.away].filter(([k]) => !keys.has(k));
    for (const q of list) {
      let e = this.away.get(q.key);
      if (!e) {
        const k = loose.findIndex(([, o]) => o.ours === q.ours && o.men[0] && Math.hypot(o.men[0].x - q.x, o.men[0].z - q.z) < 60);
        this.away.set(q.key, e = { ours: q.ours, men: k < 0 ? [] : loose.splice(k, 1)[0][1].men });
      }
      const mix = q.mix ?? (q.ours ? this.game.corps : PATROL);
      this.muster(e.men, q, q.n, mix); this.dress(e.men, mix);
      const n = this.count(e.men), slots = q.form === 'ring' ? this.any(this.rings(q, q.n, gap, q.r ?? 8, true, q.yaw), n) : q.form === 'column' ? this.march(q, q.yaw, n, gap, q.wide, q.key) : this.battle(q, q.yaw, n, gap, 6, gap * 0.8);
      this.steer(e.men, this.seats(e.men, slots), dt, q.ours ? RAIA.pace : BALANCE.raiderSpeed);
      e.men = e.men.filter(m => m.down < FALL);
      (q.ours ? ours : foes).push([e.men, q.form === 'line']);
      if (q.form === 'line' && !q.ours) this.scuffle(q, q.yaw, dt);
    }
    for (const k of this.away.keys()) if (!keys.has(k)) { this.away.delete(k); this.trails.delete(k); }
  }
  /** Pó e pancadas onde se luta. */
  private scuffle(mid: P, yaw: number, dt: number) {
    if ((this.dust -= dt) >= 0) return;
    this.dust = 0.5;
    const k = (Math.random() - 0.5) * 8;
    this.puffs.ring(mid.x + Math.cos(yaw) * k, this.ground(mid.x, mid.z), mid.z - Math.sin(yaw) * k, 1.4, 4); this.onHit?.(mid.x, mid.z, 'sword');
  }

  private spawn(p: Slot): Man { return { x: p.x, z: p.z, yaw: p.yaw, up: p.y ?? 0, down: 0, pace: 0, seed: Math.random() * 10 }; }

  /** Acerta o número de homens de pé: chegam já ao seu lugar (ou a `at`), ou caem, primeiro do tipo que perdeu gente. */
  private muster(men: Man[], at: P, alive: number, mix?: Mix) {
    let up = men.filter(m => !m.down).length;
    if (up === alive) return;
    for (; up < alive; up++) men.push({ ...this.spawn({ x: at.x, z: at.z, yaw: 0 }), fresh: true });
    if (up <= alive) return;
    const want = mix && headcount(mix, alive - Number(men.some(m => m.boss && !m.down)));
    for (; up > alive; up--) {
      // Cai quem está à frente.
      const list = men.filter(m => !m.down && (!m.boss || up === 1)), n = want && this.count(list), extra = n && CORPS.reduce((a, b) => (n[b] - want[b] > n[a] - want[a] ? b : a));
      const these = extra && n[extra] > want[extra] ? list.filter(m => (m.kind ?? 'lanca') === extra) : list, m = these[Math.floor(Math.random() * Math.min(6, these.length))];
      m.down = 0.01;
      this.puffs.ring(m.x, this.ground(m.x, m.z) + m.up, m.z, 0.8, 4);
      this.onHit?.(m.x, m.z, 'fall');
    }
  }

  /** Cada um corre para o seu lugar. */
  private steer(men: Man[], slots: Slot[], dt: number, speed: number, jump = true, far = 60, foe = false) {
    let n = 0;
    for (const m of men) {
      if (m.down) { m.down += dt; continue; }
      const q = slots[n++];
      if (!q) continue;
      if (m.fresh) { m.x = q.x; m.z = q.z; m.yaw = q.yaw; m.up = q.y ?? 0; m.fresh = false; }
      const up = q.y ?? 0;
      let dx = q.x - m.x, dz = q.z - m.z, d = Math.hypot(dx, dz);
      m.up += Math.max(-14 * dt, Math.min(14 * dt, up - m.up)); // sobe e desce a escada da torre
      if (jump && d > far) { m.x = q.x; m.z = q.z; m.up = up; m.way = undefined; dx = dz = d = 0; } // acabado de carregar o jogo
      // Com uma muralha pelo meio, dá a volta pelo portão (quem sobe às torres, ou desce delas, já lá está encostado).
      if (d > 2.5 && !up && m.up < 0.5) { const p = this.pass.next(m, q, foe, dt); if (p !== q) { dx = p.x - m.x; dz = p.z - m.z; d = Math.hypot(dx, dz); } }
      const step = Math.min(d, speed * (d > 6 ? 1.9 : 1.15) * dt);
      if (d > 0.02) { m.x += (dx / d) * step; m.z += (dz / d) * step; }
      m.pace = dt > 0 ? m.pace * 0.8 + (d > 0.35 ? 0.2 : 0) : m.pace;
      const want = d > 0.6 ? Math.atan2(dx, dz) : q.yaw, turn = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw));
      m.yaw += turn * Math.min(1, dt * 9);
    }
  }

  private draw(side: Side, groups: Group[], scale: number) {
    const era = this.game.era;
    for (const q of side.meshes.values()) q.n = 0;
    for (const [men, fight, color, folk, loot] of groups) for (const m of men) {
      const kind: Corps = m.boss ? 'cavalo' : m.kind ?? 'lanca', horse = !folk && kind === 'cavalo', gun = !folk && kind === 'besta', who = folk ? 'colono' : side.kinds[kind][era] ?? side.kinds[kind][0], to = this.mesh(side, who);
      if (to.n >= MAX) continue;
      const y = this.up(m), i = to.n++;
      if (m.down) this.fallen(to.buf, i, m, y, scale);
      else if (horse) { if (m.pace > 0.35 || fight) gallopMatrix(to.buf, i, m.x, y, m.z, m.yaw, scale, this.time * 10 + m.seed, fight && m.pace < 0.35 ? 0.1 : 0.32); else idleMatrix(to.buf, i, m.x, y, m.z, m.yaw, scale, this.time * 2 + m.seed); }
      else if (fight && gun && m.pace < 0.35) {
        // Atira, leva o coice e recarrega (os homens não disparam todos à vez).
        const c = (this.time * 0.3 + m.seed) % 1, k = c < 0.1 ? 1 - c / 0.1 : 0;
        if (m.cycle !== undefined && c < m.cycle) this.shot(m, y, scale);
        m.cycle = c;
        walkMatrix(to.buf, i, m.x - Math.sin(m.yaw) * k * 0.35, y, m.z - Math.cos(m.yaw) * k * 0.35, m.yaw, scale, c > 0.25 && c < 0.8 ? this.time * 7 + m.seed : 0, 0.02, 0.05);
      } else if (fight && m.pace < 0.35) {
        // Estocada: avança de repente e recua devagar.
        const c = (this.time * 1.5 + m.seed) % 1, k = c < 0.18 ? c / 0.18 : 1 - (c - 0.18) / 0.82, r = k * 0.9 * (scale / 1.3);
        walkMatrix(to.buf, i, m.x + Math.sin(m.yaw) * r, y, m.z + Math.cos(m.yaw) * r, m.yaw + Math.sin(this.time * 3 + m.seed) * 0.12, scale, k * 1.1, 0.12, 0.2);
      } else if (m.pace > 0.35) walkMatrix(to.buf, i, m.x, y, m.z, m.yaw, scale, this.time * 11 + m.seed);
      else if (this.cheerT > 0 && side === this.ours) walkMatrix(to.buf, i, m.x, y, m.z, m.yaw, scale, this.time * 8 + m.seed, 0.7, 0.1);
      else idleMatrix(to.buf, i, m.x, y, m.z, m.yaw, scale, this.time * 2 + m.seed);
      // Pendão na ponta da lança (no pique fica mais alto).
      if (loot && !m.down && !horse && this.sacks < MAX && m.seed < 7) this.sackBuf.set(to.buf.subarray(i * 16, i * 16 + 16), this.sacks++ * 16);
      if (folk && this.forks < MAX) this.forkBuf.set(to.buf.subarray(i * 16, i * 16 + 16), this.forks++ * 16);
      const tint = color && (Array.isArray(color[0]) ? (color as RGB[])[Math.floor(m.seed * 7) % color.length] : color as RGB);
      if (tint && !gun && !horse && this.pennants < FLAGS) {
        const o = this.pennants * 16, src = i * 16;
        this.flagBuf.set(to.buf.subarray(src, src + 16), o);
        if (who.startsWith('piqueiro')) for (let k = 0; k < 3; k++) this.flagBuf[o + 12 + k] += to.buf[src + 4 + k] * 1.3;
        this.flagCol.set([...tint, 1], this.pennants++ * 4);
      }
    }
    for (const q of side.meshes.values()) if (q.n || q.mesh.thinInstanceCount) { q.mesh.thinInstanceCount = q.n; q.mesh.thinInstanceBufferUpdated('matrix'); }
  }
  private pennants = 0;
  /** Um tiro: seta de besta, ou clarão e fumo na boca da arma. */
  private shot(m: Man, y: number, scale: number) {
    const s = Math.sin(m.yaw), c = Math.cos(m.yaw), [u, h, f] = MUZZLE, from = { x: m.x + (c * u + s * f) * scale, y: y + h * scale, z: m.z + (c * f - s * u) * scale };
    if (this.game.era > 0) return this.cannons.musket(from, m.yaw);
    const d = 13 + Math.random() * 8, side = (Math.random() - 0.5) * 5, bx = from.x + s * d + c * side, bz = from.z + c * d - s * side;
    if (this.arrows.length < ARROWS) this.arrows.push({ ax: from.x, ay: from.y, az: from.z, bx, by: this.ground(bx, bz) + 1.2, bz, t: 0, dur: Math.max(0.35, d / 40) });
    if (Math.random() < 0.4) this.onHit?.(m.x, m.z, 'arrow');
  }
  private up(m: Man) { return this.ground(m.x, m.z) + m.up; }

  /** Tomba para trás, fica um instante no chão e some-se. */
  private fallen(out: Float32Array, i: number, m: Man, y: number, scale: number) {
    const a = Math.min(1, m.down / 0.45) ** 2 * 1.5, s = scale * Math.max(0.001, Math.min(1, (FALL - m.down) / 0.5));
    const c = Math.cos(m.yaw), sn = Math.sin(m.yaw), ca = Math.cos(a), sa = Math.sin(a), o = i * 16;
    // roda à volta do eixo lateral: o alto do corpo vai para −frente
    out.set([c * s, 0, -sn * s, 0, -sn * sa * s, ca * s, -c * sa * s, 0, sn * ca * s, sa * s, c * ca * s, 0, m.x, y + 0.25 * Math.min(1, a) * scale, m.z, 1], o);
  }

  private volley(from: { x: number; y: number; z: number }[], at: Man[], dt: number, rest = 1) {
    const up = at.filter(m => !m.down);
    if (!from.length || !up.length || (this.shoot -= dt) > 0) return;
    this.shoot = (0.08 + Math.random() * 0.16) * rest;
    const a = from[Math.floor(Math.random() * from.length)], b = up[Math.floor(Math.random() * up.length)], d = Math.hypot(b.x - a.x, b.z - a.z);
    if (this.game.era > 0) { this.cannons.musket({ x: a.x, y: a.y + 1.6, z: a.z }, Math.atan2(b.x - a.x, b.z - a.z)); this.shoot *= 3; return; }
    if (this.arrows.length < ARROWS) this.arrows.push({ ax: a.x, ay: a.y + 2.2, az: a.z, bx: b.x, by: this.up(b) + 1.2, bz: b.z, t: 0, dur: Math.max(0.35, d / 55) });
    this.onHit?.(a.x, a.z, 'arrow');
  }

  /** `scale`: tamanho das figuras (maiores vistas de longe); `yard`: onde a tropa forma quando está em casa (`after`: a cavalo, ao lado de tantos homens a pé). */
  sync(size: number, yard: Yard) {
    const scale = size * TALL.ours, s = this.game.s, dt = this.last < 0 ? 0 : Math.max(0, Math.min(1.5, s.time - this.last)), gap = 1.55 * Math.max(1, scale / 1.15);
    this.last = s.time; this.time += Math.min(dt, 0.12);
    this.cheerT = Math.max(0, this.cheerT - dt);
    this.pass.tick();
    const groups: Group[] = [], leaving: Group[] = [], seen = new Set<number>(), army = s.army, near = (r: Raid) => army && Math.hypot(r.x - army.x, r.z - army.z) < 60;
    let front: Raid | undefined;
    for (const r of s.raids) {
      seen.add(r.id);
      const men = this.raids.get(r.id) ?? [];
      if (!men.length) { this.raids.set(r.id, men); this.from.set(r.id, { ...(r.from ? { seat: r.seat } : { home: r.home }), crowd: this.crowd(r) }); }
      const from = this.from.get(r.id)!, many = Math.round(r.strength * from.crowd), R = r.siege?.relief;
      const color = r.from ? this.toward(r.seat).color : CASTILE, raid = !r.from && !r.siege; // (`raid`: incursão de Castela, com chefe)
      const mix = r.mix ?? SPEARS;
      this.muster(men, r, Math.min(MAX, Math.ceil(standing(r) * from.crowd) + Number(raid)), mix);
      if (raid && men[0]?.fresh && !men.some(m => m.boss)) men[0].boss = true;
      this.dress(men, mix);
      const n = this.count(men), left = n.lanca + n.besta + n.cavalo;
      let by: Record<Corps, Slot[]>, boss: Slot | undefined;
      if (R?.go && Math.hypot(R.x - R.at.x, R.z - R.at.z) < 230) {
        // Vem aí o socorro: três em cada quatro correm para as linhas desse lado; os outros guardam o acampamento.
        const { mid, yaw } = this.clashAt(r, R), rear = Math.round(many * 0.25), c = this.face(r), met = army && near(r);
        by = this.any([...this.lines(mid, yaw, Math.max(0, left - rear), gap, 18, gap * 0.8), ...(met ? this.lines(c.mid, c.yaw, rear, gap, 9, gap * 0.8) : this.rings(r, rear, gap, 4.5, true))], n);
        if (r.fight) { if (!front) front = r; this.scuffle(mid, yaw, dt); if (met) this.scuffle(c.mid, c.yaw, 0); }
      } else if (r.fight) {
        const c = this.face(r), gate = !!r.gate && !r.siege;
        const wide = gate ? 6 : from.crowd > 1 ? Math.max(7, Math.min(13, Math.ceil(Math.sqrt(many * 3.2)))) : 7;
        by = this.hem(c.mid, c.yaw, this.battle(c.mid, c.yaw, n, gap, wide, gate ? 3.6 : gap * 0.8, gate));
        boss = this.lines(c.mid, c.yaw, 1, gap, 1, (Math.ceil((n.lanca + n.besta) / wide) + (gate ? Math.ceil(n.cavalo / 4) * 2.3 : 0) + 1.6) * gap)[0];
        if (!front) front = r;
        this.scuffle(c.mid, c.yaw, dt);
      } else if (r.siege?.on) {
        const Q = this.quarters?.(r) ?? [];
        by = this.any(Q.length ? Q.flatMap(q => this.rings(q, Math.round(many * q.share), gap, 4.5, false)) : this.rings(r, many, gap, 4.5, false), n);
        from.clear = this.game.war.ring;
      }
      else {
        const q = r.path?.[0], yaw = q ? Math.atan2(q.x - r.x, q.z - r.z) : men[0]?.yaw ?? 0;
        by = this.march(r, yaw, n, gap, from.crowd > 1 ? (many > 40 ? 6 : many > 18 ? 5 : 4) : 3, `r${r.id}`);
        [boss] = this.pass.fit(r, [{ x: r.x + Math.sin(yaw) * gap * 2.6, z: r.z + Math.cos(yaw) * gap * 2.6, yaw }]);
        // O pó que a coluna levanta vê-se antes de se verem os homens.
        const all = [...by.cavalo, ...by.lanca, ...by.besta];
        if (all.length && from.crowd > 1 && (from.dust = (from.dust ?? 0) - dt) < 0) { from.dust = 0.45; const tail = all[Math.floor((0.35 + Math.random() * 0.65) * (all.length - 1))]; this.puffs.ring(tail.x, this.ground(tail.x, tail.z), tail.z, 1.8 * gap / 2, 3); }
      }
      this.steer(men, this.seats(men, by, boss), dt, BALANCE.raiderSpeed, !r.siege?.on, 60, !r.booty);
      groups.push([men, !!r.fight, color, false, !!r.booty]);
      if (r.booty && !r.fight) this.haul(r, by, gap, size, dt); else this.unhitch(r.id);
      if (R?.go) this.syncRelief(r, R, gap, dt);
    }
    // Incursão acabada: os que sobraram voltam para Castela.
    for (const [id, men] of this.raids) if (!seen.has(id)) {
      const q = this.from.get(id);
      this.raids.delete(id); this.from.delete(id); this.unhitch(id); this.trails.delete(`r${id}`);
      this.bands.push({ men, t: 0, clear: q?.clear ?? this.skirt, gone: q?.clear ? 34 : undefined, ...this.toward(q?.seat, q?.home) });
      // O socorro festeja nas linhas tomadas; a cavalaria vai atrás de quem foge.
      if (this.relief) {
        const { foot, horse, dir } = this.relief;
        this.bands.push({ men: foot, t: -14, ours: true, dir }, { men: horse, t: -1.5, ours: true, clear: q?.clear, gone: 24, dir: this.toward(q?.seat, q?.home).dir });
        this.relief = undefined;
      }
    }
    if (this.relief) leaving.push([this.relief.foot, s.raids.some(r => r.fight?.relief), WHITE], [this.relief.horse, s.raids.some(r => r.fight?.relief)]);
    // A minha tropa que vai atacar um rival sai da formatura e desce a encosta para o lado dele.
    for (const p of s.rivals?.parties ?? []) {
      if (this.sent.has(p.id)) continue;
      this.sent.add(p.id);
      const seat = this.seatOf?.(p.to), up = this.soldiers.filter(m => !m.down), men = up.slice(Math.max(0, up.length - p.men));
      if (seat === undefined || p.stage !== 'out' || p.way - p.left > 5) continue;
      this.soldiers = this.soldiers.filter(m => !men.includes(m));
      const { dir } = this.toward(seat), first = men[0];
      if (this.pass.any && first) {
        const R = this.skirt! + 20, out = { x: this.game.hall.x + Math.sin(dir) * R, z: this.game.hall.z + Math.cos(dir) * R }, way = this.game.war.walkway(first, out, false);
        for (const m of men) m.way = way.slice();
      }
      this.bands.push({ men, t: 0, ours: true, dir, gone: this.pass.any ? 60 : undefined });
    }
    this.bands = this.bands.filter(b => {
      b.t += dt;
      for (const m of b.men) {
        if (m.down) { m.down += dt; continue; }
        if (b.t < 0) { m.pace = 0; continue; }
        // Quem sai de dentro vai primeiro ao portão.
        while (m.way?.length && Math.hypot(m.way[0].x - m.x, m.way[0].z - m.z) < 1.5) m.way.shift();
        const p = m.way?.[0];
        m.yaw = p ? Math.atan2(p.x - m.x, p.z - m.z) : this.bend(m, b) + Math.sin(m.seed) * 0.2; m.pace = 1;
        const v = m.boss || m.kind === 'cavalo' ? 13 : 8;
        m.x += Math.sin(m.yaw) * v * dt; m.z += Math.cos(m.yaw) * v * dt;
        if (b.t > (b.gone ?? (b.ours ? 34 : 16))) m.down = FALL; // já vão longe
      }
      b.men = b.men.filter(m => m.down < FALL);
      (b.ours ? leaving : groups).push([b.men, false, b.color]);
      return b.men.length > 0;
    });
    for (const [men] of groups) for (let k = men.length - 1; k >= 0; k--) if (men[k].down >= FALL) men.splice(k, 1);

    const teams = this.syncBands(dt, gap, yard, leaving);

    // A nossa tropa: em casa forma no terreiro; na rua marcha; à porta da muralha divide-se entre as torres e o chão.
    const n = Math.min(128, s.soldiers), help = this.game.war.foes.some(r => !r.from) ? this.game.trade.allies : 0, all = n + help, camp = s.raids.find(r => r.siege?.on && !r.fight && !r.siege.sortie);
    const foe = s.raids.find(r => r.fight && inFight(r, 0)) ?? s.raids.find(near) ?? camp;
    let by: Record<Corps, Slot[]>, friends: Slot[] = [], archers: Slot[] = [];
    const post = foe && army && !army.path.length, mix = this.game.corps;
    // Quem se treinou agora sai pela porta; os outros que faltam (ao abrir o jogo) já estão no seu lugar.
    for (const b of this.born.splice(0)) if (this.soldiers.filter(m => !m.down).length < n) this.soldiers.push({ ...this.spawn({ x: b.x, z: b.z, yaw: 0 }), kind: b.kind });
    this.muster(this.soldiers, army ?? yard('lanca', 0), n, mix);
    this.dress(this.soldiers, mix, !post);
    // Na mesma luta, as companhias formam com a guarnição.
    const mates = (post && teams.get(foe!)) || []; teams.delete(foe!);
    const team = mates.length ? [...this.soldiers, ...mates] : this.soldiers, N = this.count(team), wide = 7;
    if (post) {
      // Quem atira sobe às torres da porta, enquanto lá houver lugar; os outros esperam-nos cá em baixo.
      const c = this.face(foe!), gate = !!foe!.gate && !(foe!.siege && foe!.fight), top = gate ? this.ramparts?.posts(...foe!.gate!) ?? [] : [];
      archers = top.slice(0, N.besta).map(p => ({ x: p.x, z: p.z, y: p.y - this.ground(p.x, p.z), yaw: c.yaw + Math.PI }));
      const q = this.hem(c.mid, c.yaw + Math.PI, this.battle(c.mid, c.yaw + Math.PI, { ...N, besta: N.besta - archers.length }, gap, gate ? 5 : wide, gate ? 4.5 : gap * 0.8, gate, help));
      by = { ...q, besta: [...archers, ...q.besta] }; friends = q.more;
    } else if (army) {
      const q = army.path[0], yaw = q ? Math.atan2(q.x - army.x, q.z - army.z) : this.soldiers[0]?.yaw ?? 0;
      const tail = -this.column(O, 0, all + N.cavalo * 2, gap)[Math.max(0, n + N.cavalo * 2 - 1)]?.z || 0;
      by = this.march(army, yaw, N, gap, 3, 'army'); friends = this.follow('army', army, yaw, this.column({ x: 0, z: -tail - gap }, 0, help, gap));
    } else {
      this.trails.delete('army');
      const row = (k: Corps, from: number, m: number) => Array.from({ length: m }, (_, i) => yard(k, from + i));
      by = { lanca: row('lanca', 0, N.lanca), besta: row('besta', 0, N.besta), cavalo: row('cavalo', 0, N.cavalo) }; friends = row('lanca', N.lanca, help);
    }
    this.steer(team, this.seats(team, by), dt, BALANCE.soldierSpeed, true, 260); // (de um terreiro ao outro vão a pé)
    for (const [r, men] of teams) { const c = this.face(r); this.steer(men, this.seats(men, this.hem(c.mid, c.yaw + Math.PI, this.battle(c.mid, c.yaw + Math.PI, this.count(men), gap, wide, gap * 0.8))), dt, BALANCE.soldierSpeed); }
    this.soldiers = this.soldiers.filter(m => m.down < FALL);
    // O povo larga o trabalho e acode atrás da tropa; acabada a luta, volta para a Câmara e some-se.
    const hall = this.game.hall, riot = post && foe && !foe.from && !this.game.havoc.ringing, crowd = riot ? Math.min(FOLK.most, Math.round(n * FOLK.per), Math.floor(s.settlers * 0.7)) : 0;
    if (crowd > this.folk.length && dt > 0) this.folk.push(this.spawn({ x: hall.x + (Math.random() - 0.5) * 12, z: hall.z + (Math.random() - 0.5) * 12, yaw: 0 }));
    if (this.folk.length) {
      const c = riot ? this.face(foe!) : undefined, across = foe?.gate && !(foe.siege && foe.fight) ? 5 : 7, back = (Math.ceil((N.lanca + N.besta + help - archers.length) / across) + (across < 7 && N.cavalo ? Math.ceil(N.cavalo / 3) * 2.3 : 0) + 1.4) * gap;
      this.steer(this.folk, c && crowd ? this.hem(c.mid, c.yaw + Math.PI, { l: this.lines(c.mid, c.yaw + Math.PI, Math.max(crowd, this.folk.length), gap, 8, back) }).l : this.folk.map(() => ({ x: hall.x, z: hall.z, yaw: 0 })), dt, BALANCE.soldierSpeed * 1.35, false);
      if (!riot) this.folk = this.folk.filter(m => Math.hypot(m.x - hall.x, m.z - hall.z) > 7);
    }
    // Aliados: chegam pela estrada de Castelo de Vide quando há perigo e voltam por onde vieram.
    if (this.west) {
      const far = (i: number): Slot => { const p = this.west!.at(Math.min(1, (170 + i * 3) / this.west!.length)); return { ...p, yaw: p.yaw }; };
      while (this.allies.length < help) this.allies.push(this.spawn(far(this.allies.length)));
      this.dress(this.allies, FOOT);
      this.steer(this.allies, help ? friends : this.allies.map((_, i) => far(i)), dt, BALANCE.soldierSpeed * 1.3, false);
      if (!help) this.allies = this.allies.filter((m, i) => { const q = far(i); return Math.hypot(m.x - q.x, m.z - q.z) > 3; });
    }

    // Setas: dos besteiros na muralha e das torres de vigia ali perto.
    const shots = archers.map(a => ({ x: a.x, z: a.z, y: this.ground(a.x, a.z) + a.y! }));
    if (front) {
      const men = this.raids.get(front.id)!, towers = s.buildings.filter(b => b.type === 'torre' && b.built >= 1 && Math.hypot(b.x - front!.x, b.z - front!.z) < 90).map(b => ({ x: b.x, y: this.ground(b.x, b.z) + 12, z: b.z }));
      this.volley(towers, men, dt); // (quem leva besta ou arma de fogo já atira por si)
    } else if (camp && shots.length) this.volley(shots, this.raids.get(camp.id) ?? [], dt, 9); // cerco: uma seta de vez em quando
    this.syncAway(dt, gap, groups, leaving);
    this.drawArrows(dt);
    // Pendões nas lanças: verdes nos aliados, da cor do jogador nos homens de um rival.
    this.pennants = 0; this.forks = 0; this.sacks = 0;
    this.draw(this.foes, groups, size * TALL.foes);
    this.draw(this.ours, [[this.soldiers, !!front && !!post], ...leaving, [this.allies, !!front && !!post, GREEN], [this.folk, !!front && !!post, undefined, true]], scale);
    this.fork.thinInstanceCount = this.forks; if (this.forks) this.fork.thinInstanceBufferUpdated('matrix');
    this.sack.thinInstanceCount = this.sacks; if (this.sacks) this.sack.thinInstanceBufferUpdated('matrix');
    this.flag.setEnabled(this.pennants > 0); this.flag.thinInstanceCount = this.pennants; this.flag.thinInstanceBufferUpdated('matrix'); this.flag.thinInstanceBufferUpdated('color');
  }

  // ---------- Companhias ----------

  /** Uma companhia que sai leva os homens da formatura, de cada tipo os que lá vão. */
  private call(b: Company) {
    const men: Man[] = [];
    for (const k of CORPS) if (b.men[k]) men.push(...this.soldiers.filter(m => !m.down && m.kind === k).slice(-b.men[k]));
    this.soldiers = this.soldiers.filter(m => !men.includes(m));
    this.troop.set(b.id, { men, x: b.x, z: b.z });
  }
  /** Os homens que o jogador escolheu com o rato passam a ser estes, e não outros quaisquer. */
  assign(id: number, men: Man[]) {
    this.soldiers = this.soldiers.filter(m => !men.includes(m));
    for (const e of this.troop.values()) e.men = e.men.filter(m => !men.includes(m));
    const b = this.game.bands.of(id); if (b) this.troop.set(id, { men, x: b.x, z: b.z });
  }
  /** Os nossos que se podem escolher: quem são e com quem andam (0 = a guarnição). */
  get pickable(): { m: Man; id: number }[] {
    const up = (men: Man[], id: number) => men.filter(m => !m.down && !m.boss).map(m => ({ m, id }));
    return [...up(this.soldiers, 0), ...[...this.troop].flatMap(([id, e]) => up(e.men, id))];
  }
  menOf(id: number) { return this.troop.get(id)?.men ?? []; }
  height(m: Man) { return this.up(m); }
  /** A nossa tropa vai agora a passar por esta porta (ou está mesmo a chegar a ela)? */
  through(p: P) {
    const near = (q: P, d: number) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < d * d, { army } = this.game.s, l = this.game.bands.list;
    if ((army?.path.length && near(army, 17)) || l.some(b => b.path.length && near(b, 17))) return true;
    const walks = (men: Man[]) => men.some(m => !m.down && m.pace > 0.6 && m.up < 0.5 && near(m, 6));
    return walks(this.soldiers) || walks(this.allies) || walks(this.folk) || [...this.troop.values()].some(e => walks(e.men)) || this.bands.some(b => b.ours && walks(b.men));
  }
  /** A incursão que está debaixo deste ponto do chão, a contar com os homens todos dela. */
  foeAt(p: P, reach: number): number | null {
    let best = reach, id: number | null = null;
    for (const r of this.game.s.raids) for (const m of [r, ...(this.raids.get(r.id) ?? [])]) { const d = Math.hypot(m.x - p.x, m.z - p.z); if (d < best && !r.fight?.relief) { best = d; id = r.id; } }
    return id;
  }
  /** As companhias em marcha, à espera ou a voltar. Devolve quem está a lutar, por incursão. */
  private syncBands(dt: number, gap: number, yard: Yard, draw: Group[]) {
    const B = this.game.bands, s = this.game.s, away = B.list, teams = new Map<Raid, Man[]>(), gate = this.game.war.gate;
    for (const b of away) if (!this.troop.has(b.id)) this.call(b);
    for (const [id, e] of this.troop) if (!away.some(b => b.id === id)) {
      // Chegaram a casa, ou caíram todos lá fora (ou juntaram-se a outros que estavam ali).
      const into = away.find(b => this.troop.has(b.id) && b.id !== id && Math.hypot(b.x - e.x, b.z - e.z) < 12 && heads(b.men) > this.troop.get(b.id)!.men.filter(m => !m.down).length);
      if (into) { this.troop.get(into.id)!.men.push(...e.men); this.troop.delete(id); continue; }
      const lost = Math.hypot(e.x - gate.x, e.z - gate.z) > 16;
      this.troop.delete(id); this.trails.delete(`b${id}`);
      for (const m of e.men) { m.picked = false; if (lost && !m.down) m.down = 0.01; this.soldiers.push(m); }
    }
    for (const b of away) {
      const e = this.troop.get(b.id)!, r = s.raids.find(q => q.fight && !q.fight.relief && inFight(q, b.id));
      e.x = b.x; e.z = b.z;
      this.muster(e.men, b, heads(b.men), b.men); this.dress(e.men, b.men, !r);
      e.men = e.men.filter(m => m.down < FALL);
      draw.push([e.men, !!r, BANNER]);
      if (r) {
        teams.set(r, [...(teams.get(r) ?? []), ...e.men]); // a lutar, entram nas linhas com os outros
        continue;
      }
      const q = b.path[0], n = this.count(e.men), look = q ?? s.raids[0] ?? s.raidSpawn, yaw = Math.atan2(look.x - b.x, look.z - b.z);
      const by = q ? this.march(b, yaw, n, gap, 3, `b${b.id}`) : this.hem({ x: b.x + Math.sin(yaw) * 4.6, z: b.z + Math.cos(yaw) * 4.6 }, yaw, this.battle(b, yaw, n, gap, 7, 0, true));
      this.steer(e.men, this.seats(e.men, by), dt, B.speed(b));
    }
    return teams;
  }

  /** A carroça com o saque, puxada por uma mula, atrás da coluna. */
  private haul(r: Raid, by: Record<Corps, Slot[]>, gap: number, size: number, dt: number) {
    const kit = kitRef.edif, k = kit?.index('carroca') ?? -1, km = kit?.index('mula') ?? -1;
    if (!kit || k < 0) return;
    const all = [...by.lanca, ...by.besta], tail = all[all.length - 1] ?? r, yaw = all[0]?.yaw ?? 0;
    let e = this.carts.get(r.id);
    if (!e) {
      const one = (i: number, name: string) => { const m = kit.single(i, [1, 1, 1], this.scene, name); m.isPickable = false; this.look.addCaster(m); return m; };
      this.carts.set(r.id, e = { cart: one(k, 'carroca_saque'), mule: km >= 0 ? one(km, 'mula_saque') : undefined, at: this.spawn({ x: tail.x, z: tail.z, yaw }) });
    }
    this.steer([e.at], [{ x: tail.x - Math.sin(yaw) * gap * 3.4, z: tail.z - Math.cos(yaw) * gap * 3.4, yaw }], dt, BALANCE.raiderSpeed);
    const { x, z, yaw: a } = e.at, K = size * 1.25, s = Math.sin(a), c = Math.cos(a), bump = Math.abs(Math.sin(this.time * 7)) * 0.08 * K;
    e.cart.position.set(x, this.ground(x, z) + bump, z); e.cart.rotation.set(0, a - Math.PI / 2, 0.1); e.cart.scaling.setAll(K);
    const mx = x + s * 2.35 * K, mz = z + c * 2.35 * K; // entre os varais
    e.mule?.position.set(mx, this.ground(mx, mz) + Math.abs(Math.sin(this.time * 5)) * 0.12, mz);
    if (e.mule) { e.mule.rotation.y = a; e.mule.scaling.setAll(K); }
  }
  private unhitch(id: number) { const e = this.carts.get(id); if (e) { e.cart.dispose(); e.mule?.dispose(); this.carts.delete(id); } }

  /** Por quantos homens se desenha cada um dos que vêm. */
  crowd(r: { id?: number; from?: string; siege?: unknown; strength: number }) {
    if (r.from) return 1;
    const k = r.id !== undefined && this.game.s.last?.raid === r.id ? CROWD.last : r.siege ? CROWD.siege : CROWD.raid, few = r.siege ? 0 : CROWD.least / Math.max(1, r.strength);
    return Math.max(few, this.look.shadows ? k : (k + 1) / 2); // em qualidade baixa, metade dos figurantes
  }
  /** Onde o socorro e as linhas se encontram: a frente vai recuando para o lado da vila. `yaw`: para onde olham os castelhanos. */
  private clashAt(r: Raid, R: Relief) {
    const h = this.game.hall, d = Math.hypot(R.at.x - h.x, R.at.z - h.z) || 1, ux = (R.at.x - h.x) / d, uz = (R.at.z - h.z) / d, k = r.fight ? 14 - 34 * (r.fight.t / r.fight.dur) : 14;
    return { mid: { x: R.at.x + ux * k, z: R.at.z + uz * k }, yaw: Math.atan2(ux, uz) };
  }
  /** O exército que nos vem socorrer: em coluna pela estrada, em linha à vista do inimigo, e com a cavalaria nas alas. */
  private syncRelief(r: Raid, R: Relief, gap: number, dt: number) {
    const e = (this.relief ??= { foot: [], horse: [], dir: Math.atan2(R.x - R.at.x, R.z - R.at.z) }), high = !!this.look.shadows;
    const n = Math.round(R.men * (high ? 2.2 : 1.3)), nh = high ? RIDERS : RIDERS / 2, { mid, yaw } = this.clashAt(r, R), q = R.path[0], far = Math.hypot(R.x - R.at.x, R.z - R.at.z);
    const at = r.fight ? mid : R, face = r.fight ? yaw + Math.PI : q ? Math.atan2(q.x - R.x, q.z - R.z) : yaw + Math.PI, s = Math.sin(face), c = Math.cos(face), k = r.fight ? r.fight.t / r.fight.dur : 0;
    const foot = far > 130 && !r.fight ? this.column(R, face, n, gap, 6) : this.lines(at, face, n, gap, 18, gap * 0.8);
    // Nas alas a cavalaria carrega, volta atrás e torna a carregar.
    const horse: Slot[] = Array.from({ length: nh }, (_, i) => {
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 6), col = Math.floor((i % 6) / 2), u = side * ((far > 130 && !r.fight ? 5 : 10.5) * gap + col * gap * 1.5), charge = r.fight ? Math.sin(r.fight.t * 0.85 + side) * 15 : 5, v = charge - row * gap * 2.1;
      return { x: at.x + c * u + s * v, z: at.z - s * u + c * v, yaw: face };
    });
    this.muster(e.foot, R, n - Math.floor(n * 0.14 * k)); this.muster(e.horse, R, nh - Math.floor(nh * 0.2 * k));
    for (const m of e.horse) m.kind = 'cavalo';
    this.dress(e.foot, FOOT);
    this.steer(e.foot, this.seats(e.foot, this.any(foot, this.count(e.foot))), dt, BALANCE.soldierSpeed); this.steer(e.horse, horse, dt, r.fight ? 9 : BALANCE.soldierSpeed);
    e.foot = e.foot.filter(m => m.down < FALL); e.horse = e.horse.filter(m => m.down < FALL);
  }
  /** Raio (m) à volta da Câmara onde já não há muralha. */
  private get skirt() { const { walls } = this.game; return walls.built.size ? walls.span([0, 0]) * CELL * 1.25 + 14 : undefined; }
  /** Rumo de quem foge: direito a casa, mas à volta da vila. */
  private bend(m: Man, b: Band) {
    const h = this.game.hall, dx = m.x - h.x, dz = m.z - h.z, d = Math.hypot(dx, dz) || 1, R = b.clear ?? 0, hx = Math.sin(b.dir), hz = Math.cos(b.dir), away = (hx * dx + hz * dz) / d;
    if (d > R + 12 || away > 0.75) return b.dir;
    const side = Math.sign(hx * -dz + hz * dx) || (m.seed > 5 ? 1 : -1), k = Math.max(-0.4, (R - d) / 22);
    return Math.atan2((-dz / d) * side + (dx / d) * k, (dx / d) * side + (dz / d) * k);
  }

  /** Rumo de casa de quem veio: a vila do rival, ou Castela. */
  private toward(seat?: number, home: P = this.game.s.raidSpawn): { dir: number; color?: RGB } {
    const h = this.game.hall, r = seat === undefined ? undefined : this.rival?.(seat), p = r ?? home;
    return { dir: Math.atan2(p.x - h.x, p.z - h.z), color: r?.color };
  }
  /** Lugar de um rival, pelo nome por que a sala o conhece. */
  seatOf?: (id: string) => number | undefined;

  /** Meio da luta e rumo dos castelhanos: contra a tropa, contra a porta ou contra o alvo. */
  face(r: Raid): { mid: P; yaw: number } {
    const g = this.game, t = g.s.buildings.find(b => b.id === r.targetId) ?? g.hall;
    if (r.gate && !(r.siege && r.fight)) { const c = g.grid.center(...r.gate); return { mid: c, yaw: Math.atan2(c.x - r.x, c.z - r.z) }; }
    const far = (p: P) => Math.hypot(p.x - r.x, p.z - r.z), ours = (r.fight?.parts?.map(p => g.war.where(p.id)) ?? (g.s.army ? [g.s.army] : [])).filter(p => far(p) < 45).sort((p, q) => far(p) - far(q));
    const a = ours[0] ?? t;
    const d = Math.hypot(a.x - r.x, a.z - r.z) || 1, k = Math.min(0.5, 7 / d);
    return { mid: { x: r.x + (a.x - r.x) * k, z: r.z + (a.z - r.z) * k }, yaw: Math.atan2(a.x - r.x, a.z - r.z) };
  }

  private drawArrows(dt: number) {
    this.arrows = this.arrows.filter(a => (a.t += dt / a.dur) < 1);
    this.arrows.forEach((a, i) => {
      const arc = Math.min(4, Math.hypot(a.bx - a.ax, a.bz - a.az) * 0.12), at = (t: number) => [a.ax + (a.bx - a.ax) * t, a.ay + (a.by - a.ay) * t + arc * 4 * t * (1 - t), a.az + (a.bz - a.az) * t];
      const p = at(a.t), q = at(a.t + 0.02);
      let fx = q[0] - p[0], fy = q[1] - p[1], fz = q[2] - p[2];
      const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
      const h = Math.hypot(fx, fz) || 1, rx = fz / h, rz = -fx / h; // lado
      this.arrowBuf.set([rx, 0, rz, 0, fy * rz, fz * rx - fx * rz, -fy * rx, 0, fx, fy, fz, 0, p[0], p[1], p[2], 1], i * 16);
    });
    this.arrowMesh.thinInstanceCount = this.arrows.length; this.arrowMesh.thinInstanceBufferUpdated('matrix');
  }
}

/** Forquilha de três dentes, na mão direita de quem acode da vila. */
function forkModel(scene: Scene): Mesh {
  const b = new Builder(), wood: RGB = [0.5, 0.33, 0.18];
  b.box(vec(0.44, 1.55, 0.18), vec(0.09, 2.7, 0.09), wood);
  b.box(vec(0.44, 2.9, 0.18), vec(0.5, 0.08, 0.08), wood);
  for (const x of [-0.21, 0, 0.21]) b.box(vec(0.44 + x, 3.2, 0.18), vec(0.07, 0.62, 0.07), wood);
  const m = b.build('forquilhas', scene);
  m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
  return m;
}
