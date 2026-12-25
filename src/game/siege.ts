import { kitRef, type HouseInstance, type KitPool } from '../models';
import { hash2 } from '../noise';
import type { Game, Vec2 } from '../sim/game';
import { keyOf } from '../sim/grid';
import type { Raid } from '../sim/war';
import type { Gun } from './cannons';
import type { TownScene } from './towns';

type RGB = [number, number, number];
/** Cores das riscas das tendas. */
const STRIPES: RGB[] = [[0.82, 0.14, 0.1], [0.82, 0.14, 0.1], [0.93, 0.66, 0.16], [0.42, 0.2, 0.36]];
/** Comprimento de uma peça da linha de terra e gabiões. */
const PIECE = 6.3;
/** Segundos que o acampamento abandonado leva a desaparecer. */
const RUIN = 40;

/** Um quartel do exército que nos cerca: onde está, o ângulo visto da Câmara e que parte dos homens lá fica. */
export interface Quarter extends Vec2 { a: number; share: number; out?: boolean }

/**
 * O cerco à vista: tendas e fogueiras, a bateria virada para a muralha, linhas de terra com gabiões à volta da
 * vila e, no fim da campanha de Elvas, o socorro a rompê-las.
 */
export class SiegeView {
  private at = 0; // número da incursão que está acampada (0: nenhuma)
  private quarters: Quarter[] = [];
  private pool?: KitPool; private v = { tenda: -1, trincheira: -1, fogueira: -1 };
  private tents: HouseInstance[] = []; private lines: HouseInstance[] = []; private outer: HouseInstance[] = [];
  private flags: (() => void)[] = [];
  private battery: { guns: Gun[]; aim: Vec2; wait: number[]; left: number } = { guns: [], aim: { x: 0, z: 0 }, wait: [], left: 0 };
  /** Peças do quartel que espera o socorro, viradas para fora. */
  private field: { guns: Gun[]; wait: number[] } = { guns: [], wait: [] };
  private ruin = 0; private broken = 0; private wait = 0;

  constructor(private c: TownScene, private game: Game) {
    const { edif } = kitRef, { look, scene } = c;
    if (edif) {
      for (const k of ['tenda', 'trincheira', 'fogueira'] as const) this.v[k] = edif.index(k);
      this.pool = edif.pool('cerco', scene, Object.values(this.v).filter(k => k >= 0));
      for (const m of this.pool.meshes) { look.addCaster(m); look.addReceiver(m); }
    }
    c.view.troops.quarters = r => (r.id === this.at ? this.quarters : []);
  }

  /** Há lugar para isto: não calha em cima de uma rua, de uma casa nem de água. */
  private free(x: number, z: number, r = 3) {
    const g = this.game, k = keyOf(...g.grid.cellAt(x, z));
    return g.ground.inBounds(x, z) && g.ownerAt(x, z) === null && !g.streets.has(k) && !g.walls.at.has(k) && !g.ground.blocked?.(x, z, r) && !g.ground.trail?.(x, z, r);
  }
  private draw() { this.pool?.set([...this.tents, ...this.lines, ...this.outer]); }

  // ---------- Montar ----------

