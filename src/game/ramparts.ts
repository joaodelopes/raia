import { Color3, StandardMaterial, type Mesh, type Scene } from '@babylonjs/core';
import type { Flags, FlagSpot } from '../flags';
import type { Look } from '../look';
import { FORT, kitRef, type HouseInstance, type HouseKit, type KitPool } from '../models';
import { hash2 } from '../noise';
import type { Game } from '../sim/game';
import { CELL, SIDES, cellOf, keyOf } from '../sim/grid';
import { towers, wallLinks } from '../sim/walls';
import { STYLES, type TownStyle } from '../castles';
import type { Vegetation } from '../vegetation';
import type { Debris, Plumes } from './debris';
import { Gates } from './gates';
import type { Puffs } from './pops';

type P = { x: number; z: number };
/** Altura (m) que cada quadrado sobe do chão e a do adarve. */
const RISE = 15, WALK = 6.8;
/** O que ainda não está feito vê-se em transparente: a obra marcada, e a que se está a desenhar (dá a volta, ainda não dá, ou não cabe). */
const SKETCH = { later: [new Color3(0.86, 0.93, 1), 0.2], good: [new Color3(0.42, 1, 0.34), 0.5], open: [new Color3(1, 0.8, 0.25), 0.5], bad: [new Color3(1, 0.25, 0.14), 0.55] } as const;
export type Sketch = Exclude<keyof typeof SKETCH, 'later'>;
/** Uma muralha: os quadrados, onde leva torres e o que fica lá dentro. */
interface Line { at: ReadonlySet<number>; towers: ReadonlySet<number>; inner: ReadonlySet<number> }
/** Um pano a cair: segundos até bater no chão, e até o fumo da brecha se desfazer. */
const FALL = 1.15, SMOULDER = 45;

/**
 * As muralhas do jogador, feitas com os módulos do Blender: um pano entre cada dois quadrados, cubelos nos
 * cantos e nas retas muito compridas, e uma porta entre duas torres onde passa uma rua. O quadrado em obra sobe
 * do chão; os que faltam mostram os alicerces. Debaixo de fogo os panos vão ficando sem ameias e, quando a
 * brecha se abre, tombam para fora e deixam um monte de pedra até serem refeitos.
 */
export class Ramparts {
  private done?: KitPool;
  private work?: KitPool;
  /** O que está marcado para fazer e o que se está a desenhar, em transparente. */
  private later?: KitPool; private sketch?: KitPool; private sketchMat?: StandardMaterial; private sketchKey = '';
  private line: Line = { at: new Set(), towers: new Set(), inner: new Set() };
  private seen = '';
  private flagKey = '';
  private lower?: () => void;
  private rising: HouseInstance[] = [];
  private cleared = new Set<number>();
  private dust = 0;
  private stale = false;
  /** As peças de cada quadrado, para se saber o que cai. */
  private cells = new Map<number, HouseInstance[]>();
  private fall?: KitPool; private falling: { m: HouseInstance; wait: number; t: number; out: P }[] = [];
  private rubble?: KitPool; private ruins = new Map<number, number>();
  /** Quadrados a que os canhões do cerco estão a atirar e quanto já os estragaram (0..1). */
  private hit = { cells: [] as number[], k: 0 }; private look = 0; private clock = 0;
  /** As folhas de madeira, a grade e o telheiro de cada porta. */
  private doors?: Gates;
  /** Quem precisa que esta porta se abra agora: a nossa tropa e o povo que ainda vem a correr. */
  passing?: (p: P) => boolean;
  /** Modelo das torres que ladeiam as portas (na terra de cada um é diferente). */
  private gate: number;

