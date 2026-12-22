import { RESOURCES, BUILDINGS, BuildingType, Resource, Stock } from '../sim/data';
import { Game, PlaceError } from '../sim/game';
import { GOALS, taskProgress, type Task } from '../sim/goals';
import { getLang, setLang, t, tk } from '../i18n';
import { RES_ICON, UI } from './icons';
import { advise, maker, stuck, supply, type Cause, type Fix, type Vars } from '../sim/advice';
import { standing } from '../sim/war';

export interface HudCallbacks {
  onPick(type: BuildingType): void;
  onConfirm(): void;
  onCancel(): void;
  onDemolish(id: number): void;
  onPause(id: number): void;
  onSpeed(speed: number): void;
  onNewGame(): void;
  onTool(what: Tool, mode: 'make' | 'erase'): void;
  onTrace(): void;
  onFix(fix: Fix): void;
  onTurn(): void;
  onRotate(dir: number): void;
  onZoom(f: number): void;
  onHome(): void;
  onRaid(): void;
}
/** O que se desenha no chão, quadrado a quadrado. */
export type Tool = 'rua' | 'muralha';
/** Definições que vivem fora do jogo (qualidade gráfica, medições). */
export interface HudSettings { quality: 'high' | 'low'; setQuality(q: 'high' | 'low'): void; stats(): string; sound?: { volume: { fx: number; music: number }; setVolume(what: 'fx' | 'music', v: number): void } }

/** Separadores do menu de construção, pela ordem em que fazem falta. */
const TABS: [string, BuildingType[]][] = [
  ['vila', ['casa', 'lenhador', 'pedreira', 'igreja']],
  ['comida', ['quinta', 'moinho', 'padaria']],
  ['comercio', ['corticeiro', 'mercado']],
  ['defesa', ['armeiro', 'quartel', 'torre', 'castelo']]
];
const SPEEDS = [0, 1, 2, 4];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
/** Elemento com um símbolo SVG (os desenhos são nossos, em icons.ts). */
const icon = (svg: string, cls = 'ic') => { const e = el('i', cls); e.innerHTML = svg; return e; };
const button = (cls: string, label: string, onclick: () => void, svg?: string, title?: string) => {
  const b = el('button', cls);
  if (svg) b.append(icon(svg));
  if (label) b.append(el('span', '', label));
  if (title) { b.title = title; b.setAttribute('aria-label', title); }
  b.onclick = onclick;
  return b;
};
const thumb = (type: BuildingType | 'estrada' | 'muralha', cls: string) => {
  const e = el('img', cls);
  e.src = `${import.meta.env.BASE_URL}ui/${type}.webp`; e.alt = ''; e.draggable = false;
  return e;
};
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Nomes próprios nos textos dos avisos. */
const words = (v: Vars = {}) => {
  const out: Record<string, string | number> = {};
  if (v.b) out.b = tk('b_' + v.b);
  if (v.c) out.c = tk('b_' + v.c);
  if (v.r) out.r = tk('r_' + v.r).toLowerCase();
  if (v.n !== undefined) out.n = v.n;
  if (v.d !== undefined) out.d = v.d;
  return out;
};
export const reason = (c: Cause) => (c.why ? tk('w_' + c.why, words(c.vars)) : '');
const FIX_ICON: Record<Fix['kind'], string> = { build: UI.hammer, look: UI.home, resume: UI.play, move: UI.people, wall: UI.wall, raid: UI.swords };
const wide = () => innerWidth >= 1024 && innerHeight >= 620;

/** Interface do jogo em HTML por cima do mapa: serve rato e dedos, e diz sempre qual é o próximo passo. */
export class Hud {
  private res = new Map<Resource, { chip: HTMLElement; n: HTMLElement; v: number }>();
  private pop = el('b'); private def = el('b'); private raid = el('b');
  private raidChip = el('button', 'chip raid');
  private goals = el('section', 'goals glass');
  private goalKey = '';
  private advice = el('section', 'advice glass hidden');
  private adviceKey = '';
  private allAdvice = false;
  private adviceSince = new Map<string, number>();
  private left = el('div', 'left');
  private dock = el('section', 'dock glass');
  private cards = el('div', 'cards');
  private tab = 0;
  private tip = el('div', 'tip glass hidden');
  private fab: HTMLButtonElement;
  private info = el('aside', 'info glass hidden');
  private infoFor = '';
  private infoLive: { status: HTMLElement; bar: HTMLElement; pause?: HTMLButtonElement } | null = null;
  private placeBar = el('div', 'place glass hidden');
  private toasts = el('div', 'toasts');
  private speedBtns: HTMLButtonElement[] = [];
  private speed = 1;
  private selected: number | null = null;
  private modal: HTMLElement | null = null;
  private root = el('div');

