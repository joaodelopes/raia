import { CAMPS } from '../sim/data';
import type { Corps } from '../sim/corps';
import type { Game } from '../sim/game';
import { t, tk } from '../i18n';
import { button, el, icon } from './dom';
import { CORPS_ICON, UI } from './icons';

/** Mandar um tipo de tropa para outro sítio, chamá-la de volta, ou ir vê-la. */
export type StandAct = 'move' | 'back' | 'see';

/** Muda quando muda o sítio onde este tipo espera, ou quantos lá estão. */
export const standKey = (g: Game, k: Corps) => { const at = g.bands.standOf(k); return `${k}${at ? `${at.x.toFixed()},${at.z.toFixed()},${g.bands.inTown(at)}` : ''}/${g.bands.standing(k)}/${g.camps(k)[0]?.type}`; };

/** Onde está este tipo de tropa, em palavras. */
export function standText(g: Game, k: Corps): string {
  const at = g.bands.standOf(k), b = g.camps(k)[0] ?? g.camps()[0];
  return !at ? tk('sdAt_' + (b?.type ?? 'camara')) : t(g.bands.inTown(at) ? 'sdTown' : 'sdOut');
}

/** Uma linha com o sítio onde este tipo espera e os botões para o mudar. `full`: os botões levam texto além do ícone. */
export function standRow(g: Game, k: Corps, name: string, act: (k: Corps, what: StandAct) => void, full = false): HTMLElement {
  const row = el('div', `stand${full ? ' full' : ''}`), text = el('div'), acts = el('span', 'sacts'), at = g.bands.standOf(k);
  text.append(el('b', '', name), el('small', '', standText(g, k)));
  const add = (what: StandAct, svg: string) => { const b = button(full ? 'ghost' : 'icon', full ? tk('sds_' + what) : '', () => act(k, what), svg, tk('sd_' + what)); b.dataset.stand = `${k}.${what}`; acts.append(b); };
  if (at) add('back', UI.back);
  add('see', UI.eye); add('move', UI.flag);
  row.append(...(full ? [] : [icon(CORPS_ICON[k])]), text, acts); row.dataset.corps = k;
  return row;
}
/** O edifício onde se treina este tipo, ou o que falta construir. */
export const campOf = (g: Game, k: Corps) => g.camps(k)[0]?.type ?? (k === 'cavalo' && g.charters.has('guerra') ? 'comenda' : CAMPS[k]);
