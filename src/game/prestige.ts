import { STEPS, type Boon } from '../sim/pride';
import type { Game } from '../sim/game';
import { getLang, t, tk } from '../i18n';
import { perks } from './court';
import { button, el, icon } from './dom';
import { chip } from './door';
import type { Hud } from './hud';
import { UI } from './icons';
import { BOON_MEDAL } from './medals';

/** O prestígio da vila: o cartão à esquerda quando há uma benfeitoria por escolher, a etiqueta do menu e a janela. */
export class Prestige {
  readonly card = el('button', 'door fame glass hidden');
  private key = '';

  constructor(private game: Game, private hud: Hud, private choose: (id: string) => void) { this.card.onclick = () => this.show(); }

  /** O próximo degrau (ou nada, se já se chegou ao último). */
  private get ahead(): number | undefined { return STEPS[this.game.pride.level]; }
  /** O caminho todo, com um risco em cada degrau. */
  private track() {
    const p = this.game.pride, top = STEPS[STEPS.length - 1], bar = el('span', 'track'), fill = el('span', 'fill');
    fill.style.width = `${Math.min(100, (100 * p.value) / top)}%`;
    bar.append(fill, ...STEPS.slice(0, -1).map(n => { const i = el('i', p.value >= n ? 'tick on' : 'tick'); i.style.left = `${(100 * n) / top}%`; return i; }));
    return bar;
  }
  /** O cartão que abre o separador dos enfeites: quanto há, quanto falta, e a porta para a janela. */
  deal() {
    const box = el('div', 'deal fame'), top = el('div', 'top2'), n = el('b', 'n'), bar = el('div'), next = el('small', 'st'), go = button('', t('hSee'), () => this.show(), UI.laurel);
    top.append(el('b', '', t('prideTitle')), n); box.append(top, bar, next, go);
    let key = '';
    return { box, live: () => {
      const p = this.game.pride, k = [p.value, p.due].join();
      if (k === key) return;
      key = k; n.textContent = String(p.value); bar.replaceChildren(this.track());
      next.textContent = p.due ? t('prideDue') : this.ahead ? t('prideNext', { n: this.ahead }) : t('prideTop'); go.classList.toggle('primary', p.due);
    } };
  }

  private option(b: Boon, can: boolean) {
    const box = el('section', can ? 'boon' : 'boon shut'), text = el('div'), fx = el('span', 'fxs');
    fx.append(...perks(b)); text.append(el('h3', '', tk('bo_' + b.id)), fx, el('small', '', tk('boh_' + b.id)));
    box.append(icon(BOON_MEDAL[b.id], 'medal'), text);
    if (can) {
      // O primeiro toque pergunta, o segundo fica para sempre.
      let sure = false;
      const go = button('primary', t('kPick'), () => {
        if (sure) { this.hud.closeModal(); this.choose(b.id); return; }
        sure = true; go.lastElementChild!.textContent = t('kSure'); go.classList.add('armed');
        setTimeout(() => { sure = false; go.lastElementChild!.textContent = t('kPick'); go.classList.remove('armed'); }, 4000);
      }, UI.laurel);
      box.append(go);
    }
    return box;
  }
  /** A janela: quanto prestígio há e de onde vem, as benfeitorias da vila e as que se podem escolher. */
  show() {
    const p = this.game.pride, { due, mine, options } = p, head = el('div', 'head'), sum = el('div', 'fsum'), from = el('span', 'fxs'), grid = el('div', 'boons');
    head.append(el('h2', '', t('prideTitle')), button('icon', '', () => this.hud.closeModal(), UI.close, t('close')));
    const words = el('div'); words.append(el('b', 'n', String(p.value)), el('small', '', this.ahead ? t('prideNext', { n: this.ahead }) : t('prideTop')));
    sum.append(icon(UI.laurel, 'ic star'), words, this.track());
    from.append(...p.parts.map(q => { const name = q.id === 'solar' || q.id === 'cerca' ? tk('pr_' + q.id) : tk('b_' + q.id); return chip(UI.laurel, `+${q.worth} ${name}${q.n > 1 ? ` ×${q.n}` : ''}`, q.worth > 0 || undefined); }));
    grid.append(...options.map(b => this.option(b, due)));
    const have = el('section', 'kmine'); have.append(el('h3', '', t('prideMine')));
    for (const b of mine) { const row = el('div', 'krow'), text = el('div'), fx = el('span', 'fxs'); fx.append(...perks(b)); text.append(el('b', '', tk('bo_' + b.id)), fx); row.append(icon(BOON_MEDAL[b.id], 'medal'), text); have.append(row); }
    const origin = el('section', 'ffrom'); origin.append(el('h3', '', t('prideFrom')), p.parts.length ? from : el('small', 'dim', t('prideNone')));
    const list = options.length ? [el('h3', '', t(due ? 'prideDue' : 'prideAhead')), grid] : [];
    this.hud.open(`settings waits prestige${due ? ' due' : ''}`, head, sum, el('p', 'lead', t('prideLead')), ...(due ? [...list, origin, ...(mine.length ? [have] : [])] : [origin, ...(mine.length ? [have] : []), ...list]));
  }

  news(id: string) { return t('ev_boon', { k: tk('bo_' + id) }); }

  update() {
    const { due, mine } = this.game.pride, key = due ? getLang() + mine.length : '';
    if (key === this.key) return;
    this.key = key; this.card.classList.toggle('hidden', !due);
    if (!due) return;
    const text = el('span', 'words'); text.append(el('small', '', t('prideDueNote')), el('b', '', t('prideDue')));
    this.card.replaceChildren(icon(UI.laurel, 'medal'), text, el('span', 'go', t('hSee')));
  }
}