  constructor(private game: Game, public cb: HudCallbacks, private settings: HudSettings) {
    this.root.id = 'gamehud';
    this.fab = button('fab primary', t('build'), () => this.toggleMenu(), UI.hammer);
    this.renderAll();
    document.body.append(this.root);
  }

  /** (Re)faz a interface toda: no arranque e quando muda a língua. */
  private renderAll() {
    this.goalKey = this.infoFor = this.adviceKey = '';
    this.root.replaceChildren();
    this.res.clear();

    // Em cima: recursos ao meio, gente, defesa e incursões à direita.
    const top = el('header', 'top');
    const bar = el('div', 'bar glass');
    for (const group of [['madeira', 'pedra'], ['cereal', 'farinha', 'pao'], ['cortica', 'moeda', 'armas']] as Resource[][]) {
      const g = el('div', 'group');
      for (const r of group) {
        const chip = el('span', 'chip'), n = el('b', '', '0');
        chip.title = tk('r_' + r); chip.append(icon(RES_ICON[r]), n);
        this.res.set(r, { chip, n, v: NaN }); g.append(chip);
      }
      bar.append(g);
    }
    const side = el('div', 'bar glass');
    const people = el('span', 'chip'); people.title = t('tipPeople'); people.append(icon(UI.people), this.pop);
    const defence = el('span', 'chip'); defence.title = t('tipDefence'); defence.append(icon(UI.shield), this.def);
    this.raidChip.replaceChildren(icon(UI.swords), this.raid); this.raidChip.title = t('tipRaid');
    this.raidChip.onclick = () => this.cb.onRaid();
    side.append(people, defence, this.raidChip, button('icon', '', () => this.openSettings(), UI.gear, t('settings')));
    top.append(bar, side);

    // Velocidade (em baixo à esquerda) e câmara (em baixo à direita).
    const sp = el('div', 'speed glass');
    this.speedBtns = SPEEDS.map(v => {
      const b = button('', v > 1 ? `${v}×` : '', () => { this.cb.onSpeed(v); this.setSpeed(v); }, v === 0 ? UI.pause : v === 1 ? UI.play : undefined, v ? `${t('speed')} ${v}×` : t('pause'));
      sp.append(b);
      return b;
    });
    const cam = el('div', 'camctl glass');
    cam.append(
      button('icon', '', () => this.cb.onZoom(0.7), UI.plus, t('zoomIn')), button('icon', '', () => this.cb.onZoom(1.43), UI.minus, t('zoomOut')),
      button('icon', '', () => this.cb.onRotate(1), UI.rotL, t('rotL')), button('icon', '', () => this.cb.onRotate(-1), UI.rotR, t('rotR')),
      button('icon', '', () => this.cb.onHome(), UI.home, t('home')));

    this.fab.lastElementChild!.textContent = t('build');
    this.renderDock();
    this.dock.classList.toggle('hidden', !wide());
    this.fab.classList.toggle('hidden', wide());
    this.left.replaceChildren(this.goals, this.advice);
    this.root.append(top, this.left, this.info, sp, cam, this.fab, this.dock, this.tip, this.placeBar, this.toasts);
    this.setSpeed(this.speed);
    this.update();
  }

  // ---------- Construir ----------

  private costRow(cost: Partial<Stock>, cls = 'cost') {
    const row = el('span', cls);
    for (const [r, n] of Object.entries(cost) as [Resource, number][]) { const c = el('span', 'c'); c.dataset.r = r; c.dataset.n = String(n); c.append(icon(RES_ICON[r]), el('b', '', String(n))); row.append(c); }
    return row;
  }