  constructor(scene: Scene, fort: HouseKit | undefined, look: Look, private game: Game, private ground: (x: number, z: number) => number,
    private flags: Flags, private puffs: Puffs, private veg?: Vegetation, private style: TownStyle = STYLES.marvao, private fx?: { debris: Debris; plumes: Plumes }) {
    this.gate = fort && style.gate.name !== 'torre' ? Math.max(fort.index(style.gate.name), 0) || FORT.torre : FORT.torre;
    if (!fort) return;
    this.done = fort.pool('muralha', scene);
    this.work = fort.pool('muralha_obra', scene);
    if (fx) {
      this.later = this.glass(fort.pool('muralha_marcada', scene), 'later', scene);
      this.sketch = this.glass(fort.pool('muralha_desenho', scene), 'good', scene);
      this.fall = fort.pool('muralha_queda', scene);
      this.doors = new Gates(scene, look);
      const k = kitRef.edif?.index('escombros') ?? -1;
      if (k >= 0) this.rubble = kitRef.edif!.pool('escombros', scene, [k]);
    }
    for (const m of this.meshes) { look.addCaster(m); look.addReceiver(m); }
  }

  /** Pinta estas peças com um vidro de uma só cor: vê-se a forma e o que está por trás. */
  private glass(pool: KitPool, as: keyof typeof SKETCH, scene: Scene): KitPool {
    const m = new StandardMaterial(`vidro_${as}`, scene), [color, alpha] = SKETCH[as];
    m.diffuseColor = color.scale(0.55); m.emissiveColor = color.scale(0.5); m.specularColor = Color3.Black(); m.alpha = alpha; m.needDepthPrePass = true;
    for (const q of pool.meshes) q.material = m;
    if (as !== 'later') this.sketchMat = m;
    return pool;
  }
  /** Mostra em transparente a muralha que estes quadrados vão ser (sem nada: tira-a). `bad`: os que não cabem ficam de fora. */
  draw(cells: number[] | null, as: Sketch = 'good', inner?: ReadonlySet<number>) {
    if (!this.sketch || !this.sketchMat) return;
    const [color, alpha] = SKETCH[as], key = cells ? `${as}${this.game.version}:${cells.join()}` : '';
    if (key === this.sketchKey) return;
    this.sketchKey = key;
    if (!cells) { this.sketch.set([]); return; }
    this.sketchMat.diffuseColor = color.scale(0.55); this.sketchMat.emissiveColor = color.scale(0.5); this.sketchMat.alpha = alpha;
    const was = this.line, { at } = this.game.walls, all = new Set([...at, ...cells]), mine = new Set(cells.filter(k => !at.has(k)));
    this.line = { at: all, towers: towers(all, this.game.streets), inner: inner ?? was.inner };
    this.sketch.set([...mine].flatMap(k => this.modules(k, n => at.has(n) || (mine.has(n) && n < k))));
    this.line = was;
  }

  get meshes(): Mesh[] { return [this.done, this.work, this.fall, this.rubble].flatMap(p => p?.meshes ?? []); }

  /** Mostra ou esconde tudo (vilas de rivais longe da vista). */
  show(on: boolean) { for (const m of this.meshes) m.setEnabled(on && m.thinInstanceCount > 0); }

  /** O chão mexeu: assenta outra vez. */
  redrape() { this.stale = true; }

  private low(p: P, r: number) {
    const g = this.ground;
    return Math.min(g(p.x, p.z), g(p.x - r, p.z - r), g(p.x + r, p.z + r), g(p.x - r, p.z + r), g(p.x + r, p.z - r));
  }
  private mid(k: number) { return this.game.grid.center(...cellOf(k)); }

  /** Sítios de cima da muralha à volta de uma porta, onde os besteiros ficam. */
  posts(i: number, j: number): { x: number; y: number; z: number }[] {
    const out: { x: number; y: number; z: number }[] = [], { built } = this.game.walls;
    const along = wallLinks(built, i, j).filter(([a, b]) => !a || !b);
    for (let n = 1; n < 4; n++) for (const [a, b] of along) {
      const k = keyOf(i + a * n, j + b * n);
      if (!built.has(k)) continue;
      const c = this.mid(k);
      if (n === 1) { out.push({ ...c, y: this.low(c, 3) + this.style.gate.floor }); continue; }
      for (const s of [-1.6, 1.6]) { const p = this.game.grid.world((i + a * n) * CELL + a * s, (j + b * n) * CELL + b * s); out.push({ ...p, y: this.low(p, 2) + WALK }); }
    }
    return out;
  }

