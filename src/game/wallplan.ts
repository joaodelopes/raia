import { Matrix, Vector3, type Scene } from '@babylonjs/core';
import type { RtsCamera } from '../camera';
import { t, tk } from '../i18n';
import type { Game, Vec2 } from '../sim/game';
import { CELL, cellOf, keyOf, type Cell } from '../sim/grid';
import type { Box, Outline } from '../sim/walls';
import { button, el, icon } from './dom';
import type { Hud } from './hud';
import { RES_ICON, UI } from './icons';
import type { Ramparts } from './ramparts';
import type { BuildZone } from './zone';

type Mode = 'box' | 'line' | 'erase';
/** O que está desenhado e ainda não se mandou fazer: um retângulo e os troços a direito. */
interface Draft { box?: Box; cells: number[]; lines: number[][]; bad: number[] }
const IDENTITY = Matrix.Identity();
const NONE: Draft = { cells: [], lines: [], bad: [] };
const SIDES = ['i0', 'i1', 'j0', 'j1'] as const;

interface World {
  scene: Scene; game: Game; hud: Hud; rig: RtsCamera; zone: BuildZone; ramparts: Ramparts;
  /** O quadrado do chão debaixo de um ponto do ecrã. */
  cellAt(x: number, y: number): Cell | null; height(x: number, z: number): number;
  /** Já se pode voltar a pôr a câmara à vontade? */
  sound(at: Vec2): void; save(): void; close(): void;
}

/**
 * Desenhar a muralha antes de a fazer. Abre já com um retângulo à volta da vila, em transparente e no sítio certo: puxam-se
 * os lados pelas setas, desenha-se outro, ou fazem-se troços a direito. Só depois de confirmar é que a obra começa.
 */
export class WallPlan {
  readonly bar = el('div', 'place wallbar glass hidden');
  mode: Mode | null = null;
  private draft: Draft = NONE; private past: Draft[] = [];
  /** O traço em curso: onde começou, onde vai, e se é um lado do retângulo que se está a puxar. */
  private from: Cell | null = null; private to: Cell | null = null; private held = false; private side: keyof Box | null = null; private grip: Box | null = null;
  private pins = SIDES.map(k => { const b = button('wpin hidden', '', () => {}, UI.pull, t('wpPull')); b.dataset.side = k; return b; });
  private key = ''; private plan: Outline | null = null; private next: number[] = [];

  constructor(private w: World) {
    for (const p of this.pins) {
      const k = p.dataset.side as keyof Box;
      p.onpointerdown = e => { if (e.button) return; e.preventDefault(); e.stopPropagation(); p.setPointerCapture(e.pointerId); this.side = k; this.grip = { ...this.draft.box! }; this.push(); p.classList.add('on'); };
      p.onpointermove = e => { if (this.side !== k) return; const c = this.w.cellAt(e.clientX, e.clientY); if (c) this.pull(c); };
      p.onpointerup = p.onpointercancel = () => { if (this.side !== k) return; this.side = null; this.grip = null; p.classList.remove('on'); this.refresh(); };
    }
  }
  get nodes(): HTMLElement[] { return [this.bar, ...this.pins]; }

  // ---------- Abrir e fechar ----------

  /** Abre a ferramenta. Se ainda não houver muralha nenhuma, propõe logo uma à volta da vila. */
  open(mode: Mode = 'box') {
    this.mode = mode; this.from = this.to = null; this.key = '';
    this.w.hud.root.classList.add('building', 'walling'); this.bar.classList.remove('hidden');
    if (mode === 'box' && !this.draft.cells.length && !this.w.game.walls.at.size) this.around();
    // Num ecrã pequeno mostra-se primeiro só a muralha já pronta; as ferramentas vêm para quem as pedir.
    this.tools(!(this.past.length && !this.draft.bad.length && (innerWidth < 1024 || innerHeight < 620)));
    this.refresh();
  }
  /** Só a proposta e um botão (`easy`), ou todas as ferramentas de desenho. Na proposta, o dedo mexe o mapa em vez de desenhar. */
  private easy = false;
  private tools(on: boolean) { this.easy = !on; this.w.rig.drawing = on; this.w.hud.root.classList.toggle('easywall', !on); }
  shut() {
    this.easy = false; this.w.hud.root.classList.remove('easywall');
    this.mode = null; this.draft = NONE; this.past = []; this.from = this.to = null; this.held = false; this.side = null; this.plan = null;
    this.w.hud.root.classList.remove('walling'); this.bar.classList.add('hidden'); for (const p of this.pins) p.classList.add('hidden');
    this.w.ramparts.draw(null); this.w.hud.why(null);
  }
  /** Esc: larga primeiro o traço, depois o desenho. Devolve se havia alguma coisa para largar. */
  drop() {
    if (this.from) { this.from = this.to = null; this.held = false; this.refresh(); return true; }
    if (this.draft.cells.length || this.draft.bad.length) { this.clear(); return true; }
    return false;
  }