  private renderDock() {
    const tabs = el('nav', 'tabs');
    TABS.forEach(([id], i) => {
      const b = button(i === this.tab ? 'on' : '', tk('tab_' + id), () => { this.tab = i; this.renderDock(); this.update(); });
      b.dataset.tab = id;
      tabs.append(b);
    });
    tabs.append(button('icon shut', '', () => this.toggleMenu(false), UI.close, t('close')));
    this.cards.replaceChildren();
    for (const type of TABS[this.tab][1]) {
      const card = el('button', 'card');
      card.dataset.type = type;
      card.append(thumb(type, 'pic'), el('span', 'name', tk('b_' + type)), this.costRow(BUILDINGS[type].cost), el('span', 'badge'));
      card.onclick = () => { if (!wide()) this.toggleMenu(false); this.tip.classList.add('hidden'); this.cb.onPick(type); };
      card.onpointerenter = e => { if (e.pointerType === 'mouse') this.showTip(type, card); };
      card.onpointerleave = () => this.tip.classList.add('hidden');
      this.cards.append(card);
    }
    // Estradas e muralhas não são edifícios: abrem a ferramenta de desenhar no chão.
    const tool = { vila: 'rua', defesa: 'muralha' }[TABS[this.tab][0]] as Tool | undefined;
    if (tool) {
      const card = el('button', 'card tool'), price = el('span', 'cost');
      card.dataset.tool = tool;
      if (tool === 'rua') price.append(el('small', '', t('free')));
      else price.append(icon(RES_ICON.pedra), el('small', '', t('wallPrice')));
      card.append(thumb(tool === 'rua' ? 'estrada' : 'muralha', 'pic'), el('span', 'name', t(tool === 'rua' ? 'road' : 'wall')), price, el('span', 'badge'));
      card.onclick = () => { if (!wide()) this.toggleMenu(false); this.tip.classList.add('hidden'); this.cb.onTool(tool, 'make'); };
      if (tool === 'muralha') {
        card.onpointerenter = e => { if (e.pointerType === 'mouse') this.placeTip(card, el('h3', '', t('wall')), el('p', '', t('d_muralha'))); };
        card.onpointerleave = () => this.tip.classList.add('hidden');
      }
      this.cards.append(card);
    }
    this.dock.replaceChildren(tabs, this.cards);
  }

  private flowRow(type: BuildingType) {
    const def = BUILDINGS[type], row = el('div', 'flow');
    if (def.inputs) row.append(this.costRow(def.inputs, 'io'), icon(UI.arrow));
    if (def.outputs) row.append(this.costRow(def.outputs, 'io'));
    if (def.recruits) { const c = el('span', 'io'), q = el('span', 'c'); q.append(icon(RES_ICON.soldado), el('b', '', '1')); c.append(q); row.append(c); }
    if (def.cycle) row.append(el('small', '', t('every', { n: def.cycle })));
    return row;
  }

  private showTip(type: BuildingType, at: HTMLElement) {
    const def = BUILDINGS[type];
    const kids: Node[] = [el('h3', '', tk('b_' + type)), el('p', '', tk('d_' + type))];
    if (def.cycle) kids.push(this.flowRow(type));
    if (def.perks) kids.push(this.stageList());
    this.placeTip(at, ...kids);
  }

  /** As fases do castelo e o que cada uma traz; as feitas levam um visto. */
  private stageList() {
    const l = el('ol', 'stages'), n = this.game.count('castelo');
    BUILDINGS.castelo.perks!.forEach((_, k) => {
      const li = el('li', k < n ? 'done' : ''), text = el('span'), mark = el('i', 'mark', k < n ? undefined : String(k + 1));
      if (k < n) mark.innerHTML = UI.check;
      text.append(el('b', '', tk(`cs_${k + 1}`)), el('small', '', tk(`cp_${k + 1}`)));
      li.append(mark, text); l.append(li);
    });
    return l;
  }

  private placeTip(at: HTMLElement, ...kids: Node[]) {
    this.tip.replaceChildren(...kids);
    this.tip.classList.remove('hidden');
    const r = at.getBoundingClientRect(), w = this.tip.offsetWidth;
    this.tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    this.tip.style.bottom = `${innerHeight - r.top + 46}px`;
  }

