import type { Mesh, Scene } from '@babylonjs/core';
import type { Flags, FlagSpot } from '../flags';
import type { Look } from '../look';
import { FORT, type HouseInstance, type HouseKit, type KitPool } from '../models';
import { hash2 } from '../noise';
import type { Game } from '../sim/game';
import { CELL, SIDES, cellOf, keyOf } from '../sim/grid';
import { wallLinks } from '../sim/walls';
import type { Vegetation } from '../vegetation';
import type { Puffs } from './pops';

type P = { x: number; z: number };
/** Altura (m) que cada quadrado sobe do chão, do adarve e do terraço das torres. */
const RISE = 13, WALK = 6.8, TERRACE = 10.6;
/** Um cubelo de tantos em tantos quadrados, nas retas compridas. */
const EVERY = 6;

/**
 * As muralhas do jogador, feitas com os módulos do Blender: um pano entre cada dois quadrados, cubelos nos
 * cantos e de espaço a espaço, e uma porta entre duas torres onde passa uma rua. O quadrado em obra sobe
 * do chão; os que faltam mostram os alicerces.
 */
export class Ramparts {
  private done?: KitPool;
  private work?: KitPool;
  private seen = '';
  private flagKey = '';
  private lower?: () => void;
  private rising: HouseInstance[] = [];
  private cleared = new Set<number>();
  private dust = 0;
  private stale = false;

  constructor(scene: Scene, fort: HouseKit | undefined, look: Look, private game: Game, private ground: (x: number, z: number) => number,
    private flags: Flags, private puffs: Puffs, private veg?: Vegetation) {
    if (!fort) return;
    this.done = fort.pool('muralha', scene);
    this.work = fort.pool('muralha_obra', scene);
    for (const m of [...this.done.meshes, ...this.work.meshes]) { look.addCaster(m); look.addReceiver(m); }
  }

