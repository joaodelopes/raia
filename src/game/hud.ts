import { FIELD, RESOURCES, BUILDINGS, BuildingType, LEVELS, TOP_ERA, Resource, Stock, type Upgrade } from '../sim/data';
import { Game, PlaceError, type Building } from '../sim/game';
import { pathDone, taskProgress, type Task } from '../sim/goals';
import { centuryName, clock, hasOwn, hasText, landName, getLang, place, setLang, t, tk } from '../i18n';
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
import { Barter } from './barter';
import { Border } from './border';
import { Goods } from './goods';
import { Helper } from './helper';
import { Mission, type FallHooks } from './mission';
import { campOf, standKey, standRow, type StandAct } from './stands';
import { Rail, lead, type Place } from './rail';
import { advise, maker, stronger, stuck, supply, type Cause, type Fix, type Vars } from '../sim/advice';
import { HAVOC } from '../sim/havoc';
import { standing, type OrderError, type Survey } from '../sim/war';
import { BEATEN, BEATS, CORPS, DRILL, answerTo, headcount, type Corps, type Mix } from '../sim/corps';
import { CELL } from '../sim/grid';
import type { Step } from '../sim/undo';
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
import { GRIT } from '../sim/grit';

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
  /** Onde espera um tipo de tropa: noutro sítio, em casa, ou ir vê-lo. */
  onStand(k: Corps, what: StandAct): void;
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

