import { RESOURCES, type Resource, type Stock } from './data';
import type { Game } from './game';
import type { Rng } from '../noise';

/** Uma troca com Castelo de Vide: o que a récua leva e o que traz. */
export interface Deal { id: string; give: Partial<Stock>; get: Partial<Stock>; era?: number }
export const DEALS: Deal[] = [
  { id: 'cortica', give: { cortica: 8 }, get: { moeda: 16 } },
  { id: 'pao', give: { pao: 12 }, get: { moeda: 14 } },
  { id: 'pedra', give: { moeda: 10 }, get: { pedra: 14 } },
  { id: 'madeira', give: { moeda: 8 }, get: { madeira: 16 } },
  { id: 'fornada', give: { moeda: 10 }, get: { pao: 18 } },
  { id: 'armas', give: { moeda: 14 }, get: { armas: 6 } },
  { id: 'azeite', give: { azeite: 8 }, get: { moeda: 22 }, era: 1 },
  { id: 'polvora', give: { moeda: 12 }, get: { polvora: 8 }, era: 1 },
  { id: 'canhao', give: { moeda: 28 }, get: { canhao: 2 }, era: 2 }
];

/** Tudo o que é afinação do comércio e da diplomacia. */
export const TRADE = {
  seconds: 120,                       // ida e volta de uma récua
  friend: 5,                          // amizade por cada troca feita
  levels: [25, 55, 85],               // bons vizinhos, aliados, irmãos
  bonus: 1.25,                        // bons vizinhos: a récua traz mais
  allies: 6,                          // aliados: homens que vêm ajudar em cada incursão
  growth: 0.7,                        // irmãos: chega gente mais depressa
  gift: { cost: { pao: 10 } as Partial<Stock>, friend: 8, every: 180 },
  ask: { first: 70, every: 230, more: 110, answer: 150, friend: 12, ignore: 4 },
  truce: { cost: 15, more: 10, seconds: 300 },
  keepBread: 6                        // pão que uma récua nunca leva: primeiro come quem cá está
};
/** O que Castelo de Vide costuma pedir, e quem o faz cá. */
const ASKS: [Resource, number, 'padaria' | 'pedreira' | 'lenhador' | 'corticeiro' | 'armeiro' | 'lagar' | 'polvorista'][] = [['pao', 8, 'padaria'], ['pedra', 8, 'pedreira'], ['madeira', 10, 'lenhador'], ['cortica', 6, 'corticeiro'], ['armas', 2, 'armeiro'], ['azeite', 6, 'lagar'], ['polvora', 4, 'polvorista']];

/** Uma récua: enquanto `load` não estiver cheio está a carregar à porta do mercado; depois `t` vai de 0 a 1, metade a ir e metade a voltar. */
export interface Trip { id: number; deal: string; load: Partial<Stock>; ready: boolean; t: number; get: Partial<Stock> }
export interface TradeState {
  friend: number;             // amizade com Castelo de Vide, 0 a 100
  trips: Trip[];
  done: number;               // récuas que já voltaram
  repeat: string | null;      // troca que se repete sozinha
  ask: { res: Resource; n: number; left: number } | null;
  askIn: number;              // segundos até ao próximo pedido
  helped: number;
  giftIn: number;             // segundos até se poder mandar outro presente
  truce: number;              // segundos que faltam às tréguas com Castela
  truces: number;
}
export const freshTrade = (): TradeState => ({ friend: 0, trips: [], done: 0, repeat: null, ask: null, askIn: TRADE.ask.first, helped: 0, giftIn: 0, truce: 0, truces: 0 });

export type TradeError = 'noMarket' | 'away' | 'cost' | 'wait' | 'raid' | 'truce';

/** Castelo de Vide e Castela pela palavra e pela moeda: récuas, amizade, pedidos e tréguas. */
export class Trade {
  constructor(private game: Game, private rng: Rng) {}
  get s() { return this.game.s.trade; }

  /** 0 = conhecidos, 1 = bons vizinhos, 2 = aliados, 3 = irmãos. */
  get level() { return TRADE.levels.filter(n => this.s.friend >= n).length; }
  get allies() { return this.level >= 2 ? TRADE.allies : 0; }
  /** Cada mercado põe uma récua na estrada. */
  get mules() { return this.game.count('mercado'); }
  deal(id: string) { return DEALS.find(d => d.id === id)!; }
  /** O que a troca traz com a amizade de agora. */
  gain(d: Deal): Partial<Stock> { return this.level < 1 ? d.get : Object.fromEntries(Object.entries(d.get).map(([r, n]) => [r, Math.round(n! * TRADE.bonus)])); }
  get truceCost() { return TRADE.truce.cost + TRADE.truce.more * this.s.truces; }

