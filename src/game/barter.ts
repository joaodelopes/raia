import type { Resource, Stock } from '../sim/data';
import { surplus } from '../sim/flows';
import type { Game } from '../sim/game';
import { TRADE, barter, type Trip } from '../sim/trade';
import { clock, t, tk } from '../i18n';
import { button, el, icon } from './dom';
import type { TradeAct } from './hud';
import { RES_ICON, UI } from './icons';
import { store } from '../store';

export interface BarterHooks {
  act(what: TradeAct, id?: string): void;
  cost(c: Partial<Stock>, cls?: string): HTMLElement;
  build(): void;
  pic(): HTMLElement;
}
const KEY = 'raia.troca';

/** O painel das trocas: escolhe-se o que as mulas levam e o que trazem, seja o que for. */
export class Barter {
  private give: Resource = 'cortica'; private get: Resource = 'moeda'; private picked = false;
  constructor(private game: Game, private on: BarterHooks) {
    const [a, b] = (store.get(KEY) ?? '').split('>') as Resource[];
    if (b && game.trade.goods.includes(a) && game.trade.goods.includes(b)) { this.give = a; this.get = b; this.picked = true; }
  }
  /** Quero trazer isto: o que se leva em troca é o que houver mais. */
  want(r: Resource) {
    this.get = r; this.picked = true;
    if (r === 'moeda') { const [a] = surplus(this.game, this.game.trade.goods); this.give = a === 'moeda' ? 'pao' : a; } else this.give = this.game.s.stock.moeda >= 8 ? 'moeda' : surplus(this.game, this.game.trade.goods.filter(q => q !== r))[0];
    if (this.give === this.get) this.give = r === 'moeda' ? 'cortica' : 'moeda';
  }