  /** Lado de fora de um troço: o que não está protegido; enquanto a muralha está aberta, o que fica longe da Câmara. */
  private outward(a: P, b: P): [number, number] {
    const G = this.game.grid, { inner } = this.line, l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    const side = (s: number) => inner.has(keyOf(...G.cellAt(mx + nx * s * CELL * 0.8, mz + nz * s * CELL * 0.8)));
    const p = side(1), q = side(-1), h = this.game.hall;
    const s = p !== q ? (p ? -1 : 1) : nx * (mx - h.x) + nz * (mz - h.z) < 0 ? -1 : 1;
    return [nx * s, nz * s];
  }
  /** Rotação que põe o módulo ao longo de a→b com a face de fora (−z local) virada para fora. */
  private turn(a: P, b: P): number {
    const [ox, oz] = this.outward(a, b), rot = Math.atan2(-(b.z - a.z), b.x - a.x);
    return -Math.sin(rot) * ox - Math.cos(rot) * oz < 0 ? rot + Math.PI : rot;
  }

  /** Quadrados do castelo a que a muralha se encosta. */
  private castleSides(i: number, j: number) {
    if (this.game.count('castelo') < 2) return [];
    return SIDES.filter(([a, b]) => { const p = this.game.grid.center(i + a, j + b); return !!this.game.ground.castle?.(p.x, p.z); });
  }

  private piece(variant: number, p: P, rot: number, r: number, sx = 1, sy = 1): HouseInstance {
    return { variant, x: p.x, y: this.low(p, r), z: p.z, rot, sx, sy, sz: 1, tint: this.style.stone };
  }

  /** Pano entre os meios de dois quadrados (encurtado do lado de uma porta). */
  private span(a: P, b: P, cutA: number, cutB: number, sy = 1): HouseInstance[] {
    const l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, len = l - cutA - cutB;
    const n = Math.max(1, Math.round(len / 3.6)), rot = this.turn(a, b), out: HouseInstance[] = [];
    for (let k = 0; k < n; k++) {
      const d = cutA + ((k + 0.5) / n) * len;
      out.push(this.piece(FORT.pano, { x: a.x + dx * d, z: a.z + dz * d }, rot, 2, (len / n / 4) * 1.06, sy));
    }
    return out;
  }

  /** O que fica no meio do quadrado: porta, torre de porta, cubelo ou nada. */
  private post(i: number, j: number): HouseInstance[] {
    const { at } = this.line, { streets } = this.game, k = keyOf(i, j), c = this.mid(k), links = wallLinks(at, i, j);
    const gate = (a: number, b: number) => at.has(keyOf(a, b)) && streets.has(keyOf(a, b));
    if (gate(i, j) && links.length) {
      const q = this.game.grid.center(i + links[0][0], j + links[0][1]);
      return [this.piece(FORT.porta, c, this.turn(c, q), 0.3)];
    }
    const door = links.find(([a, b]) => gate(i + a, j + b));
    if (door) return [this.piece(this.gate, c, this.turn(c, this.game.grid.center(i + door[0], j + door[1])), 3, 1, this.gate === FORT.cubelo ? 1.15 : 1)];
    return this.line.towers.has(k) ? [this.piece(FORT.cubelo, c, 0, 3)] : [];
  }

  /** Tudo o que pertence a um quadrado: o seu meio e os panos até aos vizinhos de `other`. */
  private modules(k: number, other: (n: number) => boolean, sy = 1): HouseInstance[] {
    const { at } = this.line, { streets } = this.game, [i, j] = cellOf(k), c = this.mid(k), cut = (q: number) => (streets.has(q) ? 3 : 0);
    const out = sy === 1 ? this.post(i, j) : [];
    for (const [a, b] of wallLinks(at, i, j)) { const n = keyOf(i + a, j + b); if (other(n)) out.push(...this.span(c, this.mid(n), cut(k), cut(n), sy)); }
    for (const [a, b] of this.castleSides(i, j)) out.push(...this.span(c, this.game.grid.center(i + a, j + b), cut(k), 0, sy));
    return out;
  }

