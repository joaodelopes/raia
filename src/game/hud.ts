import { FIELD, RESOURCES, BUILDINGS, BuildingType, LEVELS, TOP_ERA, Resource, Stock, type Upgrade } from '../sim/data';
import { Game, PlaceError, type Building } from '../sim/game';
import { pathDone, taskProgress, type Task } from '../sim/goals';
import { centuryName, clock, hasOwn, hasText, isTown, landName, getLang, place, setLang, t, tk } from '../i18n';
import { level, setLevel } from '../level';
import { button, el, icon } from './dom';
import { CORPS_ICON, RES_ICON, UI } from './icons';
import { LORD_MEDAL, SEASON_MEDAL, TROPHY_MEDAL } from './medals';
import { chip, type Door } from './door';
import type { Court } from './court';
import type { Prestige } from './prestige';
import { Captains, type OrderRow } from './captains';
import { MEAL, MEALS, TREATS, type Meal } from '../sim/meals';
import { levelRow } from './level-row';
import { advise, maker, stuck, supply, type Cause, type Fix, type Vars } from '../sim/advice';
import { HAVOC } from '../sim/havoc';
import { standing, type OrderError, type Survey } from '../sim/war';
import { BEATEN, BEATS, CORPS, answerTo, headcount, type Corps, type Mix } from '../sim/corps';
import { CELL } from '../sim/grid';
import type { Step } from '../sim/undo';
import { DEALS, TRADE } from '../sim/trade';
import { RIVAL, type Load } from '../sim/rivals';
import { SCORE_CAP, SCORE_KINDS, TROPHIES, TROPHY, feats, scoreOf, trophies } from '../sim/score';
import { SEATS } from '../sim/seats';
import type { Player, Session } from '../net/session';
import type { Table } from '../net/table';
import { RAIA } from '../sim/castile';
import { ERAS, century, unlocked } from '../sim/eras';
import { SEASONS, YEAR } from '../sim/seasons';
import { store } from '../store';
import type { ChapterId } from '../sim/chapters';
import { SIDE_COLOR } from './frontier';

export interface HudCallbacks {
  onPick(type: BuildingType): void;
  onConfirm(): void;
  onCancel(): void;
  onDemolish(id: number): void;
  onPause(id: number): void;
  onSpeed(speed: number): void;
  onNewGame(): void;
  onTitle(): void;
  onTool(what: Tool, mode: 'make' | 'erase'): void;
  onTrace(): void;
  onFix(fix: Fix): void;
  onTrade(what: TradeAct, id?: string): void;
  onRival(what: RivalAct, id: string, a?: number | [Load, Load]): void;
  onTurn(): void;
  onRotate(dir: number): void;
  onZoom(f: number): void;
  onHome(): void;
  onRaid(): void;
  onPost(what: PostAct, id: string, men?: number): void;
  /** Começar as obras da época seguinte. */
  onEra(): void;
  onUndo(): void;
  /** Pegar num edifício para o mudar de sítio. */
  onMove(id: number): void;
  /** Passa a treinar outro tipo de soldado neste quartel. */
  onDrill(id: number, k: Corps): void;
  onUpgrade(id: number): void;
  /** Uma ordem à guarnição ou, com número, a uma companhia. */
  onOrder(what: OrderAct, id?: number): void;
  /** Contratar um capitão; quantos homens leva e de que tipo os prefere (`null`: de todos). */
  onHire(who: string): void;
  onBand(id: number, set: { size?: number; prefer?: Corps | null }): void;
  /** Dar merenda a uma oficina, ou a todas (sem nada, deixa de se dar). */
  onMeal(id: number | null, m?: Meal): void;
  /** Mostrar ou esconder o mapa pequeno. */
  onMap(): void;
  /** Voltar a ver o guia dos primeiros minutos. */
  onGuide(): void;
}
/** Ordens à tropa: esperar num sítio (escolhe-se no mapa), ir ao encontro deles ou voltar para a vila. */
export type OrderAct = 'hold' | 'attack' | 'back';
/** O que se pode fazer com uma atalaia. */
export type PostAct = 'see' | 'send' | 'recall';
/** O que se pode fazer com os outros jogadores. */
export type RivalAct = 'see' | 'attack' | 'peace' | 'noPeace' | 'swap' | 'yes' | 'no';
/** O que se pode fazer com os vizinhos. */
export type TradeAct = 'send' | 'repeat' | 'gift' | 'help' | 'truce';
/** O que se desenha no chão, quadrado a quadrado. */
export type Tool = 'rua' | 'muralha';
/** Definições que vivem fora do jogo (qualidade gráfica, medições). */
export type Quality = 'auto' | 'high' | 'low';
/** `quality` é a escolha do jogador; `high` diz se se está a desenhar em qualidade alta. */
export interface HudSettings { quality: Quality; high: boolean; setQuality(q: Quality): void; stats(): string; sound?: { volume: { fx: number; music: number }; setVolume(what: 'fx' | 'music', v: number): void }; campaign?: HudCampaign }
/** O capítulo que se está a jogar: número, o que herdou dos outros, o que lhes vai deixar e para onde se segue (`go` sem nada volta ao ecrã da campanha). */
export interface HudCampaign { n: number; year: number; gift: Partial<Stock>; legacy: Partial<Stock>; last: boolean; next?: { id: ChapterId; name: string }; go(id?: ChapterId): void }

/** Separadores do menu de construção, pela ordem em que fazem falta. */
let TABS: [string, BuildingType[]][] = [
  ['vila', ['casa', 'lenhador', 'pedreira']],
  ['comida', ['quinta', 'moinho', 'padaria', 'queijaria', 'fumeiro', 'adega']],
  ['beleza', ['fonte', 'pelourinho', 'cruzeiro', 'jardim', 'igreja', 'misericordia', 'paco']], // o que dá prestígio
  ['comercio', ['corticeiro', 'mercado', 'estalagem', 'lagar']],
  ['defesa', ['armeiro', 'quartel', 'comenda', 'torre', 'castelo', 'polvorista', 'fundicao', 'baluarte']],
  ['raia', []], // as atalaias e o que Castela anda a fazer
  ['vizinhos', []] // récuas, amizade e tréguas
];
const SPEEDS = [0, 1, 2, 4];
/** Bens que só se conhecem mais tarde: não ocupam lugar na barra antes disso. */
const LATER: Partial<Record<Resource, number>> = { azeite: 1, polvora: 1, canhao: 2 };

const thumb = (type: BuildingType | 'estrada' | 'muralha' | 'mula', cls: string) => {
  const e = el('img', cls);
  e.src = `${import.meta.env.BASE_URL}ui/${type}.webp`; e.alt = ''; e.draggable = false;
  return e;
};
/** Nomes próprios nos textos dos avisos. */
const words = (v: Vars = {}) => {
  const out: Record<string, string | number> = {};
  if (v.b) out.b = tk('b_' + v.b);
  if (v.c) out.c = tk('b_' + v.c);
  if (v.r) out.r = tk('r_' + v.r).toLowerCase();
  if (v.n !== undefined) out.n = v.n;
  if (v.d !== undefined) out.d = v.d;
  if (v.p !== undefined) out.p = v.p;
  if (v.o !== undefined) out.o = place(v.o);
  if (v.e !== undefined) out.e = tk('eraIn_' + v.e);
  if (v.k) out.c = tk('co_' + v.k).toLowerCase();
  return out;
};
/** O nome de um tipo de tropa numa época: lanceiros, e mais tarde piqueiros. */
export const corpsName = (k: Corps, era: number, one = false) => tk(`${one ? 'c1' : 'co'}_${k}_${era}`);
export const reason = (c: Cause) => (c.why ? tk('w_' + c.why, words(c.vars)) : '');
const FIX_ICON: Record<Fix['kind'], string> = { scores: UI.flag, build: UI.hammer, look: UI.home, resume: UI.play, move: UI.people, wall: UI.wall, raid: UI.swords, relief: UI.flag, trade: UI.hands, truce: UI.flag, rivals: UI.people, raia: UI.flag, sortie: UI.swords, era: UI.crown, orders: UI.flag, improve: UI.up, drill: RES_ICON.soldado, bell: UI.bell, chase: UI.swords, mend: UI.hammer, pride: UI.star, captain: UI.helm, meal: UI.meal };
/** Um número com uma casa decimal, à maneira de cada língua. */
const num = (v: number) => (Math.round(v * 10) / 10).toLocaleString(getLang());
/** Hipóteses de ganhar, em palavras e em cor. */
const chance = (k: number) => (k < 0.15 ? 0 : k < 0.45 ? 1 : k < 0.7 ? 2 : k < 0.95 ? 3 : 4);
/** Nome do nível de um edifício: as casas têm nome próprio em cada um. */
export const levelName = (type: BuildingType, n: number) => (hasText(`lv_${type}_${n}`) ? tk(`lv_${type}_${n}`) : t('levelN', { n }));
const wide = () => innerWidth >= 1024 && innerHeight >= 620;
const MAP_KEY = 'raia.minimapa';

/** Interface do jogo em HTML por cima do mapa: serve rato e dedos, e diz sempre qual é o próximo passo. */
export class Hud {
  /** Os petiscos todos juntos: o desenho é o do que houver mais. */
  private treats = el('span', 'chip treats hidden'); private treatKey = '';
  private res = new Map<Resource, { chip: HTMLElement; n: HTMLElement; v: number }>();
  private pop = el('b'); private def = el('b'); private raid = el('b');
  private raidChip = el('button', 'chip raid');
  /** Ao cimo, à esquerda: a época, o século e o ano. */
  private age = el('button', 'era glass'); private ageKey = '';
  private goals = el('section', 'goals glass');
  private goalKey = '';
  private advice = el('section', 'advice glass hidden');
  private adviceKey = '';
  private allAdvice = false;
  private adviceSince = new Map<string, number>();
  private left = el('div', 'left');
  /** O cartão do guia, enquanto o houver: fica por cima dos objetivos. */
  private door: Door | null = null;
  private court: Court | null = null;
  private fame: Prestige | null = null; private starChip = el('button', 'chip star'); private star = el('b');
  private guide: HTMLElement | null = null; private marks: HTMLElement[] = [];
  private dock = el('section', 'dock glass');
  private cards = el('div', 'cards');
  private tab = 0;
  private tip = el('div', 'tip glass hidden');
  private fab: HTMLButtonElement;
  private info = el('aside', 'info glass hidden');
  private infoFor = '';
  private infoLive: { status: HTMLElement; bar: HTMLElement; pause?: HTMLButtonElement; up?: { text: HTMLElement; bar: HTMLElement }; harm?: { text: HTMLElement; bar: HTMLElement } } | null = null;
  private placeBar = el('div', 'place glass hidden');
  readonly toasts = el('div', 'toasts');
  /** Porque é que não dá, ao pé do rato. */
  private whyTip = el('div', 'why-tip hidden');
  /** O rato está em cima do mapa (e não de um botão)? */
  pointing = false;
  private speedBtns: HTMLButtonElement[] = [];
  /** Em baixo à esquerda: a velocidade, desfazer e a tropa. */
  private deck = el('div', 'deck'); private undoBtn!: HTMLButtonElement; private troopBtn!: HTMLButtonElement; private mapBtn!: HTMLButtonElement;
  private captains: Captains; private troops = el('section', 'troops glass hidden'); private troopKey = ''; private troopLive: (() => void)[] = [];
  /** O edifício que está na mão já existe: é uma mudança de sítio. */
  moving = false;
  private speed = 1;
  private selected: number | null = null;
  private modal: HTMLElement | null = null;
  readonly root = el('div');

  /** Nomes por cima do mapa: as vilas dos jogadores, na sala, ou as atalaias e as vilas de Castela. */
  readonly tags = el('div', 'tags');

  /** Escolher soldados com o rato: o botão ao lado da tropa e a barra de quem está escolhido (só no computador). */
  private pick: { button: HTMLElement; bar: HTMLElement } | null = null;
  addPick(pick: { button: HTMLElement; bar: HTMLElement }) { this.pick = pick; this.renderAll(); }

  private get campaign() { return this.settings.campaign; }

  constructor(private game: Game, public cb: HudCallbacks, private settings: HudSettings, private session?: Session, private table?: Table) {
    this.root.id = 'gamehud';
    this.captains = new Captains(game, cb, () => { this.troopKey = ''; this.renderTroops(); });
    document.body.append(this.tags);
    if (session) { TABS = [...TABS, ['rivais', []]]; this.root.classList.add('room'); }
    if (!game.castile) TABS = TABS.filter(([id]) => id !== 'raia');
    // Só entram no menu os edifícios das épocas a que esta partida chega.
    TABS = TABS.map(([id, l]) => [id, l.filter(q => (BUILDINGS[q].era ?? 0) <= game.lastEra && (game.charters.on || !BUILDINGS[q].charter))]);
    this.fab = button('fab primary', t('build'), () => this.toggleMenu(), UI.hammer);
    this.renderAll();
    document.body.append(this.root);
  }

