import { BALANCE } from './data';
import { CORPS, worth, type Corps, type Mix } from './corps';
import type { Game, Vec2 } from './game';
import type { Army, OrderError, Raid } from './war';

/** Pressa de quem vai todo a cavalo. */
export const RIDERS = 1.35;
/** Até esta distância (m) de um edifício nosso ainda se está na vila: quem lá forma continua a contar para a defesa dela. */
export const TOWN = 45;

/**
 * Soldados que saíram da vila: os de um tipo a quem se marcou um sítio, os que foram atacar, ou uns quantos escolhidos
 * a dedo com o rato. Enquanto estão fora não contam na tropa da vila (`GameState.soldiers`); quando voltam, juntam-se a ela.
 */
export interface Band extends Army {
  id: number;
  men: Mix;                // quem lá vai
  orders?: BandOrders;     // sem ordens, vêm a caminho de casa
  stand?: Corps;           // são os homens deste tipo que o jogador mandou esperar longe da vila (`GameState.stands`)
}
/** Ordem do jogador: esperar num sítio, ou ir ao encontro de quem aí vem (`raid`: a incursão que se apontou; sem isso, a que estiver mais perto). */
export type BandOrders = ({ mode: 'hold' } & Vec2) | { mode: 'attack'; raid?: number };

const NOBODY: Mix = { lanca: 0, besta: 0, cavalo: 0 };
export const heads = (m: Mix) => m.lanca + m.besta + m.cavalo;

/** A tropa que anda fora da vila. */
export class Bands {
  constructor(private game: Game) {}

  get list(): Band[] { return this.game.s.bands ?? []; }
  of(id: number) { return this.list.find(b => b.id === id); }
  /** Homens que andam lá fora (de um tipo, ou todos). */
  count(k?: Corps) { return this.list.reduce((n, b) => n + (k ? b.men[k] : heads(b.men)), 0); }

  // ---------- Entrar e sair da guarnição ----------

  /** Chegaram a casa: juntam-se à guarnição. */
  private enter(b: Band) { const s = this.game.s; s.soldiers += heads(b.men); s.bands = this.list.filter(q => q !== b); }
  /**
   * Destaca uns quantos soldados: da guarnição (`from` sem nada) ou de uma companhia que já anda lá fora. Devolve o
   * número da companhia nova; se forem todos os que lá iam, é a mesma.
   */
  detach(men: Mix, from?: number): number | null {
    const s = this.game.s, src = from === undefined ? undefined : this.of(from), have = src ? src.men : this.game.corps, take = { ...NOBODY };
    for (const k of CORPS) take[k] = Math.max(0, Math.min(have[k], Math.floor(men[k])));
    if (!heads(take)) return null;
    if (src && heads(take) === heads(src.men)) return src.id;
    const at = src ? { x: src.x, z: src.z } : this.game.war.gate, b: Band = { id: s.nextId++, men: take, ...at, path: [], to: '' };
    if (src) for (const k of CORPS) src.men[k] -= take[k]; else s.soldiers -= heads(take);
    (s.bands ??= []).push(b);
    return b.id;
  }

  // ---------- Onde cada tipo de tropa espera ----------

