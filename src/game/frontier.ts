import { Matrix, Vector3, type Mesh } from '@babylonjs/core';
import { Builder, C, v, type RGB as Paint } from '../builder';
import { place, t } from '../i18n';
import { kitRef, type HouseInstance } from '../models';
import { hash2 } from '../noise';
import { RAIA, upright, type Castile, type Side } from '../sim/castile';
import type { BuildingType } from '../sim/data';
import { Game, type Ground, type Vec2 } from '../sim/game';
import { keyOf, type Cell } from '../sim/grid';
import type { Gun } from './cannons';
import { starFort, type Fort } from './landmarks';
import { Towns, type Label, type Mirror, type RGB, type TownScene } from './towns';
import type { Pad } from './pads';
import type { Squad } from './troops';

const RED: RGB = [0.78, 0.13, 0.1], TINT: Record<Side, RGB> = { nossa: [0.12, 0.35, 0.8], deles: RED, livre: [0.62, 0.58, 0.5] };
export const SIDE_COLOR: Record<Side, string> = { nossa: '#2f7de1', deles: '#e5484d', livre: '#b9b3a4' };
/** Número das vilas e das atalaias nos terreiros (os lugares da sala são de 0 a 7). */
const VILLAGE = 8, POSTS = 11;
/** Pela ordem em que uma vila castelhana vai construindo, e quantos edifícios tem em cada tamanho. */
const ORDER: BuildingType[] = ['casa', 'casa', 'quinta', 'casa', 'casa', 'lenhador', 'casa', 'moinho', 'igreja', 'casa', 'casa', 'padaria', 'casa', 'casa', 'mercado', 'casa', 'quartel', 'casa', 'casa', 'casa', 'casa', 'torre', 'casa', 'casa'];
const COUNT = [0, 3, 6, 9, 12, 15, 18, 21, 24];
/** Com este tamanho, a vila fecha-se numa muralha. */
const WALLED = 6;

/**
 * Do outro lado da raia: as vilas de Castela, que crescem à vista, as atalaias com a bandeira de quem as tem, os
 * homens que andam entre elas e o acampamento quando nos cercam.
 */
export class Frontier extends Towns {
  private C: Castile;
  private wait = 0;
  private loose = { list: [] as HouseInstance[], seats: new Map<number, { key: string; pad: Pad }>(), moved: [] as Pad[], zone: POSTS, fields: new Map<number, Mesh>(), cleared: new Set<number>() };
  private postKey = '';
  private forts = new Map<string, Fort>(); private top = new Map<string, number>(); // altura do mastro de cada atalaia
  private flags = new Map<string, { key: string; lower: () => void }>();
  private tents?: Mesh; private campAt = '';
  /** Os canhões do cerco, o pano de muralha para onde atiram e quanto falta para cada tiro. */
  private battery: { guns: Gun[]; aim: Vec2; wait: number[]; left: number } = { guns: [], aim: { x: 0, z: 0 }, wait: [], left: 0 };

  constructor(c: TownScene, private game: Game, private onPick: (id: string) => void) {
    super(c, 'castela');
    this.C = game.castile!;
    c.view.troops.squads = () => this.squads();
  }

  protected pick(id: string) { this.onPick(id); }

  // ---------- Vilas ----------

  /** Uma vila é um jogo parado com o mesmo xadrez do nosso: casas alinhadas e todas com rua à porta. */
  private open(k: number): Mirror {
    const { terrain, roads } = this.c, at = this.C.sites.villages[k], land = this.game.ground;
    const ground: Ground = { slope: land.slope, inBounds: land.inBounds, height: land.height, blocked: (x, z, r) => (terrain.water ? terrain.water.distToWater(x, z) < r + 4 : false), trail: (x, z, r) => roads.trail(x, z, r) };
    const g = new Game({ x: at.x, z: at.z, rot: [0.35, -0.2, 0.15][at.lane] + Math.PI / 2 }, at, ground);
    g.s.stock.madeira = g.s.stock.pedra = g.s.stock.moeda = 1e6;
    return this.mirror(VILLAGE + k, g);
  }
  private grow(k: number, size: number, color: RGB) {
    const m = this.mirrors.get(VILLAGE + k) ?? this.open(k), g = m.game, h = g.hall;
    for (let n = g.s.buildings.length - 1; n < COUNT[size]; n++) {
      // Vão-se chegando à Câmara, para um lado e para o outro.
      const a = hash2(n, k, 5) * Math.PI * 2, d = ORDER[n] === 'quinta' ? 90 : 18 + n * 2.2, l = g.findSpot(ORDER[n], h.x + Math.cos(a) * d, h.z + Math.sin(a) * d, 160), b = l && g.build(l);
      if (b && typeof b !== 'string') b.built = 1; else g.s.buildings.push({ ...h, id: g.s.nextId++, type: 'casa', lot: undefined, built: 0 }); // sem lugar: fica por fazer
      if (n === COUNT[WALLED] - 1) g.touch();
    }
    g.touch();
    if (size >= WALLED && !g.s.walls.length) {
      const l = g.s.buildings.slice(0, COUNT[WALLED] + 1).filter(b => b.lot && b.type !== 'quinta').map(b => b.lot!), I = l.map(q => q[0]), J = l.map(q => q[1]);
      const a: Cell = [Math.min(...I) - 4, Math.min(...J) - 4], b: Cell = [Math.max(...I) + 4, Math.max(...J) + 4];
      for (const p of [g.walls.plan(a, b), g.walls.plan(b, a)]) if (p.ok) g.walls.add(p.cells);
      g.s.walls = [...g.walls.at]; g.s.wallQueue = [];
      g.touch();
    }
    this.paint(m, color);
  }

