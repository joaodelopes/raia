import { COURT, RESOURCES, type Resource, type Stock } from './data';
import type { Game } from './game';
import type { Rng } from '../noise';

/** Uma troca com Castelo de Vide: o que a récua leva e o que traz. */
export interface Deal { id: string; give: Partial<Stock>; get: Partial<Stock>; era?: number }
export const DEALS: Deal[] = [
  { id: 'cortica', give: { cortica: 8 }, get: { moeda: 16 } },
  { id: 'pao', give: { pao: 12 }, get: { moeda: 14 } },
  { id: 'pedra', give: { moeda: 10 }, get: { pedra: 14 } },
  { id: 'madeira', give: { moeda: 8 }, get: { madeira: 16 } },
  { id: 'fornada', give: { moeda: 15 }, get: { pao: 12 } },
  { id: 'armas', give: { moeda: 14 }, get: { armas: 6 } },
  { id: 'azeite', give: { azeite: 8 }, get: { moeda: 22 }, era: 1 },
  { id: 'polvora', give: { moeda: 12 }, get: { polvora: 8 }, era: 1 },
  { id: 'canhao', give: { moeda: 28 }, get: { canhao: 2 }, era: 2 }
];

/**
 * Quanto vale cada coisa em Castelo de Vide, em moedas por unidade. Com isto troca-se tudo por tudo; eles ficam com uma
 * parte, por isso não se ganha nada em andar com a mesma coisa para trás e para diante.
 */
export const WORTH: Record<Resource, number> = { madeira: 0.5, pedra: 0.7, cereal: 0.5, pao: 0.95, petiscos: 1.6, cortica: 1.8, azeite: 2.5, moeda: 1, armas: 2.3, polvora: 1.5, canhao: 14 };
/** O que uma récua carrega, em valor, e a parte que nos devolvem. */
const LOAD = { worth: 13, keep: 0.8, most: 30 };
/** De que época é cada coisa. */
export const FROM_ERA: Partial<Record<Resource, number>> = { azeite: 1, polvora: 1, canhao: 2 };

/** A troca de um bem por outro: as mais pedidas têm preço próprio, as outras saem da tabela. */
export function barter(give: Resource, get: Resource): Deal {
  const known = DEALS.find(d => d.give[give] && d.get[get]);
  if (known) return known;
  const worth = Math.max(LOAD.worth, WORTH[get] / LOAD.keep), n = Math.max(1, Math.min(LOAD.most, Math.ceil(worth / WORTH[give])));
  return { id: `${give}>${get}`, give: { [give]: n }, get: { [get]: Math.max(1, Math.floor((n * WORTH[give] * LOAD.keep) / WORTH[get])) } };
}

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
  get allies() { return (this.level >= 2 ? TRADE.allies : 0) + this.game.charters.sum('allies'); }
  /** Cada mercado põe uma récua na estrada; com ele, também cada estalagem e a feira franca. */
  get mules() { const n = this.game.count('mercado'); return n && n + this.game.count('estalagem') + this.game.charters.sum('mules'); }
  deal(id: string): Deal { const [a, b] = id.split('>') as Resource[]; return b ? barter(a, b) : DEALS.find(d => d.id === id)!; }
  /** O que se pode trocar nesta época. */
  get goods(): Resource[] { return RESOURCES.filter(r => (FROM_ERA[r] ?? 0) <= this.game.era); }
  /** O que a troca traz com a amizade de agora. */
  gain(d: Deal): Partial<Stock> { const k = (this.level < 1 ? 1 : TRADE.bonus) * this.game.charters.times('gain'); return k === 1 ? d.get : Object.fromEntries(Object.entries(d.get).map(([r, n]) => [r, Math.round(n! * k)])); }
  /** Amizade de cada presente e de cada pedido atendido. */
  get giftFriend() { return Math.round(TRADE.gift.friend * this.game.charters.times('gift')); }
  get askFriend() { return Math.round(TRADE.ask.friend * this.game.charters.times('gift')); }
  get truceCost() { return Math.round((TRADE.truce.cost + TRADE.truce.more * this.s.truces) * this.game.charters.times('truce')); }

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
    this.befriend(this.giftFriend);
    return null;
  }

  helpError(): TradeError | null { const a = this.s.ask; return !a ? 'wait' : this.game.s.stock[a.res] >= a.n ? null : 'cost'; }
  /** Responde ao pedido de Castelo de Vide. */
  help(): TradeError | null {
    const e = this.helpError(), a = this.s.ask;
    if (e || !a) return e;
    this.game.s.stock[a.res] -= a.n;
    this.s.ask = null; this.s.helped++; this.nextAsk();
    this.befriend(this.askFriend);
    return null;
  }

  truceError(): TradeError | null { return this.s.truce > 0 || this.game.war.over ? 'truce' : this.game.war.foes.length ? 'raid' : this.game.s.stock.moeda >= this.truceCost ? null : 'cost'; }
  /** Compra uns minutos de paz a Valência de Alcântara. Cada vez custa mais. */
  makeTruce(): TradeError | null {
    const e = this.truceError();
    if (e) return e;
    this.game.s.stock.moeda -= this.truceCost;
    this.s.truces++; this.s.truce = TRADE.truce.seconds;
    return null;
  }

  private pay(cost: Partial<Stock>) { for (const r of Object.keys(cost) as Resource[]) this.game.s.stock[r] -= cost[r]!; }
  befriend(n: number) {
    const was = this.level;
    this.s.friend = Math.max(0, Math.min(100, this.s.friend + n));
    if (this.level > was) this.game.events.push({ kind: 'friend', level: this.level });
  }
  private nextAsk() { this.s.askIn = TRADE.ask.every + this.rng.next() * TRADE.ask.more; }

  step(dt: number) {
    const s = this.s, g = this.game;
    s.giftIn = Math.max(0, s.giftIn - dt);
    if (s.truce > 0 && (s.truce = Math.max(0, s.truce - dt)) === 0) g.events.push({ kind: 'truceOver' });
    const courts = g.count('paco');
    if (courts && s.friend < COURT.most) this.befriend((dt * courts) / COURT.seconds);
    // Com a vila cercada, ou os inimigos à porta, ninguém sai, e quem vem espera ao longe.
    const shut = g.war.besieged || g.havoc.ringing;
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