  /** (Re)faz a interface toda: no arranque e quando muda a língua. */
  private renderAll() {
    this.goalKey = this.infoFor = this.adviceKey = this.ageKey = this.treatKey = '';
    this.root.replaceChildren();
    this.res.clear();

    // Em cima: recursos ao meio, gente, defesa e incursões à direita.
    const top = el('header', 'top');
    const bar = el('div', 'bar glass');
    for (const group of [['madeira', 'pedra'], ['cereal', 'farinha', 'pao'], ['cortica', 'azeite', 'moeda'], ['armas', 'polvora', 'canhao']] as Resource[][]) {
      const g = el('div', 'group');
      for (const r of group) {
        const chip = el('span', 'chip'), n = el('b', '', '0');
        chip.title = tk('r_' + r); chip.append(icon(RES_ICON[r]), n);
        this.res.set(r, { chip, n, v: NaN }); g.append(chip);
      }
      if (group.includes('pao')) g.append(this.treats); // os petiscos cabem num só
      bar.append(g);
    }
    const side = el('div', 'bar glass');
    const people = el('span', 'chip people'); people.title = t('tipPeople'); people.append(icon(UI.people), this.pop);
    const defence = el('button', 'chip shield'); defence.title = t('tipDefence'); defence.onclick = () => this.openTroops(); defence.append(icon(UI.shield), this.def);
    this.raidChip.replaceChildren(icon(UI.swords), this.raid); this.raidChip.title = t('tipRaid');
    this.raidChip.onclick = () => this.cb.onRaid();
    this.starChip.replaceChildren(icon(UI.star), this.star); this.starChip.title = t('pride'); this.starChip.onclick = () => this.fame?.show();
    side.append(people, this.starChip, defence, this.raidChip, button('icon', '', () => this.openMenu(), UI.menu, t('menu')));
    top.append(bar, side);

    // Velocidade (em baixo à esquerda) e câmara (em baixo à direita).
    const sp = el('div', 'speed glass');
    this.speedBtns = SPEEDS.map(v => {
      const b = button('', v > 1 ? `${v}×` : '', () => { this.cb.onSpeed(v); this.setSpeed(v); }, v === 0 ? UI.pause : v === 1 ? UI.play : undefined, v ? `${t('speed')} ${v}×` : t('pause'));
      sp.append(b);
      return b;
    });
    this.undoBtn = button('icon undo', '', () => this.cb.onUndo(), UI.undo, t('undo'));
    this.troopBtn = button('troop', '0', () => this.openTroops(), RES_ICON.soldado, t('troopKey'));
    const tools = el('div', 'tools glass'); tools.append(this.undoBtn, this.troopBtn, ...(this.pick ? [this.pick.button] : []));
    this.deck.replaceChildren(...(this.online ? [] : [sp]), tools);
    this.troopKey = '';
    const cam = el('div', 'camctl glass');
    this.mapBtn = button('icon map', '', () => this.cb.onMap(), UI.map, t('mini'));
    cam.append(
      button('icon', '', () => this.cb.onZoom(0.7), UI.plus, t('zoomIn')), button('icon', '', () => this.cb.onZoom(1.43), UI.minus, t('zoomOut')),
      button('icon', '', () => this.cb.onRotate(1), UI.rotL, t('rotL')), button('icon', '', () => this.cb.onRotate(-1), UI.rotR, t('rotR')),
      button('icon', '', () => this.cb.onHome(), UI.home, t('home')), this.mapBtn);

    this.fab.lastElementChild!.textContent = t('build');
    this.renderDock();
    this.dock.classList.toggle('hidden', !wide() || !this.guided('build'));
    this.fab.classList.toggle('hidden', wide());
    this.left.replaceChildren(this.age, ...(this.door ? [this.door.spells, this.door.card] : []), ...(this.court ? [this.court.card] : []), ...(this.fame ? [this.fame.card] : []), ...(this.guide ? [this.guide] : []), this.goals, this.advice);
    if (this.session) this.renderBoard();
    this.root.append(top, this.left, this.info, ...(this.session ? [this.board] : []), this.deck, ...(this.map ? [this.map.root] : []), cam, this.fab, this.dock, this.troops, this.tip, this.placeBar, ...(this.pick ? [this.pick.bar] : []), this.whyTip, this.toasts, ...(this.door ? [this.door.pin] : []), ...this.marks);
    this.showMap(this.mapOn);
    window.addEventListener('pointermove', e => { this.pointing = e.pointerType === 'mouse' && e.target instanceof HTMLCanvasElement; this.whyTip.style.transform = `translate(${Math.min(e.clientX + 20, innerWidth - this.whyTip.offsetWidth - 8)}px, ${Math.min(e.clientY + 22, innerHeight - 120)}px)`; this.whyTip.classList.toggle('off', !this.pointing); });
    this.setSpeed(this.speed);
    this.update();
  }

  // ---------- Guia dos primeiros minutos ----------

  /** Sem guia, ou se ele já mostrou esta parte do ecrã. */
  guided(part: 'build' | 'time' | 'food' | 'castile' | 'goals') { const c = this.root.classList; return !c.contains('guiding') || c.contains('see-' + part); }
  /** O cartão do guia e o que ele desenha por cima do resto (null: acabou). */
  /** Quem bate à porta da Câmara tem o cartão por cima dos objetivos. */
  addDoor(door: Door, court: Court) { this.door = door; this.court = court; this.renderAll(); }
  addFame(fame: Prestige) { this.fame = fame; this.renderAll(); }
  /** Um privilégio novo abre edifícios. */
  charter() { this.renderDock(); this.goalKey = ''; this.update(); }
  addGuide(card: HTMLElement | null, ...marks: HTMLElement[]) { this.guide = card; this.marks = marks; this.renderAll(); }
  /** O guia chegou às construções: abre o menu onde houver espaço para ele. */
  openBuild() { this.tab = 0; this.renderDock(); this.toggleMenu(wide()); }
  /** O que se tem de tocar a seguir para ter isto na mão, e como se diz. */
  wayTo(what: BuildingType | 'rua'): [HTMLElement | null, string] {
    const i = what === 'rua' ? 0 : TABS.findIndex(([, l]) => l.includes(what));
    if (this.dock.classList.contains('hidden')) return [this.fab, t('go_menu')];
    if (this.tab !== i) return [this.dock.querySelector(`[data-tab=${TABS[i][0]}]`), t('go_tab', { t: tk('tab_' + TABS[i][0]) })];
    const card = this.cards.querySelector<HTMLElement>(what === 'rua' ? '[data-tool=rua]' : `[data-type=${what}]`), a = card?.getBoundingClientRect(), b = this.cards.getBoundingClientRect();
    if (a && (a.left < b.left - 2 || a.right > b.right + 2)) card!.scrollIntoView({ inline: 'center', block: 'nearest' });
    return [card, t('go_card', { b: what === 'rua' ? t('road') : tk('b_' + what) })];
  }

  // ---------- Mapa pequeno ----------

  private map: { root: HTMLElement; show(on: boolean): void; label(): void } | null = null;
  private mapOn = false;
  /** Junta o mapa pequeno à interface; em ecrãs grandes começa aberto. */
  addMap(map: NonNullable<Hud['map']>) { this.map = map; this.root.insertBefore(map.root, this.fab); this.showMap(wide() && store.get(MAP_KEY) !== 'fechado'); }
  /** O jogador abriu ou minimizou o mapa: em ecrãs grandes fica assim para a próxima vez. */
  toggleMap() { this.showMap(); if (wide()) store.set(MAP_KEY, this.mapOn ? 'aberto' : 'fechado'); }
  showMap(on = !this.mapOn) {
    this.mapOn = on;
    this.map?.show(on); this.map?.label(); this.mapBtn.classList.toggle('on', on);
    // Em ecrãs pequenos não cabem os dois.
    if (on && !wide()) this.closeTroops();
  }

  // ---------- Construir ----------

  private costRow(cost: Partial<Stock>, cls = 'cost') {
    const row = el('span', cls);
    for (const [r, n] of Object.entries(cost) as [Resource, number][]) { const c = el('span', 'c'); c.dataset.r = r; c.dataset.n = String(n); c.append(icon(RES_ICON[r]), el('b', '', String(n))); row.append(c); }
    return row;
  }

  /** O nome no cartão: há terras com castelos de nome comprido, que aqui é só «Castelo». */
  private cardName(type: BuildingType) { const n = hasText('bs_' + type) ? tk('bs_' + type) : tk('b_' + type); return el('span', n.length > 12 ? 'name long' : 'name', n); }
  private renderDock() {
    const tabs = el('nav', 'tabs');
    TABS.forEach(([id], i) => {
      const b = button(i === this.tab ? 'on' : '', tk('tab_' + id), () => { this.tab = i; this.renderDock(); this.update(); });
      b.dataset.tab = id;
      tabs.append(b);
    });
    tabs.append(button('icon shut', '', () => this.toggleMenu(false), UI.close, t('close')));
    this.cards.replaceChildren(); this.trade = [];
    if (TABS[this.tab][0] === 'beleza' && this.fame) { const { box, live } = this.fame.deal(); this.cards.append(box); this.trade.push(live); live(); }
    for (const type of TABS[this.tab][1]) {
      const { charter } = BUILDINGS[type];
      if (charter && !this.game.charters.has(charter)) continue; // só aparece com o privilégio que o abre
      const card = el('button', 'card');
      card.dataset.type = type;
      card.append(thumb(type, 'pic'), this.cardName(type), this.costRow(BUILDINGS[type].cost), el('span', 'badge'));
      // De uma época mais à frente: vê-se, mas ainda não se constrói.
      if (!this.game.allows(type)) { const e = el('span', 'later', tk('eraChip_' + BUILDINGS[type].era)); e.prepend(icon(UI.lock)); card.append(e); }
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
      else price.append(icon(RES_ICON.pedra), el('small', '', t('wallPrice', { n: this.game.walls.perStone * CELL })));
      card.append(thumb(tool === 'rua' ? 'estrada' : 'muralha', 'pic'), el('span', 'name', t(tool === 'rua' ? 'road' : 'wall')), price, el('span', 'badge'));
      card.onclick = () => { if (!wide()) this.toggleMenu(false); this.tip.classList.add('hidden'); this.cb.onTool(tool, 'make'); };
      if (tool === 'muralha') {
        card.onpointerenter = e => { if (e.pointerType === 'mouse') this.placeTip(card, el('h3', '', t('wall')), el('p', '', t('d_muralha'))); };
        card.onpointerleave = () => this.tip.classList.add('hidden');
      }
      this.cards.append(card);
    }
    this.cards.classList.toggle('deals', ['vizinhos', 'rivais', 'raia'].includes(TABS[this.tab][0]));
    if (TABS[this.tab][0] === 'vizinhos') this.renderTrade();
    if (TABS[this.tab][0] === 'rivais') this.renderRivals();
    if (TABS[this.tab][0] === 'raia') this.renderRaia();
    this.dock.replaceChildren(tabs, this.cards);
    // A roda do rato anda para os lados quando os cartões não cabem todos.
    this.cards.onwheel = e => { if (this.cards.scrollWidth > this.cards.clientWidth && !e.deltaX) { this.cards.scrollLeft += e.deltaY; e.preventDefault(); } };
  }

  // ---------- Vizinhos: récuas, amizade e tréguas ----------

  /** O que muda nos cartões dos vizinhos, quatro vezes por segundo, sem os voltar a fazer. */
  private trade: (() => void)[] = [];
  private asked = '';

  private get askKey() { const a = this.game.s.trade.ask; return this.game.era + (a ? a.res + a.n : ''); }

  private renderTrade() {
    const T = this.game.trade, S = T.s, ask = S.ask;
    this.asked = this.askKey;
    const act = (label: string, svg: string, what: TradeAct, id?: string, cls = 'send') => button(cls, label, () => { this.cb.onTrade(what, id); this.update(); }, svg);
    const line = () => { const p = el('small', 'st'); return p; };
    // Pedido de ajuda: vem primeiro e a dourado.
    if (ask) {
      const c = el('div', 'deal ask'), st = line(), go = act(t('help'), UI.hands, 'help');
      c.append(el('b', '', t('asks')), this.costRow({ [ask.res]: ask.n }), st, go);
      this.trade.push(() => { if (S.ask) st.textContent = `+${T.askFriend} ${t('friendship')} · ${clock(S.ask.left)}`; go.disabled = T.helpError() !== null; });
      this.cards.append(c);
    }
    // Castelo de Vide: a amizade e o que ela traz a seguir.
    {
      const c = el('div', 'deal friend'), name = el('b', '', 'Castelo de Vide'), lv = el('small', 'lv'), bar = el('span', 'track'), fill = el('span', 'fill'), next = line(), gift = act('…', UI.gift, 'gift'), text = el('div');
      bar.append(fill, ...TRADE.levels.map(n => { const i = el('i', 'tick'); i.style.left = n + '%'; return i; }));
      text.append(name, lv);
      const top = el('div', 'top2'); top.append(thumb('mula', 'pic'), text);
      c.append(top, bar, next, gift);
      this.trade.push(() => {
        lv.textContent = `${tk('lv_' + T.level)} · ${Math.floor(S.friend)}`; fill.style.width = `${S.friend}%`;
        next.textContent = T.level < 3 ? `${TRADE.levels[T.level]}: ${tk('perk_' + (T.level + 1))}` : tk('perk_3');
        gift.lastElementChild!.textContent = S.giftIn > 0 ? `${t('gift')} ${clock(S.giftIn)}` : `${t('gift')}: ${TRADE.gift.cost.pao} ${tk('r_pao').toLowerCase()}`; gift.disabled = T.giftError() !== null;
      });
      this.cards.append(c);
    }
    const grid = el('div', 'dealgrid');
    for (const d of DEALS) {
      if ((d.era ?? 0) > this.game.era) continue;
      const c = el('div', 'deal small'), text = el('div'), row = el('div', 'swap'), st = line(), bar = el('span', 'track'), fill = el('span', 'fill');
      const go = act('', UI.arrow, 'send', d.id), again = act('', UI.again, 'repeat', d.id, 'rep');
      again.title = t('repeat'); again.setAttribute('aria-label', t('repeat'));
      bar.append(fill); text.append(el('b', '', tk('deal_' + d.id)), row, st);
      c.append(text, go, again, bar);
      let level = -1, was = '';
      this.trade.push(() => {
        if (level !== T.level) { level = T.level; row.replaceChildren(this.costRow(d.give, 'io'), icon(UI.arrow), this.costRow(T.gain(d), 'io')); }
        const q = S.trips.find(o => o.deal === d.id), e = T.sendError(), r = Object.keys(d.give)[0] as Resource, need = d.give[r]!, loading = !!q && !q.ready;
        st.textContent = !q ? (e === 'noMarket' ? t('needMarket') : e === 'away' ? t('mulesAway') : t('tripTime', { m: TRADE.seconds / 60 })) : loading ? t('tripLoad', { n: q.load[r] ?? 0, of: need }) : `${t(q.t < 0.5 ? 'going' : 'coming')} ${clock((1 - q.t) * TRADE.seconds)}`;
        fill.style.width = `${!q ? 0 : loading ? (100 * (q.load[r] ?? 0)) / need : q.t * 100}%`;
        const label = loading ? t('tripCancel') : t('send');
        if (label !== was) { was = label; go.title = label; go.setAttribute('aria-label', label); go.firstElementChild!.innerHTML = loading ? UI.close : UI.arrow; }
        go.disabled = q ? !loading : e !== null; again.classList.toggle('on', S.repeat === d.id); again.disabled = e === 'noMarket';
      });
      grid.append(c);
    }
    this.cards.append(grid);
    {
      const c = el('div', 'deal truce'), st = line(), price = el('span', 'cost'), go = act(t('negotiate'), UI.flag, 'truce');
      c.append(el('b', '', t('truce')), price, st, go);
      let cost = -1;
      this.trade.push(() => {
        if (cost !== T.truceCost) { cost = T.truceCost; price.replaceChildren(this.costRow({ moeda: cost })); }
        const e = T.truceError();
        st.textContent = e === 'truce' ? t('truceLeft', { t: clock(S.truce) }) : e === 'raid' ? t('truceRaid') : t('truceWhat', { m: TRADE.truce.seconds / 60 }); go.disabled = e !== null;
      });
      this.cards.append(c);
    }
    for (const f of this.trade) f();
  }
  /** Abre o menu nos vizinhos. */
  openTrade() { this.openTab('vizinhos'); }
  private openTab(tab: string) { this.tab = TABS.findIndex(([id]) => id === tab); this.renderDock(); this.toggleMenu(true); this.cards.scrollLeft = 0; this.dock.querySelectorAll('[data-tab]')[this.tab]?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }

