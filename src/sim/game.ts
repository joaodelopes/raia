import { BALANCE, BUILDINGS, BuildingType, CAMPS, ENOUGH, LEVELS, MOVE, POWDER, RESOURCES, TOP_ERA, WALL, type Upgrade, Resource, START_STOCK, Stock, emptyStock } from './data';
import { GOALS, GOALS_V7, follow, goalDone, pathDone, taskProgress, type Goal, type Task } from './goals';
import { Charters, type CharterEvent } from './charters';
import { Pride, type PrideEvent } from './pride';
import { Meals, type Meal } from './meals';
import { CORPS, DRILL, headcount, worth, type Corps, type Mix, type Place } from './corps';
import { ERAS } from './eras';
import { SEASONS, seasonAt } from './seasons';
import { Happenings, type HappeningEvent, type HappeningState } from './happenings';
import { bastionAt, type BastionLot } from './bastion';
import { Rng } from '../noise';
import { Walls } from './walls';
import { Trade, TRADE, freshTrade, type TradeState } from './trade';
import { RULES, type Level, type Rules } from './levels';
import { HAVOC, Havoc, type HavocEvent } from './havoc';
import { Grit, type Blame, type GritEvent } from './grit';
import { War, type Army, type Orders, type Raid } from './war';
import { Bands, type Band, type BandEvent } from './bands';
import { History } from './undo';
import { Castile, freshCastile, type CastileEvent, type CastileState, type RaiaSites } from './castile';
import type { RivalEvent, Rivals, RivalsState } from './rivals';
import { CELL, Grid, HUB, PLAZA, SIDES, cellOf, findPath, frontCells, keyOf, lotCells, type Cell, type Lot } from './grid';

export interface Vec2 { x: number; z: number; }

export interface Building {
  id: number;
  type: BuildingType;
  x: number; z: number; rot: number;
  built: number;          // 0..1 (1 = pronto)
  progress: number;       // progresso do ciclo atual (s)
  paused?: boolean;       // o jogador mandou parar o trabalho
  working: boolean;       // ciclo em curso (entradas já retiradas)
  workers: number;        // colonos atribuídos
  lot?: [number, number, number]; // quadrado do meio na grelha e quartos de volta
  cells?: number[];       // baluarte: os quadrados que ocupa…
  back?: [number, number]; // …e onde a muralha passa em cada ponta
  guns?: number;          // canhões montados
  level?: number;         // nível (sem isto, 1)
  up?: number;            // 0..1: obras para o nível seguinte (entretanto continua a trabalhar)
  hurt?: number;          // 0..1: estragos de um assalto (sem isto, está inteiro)
  fire?: number;          // segundos que ainda vai arder
  mending?: number;       // estão a arranjá-lo: os estragos que tinha quando começaram
  meal?: Meal;            // o que se manda dar de merenda a quem cá trabalha…
  ate?: Meal;             // …o que comeram…
  fed?: number;           // …e os segundos de trabalho que isso ainda dura
}

export interface Carrier {
  id: number;
  from: Vec2; to: Vec2;
  t: number;              // 0..1
  dur: number;            // segundos
  cargo?: Resource;       // entregue no castelo ao chegar (undefined = volta vazio)
  amount: number;
}

export type GameEvent =
  | { kind: 'raidIncoming'; raidId: number; strength: number }
  | { kind: 'raidRepelled'; strength: number; lost: number }
  | { kind: 'raidFight'; raidId: number }
  | { kind: 'joined'; raidId: number; win: boolean }
  | { kind: 'raidWon'; targetType: BuildingType | 'muralha'; lost: number; strength: number; defence: number }
  | { kind: 'walled'; n: number }
  | { kind: 'trip'; get: Partial<Stock> }
  | { kind: 'friend'; level: number }
  | { kind: 'ask'; res: Resource; n: number }
  | { kind: 'askGone' | 'truceOver' }
  | { kind: 'built'; buildingId: number; type: BuildingType }
  | { kind: 'upgraded'; buildingId: number; type: BuildingType; level: number }
  | { kind: 'recruited'; soldiers: number; corps: Corps; buildingId: number }
  | { kind: 'goal'; index: number }
  | { kind: 'victory' }
  | GritEvent
  | { kind: 'hunger' }
  | { kind: 'siegeIncoming'; raidId: number; strength: number }
  | { kind: 'siege' | 'storm'; strength: number }
  | { kind: 'siegeOver'; relief?: boolean }
  | { kind: 'reliefComing' | 'reliefFight'; men: number }
  | { kind: 'sortieWon' | 'fieldWon'; lost: number; get: Partial<Stock> }
  | { kind: 'sortieLost' | 'fieldLost' | 'retreat'; lost: number; strength: number }
  | { kind: 'fellBack' }
  | { kind: 'breach' | 'gunLost'; n: number }
  | { kind: 'mounted'; guns: number }
  | { kind: 'era'; era: number }
  | { kind: 'season'; index: number }
  | HavocEvent
  | CharterEvent
  | PrideEvent
  | BandEvent
  | HappeningEvent
  | CastileEvent
  | RivalEvent;

/** Consulta ao relevo, injetada pela camada de desenho (e por testes). */
export interface Ground {
  slope(x: number, z: number): number;
  inBounds(x: number, z: number): boolean;
  height?(x: number, z: number): number;
  blocked?(x: number, z: number, r: number): boolean; // outra vila, rio…
  trail?(x: number, z: number, r: number): boolean; // estrada real fora da grelha (não se constrói em cima, mas uma rua pode lá chegar)
  reserved?(x: number, z: number, r: number): boolean; // guardado para o castelo
  foreign?(x: number, z: number): boolean; // terra de outra vila (na sala)
  castle?(x: number, z: number): boolean; // dentro da cerca do castelo (a muralha pode encostar-se a ela)
  castleGate?: Vec2 & { ox: number; oz: number }; // a porta do castelo e o lado para onde se sai
  trace?: Vec2[]; // o traçado verdadeiro das muralhas (linha fechada)
  site?(type: BuildingType, stage: number): Vec2; // sítio de cada fase das obras com lugar marcado
  raia?: RaiaSites; // as vilas de Castela e as atalaias (só a sós)
  eras?: { from: number; to: number; need?: Task[] }; // as épocas por onde a partida passa (sem isto, fica-se na Idade Média) e, num capítulo, o que é preciso para a última
  goals?: Goal[]; // objetivos próprios, em vez dos de Marvão
  start?: Start; // com que gente e materiais se começa
  growth?: number; // multiplica o tempo entre chegadas de colonos
  season?: number; // estação em que se começa (0 = primavera)
  /** A sós: Castela aperta cada vez mais e a vila pode cair (Resistência). */
  peril?: boolean;
  happenings?: boolean; // de vez em quando alguém bate à porta da Câmara, com uma escolha para fazer (só a sós)
  charters?: boolean; // em cada época el-rei concede um privilégio, à escolha entre três (só a sós)
  land?: string; // que terra é (há acontecimentos que são só de umas)
  finale?: Finale; // o grande cerco com que acaba um capítulo
  level?: Level; // dificuldade com que se começa (depois fica no estado do jogo)
  streets?: number[]; // ruas que já lá estão no começo e ficam para sempre (largo, ruas das portas, estradas reais)
}

export interface Start { settlers?: number; soldiers?: number; stock?: Partial<Stock> }
/** O grande cerco: quantos homens e canhões trazem, quanto aguentam à nossa porta até chegar socorro e com que
 * antecedência se sabe deles. `relief`: o exército que vem romper o cerco, de que lado (visto da Câmara) e de quantos metros. */
export interface Finale { men: number; guns: number; seconds: number; warn: number; relief?: { men: number; dir: Vec2; from: number } }

export interface GameState {
  version: 10;
  era: number;            // época em que se está (índice em ERAS)
  level?: Level;          // dificuldade (sem isto, normal)
  advance?: number;       // 0..1: obras para passar à época seguinte
  time: number;
  stock: Stock;
  settlers: number;
  soldiers: number;
  corps?: { besta: number; cavalo: number }; // quantos dos nossos (em casa ou fora) são besteiros e cavaleiros; os outros são lanceiros
  salt?: number;          // muda a ordem por que vêm os vários tipos de incursão
  charters?: string[];    // privilégios escolhidos, por ordem
  boons?: string[];       // benfeitorias que o prestígio trouxe, por ordem
  buildings: Building[];
  streets: number[];      // quadrados de rua feitos pelo jogador (ou por um edifício ao ligar-se)
  walls: number[];        // quadrados de muralha feitos
  wallQueue: number[];    // e os que estão marcados para fazer, por ordem
  wallWork: number;       // 0..1 do quadrado em obra
  wallStone: number;      // quadrados já pagos
  carriers: Carrier[];
  raids: Raid[];
  army?: Army;            // a tropa, quando está fora do quartel
  stands?: Partial<Record<Corps, Vec2>>; // onde espera cada tipo de tropa, se o jogador escolheu um sítio
  bands?: Band[];         // os capitães, e quem anda destacado da guarnição
  bell?: number;          // segundos desde que o sino tocou (sem isto, o povo anda ao trabalho)
  orders?: Orders;        // ordens do jogador à tropa (sem isto, guarda a vila)
  trade: TradeState;      // Castelo de Vide e Castela
  happenings?: HappeningState; // acontecimentos: o que está à espera de resposta e o que ainda dura
  castile?: CastileState; // as vilas de Castela e as atalaias da raia
  rivals?: RivalsState;   // os outros jogadores (só na sala)
  threat: number;
  raidsSurvived: number;
  raidCount: number;
  nextId: number;
  growthTimer: number;
  hungerTimer: number;
  seed: number;
  raidSpawn: Vec2;
  goal: number;           // objetivo em curso (índice em GOALS)
  won: boolean;
  grit?: number;          // Resistência da vila, 0 a 100 (sem isto, inteira)
  fallen?: Blame;         // a vila caiu, e porquê: acabou a partida
  starving?: boolean;     // o pão acabou
  last?: { in: number; raid?: number; won?: boolean }; // o grande cerco: segundos até aparecer, qual é, e se já o vencemos
  path?: string;          // o caminho por que se ganhou (guerra, comercio, diplomacia)
}