  /** Este sítio ainda é da vila? (as torres de vigia ficam longe, e não contam) */
  inTown(at: Vec2) { const { s, walls, grid } = this.game; return walls.shelters([...grid.cellAt(at.x, at.z), 0]) || s.buildings.some(b => b.lot && b.type !== 'torre' && Math.hypot(b.x - at.x, b.z - at.z) < TOWN); }
  /** O sítio que o jogador escolheu para este tipo de tropa (sem nada, formam ao pé do edifício onde treinam). */
  standOf(k: Corps): Vec2 | undefined { return this.game.s.stands?.[k]; }
  /** Esse sítio, se for fora da vila. */
  private outpost(k: Corps): Vec2 | undefined { const at = this.standOf(k); return at && !this.inTown(at) ? at : undefined; }
  /** Quantos deste tipo estão, ou vão a caminho, do sítio longe da vila. */
  standing(k: Corps) { return this.list.reduce((n, b) => n + (b.stand === k ? heads(b.men) : 0), 0); }
  standError(k: Corps, at: Vec2): OrderError | null {
    const { war } = this.game;
    return war.barred(at) ? 'place' : war.besieged && !this.inTown(at) ? 'siege' : this.list.some(b => b.stand === k && war.fighting(b.id)) ? 'fight' : null;
  }
  /** Este tipo de tropa passa a esperar aqui, e os que se treinarem a seguir vão lá ter. Sem sítio, voltam para casa. */
  setStand(k: Corps, at?: Vec2): OrderError | null {
    const s = this.game.s, e = at ? this.standError(k, at) : null;
    if (e) return e;
    if (at) (s.stands ??= {})[k] = { x: at.x, z: at.z }; else delete s.stands?.[k];
    for (const b of this.list) if (b.stand === k) { if (at && !this.inTown(at)) b.orders = { mode: 'hold', x: at.x, z: at.z }; else { delete b.stand; this.recall(b.id); } }
    this.post(k);
    return null;
  }
  /** Quem deste tipo está em casa vai para o sítio que lhe marcaram, se for fora da vila. */
  private post(k: Corps) {
    const at = this.outpost(k), n = at ? this.game.corps[k] : 0;
    if (!at || !n || this.game.war.besieged) return;
    const id = this.detach({ ...NOBODY, [k]: n }), b = id === null ? undefined : this.of(id);
    if (!b) return;
    const camp = this.game.camps(k)[0], door = camp?.lot && this.game.grid.center(...this.game.grid.lot(camp.type, ...camp.lot).door);
    Object.assign(b, { stand: k, orders: { mode: 'hold', x: at.x, z: at.z } }, door);
  }
  private stepStands() {
    const { s, war } = this.game;
    if (!s.stands) return;
    const calm = !s.raids.length && !s.army;
    for (const k of CORPS) {
      if (calm) this.post(k);
      const at = this.outpost(k), there = this.list.filter(b => b.stand === k && !war.fighting(b.id));
      for (const b of there) if (!at) { delete b.stand; this.recall(b.id); } else b.orders ??= { mode: 'hold', x: at.x, z: at.z }; // acabada uma perseguição, voltam ao seu posto
      // Os que vão chegando juntam-se aos que lá estão.
      const here = there.filter(b => at && b.orders?.mode === 'hold' && Math.hypot(b.x - at.x, b.z - at.z) < 8);
      for (const b of here.slice(1)) this.merge(b.id, here[0].id);
    }
  }

  /** Junta soldados soltos a outra companhia que esteja ao pé. */
  merge(id: number, into: number) {
    const a = this.of(id), b = this.of(into);
    if (!a || !b || a === b) return;
    for (const k of CORPS) b.men[k] += a.men[k];
    this.game.s.bands = this.list.filter(q => q !== a);
  }

  // ---------- Ordens ----------

