import { CAPTAIN, LEADERS, heads, type Band, type Leader } from '../sim/bands';
import { CORPS, type Corps, type Mix } from '../sim/corps';
import type { Game } from '../sim/game';
import { clock, t, tk } from '../i18n';
import { button, el, icon } from './dom';
import type { HudCallbacks, OrderAct } from './hud';
import { CORPS_ICON, RES_ICON, UI } from './icons';
import { LEADER_MEDAL } from './medals';

/** O nome de uma tropa destacada: o do capitão; sem ele, o do tipo que está de posto ou «soldados soltos». */
export const bandName = (b?: Band, era = 0) => (b?.who ? tk('cap_' + b.who) : b?.stand ? tk(`co_${b.stand}_${era}`) : t('bandLoose'));
/** O jeito de um capitão, com o número que está nas regras. */
export const trait = (l: Leader) => tk('capx_' + l.id, { n: `${Math.round((l.pace ? l.pace - 1 : l.firm ?? l.dash ?? 0) * 100)}%` });
/** Um botão de ordem: o que é, o que faz e, se houver contra quem, as hipóteses. */
export type OrderRow = (o: { name: string; note: string; svg: string; go(): void; off?: string | null; on?: boolean; odds?(): { force: number; foe: number } | null }) => HTMLElement;

/** Os capitães no painel da tropa: os retratos em cima, e o cartão do que se escolheu. */
export class Captains {
  /** De quem é o painel: 0 a guarnição, um número a companhia, `mais` a lista de quem se pode contratar. */
  who: number | 'mais' = 0;
  constructor(private game: Game, private cb: HudCallbacks, private redo: () => void) {}

  private get band(): Band | undefined { return typeof this.who === 'number' ? this.game.bands.of(this.who) : undefined; }
  /** Os que têm retrato: os capitães e os soldados soltos que andam lá fora. Os de posto no mesmo sítio têm um só, que os novos vão lá ter um a um. */
  private get shown() {
    const all = this.game.bands.list.filter(b => b.who || b.out), first = (b: Band) => all.filter(q => q.stand === b.stand).reduce((x, y) => (heads(y.men) > heads(x.men) ? y : x));
    return all.filter(b => !b.stand || first(b) === b || this.game.war.fighting(b.id));
  }
  private get hiring() { const B = this.game.bands, e = B.hireError(); return e !== 'limit' && e !== 'barracks'; }
  /** Há mais alguma coisa para ver além da guarnição? */
  private get any() { return this.shown.length > 0 || this.hiring || this.who === 'mais'; }

  /** Muda quando o painel tem de se voltar a fazer. */
  get key() {
    if (this.who !== 0 && this.who !== 'mais' && !this.band) this.who = 0; // juntaram-se à guarnição
    const B = this.game.bands, b = this.band, { war } = this.game;
    return [this.who, this.hiring, B.hireError(), this.shown.map(q => [q.id, q.out, !!q.rest, !!war.fighting(q.id)].join('.')), b && [b.size, b.prefer, this.state(b), B.orderError(b.id, 'hold'), B.orderError(b.id, 'attack')].join('.')].join('/');
  }
  see(who: number | 'mais') { this.who = who; this.redo(); }

  /** A fila de retratos (nada, enquanto só houver a guarnição). */
  tabs(live: (() => void)[]): HTMLElement | null {
    if (!this.any) return null;
    const { game: g } = this, row = el('nav', 'heads'), add = (who: number | 'mais', pic: string, name: string, n?: () => string) => {
      const b = button(this.who === who ? 'on' : '', '', () => this.see(who), LEADER_MEDAL[pic], name), num = el('b');
      b.dataset.who = String(who);
      if (n) { b.append(num); live.push(() => { num.textContent = n(); }); }
      row.append(b);
      return b;
    };
    add(0, 'vila', t('bandTown'), () => String(Math.floor(g.s.soldiers)));
    for (const q of this.shown) {
      const b = add(q.id, q.who ?? 'soltos', bandName(q, g.era), () => (q.out ? String(heads(q.men)) : q.rest ? '…' : ''));
      b.classList.toggle('out', q.out); b.classList.toggle('fight', !!g.war.fighting(q.id));
    }
    if (this.hiring || this.who === 'mais') add('mais', 'mais', t('bandHire'));
    return row;
  }