const SHORT = GOALS.filter(g => !g.solo), PLAIN = GOALS.filter(g => !g.charter);

/** A cadeia do pão, do campo ao forno. */
export const FOOD: BuildingType[] = ['quinta', 'padaria'];
/** Jogos gravados de quando havia farinha: volta a ser trigo, onde quer que esteja (armazém, carregos, saques, propostas). */
function noFlour(v: unknown) {
  if (!v || typeof v !== 'object') return;
  const o = v as Record<string, unknown>;
  if (typeof o.farinha === 'number') o.cereal = ((o.cereal as number) ?? 0) + o.farinha;
  delete o.farinha;
  for (const k of Object.keys(o)) if (o[k] === 'farinha') o[k] = 'cereal'; else noFlour(o[k]);
}
/** E de quando um quartel treinava os três tipos: o que treinava besteiros passa a campo de tiro, e o dos cavaleiros a cavalariça. */
function oneDrill(list: (Building & { trains?: Corps; pupil?: Corps })[]) {
  for (const b of list) { if (b.type === 'quartel' && b.trains) b.type = CAMPS[b.trains]; delete b.trains; delete b.pupil; }
}
/** De onde se tira gente primeiro, quando falta para o pão. */
const SPARE: BuildingType[] = ['moinho', 'adega', 'fumeiro', 'queijaria', 'mercado', 'corticeiro', 'lagar', 'fundicao', 'polvorista', 'armeiro', 'torre', 'pedreira', 'lenhador'];

/** Declive máximo (1 = 45°): os edifícios fazem socalcos; a seara pede encosta mais mansa. */
export const MAX_SLOPE = { building: 0.72, field: 0.5 };

const maxSlope = (type: BuildingType) => MAX_SLOPE[type === 'quinta' ? 'field' : 'building'];

/** Quadrados que têm de ficar ao alcance do largo da Câmara para se dizer que ele tem saída. */
const OPEN = 70;
export type PlaceError = 'era' | 'noWall' | 'noWallHere' | 'territory' | 'foreign' | 'slope' | 'overlap' | 'cost' | 'bounds' | 'blocked' | 'reserved' | 'complete' | 'busy' | 'road' | 'noway' | 'wall' | 'door' | 'trail' | 'square';
/** Porque é que não se pode construir num lote: o motivo, os quadrados que estorvam e, se for o caso, o edifício que lá está. */
export interface Fault { error: PlaceError; cells: number[]; who?: number }
/** Obras na rua para um edifício caber: os quadrados que saem do caminho e os que se fazem de novo. */
export interface Detour { cut: number[]; add: number[] }
/** O que acontece se o jogador construir onde está a apontar. */
export interface Aim { lot: Lot; works: Detour | null; fault: Fault | null }
interface Land { stop: 'bounds' | 'foreign' | 'blocked' | 'reserved' | null; trail: boolean; slope: number }

/**
 * Simulação pura: não sabe nada de Babylon. Avança com step(dt) a passo fixo,
 * pode ser gravada como JSON e, mais tarde, corrida num Web Worker.
 */
export class Game {
  s: GameState;
  events: GameEvent[] = [];
  readonly grid: Grid;
  readonly walls: Walls;
  readonly war: War;
  readonly bands: Bands;
  readonly havoc: Havoc;
  readonly grit: Grit;
  readonly trade: Trade;
  readonly happenings: Happenings;
  readonly charters: Charters;
  readonly pride: Pride;
  readonly meals: Meals;
  /** Castela do outro lado da raia, quando se joga a sós. */
  readonly castile?: Castile;
  /** Os outros jogadores, quando se joga na sala. */
  rivals?: Rivals;
  /** Todas as ruas (as de sempre e as do jogador). */
  streets = new Set<number>();
  /** Muda sempre que muda uma rua ou um edifício. */
  version = 0;
  private fixed: Set<number>;
  private occupied = new Map<number, number>();
  private dist = new Map<number, number>();
  /** Quadrados de rua que não se mudam: em frente a cada porta. */
  private doors = new Map<number, number>();
  private lands = new Map<number, Land>();
  private domains: { x: number; z: number; r: number }[] = [];
  /** As últimas obras do jogador, para se poderem desfazer. */
  readonly history: History;
  /** Edifício que o jogador tem na mão para mudar de sítio: o lote e a terra dele não contam. */
  private lifted?: number;

  constructor(private seat: Vec2 & { rot?: number }, raidSpawn: Vec2, public ground: Ground, state?: GameState) {
    this.grid = new Grid(seat);
    this.fixed = new Set([...PLAZA, ...(ground.streets ?? [])]);
    if (state && (state.version as number) < 10) noFlour(state);
    const from = ground.start?.stock ? { ...emptyStock(), ...ground.start.stock } : { ...START_STOCK }, { start } = RULES[ground.level ?? 'normal'];
    if (start !== 1) for (const r of RESOURCES) from[r] = Math.round(from[r] * start);
    const fresh: GameState = {
      version: 10, era: ground.eras?.from ?? 0, level: ground.level, time: 0, stock: from, settlers: ground.start?.settlers ?? BALANCE.startSettlers, soldiers: ground.start?.soldiers ?? BALANCE.startSoldiers,
      buildings: [], streets: [], walls: [], wallQueue: [], wallWork: 0, wallStone: 0, carriers: [], raids: [], trade: freshTrade(), threat: 0, raidsSurvived: 0, raidCount: 0, nextId: 1,
      growthTimer: 0, hungerTimer: 0, seed: 20261221, raidSpawn, goal: 0, won: false
    };
    this.s = { ...fresh, ...state, stock: { ...emptyStock(), ...(state ?? fresh).stock }, trade: { ...freshTrade(), ...state?.trade } };
    if (!state) this.s.buildings.push({ id: this.s.nextId++, type: 'camara', x: seat.x, z: seat.z, rot: seat.rot ?? 0, lot: [0, 0, 0], built: 1, progress: 0, working: false, workers: 0 });
    this.charters = new Charters(this);
    this.meals = new Meals(this);
    this.walls = new Walls(this);
    this.history = new History(this);
    this.war = new War(this, new Rng(this.s.seed + Math.floor(this.s.time)));
    this.bands = new Bands(this);
    this.havoc = new Havoc(this);
    this.grit = new Grit(this);
    this.trade = new Trade(this, new Rng(this.s.seed + 77 + Math.floor(this.s.time)));
    this.happenings = new Happenings(this, new Rng(this.s.seed + 211 + Math.floor(this.s.time)));
    if (ground.raia) { this.s.castile ??= freshCastile(ground.raia, this.s.time); this.castile = new Castile(this, ground.raia, new Rng(this.s.seed + 131 + Math.floor(this.s.time))); this.castile.newEra(); }
    const was = this.s.version as number;
    this.s.version = 10;
    if (was < 5 && this.s.goal >= 4) this.s.goal++; // entrou um objetivo novo: as récuas
    if (was < 6 && this.castile && this.s.goal >= 6) this.s.goal++; // e outro: a primeira atalaia
    // As épocas vieram depois: quem estava a acabar (ou já tinha ganhado) segue para o século XVI.
    if (was < 7 && ground.eras && !ground.goals && this.s.goal >= 9) { this.s.goal = 9; this.s.won = false; }
    // E os privilégios depois delas: os objetivos do meio são novos, e quem já lá ia adiante não volta atrás.
    if (state && was < 8 && ground.charters && ground.eras && !ground.goals) { const id = GOALS_V7[this.s.goal]; this.s.goal = id ? GOALS.findIndex(g => g.id === id) : GOALS.length; }
    // A merenda, a vila bonita e os capitães vieram ainda depois: conta-se pelo objetivo em que se ia.
    else if (state && was < 9 && !ground.goals) { const list = this.goals, id = list.filter(g => !g.since)[this.s.goal]?.id; this.s.goal = id ? list.findIndex(g => g.id === id) : list.length; }
    // Muralhas de antes de se desenharem à mão: eram "edifícios" em quatro lanços.
    const old = this.s.buildings as (Omit<Building, 'type'> & { type: string })[], sections = old.filter(b => b.type === 'muralha').length;
    if (sections) this.s.buildings = old.filter(b => b.type !== 'muralha') as Building[];
    if (was < 10) oneDrill(this.s.buildings);
    if (was < 3) this.regrid(this.s.buildings); else this.touch();
    if (sections) this.walls.inherit(sections);
    this.pride = new Pride(this);
  }

  /** As regras da dificuldade escolhida. */
  get rules(): Rules { return RULES[this.s.level ?? 'normal'] ?? RULES.normal; }

  /** Casa da Câmara: armazém e sede da vila. */
  get hall(): Building { return this.s.buildings.find(b => b.type === 'camara')!; }

  /** Quantos edifícios deste tipo há (prontos, ou contando também as obras). */
  count(type: BuildingType, ready = true): number { return this.s.buildings.reduce((n, b) => n + (b.type === type && (!ready || b.built >= 1) ? 1 : 0), 0); }

  // ---------- Território e colocação ----------