  private pitch(r: Raid) {
    this.strike();
    this.at = r.id;
    const { game: g, c } = this, h = g.hall, main = Math.atan2(r.z - h.z, r.x - h.x), relief = r.siege!.relief, big = r.strength >= 10;
    this.quarters = [{ x: r.x, z: r.z, a: main, share: relief ? 0.4 : big ? 0.7 : 1 }];
    const add = (a: number, share: number, at: Vec2 | null = g.war.spot(a), out = false) => {
      if (at && this.quarters.every(q => Math.hypot(q.x - at.x, q.z - at.z) > 60)) this.quarters.push({ x: at.x, z: at.z, a: Math.atan2(at.z - h.z, at.x - h.x), share, out });
      else this.quarters[0].share += share;
    };
    if (relief) {
      // Campo aberto por onde o socorro marcha e onde se vai combater.
      let p: Vec2 = relief;
      for (const q of [...relief.path, relief.at]) {
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        for (let s = 0; s < d; s += 14) c.veg.clearAround(p.x + ((q.x - p.x) * s) / d, p.z + ((q.z - p.z) * s) / d, 27);
        p = q;
      }
      c.veg.clearAround(relief.at.x + Math.cos(Math.atan2(relief.at.z - h.z, relief.at.x - h.x)) * 24, relief.at.z + Math.sin(Math.atan2(relief.at.z - h.z, relief.at.x - h.x)) * 24, 48);
      // As Linhas: um quartel de cada lado da vila; o do poente é o que vai dar com o socorro.
      const far = Math.atan2(relief.at.z - h.z, relief.at.x - h.x), turn = Math.atan2(Math.sin(far - main), Math.cos(far - main));
      add(far, 0.3, relief.at, true); add(main + turn / 2, 0.15); add(main + turn / 2 + Math.PI, 0.15);
    } else if (big) add(main + 0.75, 0.3);
    this.quarters.forEach((q, n) => this.camp(q, n));
    if (r.siege!.guns) this.quarters.forEach((q, n) => { if (n) this.arc(q, -19, 5, false); if (q.out) this.arc(q, 15, 8, true); });
    c.view.plumes.clear('acamp');
    this.quarters.forEach((q, n) => c.view.plumes.set(`acamp${n}`, { x: q.x, y: c.view.ground(q.x, q.z) + 2, z: q.z, kind: 'fogueira', rate: 1.3 }));
    this.draw();
  }
  /** Tendas em meia-lua, abertas para a vila, com a do comandante ao meio e a fogueira onde os homens se juntam. */
  private camp(q: Quarter, n: number) {
    const { view, veg, flags } = this.c, main = !n, N = main ? 9 : 7, mid = (N - 1) / 2;
    veg.clearAround(q.x, q.z, main ? 34 : 28);
    for (let i = 0; i < N; i++) {
      const a = q.a + (i - mid) * (main ? 0.42 : 0.5), chief = i === mid, d = (main ? 0 : -3) + (chief ? 27 : 20.5 + (i % 2) * 6), x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d, s = (chief ? 1.6 : 1.05) + hash2(i, n, 4) * 0.15;
      if (!this.free(x, z, 4)) continue;
      const y = view.ground(x, z) - 0.12;
      this.tents.push({ variant: this.v.tenda, x, y, z, rot: Math.atan2(x - q.x, z - q.z), sx: s, sy: s, sz: s, tint: chief ? STRIPES[0] : STRIPES[Math.floor(hash2(i, n, 6) * STRIPES.length)] });
      if (chief) this.flags.push(flags.add([{ x, z, y: y + 6.2 * s, size: main ? 1.5 : 1.25, royal: true, castile: true }]));
    }
    this.tents.push({ variant: this.v.fogueira, x: q.x, y: view.ground(q.x, q.z), z: q.z, rot: q.a, sx: 1.35, sy: 1.35, sz: 1.35, tint: [1, 1, 1] });
  }
  /** Linha de terra em arco à frente de um quartel (`d`: metros para fora), virada para a vila ou para o campo. */
  private arc(q: Quarter, d: number, half: number, out: boolean) {
    const h = this.game.hall, R = Math.hypot(q.x - h.x, q.z - h.z) + d, a0 = Math.atan2(q.z - h.z, q.x - h.x), to = out ? this.outer : this.lines;
    for (let t = -half; t <= half; t++) {
      const a = a0 + (t * PIECE) / R;
      this.bank(h.x + Math.cos(a) * R, h.z + Math.sin(a) * R, Math.cos(a) * (out ? 1 : -1), Math.sin(a) * (out ? 1 : -1), to);
    }
    if (!out) return;
    // Três peças de campanha nos intervalos, à espera de quem vem de fora.
    this.field.guns = [-2, 0, 2].map(t => { const a = a0 + ((t + 0.5) * PIECE) / R, x = h.x + Math.cos(a) * (R - 4), z = h.z + Math.sin(a) * (R - 4); return { x, y: this.c.view.ground(x, z) + 0.9, z, yaw: Math.atan2(Math.cos(a), Math.sin(a)), size: 1.5 }; });
    this.field.wait = [0.5, 1.6, 2.9];
    this.c.view.cannons.set('linhas', this.field.guns);
  }
  private bank(x: number, z: number, fx: number, fz: number, to: HouseInstance[]) {
    const { view, veg } = this.c, sx = -fz * PIECE * 0.5, sz = fx * PIECE * 0.5, a = view.ground(x + sx, z + sz), b = view.ground(x - sx, z - sz);
    if (Math.abs(a - b) > 2.4 || !this.free(x, z) || !this.free(x + sx, z + sz) || !this.free(x - sx, z - sz)) return;
    veg.clearAround(x, z, 5);
    to.push({ variant: this.v.trincheira, x, y: Math.min(view.ground(x, z), (a + b) / 2) - 0.1, z, rot: Math.atan2(-fx, -fz), sx: 1.04, sy: 1, sz: 1, tint: [1, 1, 1] });
  }