  get meshes(): Mesh[] { return [...(this.done?.meshes ?? []), ...(this.work?.meshes ?? [])]; }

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
      if (n === 1) { out.push({ ...c, y: this.low(c, 3) + TERRACE }); continue; }
      for (const s of [-1.6, 1.6]) { const p = this.game.grid.world((i + a * n) * CELL + a * s, (j + b * n) * CELL + b * s); out.push({ ...p, y: this.low(p, 2) + WALK }); }
    }
    return out;
  }

  /** Lado de fora de um troço: o que não está protegido; enquanto a muralha está aberta, o que fica longe da Câmara. */
  private outward(a: P, b: P): [number, number] {
    const G = this.game.grid, inner = this.game.walls.inner, l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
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
    return { variant, x: p.x, y: this.low(p, r), z: p.z, rot, sx, sy, sz: 1, tint: [1, 1, 1] };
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
    const { at } = this.game.walls, { streets } = this.game, k = keyOf(i, j), c = this.mid(k), links = wallLinks(at, i, j);
    const gate = (a: number, b: number) => at.has(keyOf(a, b)) && streets.has(keyOf(a, b));
    if (gate(i, j) && links.length) {
      const q = this.game.grid.center(i + links[0][0], j + links[0][1]);
      return [this.piece(FORT.porta, c, this.turn(c, q), 0.3)];
    }
    const door = links.find(([a, b]) => gate(i + a, j + b));
    if (door) return [this.piece(FORT.torre, c, this.turn(c, this.game.grid.center(i + door[0], j + door[1])), 3)];
    const bend = (a: number, b: number) => { const l = wallLinks(at, a, b); return l.length !== 2 || l[0][0] + l[1][0] !== 0 || l[0][1] + l[1][1] !== 0; };
    if (bend(i, j)) {
      // Numa escada de cantos seguidos basta um cubelo sim, outro não.
      const crowd = links.length === 2 && links.some(([a, b]) => bend(i + a, j + b) || gate(i + a, j + b));
      return crowd && (i + j) % 2 ? [] : [this.piece(FORT.cubelo, c, 0, 3)];
    }
    const [a, b] = links[0], run = a ? i : j;
    if (run % EVERY) return [];
    for (const s of [-2, -1, 1, 2]) if (bend(i + a * s, j + b * s) || gate(i + a * s, j + b * s)) return [];
    return [this.piece(FORT.cubelo, c, 0, 3)];
  }

  /** Tudo o que pertence a um quadrado: o seu meio e os panos até aos vizinhos de `other`. */
  private modules(k: number, other: (n: number) => boolean, sy = 1): HouseInstance[] {
    const { at } = this.game.walls, { streets } = this.game, [i, j] = cellOf(k), c = this.mid(k), cut = (q: number) => (streets.has(q) ? 3 : 0);
    const out = sy === 1 ? this.post(i, j) : [];
    for (const [a, b] of wallLinks(at, i, j)) { const n = keyOf(i + a, j + b); if (other(n)) out.push(...this.span(c, this.mid(n), cut(k), cut(n), sy)); }
    for (const [a, b] of this.castleSides(i, j)) out.push(...this.span(c, this.game.grid.center(i + a, j + b), cut(k), 0, sy));
    return out;
  }

  private rebuild() {
    const { built } = this.game.walls, { wallQueue } = this.game.s, list: HouseInstance[] = [];
    for (const k of built) {
      list.push(...this.modules(k, n => n < k && built.has(n)));
      if (!this.cleared.has(k)) { this.cleared.add(k); const c = this.mid(k); this.veg?.clearAround(c.x, c.z, 6.5); }
    }
    this.done!.set(list);
    // Alicerces do que falta fazer.
    const queue = new Set(wallQueue);
    this.foot = wallQueue.slice(1).flatMap(k => this.modules(k, n => built.has(n) || (queue.has(n) && n < k), 0.13));
    this.rising = wallQueue.length ? this.modules(wallQueue[0], n => built.has(n)) : [];
    this.hoist(list);
  }
  private foot: HouseInstance[] = [];

  /** Bandeira real nas torres das portas e galhardetes em metade dos cubelos. */
  private hoist(list: HouseInstance[]) {
    const spots: FlagSpot[] = [];
    for (const m of list) {
      if (m.variant === FORT.torre) spots.push({ x: m.x, y: m.y + TERRACE, z: m.z, size: 1.5, royal: true });
      else if (m.variant === FORT.cubelo && hash2(Math.round(m.x), Math.round(m.z), 77) < 0.5) spots.push({ x: m.x, y: m.y + 8.6, z: m.z, size: 1.35, royal: false });
    }
    const key = spots.map(s => `${s.x.toFixed(1)},${s.y.toFixed(1)},${s.z.toFixed(1)}`).join(' ');
    if (key === this.flagKey) return;
    this.flagKey = key;
    this.lower?.();
    this.lower = this.flags.add(spots);
  }

  sync(dt: number) {
    if (!this.done) return;
    const g = this.game, key = `${g.version},${g.walls.version}`;
    if (key !== this.seen || this.stale) {
      const fresh = this.seen && g.s.walls.length && !this.cleared.has(g.s.walls[g.s.walls.length - 1]);
      this.seen = key; this.stale = false;
      this.rebuild();
      if (fresh) { const c = this.mid(g.s.walls[g.s.walls.length - 1]); this.puffs.ring(c.x, this.ground(c.x, c.z), c.z, 3, 10); }
    }
    const f = g.s.wallWork, up = f > 0 ? this.rising.map(m => ({ ...m, y: m.y - RISE * (1 - f) * (1 - f) })) : [];
    this.work!.set([...this.foot, ...up]);
    if (f > 0 && (this.dust += dt) > 0.4) { this.dust = 0; const c = this.mid(g.s.wallQueue[0]); this.puffs.ring(c.x, this.ground(c.x, c.z), c.z, 2.4, 4); }
  }
}