  // ---------- O desenho ----------

  private push() { this.past.push(this.draft); if (this.past.length > 40) this.past.shift(); }
  private set(d: Partial<Draft>) { this.draft = { ...this.draft, ...d }; }
  /** Anula o último passo do desenho. */
  back() { const d = this.past.pop(); if (!d) return false; this.draft = d; this.refresh(); return true; }
  private clear() { this.push(); this.draft = NONE; this.refresh(); }
  private fit(b: Box, slack = 4) { const q = this.w.game.walls.box(b, slack); this.set({ box: q.box, cells: q.cells.filter(k => !q.bad.includes(k)), bad: q.bad }); }
  /** A muralha mais curta que protege a vila toda. */
  around() {
    const q = this.w.game.walls.suggest();
    if (!q) return;
    this.push(); this.draft = { box: q.box, cells: q.cells.filter(k => !q.bad.includes(k)), lines: [], bad: q.bad };
    this.show(q.box); this.refresh();
  }
  /** O traçado verdadeiro da terra. */
  trace() {
    const cells = this.w.game.walls.trace(), at = cells.map(cellOf);
    if (!cells.some(k => !this.w.game.walls.at.has(k))) { this.w.hud.toast(t('wallDone')); return; }
    this.push(); this.draft = { cells: [], lines: [cells], bad: [] };
    this.show({ i0: Math.min(...at.map(c => c[0])), i1: Math.max(...at.map(c => c[0])), j0: Math.min(...at.map(c => c[1])), j1: Math.max(...at.map(c => c[1])) });
    this.refresh();
  }
  private show(b: Box) {
    const c = this.w.game.grid.center((b.i0 + b.i1) / 2, (b.j0 + b.j1) / 2), wide = Math.max(b.i1 - b.i0, b.j1 - b.j0) * CELL, tall = innerHeight > innerWidth;
    // Ao alto o ecrã é estreito e a barra tapa o fundo: vê-se de mais longe, com o retângulo um pouco acima do meio.
    const { alpha } = this.w.rig.cam, near = wide * (tall ? 0.35 : 0.14), x = c.x + Math.cos(alpha) * near, z = c.z + Math.sin(alpha) * near;
    this.w.rig.flyTo(new Vector3(x, this.w.height(x, z), z), Math.max(150, Math.min(560, wide * (tall ? 2.7 : 1.5))));
  }
  private pull(c: Cell) {
    const k = this.side!, b = { ...this.grip! }, other = (k[0] + (k[1] === '0' ? '1' : '0')) as keyof Box, v = c[k[0] === 'i' ? 0 : 1];
    b[k] = k[1] === '0' ? Math.min(v, b[other] - 4) : Math.max(v, b[other] + 4);
    if (this.draft.box && SIDES.every(q => this.draft.box![q] === b[q])) return;
    this.fit(b, 0);
    if (this.draft.bad.length) this.fit(b, 2); // ao lado de uma casa ou de uma rua, encosta-se ao sítio bom
    this.refresh();
  }

  // ---------- Rato e dedos no chão ----------