  /** Os três blocos do painel, e o que neles muda quatro vezes por segundo. */
  build(): { nodes: HTMLElement[]; live: (() => void)[] } {
    const g = this.game, T = g.trade, S = T.s, live: (() => void)[] = [];
    if (!this.picked) [this.give, this.get] = surplus(g, T.goods);
    // Escolher e mandar.
    const box = el('section', 'barter'), sum = el('div', 'bsum'), what = el('div', 'swap'), note = el('small', 'st'), acts = el('div', 'bacts');
    const go = button('primary', t('send'), () => { this.on.act('send', deal().id); redraw(); }, UI.arrow), again = button('ghost', t('repeat'), () => { this.on.act('repeat', deal().id); redraw(); }, UI.again), market = button('fix', tk('fix_build', { b: tk('b_mercado') }), () => this.on.build(), UI.hammer);
    const deal = () => barter(this.give, this.get);
    const picker = (label: string, mine: 'give' | 'get') => {
      const col = el('div', 'bpick'), grid = el('div', 'bgrid'), title = el('h3', '', label), name = el('b');
      title.append(' ', name);
      const all = T.goods.map(r => {
        const b = button('', '', () => {
          const other = mine === 'give' ? 'get' : 'give';
          if (this[other] === r) this[other] = this[mine]; // trocar as duas é o que se queria
          this[mine] = r; this.picked = true; store.set(KEY, `${this.give}>${this.get}`);
          redraw();
        }, RES_ICON[r], tk('r_' + r)), n = el('span');
        b.append(n); b.dataset.r = r; grid.append(b);
        return { r, b, n };
      });
      live.push(() => { name.textContent = tk('r_' + this[mine]).toLowerCase(); for (const q of all) { q.b.classList.toggle('on', this[mine] === q.r); q.n.textContent = String(Math.floor(g.s.stock[q.r])); q.b.classList.toggle('nil', g.s.stock[q.r] < 1); } });
      col.append(title, grid);
      return col;
    };
    let was = '';
    live.push(() => {
      const d = deal(), k = d.id + T.level + g.charters.mine.length;
      if (k !== was) { was = k; what.replaceChildren(this.on.cost(d.give, 'io'), icon(UI.arrow), this.on.cost(T.gain(d), 'io')); }
      const e = T.sendError(), need = d.give[this.give]!, have = Math.floor(g.s.stock[this.give]) - (this.give === 'pao' ? TRADE.keepBread : 0);
      const no = e === 'noMarket' ? t(g.count('mercado', false) ? 'needMarketDone' : 'needMarketWhy') : e === 'away' ? t('mulesAwayWhy') : g.war.besieged ? t('st_siege') : '';
      note.textContent = no || (have < need ? t('tripWait', { h: Math.max(0, have), n: need, r: tk('r_' + this.give).toLowerCase() }) : t('tripTime', { m: TRADE.seconds / 60 })); note.classList.toggle('bad', !!no);
      go.disabled = e !== null; again.disabled = e === 'noMarket'; again.classList.toggle('on', S.repeat === d.id);
      market.classList.toggle('hidden', e !== 'noMarket' || g.count('mercado', false) > 0); go.classList.toggle('hidden', !market.classList.contains('hidden'));
    });
    acts.append(market, go, again); sum.append(what, note, acts);
    box.append(picker(t('youSend'), 'give'), picker(t('youBring'), 'get'), sum);

    // As que andam por fora.
    const road = el('section', 'broad'), list = el('div', 'trips'); let trips = '';
    road.append(el('h3', '', t('onRoad')), list);
    const rows = new Map<number, () => void>();
    const row = (q: Trip) => {
      const d = T.deal(q.deal), e = el('div', 'trip'), top = el('div', 'swap'), st = el('small', 'st'), bar = el('span', 'track'), fill = el('span', 'fill'), stop = button('icon', '', () => { this.on.act('send', q.deal); redraw(); }, UI.close, t('tripCancel'));
      top.append(this.on.cost(d.give, 'io'), icon(UI.arrow), this.on.cost(q.ready ? q.get : T.gain(d), 'io')); bar.append(fill); e.append(top, stop, st, bar);
      rows.set(q.id, () => {
        const r = Object.keys(d.give)[0] as Resource, need = d.give[r]!, load = q.load[r] ?? 0;
        st.textContent = !q.ready ? t('tripLoad', { n: load, of: need }) : `${t(q.t < 0.5 ? 'going' : 'coming')} ${clock((1 - q.t) * TRADE.seconds)}`;
        fill.style.width = `${q.ready ? q.t * 100 : (100 * load) / need}%`; stop.classList.toggle('hidden', q.ready);
      });
      return e;
    };
    live.push(() => {
      const k = S.trips.map(q => `${q.id}${q.ready}`).join() + T.mules;
      if (k !== trips || !list.children.length) {
        trips = k; rows.clear();
        const free = Math.max(0, T.mules - S.trips.length);
        list.replaceChildren(...S.trips.map(row), ...(T.mules ? [el('small', 'st', free ? t('mulesFree', { n: free, of: T.mules }) : t('mulesNone', { of: T.mules }))] : [el('small', 'st', t('needMarket'))]));
      }
      for (const f of rows.values()) f();
    });

    // Castelo de Vide: a amizade, o que ela dá, e o que pedem.
    const side = el('section', 'bfriend'), top = el('div', 'top2'), text = el('div'), lv = el('small', 'lv'), bar = el('span', 'track'), fill = el('span', 'fill'), next = el('small', 'st');
    const gift = button('', '…', () => { this.on.act('gift'); redraw(); }, UI.gift);
    text.append(el('b', '', t('neighbour')), lv); top.append(this.on.pic(), text);
    bar.append(fill, ...TRADE.levels.map(n => { const i = el('i', 'tick'); i.style.left = `${n}%`; return i; }));
    side.append(top, el('p', 'what', t('friendWhat')), bar, next);
    live.push(() => {
      lv.textContent = `${tk('lv_' + T.level)} · ${Math.floor(S.friend)}`; fill.style.width = `${S.friend}%`;
      next.textContent = T.level < 3 ? t('friendNext', { n: TRADE.levels[T.level], x: tk('perk_' + (T.level + 1)) }) : tk('perk_3');
      gift.lastElementChild!.textContent = S.giftIn > 0 ? `${t('gift')} ${clock(S.giftIn)}` : t('giftOf', { n: TRADE.gift.cost.pao!, f: T.giftFriend }); gift.disabled = T.giftError() !== null;
    });
    if (S.ask) {
      const c = el('div', 'bask'), st = el('small', 'st'), help = button('fix', t('help'), () => { this.on.act('help'); redraw(); }, UI.hands), want = el('span', 'swap');
      want.append(el('b', '', t('asks')), this.on.cost({ [S.ask.res]: S.ask.n }, 'io')); c.append(want, st, help); side.append(c);
      live.push(() => { if (S.ask) st.textContent = `+${T.askFriend} ${t('friendship').toLowerCase()} · ${clock(S.ask.left)}`; help.disabled = T.helpError() !== null; });
    } else side.append(gift);
    const redraw = () => { for (const f of live) f(); };
    redraw();
    return { nodes: [box, road, side], live };
  }
}
