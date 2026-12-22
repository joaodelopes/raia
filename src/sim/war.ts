import type { Building, Game, Vec2 } from './game';
import { BALANCE, BUILDINGS, RESOURCES, WALL } from './data';
import { CELL, HUB, cellOf, findPath, keyOf, type Cell } from './grid';
import type { Rng } from '../noise';

/** Uma luta a decorrer: já se sabe como acaba, e os homens vão caindo até ao fim. */
export interface Fight { t: number; dur: number; win: boolean; lost: number; fallen: number; defence: number }

export interface Raid {
  id: number;
  x: number; z: number;
  targetId: number;
  strength: number;
  /** Caminho que falta; refaz-se se a muralha mudar. */
  path?: Vec2[];
  /** Porta da muralha que vão atacar, quando não conseguem entrar. */
  gate?: Cell;
  /** Muda de cada vez que o caminho se refaz (a tropa acompanha). */
  leg?: number;
  fight?: Fight;
  /** Tropa de outro jogador: quem a mandou, o lugar dele, o número do ataque e quantos homens são. */
  from?: string; seat?: number; party?: number; men?: number;
}

/** Tropa na rua: sai do quartel quando vem uma incursão e volta no fim. */
export interface Army { x: number; z: number; path: Vec2[]; to: string }

/** Quantos castelhanos ainda estão de pé. */
export const standing = (r: Raid) => (r.fight ? Math.max(r.fight.win ? 0 : 1, Math.ceil(r.strength * (1 - (r.fight.t / r.fight.dur) * (r.fight.win ? 1 : 0.45)))) : r.strength);

const lengthOf = (from: Vec2, path: Vec2[]) => path.reduce(([n, p], q) => [n + Math.hypot(q.x - p.x, q.z - p.z), q] as [number, Vec2], [0, from] as [number, Vec2])[0];
/** Anda `d` metros por um caminho; devolve false quando já não há caminho. */
function walk(who: Vec2, path: Vec2[], d: number): boolean {
  while (path.length && d > 0) {
    const q = path[0], l = Math.hypot(q.x - who.x, q.z - who.z);
    if (l > d) { who.x += ((q.x - who.x) / l) * d; who.z += ((q.z - who.z) / l) * d; return true; }
    who.x = q.x; who.z = q.z; d -= l; path.shift();
  }
  return path.length > 0;
}

/** A pressão de Castela: ameaça que cresce, incursões que marcham pelo terreno, e a tropa que lhes sai ao caminho. */
export class War {
  private seen = -1;
  constructor(private game: Game, private rng: Rng) {}

  private get threatRate() { return (BALANCE.threatPerMinute + BALANCE.threatPerWealth * this.game.wealth) / 60; }
  /** Segundos de jogo até à próxima incursão, ao ritmo atual, e a força que trará. */
  get next(): { seconds: number; strength: number } {
    const s = this.game.s;
    return {
      seconds: Math.max(0, BALANCE.firstRaidGrace - s.time, s.trade.truce) + (BALANCE.raidAt - s.threat) / this.threatRate,
      strength: BALANCE.raidBase + BALANCE.raidGrowth * s.raidCount
    };
  }
  /** Segundos até a incursão mais próxima chegar; null se não houver nenhuma a caminho. */
  get arrives(): number | null {
    const l = this.game.s.raids;
    // Conta também a tropa de rivais que ainda vem na estrada.
    const far = (this.game.s.rivals?.marches ?? []).map(m => m.left + 520 / BALANCE.raiderSpeed);
    return l.length || far.length ? Math.min(...l.map(r => this.eta(r)), ...far) : null;
  }
  private eta(r: Raid) { if (!r.path) this.route(r); return lengthOf(r, r.path!) / BALANCE.raiderSpeed; }

  /** Quem vai ser atacado a seguir: o edifício mais perto de Castela, primeiro os que estão fora das muralhas. */
  get target(): Building {
    const { s, walls, hall } = this.game;
    let out = hall, best = Infinity;
    for (const b of s.buildings) {
      if (BUILDINGS[b.type].stages) continue; // ninguém deita abaixo um castelo à paulada
      const d = Math.hypot(b.x - s.raidSpawn.x, b.z - s.raidSpawn.z) + (walls.shelters(b.lot) ? 1e6 : 0);
      if (d < best) { best = d; out = b; }
    }
    return out;
  }
  /** Defesa contra outro jogador: Castelo de Vide só ajuda contra Castela. */
  get guard() { return this.game.defence + (this.game.walls.shelters(this.game.hall.lot) ? WALL.defence : 0); }
  /** Defesa contra o próximo ataque: a de sempre, mais a muralha se o alvo estiver lá dentro. */
  get defence() { return this.game.defence + this.game.trade.allies + (this.game.walls.shelters(this.target.lot) ? WALL.defence : 0); }