  down(c: Cell) { if (this.easy) return; this.held = true; if (!this.from) { this.from = c; this.fresh = true; } else this.fresh = false; this.move(c); }
  private fresh = true;
  move(c: Cell | null) {
    if (!c || this.side || this.easy) return;
    this.to = c;
    this.refresh();
  }
  up(c: Cell | null) {
    if (!this.held) return;
    this.held = false;
    const a = this.from, moved = !!a && !!c && (a[0] !== c[0] || a[1] !== c[1]);
    if (!a || !c) { this.from = null; this.refresh(); return; }
    if (this.mode === 'line') {
      // Arrastar faz logo o troço; com cliques, o primeiro começa e cada um dos seguintes acrescenta outro.
      if (moved) { if (this.leg(a, c)) this.from = this.fresh ? null : c; else if (this.fresh) this.from = null; } else if (!this.fresh) this.from = null;
    } else if (moved || !this.fresh) {
      if (this.mode === 'erase') this.erase(a, c);
      else { this.push(); this.draft = { ...NONE, lines: this.draft.lines }; this.fit({ i0: a[0], i1: c[0], j0: a[1], j1: c[1] }); this.beep(c); }
      this.from = null;
    }
    this.to = null;
    this.refresh();
  }
  /** Dois dedos no ecrã: era para mexer o mapa. */
  cancel() { if (this.held) { this.held = false; if (this.fresh) this.from = null; this.refresh(); } }
  private beep(c: Cell) { this.w.sound(this.w.game.grid.center(...c)); }

  private leg(a: Cell, c: Cell) {
    const p = this.w.game.walls.plan(a, c);
    if (!p.ok) { this.w.hud.toast(t('e_wallRoad'), 'bad'); return false; }
    this.push(); this.set({ lines: [...this.draft.lines, p.cells] }); this.beep(c);
    return true;
  }
  /** Tudo o que é muralha dentro deste retângulo. */
  private under(a: Cell, c: Cell) {
    const [i0, i1] = [Math.min(a[0], c[0]), Math.max(a[0], c[0])], [j0, j1] = [Math.min(a[1], c[1]), Math.max(a[1], c[1])];
    return (k: number) => { const [i, j] = cellOf(k); return i >= i0 && i <= i1 && j >= j0 && j <= j1; };
  }
  private erase(a: Cell, c: Cell) {
    const hit = this.under(a, c), { walls } = this.w.game;
    if (this.cells.some(hit)) { this.push(); this.draft = { cells: [], lines: [this.cells.filter(k => !hit(k))], bad: [] }; }
    if (walls.remove([...walls.at].filter(hit))) { this.w.save(); this.beep(c); }
  }
  /** Tudo o que está desenhado e ainda não existe. */
  private get cells(): number[] { const { at } = this.w.game.walls; return [...new Set([...this.draft.cells, ...this.draft.lines.flat()])].filter(k => !at.has(k)); }

  /** Está bem assim: a obra começa. */
  confirm() {
    const { game, hud } = this.w, cells = this.cells;
    if (!cells.length || this.draft.bad.length) return;
    const o = game.walls.inspect(cells);
    game.walls.add(cells); this.w.save();
    hud.toast(t(o.closed ? 'wpGo' : 'wpGoOpen', { m: o.metres, n: o.stone }), o.closed ? 'good' : 'info');
    this.w.close();
  }
  private join() { const q = this.w.game.walls.shut(this.cells); if (q?.ok) { this.push(); this.set({ lines: [...this.draft.lines, q.cells] }); this.refresh(); } }

  // ---------- O que se vê ----------

