import { BALANCE, type Stock } from './data';
import { CORPS, headcount, worth, type Corps, type Mix } from './corps';
import type { Game, Vec2 } from './game';
import type { Army, OrderError, Orders, Raid } from './war';

/** Um capitão: o jeito que tem. `pace`: pressa a andar; `firm`: vantagem de quem espera formado; `dash`: vantagem a ir ao encontro deles. */
export interface Leader { id: string; pace?: number; firm?: number; dash?: number }
export const LEADERS: Leader[] = [{ id: 'lopo', pace: 1.35 }, { id: 'mem', firm: 0.25 }, { id: 'brites', dash: 0.2 }];

/** Tudo o que é afinação dos capitães. */
export const CAPTAIN = {
  cost: [8, 16, 24],       // moeda por cada um que se contrata, por ordem
  most: 2,                 // quantos se podem ter (mais um com a benfeitoria)
  size: 4,                 // homens que leva, se não se disser outra coisa
  rest: 60,                // segundos que um capitão leva a recompor-se quando perde os homens todos
  riders: 1.35             // pressa de quem vai todo a cavalo
};

/**
 * Homens destacados da guarnição: a companhia de um capitão, ou uns quantos escolhidos a dedo com o rato. Enquanto
 * estão fora não contam na tropa da vila (`GameState.soldiers`); quando voltam, juntam-se a ela.
 */
export interface Band extends Army {
  id: number;
  who?: string;            // o capitão (sem isto, são só soldados)
  size: number;            // quantos homens leva quando sai
  prefer?: Corps;          // de que tipo os leva primeiro (sem isto, um pouco de todos)
  out: boolean;            // está fora do quartel?
  men: Mix;                // quem lá vai
  orders?: BandOrders;     // sem ordens e fora, vem a caminho de casa
  rest?: number;           // segundos que ainda está a recompor-se
}
/** `raid`: a incursão que se apontou; sem isso, a que estiver mais perto. */
export type BandOrders = Orders & { raid?: number };
export type HireError = 'none' | 'limit' | 'barracks' | 'cost';

const NOBODY: Mix = { lanca: 0, besta: 0, cavalo: 0 };
export const heads = (m: Mix) => m.lanca + m.besta + m.cavalo;

/** Os capitães e as companhias deles. */
export class Bands {
  constructor(private game: Game) {}

  get list(): Band[] { return this.game.s.bands ?? []; }
  get captains(): Band[] { return this.list.filter(b => b.who); }
  of(id: number) { return this.list.find(b => b.id === id); }
  leader(b: Band): Leader | undefined { return LEADERS.find(l => l.id === b.who); }
  /** As que andam lá fora. */
  get away(): Band[] { return this.list.filter(b => b.out); }
  /** Homens que andam com elas (de um tipo, ou todos). */
  count(k?: Corps) { return this.list.reduce((n, b) => n + (b.out ? (k ? b.men[k] : heads(b.men)) : 0), 0); }

  // ---------- Capitães ----------

  get limit() { return Math.min(LEADERS.length, CAPTAIN.most + this.game.charters.sum('captains')); }
  /** Os que ainda se podem contratar. */
  get free(): Leader[] { return LEADERS.filter(l => !this.list.some(b => b.who === l.id)); }
  get cost(): Partial<Stock> { return { moeda: Math.max(1, Math.round((CAPTAIN.cost[this.captains.length] ?? 30) * this.game.charters.times('hire'))) }; }
  hireError(who?: string): HireError | null {
    const g = this.game;
    if (who && !this.free.some(l => l.id === who)) return 'none';
    if (this.captains.length >= this.limit) return 'limit';
    if (!g.count('quartel') && !g.count('comenda')) return 'barracks';
    return g.affordable(this.cost) ? null : 'cost';
  }
  hire(who: string): HireError | null {
    const e = this.hireError(who), s = this.game.s;
    if (e) return e;
    s.stock.moeda -= this.cost.moeda!;
    (s.bands ??= []).push({ id: s.nextId++, who, size: CAPTAIN.size, out: false, men: { ...NOBODY }, x: 0, z: 0, path: [], to: '' });
    this.game.events.push({ kind: 'hired', who });
    return null;
  }
  /** Quantos homens leva, e de que tipo os prefere (só muda quando sair outra vez). */
  setSize(id: number, n: number) { const b = this.of(id); if (b) b.size = Math.max(1, Math.min(this.most, Math.round(n))); }
  get most() { return Math.max(CAPTAIN.size, this.game.ranks); }
  prefer(id: number, k?: Corps) { const b = this.of(id); if (b) { if (k) b.prefer = k; else delete b.prefer; } }

  // ---------- Entrar e sair da guarnição ----------

