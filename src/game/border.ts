import { RAIA, type PostError } from '../sim/castile';
import type { Resource } from '../sim/data';
import { stronger, type Cause } from '../sim/advice';
import type { Game } from '../sim/game';
import { TRADE } from '../sim/trade';
import { clock, place, t, tk } from '../i18n';
import { challenge, verdict, versus, type PanelHooks } from './challenge';
import { button, el, icon } from './dom';
import { SIDE_COLOR } from './frontier';
import type { PostAct } from './hud';
import { RES_ICON, UI } from './icons';

export interface BorderHooks extends PanelHooks {
  open(cls: string, ...kids: (Node | string)[]): void;
  close(): void;
  act(what: PostAct, id: string, men?: number): void;
  truce(): void;
}
/** O que resolve cada razão para não se poder mandar gente. */
const REMEDY: Partial<Record<PostError, (g: Game, id: string) => Cause | null>> = {
  men: g => stronger(g),
  far: (g, id) => { const C = g.castile!, lane = C.site(id).lane; return { why: '', fix: { kind: 'raia', id: C.sites.posts.find(p => p.lane === lane && p.far)!.id } }; }
};

/** O painel da fronteira: o próximo ataque e os três caminhos por onde Castela vem, cada um com as suas torres. */
export class Border {
  constructor(private game: Game, private on: BorderHooks) {}
  private get C() { return this.game.castile!; }

  build(): { nodes: HTMLElement[]; live: (() => void)[] } {
    const { C, game: g } = this, live: (() => void)[] = [], next = challenge(g, this.on), lanes = el('section', 'lanes');
    live.push(next.live);
    // As tréguas ficam ao pé do ataque que adiam.
    const peace = el('div', 'peace'), pt = el('small'), go = button('', t('negotiate'), () => { this.on.truce(); this.on.update(); }, UI.flag), price = el('span'); let cost = -1;
    peace.append(el('b', '', t('truce')), price, pt, go); next.node.append(peace);
    // Como se acaba com isto de vez: as três vilas deles.
    const aim = el('div', 'aim'), got = el('b', 'n'), why = el('small'); aim.append(icon(UI.flag), el('b', '', t('aimTitle')), got, why);
    live.push(() => {
      const T = g.trade, e = T.truceError();
      peace.classList.toggle('hidden', g.war.over); got.textContent = `${C.conquered.length}/${C.sites.villages.length}`; why.textContent = t(g.war.over ? 'aimDone' : g.era < 2 && !C.s.posts.some(p => p.town) ? 'aimLater' : 'aimNow');
      if (cost !== T.truceCost) { cost = T.truceCost; price.replaceChildren(this.on.cost({ moeda: cost })); }
      pt.textContent = e === 'truce' ? t('truceLeft', { t: clock(T.s.truce) }) : e === 'raid' ? t('truceRaid') : t('truceWhat', { m: TRADE.truce.seconds / 60 }); go.disabled = e !== null;
    });
    lanes.append(aim);
    for (const v of C.sites.villages) lanes.append(this.lane(v.lane, live));
    for (const f of live) f();
    return { nodes: [next.node, lanes], live };
  }