  /** Abre ou fecha o menu de construção. */
  toggleMenu(open = this.dock.classList.contains('hidden')) {
    this.dock.classList.toggle('hidden', !open);
    this.fab.classList.toggle('hidden', open);
    this.tip.classList.add('hidden');
    if (open && !wide()) this.select(null);
    this.update();
  }

  /** Vai ao separador deste edifício e faz o cartão piscar. */
  private suggest(type: BuildingType) {
    this.tab = TABS.findIndex(([, l]) => l.includes(type));
    this.renderDock();
    this.toggleMenu(true);
    this.cards.querySelector(`[data-type=${type}]`)?.classList.add('pulse');
  }

  setSpeed(v: number) { this.speed = v; this.speedBtns.forEach((b, i) => b.classList.toggle('on', SPEEDS[i] === v)); }

  /** Barra de colocação. Com rato basta clicar no mapa; com o dedo escolhe-se o sítio e confirma-se. */
  placing(type: BuildingType | null, err?: PlaceError | 'none' | null, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches) {
    this.root.classList.toggle('building', !!type);
    this.placeBar.classList.toggle('hidden', !type);
    this.tip.classList.add('hidden');
    if (!type) return;
    const def = BUILDINGS[type], lack = (Object.keys(def.cost) as Resource[]).filter(r => this.game.s.stock[r] < def.cost[r]!);
    const msg = el('p', err ? 'bad' : '');
    const phase = this.game.count(type, false) + 1;
    if (err === 'cost') {
      msg.append(t('missing')); for (const r of lack) msg.append(' ', String(Math.ceil(def.cost[r]! - this.game.s.stock[r])), icon(RES_ICON[r]));
      // Se ninguém o produz, diz onde se arranja.
      const c = supply(this.game, lack[0]); if (c) msg.append('. ', c.why === 'none' || c.why === 'lack' ? t('from', { b: tk('b_' + maker(lack[0])) }) : reason(c));
    } else msg.textContent = err === 'none' ? t('noSpot') : err ? tk('e_' + err) : def.stages ? `${tk('cs_' + phase)}. ${tk('cp_' + phase)}.` : mouse ? t('clickToPlace') : err === null ? t('tapAgain') : t('tapToPlace');
    const text = el('div', 'text'); text.append(el('h3', '', this.label(type)), msg);
    const ok = button('primary', t('build'), () => this.cb.onConfirm(), UI.check); ok.disabled = err !== null;
    this.placeBar.replaceChildren(thumb(type, 'pic'), text);
    if (!def.stages) this.placeBar.append(button('ghost', t('turn'), () => this.cb.onTurn(), UI.rotR));
    if (!mouse || def.stages) this.placeBar.append(ok);
    this.placeBar.append(button('ghost', t('cancel'), () => this.cb.onCancel(), UI.close));
  }

  /** Barra da ferramenta de estradas ou de muralhas: fazer ou apagar, e o que se está a desenhar. */
  toolBar(what: Tool, mode: 'make' | 'erase', err?: string | null, note?: string) {
    const touch = matchMedia('(pointer: coarse)').matches, wall = what === 'muralha', key = `${what}${mode}`;
    this.root.classList.add('building');
    this.placeBar.classList.remove('hidden');
    this.tip.classList.add('hidden');
    const text = err ? tk('e_' + err) : note ?? (wall ? mode === 'erase' ? t('wallErase') : this.game.walls.inner.size ? t('wallShut', { n: this.game.walls.sheltered }) : t(touch ? 'wallHintTouch' : 'wallHint')
      : mode === 'erase' ? t('eraseHint') : t(touch ? 'roadHintTouch' : 'roadHint'));
    if (this.placeBar.dataset.tool !== key || !this.placeBar.querySelector('.seg')) {
      this.placeBar.dataset.tool = key;
      const box = el('div', 'text'); box.append(el('h3', '', t(wall ? 'wall' : 'road')), el('p'));
      const seg = el('div', 'seg');
      for (const [m, svg, name] of [['make', wall ? UI.wall : UI.road, 'roadMake'], ['erase', UI.trash, 'roadErase']] as const) seg.append(button(m === mode ? 'on' : '', t(name), () => { if (m !== mode) this.cb.onTool(what, m); }, svg));
      this.placeBar.replaceChildren(thumb(wall ? 'muralha' : 'estrada', 'pic'), box, seg);
      if (wall && mode === 'make') this.placeBar.append(button('ghost', t('wallTrace'), () => this.cb.onTrace(), UI.flag));
      this.placeBar.append(button('ghost', t('done'), () => this.cb.onCancel(), UI.check));
    }
    const p = this.placeBar.querySelector('p')!;
    p.className = err ? 'bad' : ''; p.textContent = text;
  }