  /** Desarma tudo. */
  private strike() {
    for (const f of this.flags) f();
    this.flags = []; this.tents = []; this.lines = []; this.outer = []; this.quarters = []; this.field.guns = []; this.battery.guns = []; this.battery.left = 0;
    this.at = this.ruin = this.broken = 0;
    this.c.view.cannons.set('linhas', []); this.c.view.cannons.set('cerco', []);
    this.c.view.plumes.clear('acamp'); this.c.view.plumes.clear('linhas');
    this.draw();
  }
  /** Foram-se embora: ficam as tendas a arder, que vão caindo uma a uma. */
  private abandon() {
    const { view } = this.c;
    this.at = 0; this.ruin = RUIN; this.quarters = [];
    for (const f of this.flags) f();
    this.flags = [];
    view.plumes.clear('acamp'); view.plumes.set('linhas', null);
    this.tents.filter(q => q.variant === this.v.tenda).forEach((q, i) => { if (i % 4 === 0) view.plumes.set(`acamp${i}`, { x: q.x, y: q.y + 2.5, z: q.z, kind: 'incendio', rate: 1.4, spread: 1.2 }); });
  }
  private decay(dt: number) {
    const all = this.tents.length + this.lines.length + this.outer.length;
    this.ruin -= dt;
    if (this.ruin <= 0) { this.strike(); return; }
    // As tendas aguentam uns segundos; depois vai-se tudo, ao acaso.
    if (this.ruin > RUIN - 12 || Math.random() > (dt * all) / this.ruin) return;
    const l = [this.tents, this.lines, this.outer].filter(q => q.length), from = l[Math.floor(Math.random() * l.length)], q = from.splice(Math.floor(Math.random() * from.length), 1)[0];
    this.c.view.puffs.ring(q.x, q.y + 0.4, q.z, 2, 8);
    this.draw();
  }

  // ---------- Bateria ----------

  /** Os canhões do cerco, em linha à frente das tendas, atrás de gabiões e virados para o pano que querem deitar abaixo. */
  private guns(r: Raid | undefined) {
    const n = r?.siege?.on ? r.siege.guns ?? 0 : 0, B = this.battery, { view, veg } = this.c;
    if (!r) { B.left = 0; return; } // abandonada: as peças ficam até o acampamento desaparecer
    if (n === B.left) return;
    if (n < B.left && B.guns[n]) { const g = B.guns[n]; view.puffs.ring(g.x, g.y + 0.6, g.z, 2.6, 16); view.debris.burst(g, 6, 0, 0, 6, 0.4); } // desmontado pelos nossos
    B.left = n;
    if (!n) B.guns = [];
    else if (!B.guns.length) {
      const c = this.game.walls.near(r) ?? this.game.hall, a = Math.atan2(c.x - r.x, c.z - r.z), s = Math.sin(a), k = Math.cos(a), on = (u: number, d: number) => ({ x: r.x + s * d + k * u, z: r.z + k * d - s * u });
      B.aim = { x: c.x, z: c.z };
      veg.clearAround(r.x + s * 27, r.z + k * 27, 10 + n * 4);
      B.guns = Array.from({ length: n }, (_, i) => { const p = on((i - (n - 1) / 2) * 7.5, 27); return { ...p, y: view.ground(p.x, p.z), yaw: Math.atan2(c.x - p.x, c.z - p.z), size: 1.7 }; });
      for (let i = -2; i <= n + 2; i++) { const p = on((i - n / 2) * 7.5, 30.5); this.bank(p.x, p.z, s, k, this.lines); }
      B.wait = B.guns.map((_, i) => 1.5 + i * 1.3);
      this.draw();
    }
    B.guns.length = Math.min(B.guns.length, n);
    view.cannons.set('cerco', B.guns);
  }
  private bombard(dt: number) {
    const B = this.battery, { view } = this.c;
    B.guns.forEach((g, i) => {
      if ((B.wait[i] -= dt) > 0) return;
      B.wait[i] = 4 + Math.random() * 3;
      const x = B.aim.x + (Math.random() - 0.5) * 9, z = B.aim.z + (Math.random() - 0.5) * 9, to = { x, y: view.ground(x, z) + 1.5 + Math.random() * 4, z }, d = Math.hypot(g.x - x, g.z - z) || 1;
      // Cada bala arranca pedra, que salta para o lado de quem atira.
      view.cannons.fire('cerco', i, to, () => { view.cannons.dust(to, 2.4); view.debris.burst(to, 7, (g.x - x) / d, (g.z - z) / d, 7, 0.5); view.plumes.puff({ ...to, kind: 'incendio', rate: 1, spread: 1 }); });
    });
  }