  /** Um caminho: a vila de onde vêm, a torre de fora, a de dentro, e se está travado. */
  private lane(lane: number, live: (() => void)[]) {
    const { C } = this, v = C.sites.villages.find(q => q.lane === lane)!, box = el('div', 'lane'), head = el('button', 'lhead'), size = el('small'), state = el('p', 'lstate');
    const name = el('b', '', v.name); head.append(icon(UI.home), name, size); head.onclick = () => (C.s.posts.some(p => p.id === v.id) ? this.sheet(v.id) : this.on.act('see', v.id));
    const rows = C.sites.posts.filter(p => p.lane === lane).sort((a, b) => Number(b.far) - Number(a.far)).map(p => {
      const row = el('button', 'prow'), dot = el('i', 'dot'), text = el('span'), st = el('small'), go = el('i', 'go');
      row.dataset.post = p.id; row.onclick = () => this.sheet(p.id);
      text.append(el('b', '', place(p.id)), st); row.append(dot, text, go);
      live.push(() => {
        const q = C.post(p.id), ours = C.s.bands.find(b => b.ours && !b.back && b.post === p.id), hit = C.s.bands.find(b => !b.ours && b.post === p.id && q.side === 'nossa');
        dot.style.background = SIDE_COLOR[q.side]; row.classList.toggle('danger', !!hit); row.dataset.side = q.side;
        st.textContent = C.fightAt(p.id) ? t('rsFight') : hit ? t('postHit', { n: hit.men }) : ours ? t('postGoing', { n: ours.men }) : q.side === 'livre' ? t('postFree') : t(q.side === 'nossa' ? 'postOurs' : 'postTheirsN', { n: q.men, d: C.defence(q) });
        const label = t(q.side === 'livre' ? 'occupy' : q.side === 'deles' ? 'attack' : 'manage'); if (go.textContent !== label) go.textContent = label;
      });
      return row;
    });
    live.push(() => {
      const n = C.s.villages.find(q => q.id === v.id)!.size, town = C.s.posts.find(p => p.id === v.id), bar = C.barrier(lane), ours = town?.side === 'nossa';
      size.textContent = ours ? t('townOurs') : t(C.watched(lane) ? 'laneStill' : n >= RAIA.sizeMax ? 'laneFull' : 'laneGrows', { n, of: RAIA.sizeMax });
      head.classList.toggle('foe', !!town && !ours);
      state.textContent = ours ? t('laneOver') : bar ? t('laneShut', { o: place(bar.id) }) : t('laneOpen'); box.classList.toggle('shut', ours || !!bar); box.classList.toggle('next', !this.game.war.over && C.lane === lane && this.game.war.arrives === null);
    });
    box.append(head, ...rows, state);
    return box;
  }