  sendError(): TradeError | null {
    if (!this.mules) return 'noMarket';
    return this.s.trips.length >= this.mules ? 'away' : null;
  }
  /** Manda carregar uma récua. Se ainda não houver tudo, vai juntando o que for chegando ao armazém e só depois parte. */
  send(id: string): TradeError | null {
    const e = this.sendError();
    if (e) return e;
    this.s.trips.push({ id: this.game.s.nextId++, deal: id, load: {}, ready: false, t: 0, get: {} });
    return null;
  }
  /** Desfaz uma carga que ainda não partiu; o que já lá estava volta ao armazém. */
  unload(id: number) {
    const q = this.s.trips.find(o => o.id === id);
    if (!q || q.ready) return;
    for (const r of Object.keys(q.load) as Resource[]) this.game.s.stock[r] += q.load[r]!;
    this.s.trips = this.s.trips.filter(o => o !== q);
    if (this.s.repeat === q.deal) this.s.repeat = null;
  }
  private fill(q: Trip) {
    const d = this.deal(q.deal), stock = this.game.s.stock;
    q.ready = true;
    for (const r of Object.keys(d.give) as Resource[]) {
      const want = d.give[r]! - (q.load[r] ?? 0), n = Math.max(0, Math.min(want, Math.floor(stock[r]) - (r === 'pao' ? TRADE.keepBread : 0)));
      if (n > 0) { stock[r] -= n; q.load[r] = (q.load[r] ?? 0) + n; }
      if (n < want) q.ready = false;
    }
    if (q.ready) q.get = this.gain(d);
  }

  giftError(): TradeError | null { return this.s.giftIn > 0 ? 'wait' : this.game.affordable(TRADE.gift.cost) ? null : 'cost'; }
  gift(): TradeError | null {
    const e = this.giftError();
    if (e) return e;
    this.pay(TRADE.gift.cost); this.s.giftIn = TRADE.gift.every;
    this.befriend(TRADE.gift.friend);
    return null;
  }

  helpError(): TradeError | null { const a = this.s.ask; return !a ? 'wait' : this.game.s.stock[a.res] >= a.n ? null : 'cost'; }
  /** Responde ao pedido de Castelo de Vide. */
  help(): TradeError | null {
    const e = this.helpError(), a = this.s.ask;
    if (e || !a) return e;
    this.game.s.stock[a.res] -= a.n;
    this.s.ask = null; this.s.helped++; this.nextAsk();
    this.befriend(TRADE.ask.friend);
    return null;
  }

  truceError(): TradeError | null { return this.s.truce > 0 ? 'truce' : this.game.s.raids.length ? 'raid' : this.game.s.stock.moeda >= this.truceCost ? null : 'cost'; }
  /** Compra uns minutos de paz a Valência de Alcântara. Cada vez custa mais. */
  makeTruce(): TradeError | null {
    const e = this.truceError();
    if (e) return e;
    this.game.s.stock.moeda -= this.truceCost;
    this.s.truces++; this.s.truce = TRADE.truce.seconds;
    return null;
  }

  private pay(cost: Partial<Stock>) { for (const r of Object.keys(cost) as Resource[]) this.game.s.stock[r] -= cost[r]!; }
  private befriend(n: number) {
    const was = this.level;
    this.s.friend = Math.max(0, Math.min(100, this.s.friend + n));
    if (this.level > was) this.game.events.push({ kind: 'friend', level: this.level });
  }
  private nextAsk() { this.s.askIn = TRADE.ask.every + this.rng.next() * TRADE.ask.more; }

  step(dt: number) {
    const s = this.s, g = this.game;
    s.giftIn = Math.max(0, s.giftIn - dt);
    if (s.truce > 0 && (s.truce = Math.max(0, s.truce - dt)) === 0) g.events.push({ kind: 'truceOver' });
    // Com a vila cercada ninguém sai, e quem vem espera ao longe.
    const shut = g.war.besieged;
    for (const q of s.trips) if (q.ready) q.t = shut ? Math.max(q.t, Math.min(0.92, q.t + dt / TRADE.seconds)) : q.t + dt / TRADE.seconds; else if (!shut) this.fill(q);
    for (const q of s.trips.filter(o => o.t >= 1)) {
      for (const r of RESOURCES) g.s.stock[r] += q.get[r] ?? 0;
      s.done++;
      g.events.push({ kind: 'trip', get: q.get });
      this.befriend(TRADE.friend);
    }
    s.trips = s.trips.filter(o => o.t < 1);
    if (s.repeat && !s.trips.some(q => q.deal === s.repeat)) this.send(s.repeat);
    // Pedidos: só depois de se conhecerem.
    if (s.ask) {
      if ((s.ask.left -= dt) <= 0) { s.ask = null; this.nextAsk(); this.befriend(-TRADE.ask.ignore); g.events.push({ kind: 'askGone' }); }
    } else if (s.done && (s.askIn -= dt) <= 0) {
      const l = ASKS.filter(([, , who]) => g.count(who)), a = l[Math.floor(this.rng.next() * l.length)];
      if (!a) { this.nextAsk(); return; }
      s.ask = { res: a[0], n: a[1], left: TRADE.ask.answer };
      g.events.push({ kind: 'ask', res: a[0], n: a[1] });
    }
  }
}