  orderError(id: number, mode: 'hold' | 'attack', at?: Vec2): OrderError | null {
    const { war, s } = this.game;
    if (!this.of(id)) return 'men';
    if (war.fighting(id)) return 'fight';
    if (mode === 'attack') return s.raids.some(r => !r.fight?.relief) ? null : 'none';
    return at && war.barred(at) ? 'place' : null;
  }
  order(id: number, mode: 'hold' | 'attack', at?: Vec2, raid?: number): OrderError | null {
    const e = this.orderError(id, mode, at), b = this.of(id), { s } = this.game;
    if (e || !b) return e;
    b.orders = mode === 'hold' ? { mode, x: at!.x, z: at!.z } : { mode, raid };
    // Mandados para outro sítio, é lá que passam a esperar.
    if (b.stand && mode === 'hold') s.stands = { ...s.stands, [b.stand]: { x: at!.x, z: at!.z } };
    b.edge = undefined;
    return null;
  }
  /** Quem deste tipo (ou de todos) anda lá fora. */
  private abroad(k?: Corps) { return this.list.filter(b => !k || heads(b.men) === b.men[k]); }
  /** Os deste tipo (ou todos) que ainda podem ir atacar: quem está na vila, se não estiver cercada, e quem anda lá fora sem estar a lutar. */
  private ready(k?: Corps) {
    const { war, corps } = this.game;
    return { home: war.besieged ? { ...NOBODY } : k ? { ...NOBODY, [k]: corps[k] } : corps, out: this.abroad(k).filter(b => !war.fighting(b.id)) };
  }
  chargeError(k?: Corps): OrderError | null {
    const { war, s } = this.game, { home, out } = this.ready(k);
    if (!s.raids.some(r => !r.fight?.relief)) return 'none';
    return heads(home) || out.length ? null : this.abroad(k).length ? 'fight' : war.besieged ? 'siege' : 'men';
  }
  /** Os deste tipo (ou todos) vão ao encontro deles; acabada a luta, cada um volta para onde estava. */
  charge(k?: Corps, raid?: number): OrderError | null {
    const e = this.chargeError(k);
    if (e) return e;
    const { home, out } = this.ready(k), id = this.detach(home), all = [...out, ...(id === null ? [] : [this.of(id)!])];
    for (const b of all) { b.orders = { mode: 'attack', raid }; b.edge = undefined; }
    return null;
  }
  /** Os deste tipo (ou todos) voltam para a vila, e é lá que passam a esperar. */
  callBack(k?: Corps) { for (const q of k ? [k] : CORPS) this.setStand(q); for (const b of this.abroad(k)) this.recall(b.id); }
  /** Volta para casa; a meio de uma luta, larga-a. */
  recall(id: number) {
    const b = this.of(id);
    if (!b) return;
    this.game.war.quit(id);
    if (b.stand) { const k = b.stand; for (const q of this.list) if (q.stand === k) { delete q.stand; q.orders = undefined; q.to = ''; } delete this.game.s.stands?.[k]; }
    b.orders = undefined; b.to = '';
  }

  // ---------- Força ----------

  speed(b: Band) { return BALANCE.soldierSpeed * (heads(b.men) === b.men.cavalo ? RIDERS : 1); }
  might(men: Mix, foe?: Mix) { return CORPS.reduce((n, k) => n + men[k] * worth(k, foe, 'field'), 0) * this.game.arms; }
  /** Cai um homem desta companhia, do tipo a quem eles fazem mais mossa. */
  fall(b: Band, foe?: Mix) {
    const c = b.men, s = this.game.s, k = CORPS.reduce((x, y) => (c[y] / worth(y, foe) > c[x] / worth(x, foe) ? y : x));
    c[k]--;
    if (k !== 'lanca' && s.corps) s.corps[k]--;
    if (heads(c) > 0) return;
    this.enter(b);
    // Caíram todos no posto: os que vierem a seguir já não vão para lá um a um.
    if (b.stand && !this.standing(b.stand)) { delete s.stands?.[b.stand]; this.game.events.push({ kind: 'standLost', corps: b.stand }); }
  }

  step(dt: number) {
    const { war } = this.game;
    this.stepStands();
    for (const b of [...this.list]) {
      if (b.orders) { war.drive(b, b.orders, dt); continue; }
      if (war.fighting(b.id)) continue;
      if (b.to !== 'casa') { b.to = 'casa'; b.path = war.way(b); }
      if (!war.walk(b, b.path, this.speed(b) * dt)) this.enter(b);
    }
  }
}

export type BandEvent = { kind: 'standLost'; corps: Corps };
/** Quem está nesta luta: as companhias (a guarnição é o 0) e a força que cada uma lá pôs. */
export interface Part { id: number; force: number }
export const inFight = (r: Raid, id: number) => !!r.fight && (r.fight.parts ? r.fight.parts.some(p => p.id === id) : id === 0);