  step(dt: number) {
    const s = this.game.s;
    if (s.time >= BALANCE.firstRaidGrace && !(s.trade.truce > 0) && (s.threat += dt * this.threatRate) >= BALANCE.raidAt) { s.threat = 0; this.spawn(); }
    if (this.seen !== this.game.walls.version) { // a muralha mudou: quem ainda vem a caminho procura outra entrada
      this.seen = this.game.walls.version;
      for (const r of s.raids) if (!r.fight) r.path = undefined;
    }
    for (const r of [...s.raids]) this.stepRaid(r, dt);
    this.stepArmy(dt);
  }

  spawn() {
    const s = this.game.s, strength = BALANCE.raidBase + BALANCE.raidGrowth * s.raidCount++;
    const raid: Raid = { id: s.nextId++, x: s.raidSpawn.x, z: s.raidSpawn.z, targetId: this.target.id, strength };
    s.raids.push(raid);
    this.game.events.push({ kind: 'raidIncoming', raidId: raid.id, strength });
  }

  /** Ataque de outro jogador, vindo do lado da vila dele. */
  assault(at: Vec2, strength: number, who: Pick<Raid, 'from' | 'seat' | 'party' | 'men'>) {
    const s = this.game.s, h = this.game.hall;
    // Nunca nasce fora do mapa: encurta-se a distância.
    for (let n = 0; n < 8 && !this.game.ground.inBounds(at.x, at.z); n++) at = { x: h.x + (at.x - h.x) * 0.8, z: h.z + (at.z - h.z) * 0.8 };
    const raid: Raid = { id: s.nextId++, ...at, targetId: h.id, strength, ...who };
    s.raids.push(raid);
    return raid;
  }

  private at(id: number) { return this.game.s.buildings.find(b => b.id === id); }

  /** Caminho a pé entre dois pontos, à volta do que está construído. `foe`: as portas estão fechadas para ele. */
  private march(from: Vec2, to: Cell, foe: boolean): Vec2[] {
    const { grid: G, walls, ground } = this.game, cerca = this.game.count('castelo') >= 2;
    const end = G.center(...to), d = Math.hypot(end.x - from.x, end.z - from.z), far = 60 * CELL;
    // De longe vem a direito; só ao pé da vila é que escolhe por onde passar.
    const near = d > far ? { x: end.x + ((from.x - end.x) / d) * far, z: end.z + ((from.z - end.z) / d) * far } : from;
    const path = findPath(G.cellAt(near.x, near.z), to, {
      cost: (i, j) => {
        const k = keyOf(i, j), c = G.center(i, j);
        if (this.game.ownerAt(c.x, c.z) !== null || (cerca && ground.castle?.(c.x, c.z))) return Infinity;
        if (walls.built.has(k) && (foe || !this.game.streets.has(k))) return Infinity;
        return this.game.streets.has(k) ? 0.6 : 1;
      },
      height: (i, j) => { const c = G.center(i, j); return ground.height?.(c.x, c.z) ?? 0; },
      turn: 0.4, margin: 30, min: 0.6, diagonal: true
    });
    if (!path) return [end];
    const pts = path.map(c => G.center(...c));
    if (d > far) pts.unshift(near);
    return pts.filter((p, n) => !n || n === pts.length - 1 || Math.abs((pts[n + 1].x - p.x) * (p.z - pts[n - 1].z) - (pts[n + 1].z - p.z) * (p.x - pts[n - 1].x)) > 0.1).slice(d > far ? 0 : 1);
  }

