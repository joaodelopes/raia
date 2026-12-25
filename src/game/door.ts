import { Matrix, Vector3, type Scene } from '@babylonjs/core';
import { RESOURCES, type Stock } from '../sim/data';
import type { Game } from '../sim/game';
import { HAPPENINGS, SPELLS, type Choice, type Effect, type SpellId, type SpellRules } from '../sim/happenings';
import { TRADE } from '../sim/trade';
import { clock, hasText, t, tk } from '../i18n';
import { button, el, icon } from './dom';
import type { Hud } from './hud';
import { RES_ICON, UI } from './icons';
import { EVENT_MEDAL, SPELL_MEDAL } from './medals';

const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** É bom para a vila? */
const helps = (id: SpellId) => { const r: SpellRules = SPELLS[id]; return (r.work ?? 1) >= 1 && (r.growth ?? 1) <= 1; };

/** O homem de Castelo de Vide que vem pedir ajuda: nos textos e nos desenhos chama-se assim. */
const ASKER = 'pedido';

/** Etiqueta com um símbolo e um texto: verde se ajuda, vermelha se prejudica. */
export const chip = (svg: string, text: string, good?: boolean) => { const c = el('span', `fx${good === undefined ? '' : good ? ' up' : ' down'}`); c.append(icon(svg), el('b', '', text)); return c; };

/**
 * Quem bate à porta da Câmara, seja um acontecimento ou um pedido de Castelo de Vide: um cartão à esquerda e um sinal por cima dela chamam o jogador, e uma janela conta o que
 * se passa e o que custa e traz cada escolha. Com a janela aberta o jogo espera.
 */
export class Door {
  /** O cartão, na coluna da esquerda, e o que está a durar. */
  readonly card = el('button', 'door glass hidden'); readonly spells = el('div', 'spells hidden');
  readonly pin = el('button', 'knock hidden'); private key = ''; private spellKey = '';
  private left = el('small'); private at: Vector3 | null = null;

  constructor(private game: Game, private hud: Hud, private scene: Scene, private height: (x: number, z: number) => number) {
    this.card.onclick = this.pin.onclick = () => this.ask();
    this.pin.setAttribute('aria-label', t('hAsk'));
  }

  /** Quem está à espera de resposta, e por quanto tempo. */
  private get guest(): { id: string; left: number } | undefined {
    const now = this.game.happenings.s.now, ask = this.game.trade.s.ask;
    return now ?? (ask ? { id: ASKER, left: ask.left } : undefined);
  }