  private state(b: Band): string {
    const { war } = this.game;
    if (b.rest) return 'rest';
    if (!b.out) return 'home';
    if (war.fighting(b.id)) return 'fight';
    return !b.orders ? 'back' : b.orders.mode === 'attack' ? 'attack' : Math.hypot(b.x - b.orders.x, b.z - b.orders.z) < 8 ? 'hold' : 'going';
  }
  private stateText(b: Band) { const s = this.state(b); return s === 'rest' ? t('bandRest', { t: clock(b.rest!) }) : s === 'home' ? t('bandHome') : s === 'back' ? t('bandBack') : tk('now_' + s); }

  /** Quantos leva e de que tipo os prefere. */
  private pick(b: Band, corps: (m: Mix) => HTMLElement, live: (() => void)[]) {
    const B = this.game.bands, box = el('div', 'drill muster'), step = el('div', 'stepper'), n = el('b'), seg = el('div', 'corps pick four'), who = el('div');
    const move = (k: number) => { this.cb.onBand(b.id, { size: b.size + k }); };
    const less = button('icon', '', () => move(-1), UI.minus), more = button('icon', '', () => move(1), UI.plus);
    step.append(el('span', '', t('bandMen')), less, n, more);
    for (const k of [undefined, ...CORPS] as (Corps | undefined)[]) {
      const e = button(k === b.prefer ? 'on' : '', '', () => this.cb.onBand(b.id, { prefer: k ?? null }), k ? CORPS_ICON[k] : RES_ICON.soldado);
      e.append(el('span', '', k ? tk(`co_${k}_${this.game.era}`) : t('bandAny'))); seg.append(e);
    }
    let was = '';
    live.push(() => {
      n.textContent = String(b.size); less.disabled = b.size <= 1; more.disabled = b.size >= B.most;
      const m = B.pick(b), k = JSON.stringify(m); if (k !== was) { was = k; who.replaceChildren(corps(m)); }
    });
    box.append(step, seg, who);
    return box;
  }

  /** O painel de quem se escolheu; a guarnição tem o dela no hud. */
  panel(row: OrderRow, corps: (m: Mix) => HTMLElement, live: (() => void)[], close: HTMLElement): HTMLElement[] {
    const { game: g, band: b } = this, B = g.bands, head = el('div', 'head'), text = el('div'), sub = el('small');
    if (!b) {
      // Quem se pode contratar, com o que cada um faz melhor.
      text.append(el('h3', '', t('bandHire')), sub); sub.textContent = t('bandHireNote'); head.append(text, close);
      const e = B.hireError(), cost = B.cost.moeda!, list = B.free.map(l => {
        const o = row({ name: tk('cap_' + l.id), note: trait(l), svg: LEADER_MEDAL[l.id], go: () => { this.cb.onHire(l.id); const q = B.captains.find(k => k.who === l.id); if (q) this.see(q.id); }, off: e ? tk('hr_' + e) : null });
        const price = el('span', 'price'); price.append(icon(RES_ICON.moeda), el('b', '', String(cost))); o.classList.add('hire'); o.append(price);
        return o;
      });
      return [head, ...(e === 'limit' ? [] : list), ...(B.limit < LEADERS.length ? [el('small', 'dim', t('bandMore', { n: CAPTAIN.most }))] : [])];
    }
    const lead = B.leader(b), out = b.out, fight = !!g.war.fighting(b.id), cap = b.who ?? 'soltos';
    text.append(el('h3', '', bandName(b, g.era)), sub); head.append(icon(LEADER_MEDAL[cap], 'medal'), text, close);
    live.push(() => { sub.textContent = this.stateText(b); });
    const kids: HTMLElement[] = [head];
    if (lead) kids.push(el('small', 'trait', trait(lead)));
    if (out) { const men = el('div'); let was = ''; live.push(() => { const k = JSON.stringify(b.men); if (k !== was) { was = k; men.replaceChildren(corps(b.men)); } }); kids.push(men); }
    else kids.push(this.pick(b, corps, live));
    const send = (what: OrderAct) => () => this.cb.onOrder(what, b.id), why = (e: string | null) => (e ? tk('oe_' + e) : null), eh = B.orderError(b.id, 'hold'), ea = B.orderError(b.id, 'attack');
    if (!fight) kids.push(row({ name: t('bandWait'), note: t('bandWaitNote'), svg: UI.flag, go: send('hold'), off: why(eh), on: false }), row({ name: t('bandGo'), note: t('bandGoNote'), svg: UI.swords, go: send('attack'), off: why(ea), odds: () => g.war.assess(b.id) }));
    if (out && (fight || b.orders)) kids.push(row({ name: t(fight ? 'bandQuit' : 'bandReturn'), note: t(fight ? 'bandQuitNote' : 'bandReturnNote'), svg: UI.back, go: send('back') }));
    return kids;
  }
}