  /** Escolhe alvo e caminho. Se o alvo estiver bem fechado, vão direitos à porta mais próxima. */
  private route(r: Raid) {
    // Os rivais vêm pelo armazém; os castelhanos, pelo que estiver mais à mão.
    const { walls, grid, hall } = this.game, t = r.from ? hall : this.target;
    r.targetId = t.id; r.gate = undefined; r.leg = (r.leg ?? 0) + 1;
    const way = walls.shelters(t.lot) ? walls.gateFrom(r) : null;
    if (way) { r.gate = way.gate; r.path = this.march(r, way.out, true); return; }
    const door = t.lot ? grid.lot(t.type, ...t.lot).door : cellOf(HUB);
    r.path = this.march(r, door, true);
    // Param a uns passos da porta, onde a tropa os espera.
    let cut = CELL * 2;
    while (r.path.length && cut > 0) {
      const q = r.path[r.path.length - 1], p = r.path[r.path.length - 2] ?? r, l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l <= cut) { r.path.pop(); cut -= l; continue; }
      q.x += ((p.x - q.x) / l) * cut; q.z += ((p.z - q.z) / l) * cut; cut = 0;
    }
  }

  private stepRaid(r: Raid, dt: number) {
    const s = this.game.s;
    if (!r.fight) {
      if (!r.path || !this.at(r.targetId)) this.route(r);
      if (!walk(r, r.path!, BALANCE.raiderSpeed * dt)) this.engage(r);
      return;
    }
    const f = r.fight;
    f.t = Math.min(f.dur, f.t + dt);
    const down = Math.min(s.soldiers, Math.round(f.lost * (f.t / f.dur)) - f.fallen);
    if (down > 0) { s.soldiers -= down; f.fallen += down; }
    if (f.t >= f.dur) { this.settle(r); s.raids = s.raids.filter(q => q !== r); }
  }

  /** Começa a luta: a defesa (soldados, torres, castelo, muralha) contra a força da incursão. */
  engage(r: Raid) {
    const s = this.game.s, t = this.at(r.targetId) ?? this.game.hall;
    const defence = this.game.defence + (r.from ? 0 : this.game.trade.allies) + (r.gate ? WALL.defence : 0) + (t.type === 'camara' ? BUILDINGS.camara.defence! : 0);
    const win = defence * (0.75 + this.rng.next() * 0.5) >= r.strength;
    r.fight = { t: 0, dur: Math.min(18, 7 + r.strength * 0.6), win, lost: Math.min(s.soldiers, win ? Math.floor(r.strength / 3) : Math.ceil(r.strength / 2)), fallen: 0, defence };
    this.game.events.push({ kind: 'raidFight', raidId: r.id });
  }

  private settle(r: Raid) {
    const s = this.game.s, f = r.fight!, t = this.at(r.targetId) ?? this.game.hall;
    if (r.from && this.game.rivals) { this.game.rivals.settle(r); if (!f.win && r.gate) this.breach(r.gate); return; }
    if (f.win) { s.raidsSurvived++; this.game.events.push({ kind: 'raidRepelled', strength: r.strength, lost: f.fallen }); return; }
    if (r.gate) this.breach(r.gate);
    else if (t.type === 'camara') for (const k of RESOURCES) s.stock[k] = Math.floor(s.stock[k] * 0.66); // saque: perde um terço do que está guardado
    else { s.buildings = s.buildings.filter(b => b !== t); this.game.touch(); }
    this.game.events.push({ kind: 'raidWon', targetType: r.gate ? 'muralha' : t.type, lost: f.fallen, strength: r.strength, defence: Math.floor(f.defence) });
  }

  /** Arrombaram a porta: esse troço cai e fica marcado para refazer. */
  private breach([i, j]: Cell) {
    const s = this.game.s, down = new Set([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => keyOf(i + a, j + b)).filter(k => this.game.walls.built.has(k)));
    s.walls = s.walls.filter(k => !down.has(k));
    s.wallQueue.unshift(...down); s.wallWork = 0;
    this.game.touch();
  }

  /** De onde sai a tropa: do quartel ou, enquanto não há, da Câmara. */
  private get barracks(): Cell {
    const b = this.game.s.buildings.find(q => q.type === 'quartel' && q.built >= 1);
    return b?.lot ? this.game.grid.lot(b.type, ...b.lot).door : cellOf(HUB);
  }

  private stepArmy(dt: number) {
    const s = this.game.s, foe = s.raids.length ? s.raids.reduce((a, b) => (this.eta(b) < this.eta(a) ? b : a)) : null;
    if (foe && s.soldiers > 0) {
      if (!s.army) { const c = this.game.grid.center(...this.barracks); s.army = { ...c, path: [], to: '' }; }
      if (!foe.path) this.route(foe);
      const to = `${foe.id}.${foe.leg}`;
      if (s.army.to !== to && !foe.fight) {
        s.army.to = to;
        s.army.path = this.march(s.army, this.post(foe), false);
      }
    } else if (s.army && s.army.to !== 'casa') { s.army.to = 'casa'; s.army.path = this.march(s.army, this.barracks, false); }
    if (s.army && !walk(s.army, s.army.path, BALANCE.soldierSpeed * dt) && s.army.to === 'casa') s.army = undefined;
  }

  /** Onde a tropa espera: por dentro da porta atacada, ou à porta do alvo. */
  private post(r: Raid): Cell {
    const { walls, grid } = this.game, t = this.at(r.targetId);
    if (r.gate) { const g = walls.gateFrom(grid.center(...r.gate)); if (g) return g.in; }
    return t?.lot ? grid.lot(t.type, ...t.lot).door : cellOf(HUB);
  }
}