  /** Nome do edifício; nas obras por fases, com a fase que vem a seguir. */
  private label(type: BuildingType) {
    const n = BUILDINGS[type].stages, k = n ? this.game.count(type, false) : 0;
    return n && k < n ? `${tk('b_' + type)} · ${k + 1}/${n}` : tk('b_' + type);
  }

  // ---------- Objetivos ----------

  private taskLabel(k: Task) {
    return k.kind === 'build' ? tk('b_' + k.type) : k.kind === 'stock' ? tk('r_' + k.res) : k.kind === 'settlers' ? t('settlers') : k.kind === 'soldiers' ? t('soldiers') : k.kind === 'walled' ? t('walled') : t('raidsRepelled');
  }

  private renderGoals() {
    const i = this.game.s.goal, g = GOALS[i];
    const prog = g ? g.tasks.map(k => taskProgress(k, this.game)) : [];
    const key = `${i}:${prog.join()}`;
    if (key === this.goalKey) return;
    this.goalKey = key;
    const shut = this.goals.classList.contains('shut');
    this.goals.replaceChildren();
    const head = el('button', 'head');
    head.onclick = () => this.goals.classList.toggle('shut');
    const ttl = el('div'); ttl.append(el('small', '', g ? t('goalN', { n: i + 1, of: GOALS.length }) : t('goalsDone')), el('h2', '', g ? tk('g_' + g.id) : t('freePlay')));
    head.append(icon(UI.flag), ttl, icon(UI.chevron, 'ic chev'));
    this.goals.append(head);
    this.goals.classList.toggle('shut', shut);
    if (!g) return;
    const body = el('div', 'body');
    body.append(el('p', '', tk('gh_' + g.id)));
    g.tasks.forEach((k, j) => {
      const done = prog[j] >= k.n, row = el('button', done ? 'task done' : 'task');
      const mark = el('i', 'mark'); if (done) mark.innerHTML = UI.check;
      const bar = el('span', 'track'), fill = el('span', 'fill'); fill.style.width = `${(100 * prog[j]) / k.n}%`; bar.append(fill);
      row.append(mark, el('span', 'what', this.taskLabel(k)), el('b', '', `${prog[j]}/${k.n}`), bar);
      const type = k.kind === 'build' ? k.type : k.kind === 'settlers' ? 'casa' : k.kind === 'soldiers' ? 'quartel' : null;
      if (type && !done) { row.classList.add('go'); row.title = t('showMe'); row.onclick = () => this.suggest(type); }
      if (k.kind === 'walled' && !done) { row.classList.add('go'); row.onclick = () => this.cb.onTool('muralha', 'make'); }
      body.append(row);
    });
    const rw = Object.keys(g.reward ?? {}).length ? this.costRow(g.reward!, 'reward') : null;
    if (rw) { rw.prepend(t('reward')); body.append(rw); }
    this.goals.append(body);
  }

  // ---------- Avisos: o problema, a causa e um botão para resolver ----------

  private fixButton(f: Fix, cls = 'fix') {
    return button(cls, tk('fix_' + f.kind, f.kind === 'build' ? { b: tk('b_' + f.type) } : undefined), () => this.cb.onFix(f), FIX_ICON[f.kind]);
  }

