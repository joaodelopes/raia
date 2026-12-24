import type { BuildingType } from '../sim/data';
import { BUILDINGS } from '../sim/data';
import { CHARTERS, PATH_BUILDING, type Charter, type CharterRules } from '../sim/charters';
import type { Game } from '../sim/game';
import { getLang, t, tk } from '../i18n';
import { button, el, icon } from './dom';
import { chip } from './door';
import type { Hud } from './hud';
import { RES_ICON, UI } from './icons';
import { CHARTER_MEDAL } from './medals';

const PATH_ICON = { comercio: RES_ICON.moeda, guerra: UI.swords, diplomacia: UI.hands };
const pct = (k: number) => `${k > 1 ? '+' : '−'}${Math.round(Math.abs(k - 1) * 100)}%`;
const times = (k: number) => `×${k.toLocaleString(getLang())}`;

/** O que um privilégio (ou uma benfeitoria) dá, em etiquetas: saem das regras, por isso batem sempre certo com o jogo. */
export function perks(c: CharterRules & { friend?: number }): HTMLElement[] {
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
  if (c.meal) add(UI.meal, t('kx_meal', { n: pct(c.meal) }));
  if (c.hire) add(UI.helm, t('kx_hire'));
  if (c.captains) add(UI.helm, t('kx_captains'));
  return out;
}

/** Os privilégios de el-rei: um cartão à esquerda enquanto houver um por escolher, e a janela com os três. */
export class Court {
  readonly card = el('button', 'door royal glass hidden');
  private key = '';

  constructor(private game: Game, private hud: Hud, private choose: (id: string) => void) { this.card.onclick = () => this.ask(); }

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
  /** Abre a janela com os três, com o jogo parado. */
  ask() {
    const era = this.game.charters.due;
    if (era === undefined) return;
    const head = el('div', 'head'), list = el('div', 'charters');
    head.append(el('h2', '', t('kTitle')), button('icon', '', () => this.hud.closeModal(), UI.close, t('close')));
    list.append(...this.game.charters.options(era).map(c => this.option(c)));
    this.hud.open('settings waits court', head, el('p', 'lead', t('kLead')), list, button('ghost', t('kLater'), () => this.hud.closeModal()));
  }
  /** Os que a vila já tem, para a janela das épocas. */
  list(): HTMLElement | null {
    const C = this.game.charters;
    if (!C.on || (!C.mine.length && C.due === undefined)) return null;
    const box = el('section', 'kmine'); box.append(el('h3', '', t('kMine')));
    for (const c of C.mine) { const row = el('div', 'krow'), text = el('div'), fx = el('span', 'fxs'); fx.append(...perks(c)); text.append(el('b', '', tk('k_' + c.id)), fx); row.append(icon(CHARTER_MEDAL[c.id], 'medal'), text); box.append(row); }
    if (C.due !== undefined) box.append(button('primary', t('kDue'), () => this.ask(), UI.crown));
    return box;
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
