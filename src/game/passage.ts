import { CELL, cellOf, keyOf } from '../sim/grid';
import type { Game } from '../sim/game';

type P = { x: number; z: number };

/** Por onde passou quem vai à frente: os que o seguem pisam o mesmo caminho, em vez de cortarem as esquinas. */
export class Trail {
  private pts: (P & { s: number })[] = []; private reach = 0;
  constructor(private yaw: number) {}
  push(p: P, reach: number) {
    this.reach = Math.max(this.reach, reach);
    const l = this.pts, last = l[l.length - 1], d = last ? Math.hypot(p.x - last.x, p.z - last.z) : 0;
    if (last && d > 40) l.length = 0; // a gravação andou para trás, ou o jogo saltou
    if (l.length && d < 0.6) return;
    l.push({ x: p.x, z: p.z, s: l.length ? last.s + d : 0 });
    while (l.length > 2 && l[l.length - 1].s - l[1].s > this.reach) l.shift();
  }
  private spot(s: number): P {
    const l = this.pts, a = l[0], z = l[l.length - 1];
    if (s <= a.s || l.length < 2) { // ainda não andaram tanto: a fila continua a direito para trás
      const b = l[1], u = b ? { x: (b.x - a.x) / (b.s - a.s || 1), z: (b.z - a.z) / (b.s - a.s || 1) } : { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }, k = s - a.s;
      return { x: a.x + u.x * k, z: a.z + u.z * k };
    }
    if (s >= z.s) { const q = l[l.length - 2], k = (s - z.s) / (z.s - q.s || 1); return { x: z.x + (z.x - q.x) * k, z: z.z + (z.z - q.z) * k }; }
    let i = 0, j = l.length - 1;
    while (j - i > 1) { const m = (i + j) >> 1; if (l[m].s <= s) i = m; else j = m; }
    const k = (s - l[i].s) / (l[j].s - l[i].s || 1);
    return { x: l[i].x + (l[j].x - l[i].x) * k, z: l[i].z + (l[j].z - l[i].z) * k };
  }
  /** Onde fica quem vem `back` metros atrás do primeiro, e para onde olha. */
  at(back: number): P & { yaw: number } {
    const s = (this.pts[this.pts.length - 1]?.s ?? 0) - back, p = this.spot(s), a = this.spot(s + 1.6), b = this.spot(s - 1.6);
    return { ...p, yaw: Math.hypot(a.x - b.x, a.z - b.z) > 0.1 ? Math.atan2(a.x - b.x, a.z - b.z) : this.yaw };
  }
}

/** Quem anda: onde está e, se tiver uma muralha pelo meio, por onde tem de ir. */
export interface Walker extends P { way?: P[]; look?: number }

/** Largura (m) por onde se passa num portão, para cada lado do meio. */
const DOOR = 1.35;

/**
 * A pedra não se atravessa. Os bonecos correm cada um para o seu lugar, e entre um lugar e outro pode haver uma
 * muralha: aqui decide-se por que portão dão a volta, e que lugares ficam do lado de cá.
 */
export class Passage {
  private seen = ''; private last: { at: P; to: P; foe: boolean; way: P[] }[] = []; private spent = 0; private gates: P[] = [];
  constructor(private game: Game) {}

  /** Uma vez por imagem: esquece o que já não serve. */
  tick() {
    const { walls, version, s } = this.game, key = `${version},${walls.version},${s.walls.length}`;
    this.spent = 0;
    if (key === this.seen) return;
    this.seen = key; this.last = [];
    this.gates = walls.gates().map(k => this.game.grid.center(...cellOf(k)));
  }
  get any() { return this.game.walls.built.size > 0; }

  /** Há pedra neste ponto? */
  private stone(p: P) { const k = keyOf(...this.game.grid.cellAt(p.x, p.z)); return this.game.walls.built.has(k) && !this.game.streets.has(k); }
  /** Quanto se pode afastar para o lado quem vai neste ponto de uma fila: num portão, quase nada. */
  aside(c: P & { yaw: number }, u: number): P {
    const put = (v: number) => ({ x: c.x + Math.cos(c.yaw) * v, z: c.z - Math.sin(c.yaw) * v });
    if (!this.any) return put(u);
    if (this.gates.some(g => Math.abs(g.x - c.x) < CELL && Math.abs(g.z - c.z) < CELL && Math.hypot(g.x - c.x, g.z - c.z) < CELL * 0.9)) return put(Math.max(-DOOR, Math.min(DOOR, u * 0.45)));
    for (let n = 0; n < 5 && this.stone(put(u)); n++) u *= 0.55;
    return put(u);
  }

  /** Estes lugares, mas todos do lado da muralha em que está `from`. */
  fit<T extends P & { y?: number }>(from: P, slots: T[]): T[] {
    const { walls } = this.game;
    if (!this.any || walls.built.has(keyOf(...this.game.grid.cellAt(from.x, from.z)))) return slots;
    return slots.map(q => {
      if (q.y !== undefined || walls.clear(from, q, true)) return q;
      const p = { ...q };
      for (let n = 0; n < 9 && !walls.clear(from, p, true); n++) { p.x = from.x + (p.x - from.x) * 0.8; p.z = from.z + (p.z - from.z) * 0.8; }
      return p;
    });
  }

  /** Para onde vai já a seguir quem quer chegar a `to`: direito a ele ou, se a muralha estorvar, ao próximo ponto do caminho. */
  next(m: Walker, to: P, foe: boolean, dt: number): P {
    if (!this.any) { m.way = undefined; return to; }
    if (m.way) {
      while (m.way.length && Math.hypot(m.way[0].x - m.x, m.way[0].z - m.z) < 1.3) m.way.shift();
      const end = m.way[m.way.length - 1];
      if (end && Math.hypot(end.x - to.x, end.z - to.z) < 26) return m.way[0];
      m.way = undefined; m.look = 0;
    }
    if ((m.look = (m.look ?? 0) - dt) > 0) return to;
    m.look = 0.15 + Math.random() * 0.15;
    const { walls, war } = this.game;
    if (walls.clear(m, to)) return to;
    const near = (a: P, b: P, d: number) => Math.hypot(a.x - b.x, a.z - b.z) < d;
    let e = this.last.find(q => q.foe === foe && near(q.at, m, 24) && near(q.to, to, 24) && walls.clear(m, q.way[0]));
    if (!e) {
      if (this.spent++ > 1) { m.look = 0; return m; } // os outros esperam pela próxima imagem
      const way = war.walkway(m, to, foe);
      if (!way.length) return to;
      this.last.push(e = { at: { x: m.x, z: m.z }, to: { x: to.x, z: to.z }, foe, way });
      if (this.last.length > 10) this.last.shift();
    }
    m.way = e.way.slice();
    return m.way[0];
  }
}