  /** O que se paga, em etiquetas vermelhas; a tracejado o que não há. */
  private costs(cost: Partial<Stock>) {
    return RESOURCES.filter(r => cost[r]).map(r => { const q = chip(RES_ICON[r], signed(-cost[r]!), false); q.title = tk('r_' + r); if (this.game.s.stock[r] < cost[r]!) q.classList.add('lack'); return q; });
  }
  /** O que muda com isto, em etiquetas. */
  private effects(e: Effect): HTMLElement[] {
    const out: HTMLElement[] = [], stock: Partial<Stock> = this.game.happenings.sized(e.stock);
    for (const r of RESOURCES) if (stock[r]) { const c = chip(RES_ICON[r], signed(stock[r]!), stock[r]! > 0); c.title = tk('r_' + r); out.push(c); }
    if (e.settlers) out.push(chip(UI.people, t('hx_settlers', { n: signed(e.settlers) }), e.settlers > 0));
    if (e.soldiers) out.push(chip(RES_ICON.soldado, t('hx_soldiers', { n: signed(e.soldiers) }), e.soldiers > 0));
    if (e.friend) out.push(chip(UI.hands, t('hx_friend', { n: signed(e.friend) }), e.friend > 0));
    if (e.truce) out.push(chip(UI.flag, t('hx_truce', { t: clock(e.truce) }), true));
    if (e.clock) out.push(chip(UI.swords, t(e.clock > 0 ? 'hx_late' : 'hx_soon', { t: clock(Math.abs(e.clock)) }), e.clock > 0));
    if (e.spell) out.push(chip(UI.time, t('hx_spell', { s: upper(tk('sx_' + e.spell.id)), t: clock(e.spell.seconds) }), helps(e.spell.id)));
    return out;
  }
  private choice(id: string, c: Choice, k: number, last: boolean) {
    const H = this.game.happenings, e = H.error(c), b = el('button', 'choice'), fx = this.effects(c);
    b.append(el('b', 'what', tk(`hc_${id}_${k}`)));
    const row = el('span', 'fxs');
    row.append(...this.costs(H.sized(c.cost)), ...fx);
    if (c.then && !fx.length) row.append(chip(UI.time, t('hMore')));
    if (!row.children.length && !c.luck) row.append(el('span', 'nil', t('hNothing')));
    if (row.children.length) b.append(row);
    if (c.luck) for (const [good, label] of [[true, 'hLuck'], [false, 'hBad']] as const) {
      const l = el('span', 'fxs luck'), list = this.effects(good ? c.luck.good : c.luck.bad);
      l.append(el('small', '', t(label)), ...(list.length ? list : [el('span', 'nil', t('hx_none'))])); b.append(l);
    }
    if (e) b.append(el('small', 'why', e === 'type' ? t('he_type', { b: tk('b_' + c.needs!.type) }) : e === 'men' ? (c.needs!.men === 1 ? t('he_man') : t('he_men', { n: c.needs!.men! })) : t('he_cost')));
    else if (last) b.append(el('small', 'dim', t('hDefault')));
    b.disabled = e !== null;
    b.onclick = () => { if (H.choose(k) === null) this.hud.closeModal(); };
    return b;
  }
  /** As duas respostas a um pedido: dar o que falta, ou dizer que não. */
  private replies(): HTMLElement[] {
    const T = this.game.trade, { res, n } = T.s.ask!, e = T.helpError(), yes = el('button', 'choice'), no = el('button', 'choice'), friend = (k: number) => chip(UI.hands, t('hx_friend', { n: signed(k) }), k > 0);
    const row = (...kids: HTMLElement[]) => { const r = el('span', 'fxs'); r.append(...kids); return r; };
    yes.append(el('b', 'what', t('hc_pedido_0', { n, r: tk('r_' + res).toLowerCase() })), row(...this.costs({ [res]: n }), friend(T.askFriend)));
    if (e) yes.append(el('small', 'why', t('he_cost')));
    yes.disabled = e !== null; yes.onclick = () => { this.hud.closeModal(); this.hud.cb.onTrade('help'); this.update(); };
    no.append(el('b', 'what', t('hc_pedido_1')), row(friend(-TRADE.ask.ignore)), el('small', 'dim', t('hDefault')));
    no.onclick = () => { this.hud.closeModal(); this.hud.cb.onTrade('refuse'); this.update(); };
    return [yes, no];
  }
  /** Abre a janela com a história e as escolhas. */
  ask() {
    const q = this.guest, H = this.game.happenings, h = H.now;
    if (!q) return;
    const head = el('div', 'head tale'), list = el('div', 'answers');
    head.append(icon(EVENT_MEDAL[q.id], 'medal'), el('h2', '', tk('h_' + q.id)), button('icon', '', () => this.hud.closeModal(), UI.close, t('close')));
    list.append(...(h ? h.choices.map((c, k) => this.choice(h.id, c, k, k === h.choices.length - 1)) : this.replies()));
    this.hud.open('settings waits happening', head, el('p', 'lead', tk('ht_' + q.id)), list, el('p', 'hint', t('hLeft', { t: clock(q.left) })));
  }
  /** O que se seguiu à escolha: numa janela se foi o jogador a decidir, num aviso se ninguém respondeu. */
  told(id: string, k: number, luck: boolean | undefined, auto: boolean) {
    const bad = luck === false && hasText(`hr_${id}_${k}b`), text = tk(`hr_${id}_${k}${bad ? 'b' : ''}`);
    if (auto) { this.hud.toast(`${tk('h_' + id)}. ${text}`); return; }
    const h = HAPPENINGS.find(q => q.id === id)!, c = h.choices[k], head = el('div', 'head tale'), row = el('span', 'fxs');
    head.append(icon(EVENT_MEDAL[id], 'medal'), el('h2', '', tk('h_' + id)));
    row.append(...this.effects(c), ...(c.luck ? this.effects(luck ? c.luck.good : c.luck.bad) : []));
    this.hud.open('settings waits happening', head, el('p', 'lead', text), ...(row.children.length ? [row] : []), button('primary big', t('resume'), () => this.hud.closeModal(), UI.play));
  }

  /** O que está a durar, com o tempo que falta. */
  spellRow(id: SpellId, left: number) {
    const c = el('span', `spell${helps(id) ? '' : ' down'}`), text = el('span');
    text.append(el('b', '', tk('sp_' + id)), el('small', '', clock(left)));
    c.append(icon(SPELL_MEDAL[id], 'medal'), text); c.title = upper(tk('sx_' + id));
    return c;
  }
  update() {
    const now = this.guest, key = now ? now.id + t('hSee') : '';
    if (key !== this.key) {
      this.key = key; this.card.classList.toggle('hidden', !now); this.pin.classList.toggle('hidden', !now);
      if (now) {
        const side = el('span', 'side3'); side.append(el('span', 'go', t('hSee')), this.left);
        const text = el('span', 'words'); text.append(el('small', '', t('hAsk')), el('b', '', tk('h_' + now.id)));
        this.card.replaceChildren(icon(EVENT_MEDAL[now.id], 'medal'), text, side);
        this.pin.innerHTML = `${EVENT_MEDAL[now.id]}<i>!</i>`;
        const hall = this.game.hall; this.at = new Vector3(hall.x, this.height(hall.x, hall.z) + 24, hall.z);
      }
    }
    if (now) { const n = Math.ceil(now.left); this.left.textContent = clock(n); this.card.classList.toggle('late', n <= 30); }
    const list = this.game.happenings.spells, k = list.map(q => q.id + Math.ceil(q.left)).join() + t('hSee');
    if (k !== this.spellKey) { this.spellKey = k; this.spells.replaceChildren(...list.map(q => this.spellRow(q.id, q.left))); this.spells.classList.toggle('hidden', !list.length); }
  }
  /** Em cada imagem: o sinal segue a Câmara no ecrã. */
  sync() {
    if (!this.key || !this.at) return;
    const engine = this.scene.getEngine(), cam = this.scene.activeCamera!, w = engine.getRenderWidth(), h = engine.getRenderHeight();
    const p = Vector3.Project(this.at, Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), cam.viewport.toGlobal(w, h));
    const x = (p.x / w) * innerWidth, y = (p.y / h) * innerHeight, out = p.z < 0 || p.z > 1 || x < 0 || y < 40 || x > innerWidth || y > innerHeight || this.hud.modalOpen;
    this.pin.style.visibility = out ? 'hidden' : ''; this.pin.style.transform = `translate(${x}px, ${y}px)`;
  }
}
