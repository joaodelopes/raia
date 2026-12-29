import { BUILDINGS, type BuildingType, type Resource } from '../sim/data';
import { stuck } from '../sim/advice';
import { chain, eaten, made, more, used, users } from '../sim/flows';
import type { Game } from '../sim/game';
import { getLang, t, tk } from '../i18n';
import type { PanelHooks } from './challenge';
import { button, el, icon } from './dom';
import { RES_ICON, UI } from './icons';

export interface GoodsHooks extends PanelHooks {
  open(cls: string, ...kids: (Node | string)[]): void;
  close(): void;
  /** Abre as trocas já com este bem escolhido. */
  buy(r: Resource): void;
  pic(type: BuildingType): HTMLElement;
}
const num = (v: number) => (Math.round(v * 10) / 10).toLocaleString(getLang());

/** A folha de um recurso: o que é, como se faz, o que falta para haver mais, e quem o gasta. */
export class Goods {
  constructor(private game: Game, private on: GoodsHooks) {}

  show(r: Resource) {
    const g = this.game, head = el('div', 'head'), name = el('div', 'pname'), making = made(g, r), using = used(g, r), kids: Node[] = [];
    name.append(icon(RES_ICON[r], 'ic big'), el('h2', '', tk('r_' + r)), el('b', 'have', t('inStore', { n: Math.floor(g.s.stock[r]) })));
    head.append(name, button('icon', '', () => this.on.close(), UI.close, t('close')));
    kids.push(head, el('p', 'lead', tk('rs_' + r)));

    // Como se faz: a cadeia, do primeiro edifício ao último.
    const list = el('ol', 'chain');
    for (const type of chain(r)) {
      const def = BUILDINGS[type], all = g.s.buildings.filter(b => b.type === type), stops = all.map(b => stuck(g, b)), on = stops.filter(q => !q).length, li = el('li', !all.length ? 'none' : on ? 'on' : 'off'), text = el('div'), go = el('span', 'io');
      if (def.inputs) go.append(this.on.cost(def.inputs, 'io'), icon(UI.arrow)); go.append(this.on.cost(def.outputs!, 'io'));
      const why = stops.find(q => q);
      text.append(el('b', '', tk('b_' + type)), el('small', '', !all.length ? t('chainNone') : on === all.length ? t(on > 1 ? 'chainAll' : 'chainOne', { n: on }) : on ? t('chainSome', { n: on, of: all.length }) : why ? this.on.reason(why) : t('chainStop')));
      li.append(this.on.pic(type), text, go); list.append(li);
    }
    kids.push(el('h3', '', t(chain(r).length > 1 ? 'chainHow' : 'chainHow1')), list);

    const flow = el('div', 'flows'), add = (cls: string, k: number, label: string) => { const c = el('div', cls); c.append(el('b', '', `${cls === 'out' ? '−' : '+'}${num(k)}`), el('small', '', label)); flow.append(c); };
    add('in', making, t('perMin')); add('out', using, r === 'pao' ? t('perMinEat', { n: num(eaten(g)) }) : t('perMinUse'));
    kids.push(flow);

    // Como ter mais: um só passo, com o botão que o faz.
    const how = more(g, r), box = el('div', 'howmore'), full = g.plenty(chain(r).at(-1)!);
    box.append(el('b', '', t('moreOf', { r: tk('r_' + r).toLowerCase() })), el('p', '', full ? t('moreFull') : this.on.reason(how)));
    if (how.fix && !full) { const b = this.on.fix(how.fix); b.addEventListener('click', () => this.on.close(), true); box.append(b); }
    box.append(button('fix alt', t('moreBuy'), () => { this.on.close(); this.on.buy(r); }, UI.again));
    kids.push(box);

    const eat = users(r).filter(q => (BUILDINGS[q].era ?? 0) <= g.era && (!BUILDINGS[q].charter || g.count(q, false)));
    if (eat.length || r === 'pao' || r === 'moeda') kids.push(el('p', 'hint', t('usedBy', { l: [...(r === 'pao' ? [t('usedPeople')] : []), ...eat.map(q => tk('b_' + q)), ...(r === 'madeira' || r === 'pedra' ? [t('usedWorks')] : [])].join(', ') })));
    this.on.open('settings waits goods', ...kids);
  }
}