  /** A janela de uma torre: para que serve, se aguenta o próximo ataque, e quantos homens lá ficam. */
  sheet(id: string) {
    const { C, game: g } = this, p = C.post(id), side = p.side, e = C.sendError(id), site = C.site(id), home = Math.floor(g.s.soldiers), kids: Node[] = [];
    const head = el('div', 'head'), name = el('div', 'pname'), dot = el('i', 'dot'); dot.style.background = SIDE_COLOR[side];
    name.append(dot, el('h2', '', place(id))); head.append(name, button('icon', '', () => this.on.close(), UI.close, t('close')));
    const v = { n: p.men, d: C.defence(p), of: RAIA.men }, guns = C.train(id);
    kids.push(head, el('p', 'lead', p.town ? t(side === 'nossa' ? 'townMine' : 'townFoe', v) : t(side === 'nossa' ? 'postMine' : side === 'deles' ? 'postFoe' : 'postWhat', v)));

    // Para que serve.
    const use = el('div', 'uses'), add = (svg: string, text: string) => { const r = el('div'); r.append(icon(svg), el('span', '', text)); use.append(r); }, vila = C.sites.villages.find(q => q.lane === site.lane)!.name;
    if (!p.town) add(UI.shield, t('useStop', { v: vila }));
    add(RES_ICON.moeda, t('useToll', { s: p.town ? RAIA.town.toll : Math.round(RAIA.toll / g.charters.times('toll')) }));
    add(UI.map, t('useLand', { m: C.reach(id) }));
    if (site.far && !p.town) add(UI.home, t('useWatch', { v: vila }));
    kids.push(el('h3', '', t(side === 'nossa' ? 'useMine' : 'useYou')), use);
    if (guns) kids.push(el('p', 'hint', t('townGuns', { n: guns, f: guns * RAIA.town.gun })));

    if (side === 'nossa') {
      // O próximo ataque, se vier por aqui.
      const hit = C.assault?.band.post === id ? C.assault : undefined, foe = hit ? hit.band.men : g.war.next.post === id ? g.war.next.strength : 0, holds = el('div', 'holds');
      const low = p.town ? 1 : 0, max = Math.max(p.men, Math.min(p.town ? 99 : RAIA.men, p.men + (e && e !== 'full' ? 0 : home)));
      const fight = !!C.fightAt(id), range = el('input'), men = el('b', 'big'), row = el('label', 'row'), note = el('p', 'hint'), go = button('primary big', t('menSame'), () => {
        const d = +range.value - p.men; this.on.close();
        if (d > 0) this.on.act('send', id, d); else if (d < 0) this.on.act('recall', id, -d);
        this.on.update();
      }, UI.people);
      range.type = 'range'; range.min = String(low); range.max = String(max); range.value = String(p.men); range.disabled = fight || max <= low; range.setAttribute('aria-label', t('menHere'));
      row.append(el('span', '', t('menHere')), range, men);
      const draw = () => {
        const n = +range.value, d = n - p.men, us = C.defence({ ...p, men: n });
        men.textContent = String(n);
        if (foe) { const k = verdict(g, us, foe); holds.replaceChildren(el('p', '', hit ? t('holdNow', { t: clock(hit.seconds) }) : t('holdNext', { t: clock(g.war.next.seconds) })), versus(foe, us, k), el('p', `verdict k${k}`, tk('chPost' + k))); }
        note.textContent = !n ? t('menNone') : t('menSplit', { d: us, n: Math.max(0, home - d) });
        go.disabled = !d || fight; go.lastElementChild!.textContent = !d ? t('menSame') : d > 0 ? t('menSend', { n: d, t: clock(C.travel(id)) }) : !n ? t('menAll') : t('menBring', { n: -d });
      };
      range.oninput = draw; draw();
      kids.push(foe ? holds : el('p', 'hint', t('holdNever')), row, note);
      // Porque é que não dá para mandar mais.
      const no = fight ? 'fight' : e && e !== 'full' ? e : p.men >= RAIA.men && !p.town ? 'full' : home < 1 ? 'men' : null;
      if (no) { kids.push(el('p', 'why', no === 'fight' ? t('rsFight') : tk('pe_' + no))); const f = no === 'men' ? REMEDY.men!(g, id)?.fix : undefined; if (f) kids.push(this.fixClose(f)); }
      kids.push(go);
    } else if (!e || e === 'cost') {
      const max = Math.max(1, Math.floor(C.room(id))), range = el('input'), men = el('b', 'big'), odds = el('div', 'holds'), left = el('p', 'hint'), row = el('label', 'row');
      range.type = 'range'; range.min = '1'; range.max = String(max); range.value = String(side === 'deles' ? max : Math.min(max, 2)); range.setAttribute('aria-label', t('menGo'));
      row.append(el('span', '', t('menGo')), range, men);
      const go = button('primary big', t('menGo'), () => { const n = +range.value; this.on.close(); this.on.act('send', id, n); this.on.update(); }, side === 'deles' ? UI.swords : UI.flag);
      const draw = () => {
        const n = +range.value;
        men.textContent = String(n);
        if (side === 'deles') { const us = C.force(n, guns), k = C.odds(n, id), w = k >= 0.95 ? 4 : k > 0.65 ? 3 : k > 0.3 ? 2 : k > 0 ? 1 : 0; odds.replaceChildren(versus(C.defence(p), us, w), el('p', `verdict k${w}`, tk('odds' + w))); }
        left.textContent = `${t('attackLeft', { n: home - n })} ${t('postTime', { t: clock(C.travel(id)) })}`;
        go.lastElementChild!.textContent = t(side === 'livre' ? 'menOccupy' : 'menAttack', { n });
      };
      range.oninput = draw; draw();
      kids.push(row);
      if (side === 'deles') { kids.push(odds); if (g.s.trade.truce > 0) kids.push(el('p', 'why', t('postTruce'))); }
      kids.push(left);
      if (C.needsTower(id)) { const c = el('p', 'costline'); c.append(t('postTower'), this.on.cost(RAIA.cost)); c.querySelectorAll<HTMLElement>('.c').forEach(q => q.classList.toggle('lack', g.s.stock[q.dataset.r as Resource] < Number(q.dataset.n))); kids.push(c); go.disabled = e === 'cost'; }
      kids.push(go);
    } else {
      kids.push(el('p', 'why', tk('pe_' + e)));
      const f = REMEDY[e]?.(g, id); if (f?.fix) kids.push(this.fixClose(f.fix));
    }
    kids.push(button('ghost', t('seeMap'), () => { this.on.close(); this.on.act('see', id); }, UI.map));
    this.on.open('settings postsheet', ...kids);
  }
  private fixClose(f: NonNullable<Cause['fix']>) { const b = this.on.fix(f); b.addEventListener('click', () => { if (f.kind !== 'raia') this.on.close(); }, true); return b; }
}