  // ---------- Atalaias ----------

  private raise(id: string, at: Vec2 | null, y = 0, side: Side = 'livre') {
    const key = at ? side : '', f = this.flags.get(id);
    if ((f?.key ?? '') === key) return;
    f?.lower(); this.flags.delete(id);
    if (at) this.flags.set(id, { key, lower: this.c.flags.add([{ ...at, y, size: 1.35, royal: true, castile: side === 'deles' }]) });
  }
  private drawPosts() {
    const L = this.loose, edif = kitRef.edif;
    L.list = [];
    this.C.sites.posts.forEach((p, k) => {
      const q = this.C.post(p.id), h = this.game.hall, rot = Math.atan2(h.x - p.x, h.z - p.z);
      if (p.fort) {
        // Forte em estrela: a casa do governador ao meio do pátio e as muralhas à volta, que já lá estão desde o começo.
        const y = this.put(L, { id: k + 1, type: 'quartel', x: p.x, z: p.z, rot, built: 1 }, TINT[q.side], new Set()), { scene, look, veg, view } = this.c;
        if (!this.forts.has(p.id)) { this.forts.set(p.id, starFort(scene, look, p, rot, (x, z) => view.ground(x, z), veg)); view.cannons.set(p.id, this.forts.get(p.id)!.guns); }
        this.top.set(p.id, y + HOUSE);
        return;
      }
      const y = this.put(L, { id: k + 1, type: 'torre', x: p.x, z: p.z, rot, built: q.up }, TINT[q.side], new Set());
      this.top.set(p.id, y + TOWER);
      // Ainda sem torre: só as pedras do que lá houve.
      if (q.up <= 0 && edif) {
        L.list.pop();
        for (let i = 0; i < 5; i++) { const a = i * 1.257 + k, d = 2.6 + hash2(i, k, 9) * 1.5, s = 0.5 + hash2(i, k, 8) * 0.5; L.list.push({ variant: edif.index('penedo'), x: p.x + Math.cos(a) * d, y: y - 0.1, z: p.z + Math.sin(a) * d, rot: a * 3, sx: s, sy: s, sz: s, tint: [1, 1, 1] }); }
      }
    });
    L.moved = [];
  }

  // ---------- Acampamento do cerco ----------

  private camp() {
    const r = this.game.war.camp, key = r ? `${r.id}` : '';
    if (key === this.campAt) return;
    this.campAt = key;
    this.raise('camp', null);
    if (!r) { this.tents?.setEnabled(false); this.battery.guns = []; return; }
    const { scene, look, view, veg } = this.c;
    if (!this.tents) { this.tents = tent().build('tendas', scene); this.tents.isPickable = false; look.addCaster(this.tents); look.addReceiver(this.tents); }
    const h = this.game.hall, to = Math.atan2(h.z - r.z, h.x - r.x), mats: number[] = [], G = this.game.grid;
    veg.clearAround(r.x, r.z, 26);
    for (let i = 0; i < 9; i++) {
      // Em meia-lua, aberta para a porta da vila; a tenda grande ao meio, atrás.
      const a = to + Math.PI + (i - 4) * 0.52, d = i === 4 ? 21 : 18 + (i % 2) * 4, x = r.x + Math.cos(a) * d, z = r.z + Math.sin(a) * d, s = i === 4 ? 1.7 : 1 + hash2(i, 3, 4) * 0.2;
      if (this.game.ownerAt(x, z) !== null || this.game.streets.has(keyOf(...G.cellAt(x, z))) || this.game.ground.blocked?.(x, z, 4)) continue;
      const c = Math.cos(a), n = Math.sin(a), y = view.ground(x, z) - 0.15;
      mats.push(s * n, 0, -s * c, 0, 0, s, 0, 0, s * c, 0, s * n, 0, x, y, z, 1);
      if (i === 4) this.raise('camp', { x, z }, y + 6.2 * s, 'deles');
    }
    this.tents.setEnabled(mats.length > 0);
    if (mats.length) { this.tents.thinInstanceSetBuffer('matrix', new Float32Array(mats), 16, true); this.tents.thinInstanceRefreshBoundingInfo(false); }
  }