  // ---------- A raia: Castela e as atalaias ----------

  /** De onde vem a próxima incursão, em poucas palavras. */
  private nextRaid() {
    const n = this.game.war.next, C = this.game.castile!;
    return n.kind === 'post' ? t('nextPost', { o: place(n.post!), n: n.strength }) : t(n.kind === 'siege' ? 'nextSiege' : 'nextRaid', { o: tk('lane_' + C.lane), n: n.strength });
  }

  private renderRaia() {
    const C = this.game.castile!, S = this.game.s;
    {
      // Castela: o que vem aí e como vão as vilas dela.
      const c = el('div', 'deal castile'), next = el('small', 'st'), clk = el('b', 'n'), head = el('div', 'top2'), list = el('div', 'towns');
      head.append(el('b', '', t('castile')), clk);
      c.append(head, next, list);
      const rows = C.sites.villages.map(v => { const r = el('button', 'vrow'), n = el('b'), bar = el('span', 'track'), fill = el('span', 'fill'), hit = icon(UI.swords); bar.append(fill); r.append(el('span', 'who', v.name), bar, n, hit); r.onclick = () => (C.s.posts.some(p => p.id === v.id) ? this.postSheet(v.id) : this.cb.onPost('see', v.id)); list.append(r); return { v, r, n, fill, hit }; });
      this.trade.push(() => {
        const w = this.game.war, truce = S.trade.truce > 0;
        clk.textContent = w.arrives !== null ? '' : clock(w.next.seconds); next.textContent = `${this.nextRaid()}${truce ? `. ${t('truceNow')}` : ''}`;
        for (const { v, r, n, fill, hit } of rows) {
          const size = C.s.villages.find(q => q.id === v.id)!.size, town = C.s.posts.find(p => p.id === v.id), ours = town?.side === 'nossa';
          n.textContent = ours ? t('townOurs') : String(size); fill.style.width = `${(100 * size) / RAIA.sizeMax}%`; hit.classList.toggle('hidden', !town || ours);
          r.classList.toggle('watched', C.watched(v.lane)); r.classList.toggle('ours', ours); r.title = town ? '' : t(C.watched(v.lane) ? 'villageWatched' : 'villageGrows');
        }
      });
      this.cards.append(c);
    }
    const grid = el('div', 'dealgrid posts');
    // As de fora em cima e as de dentro em baixo: cada coluna é um caminho para Castela.
    for (const p of [...C.sites.posts].sort((a, b) => Number(b.far) - Number(a.far) || a.lane - b.lane)) {
      const c = el('div', 'deal small post'), text = el('button', 'who2'), name = el('b'), st = el('small', 'st'), dot = el('i', 'dot');
      const go = button('', '…', () => this.postSheet(p.id), UI.flag);
      c.dataset.post = p.id;
      name.append(dot, el('span', '', place(p.id))); text.append(name, st); text.title = t('seeMap'); text.onclick = () => this.cb.onPost('see', p.id);
      c.append(text, go);
      let was = '';
      this.trade.push(() => {
        const q = C.post(p.id), ours = C.s.bands.find(b => b.ours && !b.back && b.post === p.id), hit = C.s.bands.find(b => !b.ours && b.post === p.id && q.side === 'nossa');
        dot.style.background = SIDE_COLOR[q.side]; c.classList.toggle('danger', !!hit);
        st.textContent = C.fightAt(p.id) ? t('rsFight') : hit ? t('postHit', { n: hit.men }) : ours ? t('postGoing', { n: ours.men }) : q.side === 'livre' ? t('postFree') : t('postOurs', { n: q.men, d: C.defence(q) });
        const act = q.side === 'livre' ? 'occupy' : q.side === 'deles' ? 'attack' : 'manage';
        if (act !== was) { was = act; go.lastElementChild!.textContent = t(act); go.firstElementChild!.innerHTML = act === 'attack' ? UI.swords : act === 'occupy' ? UI.flag : UI.people; go.className = act === 'attack' ? 'hit' : ''; }
        go.disabled = !!ours;
      });
      grid.append(c);
    }
    this.cards.append(grid);
    for (const f of this.trade) f();
  }

  /** Abre o menu na raia; com uma atalaia, também a janela para lhe mandar homens. */
  openRaia(id?: string) {
    this.openTab('raia');
    const c = id ? this.cards.querySelector<HTMLElement>(`[data-post="${id}"]`) : null;
    if (c) { c.scrollIntoView({ inline: 'center', block: 'nearest' }); c.classList.add('pulse'); }
    if (c || (id && this.game.castile!.s.posts.some(p => p.id === id))) this.postSheet(id!);
  }

  /** Quantos homens mandar a uma atalaia, o que custa e o que se ganha. */
  private postSheet(id: string) {
    const C = this.game.castile!, p = C.post(id), side = p.side, max = C.room(id), e = C.sendError(id), site = C.site(id);
    const head = el('div', 'head'); head.append(el('h2', '', place(id)), button('icon', '', () => this.closeModal(), UI.close, t('close')));
    const v = { n: p.men, d: C.defence(p) }, guns = C.train(id), kids: Node[] = [head];
    if (p.town) kids.push(el('p', '', side === 'nossa' ? t('townMine', v) : `${t('townFoe', v)}${guns ? ` ${t('townGuns', { n: guns, f: guns * RAIA.town.gun })}` : ''}`), el('p', 'hint', t('townGives', { m: C.reach(id), s: RAIA.town.toll })));
    else kids.push(el('p', '', side === 'nossa' ? t('postMine', { ...v, of: RAIA.men }) : side === 'deles' ? t('postFoe', v) : t('postWhat')), el('p', 'hint', t('postGives', { m: C.reach(id), s: Math.round(RAIA.toll / this.game.charters.times('toll')) }) + (site.far ? ` ${t('postFar', { v: C.sites.villages.find(v => v.lane === site.lane)!.name })}` : '')));
    if (max > 0 && (!e || e === 'cost')) {
      const range = el('input'), men = el('b', 'big'), odds = el('b'), bar = el('span', 'track'), fill = el('span', 'fill'), left = el('p', 'hint'), row = el('label', 'row');
      range.type = 'range'; range.min = '1'; range.max = String(max); range.value = String(side === 'deles' ? max : Math.min(max, side === 'livre' ? 2 : 1)); range.setAttribute('aria-label', t('soldiers'));
      bar.append(fill); row.append(el('span', '', t('soldiers')), range, men);
      const go = button('primary big', t(side === 'livre' ? 'occupy' : side === 'deles' ? 'attack' : 'reinforce'), () => { const n = +range.value; this.closeModal(); this.cb.onPost('send', id, n); this.update(); }, side === 'deles' ? UI.swords : UI.flag);
      const draw = () => {
        const n = +range.value, k = C.odds(n, id);
        men.textContent = `${n}/${max}`; fill.style.width = `${k * 100}%`; fill.style.background = k > 0.65 ? 'var(--green)' : k > 0.3 ? 'var(--gold)' : 'var(--red)';
        odds.textContent = t(k >= 0.95 ? 'odds4' : k > 0.65 ? 'odds3' : k > 0.3 ? 'odds2' : k > 0 ? 'odds1' : 'odds0');
        left.textContent = `${t('attackLeft', { n: Math.floor(this.game.s.soldiers) - n })} ${t('postTime', { t: clock(C.travel(id)) })}`;
      };
      range.oninput = draw; draw();
      kids.push(row);
      if (side === 'deles') { kids.push(bar, odds); if (this.game.s.trade.truce > 0) kids.push(el('p', 'bad', t('postTruce'))); }
      kids.push(left);
      if (C.needsTower(id)) { const c = el('p', 'costline'); c.append(t('postTower'), this.costRow(RAIA.cost)); c.querySelectorAll<HTMLElement>('.c').forEach(q => q.classList.toggle('lack', this.game.s.stock[q.dataset.r as Resource] < Number(q.dataset.n))); kids.push(c); go.disabled = e === 'cost'; }
      kids.push(go);
    } else if (e) kids.push(el('p', 'bad', tk('pe_' + e)));
    const more = el('div', 'acts');
    more.append(button('ghost', t('seeMap'), () => { this.closeModal(); this.cb.onPost('see', id); }, UI.home));
    if (side === 'nossa' && !p.town) more.append(button('ghost', t('recall'), () => { this.closeModal(); this.cb.onPost('recall', id); this.update(); }, UI.people));
    this.open('settings', ...kids, more);
  }

  // ---------- Rivais: a sala, até oito jogadores ----------

  private board = el('button', 'board glass');
  private boardKey = '';
  private rivalKey = '';

  /** Com gente a sério do outro lado: sem pausa nem velocidades. */
  private get online() { return !!this.session && !this.table; }
  /** A cara de um senhor do computador. */
  private face(id: string) { const k = this.table?.foes.findIndex(f => f.session.id === id) ?? -1; return k < 0 ? null : LORD_MEDAL[this.table!.foes[k].lord.id]; }
  private get others(): Player[] { return [...this.session!.players.values()].filter(p => p.playing && p.seat >= 0).sort((a, b) => a.seat - b.seat); }
  /** Os troféus de alguém, em ponto pequeno. */
  private cups(held: number) { const e = el('span', 'cups'); for (const q of trophies(held)) { const i = icon(TROPHY_MEDAL[q.id]); i.title = tk('tr_' + q.id); e.append(i); } return e; }
  private heldBy(id: string) { return this.session!.players.get(id)?.held ?? this.game.s.rivals!.held ?? 0; }
  private dot(seat: number) { const d = el('i', 'dot'); d.style.background = SEATS[seat]?.color ?? '#999'; return d; }
  private rank() { return this.session!.ranking(); }

  /** Classificação sempre à vista, com o tempo que falta; abre a explicação dos pontos. */
  private renderBoard() {
    const S = this.session!, list = this.rank(), top = S.fin ? null : S.leader, key = JSON.stringify([list.map(r => [r.id, r.name, r.points, r.here, this.heldBy(r.id)]), top?.id, getLang()]);
    this.board.onclick = () => this.scores();
    let time = this.board.querySelector('.time');
    if (key !== this.boardKey || !time) {
      this.boardKey = key;
      const head = el('span', 'bh'), at = list.findIndex(r => r.me) + 1;
      time = el('b', 'time');
      head.append(icon(UI.flag), el('span', 'mine', t('rankMe', { n: at, p: list[at - 1].points })), time);
      this.board.replaceChildren(head, ...list.map(r => {
        const e = el('span', `br${r.me ? ' me' : ''}${r.here ? '' : ' away'}`);
        e.append(this.dot(r.seat), el('span', 'who', r.name), this.cups(this.heldBy(r.id)), el('b', '', String(r.points)));
        if (r.id === top?.id) e.classList.add('lead');
        return e;
      }));
      this.board.classList.toggle('race', !!top);
    }
    // Com alguém quase a ganhar, conta-se o que falta para isso.
    const left = top && clock(Math.min(RIVAL.hold, Math.max(0, RIVAL.hold - (S.elapsed - top.top))));
    time.textContent = left ? t(top!.me ? 'topBarMe' : 'topBar', { t: left }) : clock(S.left);
  }

  /** De onde vêm os pontos, e quantos já tenho de cada maneira. */
  scores() {
    const s = scoreOf(this.game), box = el('div', 'kinds');
    for (const k of SCORE_KINDS) {
      const e = el('div', 'kind'), bar = el('span', 'track'), fill = el('span', 'fill'), text = el('div');
      fill.style.width = `${(100 * s[k]) / SCORE_CAP[k]}%`; bar.append(fill);
      text.append(el('b', '', tk('sk_' + k)), el('small', '', t(`sh_${k}`, { n: TROPHY.points })), bar);
      e.append(icon({ vila: UI.home, comercio: UI.again, palavra: UI.hands, armas: UI.swords, trofeus: UI.crown }[k]), text, el('b', 'n', `${s[k]}/${SCORE_CAP[k]}`));
      box.append(e);
    }
    const head = el('div', 'head'); head.append(el('h2', '', t('points', { n: s.total })), button('icon', '', () => this.closeModal(), UI.close, t('close')));
    this.open('settings', head, el('p', 'lead', t('pointsHow', { n: RIVAL.points, m: RIVAL.hold / 60 })), this.cupList(), box, this.ranks());
  }
  /** Cada troféu: de quem é, com quanto, e quanto tenho eu. */
  private cupList() {
    const mine = feats(this.game), S = this.session!, held = this.game.s.rivals!.held ?? 0, box = el('div', 'cuplist'), wrap = el('div', 'cupbox');
    TROPHIES.forEach(({ id, least }, k) => {
      const bit = 1 << k, own = !!(held & bit), p = [...S.players.values()].find(q => q.playing && q.here && q.held & bit), e = el('div', `cup${own ? ' mine' : ''}`), text = el('div');
      text.append(el('b', '', tk('tr_' + id)), el('small', '', own ? `${t('trophyMine')}: ${mine[k]}` : `${p ? t('trophyOf', { p: p.name, n: p.feats[k] ?? 0 }) : t('trophyNone', { n: least })} (${t('trophyHave', { n: mine[k] })})`));
      if (p) e.style.setProperty('--c', SEATS[p.seat].color);
      e.title = tk('trh_' + id); e.append(icon(TROPHY_MEDAL[id]), text); box.append(e);
    });
    wrap.append(el('h3', '', t('trophies')), el('p', 'hint', t('trophiesHow', { n: TROPHY.points })), box);
    return wrap;
  }
  private ranks() {
    const l = el('div', 'table');
    this.rank().forEach((r, k) => { const e = el('div', `tr${r.me ? ' me' : ''}${r.here ? '' : ' away'}`); e.append(el('b', '', `${k + 1}.`), this.dot(r.seat), el('span', 'who', r.name), el('small', '', landName(r.seat, r.land)), el('b', '', String(r.points))); l.append(e); });
    return l;
  }