  inTerritory(x: number, z: number): boolean { return this.domains.some(d => (x - d.x) ** 2 + (z - d.z) ** 2 < d.r * d.r); }
  /** Círculos de território: a Câmara, as torres de vigia, a torre de menagem e as atalaias que tomámos. */
  get territory(): readonly { x: number; z: number; r: number }[] { return this.domains; }

  /** O que um edifício dá; no castelo, conforme a fase. */
  perk(b: Building, what: 'territory' | 'recruits' | 'housing' | 'defence'): number {
    if (b.built < 1) return 0;
    const def = BUILDINGS[b.type];
    if (def.perks && what !== 'defence') return def.perks[this.s.buildings.filter(q => q.type === b.type).indexOf(b)]?.[what] ?? 0;
    const n = (b.level && b.level > 1 ? LEVELS[b.type]?.[b.level - 2][what] : undefined) ?? def[what] ?? 0;
    // Estragado, dá metade; em ruínas, nada. (O território é de quem lá estava.)
    const stage = b.hurt && what !== 'territory' ? this.havoc.stage(b) : 0;
    return stage > 2 ? 0 : stage > 1 ? Math.floor(n / 2) : n;
  }
  private sum(what: 'recruits' | 'housing') { return this.s.buildings.reduce((n, b) => n + this.perk(b, what), 0); }

  /** Lote de um edifício já feito (as obras com sítio marcado não têm). */
  private lotOf(b: Building): Lot | null {
    if (b.type === 'baluarte') return b.lot ? { type: b.type, i: b.lot[0], j: b.lot[1], r: b.lot[2], hi: 0, hj: 0, x: b.x, z: b.z, rot: b.rot, door: this.nearStreet(b.lot[0], b.lot[1]), cells: b.cells ?? [] } : null;
    return b.lot ? this.grid.lot(b.type, ...b.lot) : null;
  }
  /** A rua mais perto de um sítio que não tem porta para ela. */
  private nearStreet(i: number, j: number): Cell {
    let best: Cell = [i, j], bd = Infinity;
    for (const k of this.dist.keys()) { const c = cellOf(k), d = (c[0] - i) ** 2 + (c[1] - j) ** 2; if (d < bd) { bd = d; best = c; } }
    return best;
  }

  /** Alguma coisa mudou no mapa: refaz o que se deduz do estado (chão ocupado, ruas, muralhas, território). */
  touch() {
    this.occupied.clear(); this.doors.clear();
    for (const b of this.s.buildings) {
      const l = b.id === this.lifted ? null : this.lotOf(b);
      if (!l) continue;
      for (const k of lotCells(l)) this.occupied.set(k, b.id);
      if (b.type !== 'baluarte') this.doors.set(keyOf(...l.door), b.id);
    }
    this.streets = new Set([...this.fixed, ...this.s.streets]);
    this.dist = this.reach(this.streets);
    this.domains = [...this.s.buildings.flatMap(b => { const r = b.id === this.lifted ? 0 : this.perk(b, 'territory'); return r ? [{ x: b.x, z: b.z, r }] : []; }), ...(this.castile?.land('nossa') ?? [])];
    this.walls.sync();
    this.version++;
  }

  /** O caminho pelas ruas desde este sítio até ao largo da Câmara. */
  homeward(p: Vec2): Vec2[] {
    let [i, j] = this.nearStreet(...this.grid.cellAt(p.x, p.z)), d = this.dist.get(keyOf(i, j));
    const out: Vec2[] = [{ x: p.x, z: p.z }];
    while (d !== undefined) {
      out.push(this.grid.center(i, j));
      const next = SIDES.map(([a, b]) => [i + a, j + b] as Cell).find(c => (this.dist.get(keyOf(...c)) ?? Infinity) < d!);
      if (!next) break;
      [i, j] = next; d = this.dist.get(keyOf(i, j));
    }
    return out;
  }
  /** Distância (em quadrados) da Câmara a cada quadrado de rua a que se chega. */
  private reach(streets: Set<number>): Map<number, number> {
    const dist = new Map<number, number>([[HUB, 0]]), todo = [HUB];
    for (let n = 0; n < todo.length; n++) {
      const [i, j] = cellOf(todo[n]), d = dist.get(todo[n])! + 1;
      for (const [di, dj] of SIDES) { const k = keyOf(i + di, j + dj); if (streets.has(k) && !dist.has(k)) { dist.set(k, d); todo.push(k); } }
    }
    return dist;
  }

  /** O que há num quadrado de terreno, sem contar com o que o jogador fez (não muda: fica guardado). */
  private land(k: number): Land {
    let l = this.lands.get(k);
    if (l) return l;
    const { x, z } = this.grid.center(...cellOf(k)), g = this.ground;
    const stop = !g.inBounds(x, z) ? 'bounds' : g.foreign?.(x, z) ? 'foreign' : g.blocked?.(x, z, CELL * 0.6) ? 'blocked' : g.reserved?.(x, z, CELL * 0.45) ? 'reserved' : null;
    l = { stop, trail: !!g.trail?.(x, z, CELL * 0.8), slope: g.slope(x, z) };
    this.lands.set(k, l);
    return l;
  }

  /** Pode-se usar este quadrado para este edifício? (é o que a grelha pinta no chão) */
  cellError(type: BuildingType | 'rua' | 'muralha', k: number): PlaceError | null {
    const { x, z } = this.grid.center(...cellOf(k));
    if (!this.inTerritory(x, z)) return 'territory';
    if (this.occupied.has(k)) return 'overlap';
    const l = this.land(k), street = this.streets.has(k), wall = this.walls.at.has(k);
    // A muralha pode encostar-se ao castelo e subir qualquer encosta; por cima de uma rua, só a atravessá-la.
    if (type === 'baluarte') return l.stop ?? (l.trail ? 'trail' : null);
    if (type === 'muralha') return l.stop && !(l.stop === 'reserved' && !this.ground.castle?.(x, z)) ? l.stop : l.trail && !street ? 'trail' : null;
    if (l.stop) return street ? 'road' : l.stop;
    if (type === 'rua') return wall && !street && this.walls.crossing(k) < 0 ? 'wall' : null;
    if (wall) return 'wall';
    if (street) return 'road';
    return l.trail ? 'trail' : l.slope > maxSlope(type) ? 'slope' : null;
  }

  /** Edifício dono do lote neste ponto. */
  ownerAt(x: number, z: number): number | null { return this.occupied.get(keyOf(...this.grid.cellAt(x, z))) ?? null; }

  /** Lote que encaixa neste ponto do mapa, com r quartos de volta. */
  fit(type: BuildingType, x: number, z: number, r = 0): Lot { return this.grid.lot(type, ...this.grid.cellAt(x, z), r); }

  canPlace(type: BuildingType, x: number, z: number, r = 0): PlaceError | null {
    const def = BUILDINGS[type];
    if (!this.allows(type)) return 'era';
    if (def.guns) { const l = this.findBastion(x, z, CELL * 3); return l ? this.check(l) : this.walls.at.size ? 'noWallHere' : 'noWall'; }
    if (def.stages) {
      // Castelo e muralhas têm o sítio marcado: só interessa a fase e os materiais.
      if (this.count(type, false) >= def.stages) return 'complete';
      if (this.count(type, false) > this.count(type)) return 'busy';
      return this.affordable(def.cost) ? null : 'cost';
    }
    return this.check(this.fit(type, x, z, r));
  }
  /** Pode-se construir neste lote? (as ruas do jogador saem do caminho, se houver volta a dar) */
  check(l: Lot): PlaceError | null {
    const e = this.allows(l.type) ? this.lotError(l, true) : 'era';
    if (e) return e;
    if (l.type !== 'baluarte' && lotCells(l).some(k => this.streets.has(k)) && !this.detour(l)) return 'road';
    return this.affordable(BUILDINGS[l.type].cost) ? null : 'cost';
  }

  /** `move`: as ruas que o jogador pode mudar não contam. */
  lotError(l: Lot, move = false): PlaceError | null {
    if (l.type === 'baluarte') {
      for (const k of l.cells!) { const e = this.cellError('baluarte', k); if (e) return e; if (this.streets.has(k)) return 'road'; }
      return null;
    }
    const c = this.grid.center(l.i, l.j);
    if (!this.inTerritory(c.x, c.z)) return 'territory';
    const cells = lotCells(l);
    let slope = 0;
    for (const k of cells) {
      if (this.occupied.has(k)) return 'overlap';
      if (this.walls.at.has(k)) return 'wall';
      const q = this.land(k);
      if (q.stop) return q.stop;
      if (q.trail) return 'trail';
      if (this.streets.has(k) && !(move && this.movable(k))) return 'road';
      slope += q.slope;
    }
    if (slope / cells.length > maxSlope(l.type)) return 'slope';
    // Quem procura um sítio sozinho deixa livre toda a frente, para a rua lá chegar de certeza; o jogador só precisa da porta (o caminho vê-se em `detour`).
    return this.shut(l) || (!move && frontCells(l).some(k => this.occupied.has(k))) ? 'door' : null;
  }
  /** A porta fica tapada? */
  private shut(l: Lot) { const k = keyOf(...l.door); return this.occupied.has(k) || this.walls.at.has(k) || (!!this.land(k).stop && !this.streets.has(k)); }
  /** Esta rua pode mudar de sítio? */
  private movable(k: number) { return !this.fixed.has(k) && !this.doors.has(k); }