  /** Quem este capitão levava se saísse agora. */
  pick(b: Band): Mix {
    if (b.out) return b.men;
    const home = this.game.corps, n = Math.min(b.size, heads(home)), k = b.prefer;
    if (!k) return headcount(home, n);
    const first = Math.min(n, home[k]), rest = headcount({ ...home, [k]: 0 }, n - first);
    return { ...rest, [k]: rest[k] + first };
  }
  /** Tira estes homens da guarnição. */
  private leave(b: Band, men: Mix) {
    const s = this.game.s;
    s.soldiers -= heads(men);
    Object.assign(b, { men, out: true, path: [], to: '', edge: undefined }, this.game.war.gate);
  }
  /** Chegaram a casa: juntam-se à guarnição. */
  private enter(b: Band) {
    const s = this.game.s;
    s.soldiers += heads(b.men);
    Object.assign(b, { men: { ...NOBODY }, out: false, path: [], to: '', orders: undefined, edge: undefined });
    if (!b.who) s.bands = this.list.filter(q => q !== b);
  }
  /**
   * Destaca uns quantos soldados escolhidos a dedo: da guarnição (`from` sem nada) ou de uma companhia que já anda
   * lá fora. Devolve o número da companhia nova; se forem todos os que lá iam, é a mesma.
   */
  detach(men: Mix, from?: number): number | null {
    const s = this.game.s, src = from === undefined ? undefined : this.of(from), have = src ? src.men : this.game.corps, take = { ...NOBODY };
    for (const k of CORPS) take[k] = Math.max(0, Math.min(have[k], Math.floor(men[k])));
    if (!heads(take)) return null;
    if (src && heads(take) === heads(src.men)) return src.id;
    const b: Band = { id: s.nextId++, size: heads(take), out: false, men: { ...NOBODY }, x: 0, z: 0, path: [], to: '' };
    (s.bands ??= []).push(b);
    if (src) { for (const k of CORPS) src.men[k] -= take[k]; Object.assign(b, { men: take, out: true, x: src.x, z: src.z }); } else this.leave(b, take);
    return b.id;
  }
  /** Junta soldados soltos a outra companhia que esteja ao pé. */
  merge(id: number, into: number) {
    const a = this.of(id), b = this.of(into);
    if (!a || !b || a === b || a.who || !a.out || !b.out) return;
    for (const k of CORPS) b.men[k] += a.men[k];
    this.game.s.bands = this.list.filter(q => q !== a);
  }

  // ---------- Ordens ----------

  orderError(id: number, mode: 'hold' | 'attack', at?: Vec2): OrderError | null {
    const { war, s } = this.game, b = this.of(id);
    if (!b) return 'men';
    if (b.out) { if (war.fighting(id)) return 'fight'; }
    else if (b.rest) return 'rest';
    else if (s.soldiers < 1) return 'men';
    else if (war.besieged) return 'siege';
    if (mode === 'attack') return s.raids.some(r => !r.fight?.relief) ? null : 'none';
    return at && war.barred(at) ? 'place' : null;
  }
  order(id: number, mode: 'hold' | 'attack', at?: Vec2, raid?: number): OrderError | null {
    const e = this.orderError(id, mode, at), b = this.of(id);
    if (e || !b) return e;
    if (!b.out) this.leave(b, this.pick(b));
    b.orders = mode === 'hold' ? { mode, x: at!.x, z: at!.z } : { mode, raid };
    b.edge = undefined;
    return null;
  }
  /** Volta para casa; a meio de uma luta, larga-a. */
  recall(id: number) {
    const b = this.of(id);
    if (!b?.out) return;
    this.game.war.quit(id);
    b.orders = undefined; b.to = '';
  }

  // ---------- Força ----------

  speed(b: Band) { return BALANCE.soldierSpeed * (this.leader(b)?.pace ?? 1) * (heads(b.men) === b.men.cavalo && b.men.cavalo ? CAPTAIN.riders : 1); }
  might(men: Mix, foe?: Mix) { return CORPS.reduce((n, k) => n + men[k] * worth(k, foe, 'field'), 0) * this.game.arms; }
  /** Cai um homem desta companhia, do tipo a quem eles fazem mais mossa. */
  fall(b: Band, foe?: Mix) {
    const c = b.men, s = this.game.s, k = CORPS.reduce((x, y) => (c[y] / worth(y, foe) > c[x] / worth(x, foe) ? y : x));
    c[k]--;
    if (k !== 'lanca' && s.corps) s.corps[k]--;
    if (heads(c) > 0) return;
    this.enter(b);
    if (b.who) { b.rest = CAPTAIN.rest; this.game.events.push({ kind: 'captainHurt', who: b.who }); }
  }

  step(dt: number) {
    const { war } = this.game;
    for (const b of [...this.list]) {
      if (b.rest && (b.rest -= dt) <= 0) delete b.rest;
      if (!b.out) continue;
      if (b.orders) { war.drive(b, b.orders, dt, b.id); continue; }
      if (war.fighting(b.id)) continue;
      if (b.to !== 'casa') { b.to = 'casa'; b.path = war.way(b); }
      if (!war.walk(b, b.path, this.speed(b) * dt)) this.enter(b);
    }
  }
}

export type BandEvent = { kind: 'hired' | 'captainHurt'; who: string };
/** Quem está nesta luta: as companhias (a guarnição é o 0) e a força que cada uma lá pôs. */
export interface Part { id: number; force: number }
export const inFight = (r: Raid, id: number) => !!r.fight && (r.fight.parts ? r.fight.parts.some(p => p.id === id) : id === 0);