  /** Abre o menu nos rivais, no cartão de um deles. */
  openRivals(seat?: number) {
    this.openTab('rivais');
    const c = seat === undefined ? null : this.cards.querySelector<HTMLElement>(`[data-seat="${seat}"]`);
    if (c) { c.scrollIntoView({ inline: 'center', block: 'nearest' }); c.classList.add('pulse'); }
  }

  /** O que obriga a fazer os cartões de novo: quem está, propostas e tropa na rua. */
  private get rivalState() { const R = this.game.s.rivals!; return JSON.stringify([this.others.map(p => [p.id, p.name]), Object.keys(R.asks), R.offers.map(o => o.n), R.sent.map(o => o.id), R.parties.map(p => [p.id, p.stage])]); }

  private renderRivals() {
    const R = this.game.rivals!, S = R.s, list = this.others, who = (id: string) => this.session!.players.get(id);
    this.rivalKey = this.rivalState;
    const act = (label: string, svg: string | undefined, what: RivalAct, id: string, a?: number, cls = '') => button(cls, label, () => { this.cb.onRival(what, id, a); this.update(); }, svg);
    const title = (id: string) => { const e = el('b', 'rname'), f = this.face(id); if (f) { const i = icon(f); i.classList.add('face'); i.style.setProperty('--c', SEATS[who(id)?.seat ?? 0].color); e.append(i); } else e.append(this.dot(who(id)?.seat ?? -1)); e.append(el('span', '', R.name(id))); return e; };
    const live = (e: HTMLElement, f: () => string) => { this.trade.push(() => { e.textContent = f(); }); return e; };
    // Propostas à espera de resposta: primeiro e a dourado.
    for (const id of Object.keys(S.asks)) {
      const c = el('div', 'deal ask'), row = el('div', 'two');
      row.append(act(t('accept'), UI.check, 'peace', id), act(t('refuse'), undefined, 'noPeace', id));
      c.append(title(id), el('small', 'st', t('asksPeace', { m: RIVAL.truce / 60 })), live(el('small', 'st'), () => clock(S.asks[id] ?? 0)), row);
      this.cards.append(c);
    }
    for (const o of S.offers) {
      const c = el('div', 'deal ask'), row = el('div', 'two'), swap = el('div', 'swap'), yes = act(t('accept'), UI.check, 'yes', o.from, o.n);
      swap.append(this.costRow({ [o.want[0]]: o.want[1] }, 'io'), icon(UI.arrow), this.costRow({ [o.give[0]]: o.give[1] }, 'io'));
      row.append(yes, act(t('refuse'), undefined, 'no', o.from, o.n));
      this.trade.push(() => { yes.disabled = this.game.s.stock[o.want[0]] < o.want[1]; });
      c.append(title(o.from), swap, live(el('small', 'st'), () => clock(o.left)), row);
      this.cards.append(c);
    }
    if (!list.length) { const c = el('div', 'deal wait'); c.append(el('b', '', t('noRivals')), el('small', 'st', t('noRivalsHow'))); this.cards.append(c); }
    for (const p of list) {
      const id = p.id, c = el('div', 'deal foe'), row = el('div', 'nums'), pts = el('b'), men = el('b'), def = el('b'), st = el('small', 'st'), acts = el('div', 'acts3');
      const attack = button('hit', t('attack'), () => this.attackSheet(id), UI.swords), peace = act('', UI.flag, 'peace', id), swap = button('', '', () => this.swapSheet(id), UI.again, t('swap')), see = act('', UI.home, 'see', id);
      c.dataset.seat = String(p.seat);
      peace.title = t('truceAsk'); peace.setAttribute('aria-label', t('truceAsk')); see.title = t('see'); see.setAttribute('aria-label', t('see'));
      for (const [e, svg, tip] of [[pts, UI.flag, 'pts'], [men, UI.people, 'tipPeople2'], [def, UI.shield, 'tipDefence2']] as const) { const q = el('span', 'num'); q.title = t(tip); q.append(icon(svg), e); row.append(q); }
      acts.append(attack, peace, swap, see);
      const name = title(id), cups = el('span', 'cups'); name.append(this.table ? cups : el('small', '', landName(p.seat, p.land)), ...(this.table ? [] : [cups]));
      c.append(name, row, st, acts);
      this.trade.push(() => {
        const q = who(id) ?? p, party = S.parties.find(o => o.to === id), march = S.marches.find(o => o.from === id), e = R.attackError(id);
        const tag = String(q.held); if (cups.dataset.k !== tag) { cups.dataset.k = tag; cups.replaceChildren(...this.cups(q.held).childNodes); }
        pts.textContent = String(q.points); men.textContent = String(q.people); def.textContent = String(q.defence);
        c.classList.toggle('away', !q.here); c.classList.toggle('danger', !!march || this.game.s.raids.some(r => r.from === id));
        st.textContent = march ? t('rsComes', { n: march.men, t: clock(march.left) }) : party ? t(party.stage === 'back' ? 'rsBack' : party.stage === 'fight' ? 'rsFight' : 'rsGoes', { n: party.men, t: clock(Math.max(0, party.left)) })
          : !q.here ? t('rsAway') : S.truces[id] > 0 ? t('rsPeace', { t: clock(S.truces[id]) }) : q.shield > 0 ? t('rsShield', { t: clock(q.shield) }) : S.asked[id] > 0 ? t('rsAsked') : S.sent.some(o => o.to === id) ? t('rsSwap') : t('rsOpen');
        attack.disabled = e !== null; attack.title = e ? tk('re_' + e) : ''; peace.disabled = R.peaceError(id) !== null; swap.disabled = !q.here || S.sent.some(o => o.to === id);
      });
      this.cards.append(c);
    }
    for (const f of this.trade) f();
  }

  /** Quantos homens mandar, e o que se arrisca. */
  private attackSheet(id: string) {
    const R = this.game.rivals!, p = this.session!.players.get(id), max = Math.floor(this.game.s.soldiers);
    if (!p || !max) return;
    const range = el('input'), men = el('b', 'big'), odds = el('b'), bar = el('span', 'track'), fill = el('span', 'fill'), text = el('p'), left = el('p', 'hint');
    range.type = 'range'; range.min = '1'; range.max = String(max); range.value = String(Math.max(1, max - 2)); range.setAttribute('aria-label', t('soldiers'));
    bar.append(fill);
    const go = button('primary big', t('attack'), () => { const n = +range.value; this.closeModal(); this.cb.onRival('attack', id, n); this.update(); }, UI.swords);
    const draw = () => {
      const n = +range.value, k = R.odds(n, p.defence);
      men.textContent = `${n}/${max}`; fill.style.width = `${k * 100}%`; fill.style.background = k > 0.65 ? 'var(--green)' : k > 0.3 ? 'var(--gold)' : 'var(--red)';
      odds.textContent = t(k >= 0.95 ? 'odds4' : k > 0.65 ? 'odds3' : k > 0.3 ? 'odds2' : k > 0 ? 'odds1' : 'odds0');
      text.textContent = t('attackForce', { n: R.force(n), d: p.defence, t: clock(R.travel(id)) });
      left.textContent = t('attackLeft', { n: max - n });
    };
    range.oninput = draw; draw();
    const row = el('label', 'row'); row.append(el('span', '', t('soldiers')), range, men);
    const head = el('div', 'head'); head.append(el('h2', '', t('attackWho', { p: R.name(id) })), button('icon', '', () => this.closeModal(), UI.close, t('close')));
    this.open('settings', head, row, text, bar, odds, left, el('p', 'hint', t(this.game.s.rivals!.shield > 0 ? 'attackShield' : 'attackHow')), go);
  }

  /** Propor uma troca: um bem meu por um bem do outro. */
  private swapSheet(id: string) {
    const stock = this.game.s.stock, give: Load = ['madeira', 10], want: Load = ['pedra', 10], error = el('p', 'hint');
    const best = RESOURCES.reduce((a, b) => (stock[b] > stock[a] ? b : a)); give[0] = best; if (best === 'pedra') want[0] = 'madeira';
    const go = button('primary big', t('propose'), () => { this.closeModal(); this.cb.onRival('swap', id, [[...give], [...want]]); this.update(); }, UI.hands);
    const check = () => { const lack = stock[give[0]] < give[1]; go.disabled = lack || give[0] === want[0]; error.textContent = lack ? t('swapLack', { n: Math.floor(stock[give[0]]), r: tk('r_' + give[0]).toLowerCase() }) : t('swapHow'); };
    const side = (label: string, l: Load) => {
      const box = el('div', 'side2'), list = el('div', 'pickres'), n = el('b', 'big', String(l[1])), step = el('div', 'stepper');
      const all = RESOURCES.map(r => { const b = button(r === l[0] ? 'on' : '', '', () => { l[0] = r; all.forEach(q => q.classList.toggle('on', q === b)); check(); }, RES_ICON[r], tk('r_' + r)); list.append(b); return b; });
      const add = (d: number) => () => { l[1] = Math.max(1, Math.min(100, l[1] < 5 || (l[1] === 5 && d < 0) ? l[1] + d : Math.round((l[1] + d * 5) / 5) * 5)); n.textContent = String(l[1]); check(); };
      step.append(button('icon', '', add(-1), UI.minus, t('less')), n, button('icon', '', add(1), UI.plus, t('more')));
      box.append(el('h3', '', label), list, step);
      return box;
    };
    const head = el('div', 'head'); head.append(el('h2', '', t('swapWho', { p: this.game.rivals!.name(id) })), button('icon', '', () => this.closeModal(), UI.close, t('close')));
    this.open('settings', head, side(t('youGive'), give), side(t('youWant'), want), error, go);
    check();
  }

  /** Começo na sala: as regras em quatro linhas (o jogo já está a andar). */
  roomIntro() {
    const S = this.session!, steps = el('ol', 'steps');
    for (const k of ['rr1', 'rr2', 'rr3', 'rr4']) steps.append(el('li', '', tk(k)));
    this.open(this.table ? 'intro waits' : 'intro', el('h1', '', landName(S.seat, S.land)), el('p', 'lead', this.table ? t(this.table.foes.length > 1 ? 'mesaLead' : 'mesaLead1', { m: Math.ceil(S.left / 60), n: this.table.foes.length }) : t('roomLead', { m: Math.ceil(S.left / 60) })), steps, this.controls(), button('primary big', t('start'), () => this.closeModal(), UI.flag));
  }
  /** Fim da partida: quem ganhou e a classificação. */
  results() {
    const f = this.session!.fin!, mine = f.id === this.session!.id;
    this.open('intro', el('h1', '', mine ? t('youWon') : t('theyWon', { p: f.name })), el('p', 'lead', t(f.time ? 'wonTime' : 'wonPoints', { n: f.points, m: Math.max(1, Math.round(f.at / 60)) })), this.ranks(),
      button('primary big', t('roomAgain'), () => this.cb.onNewGame(), UI.again), button('ghost', t('look'), () => this.closeModal()));
  }
  /** Aviso que pede uma só ação. */
  message(text: string, act: () => void, [yes, no]: [string, string?] = [t('resume')]) {
    this.open('intro', el('p', 'lead', text), button('primary big', yes, act, UI.play), ...(no ? [button('ghost', no, () => this.closeModal())] : []));
  }

  /** O que gasta e o que dá em cada volta (`speed`: quantas vezes mais depressa, nos níveis mais altos). */
  private flowRow(type: BuildingType, speed = 1, b?: Building) {
    const def = BUILDINGS[type], row = el('div', 'flow'), inputs = b ? this.game.inputs(b) : def.inputs, cycle = b ? this.game.cycle(b) : def.cycle;
    if (inputs) row.append(this.costRow(inputs, 'io'), icon(UI.arrow));
    if (def.outputs) row.append(this.costRow(def.outputs, 'io'));
    if (def.recruits) { const c = el('span', 'io'), q = el('span', 'c'); q.append(icon(b ? CORPS_ICON[this.game.drill(b)] : RES_ICON.soldado), el('b', '', '1')); c.append(q); row.append(c); }
    if (cycle) row.append(el('small', '', t('every', { n: num(cycle / speed) })));
    return row;
  }

  private showTip(type: BuildingType, at: HTMLElement) {
    const def = BUILDINGS[type];
    const kids: Node[] = [el('h3', '', tk('b_' + type)), el('p', '', tk('d_' + type))];
    if (def.cycle) kids.push(this.flowRow(type));
    if (def.perks) kids.push(this.stageList());
    if (def.beauty) kids.push(this.prideNote(type));
    this.placeTip(at, ...kids);
  }