/** Separadores do painel Construir, pela ordem em que fazem falta. */
const TABS: [string, BuildingType[]][] = [
  ['vila', ['casa', 'lenhador', 'pedreira']],
  ['comida', ['quinta', 'padaria', 'moinho', 'queijaria', 'fumeiro', 'adega']],
  ['comercio', ['corticeiro', 'mercado', 'estalagem', 'lagar']],
  ['soldados', ['armeiro', 'quartel', 'tiro', 'cavalos', 'comenda', 'polvorista', 'fundicao']],
  ['muralhas', ['torre', 'castelo', 'baluarte']],
  ['beleza', ['fonte', 'pelourinho', 'cruzeiro', 'jardim', 'igreja', 'misericordia', 'paco']] // o que dá prestígio
];
const TAB_ICON: Record<string, string> = { vila: UI.home, comida: RES_ICON.pao, comercio: RES_ICON.moeda, soldados: RES_ICON.soldado, muralhas: UI.wall, beleza: UI.laurel };
/** O que só interessa depois de outra coisa: até lá, não ocupa lugar no painel. */
const AFTER: Partial<Record<BuildingType, BuildingType>> = { moinho: 'padaria', tiro: 'quartel', cavalos: 'quartel', queijaria: 'padaria', fumeiro: 'padaria', adega: 'padaria', comenda: 'quartel', fonte: 'padaria', pelourinho: 'padaria', cruzeiro: 'padaria', jardim: 'padaria' };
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
const FIX_ICON: Record<Fix['kind'], string> = { scores: UI.flag, build: UI.hammer, look: UI.home, resume: UI.play, move: UI.people, wall: UI.wall, raid: UI.swords, relief: UI.flag, trade: UI.hands, truce: UI.flag, rivals: UI.people, raia: UI.flag, sortie: UI.swords, era: UI.crown, orders: UI.flag, improve: UI.up, bell: UI.bell, chase: UI.swords, mend: UI.hammer, pride: UI.laurel, captain: UI.helm, meal: UI.meal, mission: UI.heart };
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
  /** Os botões de baixo, e o que está aberto por cima deles. */
  private rail: Rail; private at: Place | null = null; private dockKey = '';
  /** Edifícios que alguém mandou procurar: mostram-se já, mesmo que ainda fosse cedo. */
  private named = new Set<BuildingType>();
  private barter: Barter; private border: Border | null = null; private goods: Goods; private mission: Mission; private helper: Helper;
  private gritChip = el('button', 'chip grit hidden'); private grit = el('b');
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
  private deck = el('div', 'deck'); private undoBtn!: HTMLButtonElement; private mapBtn!: HTMLButtonElement;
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
  /** O desenho da muralha tem a sua própria barra. */
  addWall(nodes: HTMLElement[]) { this.walling = nodes; this.root.append(...nodes); }
  private walling: HTMLElement[] = [];
  addPick(pick: { button: HTMLElement; bar: HTMLElement }) { this.pick = pick; this.renderAll(); }

  private get campaign() { return this.settings.campaign; }

  constructor(private game: Game, public cb: HudCallbacks, private settings: HudSettings, private session?: Session, private table?: Table) {
    this.root.id = 'gamehud';
    this.captains = new Captains(game, cb, () => { this.troopKey = ''; this.renderTroops(); });
    document.body.append(this.tags);
    if (session) this.root.classList.add('room');
    this.rail = new Rail(game, ['construir', 'trocas', 'tropa', ...(game.castile ? ['fronteira'] as const : []), ...(session ? ['rivais'] as const : [])], p => this.go(this.at === p ? null : p));
    const update = () => this.update(), hooks = { fix: (f: Fix, cls?: string) => this.fixButton(f, cls), reason, cost: (c: Partial<Stock>, cls?: string) => this.costRow(c, cls), update, open: (cls: string, ...kids: (Node | string)[]) => this.open(cls, ...kids), close: () => { this.closeModal(); } };
    this.barter = new Barter(game, { act: (what, id) => this.cb.onTrade(what, id), cost: hooks.cost, build: () => this.suggest('mercado'), pic: () => thumb('mula', 'pic') });
    if (game.castile) this.border = new Border(game, { ...hooks, act: (what, id, men) => this.cb.onPost(what, id, men), truce: () => this.cb.onTrade('truce') });
    this.goods = new Goods(game, { ...hooks, buy: r => { this.barter.want(r); this.openTrade(); }, pic: type => thumb(type, 'pic') });
    this.mission = new Mission(game, { ...hooks, label: k => this.taskLabel(k), go: k => this.taskGo(k)?.(), path: id => this.pathGo(id) });
    this.helper = new Helper(this.root);
    window.addEventListener('resize', () => { this.place(); this.rail.aim(); this.helper.close(); });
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
    for (const group of [['madeira', 'pedra'], ['cereal', 'pao'], ['cortica', 'azeite', 'moeda'], ['armas', 'polvora', 'canhao']] as Resource[][]) {
      const g = el('div', 'group');
      for (const r of group) {
        const chip = button('chip', '', () => this.goods.show(r), RES_ICON[r], tk('r_' + r)), n = el('b', '', '0');
        chip.append(n);
        this.res.set(r, { chip, n, v: NaN }); g.append(chip);
      }
      if (group.includes('pao')) g.append(this.treats); // os petiscos cabem num só
      bar.append(g);
    }
    const side = el('div', 'bar glass');
    const people = el('span', 'chip people'); people.title = t('tipPeople'); people.append(icon(UI.people), this.pop);
    const defence = el('button', 'chip shield'); defence.title = t('tipDefence'); defence.onclick = () => this.go('tropa'); defence.append(icon(UI.shield), this.def);
    this.raidChip.replaceChildren(icon(UI.swords), this.raid); this.raidChip.title = t('tipRaid');
    this.raidChip.onclick = () => (this.game.war.foes.length || this.game.castile?.assault ? this.cb.onRaid() : this.mission.show());
    this.gritChip.replaceChildren(icon(UI.heart), this.grit); this.gritChip.title = t('gritTip'); this.gritChip.onclick = () => this.mission.show();
    this.starChip.replaceChildren(icon(UI.laurel), this.star); this.starChip.title = t('pride'); this.starChip.onclick = () => this.fame?.show();
    side.append(people, this.starChip, defence, this.gritChip, this.raidChip, button('icon helpbtn', '', () => this.help(), UI.help, t('hpOpen')), button('icon', '', () => this.openMenu(), UI.menu, t('menu')));
    top.append(bar, side);

    // Velocidade (em baixo à esquerda) e câmara (em baixo à direita).
    const sp = el('div', 'speed glass');
    this.speedBtns = SPEEDS.map(v => {
      const b = button('', v > 1 ? `${v}×` : '', () => { this.cb.onSpeed(v); this.setSpeed(v); }, v === 0 ? UI.pause : v === 1 ? UI.play : undefined, v ? `${t('speed')} ${v}×` : t('pause'));
      sp.append(b);
      return b;
    });
    this.undoBtn = button('icon undo', '', () => this.cb.onUndo(), UI.undo, t('undo'));
    const tools = el('div', 'tools glass'); tools.append(this.undoBtn, ...(this.pick ? [this.pick.button] : []));
    this.deck.replaceChildren(...(this.online ? [] : [sp]), tools);
    this.troopKey = '';
    const cam = el('div', 'camctl glass');
    this.mapBtn = button('icon map', '', () => this.cb.onMap(), UI.map, t('mini'));
    cam.append(
      button('icon', '', () => this.cb.onZoom(0.7), UI.plus, t('zoomIn')), button('icon', '', () => this.cb.onZoom(1.43), UI.minus, t('zoomOut')),
      button('icon', '', () => this.cb.onRotate(1), UI.rotL, t('rotL')), button('icon', '', () => this.cb.onRotate(-1), UI.rotR, t('rotR')),
      button('icon', '', () => this.cb.onHome(), UI.home, t('home')), this.mapBtn);

    const rail = this.rail.render();
    this.left.replaceChildren(this.age, ...(this.door ? [this.door.spells, this.door.card] : []), ...(this.court ? [this.court.card] : []), ...(this.fame ? [this.fame.card] : []), ...(this.guide ? [this.guide] : []), this.goals, this.advice);
    if (this.session) this.renderBoard();
    this.root.append(top, this.left, this.info, ...(this.session ? [this.board] : []), this.deck, ...(this.map ? [this.map.root] : []), cam, ...rail, this.dock, this.troops, this.tip, this.placeBar, ...(this.pick ? [this.pick.bar] : []), ...this.walling, this.whyTip, this.toasts, ...(this.door ? [this.door.pin] : []), ...this.marks);
    this.showMap(this.mapOn);
    this.go(this.at ?? (wide() && this.guided('build') ? 'construir' : null));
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
  openBuild() { this.tab = 0; this.go(wide() ? 'construir' : null); }
  /** O que se tem de tocar a seguir para ter isto na mão, e como se diz. */
  wayTo(what: BuildingType | 'rua'): [HTMLElement | null, string] {
    const i = what === 'rua' ? 0 : TABS.findIndex(([, l]) => l.includes(what));
    if (this.at !== 'construir') return [this.rail.button('construir'), t('go_menu')];
    if (this.tab !== i) return [this.dock.querySelector(`[data-tab=${TABS[i][0]}]`), t('go_tab', { t: tk('tab_' + TABS[i][0]) })];
    const card = this.cards.querySelector<HTMLElement>(what === 'rua' ? '[data-tool=rua]' : `[data-type=${what}]`), a = card?.getBoundingClientRect(), b = this.cards.getBoundingClientRect();
    if (a && (a.left < b.left - 2 || a.right > b.right + 2)) card!.scrollIntoView({ inline: 'center', block: 'nearest' });
    return [card, t('go_card', { b: what === 'rua' ? t('road') : tk('b_' + what) })];
  }

  // ---------- Mapa pequeno ----------

  private map: { root: HTMLElement; show(on: boolean): void; label(): void } | null = null;
  private mapOn = false;
  /** Junta o mapa pequeno à interface; em ecrãs grandes começa aberto. */
  addMap(map: NonNullable<Hud['map']>) { this.map = map; this.root.insertBefore(map.root, this.rail.root); this.showMap(wide() && store.get(MAP_KEY) !== 'fechado'); }
  /** O jogador abriu ou minimizou o mapa: em ecrãs grandes fica assim para a próxima vez. */
  toggleMap() { this.showMap(); if (wide()) store.set(MAP_KEY, this.mapOn ? 'aberto' : 'fechado'); }
  showMap(on = !this.mapOn) {
    this.mapOn = on;
    this.map?.show(on); this.map?.label(); this.mapBtn.classList.toggle('on', on);
    // Em ecrãs pequenos não cabem os dois.
    if (on && !wide() && this.at) this.go(null);
    this.place();
  }

  // ---------- Construir ----------

  private costRow(cost: Partial<Stock>, cls = 'cost') {
    const row = el('span', cls);
    for (const [r, n] of Object.entries(cost) as [Resource, number][]) { const c = el('span', 'c'); c.dataset.r = r; c.dataset.n = String(n); c.append(icon(RES_ICON[r]), el('b', '', String(n))); row.append(c); }
    return row;
  }

  /** O nome no cartão: há terras com castelos de nome comprido, que aqui é só «Castelo». */
  private cardName(type: BuildingType) { const n = hasText('bs_' + type) ? tk('bs_' + type) : tk('b_' + type); return el('span', n.length > 12 ? 'name long' : 'name', n); }
  /** Já se mostra no painel? O que é de outra época, ou de um privilégio que não se tem, só atrapalhava. */
  private listed(type: BuildingType) {
    const g = this.game, { charter } = BUILDINGS[type], first = AFTER[type];
    return g.allows(type) && (!charter || g.charters.has(charter)) && (!first || this.named.has(type) || g.count(type, false) > 0 || g.count(first, false) > 0);
  }
  private get listKey() { return TABS.flatMap(([, l]) => l.filter(q => this.listed(q))).join(); }

  /** Faz o painel aberto: os edifícios, as trocas, a fronteira ou os rivais. */
  private renderDock() {
    this.lives = []; this.cards.replaceChildren(); this.cards.className = 'cards'; this.cards.onwheel = null;
    const at = this.at === 'tropa' || !this.at ? 'construir' : this.at, close = () => this.go(null);
    if (at !== 'construir') {
      const body = el('div', `pbody ${at}`);
      if (at === 'rivais') { this.cards.classList.add('deals'); this.renderRivals(); body.append(this.cards); }
      else { const { nodes, live } = at === 'trocas' ? this.barter.build() : this.border!.build(); this.asked = this.askKey; body.append(...nodes); this.lives = live; }
      this.dock.replaceChildren(lead(at, close), body);
      this.place();
      return;
    }
    this.dockKey = this.listKey;
    const tabs = el('nav', 'tabs');
    TABS.forEach(([id, l], i) => {
      if (id !== 'muralhas' && !l.some(q => this.listed(q))) return;
      const b = button(i === this.tab ? 'on' : '', tk('tab_' + id), () => { this.tab = i; this.renderDock(); this.update(); }, TAB_ICON[id]);
      b.dataset.tab = id;
      tabs.append(b);
    });
    const [here, list] = TABS[this.tab];
    if (here === 'beleza' && this.fame) { const { box, live } = this.fame.deal(); this.cards.append(box); this.lives.push(live); live(); }
    for (const type of list) {
      if (!this.listed(type)) continue;
      const card = el('button', 'card');
      card.dataset.type = type;
      card.append(thumb(type, 'pic'), this.cardName(type), this.costRow(BUILDINGS[type].cost), el('span', 'badge'));
      card.onclick = () => { if (!wide()) this.go(null); this.tip.classList.add('hidden'); this.cb.onPick(type); };
      card.onpointerenter = e => { if (e.pointerType === 'mouse') this.showTip(type, card); };
      card.onpointerleave = () => this.tip.classList.add('hidden');
      this.cards.append(card);
    }
    // Estradas e muralhas não são edifícios: abrem a ferramenta de desenhar no chão.
    const tool = { vila: 'rua', muralhas: 'muralha' }[here] as Tool | undefined;
    if (tool) {
      const card = el('button', 'card tool'), price = el('span', 'cost');
      card.dataset.tool = tool;
      if (tool === 'rua') price.append(el('small', '', t('free')));
      else price.append(icon(RES_ICON.pedra), el('small', '', t('wallPrice', { n: this.game.walls.perStone * CELL })));
      card.append(thumb(tool === 'rua' ? 'estrada' : 'muralha', 'pic'), el('span', 'name', t(tool === 'rua' ? 'road' : 'wall')), price, el('span', 'badge'));
      card.onclick = () => { if (!wide()) this.go(null); this.tip.classList.add('hidden'); this.cb.onTool(tool, 'make'); };
      if (tool === 'muralha') {
        card.onpointerenter = e => { if (e.pointerType === 'mouse') this.placeTip(card, el('h3', '', t('wall')), el('p', '', t('d_muralha'))); };
        card.onpointerleave = () => this.tip.classList.add('hidden');
        this.cards.prepend(card);
      } else this.cards.append(card);
    }
    this.dock.replaceChildren(tabs, this.cards, button('icon shut', '', close, UI.close, t('close')));
    // A roda do rato anda para os lados quando os cartões não cabem todos.
    this.cards.onwheel = e => { if (this.cards.scrollWidth > this.cards.clientWidth && !e.deltaX) { this.cards.scrollLeft += e.deltaY; e.preventDefault(); } };
    this.place();
  }

  /** O que muda no painel aberto, quatro vezes por segundo, sem o voltar a fazer. */
  private lives: (() => void)[] = [];
  private asked = '';
  private get askKey() { const a = this.game.s.trade.ask; return this.game.era + (a ? a.res + a.n : ''); }

  /** Abre um dos painéis de baixo, ou fecha o que estiver aberto (null). */
  go(p: Place | null) {
    if (p) this.rail.unlock(p);
    if (p && !wide()) { if (this.selected !== null) this.select(null); if (this.mapOn) { this.mapOn = false; this.map?.show(false); this.mapBtn.classList.remove('on'); } }
    this.at = p; this.troopKey = ''; this.tip.classList.add('hidden');
    this.troops.classList.toggle('hidden', p !== 'tropa'); this.dock.classList.toggle('hidden', !p || p === 'tropa'); this.dock.dataset.at = p ?? '';
    this.root.classList.toggle('panel', !!p); this.root.classList.toggle('deep', !!p && p !== 'construir');
    this.rail.mark(p);
    if (p === 'tropa') this.renderTroops(); else if (p) this.renderDock();
    this.place();
    if (p) this.update();
  }
  /** O painel fica ao meio, mas chega-se para a esquerda se tapasse o mapa pequeno, os botões da câmara ou o edifício escolhido. */
  private place() {
    const p = this.at === 'tropa' ? this.troops : this.dock;
    if (!this.at || !wide()) { p.style.left = p.style.maxWidth = ''; return; }
    const info = this.info.classList.contains('hidden') ? 0 : innerWidth - this.info.getBoundingClientRect().left + 10, side = Math.max(this.mapOn ? 284 : 68, info);
    p.style.maxWidth = `${innerWidth - side - 12}px`;
    p.style.left = `${Math.max(12, Math.min((innerWidth - p.offsetWidth) / 2, innerWidth - side - p.offsetWidth))}px`;
  }
  openTrade(get?: Resource) { if (get) this.barter.want(get); this.go('trocas'); }
  /** Abre a fronteira; com o nome de uma torre, a janela dela. */
  openRaia(id?: string) { this.go('fronteira'); if (id && this.game.castile!.s.posts.some(p => p.id === id)) this.border!.sheet(id); }
  showMission() { this.mission.show(); }
  /** A vila caiu. */
  fallen(on: FallHooks) { this.go(null); this.mission.fallen(on); }
  /** O ecrã com uma etiqueta em cada coisa. */
  help() { this.closeModal(); this.helper.toggle(); }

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
    this.go('rivais');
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
    const live = (e: HTMLElement, f: () => string) => { this.lives.push(() => { e.textContent = f(); }); return e; };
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
      this.lives.push(() => { yes.disabled = this.game.s.stock[o.want[0]] < o.want[1]; });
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
      this.lives.push(() => {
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
    for (const f of this.lives) f();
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
    const how = el('details'); how.append(el('summary', '', t('howTo')), this.controls());
    this.open(this.table ? 'intro waits' : 'intro', el('h1', '', landName(S.seat, S.land)), el('p', 'lead', this.table ? t(this.table.foes.length > 1 ? 'mesaLead' : 'mesaLead1', { m: Math.ceil(S.left / 60), n: this.table.foes.length }) : t('roomLead', { m: Math.ceil(S.left / 60) })), steps, how, button('primary big', t('start'), () => this.closeModal(), UI.flag));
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
    const def = BUILDINGS[type], row = el('div', 'flow'), inputs = b ? this.game.inputs(b) : def.trains ? DRILL[def.trains].cost : def.inputs, cycle = b ? this.game.cycle(b) : def.trains ? DRILL[def.trains].seconds : def.cycle;
    if (inputs) row.append(this.costRow(inputs, 'io'), icon(UI.arrow));
    if (def.outputs) row.append(this.costRow(def.outputs, 'io'));
    if (def.trains) { const c = el('span', 'io'), q = el('span', 'c'); q.append(icon(CORPS_ICON[def.trains]), el('b', '', '1')); c.append(q); row.append(c); }
    if (cycle) row.append(el('small', '', t('every', { n: num(cycle / speed) })));
    return row;
  }

  private showTip(type: BuildingType, at: HTMLElement) {
    const def = BUILDINGS[type];
    const kids: Node[] = [el('h3', '', tk('b_' + type)), el('p', '', tk('d_' + type))];
    if (def.cycle || def.trains) kids.push(this.flowRow(type));
    if (def.boost) kids.push(this.millNote(def.boost.by));
    if (def.perks) kids.push(this.stageList());
    if (def.beauty) kids.push(this.prideNote(type));
    this.placeTip(at, ...kids);
  }

  /** O que um moinho faz às padarias. */
  private millNote(by: number) { const row = el('span', 'fxs'); row.append(chip(RES_ICON.pao, t('millGives', { n: Math.round(by * 100) }), true)); return row; }
  /** Quanto prestígio dá mais um edifício destes. */
  private prideNote(type: BuildingType) { const n = this.game.pride.next(type), some = this.game.s.buildings.some(b => b.type === type), row = el('span', 'fxs'); row.append(chip(UI.laurel, n ? t(some ? 'prideMore' : 'prideGives', { n }) : t('prideZero'), n > 0)); return row; }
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

  /** Abre ou fecha o painel de construir. */
  toggleMenu(on = this.at !== 'construir') { if (this.guided('build')) this.go(on ? 'construir' : null); }

  /** Vai ao separador deste edifício e faz o cartão piscar. */
  suggest(type: BuildingType) {
    this.named.add(type);
    this.tab = TABS.findIndex(([, l]) => l.includes(type));
    this.go('construir');
    const card = this.cards.querySelector(`[data-type=${type}]`);
    card?.classList.add('pulse'); card?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  setSpeed(v: number) { this.speed = v; this.speedBtns.forEach((b, i) => b.classList.toggle('on', SPEEDS[i] === v)); }

  /** Etiqueta ao pé do rato: `bad` não dá, `poor` faltam materiais, `note` só informa. */
  why(as: 'bad' | 'poor' | 'good' | 'note' | null, ...what: (string | Node)[]) {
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
  posting(v: Survey | null, err: OrderError | null, mouse: boolean, who?: { corps: Corps; town: boolean; left: number }) {
    this.root.classList.add('building');
    this.placeBar.classList.remove('hidden'); this.placeBar.dataset.tool = '';
    const k = v && chance(v.odds), words = !v || err ? [] : who ? [t(who.town ? 'sdStillTown' : 'sdLeaves', { n: who.left }), ...(v.onWay && !who.town ? [t('onWay')] : [])] : [t(v.onWay ? 'onWay' : 'offWay'), ...(v.onWay && Math.abs(v.height) > 0.12 ? [t(v.height > 0 ? 'upHill' : 'downHill', { n: Math.round(100 * (v.height > 0 ? v.height * FIELD.high : v.height * -FIELD.low)) })] : []), ...(v.towers ? [t('byTower', { n: v.towers })] : [])];
    const odds = !!v?.onWay && !who?.town, sum = v ? `${t('orForce', { a: v.force, b: v.foe })}: ${tk('chance' + k)}` : '';
    const text = el('div', 'text'), ok = button('primary', t('holdGo'), () => this.cb.onConfirm(), UI.check);
    ok.disabled = !v || !!err;
    text.append(el('h3', '', who ? t('sdPick', { c: corpsName(who.corps, this.game.era).toLowerCase() }) : t('holdTitle')), el('p', err ? 'bad' : '', err ? tk('oe_' + err) : v && !mouse ? `${words.join(' · ')}${odds ? `. ${sum}` : ''}` : t(who ? (mouse ? 'sdHint' : 'sdTouch') : mouse ? 'holdHint' : 'holdTouch')));
    this.placeBar.replaceChildren(icon(who ? CORPS_ICON[who.corps] : RES_ICON.soldado, 'ic big'), text, ...(mouse ? [] : [ok]), button('ghost', t('cancel'), () => this.cb.onCancel(), UI.close));
    if (!v || !mouse) { this.why(null); return; }
    if (err) this.why('bad', tk('oe_' + err)); else this.why(who?.town ? 'good' : !v.onWay ? 'poor' : k! < 2 ? 'bad' : k! > 2 ? 'good' : 'poor', el('b', '', words.join(' · ')), ...(odds ? [el('span', 'sum', sum)] : []));
  }

  /** Barra da ferramenta de estradas: fazer ou apagar, e o que se está a desenhar. */
  roadBar(mode: 'make' | 'erase', err?: string | null) {
    const touch = matchMedia('(pointer: coarse)').matches, key = `rua${mode}`;
    this.root.classList.add('building');
    this.placeBar.classList.remove('hidden');
    this.tip.classList.add('hidden');
    const text = err ? tk('e_' + err) : mode === 'erase' ? t('eraseHint') : t(touch ? 'roadHintTouch' : 'roadHint');
    if (this.placeBar.dataset.tool !== key || !this.placeBar.querySelector('.seg')) {
      this.placeBar.dataset.tool = key;
      const box = el('div', 'text'); box.append(el('h3', '', t('road')), el('p'));
      const seg = el('div', 'seg');
      for (const [m, svg, name] of [['make', UI.road, 'roadMake'], ['erase', UI.trash, 'roadErase']] as const) seg.append(button(m === mode ? 'on' : '', t(name), () => { if (m !== mode) this.cb.onTool('rua', m); }, svg));
      this.placeBar.replaceChildren(thumb('estrada', 'pic'), box, seg, button('ghost', t('done'), () => this.cb.onCancel(), UI.check));
    }
    const p = this.placeBar.querySelector('p')!;
    p.className = err ? 'bad' : ''; p.textContent = text;
    if (err) this.why('bad', hasText('x_' + err) ? tk('x_' + err, { b: '' }) : text); else this.why(null);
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

  /** Onde se trata de uma tarefa (null: não há botão que ajude). */
  private taskGo(k: Task): (() => void) | null {
    const type = k.kind === 'build' ? k.type : k.kind === 'settlers' ? 'casa' : k.kind === 'soldiers' ? 'quartel' : k.kind === 'guns' ? 'fundicao' : null;
    if (type) return () => this.suggest(type);
    switch (k.kind) {
      case 'stock': return () => this.goods.show(k.res);
      case 'trips': case 'friend': case 'helped': return () => this.openTrade();
      case 'era': return () => this.eraSheet();
      case 'posts': case 'villages': return () => this.openRaia();
      case 'post': return () => this.openRaia(k.id);
      case 'charter': return () => this.court?.ask();
      case 'corps': return () => { const b = this.game.camps(k.corps)[0]; if (b) this.cb.onFix({ kind: 'look', id: b.id }); else this.suggest(campOf(this.game, k.corps)); };
      case 'fed': return () => { const b = this.game.s.buildings.find(q => q.built >= 1 && this.game.meals.serves(q) && !q.meal); if (b) this.cb.onFix({ kind: 'look', id: b.id }); };
      case 'boons': return () => (this.game.pride.due ? this.fame?.show() : this.suggest('fonte'));
      case 'captains': return () => this.openCaptains();
      case 'walled': return () => this.cb.onTool('muralha', 'make');
      case 'raids': case 'sieges': case 'lines': return () => this.mission.show();
    }
    return null;
  }
  private pathGo(id: string) { if (id !== 'guerra') this.openTrade(); else if (this.game.castile) this.openRaia(); else this.suggest('quartel'); }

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
      const go = !done && this.taskGo(k);
      if (go) { row.classList.add('go'); row.title = t('showMe'); row.onclick = go; }
      if (k.kind === 'era' && !done && soon !== undefined) fill.style.width = `${soon * 100}%`;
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
        row.onclick = () => this.pathGo(p.id);
        body.append(row);
      }
    }
    const rw = Object.keys(g.reward ?? {}).length ? this.costRow(g.reward!, 'reward') : null;
    if (rw) { rw.prepend(t('reward')); body.append(rw); }
    body.append(button('msee', t('msSee'), () => (this.session ? this.scores() : this.mission.show()), UI.arrow));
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
    const mine = this.court?.list(), fame = this.fame && button('ghost', t('prideTitle'), () => this.fame!.show(), UI.laurel);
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
    return button(cls, tk('fix_' + (f.kind === 'mend' && f.id === undefined ? 'mendAll' : f.kind), f.kind === 'build' ? { b: tk('b_' + f.type) } : undefined), () => this.cb.onFix(f), FIX_ICON[f.kind]);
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
    if (id !== null && !wide()) this.go(null);
    if (wide()) this.place();
    this.update();
  }

  private renderInfo() {
    const b = this.game.s.buildings.find(q => q.id === this.selected);
    if (!b) { this.select(null); return; }
    const def = BUILDINGS[b.type], done = b.built >= 1, works = !!def.cycle || !!def.trains, k = def.trains, g = this.game;
    const why = done ? stuck(this.game, b) : null, fix = why?.fix && !(why.fix.kind === 'look' && why.fix.id === b.id) && why.why !== 'paused' ? why.fix : undefined;
    const guns = def.guns ? b.guns ?? 0 : 0, key = `${b.id}${done}${guns}/${b.level}${k ? JSON.stringify([g.inputs(b), g.housed(k), g.beds(k), standKey(g, k)]) : ''}${def.boost ? g.boost(b) : g.milled(b)}${b.up !== undefined}${b.meal}${def.beauty ? this.game.pride.next(b.type) : ''}${this.game.upgradeError(b)}${this.game.moveError(b)}/${this.game.era}${works ? this.game.pace(b.type) : ''}${def.guns ? this.game.powder : ''}${b.hurt ? `${this.game.havoc.stage(b)}${!!b.fire}${this.game.havoc.mendError(b)}${b.mending ? '' : JSON.stringify(this.game.havoc.cost(b))}` : ''}${why ? why.why + JSON.stringify([why.vars, fix]) : ''}`;
    if (this.infoFor !== key) { // só o estado muda a cada passo; os botões ficam (e as confirmações armadas também)
      this.infoFor = key;
      const head = el('div', 'head'); head.append(thumb(b.type, 'pic'), el('h2', '', tk('b_' + b.type)), button('icon', '', () => this.select(null), UI.close, t('close')));
      const status = el('p', 'status'), bar = el('span', 'track'), fill = el('span', 'fill'); bar.append(fill);
      this.info.replaceChildren(head, el('p', 'desc', tk('d_' + b.type)));
      const harm = this.harmCard(b); if (harm) this.info.append(harm);
      if (works) {
        const pace = this.game.pace(b.type), S = SEASONS[this.game.season.index].work[b.type] ?? 1, row = el('span', 'fxs');
        if (pace && this.game.speed(b)) this.info.append(this.flowRow(b.type, this.game.speed(b) * pace * g.milled(b), b));
        if (g.milled(b) > 1) row.append(chip(UI.up, `${tk('b_moinho')}: +${Math.round((g.milled(b) - 1) * 100)}%`, true));
        if (S !== 1 && this.game.speed(b)) row.append(chip(SEASON_MEDAL[this.game.season.index], `${this.seasonName}: ${S > 1 ? '+' : '−'}${Math.round(Math.abs(S - 1) * 100)}%`, S > 1));
        if (this.door) row.append(...this.game.happenings.spells.filter(q => this.game.happenings.touches(q.id, b.type)).map(q => this.door!.spellRow(q.id, q.left)));
        if (row.children.length) this.info.append(row);
      }
      if (done && this.game.meals.serves(b)) this.info.append(this.mealRow(b)); else this.infoMeal = undefined;
      if (done && k) this.info.append(this.campRow(k));
      if (def.boost) this.info.append(this.millNote(g.boost(b)));
      if (def.beauty) this.info.append(this.prideNote(b.type));
      if (def.perks) this.info.append(this.stageList());
      if (this.game.havoc.stage(b) < 3) this.info.append(status, bar);
      if (why && why.why !== 'paused' && !(harm && ['ruin', 'fire', 'mending', 'mendLack'].includes(why.why))) { this.info.append(el('p', 'why', reason(why))); if (fix) this.info.append(this.fixButton(fix)); }
      // Um baluarte sem canhões, ou com eles calados, pouco faz.
      if (done && guns < (def.guns ?? 0)) { const m = this.game.count('fundicao', false) ? undefined : ({ kind: 'build', type: 'fundicao' } as const); this.info.append(el('p', 'why', t('gunsWhy', { n: def.guns! - guns }))); this.info.append(m ? this.fixButton(m) : this.fixButton({ kind: 'trade' })); }
      else if (done && def.guns && !this.game.powder) { this.info.append(el('p', 'why', t('gunsDry')), this.fixButton(this.game.count('polvorista', false) ? { kind: 'trade' } : { kind: 'build', type: 'polvorista' })); }
      const acts = el('div', 'acts');
      this.infoLive = { status, bar: fill, harm: harm ? this.infoHarm : undefined };
      const card = harm && b.up === undefined ? null : this.levelCard(b); // primeiro repara-se
      if (card) this.info.append(card);
      if (done && (works || def.boost)) { const p = button('ghost', '', () => { this.cb.onPause(b.id); this.update(); }, UI.pause); p.append(el('span')); this.infoLive.pause = p; acts.append(p); }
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
    const f = !done ? b.built : soon !== undefined ? soon : b.working && works ? b.progress / this.game.cycle(b) : 0;
    this.infoMeal?.();
    if (live.harm && b.hurt) { live.harm.text.textContent = b.mending ? t('mendWork', { n: Math.floor((1 - b.hurt / b.mending) * 100) }) : ''; live.harm.bar.style.width = `${b.hurt * 100}%`; }
    if (live.up && b.up !== undefined) { live.up.text.textContent = t('upWork', { n: Math.floor(b.up * 100) }); live.up.bar.style.width = `${b.up * 100}%`; }
    this.info.querySelectorAll<HTMLElement>('.lvl .c').forEach(q => q.classList.toggle('lack', this.game.s.stock[q.dataset.r as Resource] < Number(q.dataset.n)));
    live.status.textContent = this.game.cutOff(b) && works ? t('st_siege') : !done ? `${t('st_building')} · ${Math.floor(b.built * 100)}%` : soon !== undefined ? t('eraWork', { n: Math.floor(soon * 100) }) : def.guns ? t('st_guns', { n: guns, of: def.guns }) : b.paused && !b.working ? t('st_paused') : b.workers < def.workers ? t('st_noWorker')
      : b.working ? t(k ? 'st_training' : 'st_working') : k && !g.room(k) ? t('st_full') : def.boost ? t('st_mill') : k || def.inputs ? t('st_waiting') : t('st_idle');
    live.bar.style.width = `${f * 100}%`;
    live.bar.parentElement!.classList.toggle('hidden', !f);
    if (live.pause) { live.pause.lastElementChild!.textContent = b.paused ? t('resume') : t('stop'); live.pause.firstElementChild!.innerHTML = b.paused ? UI.play : UI.pause; }
  }

  /** Os estragos: quanto falta para cair, o que deixou de fazer, e o botão para o reparar. */
  private harmCard(b: Building): HTMLElement | null {
    const g = this.game, H = g.havoc, n = H.stage(b), def = BUILDINGS[b.type], works = !!def.cycle || !!def.trains || !!def.boost;
    if (!n || b.built < 1) return null;
    const box = el('div', `lvl harm s${n}`), top = el('div', 'lvtop'), bar = el('span', 'track'), fill = el('span', 'fill'), text = el('small'), what: string[] = [];
    top.append(icon(UI.warn), el('b', '', tk('dm_' + n)), text); bar.append(fill); box.append(top, bar);
    if (b.fire) what.push(t('dmFire'));
    if (n > 2 && b.type !== 'camara') what.push(t('dmStop')); else if (works) what.push(t('dmWork', { n: Math.round(HAVOC.speed[n] * 100) }));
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
  /** Quem se treina aqui e quantos há, contra quem é que são bons, e onde esperam. */
  private campRow(k: Corps) {
    const g = this.game, box = el('div', 'drill'), top = el('div', 'lvtop'), name = (q: Corps) => corpsName(q, g.era).toLowerCase(), best = k === 'besta' ? `, ${t('coWall')}` : k === 'cavalo' ? `, ${t('coField')}` : '';
    top.append(el('b', '', corpsName(k, g.era)), el('b', 'have', t('campHave', { n: g.housed(k), of: g.beds(k) })));
    box.append(top, el('small', '', `${t('coVs', { a: name(BEATS[k]), b: name(BEATEN[k]) })}${best}. ${t('campAuto')}`), standRow(g, k, t('sdWhere'), (c, what) => this.cb.onStand(c, what), true));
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
    for (let k = 0; k <= ups.length; k++) pips.append(el('i', k < n ? 'on' : ''));
    pips.append(el('small', '', t('levelOf', { n, of: ups.length + 1 })));
    top.append(el('b', '', hasText(`lv_${b.type}_${n}`) ? levelName(b.type, n) : t('levelIs')), pips); box.append(top);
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
    if (u.boost) out.push(t('up_boost', { a: Math.round(this.game.boost(b) * 100), b: Math.round(u.boost * 100) }));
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
  openTroops(on = !this.troopsOpen) { this.go(on ? 'tropa' : null); }
  /** Fecha o painel que estiver aberto; em ecrãs grandes volta o de construir. Diz se havia algum. */
  closeTroops() { if (!this.at || this.at === 'construir') return false; this.go(wide() && this.guided('build') ? 'construir' : null); return true; }
  get troopsOpen() { return this.at === 'tropa'; }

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
    const eh = war.orderError('hold'), ea = war.orderError('attack'), calm = ea === 'none' && !s.orders && !siege, how = stronger(g), key = [calm, JSON.stringify(how), g.garrison, duty, !!coming, siege, broken, war.canRetreat, eh, ea, this.captains.key, g.era, ...CORPS.map(k => `${g.enlisted(k) > 0}${standKey(g, k)}`)].join();
    if (key !== this.troopKey) {
      this.troopKey = key; this.troopLive = [];
      const top = lead('tropa', () => this.closeTroops()), tabs = this.captains.tabs(this.troopLive);
      if (this.captains.who !== 0) {
        this.troops.replaceChildren(top, ...(tabs ? [tabs] : []), ...this.captains.panel(this.orderRow, m => this.corpsRow(m), this.troopLive, el('span')));
        for (const f of this.troopLive) f();
        this.place();
        return;
      }
      const head = el('div', 'head'), text = el('div'), men = el('small'), left = el('div', 'col'), right = el('div', 'col');
      text.append(el('h3', '', tk('now_' + duty)), men); head.append(icon(RES_ICON.soldado, 'ic big'), text);
      this.troopLive.push(() => { men.textContent = `${t('nMen', { n: Math.floor(s.soldiers) })} · ${t('trRoom', { n: Math.floor(g.ranks), of: g.garrison })}`; });
      const row = (name: 'orBreak' | 'orBack' | 'orGuard' | 'orMove' | 'orHold' | 'orSortie' | 'orAttack', svg: string, act: OrderAct, err: OrderError | null, odds?: () => { force: number; foe: number } | null, on = false) =>
        this.orderRow({ name: tk(name), note: tk(name + 'Note'), svg, go: () => this.cb.onOrder(act), off: err && tk('oe_' + err), odds, on });
      const list: HTMLElement[] = [];
      if (duty !== 'none') {
        list.push(war.canRetreat ? row(broken ? 'orBreak' : 'orBack', UI.back, 'back', null, coming ? () => this.guardOdds() : undefined) : row('orGuard', UI.shield, 'back', null, coming ? () => this.guardOdds() : undefined, true));
        if (!siege) list.push(row(s.orders?.mode === 'hold' ? 'orMove' : 'orHold', UI.flag, 'hold', eh));
        if (siege) list.push(row('orSortie', UI.swords, 'attack', ea, () => ({ force: this.game.war.sortieForce, foe: this.game.war.camp?.strength ?? 0 })));
        else list.push(row('orAttack', UI.swords, 'attack', ea, () => this.game.war.advance));
      }
      // Sem ninguém à vista não há nada a mandar: as ordens ficam recolhidas.
      const train = el('div', 'train'); train.append(el('b', '', t('trTrain')), el('p', '', reason(how)), ...(how.fix ? [this.fixButton(how.fix)] : []));
      left.append(head, this.corpsBox());
      const kinds = CORPS.filter(k => g.enlisted(k) > 0 || g.camps(k).length);
      if (kinds.length && !siege) { const box = el('div', 'stands'); box.append(el('b', '', t('sdTitle')), ...kinds.map(k => standRow(g, k, corpsName(k, g.era), (c, what) => this.cb.onStand(c, what)))); left.append(box); }
      if (calm) { const other = el('details'); other.append(el('summary', '', t('trMore')), ...list); right.append(...(duty === 'none' ? [] : [el('p', 'calm', t('trCalm'))]), train, ...(list.length ? [other] : [])); } else right.append(...list, train);
      const cols = el('div', 'cols'); cols.append(left, right);
      this.troops.replaceChildren(top, ...(tabs ? [tabs] : []), cols);
      this.place();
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
  closeModal(): boolean { const m = this.modal; this.mission.live = null; m?.remove(); this.modal = null; return !!m; }
  get modalOpen() { return !!this.modal; }
  /** Janelas que pedem uma resposta (começo, época nova, fim): o jogo só anda depois do botão. */
  get asking() { return !!this.modal?.querySelector('.intro'); }
  /** Janela que se lê com calma: o jogo espera que se feche. */
  get waiting() { return !!this.modal?.querySelector('.pausa, .waits'); }
  get busy() { return this.selected !== null || (!!this.at && this.at !== 'construir'); }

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
    for (const k of touch ? ['tPan', 'tZoom', 'tTap', 'tRoad'] : ['cPan', 'cZoom', 'cRot', 'cKeys', 'cEdge', 'cTurn', 'cRoad', 'cFight', 'cBell', 'cTroop', ...(this.pick ? ['cPick', 'cSend'] : []), 'cUndo', 'cMap', 'cHelp']) { const [a, b] = tk(k).split('|'), r = el('div'); r.append(el('b', '', a), el('span', '', b)); c.append(r); }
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
    this.open('intro opening', ...(c ? [el('small', 'over', `${t('chapterN', { n: c.n })} · ${c.year}`)] : []), el('h1', '', c ? tk('title') : 'Raia'), el('p', 'lead', t('introLead')), ...own.map(k => el('p', '', tk(k))), ...gift, this.mission.brief(), acts, how);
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
    const know = el('div', 'acts2'); know.append(...(room ? [] : [button('ghost', t('msOpen'), () => this.mission.show(), UI.flag)]), button('ghost', t('hpTitle'), () => this.help(), UI.help));
    this.open('settings pausa', head,
      button('primary big', t('keepPlaying'), () => this.closeModal(), UI.play), know, out, ...(chapters ? [chapters] : []), ...(room || this.guide ? [] : [button('ghost', t('guideAgain'), () => { this.closeModal(); this.cb.onGuide(); }, UI.book)]), el('h3', '', t('settings')),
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
    const last = g.history.last;
    this.undoBtn.disabled = !last; this.undoBtn.title = last ? t('undoWhat', { x: this.stepName(last) }) : t('undoNone');
    this.troops.classList.toggle('away', !!s.orders || g.bands.away.length > 0);
    this.gritChip.classList.toggle('hidden', !g.grit.on);
    if (g.grit.on) { const v = Math.ceil(g.grit.value); if (this.grit.textContent !== String(v)) this.grit.textContent = String(v); this.gritChip.classList.toggle('low', v < GRIT.low); this.gritChip.classList.toggle('mid', v < 100 && v >= GRIT.low); }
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
    this.dock.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => { const id = b.dataset.tab!; b.classList.toggle('want', !!TABS.find(([q]) => q === id)?.[1].some(q => wanted.has(q)) || (wall && id === 'muralhas')); });
    // Os botões de baixo: o que se pode abrir, e onde há que fazer.
    const has = (...kinds: Task['kind'][]) => this.guided('goals') && !!goal?.tasks.some(k => kinds.includes(k.kind) && taskProgress(k, g) < k.n), R = s.rivals, guiding = this.root.classList.contains('guiding');
    this.rail.badge('construir', '', this.at !== 'construir' && (wanted.size > 0 || wall));
    this.rail.badge('trocas', '', !!s.trade.ask || has('trips', 'friend', 'helped')); this.rail.badge('tropa', String(Math.floor(g.ranks)), g.war.foes.length > 0); this.rail.badge('fronteira', '', !!hit || has('posts', 'post', 'villages'));
    this.rail.badge('rivais', '', !!R && (R.offers.length > 0 || Object.keys(R.asks).length > 0));
    this.rail.update(guiding || this.modalOpen || g.war.foes.length > 0 || this.root.classList.contains('building'));
    this.tags.classList.toggle('quiet', !!g.castile && !this.rail.has('fronteira'));
    this.mission.live?.();
    if (this.at === 'construir' && this.dockKey !== this.listKey) { this.renderDock(); this.update(); return; }
    if (this.selected !== null) this.renderInfo();
    // Pedido novo (ou acabado): o separador dos vizinhos muda de cartões.
    if ((this.at === 'trocas') && this.asked !== this.askKey) this.renderDock();
    if (this.session) { this.renderBoard(); if (this.at === 'rivais' && this.rivalKey !== this.rivalState) this.renderDock(); }
    if (!this.dock.classList.contains('hidden')) for (const f of this.lives) f();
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