  private renderAdvice() {
    const now = performance.now(), found = advise(this.game), alive = new Set<string>();
    // O que passa num instante (um moinho à espera do próximo saco) não chega a aparecer.
    const list = found.filter(a => {
      const id = a.id + JSON.stringify(a.title ?? '') ;
      alive.add(id);
      if (!this.adviceSince.has(id)) this.adviceSince.set(id, now);
      return a.bad || now - this.adviceSince.get(id)! > 4000;
    });
    for (const id of this.adviceSince.keys()) if (!alive.has(id)) this.adviceSince.delete(id);
    if (list.length < 2) this.allAdvice = false;
    const key = JSON.stringify([list, this.allAdvice]);
    if (key === this.adviceKey) return;
    this.adviceKey = key;
    // Em ecrãs baixos não cabem os dois: o aviso recolhe o objetivo, que volta quando o aviso passar.
    if (innerHeight < 720 && this.advice.classList.contains('hidden') === list.length > 0) this.goals.classList.toggle('shut', list.length > 0);
    this.advice.classList.toggle('hidden', !list.length);
    this.advice.replaceChildren(...(this.allAdvice ? list : list.slice(0, 1)).map(a => {
      const e = el('div', a.bad ? 'adv bad' : 'adv'), text = el('div');
      text.append(el('b', '', tk('a_' + a.id, words(a.title))), el('p', '', reason(a)));
      if (a.fix) text.append(this.fixButton(a.fix));
      e.append(icon(UI.warn), text);
      return e;
    }));
    if (list.length > 1) this.advice.append(button('more', this.allAdvice ? t('close') : t('moreAdvice', { n: list.length - 1 }), () => { this.allAdvice = !this.allAdvice; this.renderAdvice(); }));
  }

  /** Solução do aviso mais urgente deste tipo, para pôr na mensagem que passa no ecrã. */
  remedy(id: string): Cause | undefined { return advise(this.game).find(a => a.id === id); }

  // ---------- Edifício escolhido ----------

  select(id: number | null) {
    this.selected = id;
    this.infoFor = '';
    this.info.classList.toggle('hidden', id === null);
    if (id !== null && !wide()) { this.dock.classList.add('hidden'); this.fab.classList.remove('hidden'); }
    this.update();
  }

  private renderInfo() {
    const b = this.game.s.buildings.find(q => q.id === this.selected);
    if (!b) { this.select(null); return; }
    const def = BUILDINGS[b.type], done = b.built >= 1;
    const why = done ? stuck(this.game, b) : null, fix = why?.fix && !(why.fix.kind === 'look' && why.fix.id === b.id) && why.why !== 'paused' ? why.fix : undefined;
    const key = `${b.id}${done}${why ? why.why + JSON.stringify([why.vars, fix]) : ''}`;
    if (this.infoFor !== key) { // só o estado muda a cada passo; os botões ficam (e as confirmações armadas também)
      this.infoFor = key;
      const head = el('div', 'head'); head.append(thumb(b.type, 'pic'), el('h2', '', tk('b_' + b.type)), button('icon', '', () => this.select(null), UI.close, t('close')));
      const status = el('p', 'status'), bar = el('span', 'track'), fill = el('span', 'fill'); bar.append(fill);
      this.info.replaceChildren(head, el('p', 'desc', tk('d_' + b.type)));
      if (def.cycle) this.info.append(this.flowRow(b.type));
      if (def.perks) this.info.append(this.stageList());
      this.info.append(status, bar);
      if (why && why.why !== 'garrison' && why.why !== 'paused') { this.info.append(el('p', 'why', reason(why))); if (fix) this.info.append(this.fixButton(fix)); }
      const acts = el('div', 'acts');
      this.infoLive = { status, bar: fill };
      if (done && def.cycle) { const p = button('ghost', '', () => { this.cb.onPause(b.id); this.update(); }, UI.pause); p.append(el('span')); this.infoLive.pause = p; acts.append(p); }
      if (b.type !== 'camara' && !def.stages) {
        const d = button('ghost danger', t('demolish'), () => { if (armed(d, t('sure'))) { this.cb.onDemolish(b.id); this.select(null); } }, UI.trash);
        acts.append(d);
      }
      if (acts.children.length) this.info.append(acts);
    }
    const live = this.infoLive!;
    const f = !done ? b.built : b.working && def.cycle ? b.progress / def.cycle : 0;
    live.status.textContent = !done ? `${t('st_building')} · ${Math.floor(b.built * 100)}%` : b.paused && !b.working ? t('st_paused') : b.workers < def.workers ? t('st_noWorker')
      : b.working ? t('st_working') : def.recruits && this.game.s.soldiers >= this.game.garrison ? t('st_full') : def.inputs ? t('st_waiting') : t('st_idle');
    live.bar.style.width = `${f * 100}%`;
    live.bar.parentElement!.classList.toggle('hidden', !f);
    if (live.pause) { live.pause.lastElementChild!.textContent = b.paused ? t('resume') : t('stop'); live.pause.firstElementChild!.innerHTML = b.paused ? UI.play : UI.pause; }
  }