  /** Quanto prestígio dá mais um edifício destes. */
  private prideNote(type: BuildingType) { const n = this.game.pride.next(type), some = this.game.s.buildings.some(b => b.type === type), row = el('span', 'fxs'); row.append(chip(UI.star, n ? t(some ? 'prideMore' : 'prideGives', { n }) : t('prideZero'), n > 0)); return row; }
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
    if (!this.guided('build')) return;
    this.dock.classList.toggle('hidden', !open);
    this.fab.classList.toggle('hidden', open);
    this.tip.classList.add('hidden');
    if (open && !wide()) { this.select(null); this.closeTroops(); }
    this.update();
  }

  /** Vai ao separador deste edifício e faz o cartão piscar. */
  suggest(type: BuildingType) {
    this.tab = TABS.findIndex(([, l]) => l.includes(type));
    this.renderDock();
    this.toggleMenu(true);
    this.cards.querySelector(`[data-type=${type}]`)?.classList.add('pulse');
  }

  setSpeed(v: number) { this.speed = v; this.speedBtns.forEach((b, i) => b.classList.toggle('on', SPEEDS[i] === v)); }

  /** Etiqueta ao pé do rato: `bad` não dá, `poor` faltam materiais, `note` só informa. */
  private why(as: 'bad' | 'poor' | 'good' | 'note' | null, ...what: (string | Node)[]) {
    this.whyTip.classList.toggle('hidden', !as);
    if (!as) return;
    this.whyTip.className = `why-tip ${as}${this.pointing ? '' : ' off'}`;
    this.whyTip.replaceChildren(...what);
  }
  /** Clicou onde não dá: a etiqueta abana, para se ler. */
  nudge() { for (const e of [this.whyTip, this.placeBar.querySelector('p')]) { e?.classList.remove('shake'); void (e as HTMLElement | null)?.offsetWidth; e?.classList.add('shake'); } }

  /** Barra de colocação. Com rato basta clicar no mapa; com o dedo escolhe-se o sítio e confirma-se. `who`: o edifício que estorva; `near`: há um sítio bom ali perto, marcado a verde. */
  placing(type: BuildingType | null, err?: PlaceError | 'none' | null, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches, who?: BuildingType, near = false) {
    this.root.classList.toggle('building', !!type);
    this.placeBar.classList.toggle('hidden', !type);
    this.tip.classList.add('hidden');
    this.why(null);
    if (!type) return;
    const def = BUILDINGS[type], go = this.moving, lack = go ? [] : (Object.keys(def.cost) as Resource[]).filter(r => this.game.s.stock[r] < def.cost[r]!);
    const msg = el('p', err ? 'bad' : '');
    const phase = this.game.count(type, false) + 1;
    const cause = !err || err === 'none' ? '' : err === 'road' && who ? t('x_roadOf', { b: tk('b_' + who) }) : hasText('x_' + err) ? tk('x_' + err, { b: who ? tk('b_' + who) : '' }) : tk('e_' + err);
    if (mouse && err && err !== 'none' && !def.stages) {
      if (err === 'cost') this.why('poor', t('x_cost'), ...lack.flatMap(r => [' ', String(Math.ceil(def.cost[r]! - this.game.s.stock[r])), icon(RES_ICON[r])]));
      else this.why('bad', cause);
    }
    if (err === 'cost') {
      msg.append(t('missing')); for (const r of lack) msg.append(' ', String(Math.ceil(def.cost[r]! - this.game.s.stock[r])), icon(RES_ICON[r]));
      // Se ninguém o produz, diz onde se arranja.
      const c = supply(this.game, lack[0]); if (c) msg.append('. ', c.why === 'none' || c.why === 'lack' ? t('from', { b: tk('b_' + maker(lack[0])) }) : reason(c));
    } else msg.textContent = near ? (mouse ? t('x_near') : `${cause}. ${t('x_near')}`) : err === 'none' ? t(def.guns ? (this.game.walls.built.size ? 'e_noWallHere' : 'e_noWall') : 'noSpot') : err ? tk('e_' + err) : def.stages ? `${tk('cs_' + phase)}. ${tk('cp_' + phase)}.` : err === undefined && def.guns ? t('bastionHint') : mouse ? t(go ? 'relocateHint' : def.guns ? 'clickToPlaceFixed' : 'clickToPlace') : err === null ? t(go ? 'relocateAgain' : 'tapAgain') : t(go ? 'relocateTouch' : 'tapToPlace');
    const text = el('div', 'text'); text.append(el('h3', '', go ? t('relocating', { b: tk('b_' + type) }) : this.label(type)), msg);
    const ok = button('primary', t(go ? 'relocateGo' : 'build'), () => this.cb.onConfirm(), UI.check); ok.disabled = err !== null;
    this.placeBar.replaceChildren(thumb(type, 'pic'), text);
    if (!def.stages && !def.guns) this.placeBar.append(button('ghost', t('turn'), () => this.cb.onTurn(), UI.rotR));
    if (!mouse || def.stages) this.placeBar.append(ok);
    this.placeBar.append(button('ghost', t('cancel'), () => this.cb.onCancel(), UI.close));
  }

  /** Escolher no mapa onde a tropa espera: o que se ganha em cada sítio vê-se ao pé do rato (ou na barra, com o dedo). */
  posting(v: Survey | null, err: OrderError | null, mouse: boolean) {
    this.root.classList.add('building');
    this.placeBar.classList.remove('hidden'); this.placeBar.dataset.tool = '';
    const k = v && chance(v.odds), words = !v || err ? [] : [t(v.onWay ? 'onWay' : 'offWay'), ...(v.onWay && Math.abs(v.height) > 0.12 ? [t(v.height > 0 ? 'upHill' : 'downHill', { n: Math.round(100 * (v.height > 0 ? v.height * FIELD.high : v.height * -FIELD.low)) })] : []), ...(v.towers ? [t('byTower', { n: v.towers })] : [])];
    const sum = v ? `${t('orForce', { a: v.force, b: v.foe })}: ${tk('chance' + k)}` : '';
    const text = el('div', 'text'), ok = button('primary', t('holdGo'), () => this.cb.onConfirm(), UI.check);
    ok.disabled = !v || !!err;
    text.append(el('h3', '', t('holdTitle')), el('p', err ? 'bad' : '', err ? tk('oe_' + err) : v && !mouse ? `${words.join(' · ')}${v.onWay ? `. ${sum}` : ''}` : t(mouse ? 'holdHint' : 'holdTouch')));
    this.placeBar.replaceChildren(icon(RES_ICON.soldado, 'ic big'), text, ...(mouse ? [] : [ok]), button('ghost', t('cancel'), () => this.cb.onCancel(), UI.close));
    if (!v || !mouse) { this.why(null); return; }
    if (err) this.why('bad', tk('oe_' + err)); else this.why(!v.onWay ? 'poor' : k! < 2 ? 'bad' : k! > 2 ? 'good' : 'poor', el('b', '', words.join(' · ')), ...(v.onWay ? [el('span', 'sum', sum)] : []));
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
      if (wall && mode === 'make') this.placeBar.append(button('ghost', t(!this.session || SEATS[this.session.seat].id === 'marvao' ? 'wallTrace' : 'wallTrace2'), () => this.cb.onTrace(), UI.flag));
      this.placeBar.append(button('ghost', t('done'), () => this.cb.onCancel(), UI.check));
    }
    const p = this.placeBar.querySelector('p')!;
    p.className = err ? 'bad' : ''; p.textContent = text;
    if (err) this.why('bad', hasText('x_' + err) ? tk('x_' + err, { b: '' }) : text); else if (note) this.why('note', note.split('.')[0]); else this.why(null);
  }

  /** Nome do edifício; nas obras por fases, com a fase que vem a seguir. */
  private label(type: BuildingType) {
    const n = BUILDINGS[type].stages, k = n ? this.game.count(type, false) : 0;
    return n && k < n ? `${tk('b_' + type)} · ${k + 1}/${n}` : tk('b_' + type);
  }

  // ---------- Objetivos ----------

  private taskLabel(k: Task) {
    return k.kind === 'build' ? tk('b_' + k.type) : k.kind === 'stock' ? tk('r_' + k.res) : k.kind === 'settlers' ? t('settlers') : k.kind === 'soldiers' ? t('soldiers') : k.kind === 'walled' ? t('walled')
      : k.kind === 'trips' ? t('trips') : k.kind === 'friend' ? t('friendship') : k.kind === 'helped' ? t('helped') : k.kind === 'posts' ? t('posts') : k.kind === 'villages' ? t('villages') : k.kind === 'era' ? tk('eraGo_' + ERAS[k.n].id) : k.kind === 'guns' ? t('guns') : k.kind === 'post' ? t('holdPost', { o: place(k.id) }) : k.kind === 'sieges' ? t('sieges') : k.kind === 'fed' || k.kind === 'boons' || k.kind === 'captains' ? tk('tk_' + k.kind) : k.kind === 'lines' ? t('lines') : k.kind === 'charter' ? t('charters') : k.kind === 'corps' ? corpsName(k.corps, this.game.era) : t('raidsRepelled');
  }

  private renderGoals() {
    const goals = this.game.goals, i = this.game.s.goal, g = goals[i];
    const prog = g ? g.tasks.map(k => taskProgress(k, this.game)) : [];
    const soon = this.game.s.advance, key = `${this.game.era}${soon === undefined ? '' : Math.floor(soon * 25)}${this.game.advanceError()}${i}:${prog.join()}:${(g?.paths ?? []).flatMap(p => p.tasks.map(k => taskProgress(k, this.game))).join()}`;
    if (key === this.goalKey) return;
    this.goalKey = key;
    const shut = this.goals.classList.contains('shut');
    this.goals.replaceChildren();
    const head = el('button', 'head');
    head.onclick = () => this.goals.classList.toggle('shut');
    const ttl = el('div'); ttl.append(el('small', '', g ? t('goalN', { n: i + 1, of: goals.length }) : t('goalsDone')), el('h2', '', g ? tk('g_' + g.id) : t(this.session ? 'roomPlay' : 'freePlay')));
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
      if (k.kind === 'trips' && !done) { row.classList.add('go'); row.onclick = () => this.openTrade(); }
      if (k.kind === 'era' && !done) { row.classList.add('go'); row.onclick = () => this.eraSheet(); if (soon !== undefined) fill.style.width = `${soon * 100}%`; }
      if (k.kind === 'guns' && !done) { row.classList.add('go'); row.onclick = () => this.suggest('fundicao'); }
      if ((k.kind === 'posts' || k.kind === 'villages') && !done) { row.classList.add('go'); row.onclick = () => this.openRaia(); }
      if (k.kind === 'post' && !done) { row.classList.add('go'); row.onclick = () => this.openRaia(k.id); }
      if (k.kind === 'friend' || k.kind === 'helped') { if (!done) { row.classList.add('go'); row.onclick = () => this.openTrade(); } }
      if (k.kind === 'charter' && !done) { row.classList.add('go'); row.onclick = () => this.court?.ask(); }
      if (k.kind === 'corps' && !done) { row.classList.add('go'); row.onclick = () => this.cb.onFix({ kind: 'drill', corps: k.corps }); }
      if (k.kind === 'fed' && !done) { row.classList.add('go'); row.onclick = () => { const b = this.game.s.buildings.find(q => q.built >= 1 && this.game.meals.serves(q) && !q.meal); if (b) this.cb.onFix({ kind: 'look', id: b.id }); }; }
      if (k.kind === 'boons' && !done) { row.classList.add('go'); row.onclick = () => (this.game.pride.due ? this.fame?.show() : this.suggest('fonte')); }
      if (k.kind === 'captains' && !done) { row.classList.add('go'); row.onclick = () => this.openCaptains(); }
      if (k.kind === 'walled' && !done) { row.classList.add('go'); row.onclick = () => this.cb.onTool('muralha', 'make'); }
      body.append(row);
    });
    // Três maneiras de acabar: basta uma.
    if (g.paths) {
      body.append(el('p', 'or', t('anyPath')));
      for (const p of g.paths) {
        const done = pathDone(p, this.game), row = el('button', done ? 'path go done' : 'path go'), text = el('div');
        text.append(el('b', '', tk('path_' + p.id)), el('small', '', p.tasks.map(k => `${this.taskLabel(k)} ${taskProgress(k, this.game)}/${k.n}`).join(' · ')));
        const bar = el('span', 'track'), fill = el('span', 'fill'); fill.style.width = `${(100 * p.tasks.reduce((n, k) => n + taskProgress(k, this.game) / k.n, 0)) / p.tasks.length}%`; bar.append(fill);
        text.append(bar); row.append(icon({ guerra: UI.swords, comercio: UI.again, diplomacia: UI.hands }[p.id]), text);
        row.onclick = () => (p.id !== 'guerra' ? this.openTrade() : p.tasks.some(k => k.kind === 'villages') ? this.openRaia() : this.suggest('quartel'));
        body.append(row);
      }
    }
    const rw = Object.keys(g.reward ?? {}).length ? this.costRow(g.reward!, 'reward') : null;
    if (rw) { rw.prepend(t('reward')); body.append(rw); }
    this.goals.append(body);
  }

  // ---------- Épocas ----------

  /** Ano em que uma época começa nesta partida: um capítulo abre no ano dele. */
  private yearOf(era: number) { return this.campaign && era === this.game.firstEra ? this.campaign.year : ERAS[era].year; }
  private get seasonName() { return tk('s_' + SEASONS[this.game.season.index].id); }
  /** «Idade Média» ou «Século XVI». */
  private ageName(era: number) { return era ? centuryName(century(this.yearOf(era))) : t('era_media'); }
  /** A etiqueta da época e da estação, com um sinal quando já se pode passar à época seguinte. */
  private renderAge() {
    const g = this.game, era = g.era, soon = g.s.advance, ready = g.advanceError() === null, now = g.season, gone = Math.round(100 * (1 - now.left / YEAR.season));
    this.age.style.setProperty('--gone', `${gone}%`);
    const key = [era, ready, now.index, soon === undefined ? '' : Math.floor(soon * 100), getLang()].join();
    if (key === this.ageKey) return;
    this.ageKey = key;
    const text = el('span'), sub = el('small');
    if (soon !== undefined) sub.append(t('eraBusy', { n: Math.floor(soon * 100) }));
    else sub.append(era ? `${this.yearOf(era)} · ` : el('span', 'cent', `${centuryName(century(this.yearOf(era)))} · `), this.seasonName);
    text.append(el('b', '', this.ageName(era)), sub);
    this.age.replaceChildren(icon(SEASON_MEDAL[now.index], 'medal'), text);
    this.age.classList.toggle('ready', ready);
    this.age.title = ready ? t('a_era', { e: tk('eraIn_' + ERAS[era + 1].id) }) : t('eraTip'); this.age.setAttribute('aria-label', `${this.ageName(era)}, ${this.seasonName}. ${this.age.title}`);
    this.age.onclick = () => this.ages();
  }
  /** A estação de agora: o que muda na vila, quanto falta para a próxima e o que mais está a durar. */
  private seasonCard() {
    const g = this.game, now = g.season, S = SEASONS[now.index], card = el('section', 'season'), text = el('div'), fx = el('span', 'fxs');
    const pct = (k: number) => `${k > 1 ? '+' : '−'}${Math.round(Math.abs(k - 1) * 100)}%`;
    for (const [type, k] of Object.entries(S.work) as [BuildingType, number][]) if (k !== 1 && (BUILDINGS[type].era ?? 0) <= g.era) fx.append(chip(UI.hammer, t('sx_work', { b: tk('b_' + type), n: pct(k) }), k > 1));
    if (S.growth !== 1) fx.append(chip(UI.people, t('sx_growth', { n: pct(1 / S.growth) }), S.growth < 1));
    if (S.bread !== 1) fx.append(chip(RES_ICON.pao, t('sx_bread', { n: pct(S.bread) }), S.bread < 1));
    if (S.threat !== 1) fx.append(chip(UI.swords, t('sx_threat', { n: pct(S.threat) }), S.threat < 1));
    const line = el('ol', 'year');
    SEASONS.forEach((q, i) => { const li = el('li', i === now.index ? 'now' : ''); li.append(icon(SEASON_MEDAL[i], 'medal'), el('small', '', tk('s_' + q.id))); line.append(li); });
    text.append(el('b', '', this.seasonName), el('p', '', tk('sd_' + S.id)), fx, el('small', 'dim', t('seasonNext', { s: tk('s_' + SEASONS[(now.index + 1) % 4].id), t: clock(now.left) })));
    card.append(line, text);
    if (this.door && g.happenings.spells.length) { const row = el('div', 'spells'); row.append(...g.happenings.spells.map(q => this.door!.spellRow(q.id, q.left))); card.append(row); }
    return card;
  }
  /** Janela com a estação do ano e as épocas desta partida: as que já passaram, a de agora e a que vem. */
  ages() {
    const g = this.game, head = el('div', 'head'), line = el('ol', 'ages');
    head.append(el('h2', '', t('eraTitle')), button('icon', '', () => this.closeModal(), UI.close, t('close')));
    for (let e = g.firstEra; e <= g.lastEra; e++) {
      const id = ERAS[e].id, now = e === g.era, li = el('li', now ? 'now' : e < g.era ? 'past' : ''), text = el('div'), row = el('div', 'row'), cent = (n: number) => century(this.yearOf(n));
      // Duas épocas no mesmo século (Campo Maior, 1640 e 1641) distinguem-se pelo nome.
      const twin = [e - 1, e + 1].some(n => n >= g.firstEra && n <= g.lastEra && cent(n) === cent(e)), title = twin ? tk('eraName_' + id) : this.ageName(e), sub = [centuryName(cent(e)), tk('eraName_' + id)].filter(x => x !== title);
      row.append(el('b', '', title), el('span', 'tagline', t(now ? 'eraHere' : e < g.era ? 'eraPast' : e === g.era + 1 ? 'eraNext' : 'eraLater')));
      text.append(row, el('small', '', [...sub, this.yearOf(e)].join(' · ')), ...(now ? [el('p', '', tk('eraIs_' + id))] : []));
      li.append(el('i', 'dot2'), text); line.append(li);
    }
    const mine = this.court?.list(), fame = this.fame && button('ghost', t('prideTitle'), () => this.fame!.show(), UI.star);
    this.open('settings waits', head, this.seasonCard(), ...(mine ? [mine] : []), line, ...(fame ? [fame] : []), g.era < g.lastEra ? button('primary big', t('eraSee'), () => this.eraSheet(), UI.arrow) : el('p', 'hint', t('eraLast')));
  }

  private needRow(k: Task) {
    const n = taskProgress(k, this.game), done = n >= k.n, r = el('span', done ? 'need done' : 'need'), mark = el('i', 'mark');
    if (done) mark.innerHTML = UI.check;
    r.append(mark, el('span', 'what', this.taskLabel(k)), el('b', '', `${n}/${k.n}`));
    return r;
  }
  /** Os edifícios que uma época traz, com a fotografia de cada um. */
  private novelties(era: number) {
    const row = el('div', 'novel');
    for (const type of unlocked(era, BUILDINGS)) { const c = el('span'); c.append(thumb(type, 'pic'), el('b', '', tk('b_' + type)), el('small', '', tk('d_' + type))); row.append(c); }
    return row;
  }
  /** Janela da época seguinte: o que traz, o que pede e o botão para começar as obras. */
  eraSheet() {
    const g = this.game, next = ERAS[g.era + 1], e = g.advanceError();
    if (!next || e === 'last') return;
    const head = el('div', 'head'); head.append(el('h2', '', tk('era_' + next.id)), button('icon', '', () => this.closeModal(), UI.close, t('close')));
    const list = el('div', 'needs'); list.append(...this.game.eraNeed(this.game.era + 1).map(k => this.needRow(k)));
    const cost = el('p', 'costline'); cost.append(t('eraTime', { n: next.seconds }), this.costRow(next.cost));
    cost.querySelectorAll<HTMLElement>('.c').forEach(q => q.classList.toggle('lack', g.s.stock[q.dataset.r as Resource] < Number(q.dataset.n)));
    const go = button('primary big', tk('eraGo_' + next.id), () => { this.closeModal(); this.cb.onEra(); this.update(); }, UI.crown); go.disabled = e !== null;
    this.open('settings', head, el('p', 'lead', tk('eraWhat_' + next.id)), this.novelties(g.era + 1), el('h3', '', t('eraNeeds')), list, cost, ...(e ? [el('p', 'bad', e === 'busy' ? t('eraWork', { n: Math.floor(g.s.advance! * 100) }) : tk('ae_' + e))] : []), go);
  }
  /** Chegou uma época nova: o ano, o que mudou e o que já se pode construir. */
  era(n: number, after: () => void) {
    const e = ERAS[n], year = el('span', 'year', String(e.year));
    this.renderDock();
    this.open('intro age', year, el('h1', '', tk('era_' + e.id)), el('p', 'lead', tk('eraLead_' + e.id)), el('h3', '', t('eraNew')), this.novelties(n), button('primary big', t('resume'), () => { this.closeModal(); after(); }, UI.play));
  }

  // ---------- Avisos: o problema, a causa e um botão para resolver ----------

  private fixButton(f: Fix, cls = 'fix') {
    return button(cls, tk('fix_' + (f.kind === 'mend' && f.id === undefined ? 'mendAll' : f.kind), f.kind === 'build' ? { b: tk('b_' + f.type) } : f.kind === 'drill' ? { c: corpsName(f.corps, this.game.era).toLowerCase() } : undefined), () => this.cb.onFix(f), FIX_ICON[f.kind]);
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
    this.advice.classList.toggle('hidden', !list.length); this.advice.classList.toggle('urgent', !!list[0]?.bad);
    this.advice.replaceChildren(...(this.allAdvice ? list : list.slice(0, 1)).map(a => {
      const e = el('div', a.bad ? 'adv bad' : 'adv'), text = el('div');
      text.append(el('b', '', tk('a_' + a.id, words(a.title))), el('p', '', reason(a)));
      if (a.fix) text.append(this.fixButton(a.fix));
      if (a.also) text.append(this.fixButton(a.also));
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
    if (id !== null && !wide()) { this.dock.classList.add('hidden'); this.fab.classList.remove('hidden'); this.closeTroops(); }
    this.update();
  }

  private renderInfo() {
    const b = this.game.s.buildings.find(q => q.id === this.selected);
    if (!b) { this.select(null); return; }
    const def = BUILDINGS[b.type], done = b.built >= 1;
    const why = done ? stuck(this.game, b) : null, fix = why?.fix && !(why.fix.kind === 'look' && why.fix.id === b.id) && why.why !== 'paused' ? why.fix : undefined;
    const guns = def.guns ? b.guns ?? 0 : 0, key = `${b.id}${done}${guns}/${b.level}${def.recruits ? this.game.drill(b) + this.game.drills(b, 'cavalo') + JSON.stringify(this.game.inputs(b)) : ''}${b.up !== undefined}${b.meal}${def.beauty ? this.game.pride.next(b.type) : ''}${this.game.upgradeError(b)}${this.game.moveError(b)}/${this.game.era}${def.cycle ? this.game.pace(b.type) : ''}${def.guns ? this.game.powder : ''}${b.hurt ? `${this.game.havoc.stage(b)}${!!b.fire}${this.game.havoc.mendError(b)}${b.mending ? '' : JSON.stringify(this.game.havoc.cost(b))}` : ''}${why ? why.why + JSON.stringify([why.vars, fix]) : ''}`;
    if (this.infoFor !== key) { // só o estado muda a cada passo; os botões ficam (e as confirmações armadas também)
      this.infoFor = key;
      const head = el('div', 'head'); head.append(thumb(b.type, 'pic'), el('h2', '', tk('b_' + b.type)), button('icon', '', () => this.select(null), UI.close, t('close')));
      const status = el('p', 'status'), bar = el('span', 'track'), fill = el('span', 'fill'); bar.append(fill);
      this.info.replaceChildren(head, el('p', 'desc', tk('d_' + b.type)));
      const harm = this.harmCard(b); if (harm) this.info.append(harm);
      if (def.cycle) {
        const pace = this.game.pace(b.type), S = SEASONS[this.game.season.index].work[b.type] ?? 1, row = el('span', 'fxs');
        if (pace && this.game.speed(b)) this.info.append(this.flowRow(b.type, this.game.speed(b) * pace, b));
        if (S !== 1 && this.game.speed(b)) row.append(chip(SEASON_MEDAL[this.game.season.index], `${this.seasonName}: ${S > 1 ? '+' : '−'}${Math.round(Math.abs(S - 1) * 100)}%`, S > 1));
        if (this.door) row.append(...this.game.happenings.spells.filter(q => this.game.happenings.touches(q.id, b.type)).map(q => this.door!.spellRow(q.id, q.left)));
        if (row.children.length) this.info.append(row);
      }
      if (done && this.game.meals.serves(b)) this.info.append(this.mealRow(b)); else this.infoMeal = undefined;
      if (done && def.recruits) this.info.append(this.drillRow(b));
      if (def.beauty) this.info.append(this.prideNote(b.type));
      if (def.perks) this.info.append(this.stageList());
      if (this.game.havoc.stage(b) < 3) this.info.append(status, bar);
      if (why && why.why !== 'garrison' && why.why !== 'paused' && !(harm && ['ruin', 'fire', 'mending', 'mendLack'].includes(why.why))) { this.info.append(el('p', 'why', reason(why))); if (fix) this.info.append(this.fixButton(fix)); }
      // Um baluarte sem canhões, ou com eles calados, pouco faz.
      if (done && guns < (def.guns ?? 0)) { const m = this.game.count('fundicao', false) ? undefined : ({ kind: 'build', type: 'fundicao' } as const); this.info.append(el('p', 'why', t('gunsWhy', { n: def.guns! - guns }))); this.info.append(m ? this.fixButton(m) : this.fixButton({ kind: 'trade' })); }
      else if (done && def.guns && !this.game.powder) { this.info.append(el('p', 'why', t('gunsDry')), this.fixButton(this.game.count('polvorista', false) ? { kind: 'trade' } : { kind: 'build', type: 'polvorista' })); }
      const acts = el('div', 'acts');
      this.infoLive = { status, bar: fill, harm: harm ? this.infoHarm : undefined };
      const card = harm && b.up === undefined ? null : this.levelCard(b); // primeiro repara-se
      if (card) this.info.append(card);
      if (done && def.cycle) { const p = button('ghost', '', () => { this.cb.onPause(b.id); this.update(); }, UI.pause); p.append(el('span')); this.infoLive.pause = p; acts.append(p); }
      if (b.type === 'camara' && this.game.lastEra > this.game.era) acts.append(button('ghost', tk('eraGo_' + ERAS[this.game.era + 1].id), () => this.eraSheet(), UI.crown));
      if (done && b.type === 'mercado') acts.append(button('ghost', t('caravans'), () => { this.select(null); this.openTrade(); }, UI.hands));
      if (this.game.moveError(b) !== 'fixed') { const e = this.game.moveError(b), m = button('ghost', t('relocate'), () => this.cb.onMove(b.id), UI.move, e ? tk('me_' + e) : undefined); m.disabled = !!e; acts.append(m); }
      if (b.type !== 'camara' && !def.stages) {
        const d = button('ghost danger', t('demolish'), () => { if (armed(d, t('sure'))) { this.cb.onDemolish(b.id); this.select(null); } }, UI.trash);
        acts.append(d);
      }
      if (acts.children.length) this.info.append(acts);
    }
    const live = this.infoLive!;
    const soon = b.type === 'camara' ? this.game.s.advance : undefined;
    const f = !done ? b.built : soon !== undefined ? soon : b.working && def.cycle ? b.progress / this.game.cycle(b) : 0;
    this.infoMeal?.();
    if (live.harm && b.hurt) { live.harm.text.textContent = b.mending ? t('mendWork', { n: Math.floor((1 - b.hurt / b.mending) * 100) }) : ''; live.harm.bar.style.width = `${b.hurt * 100}%`; }
    if (live.up && b.up !== undefined) { live.up.text.textContent = t('upWork', { n: Math.floor(b.up * 100) }); live.up.bar.style.width = `${b.up * 100}%`; }
    this.info.querySelectorAll<HTMLElement>('.lvl .c').forEach(q => q.classList.toggle('lack', this.game.s.stock[q.dataset.r as Resource] < Number(q.dataset.n)));
    live.status.textContent = this.game.cutOff(b) && def.cycle ? t('st_siege') : !done ? `${t('st_building')} · ${Math.floor(b.built * 100)}%` : soon !== undefined ? t('eraWork', { n: Math.floor(soon * 100) }) : def.guns ? t('st_guns', { n: guns, of: def.guns }) : b.paused && !b.working ? t('st_paused') : b.workers < def.workers ? t('st_noWorker')
      : b.working ? t('st_working') : def.recruits && this.game.ranks >= this.game.garrison ? t('st_full') : def.inputs ? t('st_waiting') : t('st_idle');
    live.bar.style.width = `${f * 100}%`;
    live.bar.parentElement!.classList.toggle('hidden', !f);
    if (live.pause) { live.pause.lastElementChild!.textContent = b.paused ? t('resume') : t('stop'); live.pause.firstElementChild!.innerHTML = b.paused ? UI.play : UI.pause; }
  }

  /** Os estragos: quanto falta para cair, o que deixou de fazer, e o botão para o reparar. */
  private harmCard(b: Building): HTMLElement | null {
    const g = this.game, H = g.havoc, n = H.stage(b), def = BUILDINGS[b.type];
    if (!n || b.built < 1) return null;
    const box = el('div', `lvl harm s${n}`), top = el('div', 'lvtop'), bar = el('span', 'track'), fill = el('span', 'fill'), text = el('small'), what: string[] = [];
    top.append(icon(UI.warn), el('b', '', tk('dm_' + n)), text); bar.append(fill); box.append(top, bar);
    if (b.fire) what.push(t('dmFire'));
    if (n > 2 && b.type !== 'camara') what.push(t('dmStop')); else if (def.cycle) what.push(t('dmWork', { n: Math.round(HAVOC.speed[n] * 100) }));
    for (const k of ['housing', 'defence'] as const) { const full = g.perk({ ...b, hurt: undefined }, k), now = g.perk(b, k); if (now < full) what.push(t(k === 'housing' ? 'dmHome' : 'dmDefence', { a: now, b: full })); }
    if (n > 1 && b.type !== 'camara' && g.rules.raze) what.push(t('dmRisk'));
    if (what.length) box.append(el('small', '', what.join(' ')));
    if (!b.mending) {
      const e = H.mendError(b), go = button('primary', t('mend'), () => { this.cb.onFix({ kind: 'mend', id: b.id }); this.update(); }, UI.hammer);
      go.disabled = e !== null;
      box.append(this.costRow(H.cost(b)));
      if (e === 'fire' || e === 'siege') box.append(el('small', 'why', tk('md_' + e)));
      box.append(go);
    }
    this.infoHarm = { text, bar: fill };
    return box;
  }
  private infoHarm?: { text: HTMLElement; bar: HTMLElement };

  private infoMeal?: () => void;
  /** A merenda desta oficina: nada, pão ou petiscos, e o que se está a comer agora. */
  private mealRow(b: Building) {
    const g = this.game, M = g.meals, box = el('div', 'drill'), seg = el('div', 'corps pick'), note = el('small'), all = button('link', t('mealAll'), () => { this.cb.onMeal(null, b.meal); this.update(); });
    for (const m of [undefined, ...MEALS]) {
      const e = button(m === b.meal ? 'on' : '', '', () => { if (m !== b.meal) { this.cb.onMeal(b.id, m); this.infoFor = ''; this.update(); } }, m === 'pao' ? RES_ICON.pao : m ? RES_ICON[M.treat ?? 'queijo'] : UI.close, m ? t('mealFast', { n: num(MEAL.pace[m]) }) : undefined);
      e.append(el('span', '', m ? `${tk('meal_' + m)} ×${num(MEAL.pace[m])}` : t('meal_nada'))); e.dataset.meal = m ?? 'nada'; seg.append(e);
    }
    this.infoMeal = () => {
      note.textContent = b.fed ? t('mealOn', { r: tk(b.ate === 'petisco' ? 'meal_petisco' : 'meal_pao').toLowerCase(), t: clock(b.fed) }) : !b.meal ? t('mealNone') : !M.has(b.meal) ? (b.meal === 'pao' ? t('mealNoBread') : TREATS.some(r => g.s.buildings.some(q => BUILDINGS[q.type].outputs?.[r])) ? t('mealNoTreat') : t('mealMake')) : t('mealWait');
    };
    box.append(el('b', '', t('meal')), seg, note, all);
    return box;
  }
  /** Que tipo de soldado se treina aqui, e contra quem é que ele é bom. */
  private drillRow(b: Building) {
    const g = this.game, now = g.drill(b), box = el('div', 'drill'), seg = el('div', 'corps pick');
    for (const k of CORPS) {
      const can = g.drills(b, k), e = button(k === now ? 'on' : '', '', () => { if (k !== now) { this.cb.onDrill(b.id, k); this.infoFor = ''; this.update(); } }, CORPS_ICON[k], can ? undefined : t('coLevel'));
      e.append(el('span', '', corpsName(k, g.era))); e.disabled = !can; e.dataset.corps = k; seg.append(e);
    }
    const tip = (k: Corps) => t('coVs', { a: corpsName(BEATS[k], g.era).toLowerCase(), b: corpsName(BEATEN[k], g.era).toLowerCase() });
    box.append(el('b', '', t('coTrain')), seg, el('small', '', `${tip(now)}${now === 'besta' ? `, ${t('coWall')}` : now === 'cavalo' ? `, ${t('coField')}` : ''}.`));
    return box;
  }
  /** Quantos há de cada tipo, lado a lado; o que mais há fica a cheio. */
  private corpsRow(m: Mix, foes = false) {
    const row = el('div', `corps${foes ? ' foes' : ''}`), top = Math.max(...CORPS.map(k => m[k]));
    for (const k of CORPS) { const c = el('span', !m[k] ? 'none' : m[k] === top ? 'most' : ''); c.title = corpsName(k, this.game.era); c.append(icon(CORPS_ICON[k]), el('b', '', String(Math.floor(m[k]))), el('small', '', corpsName(k, this.game.era))); row.append(c); }
    return row;
  }
  /** De que gente é feita a tropa, de que gente é a próxima incursão e quem lhe faz melhor frente. */
  private corpsBox() {
    const g = this.game, box = el('div', 'match'), mine = el('div'), theirs = el('div'), note = el('small'); let key = '';
    const paint = () => {
      const { corps } = g, near = g.war.foes.find(q => q.mix && !q.from), n = g.war.next, mix = near?.mix ?? (n.kind === 'post' ? undefined : n.mix), men = near ? standing(near) : n.strength, k = JSON.stringify([corps, mix, men, g.era, !!near]);
      if (k === key) return;
      key = k;
      mine.replaceChildren(el('b', '', t('coOurs')), this.corpsRow(corps));
      theirs.replaceChildren(...(mix ? [el('b', '', t(near ? 'coHere' : 'coTheirs')), this.corpsRow(headcount(mix, men), true)] : []));
      note.textContent = mix ? t('coAnswer', { a: getLang() === 'pt' ? corpsName(answerTo(mix), g.era).toLowerCase() : corpsName(answerTo(mix), g.era) }) : '';
    };
    box.append(mine, theirs, note); this.troopLive.push(paint);
    return box;
  }

  /** Em que nível está o edifício, o que ganha no seguinte e o botão para o melhorar. */
  private levelCard(b: Building): HTMLElement | null {
    const g = this.game, ups = LEVELS[b.type], n = b.level ?? 1, u = g.nextLevel(b);
    if (!ups || b.built < 1) return null;
    const box = el('div', 'lvl'), top = el('div', 'lvtop'), pips = el('span', 'pips');
    for (let k = 0; k <= ups.length; k++) pips.append(icon(UI.star, `ic${k < n ? ' on' : ''}`));
    top.append(el('b', '', levelName(b.type, n)), pips); box.append(top);
    if (!u) { box.append(el('small', '', t('upTop'))); return box; }
    if (b.up !== undefined) {
      const text = el('small'), bar = el('span', 'track'), fill = el('span', 'fill'); bar.append(fill);
      box.append(text, bar); this.infoLive!.up = { text, bar: fill };
      return box;
    }
    const e = g.upgradeError(b), row = this.costRow(u.cost), go = button('primary', t('upgrade'), () => { this.cb.onUpgrade(b.id); this.update(); }, UI.up);
    go.disabled = e !== null;
    const what = el('small'); what.append(el('b', '', t('upgradeTo', { x: levelName(b.type, n + 1) })), el('br'), this.gains(b, u).join(', '));
    box.append(what, row);
    if (e && e !== 'cost') box.append(el('small', 'why', tk('ue_' + e, { e: g.lastEra ? tk('eraIn_' + ERAS[Math.min(TOP_ERA, g.lastEra)].id) : '' })));
    box.append(go);
    return box;
  }
  private gains(b: Building, u: Upgrade): string[] {
    const out: string[] = [];
    for (const k of ['housing', 'recruits', 'defence', 'territory'] as const) if (u[k]) out.push(t(`up_${k}`, { a: this.game.perk(b, k), b: u[k] }));
    if (u.speed) out.push(t('up_speed', { n: num(u.speed / this.game.speed(b)) }));
    return out;
  }
  /** Uma obra em poucas palavras, para o botão de desfazer. */
  stepName(q: Step) {
    const type = q.kind === 'demolish' ? q.b.type : 'id' in q ? this.game.s.buildings.find(b => b.id === q.id)?.type : undefined;
    return tk('un_' + q.kind, type ? { b: tk('b_' + type).toLowerCase() } : undefined);
  }

  // ---------- Ordens à tropa ----------

  /** Abre (ou fecha) o painel da tropa. */
  openTroops(on = this.troops.classList.contains('hidden')) {
    this.troops.classList.toggle('hidden', !on); this.troopBtn.classList.toggle('on', on); this.troopKey = '';
    if (on && !wide()) { this.select(null); this.dock.classList.add('hidden'); this.fab.classList.remove('hidden'); }
    if (on) this.renderTroops();
  }
  closeTroops() { if (!this.troopsOpen) return false; this.openTroops(false); return true; }
  get troopsOpen() { return !this.troops.classList.contains('hidden'); }

  /** O que a tropa está a fazer agora. */
  private get duty() {
    const g = this.game, { war, s } = g, o = s.orders;
    if (s.soldiers < 1) return 'none';
    if (war.camp?.siege!.sortie) return 'sortie';
    if (s.raids.some(r => r.fight && (r.fight.field || !war.absent(r)))) return 'fight';
    return !o ? 'guard' : o.mode === 'attack' ? 'attack' : s.army && Math.hypot(s.army.x - o.x, s.army.z - o.z) < 8 ? 'hold' : 'going';
  }
  private renderTroops() {
    const g = this.game, { war, s } = g, duty = this.duty, coming = war.foes.find(r => !r.fight && !r.siege?.on), siege = war.besieged, broken = !!war.skirmish || !!(war.camp?.siege!.sortie && war.camp.fight);
    const eh = war.orderError('hold'), ea = war.orderError('attack'), key = [duty, !!coming, siege, broken, war.canRetreat, eh, ea, this.captains.key, g.era].join();
    if (key !== this.troopKey) {
      this.troopKey = key; this.troopLive = [];
      const close = button('icon', '', () => this.closeTroops(), UI.close, t('close')), tabs = this.captains.tabs(this.troopLive);
      if (this.captains.who !== 0) {
        this.troops.replaceChildren(...(tabs ? [tabs] : []), ...this.captains.panel(this.orderRow, m => this.corpsRow(m), this.troopLive, close));
        for (const f of this.troopLive) f();
        return;
      }
      const head = el('div', 'head'), text = el('div'), men = el('small');
      text.append(el('h3', '', tk('now_' + duty)), men); head.append(icon(RES_ICON.soldado, 'ic big'), text, close);
      this.troopLive.push(() => { men.textContent = t('nMen', { n: Math.floor(s.soldiers) }); });
      const row = (name: 'orBreak' | 'orBack' | 'orGuard' | 'orMove' | 'orHold' | 'orSortie' | 'orAttack', svg: string, act: OrderAct, err: OrderError | null, odds?: () => { force: number; foe: number } | null, on = false) =>
        this.orderRow({ name: tk(name), note: tk(name + 'Note'), svg, go: () => this.cb.onOrder(act), off: err && tk('oe_' + err), odds, on });
      const list: HTMLElement[] = [];
      if (duty !== 'none') {
        list.push(war.canRetreat ? row(broken ? 'orBreak' : 'orBack', UI.back, 'back', null, coming ? () => this.guardOdds() : undefined) : row('orGuard', UI.shield, 'back', null, coming ? () => this.guardOdds() : undefined, true));
        if (!siege) list.push(row(s.orders?.mode === 'hold' ? 'orMove' : 'orHold', UI.flag, 'hold', eh));
        if (siege) list.push(row('orSortie', UI.swords, 'attack', ea, () => ({ force: this.game.war.sortieForce, foe: this.game.war.camp?.strength ?? 0 })));
        else list.push(row('orAttack', UI.swords, 'attack', ea, () => this.game.war.advance));
      } else { const f = { kind: 'build', type: 'quartel' } as const; list.push(...(g.count('quartel', false) ? [] : [this.fixButton(f)])); }
      this.troops.replaceChildren(...(tabs ? [tabs] : []), head, this.corpsBox(), ...list);
    }
    for (const f of this.troopLive) f();
  }
  /** Um botão de ordem, com as hipóteses por baixo se houver contra quem. */
  private orderRow: OrderRow = o => {
    const b = button(`order${o.on ? ' on' : ''}`, '', () => { if (!o.on) o.go(); }, o.svg), box = el('div'), line = el('small', 'odds');
    box.append(el('b', '', o.name), el('small', '', o.off ?? o.note), line); b.append(box); b.disabled = !!o.off;
    if (o.odds && !o.off) this.troopLive.push(() => {
      const q = o.odds!(), k = q && chance(this.game.war.chance(q.force, q.foe));
      line.textContent = q ? `${t('orForce', { a: Math.floor(q.force), b: q.foe })}: ${tk('chance' + k)}` : ''; line.dataset.k = String(k ?? '');
    });
    return b;
  };
  /** Abre o painel da tropa numa companhia, ou na lista de quem se pode contratar. */
  openCaptains(who: number | 'mais' = 'mais') { this.captains.who = who; this.openTroops(true); }
  /** A força da vila, se ficarem em casa, contra quem aí vem. */
  private guardOdds(): { force: number; foe: number } | null { const { war } = this.game, r = war.foes.find(q => !q.fight && !q.siege?.on); return r ? { force: r.from ? war.guard : war.defence, foe: r.strength } : null; }

  // ---------- Avisos e janelas ----------

  toast(msg: string, kind: 'info' | 'bad' | 'good' | 'gold' = 'info', how?: Cause, medal?: string) {
    const e = el('div', `toast${kind === 'info' ? '' : ' ' + kind}`), stay = how ? 9000 : kind === 'gold' || medal ? 6500 : 4200;
    if (medal) { e.classList.add('told'); e.append(icon(medal, 'medal')); }
    e.append(el('span', '', msg));
    // Más notícias trazem a solução.
    if (how) { if (how.why) e.append(el('small', '', reason(how))); if (how.fix) { const b = this.fixButton(how.fix, 'act'); b.addEventListener('click', () => e.remove()); e.append(b); } }
    this.toasts.prepend(e);
    setTimeout(() => e.classList.add('out'), stay);
    setTimeout(() => e.remove(), stay + 600);
    for (const old of [...this.toasts.querySelectorAll('.toast')].slice(3)) old.remove();
  }

  /** Fecha a janela aberta; diz se havia alguma. */
  closeModal(): boolean { const m = this.modal; m?.remove(); this.modal = null; return !!m; }
  get modalOpen() { return !!this.modal; }
  /** Janelas que pedem uma resposta (começo, época nova, fim): o jogo só anda depois do botão. */
  get asking() { return !!this.modal?.querySelector('.intro'); }
  /** Janela que se lê com calma: o jogo espera que se feche. */
  get waiting() { return !!this.modal?.querySelector('.pausa, .waits'); }
  get busy() { return this.selected !== null || this.troopsOpen; }

  open(cls: string, ...kids: (Node | string)[]) {
    this.closeModal();
    const back = el('div', 'modal'), box = el('div', `sheet glass ${cls}`);
    box.append(...kids); back.append(box);
    back.onclick = e => { if (e.target === back && !cls.startsWith('intro')) this.closeModal(); };
    this.modal = back;
    document.body.append(back);
  }

  private controls() {
    const c = el('div', 'controls'), touch = matchMedia('(pointer: coarse)').matches;
    for (const k of touch ? ['tPan', 'tZoom', 'tTap', 'tRoad'] : ['cPan', 'cZoom', 'cRot', 'cKeys', 'cEdge', 'cTurn', 'cRoad', 'cFight', 'cBell', 'cTroop', ...(this.pick ? ['cPick', 'cSend'] : []), 'cUndo', 'cMap']) { const [a, b] = tk(k).split('|'), r = el('div'); r.append(el('b', '', a), el('span', '', b)); c.append(r); }
    return c;
  }

  /** Abertura: onde se está e o que se quer. O resto explica-o o guia, ou fica guardado em «Como se joga». `seen`: já fez o guia. */
  intro(start: (guide: boolean) => void, seen: boolean) {
    const c = this.campaign, own = ['intro3', 'intro4'].filter(k => c && hasOwn(k));
    const list = (keys: string[]) => { const l = el('ol', 'steps'); for (const k of keys) l.append(el('li', '', tk(k))); return l; };
    const gift = c && Object.keys(c.gift).length ? [this.costRow(c.gift, 'reward')] : [];
    for (const g of gift) g.prepend(t('aboutLegacy'));
    const how = el('details'); how.append(el('summary', '', t('howTo')), list(['intro1', 'intro2', 'intro3', ...(this.game.lastEra && !c ? ['intro4'] : [])].filter(k => !own.includes(k))), this.controls());
    const go = (guide: boolean) => () => { this.closeModal(); start(guide); }, acts = el('div', 'acts2');
    acts.append(button('primary big', t(seen ? 'start' : 'guideStart'), go(!seen), UI.flag), button('ghost', t(seen ? 'guideAgain' : 'guideKnow'), go(seen)));
    this.open('intro opening', ...(c ? [el('small', 'over', `${t('chapterN', { n: c.n })} · ${c.year}`)] : []), el('h1', '', c ? tk('title') : 'Raia'), el('p', 'lead', t('introLead')), ...own.map(k => el('p', '', tk(k))), ...gift, acts, how);
  }

  victory(after: () => void) {
    const s = this.game.s, c = this.campaign;
    if (c) {
      // Fim de um capítulo: o que se fez, o que ele deixa às outras terras, e o que vem a seguir.
      const left = Object.keys(c.legacy).length ? [this.costRow(c.legacy, 'reward')] : [];
      for (const g of left) g.prepend(t('aboutLegacy'));
      this.open('intro', el('small', 'over', `${t('chapterN', { n: c.n })} · ${c.year}`), el('h1', '', tk('winTitle')), el('p', 'lead', tk('winText', { m: Math.round(s.time / 60), c: s.settlers, r: s.raidsSurvived })), ...left, ...(c.last ? [el('p', '', t('campaignEnd'))] : []),
        button('primary big', c.next ? t('chapterNext', { c: c.next.name }) : t('campaignBack'), () => c.go(c.next?.id), UI.flag), ...(c.next ? [button('ghost', t('campaignBack'), () => c.go())] : []), button('ghost', t('keepPlaying'), () => { this.closeModal(); after(); }));
      return;
    }
    this.open('intro', el('h1', '', tk('win_' + (s.path ?? 'guerra'))), el('p', 'lead', t(this.game.lastEra ? 'winEras' : 'winText', { m: Math.round(s.time / 60), c: s.settlers, r: s.raidsSurvived })),
      button('primary big', t('keepPlaying'), () => { this.closeModal(); after(); }, UI.play), button('ghost', t('titleBack'), () => this.cb.onTitle(), UI.home), button('ghost', t('newGame'), () => this.cb.onNewGame()));
  }

  /** O menu da partida: continuar, sair para o menu inicial e as definições. A sós, o jogo para enquanto está aberto. */
  openMenu() {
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
    const room = !!this.session, big = (cls: string, label: string, note: string, act: () => void, svg: string) => { const b = button(cls + ' big', label, act, svg); b.lastElementChild!.append(el('small', '', note)); return b; };
    const out = this.table ? big('ghost', t('titleBack'), t('mesaExitNote'), () => this.cb.onTitle(), UI.home) : room ? big('ghost', t('roomExit'), t('roomExitNote'), () => this.cb.onTitle(), UI.home) : big('ghost', t('titleBack'), t('titleNote'), () => this.cb.onTitle(), UI.home);
    const chapters = this.campaign && button('ghost', t('campaignBack'), () => this.campaign!.go(), UI.crown);
    const ng = button('ghost danger', t(this.campaign ? 'chapterAgain' : 'newGame'), () => { if (armed(ng, t('newGameConfirm'))) this.cb.onNewGame(); });
    const keys = el('details'); keys.append(el('summary', '', t('controls')), this.controls());
    const head = el('div', 'head'); head.append(el('h2', '', t('menu')), button('icon', '', () => this.closeModal(), UI.close, t('close')));
    this.open('settings pausa', head,
      button('primary big', t('keepPlaying'), () => this.closeModal(), UI.play), out, ...(chapters ? [chapters] : []), ...(room || this.guide ? [] : [button('ghost', t('guideAgain'), () => { this.closeModal(); this.cb.onGuide(); }, UI.book)]), el('h3', '', t('settings')),
      seg(t('language'), [['pt', 'Português'], ['en', 'English']], getLang(), v => { setLang(v as 'pt' | 'en'); this.renderAll(); this.openMenu(); }),
      seg(t('quality'), [['auto', t('auto')], ['high', t('high')], ['low', t('low')]], this.settings.quality, v => this.settings.setQuality(v as Quality)),
      ...(this.session ? [] : [levelRow(level(), v => { setLevel(v); this.game.s.level = v; this.update(); })]),
      vol('fx'), vol('music'),
      keys, ...(this.online ? [] : [ng]), el('small', 'credits', `${t('credits')} · ${this.settings.stats()} ${t('trees')}`));
  }

  // ---------- Atualização (4 vezes por segundo) ----------

  update() {
    const g = this.game, s = g.s;
    for (const r of RESOURCES) {
      const e = this.res.get(r), v = Math.floor(s.stock[r]);
      if (!e) continue;
      const later = (LATER[r] ?? 0) > g.era && !v;
      e.chip.classList.toggle('hidden', later);
      if (v === e.v) continue;
      if (v > e.v) { e.chip.classList.remove('up'); void e.chip.offsetWidth; e.chip.classList.add('up'); }
      e.v = v; e.n.textContent = String(v);
    }
    const treats = TREATS.map(r => Math.floor(s.stock[r])), sum = treats.reduce((a, b) => a + b, 0), tag = treats.join() + getLang();
    if (tag !== this.treatKey) {
      this.treatKey = tag;
      this.treats.replaceChildren(icon(RES_ICON[g.meals.treat ?? 'queijo']), el('b', '', String(sum))); this.treats.title = TREATS.map((r, i) => `${tk('r_' + r)}: ${treats[i]}`).join(' · ');
    }
    this.treats.classList.toggle('hidden', !sum && !s.buildings.some(b => TREATS.some(r => BUILDINGS[b.type].outputs?.[r])));
    this.star.textContent = String(g.pride.value); this.starChip.classList.toggle('due', g.pride.due); this.starChip.title = t('prideTip', { n: g.pride.value });
    this.pop.textContent = `${s.settlers + g.ranks}/${g.housing}`;
    this.pop.parentElement!.classList.toggle('low', s.settlers + g.ranks >= g.housing);
    this.root.classList.toggle('late', g.era > 0 || (innerWidth < 1600 && !this.treats.classList.contains('hidden'))); // mais recursos: no telemóvel ao alto a barra precisa de duas linhas
    const defence = g.war.defence, next = g.war.next, eta = g.war.arrives;
    this.def.textContent = String(Math.floor(defence));
    const f = s.raids.find(r => r.fight), camp = g.war.camp, hit = g.castile?.assault;
    const truce = s.trade.truce;
    this.raid.textContent = truce > 0 && eta === null ? `${t('truceNow')} ${clock(truce)}` : f ? t('fightNow', { a: standing(f), b: Math.floor(f.siege ? f.fight!.defence : defence) }) : camp ? `${t('siegeNow')} ${clock(camp.siege!.left / (g.trade.allies ? RAIA.siege.helped : 1))}` : eta !== null ? `${t('raidNow')} ${clock(eta)}` : clock(next.seconds);
    this.raidChip.classList.toggle('now', g.war.foes.length > 0 || !!hit || !!s.rivals?.marches.length);
    this.raidChip.classList.toggle('low', !g.war.foes.length && next.seconds < 90 && next.strength > next.defence);
    if (camp && g.war.wallLeft < camp.siege!.left) this.raid.textContent += ` · ${t('siegeWall', { t: clock(g.war.wallLeft) })}`;
    if (g.castile) this.raidChip.title = `${t('tipRaid')}. ${this.nextRaid()}`;
    const last = g.history.last, men = Math.floor(g.ranks);
    this.undoBtn.disabled = !last; this.undoBtn.title = last ? t('undoWhat', { x: this.stepName(last) }) : t('undoNone');
    this.troopBtn.lastElementChild!.textContent = String(men); this.troopBtn.classList.toggle('away', !!s.orders || g.bands.away.length > 0); this.troopBtn.classList.toggle('none', men < 1);
    if (this.troopsOpen) this.renderTroops();
    this.map?.root.classList.toggle('alert', g.war.foes.length > 0);
    this.renderAge();
    this.renderGoals();
    this.renderAdvice();

    // Cartões: esbatidos sem materiais, com a fase das obras e o que o objetivo pede agora.
    const goal = g.goals[s.goal], wanted = new Set(!this.guided('goals') ? [] : goal?.tasks.filter(k => k.kind === 'build' && taskProgress(k, g) < k.n).map(k => (k as { type: BuildingType }).type));
    this.cards.querySelectorAll<HTMLButtonElement>('.card[data-type]').forEach(c => {
      const type = c.dataset.type as BuildingType, def = BUILDINGS[type], n = g.count(type, false);
      c.classList.toggle('poor', !g.affordable(def.cost));
      c.classList.toggle('want', wanted.has(type));
      const locked = !g.allows(type);
      c.disabled = locked || (!!def.stages && n >= def.stages); c.classList.toggle('locked', locked); c.querySelector('.later')?.classList.toggle('hidden', !locked);
      (c.querySelector('.badge') as HTMLElement).textContent = def.stages ? `${n}/${def.stages}` : n ? String(n) : '';
      c.querySelectorAll<HTMLElement>('.cost .c').forEach(q => q.classList.toggle('lack', s.stock[q.dataset.r as Resource] < Number(q.dataset.n)));
    });
    const wall = !!goal?.tasks.some(k => k.kind === 'walled' && taskProgress(k, g) < k.n), wc = this.cards.querySelector('[data-tool=muralha]');
    if (wc) { wc.classList.toggle('want', wall); wc.querySelector('.badge')!.textContent = g.walls.at.size ? `${Math.round((100 * g.walls.built.size) / g.walls.at.size)}%` : ''; }
    this.dock.querySelectorAll<HTMLElement>('[data-tab]').forEach((b, i) => b.classList.toggle('want', TABS[i][1].some(q => wanted.has(q)) || (wall && TABS[i][0] === 'defesa') || (TABS[i][0] === 'rivais' && !!s.rivals && (s.rivals.offers.length > 0 || Object.keys(s.rivals.asks).length > 0)) || (TABS[i][0] === 'raia' && (!!hit || !!goal?.tasks.some(k => (k.kind === 'posts' || k.kind === 'post' || k.kind === 'villages') && taskProgress(k, g) < k.n))) || (TABS[i][0] === 'vizinhos' && (!!s.trade.ask || !!goal?.tasks.some(k => (k.kind === 'trips' || k.kind === 'friend') && taskProgress(k, g) < k.n)))));
    if (this.selected !== null) this.renderInfo();
    // Pedido novo (ou acabado): o separador dos vizinhos muda de cartões.
    if (TABS[this.tab][0] === 'vizinhos' && this.asked !== this.askKey) this.renderDock();
    if (this.session) { this.renderBoard(); if (TABS[this.tab][0] === 'rivais' && this.rivalKey !== this.rivalState) this.renderDock(); }
    if (!this.dock.classList.contains('hidden')) for (const f of this.trade) f();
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