  /** O que impede de construir neste lote, sem contar com os materiais: com os quadrados que estorvam, para se mostrarem. */
  fault(l: Lot): Fault | null {
    const error = this.lotError(l, true);
    if (!error && this.seals(l)) return { error: 'square', cells: lotCells(l) };
    if (!error) return this.detour(l) ? null : { error: lotCells(l).some(k => this.streets.has(k)) ? 'road' : 'noway', cells: lotCells(l).filter(k => this.streets.has(k)) };
    const all = lotCells(l), door = keyOf(...l.door);
    if (error === 'territory') return { error, cells: all.filter(k => { const c = this.grid.center(...cellOf(k)); return !this.inTerritory(c.x, c.z); }) };
    if (error === 'door') return { error, cells: [door], who: this.occupied.get(door) };
    // Um lote pode ter vários estorvos: mostram-se todos, e o texto fala do primeiro.
    const bad = all.filter(k => { const q = this.land(k); return this.occupied.has(k) || this.walls.at.has(k) || !!q.stop || q.trail || (this.streets.has(k) && !this.movable(k)); });
    if (error === 'slope') { const steep = all.filter(k => this.land(k).slope > maxSlope(l.type)); return { error, cells: steep.length ? steep : all }; }
    return { error, cells: bad, who: error === 'overlap' ? this.occupied.get(all.find(k => this.occupied.has(k))!) : error === 'road' ? this.doors.get(all.find(k => this.doors.has(k)) ?? -1) : undefined };
  }

  /**
   * Para onde vai o edifício que o jogador tem na mão: o meio do lote fica no quadrado apontado. Só se chega um quadrado
   * para o lado para encostar a porta a uma rua, alinhar a fachada com a do vizinho ou fugir de um estorvo. Se nem assim
   * couber, fica onde está e diz porquê. `r`: rotação escolhida; `was`: a que se estava a ver (não muda sem razão).
   */
  aim(type: BuildingType, x: number, z: number, r?: number, was = 0): Aim {
    const [ci, cj] = this.grid.cellAt(x, z), [px, pz] = this.grid.local(x, z), [w, d] = BUILDINGS[type].lot!;
    const reach = CELL * (Math.min(w, d) > 3 ? 2.2 : 1.5), n = Math.ceil(reach / CELL), tries: { lot: Lot; s: number }[] = [];
    for (let di = -n; di <= n; di++) for (let dj = -n; dj <= n; dj++) {
      const i = ci + di, j = cj + dj, off = Math.hypot(i * CELL - px, j * CELL - pz);
      if (off > reach) continue;
      for (const q of r === undefined ? [0, 1, 2, 3] : [r]) {
        const lot = this.grid.lot(type, i, j, q), [fi, fj] = SIDES[q];
        if (this.lotError(lot, true)) continue;
        const moved = lotCells(lot).some(k => this.streets.has(k));
        tries.push({ lot, s: off - (this.dist.has(keyOf(...lot.door)) ? CELL * 0.6 : 0) - (this.aligned(lot) ? CELL * 0.3 : 0) + (moved ? CELL * 0.7 : 0) - (q === was ? 1.2 : 0) + (fi * i + fj * j > 0 ? 1.5 : 0) });
      }
    }
    for (const { lot } of tries.sort((a, b) => a.s - b.s).slice(0, 10)) { const works = this.detour(lot); if (works) return { lot, works, fault: null }; }
    const lot = this.fit(type, x, z, r ?? was);
    return { lot, works: null, fault: this.fault(lot) ?? { error: 'noway', cells: [] } };
  }
  /** A fachada fica na mesma linha que a de um vizinho? */
  private aligned(l: Lot) {
    const [fi, fj] = SIDES[l.r], line = (o: Lot) => (fi ? o.i + fi * o.hi : o.j + fj * o.hj), side = (o: Lot) => (fi ? o.j : o.i);
    return this.s.buildings.some(b => { if (!b.lot || b.lot[2] !== l.r || b.type === 'baluarte') return false; const o = this.grid.lot(b.type, ...b.lot); return line(o) === line(l) && Math.abs(side(o) - side(l)) <= 9; });
  }