  /** Os canhões do cerco, em linha à frente das tendas, virados para o pano que querem deitar abaixo. */
  private guns() {
    const r = this.game.war.camp, n = r?.siege?.on ? r.siege.guns ?? 0 : 0, B = this.battery, { view } = this.c;
    if (n === B.left) return;
    if (n < B.left && B.guns[n]) { const g = B.guns[n]; view.puffs.ring(g.x, g.y + 0.6, g.z, 2.6, 16); } // desmontado pelos nossos
    B.left = n;
    if (!r || !n) B.guns = [];
    else if (!B.guns.length) {
      const c = this.game.walls.near(r) ?? this.game.hall, a = Math.atan2(c.x - r.x, c.z - r.z), s = Math.sin(a), k = Math.cos(a);
      B.aim = { x: c.x, z: c.z };
      B.guns = Array.from({ length: n }, (_, i) => { const u = (i - (n - 1) / 2) * 7.5, x = r.x + s * 27 + k * u, z = r.z + k * 27 - s * u; return { x, y: view.ground(x, z), z, yaw: Math.atan2(c.x - x, c.z - z), size: 1.7 }; });
      this.c.veg.clearAround(r.x + s * 27, r.z + k * 27, 8 + n * 3);
      B.wait = B.guns.map((_, i) => 1.5 + i * 1.3);
    }
    B.guns.length = Math.min(B.guns.length, n);
    view.cannons.set('cerco', B.guns);
  }
  private bombard(dt: number) {
    const B = this.battery, { view } = this.c;
    B.guns.forEach((_, i) => {
      if ((B.wait[i] -= dt) > 0) return;
      B.wait[i] = 4.5 + Math.random() * 3;
      const x = B.aim.x + (Math.random() - 0.5) * 9, z = B.aim.z + (Math.random() - 0.5) * 9, to = { x, y: view.ground(x, z) + 1.5 + Math.random() * 4, z };
      view.cannons.fire('cerco', i, to, () => view.cannons.dust(to, 2.4));
    });
  }

  // ---------- Gente ----------

  private near(p: Vec2, d: number) { const q = this.c.rig.cam.target; return Math.hypot(p.x - q.x, p.z - q.z) < d; }
  private squads(): Squad[] {
    const C = this.C, out: Squad[] = [];
    for (const p of C.s.posts) {
      const at = C.site(p.id);
      if (!this.near(at, 1400) || !p.men) continue;
      const b = C.fightAt(p.id), f = b?.fight;
      if (b && f) {
        // Quem defende fica entre a torre e quem chega.
        const yaw = Math.atan2(b.x - at.x, b.z - at.z), mid = { x: at.x + Math.sin(yaw) * 10, z: at.z + Math.cos(yaw) * 10 };
        out.push({ key: p.id, ours: p.side === 'nossa', n: upright(p.men, f, true), ...mid, yaw, form: 'line' }, { key: `b${b.id}`, ours: b.ours, n: upright(b.men, f, false), ...mid, yaw: yaw + Math.PI, form: 'line' });
      } else out.push({ key: p.id, ours: p.side === 'nossa', n: p.men, ...at, yaw: 0.4, form: 'ring', r: this.forts.has(p.id) ? 15 : 8.5 });
    }
    for (const b of C.s.bands) {
      if (b.fight || !this.near(b, 1400)) continue;
      const q = b.path[0];
      out.push({ key: `b${b.id}`, ours: b.ours, n: b.men, x: b.x, z: b.z, yaw: q ? Math.atan2(q.x - b.x, q.z - b.z) : 0, form: 'column' });
    }
    return out;
  }