  /** Volta a pintar o chão, a muralha transparente e a barra. */
  refresh() {
    const { game, zone, ramparts, hud } = this.w, { walls } = game;
    if (!this.mode) return;
    let cells = this.cells, bad = this.draft.bad, err: string | null = null;
    if (this.mode === 'erase') {
      const hit = this.to && this.under(this.from ?? this.to, this.to), out = hit ? [...walls.at, ...cells].filter(hit) : [], done = out.filter(k => walls.built.has(k)).length;
      zone.paint([[out, 'bad']], true);
      ramparts.draw(cells.length ? cells : null, 'good');
      hud.why(out.length ? 'note' : null, done ? t('wpBack', { n: walls.refund(done) }) : t('wpErase1', { n: out.length }));
      this.plan = null; this.render();
      return;
    }
    // O traço que se está a fazer agora já conta.
    if (this.to && (this.mode === 'line' ? true : this.held && this.from)) {
      if (this.mode === 'line') {
        const p = walls.plan(this.from ?? this.to, this.to);
        if (p.ok) cells = [...new Set([...cells, ...p.cells.filter(k => !walls.at.has(k))])]; else { bad = p.cells.filter(k => !walls.at.has(k) && game.cellError('muralha', k) !== null); if (!bad.length) bad = p.cells; err = 'wallRoad'; }
      } else { const a = this.from!, q = walls.box({ i0: a[0], i1: this.to[0], j0: a[1], j1: this.to[1] }); cells = [...new Set([...this.draft.lines.flat().filter(k => !walls.at.has(k)), ...q.cells.filter(k => !q.bad.includes(k) && !walls.at.has(k))])]; bad = q.bad; }
    }
    const plan = (this.plan = cells.length ? walls.inspect(cells) : null), gates = plan ? cells.filter(k => game.streets.has(k)) : [];
    const gap = plan && !plan.closed && !bad.length ? walls.shut(cells) : null;
    this.next = gap?.ok ? gap.cells.filter(k => !cells.includes(k) && !walls.at.has(k)) : [];
    if (bad.length) err = game.cellError('muralha', bad.find(k => game.cellError('muralha', k)) ?? -1) ?? 'wallRoad';
    zone.paint([[bad, 'bad'], [gates, 'road'], [cells, plan?.closed ? 'good' : 'poor'], [this.next, 'hint']]);
    ramparts.draw(cells.length ? cells : null, bad.length ? 'bad' : plan?.closed ? 'good' : 'open', plan?.closed ? plan.inner : undefined);
    const live = this.held || this.side || (this.mode === 'line' && this.from);
    hud.why(live && err ? 'bad' : live && plan ? 'note' : null, err ? tk('e_' + err) : plan ? t('wpLive', { m: plan.metres, n: plan.stone }) : '');
    this.render(err);
  }

