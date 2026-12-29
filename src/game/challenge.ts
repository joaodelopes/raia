import type { Stock } from '../sim/data';
import { stronger, type Cause, type Fix } from '../sim/advice';
import type { Game } from '../sim/game';
import { RAIA } from '../sim/castile';
import { clock, place, t, tk } from '../i18n';
import { el, icon } from './dom';
import { UI } from './icons';

/** O que os painéis precisam de pedir ao resto da interface. */
export interface PanelHooks {
  fix(f: Fix, cls?: string): HTMLElement;
  reason(c: Cause): string;
  cost(c: Partial<Stock>, cls?: string): HTMLElement;
  /** Refaz os números e os painéis à vista. */
  update(): void;
}

/** Quem ganha, em palavras: 0 (não aguenta) a 4 (aguenta bem). */
export const verdict = (g: Game, defence: number, foe: number) => { const k = g.war.chance(defence, foe); return k < 0.15 ? 0 : k < 0.45 ? 1 : k < 0.7 ? 2 : k < 0.95 ? 3 : 4; };

/** Eles contra nós, lado a lado: dois números e uma barra. */
export function versus(foe: number, us: number, k: number) {
  const box = el('div', `versus v${k}`), a = el('span', 'foe'), b = el('span', 'us'), bar = el('i', 'tug'), fill = el('span');
  a.append(el('b', '', String(Math.round(foe))), el('small', '', t('vsThem'))); b.append(el('b', '', String(Math.floor(us))), el('small', '', t('vsUs')));
  fill.style.width = `${(100 * us) / Math.max(1, us + foe)}%`; bar.append(fill); box.append(b, bar, a);
  return box;
}

/** O desafio de agora: quando é o próximo ataque, com que força, e se a vila o aguenta. `asks`: está a dizer como ficar mais forte. */
export function challenge(g: Game, on: PanelHooks): { node: HTMLElement; live(): void; asks(): boolean } {
  let asking = false;
  const node = el('section', 'chal'), body = el('div', 'chbody'), title = el('b'), left = el('b', 'n'), head = el('div', 'chtop'); let key = '';
  head.append(icon(UI.swords), title, left); node.append(head, body);
  return { node, asks: () => asking, live: () => {
    const { war, castile: C } = g, s = g.s, raid = war.foes.find(r => !r.from), hit = C?.assault, next = war.next, truce = s.trade.truce;
    if (war.over) { asking = false; if (key !== 'paz') { key = 'paz'; node.dataset.k = '4'; title.textContent = t('peaceNow'); left.textContent = ''; body.replaceChildren(el('p', '', t('peaceWhy'))); } return; }
    const now = !!raid || !!hit, foe = raid ? raid.strength : hit ? hit.band.men : next.strength, post = raid ? undefined : hit ? hit.band.post : next.post;
    const us = post ? C!.defence(C!.post(post)) : war.defence, k = verdict(g, us, foe), kind = raid ? (raid.siege ? 'siege' : 'raid') : hit ? 'post' : next.kind;
    const fight = !!raid?.fight; // já se luta: não há nada para contar
    left.textContent = fight ? '' : war.camp?.siege ? clock(war.camp.siege.left / (g.trade.allies ? RAIA.siege.helped : 1)) : now ? clock(war.arrives ?? 0) : clock(next.seconds);
    const how = k < 3 ? (post ? (C!.sendError(post) ? stronger(g) : ({ why: 'reinforce', fix: { kind: 'raia', id: post } } as Cause)) : stronger(g)) : null;
    asking = !!how && how.why !== 'reinforce';
    const sig = JSON.stringify([now, fight, foe, Math.floor(us), k, kind, post, how, truce > 0, next.host, raid?.host, g.trade.truceError(), war.besieged, Math.ceil(g.grit.value)]);
    if (sig === key) return;
    key = sig;
    title.textContent = t(war.besieged ? 'chSiege' : fight ? 'chFight' : now ? 'chNow' : truce > 0 ? 'chTruce' : 'chNext');
    const host = raid ? raid.host : !hit && next.host, way = C && !raid && !hit ? ` ${t('chWay', { v: C.sites.villages.find(v => v.lane === C.lane)!.name })}` : '';
    const what = `${t(host ? 'chHost' : kind === 'siege' ? (war.besieged ? 'chCamped' : 'chIsSiege') : kind === 'post' ? 'chIsPost' : 'chIsRaid', { o: post ? place(post) : '' })}${way}`;
    const cost = kind !== 'post' && g.grit.on ? g.grit.cost(foe, us) : 0;
    node.dataset.k = String(k);
    body.replaceChildren(el('p', '', what), versus(foe, us, k), el('p', 'verdict', tk((post ? 'chPost' : 'chTown') + k)),
      ...(cost && k < 4 ? [el('p', 'dim', t('chCost', { n: cost }))] : []),
      ...(how ? [el('p', 'dim', on.reason(how)), ...(how.fix ? [on.fix(how.fix)] : [])] : []));
    if (!now && g.trade.truceError() === null && k < 3) body.append(on.fix({ kind: 'truce' }, 'fix alt'));
  } };
}
