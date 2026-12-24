import type { BuildingType } from '../sim/data';
import { BUILDINGS } from '../sim/data';
import { CHARTERS, PATH_BUILDING, type Charter, type CharterRules } from '../sim/charters';
import type { Game } from '../sim/game';
import { STEPS } from '../sim/pride';
import { getLang, t, tk } from '../i18n';
import { button, el, icon } from './dom';
import { chip } from './door';
import type { Hud } from './hud';
import { RES_ICON, UI } from './icons';
import { CHARTER_MEDAL } from './medals';

const PATH_ICON = { comercio: RES_ICON.moeda, guerra: UI.swords, diplomacia: UI.hands };
const pct = (k: number) => `${k > 1 ? '+' : '−'}${Math.round(Math.abs(k - 1) * 100)}%`;
const times = (k: number) => `×${k.toLocaleString(getLang())}`;

/** O que um privilégio dá, em etiquetas: saem das regras, por isso batem sempre certo com o jogo. */
export function perks(c: CharterRules): HTMLElement[] {
  const out: HTMLElement[] = [], add = (svg: string, text: string) => out.push(chip(svg, text, true));
  if (c.mules) add(UI.again, t('kx_mules'));
  if (c.gain) add(RES_ICON.moeda, t('kx_gain', { n: pct(c.gain) }));
  if (c.toll) add(UI.flag, t('kx_toll', { n: times(c.toll) }));
  for (const [type, k] of Object.entries(c.work ?? {}) as [BuildingType, number][]) add(UI.hammer, t('sx_work', { b: tk('b_' + type), n: pct(k) }));
  if (c.paid) add(RES_ICON.moeda, t('kx_paid'));
  if (c.train) add(UI.time, t('kx_train', { n: `${Math.round((c.train - 1) * 100)}%` }));
  if (c.riders) add(RES_ICON.soldado, t('kx_riders', { n: c.riders }));
  if (c.militia) add(UI.people, t('kx_militia', { n: c.militia }));
  if (c.walls) add(UI.wall, t('kx_walls'));
  if (c.rampart) add(UI.shield, t('kx_rampart', { n: `+${c.rampart}` }));
  if (c.guns) add(RES_ICON.canhao, t('kx_guns', { n: `+${c.guns}` }));
  if (c.friend) add(UI.hands, t('kx_friend', { n: `+${c.friend}` }));
  if (c.gift) add(UI.gift, t('kx_gift', { n: pct(c.gift) }));
  if (c.truce) add(UI.flag, t('kx_truce'));
  if (c.threat) add(UI.swords, t('sx_threat', { n: pct(c.threat) }));
  if (c.growth) add(UI.people, t('sx_growth', { n: pct(1 / c.growth) }));
  if (c.allies) add(RES_ICON.soldado, t('kx_allies', { n: c.allies }));
  if (c.carry) add(UI.people, t('kx_carry', { n: pct(c.carry) }));
  if (c.build) add(UI.hammer, t('kx_build', { n: pct(c.build) }));
  if (c.bread) add(RES_ICON.pao, t('kx_bread', { n: pct(c.bread) }));
  if (c.upgrade) add(UI.up, t('kx_upgrade', { n: pct(c.upgrade) }));
  return out;
}

/**
 * O prestígio da vila e os privilégios que el-rei concede por ele: um cartão à esquerda enquanto houver um por escolher,
 * a etiqueta do menu de construir e a janela, com o que falta para o próximo.
 */
export class Court {
  readonly card = el('button', 'door royal glass hidden');
  private key = '';

  constructor(private game: Game, private hud: Hud, private choose: (id: string) => void) { this.card.onclick = () => this.ask(); }

  /** O próximo degrau (ou nada, se já não há mais privilégios para esta época). */
  private get ahead(): number | undefined { return this.game.charters.set === undefined ? undefined : STEPS[this.game.pride.level]; }
  /** O caminho todo, com um risco em cada degrau. */
  private track() {
    const p = this.game.pride, top = STEPS[STEPS.length - 1], bar = el('span', 'track'), fill = el('span', 'fill');
    fill.style.width = `${Math.min(100, (100 * p.value) / top)}%`;
    bar.append(fill, ...STEPS.slice(0, -1).map(n => { const i = el('i', p.value >= n ? 'tick on' : 'tick'); i.style.left = `${(100 * n) / top}%`; return i; }));
    return bar;
  }
  private get next() { return this.game.charters.due !== undefined ? t('kDue') : this.ahead ? t('prideNext', { n: this.ahead }) : t('prideTop'); }
  /** A etiqueta no separador dos enfeites: quanto prestígio há, quanto falta, e a porta para a janela. */
  deal() {
    const box = el('div', 'deal fame'), top = el('div', 'top2'), n = el('b', 'n'), bar = el('div'), next = el('small', 'st'), go = button('', t('hSee'), () => this.ask(), UI.laurel);
    top.append(el('b', '', t('pride')), n); box.append(top, bar, next, go);
    let key = '';
    return { box, live: () => {
      const { value } = this.game.pride, { due } = this.game.charters, k = [value, due].join();
      if (k === key) return;
      key = k; n.textContent = String(value); bar.replaceChildren(this.track());
      next.textContent = this.next; go.classList.toggle('primary', due !== undefined);
    } };
  }