  private rebuild() {
    const { built } = this.game.walls, { wallQueue } = this.game.s, list: HouseInstance[] = [];
    const was = this.cells, down = [...was.keys()].filter(k => !built.has(k) && wallQueue.includes(k));
    this.cells = new Map();
    const { at, inner } = this.game.walls;
    this.line = { at, towers: towers(at, this.game.streets), inner };
    for (const k of built) {
      const mine = this.modules(k, n => n < k && built.has(n));
      this.cells.set(k, mine);
      if (this.ruins.delete(k)) this.fx?.plumes.set(`brecha${k}`, null);
      if (this.hit.cells.includes(k)) mine.forEach((m, n) => { m.sy *= 1 - this.hit.k * (0.18 + 0.4 * hash2(k, n, 5)); });
      list.push(...mine);
      if (!this.cleared.has(k)) { this.cleared.add(k); const c = this.mid(k); this.veg?.clearAround(c.x, c.z, 6.5); }
    }
    this.done!.set(list);
    this.doors?.set([...built].flatMap(k => this.cells.get(k)!.filter(m => m.variant === FORT.porta).map(m => ({ k, x: m.x, y: m.y, z: m.z, rot: m.rot }))));
    // Alicerces do que falta fazer.
    const queue = new Set(wallQueue);
    this.foot = wallQueue.slice(1).flatMap(k => this.modules(k, n => built.has(n) || (queue.has(n) && n < k), 0.13));
    this.later?.set(wallQueue.slice(1).flatMap(k => this.modules(k, n => built.has(n) || (queue.has(n) && n < k))));
    this.rising = wallQueue.length ? this.modules(wallQueue[0], n => built.has(n)) : [];
    this.hoist(list);
    if (down.length) this.collapse(down, down.flatMap(k => was.get(k)!));
    this.litter();
  }
  private foot: HouseInstance[] = [];

  /** Estes quadrados vieram abaixo de repente: as peças tombam para fora, umas a seguir às outras. */
  private collapse(cells: number[], pieces: HouseInstance[]) {
    if (!this.fx || !this.seen) return;
    for (const k of cells) {
      const c = this.mid(k);
      this.ruins.set(k, this.clock);
      this.fx.plumes.set(`brecha${k}`, { ...c, y: this.ground(c.x, c.z) + 0.8, kind: 'incendio', rate: 1.5, spread: 2.5 });
    }
    for (const m of pieces) this.falling.push({ m: { ...m, tilt: 0 }, wait: Math.random() * 0.55, t: 0, out: { x: -Math.sin(m.rot), z: -Math.cos(m.rot) } });
  }
  private stepFall(dt: number) {
    if (!this.fall || (!this.falling.length && !this.fall.meshes.some(m => m.isEnabled()))) return;
    this.falling = this.falling.filter(f => {
      if ((f.wait -= dt) > 0) return true;
      const k = (f.t = Math.min(1, f.t + dt / FALL)) ** 2;
      f.m.tilt = -1.25 * k; f.m.y -= dt * 3.2 * k;
      if (f.t < 1) return true;
      const x = f.m.x + f.out.x * 4, z = f.m.z + f.out.z * 4, y = this.ground(x, z);
      this.puffs.ring(x, y, z, 2.6, 14);
      this.fx!.debris.burst({ x: f.m.x + f.out.x * 2, y: this.ground(f.m.x, f.m.z) + 2.5, z: f.m.z + f.out.z * 2 }, 12, f.out.x, f.out.z, 7, 0.75, 2.2);
      return false;
    });
    this.fall.set(this.falling.map(f => f.m));
  }
  /** Pedra solta: ao pé de um pano debaixo de fogo e onde a muralha caiu. */
  private litter() {
    if (!this.rubble) return;
    const v = kitRef.edif!.index('escombros'), list: HouseInstance[] = [];
    const put = (k: number, s: number, out = 0) => {
      const c = this.mid(k), h = this.game.hall, d = Math.hypot(c.x - h.x, c.z - h.z) || 1, x = c.x + ((c.x - h.x) / d) * out, z = c.z + ((c.z - h.z) / d) * out;
      list.push({ variant: v, x, y: this.low({ x, z }, 1.5) + 0.1, z, rot: hash2(k, 3, 8) * 6.28, sx: s, sy: s, sz: s, tint: [1, 1, 1] });
    };
    for (const k of this.ruins.keys()) put(k, 1.15);
    if (this.hit.k > 0) for (const k of this.hit.cells) if (this.game.walls.built.has(k)) put(k, 0.45 + 0.4 * this.hit.k, 5.2);
    this.rubble.set(list);
  }
  /** Quanto os canhões do cerco já estragaram: muda aos quartos, para a muralha não se refazer a toda a hora. */
  private battered(dt: number) {
    if (!this.fx || (this.look -= dt) > 0) return false;
    this.look = 0.5;
    const camp = this.game.war.camp, k = camp?.siege?.guns ? Math.floor((camp.siege.batter ?? 0) * 5) / 5 : 0;
    if (k === this.hit.k) return false;
    this.hit = { cells: k ? this.game.walls.target(camp!) : [], k };
    return true;
  }