  // ---------- As Linhas ----------

  /** O quartel do poente dispara contra o socorro que se aproxima; depois as linhas vão-se abrindo. */
  private battle(r: Raid, dt: number) {
    const { view } = this.c, R = r.siege?.relief, f = r.fight?.relief ? r.fight : undefined, F = this.field;
    if (!R?.go) return;
    if (!f) {
      const d = Math.hypot(R.x - R.at.x, R.z - R.at.z);
      if (d < 300) F.guns.forEach((_, i) => {
        if ((F.wait[i] -= dt) > 0) return;
        F.wait[i] = 3 + Math.random() * 2.5;
        const x = R.x + (Math.random() - 0.5) * 34, z = R.z + (Math.random() - 0.5) * 34, to = { x, y: view.ground(x, z) + 0.3, z };
        view.cannons.fire('linhas', i, to, () => { view.cannons.dust(to, 2); view.debris.burst(to, 5, 0, 0, 7, 0.35); });
      });
      return;
    }
    const k = f.t / f.dur, mid = { x: (R.x + R.at.x) / 2, z: (R.z + R.at.z) / 2 };
    if (!this.broken) { this.broken = 1; view.plumes.set('linhas', { ...mid, y: view.ground(mid.x, mid.z) + 1, kind: 'batalha', rate: 6, spread: 24 }); }
    // As peças calam-se uma a uma, e a linha abre-se a partir do meio.
    const guns = Math.max(0, 3 - Math.floor(k * 5));
    if (F.guns.length > guns) { for (const g of F.guns.splice(guns)) view.puffs.ring(g.x, g.y, g.z, 2.4, 14); view.cannons.set('linhas', F.guns); }
    if ((this.wait -= dt) > 0 || !this.outer.length || k < 0.18) return;
    this.wait = (f.dur * 0.7) / 17;
    const near = (q: HouseInstance) => Math.hypot(q.x - R.x, q.z - R.z), q = this.outer.reduce((a, b) => (near(b) < near(a) ? b : a)), out = { x: q.x - this.game.hall.x, z: q.z - this.game.hall.z }, l = Math.hypot(out.x, out.z) || 1;
    this.outer.splice(this.outer.indexOf(q), 1);
    view.puffs.ring(q.x, q.y + 0.5, q.z, 2.6, 14); view.debris.burst({ x: q.x, y: q.y + 1, z: q.z }, 8, -out.x / l, -out.z / l, 8, 0.5, 2.5);
    this.draw();
  }

  /** Muda de fase (4 vezes por segundo). */
  update() {
    const r = this.game.war.camp;
    if (r && r.id !== this.at && (!this.waits(r) || r.siege!.relief)) this.pitch(r); else if (!r && this.at) this.abandon();
    this.guns(r);
  }
  /** O cerco final só se desenha quando já se sabe de que lado vem o socorro. */
  private waits(r: Raid) { return !!this.game.ground.finale?.relief && this.game.s.last?.raid === r.id; }

  sync(dt: number) {
    if (dt <= 0) return;
    if (this.ruin > 0) this.decay(dt);
    const r = this.at ? this.game.war.camp : undefined;
    if (!r) return;
    if (!r.fight) this.bombard(dt);
    this.battle(r, dt);
  }
}