  private render(err: string | null = null) {
    const { game } = this.w, { walls } = game, o = this.plan, s = game.s, left = s.wallQueue.length, mode = this.mode!;
    const key = JSON.stringify([mode, err, this.easy, o && [o.metres, o.stone, o.closed, o.gates, o.inside.length, o.outside.length], left, walls.version, this.next.length, this.past.length, Math.floor(s.stock.pedra)]);
    if (key === this.key) return;
    this.key = key;
    if (this.easy && o && !err) {
      const text = el('div', 'text'), acts = el('div', 'wacts');
      text.append(el('h3', '', t('wpEasyTitle')), el('p', '', t('wpEasy', { n: o.inside.length, s: o.stone })), button('icon shut', '', () => this.w.close(), UI.close, t('close')));
      acts.append(button('ghost', t('wpDraw'), () => { this.tools(true); this.key = ''; this.refresh(); }, UI.pull), button('primary', t('wpDo'), () => this.confirm(), UI.hammer));
      this.bar.replaceChildren(text, acts);
      return;
    }
    const text = el('div', 'text'), chips = el('div', 'fxs'), p = el('p', err ? 'bad' : ''), acts = el('div', 'wacts');
    const chip = (svg: string, label: string, cls = '', tip = '') => { const c = el('span', `fx ${cls}`); c.append(icon(svg), label); c.title = tip; chips.append(c); };
    if (o && !err) {
      chip(o.closed ? UI.check : UI.warn, t(o.closed ? 'wpClosed' : 'wpOpen'), o.closed ? 'up' : 'down');
      chip(UI.wall, `${o.metres} m`);
      chip(RES_ICON.pedra, `${o.stone}`, s.stock.pedra < o.stone ? 'down' : '', t('wpStone', { n: o.stone, h: Math.floor(s.stock.pedra) }));
      if (o.closed) { chip(UI.home, t('wpIn', { n: o.inside.length }), 'up', o.inside.map(b => tk('b_' + b.type)).join(', ')); if (o.outside.length) chip(UI.warn, t('wpOut', { n: o.outside.length }), 'down', o.outside.map(b => tk('b_' + b.type)).join(', ')); }
      if (o.gates) chip(UI.door, t('wpGates', { n: o.gates }));
    }
    p.textContent = err ? `${tk('e_' + err)}. ${t(mode === 'box' ? 'wpFixBox' : 'wpFixLine')}` : mode === 'erase' ? t('wpErase') : o ? t(o.closed ? (this.draft.box ? 'wpAdjust' : 'wpReady') : 'wpNeed')
      : left ? t('wpWork', { a: walls.built.size, b: walls.at.size }) : walls.inner.size ? t('wallShut', { n: walls.sheltered }) : walls.at.size ? t('wpStill') : t(mode === 'box' ? 'wpHintBox' : 'wpHintLine');
    text.append(el('h3', '', t(o ? 'wpTitle' : 'wall')), ...(chips.children.length ? [chips] : []), p);
    const seg = el('div', 'seg');
    for (const [m, svg, name] of [['box', UI.square, 'wpBox'], ['line', UI.wall, 'wpLine'], ['erase', UI.trash, 'roadErase']] as const) seg.append(button(m === mode ? 'on' : '', t(name), () => { this.mode = m; this.from = this.to = null; this.refresh(); }, svg));
    if (mode !== 'erase') {
      const more = el('div', 'wmore');
      more.append(button('ghost', t('wpAround'), () => { this.mode = 'box'; this.around(); }, UI.home), ...(game.ground.trace?.length ? [button('ghost', t('wpTrace'), () => this.trace(), UI.flag)] : []));
      acts.append(more);
    }
    if (o || this.draft.bad.length) {
      acts.append(button('icon', '', () => this.back(), UI.undo, t('wpUndo')), button('icon', '', () => this.clear(), UI.trash, t('wpClear')));
      if (o && !o.closed && this.next.length) acts.append(button('ghost', t('wpJoin', { m: this.next.length * CELL }), () => this.join(), UI.wall));
      const go = button(o && !o.closed ? 'ghost' : 'primary', t('wpBuild'), () => this.confirm(), UI.hammer); go.disabled = !!err || !this.cells.length || !!this.draft.bad.length; acts.append(go);
    } else if (left) acts.append(button('ghost danger', t('wpCancel', { n: left }), () => { walls.cancel(); this.w.save(); this.refresh(); }, UI.close));
    text.append(button('icon shut', '', () => this.w.close(), UI.close, t('close')));
    this.bar.replaceChildren(text, seg, acts);
  }

  /** As setas nos lados do retângulo acompanham o mapa. */
  sync() {
    if (!this.mode) return;
    const { box } = this.draft, on = this.mode === 'box' && !!box && !this.held && !this.easy, { scene, game } = this.w, cam = scene.activeCamera!, engine = scene.getEngine();
    if (this.w.game.walls.version !== this.seen) { this.seen = this.w.game.walls.version; if (!this.held && !this.side) this.refresh(); }
    const vp = cam.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight()), k = engine.getHardwareScalingLevel(), m = scene.getTransformMatrix(), g = game.grid;
    const at = (i: number, j: number) => { const c = g.center(i, j), v = Vector3.Project(new Vector3(c.x, this.w.height(c.x, c.z) + 5, c.z), IDENTITY, m, vp); return { x: v.x * k, y: v.y * k, z: v.z }; };
    this.pins.forEach((p, n) => {
      p.classList.toggle('hidden', !on);
      if (!on) return;
      const s = SIDES[n], along = s[0] === 'i', i = along ? box![s] : (box!.i0 + box!.i1) / 2, j = along ? (box!.j0 + box!.j1) / 2 : box![s], a = at(i, j), b = at(i + (along ? 1 : 0), j + (along ? 0 : 1));
      p.style.transform = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px) translate(-50%, -50%)`;
      (p.firstElementChild as HTMLElement).style.transform = `rotate(${Math.atan2(b.y - a.y, b.x - a.x).toFixed(3)}rad)`;
      p.classList.toggle('hidden', a.z > 1 || a.x < 0 || a.y < 0 || a.x > innerWidth || a.y > innerHeight);
    });
  }
  private seen = -1;
  /** Está aqui muralha, feita ou marcada? */
  has(c: Cell) { return this.w.game.walls.at.has(keyOf(...c)); }
}