  /**
   * O melhor encaixe perto deste ponto: o mais próximo, com um puxão para as ruas que já existem (a porta
   * fica virada para elas). Sem rotação escolhida experimenta as quatro. null se não houver nada a `max` metros.
   */
  findSpot(type: BuildingType, x: number, z: number, max = 45, r?: number, dead = new Set<number>()): Lot | null {
    if (BUILDINGS[type].guns) return this.findBastion(x, z, max);
    const [ci, cj] = this.grid.cellAt(x, z), [px, pz] = this.grid.local(x, z), rots = r === undefined ? [0, 1, 2, 3] : [r];
    const pull = r === undefined ? CELL * 1.7 : CELL * 0.8;
    let best: Lot | null = null, bs = Infinity;
    for (let ring = 0; ring * CELL <= max && (ring - 1) * CELL - pull < bs; ring++) {
      for (let di = -ring; di <= ring; di++) for (let dj = -ring; dj <= ring; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== ring) continue;
        const i = ci + di, j = cj + dj, d = Math.hypot(i * CELL - px, j * CELL - pz);
        if (d > max || d - pull - 2 >= bs) continue;
        for (const q of rots) {
          const l = this.grid.lot(type, i, j, q), [fi, fj] = SIDES[q];
          // Sem rua à mão, a porta olha para o lado da Câmara.
          const s = d - (this.dist.has(keyOf(...l.door)) ? pull : 0) + (fi * i + fj * j > 0 ? 1.5 : 0) + (Math.abs(fi ? i : j) < Math.abs(fi ? j : i) ? 0.5 : 0);
          if (s < bs && !this.lotError(l) && !dead.has(keyOf(...l.door)) && !this.seals(l)) { bs = s; best = l; }
        }
      }
    }
    // Sem caminho até à Câmara não serve: procura outro, fora desse recanto.
    if (!best || this.link(best)) return best;
    for (const k of this.around(best.door, best, 900)) dead.add(k);
    return this.findSpot(type, x, z, max, r, dead);
  }
  /** Quadrados aonde uma rua consegue chegar a partir daqui, com este lote já feito (até `most`). */
  private around(from: Cell, l: Lot, most: number): Set<number> {
    const own = new Set(lotCells(l)), cost = this.paving(own, [...own].some(k => this.streets.has(k)) ? new Set([...this.streets].filter(k => !own.has(k))) : this.streets), seen = new Set([keyOf(...from)]);
    for (const k of seen) { // um Set percorre também o que se lhe junta pelo caminho
      if (seen.size >= most) break;
      const [i, j] = cellOf(k);
      for (const [a, b] of SIDES) if (cost(i + a, j + b) < Infinity) seen.add(keyOf(i + a, j + b));
    }
    return seen;
  }
  /** Este lote fechava o largo da Câmara? Sem saída do largo, mais nenhuma rua lá chega. */
  private seals(l: Lot) { return Math.max(Math.abs(l.i), Math.abs(l.j)) < 14 && this.around(cellOf(HUB), l, OPEN).size < OPEN; }

  /** O baluarte que encaixa mais perto deste ponto, encostado à muralha por fora. */
  findBastion(x: number, z: number, max: number): BastionLot | null {
    const [gx, gz] = this.grid.local(x, z), l: [number, number][] = [];
    for (const k of this.walls.built) { const [i, j] = cellOf(k), d = Math.hypot(i * CELL - gx, j * CELL - gz); if (d <= max) l.push([d, k]); }
    let best: BastionLot | null = null, bd = Infinity;
    for (const [d, k] of l.sort((a, b) => a[0] - b[0])) {
      if (d > bd + CELL * 3) break;
      const b = bastionAt(this, k, q => !this.lotError(q));
      if (!b) continue;
      const e = Math.hypot(b.x - x, b.z - z);
      if (e < bd) { bd = e; best = b; }
    }
    return best;
  }

  // ---------- Ruas ----------

  /** Peso de uma rua nova: aproveita as que há (e as portas), não atravessa lotes, nem corre colada a outra. */
  private paving(avoid?: Set<number>, streets = this.streets) {
    return (i: number, j: number) => {
      const k = keyOf(i, j);
      if (streets.has(k)) return 0.35;
      if (this.occupied.has(k) || avoid?.has(k) || this.land(k).stop) return Infinity;
      if (this.walls.at.has(k)) return this.walls.crossing(k) < 0 ? Infinity : 30; // só fura a muralha se a porta mais perto ficar longe
      return SIDES.some(([a, b]) => streets.has(keyOf(i + a, j + b))) ? 3 : 1;
    };
  }
  /** Uma rua só passa a muralha a direito. */
  private axis = (k: number) => (!this.walls.at.has(k) || this.streets.has(k) ? 0 : this.walls.crossing(k));
  private height = (i: number, j: number) => { const { x, z } = this.grid.center(i, j); return this.ground.height?.(x, z) ?? 0; };

  /** Rua que falta para a porta deste lote chegar à Câmara ([] se já lá chega, null se não há caminho). */
  link(l: Lot): number[] | null {
    if (l.type === 'baluarte') return []; // encosta-se à muralha
    return this.join(l.door, new Set(lotCells(l)), this.streets, this.dist);
  }
  /** Quadrados que faltam para ligar um ponto às ruas que vão dar à Câmara, sem pisar `avoid`. */
  private join(from: Cell, avoid: Set<number>, streets: Set<number>, dist: Map<number, number>): number[] | null {
    if (dist.has(keyOf(...from))) return [];
    const o = { cost: this.paving(avoid, streets), axis: (i: number, j: number) => this.axis(keyOf(i, j)), height: this.height, turn: 4, min: 0.35 };
    const path = findPath(from, cellOf(HUB), { ...o, margin: 12 }) ?? findPath(from, cellOf(HUB), { ...o, margin: 60 });
    if (!path) return null;
    const out: number[] = [];
    for (const c of path) { const k = keyOf(...c); if (dist.has(k)) break; if (!streets.has(k)) out.push(k); }
    return out;
  }

  /**
   * Obras na rua para este lote: a que falta até à porta e, se ele ficar em cima de uma rua, a volta que ela passa a dar.
   * null se não houver por onde.
   */
  detour(l: Lot): Detour | null {
    if (this.seals(l)) return null;
    const own = new Set(lotCells(l)), cut = l.type === 'baluarte' ? [] : [...own].filter(k => this.streets.has(k));
    if (!cut.length) { const add = this.link(l); return add && { cut, add }; }
    if (!cut.every(k => this.movable(k))) return null;
    const left = new Set([...this.streets].filter(k => !own.has(k))), add: number[] = [], door = keyOf(...l.door), around = (k: number) => { const [i, j] = cellOf(k); return SIDES.map(([a, b]) => keyOf(i + a, j + b)).filter(q => left.has(q)); };
    let dist = this.reach(left);
    const tie = (from: Cell) => { const p = this.join(from, own, left, dist); if (!p) return false; for (const k of p) { left.add(k); add.push(k); } dist = this.reach(left); return true; };
    if (!tie(l.door)) return null;
    const ends = new Set(cut.flatMap(around)), keep = (k: number) => k === door || this.fixed.has(k) || this.doors.has(k);
    /** Rua a seguir a uma ponta, até ao primeiro cruzamento ou porta; `dead`: acabou sem lá chegar. */
    const tail = (e: number) => {
      const bits: number[] = [];
      for (let k = e; ; ) {
        const next = around(k).filter(q => !bits.includes(q));
        if (keep(k) || next.length > 1) return { bits, dead: false };
        bits.push(k);
        if (!next.length) return { bits, dead: true };
        k = next[0];
      }
    };
    for (const e of ends) {
      if (!left.has(e)) continue;
      // Pontas que a obra deixou soltas: um bocadinho sem saída desaparece; o resto volta a ligar-se à Câmara.
      const { bits, dead } = tail(e);
      if (bits.length && bits.length <= 3 && (dead || dist.has(e))) { for (const k of bits) { left.delete(k); cut.push(k); } dist = this.reach(left); continue; }
      if (!dist.has(e) && !tie(cellOf(e))) return null;
    }
    // Nenhum edifício pode ficar sem caminho.
    for (const k of this.doors.keys()) if (this.dist.has(k) && !dist.has(k)) return null;
    return { cut, add: [...new Set(add)].filter(k => left.has(k)) };
  }

  /** Rua da porta do castelo até às outras; é a única que entra na terra guardada à volta dele. */
  private castleStreet(): number[] {
    const g = this.ground.castleGate, stop = (k: number) => { const l = this.land(k), { x, z } = this.grid.center(...cellOf(k)); return !!l.stop && !(l.stop === 'reserved' && !this.ground.castle?.(x, z)); };
    if (!g) return [];
    // O primeiro quadrado livre a sair da porta.
    let a: Cell | null = null;
    for (let d = CELL * 0.6; d < CELL * 4 && !a; d += CELL / 4) { const c = this.grid.cellAt(g.x + g.ox * d, g.z + g.oz * d), k = keyOf(...c); if (this.dist.has(k)) return []; if (!stop(k) && !this.occupied.has(k) && !this.walls.at.has(k)) a = c; }
    if (!a) return [];
    const pave = this.paving(), cost = (i: number, j: number) => { const k = keyOf(i, j); return this.land(k).stop === 'reserved' && !stop(k) && !this.occupied.has(k) && !this.walls.at.has(k) ? 1.5 : pave(i, j); };
    const path = findPath(a, cellOf(HUB), { cost, axis: (i, j) => this.axis(keyOf(i, j)), height: this.height, turn: 4, min: 0.35, margin: 40 }), out: number[] = [];
    for (const c of path ?? []) { const k = keyOf(...c); if (this.dist.has(k)) break; if (!this.streets.has(k)) out.push(k); }
    return out;
  }

  /** Os dois desenhos em L entre dois quadrados (o lado mais comprido primeiro). */
  elbows(a: Cell, b: Cell): number[][] {
    const leg = (p: Cell, q: Cell): number[] => {
      const out: number[] = [], di = Math.sign(q[0] - p[0]), dj = Math.sign(q[1] - p[1]);
      for (let [i, j] = p; ; i += di, j += dj) { out.push(keyOf(i, j)); if (i === q[0] && j === q[1]) return out; }
    };
    const long = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]), bend = (first: boolean): Cell => (first ? [b[0], a[1]] : [a[0], b[1]]);
    return [bend(long), bend(!long)].map(c => [...new Set([...leg(a, c), ...leg(c, b)])]);
  }

  /** Estrada desenhada pelo jogador: a direito ou com uma curva; se houver alguma coisa pelo meio, dá a volta. */
  roadPlan(a: Cell, b: Cell): { cells: number[]; ok: boolean } {
    const ways = this.elbows(a, b), free = (k: number) => this.streets.has(k) || this.cellError('rua', k) === null;
    const good = ways.find(w => w.every(free) && this.walls.crosses(w, this.axis));
    if (good) return { cells: good, ok: true };
    if ([a, b].every(c => free(keyOf(...c)) && !this.axis(keyOf(...c)))) {
      const w = this.paving(), path = findPath(a, b, { cost: (i, j) => (free(keyOf(i, j)) ? w(i, j) : Infinity), axis: (i, j) => this.axis(keyOf(i, j)), turn: 3, margin: 14, min: 0.35 });
      if (path) return { cells: path.map(c => keyOf(...c)), ok: true };
    }
    return { cells: ways[0], ok: false };
  }

  /** Faz estas ruas; devolve quantos quadrados são novos. */
  pave(cells: number[]): number {
    const fresh = cells.filter(k => !this.streets.has(k) && this.cellError('rua', k) === null);
    if (fresh.length) { this.s.streets.push(...fresh); this.touch(); this.history.push({ kind: 'pave', cells: fresh }); }
    return fresh.length;
  }

  /** Apaga ruas; recusa se deixasse algum edifício sem caminho. */
  unpave(cells: number[]): 'inUse' | 'fixed' | 'none' | null {
    const paved = cells.filter(k => this.streets.has(k)), out = new Set(paved.filter(k => !this.fixed.has(k)));
    if (!out.size) return paved.length ? 'fixed' : 'none';
    const dist = this.reach(new Set([...this.streets].filter(k => !out.has(k))));
    if (this.s.buildings.some(b => { const l = b.type !== 'baluarte' && this.lotOf(b); return l && this.dist.has(keyOf(...l.door)) && !dist.has(keyOf(...l.door)); })) return 'inUse';
    this.s.streets = this.s.streets.filter(k => !out.has(k));
    this.touch();
    this.history.push({ kind: 'unpave', cells: [...out] });
    return null;
  }

  /** Quadrados de rua da Câmara à porta de um edifício, com as curvas indispensáveis; vazio se não houver caminho. */
  way(id: number): number[] {
    const b = this.s.buildings.find(q => q.id === id), l = b && this.lotOf(b);
    if (!l) return [];
    let k = keyOf(...l.door), d = this.dist.get(k), dir = -1;
    if (d === undefined) return [];
    const out = [k];
    while (d > 0) {
      const [i, j] = cellOf(k), back = (e: number) => this.dist.get(keyOf(i + SIDES[e][0], j + SIDES[e][1])) === d! - 1;
      if (dir < 0 || !back(dir)) dir = [0, 1, 2, 3].find(back)!;
      k = keyOf(i + SIDES[dir][0], j + SIDES[dir][1]); d--;
      out.push(k);
    }
    return out.reverse();
  }

  /** Jogo gravado antes da grelha: cada edifício muda-se para o lote livre mais próximo do sítio onde estava. */
  private regrid(old: Building[]) {
    this.s.streets = []; this.s.carriers = [];
    this.s.buildings = old.filter(b => b.type === 'camara' || BUILDINGS[b.type].stages);
    Object.assign(this.hall, { lot: [0, 0, 0], x: this.seat.x, z: this.seat.z, rot: this.seat.rot ?? 0 });
    this.touch();
    for (const b of old) {
      if (this.s.buildings.includes(b)) continue;
      const l = this.findSpot(b.type, b.x, b.z, 260), road = l && this.link(l);
      if (!l || !road) { for (const r of Object.keys(BUILDINGS[b.type].cost) as Resource[]) this.s.stock[r] += BUILDINGS[b.type].cost[r]!; continue; }
      this.s.buildings.push({ ...b, x: l.x, z: l.z, rot: l.rot, lot: [l.i, l.j, l.r] });
      this.s.streets.push(...road);
      this.touch();
    }
  }

  affordable(cost: Partial<Stock>): boolean {
    return (Object.keys(cost) as Resource[]).every(r => this.s.stock[r] >= (cost[r] ?? 0));
  }

  /** Constrói no lote que encaixa neste ponto, com r quartos de volta (nas obras por fases, a fase seguinte). */
  place(type: BuildingType, x: number, z: number, r = 0): Building | PlaceError {
    return BUILDINGS[type].stages ? this.canPlace(type, x, z) ?? this.start(type, null) : this.build(this.fit(type, x, z, r));
  }
  /** Constrói neste lote e faz a rua que faltar até à Câmara. */
  build(l: Lot): Building | PlaceError { return this.check(l) ?? this.start(l.type, l); }

  private start(type: BuildingType, lot: Lot | null): Building | PlaceError {
    const def = BUILDINGS[type], works = lot && this.detour(lot);
    if (lot && !works) return 'noway';
    for (const r of Object.keys(def.cost) as Resource[]) this.s.stock[r] -= def.cost[r]!;
    const at = lot ?? this.ground.site?.(type, this.count(type, false)) ?? this.hall;
    const b: Building = { id: this.s.nextId++, type, x: at.x, z: at.z, rot: lot?.rot ?? 0, built: 0, progress: 0, working: false, workers: 0 };
    this.s.buildings.push(b);
    if (!lot) { this.s.streets.push(...this.castleStreet()); this.touch(); return b; }
    b.lot = [lot.i, lot.j, lot.r];
    if (def.guns) { b.cells = lot.cells; b.back = (lot as BastionLot).back; b.guns = 0; }
    this.rework(works!);
    this.touch();
    this.history.push({ kind: 'build', id: b.id, works: works!, paid: def.cost });
    // Os materiais saem do castelo às costas de um colono.
    this.dispatch(this.hall, b, undefined, 0);
    return b;
  }

  /** Muda as ruas para um edifício caber. */
  rework({ cut, add }: Detour) { const out = new Set(cut); this.s.streets = [...this.s.streets.filter(k => !out.has(k)), ...add]; }

  /** O que este edifício custou até agora, com as melhorias. */
  worth(b: Building): Partial<Stock> {
    const out: Partial<Stock> = {}, ups = (LEVELS[b.type] ?? []).slice(0, (b.level ?? 1) - (b.up === undefined ? 1 : 0));
    for (const cost of [BUILDINGS[b.type].cost, ...ups.map(u => u.cost)]) for (const r of Object.keys(cost) as Resource[]) out[r] = (out[r] ?? 0) + cost[r]!;
    return out;
  }
  demolish(id: number) {
    const b = this.s.buildings.find(q => q.id === id);
    if (!b || b.type === 'camara' || BUILDINGS[b.type].stages) return;
    // Devolve metade do que custou, tirando o que ardeu.
    const cost = this.worth(b), back: Partial<Stock> = {};
    for (const r of Object.keys(cost) as Resource[]) back[r] = Math.floor((cost[r]! / 2) * (1 - (b.hurt ?? 0)));
    if (b.guns) back.canhao = b.guns;
    for (const r of Object.keys(back) as Resource[]) this.s.stock[r] += back[r]!;
    this.s.buildings = this.s.buildings.filter(q => q !== b);
    this.touch();
    this.history.push({ kind: 'demolish', b, back });
  }

  // ---------- Mudar de sítio ----------

  /** Porque é que este edifício não pode sair de onde está (`fixed`: nunca pode). */
  moveError(b: Building): 'fixed' | 'siege' | 'hit' | 'hurt' | null {
    if (!b.lot || b.type === 'camara' || b.type === 'baluarte' || BUILDINGS[b.type].stages) return 'fixed';
    if (this.war.besieged) return 'siege';
    return this.s.raids.some(r => !r.booty && r.targetId === b.id) ? 'hit' : b.hurt ? 'hurt' : null;
  }
  /** Pega num edifício (o lote dele fica livre para se escolher o sítio novo); sem nada, larga-o onde estava. */
  lift(id?: number) { if (this.lifted === id) return; this.lifted = id; this.touch(); }
  /** Muda o edifício para este lote. Os materiais são os mesmos, mas metade da obra faz-se de novo. */
  move(id: number, l: Lot): PlaceError | 'fixed' | 'siege' | 'hit' | 'hurt' | null {
    const b = this.s.buildings.find(q => q.id === id), no = b ? this.moveError(b) : 'fixed';
    if (!b || no) { this.lift(); return no; }
    this.lift(id);
    const e = this.lotError(l, true), works = e ? null : this.detour(l);
    if (!works) return e ?? (lotCells(l).some(k => this.streets.has(k)) ? 'road' : 'noway');
    const was = { x: b.x, z: b.z, rot: b.rot, lot: b.lot!, built: b.built };
    this.settle(b, { x: l.x, z: l.z, rot: l.rot, lot: [l.i, l.j, l.r], built: Math.min(b.built, MOVE.built) });
    this.rework(works);
    this.lift();
    this.history.push({ kind: 'move', id, was, works });
    this.dispatch(was, b, undefined, 0);
    return null;
  }
  /** Assenta um edifício noutro sítio, com o trabalho a começar do princípio. */
  settle(b: Building, at: Pick<Building, 'x' | 'z' | 'rot' | 'lot' | 'built'>) { Object.assign(b, at, { progress: 0, working: false, workers: 0 }); this.touch(); }

  // ---------- Níveis ----------

  /** As obras para o nível seguinte (sem nada: já está no último, ou não tem níveis). */
  nextLevel(b: Building): Upgrade | undefined {
    const u = LEVELS[b.type]?.[(b.level ?? 1) - 1], k = this.charters.times('upgrade');
    return !u || k === 1 ? u : { ...u, cost: Object.fromEntries((Object.keys(u.cost) as Resource[]).map(r => [r, Math.max(1, Math.round(u.cost[r]! * k))])) };
  }
  /** Quantas vezes mais depressa trabalha do que no primeiro nível. */
  speed(b: Building) { return (b.level && b.level > 1 ? LEVELS[b.type]?.[b.level - 2].speed ?? 1 : 1) * HAVOC.speed[this.havoc.stage(b)]; }
  upgradeError(b: Building): 'max' | 'building' | 'busy' | 'hurt' | 'era' | 'siege' | 'cost' | null {
    const u = this.nextLevel(b);
    if (!u) return 'max';
    if (b.built < 1) return 'building';
    if (b.up !== undefined) return 'busy';
    if (b.hurt) return 'hurt';
    if ((b.level ?? 1) > 1 && this.era < Math.min(TOP_ERA, this.lastEra)) return 'era';
    return this.cutOff(b) ? 'siege' : this.affordable(u.cost) ? null : 'cost';
  }
  /** Começa as obras do nível seguinte; o edifício não para. */
  upgrade(id: number) {
    const b = this.s.buildings.find(q => q.id === id), e = b ? this.upgradeError(b) : 'max';
    if (!b || e) return e;
    const { cost } = this.nextLevel(b)!;
    for (const r of Object.keys(cost) as Resource[]) this.s.stock[r] -= cost[r]!;
    b.up = 0;
    this.history.push({ kind: 'upgrade', id, paid: cost });
    this.dispatch(this.hall, b, undefined, 0, true);
    return null;
  }

  // ---------- População ----------

  get housing(): number {
    return this.sum('housing');
  }
  get employed(): number { return this.s.buildings.reduce((n, b) => n + b.workers, 0); }
  get idle(): number { return this.s.settlers - this.employed; }
  get defence(): number {
    return this.hold();
  }
  /** Defesa da vila sem contar com a muralha nem com quem nos venha ajudar: contra estes homens (ou em geral), atrás da muralha ou não. */
  hold(foe?: Mix, wall = false, troops = true): number {
    return (troops ? Math.round(this.might(foe, wall ? 'wall' : undefined)) : 0) + this.charters.militia + (this.powder ? this.guns * (POWDER.gun + this.charters.sum('guns')) : 0)
      + this.s.buildings.reduce((n, b) => n + (b.workers >= BUILDINGS[b.type].workers ? this.perk(b, 'defence') : 0), 0);
  }
  /** O que uma muralha fechada soma à defesa. */
  get rampart(): number { return WALL.defence + this.charters.sum('rampart'); }

  // ---------- Tipos de tropa ----------

  /** Os homens que estão em casa, por tipo. Quem sai para as atalaias são primeiro os lanceiros. */
  get corps(): Mix {
    const men = Math.floor(this.s.soldiers), c = this.s.corps, off = c && this.rivals?.team, besta = (c?.besta ?? 0) - (off?.besta ?? 0) - this.bands.count('besta'), cavalo = (c?.cavalo ?? 0) - (off?.cavalo ?? 0) - this.bands.count('cavalo'), all = besta + cavalo;
    return all <= men ? { lanca: men - all, besta, cavalo } : headcount({ lanca: 0, besta, cavalo }, men);
  }
  /** Quantos temos deste tipo, contando com os que estão fora. */
  enlisted(k: Corps): number { const c = this.s.corps; return k === 'lanca' ? Math.max(0, Math.floor(this.s.soldiers) + this.abroad - (c ? c.besta + c.cavalo : 0)) : c?.[k] ?? 0; }
  /** Homens nossos nas atalaias, em viagem ou contra um rival. */
  private get abroad() { return (this.castile?.away ?? 0) + (this.rivals?.marching ?? 0) + this.bands.count(); }
  /** Os soldados da vila: os que estão em casa e os que andam por aí com os capitães. */
  get ranks() { return this.s.soldiers + this.bands.count(); }
  /** Força da tropa que está em casa: homens, armas, e o jeito que cada tipo tem para estes inimigos e para este sítio. */
  might(foe?: Mix, place?: Place): number { const c = this.corps; return CORPS.reduce((n, k) => n + c[k] * worth(k, foe, place), 0) * this.arms; }
  /** Caem `n` dos nossos: mais depressa aqueles a quem este inimigo faz mais mossa. */
  lose(n: number, foe?: Mix) {
    const s = this.s;
    for (; n > 0 && s.soldiers > 0; n--) {
      const c = this.corps, k = CORPS.reduce((a, b) => (c[b] / worth(b, foe) > c[a] / worth(a, foe) ? b : a));
      s.soldiers--;
      if (k !== 'lanca' && s.corps) s.corps[k]--;
    }
  }
  /** Os edifícios prontos onde se treinam soldados (de um tipo, ou todos). */
  camps(k?: Corps): Building[] { return this.s.buildings.filter(b => { const t = BUILDINGS[b.type].trains; return b.built >= 1 && !!t && (!k || t === k); }); }
  /** Lugares para soldados deste tipo. Os da Câmara e os da cerca do castelo são dos lanceiros. */
  beds(k: Corps): number { return this.s.buildings.reduce((n, b) => n + ((BUILDINGS[b.type].trains ?? 'lanca') === k ? this.perk(b, 'recruits') : 0), k === 'lanca' ? BALANCE.startSoldiers : 0); }
  /** Ainda cabe mais um deste tipo? */
  room(k: Corps): boolean { return this.ranks < this.garrison && this.housed(k) < this.beds(k); }
  /** Os que ocupam lugar: quem está em casa ou anda com os capitães. Quem foi para as torres da fronteira já deixou o seu vago. */
  housed(k: Corps): number { return this.corps[k] + this.bands.count(k); }
  /** Gastos por ciclo deste edifício: nos quartéis, conforme quem se treina. */
  inputs(b: Building): Partial<Stock> | undefined {
    const def = BUILDINGS[b.type];
    if (!def.trains) return def.inputs;
    const cost = { ...DRILL[def.trains].cost };
    if (def.trains === 'cavalo') cost.moeda = Math.max(1, cost.moeda! - this.charters.sum('riders'));
    if (this.charters.any('paid')) delete cost.moeda;
    return cost;
  }
  /** Segundos de um ciclo. */
  cycle(b: Building): number { const def = BUILDINGS[b.type]; return def.trains ? DRILL[def.trains].seconds : def.cycle ?? 0; }

  // ---------- Estações ----------

  /** A estação do ano, tirada do tempo de jogo. */
  get season() { return seasonAt(this.s.time, this.ground.season); }
  /** O ritmo a que esta oficina trabalha agora: a estação e o que estiver a acontecer. */
  pace(type: BuildingType) { return (SEASONS[this.season.index].work[type] ?? 1) * this.happenings.work(type) * this.charters.work(type) * (BUILDINGS[type].trains ? this.charters.times('train') : 1); }

  // ---------- Épocas, pólvora e canhões ----------

  get era(): number { return this.s.era; }
  /** A última época a que esta partida chega. */
  get firstEra(): number { return this.ground.eras?.from ?? 0; }
  get lastEra(): number { return this.ground.eras?.to ?? 0; }
  /** Já se sabe fazer isto? */
  allows(type: BuildingType) { const d = BUILDINGS[type]; return (d.era ?? 0) <= this.era && (!d.charter || this.charters.has(d.charter)); }
  /** O que a vila tem de ter para passar a esta época. */
  eraNeed(era: number): Task[] { return (era === this.lastEra && this.ground.eras?.need) || (ERAS[era]?.need ?? []); }
  /** O que ainda falta para passar à época seguinte: gente e edifícios, depois materiais; null se já se pode. */
  advanceError(): 'last' | 'busy' | 'need' | 'siege' | 'cost' | null {
    const next = ERAS[this.era + 1];
    if (!next || this.era >= this.lastEra) return 'last';
    if (this.s.advance !== undefined) return 'busy';
    if (this.eraNeed(this.era + 1).some(t => taskProgress(t, this) < t.n)) return 'need';
    return this.war.besieged ? 'siege' : this.affordable(next.cost) ? null : 'cost';
  }
  /** Começa as obras da época seguinte na Casa da Câmara. */
  advance() {
    const e = this.advanceError();
    if (e) return e;
    const { cost } = ERAS[this.era + 1];
    for (const r of Object.keys(cost) as Resource[]) this.s.stock[r] -= cost[r]!;
    this.s.advance = 0;
    return null;
  }
  private stepEra(dt: number) {
    const s = this.s;
    if (s.advance === undefined || (s.advance += dt / ERAS[s.era + 1].seconds) < 1) return;
    s.advance = undefined; s.era++;
    this.castile?.newEra();
    this.touch();
    this.events.push({ kind: 'era', era: s.era });
  }
  /** Canhões montados nos baluartes. */
  get guns(): number { return this.s.buildings.reduce((n, b) => n + (b.guns ?? 0), 0); }
  /** Medidas de pólvora que uma luta com estes homens gasta. */
  powderFor(men: number) { return this.era ? Math.ceil(men / POWDER.perMen) : 0; }
  /** Há pólvora para a tropa toda e para os canhões? */
  get powder(): boolean { return this.era > 0 && this.s.stock.polvora >= Math.max(1, this.powderFor(this.ranks)); }
  /** Quanto vale agora cada soldado nosso. */
  get arms(): number { return this.powder ? POWDER.arms[this.era] : 1; }
  /** Gasta a pólvora de uma luta. */
  fire(men: number) { this.s.stock.polvora = Math.max(0, this.s.stock.polvora - this.powderFor(men)); }
  /** Baixas que sobram depois de tratar os feridos na Misericórdia. */
  heal(lost: number) { return Math.floor(lost * this.s.buildings.reduce((k, b) => (b.built >= 1 ? Math.min(k, BUILDINGS[b.type].heals ?? 1) : k), 1)); }
  /** Os canhões que saem da fundição vão para os baluartes que ainda têm lugar. */
  private mount(b: Building, dt: number) {
    if ((b.guns ?? 0) >= BUILDINGS[b.type].guns! || (!b.working && this.s.stock.canhao < 1)) return;
    if (!b.working) { this.s.stock.canhao--; b.working = true; b.progress = 0; this.dispatch(this.hall, b, undefined, 0, true); }
    if ((b.progress += dt) < POWDER.mount) return;
    b.working = false; b.progress = 0; b.guns = (b.guns ?? 0) + 1;
    this.events.push({ kind: 'mounted', guns: this.guns });
  }
  /** Soldados que os quartéis e a cerca do castelo conseguem ter (mais os da Câmara). */
  get garrison(): number { return BALANCE.startSoldiers + this.sum('recruits'); }
  get wealth(): number { return RESOURCES.reduce((n, r) => n + this.s.stock[r], 0); }

  // ---------- Passo da simulação ----------

  step(dt: number) {
    const s = this.s;
    if (s.fallen) return; // a vila caiu: acabou
    const was = this.season.index;
    s.time += dt;
    if (this.season.index !== was) this.events.push({ kind: 'season', index: this.season.index });
    this.stepConstruction(dt);
    this.assignWorkers();
    this.stepProduction(dt);
    this.stepCarriers(dt);
    this.stepPopulation(dt);
    this.stepTwigs(dt);
    this.stepEra(dt);
    this.walls.step(dt);
    if (this.castile) { this.s.raidSpawn = this.castile.origin(); this.castile.step(dt); }
    this.war.step(dt);
    this.havoc.step(dt);
    this.grit.step(dt);
    this.trade.step(dt);
    this.happenings.step(dt);
    if (this.charters.on) this.charters.step();
    this.pride.step();
    this.muster();
    this.rivals?.step(dt);
    this.stepGoals();
  }

  /** Quem morreu fora da vila, ou se foi embora, sai da conta dos besteiros e dos cavaleiros se já não houver lanceiros. */
  private muster() {
    const c = this.s.corps;
    if (!c) return;
    for (let over = c.besta + c.cavalo - Math.floor(this.s.soldiers) - this.abroad; over > 0; over--) c[c.besta >= c.cavalo ? 'besta' : 'cavalo']--;
  }

  /** Sem madeira e sem lenhador ninguém fica encalhado: a Câmara junta lenha até dar para um. */
  private stepTwigs(dt: number) {
    const s = this.s;
    if (s.stock.madeira < BUILDINGS.lenhador.cost.madeira! && !s.buildings.some(b => b.type === 'lenhador' && this.havoc.stage(b) < 3)) s.stock.madeira += BALANCE.twigs * dt;
  }

  /** Os objetivos desta partida. Na sala ganha-se por pontos, e os objetivos param nas muralhas. */
  get goals(): Goal[] {
    if (this.ground.goals) return this.ground.goals;
    if (!this.ground.eras || !this.castile) return SHORT;
    if (!this.charters.on) return PLAIN;
    const mine = this.charters.mine;
    if (this.tale?.mine !== mine) this.tale = { mine, list: follow(GOALS, e => this.charters.of(e)?.path) };
    return this.tale.list;
  }
  private tale?: { mine: unknown; list: Goal[] };

  /** Objetivo cumprido: entrega a recompensa e passa ao seguinte; no fim, a vila está de pé. */
  private stepGoals() {
    const s = this.s, list = this.goals, g = list[s.goal];
    if (!g || !goalDone(g, this)) return;
    for (const r of Object.keys(g.reward ?? {}) as Resource[]) s.stock[r] += g.reward![r]!;
    this.events.push({ kind: 'goal', index: s.goal });
    s.goal++;
    if (!this.rivals && s.goal >= list.length) { s.won = true; s.path = g.paths?.find(p => pathDone(p, this))?.id; this.events.push({ kind: 'victory' }); }
  }

  private stepConstruction(dt: number) {
    let ready = false;
    if (this.havoc.ringing) return; // os pedreiros também fugiram
    const fast = dt * this.charters.times('build');
    for (const b of this.s.buildings) {
      if (b.up !== undefined && (b.up += fast / this.nextLevel(b)!.seconds) >= 1) {
        b.up = undefined; b.level = (b.level ?? 1) + 1; ready = true;
        this.events.push({ kind: 'upgraded', buildingId: b.id, type: b.type, level: b.level });
      }
      if (b.built >= 1) continue;
      // A obra só avança depois de os materiais chegarem (carregador a caminho = built 0 e sem avanço).
      if (this.s.carriers.some(c => c.to.x === b.x && c.to.z === b.z && c.cargo === undefined && c.amount === 0)) continue;
      b.built = Math.min(1, b.built + fast / BUILDINGS[b.type].buildTime);
      if (b.built >= 1) { ready = true; this.events.push({ kind: 'built', buildingId: b.id, type: b.type }); }
    }
    if (ready) this.touch();
  }

  private assignWorkers() {
    // Liberta trabalhadores se a população baixou.
    let over = this.employed - this.s.settlers;
    for (let i = this.s.buildings.length - 1; i >= 0 && over > 0; i--) {
      const b = this.s.buildings[i];
      while (b.workers > 0 && over > 0) { b.workers--; over--; }
    }
    // Oficina parada larga o colono. Com pouco pão, quem está livre vai primeiro para a comida.
    for (const b of this.s.buildings) if (b.paused && !b.working) b.workers = 0;
    const list = this.s.stock.pao < 3 ? [...this.s.buildings].sort((a, b) => (FOOD.includes(b.type) ? 1 : 0) - (FOOD.includes(a.type) ? 1 : 0)) : this.s.buildings;
    for (const b of list) {
      const need = BUILDINGS[b.type].workers;
      if (b.built >= 1 && !b.paused && b.workers < need && this.idle > 0 && this.havoc.stage(b) < 3) b.workers++;
    }
  }

  /** Oficina a que se pode tirar um colono para o pôr em `to`: a que faz menos falta, e nunca uma da comida. */
  spare(to: Building): Building | undefined {
    return this.s.buildings.filter(b => b.workers > 0 && !FOOD.includes(b.type) && b !== to)
      .sort((a, b) => Number(a.working) - Number(b.working) || SPARE.indexOf(a.type) - SPARE.indexOf(b.type))[0];
  }
  /** Muda um colono de outra oficina para o edifício `id`, que não tem ninguém; devolve de onde veio. */
  reassign(id: number): Building | undefined {
    const to = this.s.buildings.find(b => b.id === id);
    if (!to || to.built < 1 || to.workers >= BUILDINGS[to.type].workers || this.havoc.stage(to) > 2) return;
    const from = this.spare(to);
    if (from) { from.workers--; to.workers++; to.paused = false; }
    return from;
  }

  /** Com a vila cercada, o que ficou fora das muralhas não trabalha. */
  cutOff(b: Building) { return this.war.besieged && !this.walls.shelters(b.lot); }

  /** Este moinho tem quem lá trabalhe e pode ajudar? */
  helps(b: Building) { return !!BUILDINGS[b.type].boost && b.built >= 1 && !b.paused && b.workers >= BUILDINGS[b.type].workers && !b.fire && !this.cutOff(b) && !this.havoc.idle(b) && this.havoc.stage(b) < 3 && this.pace(b.type) > 0; }
  /** A ajuda que um moinho dá (0,5 = mais metade). */
  boost(b: Building) { return (LEVELS[b.type]?.[(b.level ?? 1) - 2]?.boost ?? BUILDINGS[b.type].boost?.by ?? 0) * HAVOC.speed[this.havoc.stage(b)] * this.pace(b.type); }
  /** O moinho que ajuda esta oficina: os melhores primeiro, e cada um chega a duas. */
  millOf(b: Building): Building | undefined {
    const mills = this.s.buildings.filter(q => BUILDINGS[q.type].boost?.type === b.type && this.helps(q));
    if (!mills.length) return;
    const at = this.s.buildings.filter(q => q.type === b.type && q.built >= 1 && !q.paused && q.workers > 0).indexOf(b);
    return at < 0 ? undefined : mills.sort((p, q) => this.boost(q) - this.boost(p))[Math.floor(at / BUILDINGS[mills[0].type].boost!.serves)];
  }
  /** Quantas vezes mais depressa trabalha por causa do moinho. */
  milled(b: Building) { const m = this.millOf(b); return m ? 1 + this.boost(m) : 1; }

  /** Já há que chegue do que esta oficina faz? */
  plenty(type: BuildingType) { const o = BUILDINGS[type].outputs; return !!o && (Object.keys(o) as Resource[]).every(r => this.s.stock[r] >= (ENOUGH[r] ?? Infinity)); }

  private stepProduction(dt: number) {
    const s = this.s;
    for (const b of this.s.buildings) {
      const def = BUILDINGS[b.type];
      if (b.built >= 1 && def.guns) this.mount(b, dt);
      // O moinho não gasta nem faz nada: gira enquanto houver uma padaria a trabalhar, e ela anda mais depressa.
      if (def.boost) { b.working = this.helps(b) && s.buildings.some(q => q.type === def.boost!.type && q.working); continue; }
      if (b.built < 1 || !this.cycle(b) || b.workers < def.workers || b.fire || this.cutOff(b) || this.havoc.idle(b) || this.havoc.stage(b) > 2) continue;
      if (!b.working) {
        if (b.paused || (def.trains && (this.idle <= 0 || !this.room(def.trains) || s.stock.pao < BALANCE.recruitBread))) continue; // um soldado é um colono armado, e não come o último pão da vila
        const inputs = this.inputs(b);
        if (this.plenty(b.type) || (inputs && !this.affordable(inputs))) continue;
        if (inputs) {
          for (const r of Object.keys(inputs) as Resource[]) this.s.stock[r] -= inputs[r]!;
          this.dispatch(this.hall, b, undefined, 0, true);
        }
        b.working = true; b.progress = 0;
      }
      this.meals.step(b, dt);
      b.progress += dt * this.speed(b) * this.pace(b.type) * this.meals.pace(b) * this.milled(b);
      if (b.progress >= this.cycle(b)) {
        b.working = false; b.progress = 0;
        if (def.trains && this.idle > 0) {
          this.s.settlers--; this.s.soldiers++;
          if (def.trains !== 'lanca') (this.s.corps ??= { besta: 0, cavalo: 0 })[def.trains]++;
          this.events.push({ kind: 'recruited', soldiers: this.ranks, corps: def.trains, buildingId: b.id });
        }
        if (def.outputs) for (const r of Object.keys(def.outputs) as Resource[]) this.dispatch(b, this.hall, r, def.outputs[r]!);
      }
    }
  }

  /** Um colono leva os materiais de uma obra a este edifício (só para se ver). */
  supply(b: Building) { this.dispatch(this.hall, b, undefined, 0, true); }
  /** Cria um colono que leva carga de um ponto a outro. */
  private dispatch(from: Vec2, to: Vec2, cargo: Resource | undefined, amount: number, visualOnly = false) {
    // Vai pela rua: quanto mais direta a estrada, mais depressa chega.
    const b = this.s.buildings.find(q => q.type !== 'camara' && ((q.x === to.x && q.z === to.z) || (q.x === from.x && q.z === from.z)));
    const l = b && this.lotOf(b), n = l && this.dist.get(keyOf(...l.door));
    const d = n === undefined || n === null ? Math.hypot(to.x - from.x, to.z - from.z) : (n + 3) * CELL;
    this.s.carriers.push({
      id: this.s.nextId++, from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, t: 0,
      dur: Math.max(2, d / (BALANCE.carrierSpeed * this.charters.times('carry'))), cargo, amount: visualOnly ? -1 : amount
    });
  }

  private stepCarriers(dt: number) {
    const done: Carrier[] = [];
    for (const c of this.s.carriers) {
      c.t += dt / c.dur;
      if (c.t >= 1) done.push(c);
    }
    if (!done.length) return;
    this.s.carriers = this.s.carriers.filter(c => c.t < 1);
    for (const c of done) {
      if (c.cargo && c.amount > 0) this.s.stock[c.cargo] += c.amount;
      // Regresso vazio, só visual.
      if (c.amount >= 0 && (c.cargo || c.amount === 0)) {
        this.s.carriers.push({ id: this.s.nextId++, from: c.to, to: c.from, t: 0, dur: c.dur, amount: -1 });
      }
    }
  }

  private stepPopulation(dt: number) {
    const s = this.s;
    // Consumo de pão.
    s.hungerTimer += dt;
    const now = SEASONS[this.season.index], period = 60 / Math.max(0.0001, BALANCE.breadPerSettlerPerMinute * now.bread * this.charters.times('bread') * (s.settlers + this.ranks + (this.castile?.away ?? 0)));
    let hungry = false;
    while (s.hungerTimer >= period) {
      s.hungerTimer -= period;
      if (s.stock.pao > 0) s.stock.pao--; else hungry = true;
    }
    if (hungry) s.starving = true; else if (s.stock.pao > 0) s.starving = undefined;
    if (hungry) {
      this.events.push({ kind: 'hunger' });
      if (s.settlers > 2) s.settlers--;
    }
    // Crescimento: chega gente se houver casa e pão.
    s.growthTimer += dt;
    const every = this.s.buildings.reduce((t, b) => (b.built >= 1 ? t * (BUILDINGS[b.type].growth ?? 1) : t), BALANCE.growthEvery * now.growth * this.happenings.growth * this.charters.times('growth') * (this.ground.growth ?? 1) * (this.trade.level >= 3 ? TRADE.growth : 1));
    if (s.growthTimer >= every) {
      s.growthTimer = 0;
      if (s.settlers + this.ranks < this.housing && s.stock.pao > 0 && !this.war.besieged && !this.havoc.ringing) s.settlers++;
    }
  }

  drainEvents(): GameEvent[] { const e = this.events; this.events = []; return e; }

  serialize(): string { return JSON.stringify(this.s); }
}

export { emptyStock };
