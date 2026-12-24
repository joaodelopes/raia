import type { Game } from '../sim/game';
import { GRIT } from '../sim/grit';
import { taskProgress, type Task } from '../sim/goals';
import { getTown, t, tk } from '../i18n';
import { challenge, type PanelHooks } from './challenge';
import { button, el, icon } from './dom';
import { UI } from './icons';

export interface MissionHooks extends PanelHooks {
  open(cls: string, ...kids: (Node | string)[]): void;
  close(): void;
  label(k: Task): string;
  /** Fazer o que uma tarefa pede (abre o sítio certo). */
  go(k: Task): void;
  path(id: string): void;
}
/** O que se pode fazer depois de a vila cair. */
export interface FallHooks { back?: { minutes: number; go(): void }; again(): void; easy?(): void; title(): void }
export const PATH_ICON = { guerra: UI.swords, comercio: UI.again, diplomacia: UI.hands, raia: UI.flag };

/** A barra da Resistência. */
export function gritBar(value: number) {
  const bar = el('span', `track gritbar${value < GRIT.low ? ' low' : ''}`), fill = el('span', 'fill');
  fill.style.width = `${value}%`; bar.append(fill);
  return bar;
}

/** O que se quer deste jogo: como se ganha, como se perde e o que aperta agora. */
export class Mission {
  /** O que está a mexer na janela aberta. */
  live: (() => void) | null = null;
  constructor(private game: Game, private on: MissionHooks) {}

  /** Como se ganha e como se perde, em duas frases (também na abertura). */
  brief(): HTMLElement {
    const g = this.game, box = el('div', 'brief'), end = g.goals[g.goals.length - 1], add = (svg: string, cls: string, title: string, text: string) => { const r = el('div', cls), q = el('div'); q.append(el('b', '', title), el('p', '', text)); r.append(icon(svg), q); box.append(r); };
    add(UI.crown, 'win', t('msWin'), t(end.finale ? 'msWinLast' : end.paths ? 'msWinShort' : 'msWinGoals', { n: g.goals.length }));
    if (g.grit.on) add(UI.heart, 'lose', t('msLose'), t('msLoseHow'));
    add(UI.swords, 'press', t('msPress'), t(g.grit.on ? 'msPressHow' : 'msPressRoom'));
    return box;
  }

  show() {
    const g = this.game, s = g.s, goal = g.goals[s.goal], head = el('div', 'head'), kids: Node[] = [];
    head.append(el('h2', '', t('msTitle', { v: getTown() })), button('icon', '', () => this.on.close(), UI.close, t('close')));
    kids.push(head);
    // Agora: o objetivo em curso e, por baixo, o ataque que aí vem.
    if (goal) {
      const now = el('section', 'msnow'), n = goal.tasks.filter(k => taskProgress(k, g) >= k.n).length, todo = goal.tasks.find(k => taskProgress(k, g) < k.n);
      now.append(el('small', '', t('goalN', { n: s.goal + 1, of: g.goals.length })), el('b', '', tk('g_' + goal.id)), el('p', '', tk('gh_' + goal.id)));
      const bar = el('span', 'track'), fill = el('span', 'fill'); fill.style.width = `${(100 * (s.goal + (goal.tasks.length ? n / goal.tasks.length : 0))) / g.goals.length}%`; bar.append(fill); now.append(bar);
      if (todo) { const b = button('fix', this.on.label(todo), () => { this.on.close(); this.on.go(todo); }, UI.arrow); now.append(b); }
      kids.push(el('h3', '', t('msNow')), now);
    }
    this.live = null;
    if (g.castile && !s.fallen) { const c = challenge(g, this.on); c.live(); this.live = c.live; c.node.addEventListener('click', e => { if ((e.target as HTMLElement).closest('.fix')) this.on.close(); }, true); kids.push(el('h3', '', t('msAttack')), c.node); }
    // Ganhar.
    const end = g.goals[g.goals.length - 1], win = el('section', 'mswin');
    win.append(el('p', '', t(end.finale ? 'msWinLast' : end.paths ? 'msWinPaths' : 'msWinGoals', { n: g.goals.length })));
    const way = (id: keyof typeof PATH_ICON, what: string, done: number) => {
      const row = el('button', 'path go'), text = el('div'), bar = el('span', 'track'), fill = el('span', 'fill');
      fill.style.width = `${100 * done}%`; bar.append(fill); text.append(el('b', '', tk('path_' + id)), el('small', '', what), bar);
      row.append(icon(PATH_ICON[id]), text); row.onclick = () => { this.on.close(); this.on.path(id); }; win.append(row);
    };
    for (const p of end.paths ?? []) way(p.id, p.tasks.map(k => `${this.on.label(k)} ${taskProgress(k, g)}/${k.n}`).join(' · '), p.tasks.reduce((n, k) => n + taskProgress(k, g) / k.n, 0) / p.tasks.length);
    // Ou acabar com a guerra de vez, sem precisar de mais nada.
    if (end.paths && g.castile) { const n = g.castile.conquered.length, of = g.castile.sites.villages.length; win.append(el('p', '', t('msWinRaia'))); way('raia', `${t('aimTitle')} ${n}/${of}`, n / of); }
    kids.push(el('h3', '', t('msWin')), win);
    // Perder.
    if (g.grit.on) {
      const lose = el('section', 'mslose'), top = el('div', 'gtop'), v = Math.ceil(g.grit.value);
      top.append(icon(UI.heart), el('b', '', t('grit')), el('b', 'n', `${v}/${GRIT.full}`)); lose.append(top, gritBar(v), el('p', '', t('msLoseHow')));
      kids.push(el('h3', '', t('msLose')), lose);
    }
    this.on.open('settings waits mission', ...kids);
  }

  /** A vila caiu: porquê, o que se aprende com isso, e por onde continuar. */
  fallen(on: FallHooks) {
    const g = this.game, s = g.s, why = s.fallen ?? 'raid', tips = el('ul', 'tips'), kids: Node[] = [];
    const list = why === 'hunger' ? ['ftBread', 'ftSeason', 'ftBuy'] : [...(g.walls.shelters(g.hall.lot) ? [] : ['ftWall']), ...(g.count('castelo') < 3 ? ['ftCastle'] : []), ...(g.castile?.held('nossa').length ? [] : ['ftPost']), 'ftTruce', 'ftSoldiers'].slice(0, 3);
    for (const k of list) tips.append(el('li', '', tk(k)));
    kids.push(icon(UI.heart, 'ic fallen'), el('h1', '', t('fallTitle', { v: getTown() })), el('p', 'lead', t(why === 'hunger' ? 'fallHunger' : 'fallRaid', { m: Math.max(1, Math.round(s.time / 60)), r: s.raidsSurvived })), el('h3', '', t('fallTips')), tips);
    if (on.back) kids.push(button('primary big', t('fallBack', { n: on.back.minutes }), on.back.go, UI.undo));
    kids.push(button(on.back ? 'ghost' : 'primary big', t('fallAgain'), on.again, UI.again), ...(on.easy ? [button('ghost', t('fallEasy'), on.easy)] : []), button('ghost', t('titleBack'), on.title, UI.home));
    this.on.open('intro fall', ...kids);
  }

  /** O que dizer quando se perde Resistência. */
  static loss(n: number, left: number) { return t('gritLoss', { n, m: left }); }
}