  // ---------- Avisos e janelas ----------

  toast(msg: string, kind: 'info' | 'bad' | 'good' | 'gold' = 'info', how?: Cause) {
    const e = el('div', `toast ${kind}`), stay = how ? 9000 : kind === 'gold' ? 6500 : 4200;
    e.append(el('span', '', msg));
    // Más notícias trazem a solução.
    if (how) { if (how.why) e.append(el('small', '', reason(how))); if (how.fix) { const b = this.fixButton(how.fix, 'act'); b.addEventListener('click', () => e.remove()); e.append(b); } }
    this.toasts.prepend(e);
    setTimeout(() => e.classList.add('out'), stay);
    setTimeout(() => e.remove(), stay + 600);
    while (this.toasts.children.length > 3) this.toasts.lastChild!.remove();
  }

  /** Fecha a janela aberta; diz se havia alguma. */
  closeModal(): boolean { const m = this.modal; m?.remove(); this.modal = null; return !!m; }
  get modalOpen() { return !!this.modal; }

  private open(cls: string, ...kids: (Node | string)[]) {
    this.closeModal();
    const back = el('div', 'modal'), box = el('div', `sheet glass ${cls}`);
    box.append(...kids); back.append(box);
    back.onclick = e => { if (e.target === back && cls !== 'intro') this.closeModal(); };
    this.modal = back;
    document.body.append(back);
  }

  private controls() {
    const c = el('div', 'controls'), touch = matchMedia('(pointer: coarse)').matches;
    for (const k of touch ? ['tPan', 'tZoom', 'tTap', 'tRoad'] : ['cPan', 'cZoom', 'cRot', 'cKeys', 'cTurn', 'cRoad']) { const [a, b] = tk(k).split('|'), r = el('div'); r.append(el('b', '', a), el('span', '', b)); c.append(r); }
    return c;
  }

  /** Abertura: o que se quer do jogador e como se mexe no mapa. */
  intro(start: () => void) {
    const steps = el('ol', 'steps');
    for (const k of ['intro1', 'intro2', 'intro3']) steps.append(el('li', '', tk(k)));
    this.open('intro', el('h1', '', 'Raia'), el('p', 'lead', t('introLead')), steps, this.controls(), button('primary big', t('start'), () => { this.closeModal(); start(); }, UI.flag));
  }

  victory(after: () => void) {
    const s = this.game.s;
    this.open('intro', el('h1', '', t('winTitle')), el('p', 'lead', t('winText', { m: Math.round(s.time / 60), c: s.settlers, r: s.raidsSurvived })),
      button('primary big', t('keepPlaying'), () => { this.closeModal(); after(); }, UI.play), button('ghost', t('newGame'), () => this.cb.onNewGame()));
  }

  private openSettings() {
    const seg = (label: string, opts: [string, string][], cur: string, set: (v: string) => void) => {
      const r = el('div', 'row'), s = el('div', 'seg');
      for (const [v, name] of opts) s.append(button(v === cur ? 'on' : '', name, () => { if (v !== cur) set(v); }));
      r.append(el('span', '', label), s);
      return r;
    };
    const vol = (what: 'fx' | 'music') => {
      const r = el('label', 'row'), i = el('input'), s = this.settings.sound;
      i.type = 'range'; i.min = '0'; i.max = '100'; i.value = String(Math.round((s?.volume[what] ?? 0) * 100));
      i.oninput = () => s?.setVolume(what, +i.value / 100);
      r.append(el('span', '', t(what === 'fx' ? 'volFx' : 'volMusic')), i);
      return r;
    };
    const ng = button('ghost danger', t('newGame'), () => { if (armed(ng, t('newGameConfirm'))) this.cb.onNewGame(); });
    const head = el('div', 'head'); head.append(el('h2', '', t('settings')), button('icon', '', () => this.closeModal(), UI.close, t('close')));
    this.open('settings', head,
      seg(t('language'), [['pt', 'Português'], ['en', 'English']], getLang(), v => { setLang(v as 'pt' | 'en'); this.renderAll(); this.openSettings(); }),
      seg(t('quality'), [['high', t('high')], ['low', t('low')]], this.settings.quality, v => this.settings.setQuality(v as 'high' | 'low')),
      vol('fx'), vol('music'),
      el('h3', '', t('controls')), this.controls(), ng, el('small', 'credits', `${t('credits')} · ${this.settings.stats()} ${t('trees')}`));
  }