  /** O edifício que este privilégio abre, se ainda não o houver. */
  private opens(c: Charter) { const b = PATH_BUILDING[c.path]; return this.game.charters.has(c.path) ? null : b; }
  private option(c: Charter) {
    const box = el('section', `charter ${c.path}`), top = el('div', 'ktop'), name = el('div'), fx = el('span', 'fxs'), type = this.opens(c);
    const path = el('small', 'kpath'); path.append(icon(PATH_ICON[c.path]), t(`kPath_${c.path}`));
    name.append(path, el('h3', '', tk('k_' + c.id))); top.append(icon(CHARTER_MEDAL[c.id], 'medal'), name);
    fx.append(...perks(c)); box.append(top, el('p', '', tk('kh_' + c.id)), fx);
    if (type) {
      const row = el('div', 'kopens'), pic = el('img'), text = el('div');
      pic.src = `${import.meta.env.BASE_URL}ui/${type}.webp`; pic.alt = ''; text.append(el('small', '', t('kOpens')), el('b', '', tk('b_' + type)), el('span', '', tk('d_' + type)));
      row.append(pic, text); box.append(row);
    }
    // O primeiro toque pergunta, o segundo assina.
    let sure = false;
    const go = button('primary', t('kPick'), () => {
      if (sure) { this.hud.closeModal(); this.choose(c.id); return; }
      sure = true; go.lastElementChild!.textContent = t('kSure'); go.classList.add('armed');
      setTimeout(() => { sure = false; go.lastElementChild!.textContent = t('kPick'); go.classList.remove('armed'); }, 4000);
    }, UI.crown);
    box.append(go);
    return box;
  }
  /** A janela, com o jogo parado: quanto prestígio há e de onde vem, os três por escolher e os que a vila já tem. */
  ask() {
    const { pride: p, charters: C } = this.game, { due } = C, head = el('div', 'head'), sum = el('div', 'fsum'), words = el('div'), from = el('span', 'fxs'), origin = el('section', 'ffrom'), mine = el('section', 'kmine');
    head.append(el('h2', '', t('prideTitle')), button('icon', '', () => this.hud.closeModal(), UI.close, t('close')));
    words.append(el('b', 'n', String(p.value)), el('small', '', due === undefined ? this.next : t('pride'))); sum.append(icon(UI.laurel, 'ic star'), words, this.track());
    from.append(...p.parts.map(q => { const name = q.id === 'solar' || q.id === 'cerca' ? tk('pr_' + q.id) : tk('b_' + q.id); return chip(UI.laurel, `+${q.worth} ${name}${q.n > 1 ? ` ×${q.n}` : ''}`, q.worth > 0 || undefined); }));
    origin.append(el('h3', '', t('prideFrom')), p.parts.length ? from : el('small', 'dim', t('prideNone')));
    mine.append(el('h3', '', t('kMine')));
    for (const c of C.mine) { const row = el('div', 'krow'), text = el('div'), fx = el('span', 'fxs'); fx.append(...perks(c)); text.append(el('b', '', tk('k_' + c.id)), fx); row.append(icon(CHARTER_MEDAL[c.id], 'medal'), text); mine.append(row); }
    const pick: HTMLElement[] = [];
    if (due !== undefined) { const list = el('div', 'charters'); list.append(...C.options(due).map(c => this.option(c))); pick.push(el('h3', '', t('kLead')), list); }
    this.hud.open(`settings waits court${due === undefined ? ' calm' : ''}`, head, sum, ...(due === undefined ? [el('p', 'lead', t('prideLead'))] : pick), origin, ...(C.mine.length ? [mine] : []));
  }
  /** O que acabou de se ganhar, para o aviso. */
  news(id: string) {
    const c = CHARTERS.find(q => q.id === id)!, b = PATH_BUILDING[c.path], first = this.game.charters.mine.filter(q => q.path === c.path).length === 1;
    return first && BUILDINGS[b] ? t('ev_charterB', { k: tk('k_' + id), b: tk('b_' + b) }) : t('ev_charter', { k: tk('k_' + id) });
  }

  update() {
    const due = this.game.charters.quiet ? undefined : this.game.charters.due, key = due === undefined ? '' : due + getLang();
    if (key === this.key) return;
    this.key = key; this.card.classList.toggle('hidden', due === undefined);
    if (due === undefined) return;
    const text = el('span', 'words'); text.append(el('small', '', t('kDueNote')), el('b', '', t('kDue')));
    this.card.replaceChildren(icon(UI.crown, 'medal'), text, el('span', 'go', t('hSee')));
  }
}
