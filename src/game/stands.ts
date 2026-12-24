import type { Band } from '../sim/bands';
import { CORPS, type Corps } from '../sim/corps';
import type { Game } from '../sim/game';
import { t, tk } from '../i18n';
import { button, el, icon } from './dom';
import { CORPS_ICON, RES_ICON, UI } from './icons';

/** Quem se manda: um tipo de tropa, ou toda a gente. */
export type Force = Corps | 'todos';
/** Mandar para um sítio (ou contra eles), chamar de volta, ou ir ver. */
export type StandAct = 'move' | 'back' | 'see';

/** Os tipos de tropa que há nesta escolha. */
export const kindsOf = (g: Game, k: Force): Corps[] => (k === 'todos' ? CORPS.filter(q => g.enlisted(q) > 0) : [k]);
const plain = (g: Game, k: Corps) => tk(`co_${k}_${g.era}`);
/** «Os lanceiros», «Toda a tropa»: quem vai, no começo de uma frase. */
export const forceName = (g: Game, k: Force) => (k === 'todos' ? t('sdAll') : t('sdThe', { c: plain(g, k).toLowerCase() }));
/** O nome de quem anda lá fora: o do tipo, se forem todos do mesmo. */
export const bandName = (b: Band, era = 0) => { const l = CORPS.filter(k => b.men[k]); return l.length === 1 ? tk(`co_${l[0]}_${era}`) : t('bandLoose'); };

/** Há quem chamar de volta: gente fora da vila, ou um sítio marcado. */
const astray = (g: Game, k: Force) => kindsOf(g, k).some(q => g.bands.standOf(q) || g.bands.count(q));
/** Muda quando muda o que esta linha diz. */
export const standKey = (g: Game, k: Force) => [k, standText(g, k), kindsOf(g, k).reduce((n, q) => n + g.enlisted(q), 0), astray(g, k)].join('/');

/** O que esta tropa está a fazer, em poucas palavras. */
export function standText(g: Game, k: Force): string {
  const out = g.bands.list.filter(b => kindsOf(g, k).some(q => b.men[q])), n = kindsOf(g, k).reduce((m, q) => m + g.bands.count(q), 0);
  if (out.some(b => g.war.fighting(b.id))) return t('sdFight');
  if (out.some(b => b.orders?.mode === 'attack')) return t('sdAttack');
  if (k === 'todos') return n ? t('sdSplit', { a: g.s.soldiers, b: n }) : t('sdHome');
  const at = g.bands.standOf(k), b = g.camps(k)[0] ?? g.camps()[0];
  return !at ? tk('sdAt_' + (b?.type ?? 'camara')) : t(g.bands.inTown(at) ? 'sdTown' : 'sdOut');
}

/** Uma linha por tropa: quantos são, o que fazem, e os botões para os ver, chamar e mandar. `full`: no painel do edifício, com texto em todos os botões. */
export function standRow(g: Game, k: Force, act: (k: Force, what: StandAct) => void, full = false): HTMLElement {
  const row = el('div', `stand${full ? ' full' : ''}`), text = el('div'), acts = el('span', 'sacts');
  const n = kindsOf(g, k).reduce((m, q) => m + g.enlisted(q), 0), name = el('b', '', full ? t('sdNow') : k === 'todos' ? t('sdAll') : plain(g, k));
  if (!full) name.append(' ', el('i', '', String(n)));
  text.append(name, el('small', '', standText(g, k)));
  const add = (what: StandAct, svg: string, wide: boolean) => { const b = button(wide ? (what === 'move' ? 'primary' : 'ghost') : 'icon', wide ? tk('sds_' + what) : '', () => act(k, what), svg, tk('sd_' + what)); b.dataset.stand = `${k}.${what}`; acts.append(b); };
  if (astray(g, k)) add('back', UI.back, full);
  if (k !== 'todos') add('see', UI.eye, full);
  add('move', UI.flag, true);
  row.append(...(full ? [] : [icon(k === 'todos' ? RES_ICON.soldado : CORPS_ICON[k])]), text, acts); row.dataset.corps = k;
  return row;
}
