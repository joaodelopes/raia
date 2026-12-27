import { advise, stronger } from '../sim/advice';
import { CORPS, answerTo, headcount, type Mix } from '../sim/corps';
import type { Game } from '../sim/game';
import { TRADE } from '../sim/trade';
import { standing } from '../sim/war';
import { clock, getLang, t, tk } from '../i18n';
import type { Border } from './border';
import { challenge, type PanelHooks } from './challenge';
import { button, el, icon } from './dom';
import { CORPS_ICON, UI } from './icons';
import { standKey, standRow, type Force, type StandAct } from './stands';

export interface DefenceHooks extends PanelHooks {
  /** Mandar, chamar ou ver uma tropa. */
  stand(k: Force, what: StandAct): void;
  /** Abrir as portas e atacar quem cerca a vila, ou voltar para dentro. */
  sortie(): void;
  truce(): void;
}
/** O nome de um tipo de tropa numa época: lanceiros, e mais tarde piqueiros. */
const name = (g: Game, k: (typeof CORPS)[number]) => tk(`co_${k}_${g.era}`);
/** Hipóteses de ganhar, em palavras e em cor. */
const chance = (k: number) => (k < 0.15 ? 0 : k < 0.45 ? 1 : k < 0.7 ? 2 : k < 0.95 ? 3 : 4);

/**
 * O painel da defesa: quem aí vem e se a vila aguenta, os nossos soldados e, a sós, as três torres da fronteira. Tudo o que
 * tem que ver com Castela está aqui, para não se ter de procurar em dois sítios.
 */
export class Defence {
  constructor(private game: Game, private on: DefenceHooks, private border: Border | null) {}

  build(): { nodes: HTMLElement[]; live: (() => void)[] } {
    const live: (() => void)[] = [], threat = this.threat(live), nodes = [threat.node, this.men(threat.asks, live)];
    if (this.border) nodes.push(...this.border.lanes(live));
    for (const f of live) f();
    return { nodes, live };
  }

  /** O próximo ataque (ou o de agora): quando, com que gente, se se aguenta, e as tréguas que o adiam. */
  private threat(live: (() => void)[]) {
    const g = this.game, next = challenge(g, this.on), peace = el('div', 'peace'), what = el('small'), price = el('span'), go = button('', t('negotiate'), () => { this.on.truce(); this.on.update(); }, UI.flag);
    let cost = -1;
    peace.append(el('b', '', t('truce')), price, what, go);
    live.push(next.live);
    next.node.append(this.foes(live), peace);
    live.push(() => {
      const T = g.trade, e = T.truceError();
      peace.classList.toggle('hidden', g.war.over || g.war.besieged);
      if (cost !== T.truceCost) { cost = T.truceCost; price.replaceChildren(this.on.cost({ moeda: cost })); }
      what.textContent = e === 'truce' ? t('truceLeft', { t: clock(T.s.truce) }) : e === 'raid' ? t('truceRaid') : t('truceWhat', { m: TRADE.truce.seconds / 60 }); go.disabled = e !== null; go.classList.toggle('hidden', e === 'raid' || e === 'truce');
    });
    return { node: next.node, asks: next.asks };
  }

  /** Quantos vêm de cada tipo, lado a lado; o que mais há fica a cheio. */
  private corpsRow(m: Mix) {
    const row = el('div', 'corps foes'), top = Math.max(...CORPS.map(k => m[k]));
    for (const k of CORPS) { const c = el('span', !m[k] ? 'none' : m[k] === top ? 'most' : ''); c.title = name(this.game, k); c.append(icon(CORPS_ICON[k]), el('b', '', String(Math.floor(m[k]))), el('small', '', name(this.game, k))); row.append(c); }
    return row;
  }
  /** De que gente é a próxima incursão e quem lhe faz melhor frente. */
  private foes(live: (() => void)[]) {
    const g = this.game, box = el('div', 'match'), theirs = el('div'), note = el('small'); let key = '';
    box.append(theirs, note);
    live.push(() => {
      const near = g.war.foes.find(q => q.mix && !q.from), n = g.war.next, mix = near?.mix ?? (g.war.over || n.kind === 'post' ? undefined : n.mix), men = near ? standing(near) : n.strength, k = JSON.stringify([mix, men, g.era, !!near]);
      if (k === key) return;
      key = k;
      box.classList.toggle('hidden', !mix);
      theirs.replaceChildren(...(mix ? [this.corpsRow(headcount(mix, men))] : []));
      note.textContent = mix ? t('coAnswer', { a: getLang() === 'pt' ? name(g, answerTo(mix)).toLowerCase() : name(g, answerTo(mix)) }) : '';
    });
    return box;
  }

  /**
   * Uma linha por tipo de tropa, e outra para mandar todos: escolhe-se quem vai e toca-se no mapa. Com a vila cercada
   * ninguém sai para longe: há só o botão para atacar o acampamento.
   */
  private men(asks: () => boolean, live: (() => void)[]) {
    const g = this.game, { war } = g, box = el('section', 'ours'), body = el('div', 'obody'); let key = '', paint: (() => void) | null = null;
    box.append(el('h3', '', t('dfMen')), body);
    live.push(() => {
      const kinds = CORPS.filter(k => g.enlisted(k) > 0), all: Force[] = kinds.length > 1 ? [...kinds, 'todos'] : kinds, siege = war.besieged, e = war.sortieError();
      // Se o ataque já diz o que fazer, não se repete aqui.
      const how = asks() ? null : stronger(g), wall = advise(g).find(a => a.id === 'wallOpen' || a.id === 'wallStone');
      const k = [getLang(), JSON.stringify([how, wall]), siege, war.sallying, e, ...all.map(q => standKey(g, q))].join();
      if (k !== key) {
        key = k; paint = null;
        const rows = el('div', 'stands'), hint = (title: string, c: Parameters<PanelHooks['reason']>[0]) => { const r = el('div', 'train'); r.append(el('b', '', title), el('p', '', this.on.reason(c)), ...(c.fix ? [this.on.fix(c.fix)] : [])); return r; };
        rows.append(...all.map(q => standRow(g, q, (c, what) => this.on.stand(c, what))));
        body.replaceChildren(...(kinds.length ? [rows] : [el('p', 'calm', t('trNone'))]));
        if (siege) {
          const b = button(war.sallying ? 'ghost' : 'primary', t(war.sallying ? 'orBack' : 'orSortie'), () => this.on.sortie(), war.sallying ? UI.back : UI.swords), odds = el('small', 'odds');
          b.disabled = !war.sallying && !!e; b.dataset.sortie = '1';
          paint = () => { const a = Math.floor(war.sortieForce), n = war.camp?.strength ?? 0, c = chance(war.sortieOdds); odds.textContent = `${t('orForce', { a, b: n })}: ${tk('chance' + c)}`; odds.dataset.k = String(c); };
          body.append(b, ...(war.sallying ? [] : [odds]));
        }
        if (how) body.append(hint(t('trTrain'), how));
        if (wall) body.append(hint(tk('a_' + wall.id), wall));
      }
      paint?.();
    });
    return box;
  }
}