  // ---------- Atualização (4 vezes por segundo) ----------

  update() {
    const g = this.game, s = g.s;
    for (const r of RESOURCES) {
      const e = this.res.get(r)!, v = Math.floor(s.stock[r]);
      if (v === e.v) continue;
      if (v > e.v) { e.chip.classList.remove('up'); void e.chip.offsetWidth; e.chip.classList.add('up'); }
      e.v = v; e.n.textContent = String(v);
    }
    this.pop.textContent = `${s.settlers + s.soldiers}/${g.housing}`;
    this.pop.parentElement!.classList.toggle('low', s.settlers + s.soldiers >= g.housing);
    const defence = g.war.defence, next = g.war.next, eta = g.war.arrives;
    this.def.textContent = String(Math.floor(defence));
    const f = s.raids.find(r => r.fight);
    this.raid.textContent = f ? t('fightNow', { a: standing(f), b: Math.floor(defence) }) : eta !== null ? `${t('raidNow')} ${clock(eta)}` : clock(next.seconds);
    this.raidChip.classList.toggle('now', s.raids.length > 0);
    this.raidChip.classList.toggle('low', !s.raids.length && next.seconds < 90 && next.strength > defence);
    this.renderGoals();
    this.renderAdvice();

    // Cartões: esbatidos sem materiais, com a fase das obras e o que o objetivo pede agora.
    const goal = GOALS[s.goal], wanted = new Set(goal?.tasks.filter(k => k.kind === 'build' && taskProgress(k, g) < k.n).map(k => (k as { type: BuildingType }).type));
    this.cards.querySelectorAll<HTMLButtonElement>('.card[data-type]').forEach(c => {
      const type = c.dataset.type as BuildingType, def = BUILDINGS[type], n = g.count(type, false);
      c.classList.toggle('poor', !g.affordable(def.cost));
      c.classList.toggle('want', wanted.has(type));
      c.disabled = !!def.stages && n >= def.stages;
      (c.querySelector('.badge') as HTMLElement).textContent = def.stages ? `${n}/${def.stages}` : n ? String(n) : '';
      c.querySelectorAll<HTMLElement>('.cost .c').forEach(q => q.classList.toggle('lack', s.stock[q.dataset.r as Resource] < Number(q.dataset.n)));
    });
    const wall = !!goal?.tasks.some(k => k.kind === 'walled' && taskProgress(k, g) < k.n), wc = this.cards.querySelector('[data-tool=muralha]');
    if (wc) { wc.classList.toggle('want', wall); wc.querySelector('.badge')!.textContent = g.walls.at.size ? `${Math.round((100 * g.walls.built.size) / g.walls.at.size)}%` : ''; }
    this.dock.querySelectorAll<HTMLElement>('[data-tab]').forEach((b, i) => b.classList.toggle('want', TABS[i][1].some(q => wanted.has(q)) || (wall && TABS[i][0] === 'defesa')));
    if (this.selected !== null) this.renderInfo();
  }
}

/** Confirmação sem diálogos do browser: o primeiro toque arma, o segundo confirma. */
function armed(btn: HTMLButtonElement, question: string): boolean {
  if (btn.dataset.armed) return true;
  const label = btn.lastElementChild!, orig = label.textContent;
  btn.dataset.armed = '1'; label.textContent = question; btn.classList.add('armed');
  setTimeout(() => { delete btn.dataset.armed; label.textContent = orig; btn.classList.remove('armed'); }, 3000);
  return false;
}