  /** Bandeira real nas torres das portas e galhardetes em metade dos cubelos. */
  private hoist(list: HouseInstance[]) {
    const spots: FlagSpot[] = [];
    for (const m of list) {
      if (m.variant === this.gate && (this.gate !== FORT.cubelo || m.sy > 1)) spots.push({ x: m.x, y: m.y + this.style.gate.floor * m.sy, z: m.z, size: 1.5, royal: true });
      else if (m.variant === FORT.cubelo && hash2(Math.round(m.x), Math.round(m.z), 77) < 0.5) spots.push({ x: m.x, y: m.y + 8.6, z: m.z, size: 1.35, royal: false });
    }
    const key = spots.map(s => `${s.x.toFixed(1)},${s.y.toFixed(1)},${s.z.toFixed(1)}`).join(' ');
    if (key === this.flagKey) return;
    this.flagKey = key;
    this.lower?.();
    this.lower = this.flags.add(spots);
  }

  /** Os portões fecham-se quando o povo já se recolheu ou os inimigos estão mesmo a chegar; para a nossa tropa abrem-se sempre. */
  private guard(dt: number) {
    const { s, havoc, war } = this.game, near = (p: P, d: number) => s.raids.some(r => !r.booty && Math.hypot(r.x - p.x, r.z - p.z) < d);
    this.doors?.sync(dt, this.clock, p => (havoc.ringing && (havoc.hidden || war.besieged || near(p, 60))) && !this.passing?.(p), p => s.raids.some(r => !!r.fight && !!r.gate && !r.siege && Math.hypot(r.x - p.x, r.z - p.z) < 14));
  }

  sync(dt: number) {
    if (!this.done) return;
    const g = this.game, key = `${g.version},${g.walls.version}`, worn = this.battered(dt);
    this.clock += dt;
    if (key !== this.seen || this.stale || worn) {
      const fresh = this.seen && g.s.walls.length && !this.cleared.has(g.s.walls[g.s.walls.length - 1]);
      this.seen = key; this.stale = false;
      this.rebuild();
      if (fresh) { const c = this.mid(g.s.walls[g.s.walls.length - 1]); this.puffs.ring(c.x, this.ground(c.x, c.z), c.z, 3, 10); }
    }
    const f = g.s.wallWork, up = f > 0 ? this.rising.map(m => ({ ...m, y: m.y - RISE * (1 - f) * (1 - f) })) : [];
    this.work!.set([...this.foot, ...up]);
    if (f > 0 && (this.dust += dt) > 0.4) { this.dust = 0; const c = this.mid(g.s.wallQueue[0]); this.puffs.ring(c.x, this.ground(c.x, c.z), c.z, 2.4, 4); }
    this.stepFall(dt);
    this.guard(dt);
    for (const [k, at] of this.ruins) if (this.clock - at > SMOULDER) this.fx!.plumes.set(`brecha${k}`, null);
  }
}