  // ---------- Tudo ----------

  sync(dt: number) {
    const C = this.C;
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.25;
      let redo = false;
      for (const [k, q] of C.sites.villages.entries()) {
        const size = C.s.villages.find(o => o.id === q.id)!.size, m = this.mirrors.get(VILLAGE + k);
        const ours = this.side(q.id) === 'nossa', key = size + (ours ? 'n' : '');
        if (m?.text === key) continue;
        this.grow(k, size, ours ? TINT.nossa : RED);
        this.mirrors.get(VILLAGE + k)!.text = key;
        redo = true;
        break; // uma de cada vez, para o jogo não soluçar
      }
      const key = C.s.posts.map(p => p.side + Math.round(p.up * 12)).join();
      if (key !== this.postKey) { this.postKey = key; this.drawPosts(); redo = true; }
      this.refresh(redo, this.loose.list);
      // Bandeiras: só as que se podem ver.
      for (const p of C.sites.posts) {
        const q = C.post(p.id);
        this.raise(p.id, q.side !== 'livre' && q.up >= 1 && this.near(p, 2400) ? p : null, this.top.get(p.id), q.side);
      }
      for (const [k, q] of C.sites.villages.entries()) { const m = this.mirrors.get(VILLAGE + k); this.raise(q.id, m?.shown ? { x: q.x, z: q.z } : null, this.c.view.ground(q.x, q.z) + 9, this.side(q.id)); }
      this.camp();
      this.guns();
    }
    if (dt > 0) this.bombard(dt);
    this.label(this.names());
  }

  /** De quem é uma vila: até ao século XVII, sempre de Castela. */
  private side(id: string): Side { return this.C.s.posts.find(p => p.id === id)?.side ?? 'deles'; }

  private names(): Label[] {
    const C = this.C, r = this.c.rig.cam.radius, far = r > 330, out: Label[] = [];
    for (const p of C.sites.posts) {
      const q = C.post(p.id), hit = C.assault?.band.post === p.id;
      if (!far && !hit && !this.near(p, 420)) continue; // ao pé da vila, os nomes do horizonte só atrapalhavam
      out.push({ id: p.id, color: SIDE_COLOR[q.side], land: place(p.id), name: q.side === 'livre' ? t('postFree') : '', points: q.men ? String(q.men) : '', at: p, near: 120, lift: 26, cls: hit ? 'hot' : '' });
    }
    for (const q of C.sites.villages) if (far || this.near(q, 500)) out.push({ id: q.id, color: SIDE_COLOR[this.side(q.id)], land: q.name, name: t('villageSize', { n: C.s.villages.find(o => o.id === q.id)!.size }), points: '', at: q, near: 200, lift: 34 });
    return out;
  }
}
/** Altura do terraço da torre de vigia, onde fica o mastro. */
const TOWER = 13.6;
/** O mesmo no telhado da casa do governador de um forte. */
const HOUSE = 9;

/** Tenda redonda às riscas, com a porta para −z. */
function tent(): Builder {
  const b = new Builder(), red: Paint = [0.82, 0.14, 0.1], cream: Paint = [0.97, 0.92, 0.8], N = 12, R = 2.5, W = 1.9, E = 2.95, H = 5.2, I = Matrix.Identity();
  const at = (k: number, r: number, y: number) => { const a = ((k - 0.5) / N) * Math.PI * 2 - Math.PI / 2; return v(Math.cos(a) * r, y, Math.sin(a) * r); };
  for (let k = 0; k < N; k++) {
    const c = k % 2 ? red : cream, out = at(k + 0.5, 1, 0);
    if (k) b.poly([at(k, R, 0), at(k + 1, R, 0), at(k + 1, R, W), at(k, R, W)], out, c, I);
    b.poly([at(k, E, W - 0.25), at(k + 1, E, W - 0.25), v(0, H, 0)], out.add(new Vector3(0, 0.6, 0)), c, I);
    b.poly([at(k, E, W - 0.25), at(k + 1, E, W - 0.25), at(k + 0.5, E, W - 0.75)], out, k % 2 ? cream : red, I); // franja
  }
  b.cylinder(v(0, 0.95, 0), 4.4, 1.9, [0.2, 0.12, 0.1], 10); // escuro lá dentro
  b.cylinder(v(0, H + 0.2, 0), 0.16, 0.9, C.barraOcre, 6);
  b.blob(v(0, H + 0.75, 0), v(0.5, 0.5, 0.5), [1, 0.78, 0.2], 0, 1);
  return b;
}
