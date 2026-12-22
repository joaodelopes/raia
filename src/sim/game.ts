import { BALANCE, BUILDINGS, BuildingType, RESOURCES, Resource, START_STOCK, Stock, emptyStock } from './data';
import { GOALS, goalDone } from './goals';
import { Rng } from '../noise';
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
}

export interface Carrier {
  id: number;
  from: Vec2; to: Vec2;
  t: number;              // 0..1
  dur: number;            // segundos
  cargo?: Resource;       // entregue no castelo ao chegar (undefined = volta vazio)
  amount: number;
}

export interface Raid {
  id: number;
  x: number; z: number;
  targetId: number;
  strength: number;
}

export type GameEvent =
  | { kind: 'raidIncoming'; raidId: number; strength: number }
  | { kind: 'raidRepelled'; strength: number; lost: number }
  | { kind: 'raidWon'; targetType: BuildingType; lost: number }
  | { kind: 'built'; buildingId: number; type: BuildingType }
  | { kind: 'recruited'; soldiers: number }
  | { kind: 'goal'; index: number }
  | { kind: 'victory' }
  | { kind: 'hunger' };

/** Consulta ao relevo, injetada pela camada de desenho (e por testes). */
export interface Ground {
  slope(x: number, z: number): number;
  inBounds(x: number, z: number): boolean;
  height?(x: number, z: number): number;
  blocked?(x: number, z: number, r: number): boolean; // outra vila, rio…
  trail?(x: number, z: number, r: number): boolean; // estrada real fora da grelha (não se constrói em cima, mas uma rua pode lá chegar)
  reserved?(x: number, z: number, r: number): boolean; // guardado para o castelo e as muralhas
  site?(type: BuildingType, stage: number): Vec2; // sítio de cada fase das obras com lugar marcado
  streets?: number[]; // ruas que já lá estão no começo e ficam para sempre (largo, ruas das portas, estradas reais)
}

export interface GameState {
  version: 3;
  time: number;
  stock: Stock;
  settlers: number;
  soldiers: number;
  buildings: Building[];
  streets: number[];      // quadrados de rua feitos pelo jogador (ou por um edifício ao ligar-se)
  carriers: Carrier[];
  raids: Raid[];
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
}

/** Declive máximo (1 = 45°): os edifícios fazem socalcos; a seara pede encosta mais mansa. */
export const MAX_SLOPE = { building: 0.72, field: 0.5 };

const maxSlope = (type: BuildingType) => MAX_SLOPE[type === 'quinta' ? 'field' : 'building'];

export type PlaceError = 'territory' | 'slope' | 'overlap' | 'cost' | 'bounds' | 'blocked' | 'reserved' | 'complete' | 'busy' | 'road' | 'noway';
interface Land { stop: 'bounds' | 'blocked' | 'reserved' | null; trail: boolean; slope: number }

/**
 * Simulação pura: não sabe nada de Babylon. Avança com step(dt) a passo fixo,
 * pode ser gravada como JSON e, mais tarde, corrida num Web Worker.
 */
export class Game {
  s: GameState;
  events: GameEvent[] = [];
  private rng: Rng;
  readonly grid: Grid;
  /** Todas as ruas (as de sempre e as do jogador). */
  streets = new Set<number>();
  /** Muda sempre que muda uma rua ou um edifício. */
  version = 0;
  private fixed: Set<number>;
  private occupied = new Map<number, number>();
  private dist = new Map<number, number>();
  private lands = new Map<number, Land>();

  constructor(private seat: Vec2 & { rot?: number }, raidSpawn: Vec2, public ground: Ground, state?: GameState) {
    this.grid = new Grid(seat);
    this.fixed = new Set([...PLAZA, ...(ground.streets ?? [])]);
    if (state) {
      this.s = state;
    } else {
      this.s = {
        version: 3, time: 0, stock: { ...START_STOCK }, settlers: BALANCE.startSettlers, soldiers: BALANCE.startSoldiers,
        buildings: [], streets: [], carriers: [], raids: [], threat: 0, raidsSurvived: 0, raidCount: 0, nextId: 1,
        growthTimer: 0, hungerTimer: 0, seed: 20261221, raidSpawn, goal: 0, won: false
      };
      this.s.buildings.push({ id: this.s.nextId++, type: 'camara', x: seat.x, z: seat.z, rot: seat.rot ?? 0, lot: [0, 0, 0], built: 1, progress: 0, working: false, workers: 0 });
    }
    this.rng = new Rng(this.s.seed + Math.floor(this.s.time));
    if (this.s.version < 3) this.regrid(this.s.buildings); else this.reindex();
  }

  /** Casa da Câmara: armazém e sede da vila. */
  get hall(): Building { return this.s.buildings.find(b => b.type === 'camara')!; }

  /** Quantos edifícios deste tipo há (prontos, ou contando também as obras). */
  count(type: BuildingType, ready = true): number { return this.s.buildings.reduce((n, b) => n + (b.type === type && (!ready || b.built >= 1) ? 1 : 0), 0); }

  // ---------- Território e colocação ----------

  inTerritory(x: number, z: number): boolean {
    return this.s.buildings.some(b => {
      const r = BUILDINGS[b.type].territory;
      return r && b.built >= 1 && (x - b.x) ** 2 + (z - b.z) ** 2 < r * r;
    });
  }

  /** Lote de um edifício já feito (as obras com sítio marcado não têm). */
  private lotOf(b: Building): Lot | null { return b.lot ? this.grid.lot(b.type, ...b.lot) : null; }

  /** Refaz o que se deduz do estado: chão ocupado, ruas e distâncias à Câmara. */
  private reindex() {
    this.occupied.clear();
    for (const b of this.s.buildings) { const l = this.lotOf(b); if (l) for (const k of lotCells(l)) this.occupied.set(k, b.id); }
    this.streets = new Set([...this.fixed, ...this.s.streets]);
    this.dist = this.reach(this.streets);
    this.version++;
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
    const stop = !g.inBounds(x, z) ? 'bounds' : g.blocked?.(x, z, CELL * 0.6) ? 'blocked' : g.reserved?.(x, z, CELL * 0.45) ? 'reserved' : null;
    l = { stop, trail: !!g.trail?.(x, z, CELL * 0.8), slope: g.slope(x, z) };
    this.lands.set(k, l);
    return l;
  }

  /** Pode-se usar este quadrado para este edifício? (é o que a grelha pinta no chão) */
  cellError(type: BuildingType | 'rua', k: number): PlaceError | null {
    const { x, z } = this.grid.center(...cellOf(k));
    if (!this.inTerritory(x, z)) return 'territory';
    if (this.occupied.has(k)) return 'overlap';
    const l = this.land(k);
    if (l.stop) return this.streets.has(k) ? 'road' : l.stop;
    if (type === 'rua') return null;
    if (this.streets.has(k)) return 'road';
    return l.trail ? 'blocked' : l.slope > maxSlope(type) ? 'slope' : null;
  }

  /** Edifício dono do lote neste ponto. */
  ownerAt(x: number, z: number): number | null { return this.occupied.get(keyOf(...this.grid.cellAt(x, z))) ?? null; }

  /** Lote que encaixa neste ponto do mapa, com r quartos de volta. */
  fit(type: BuildingType, x: number, z: number, r = 0): Lot { return this.grid.lot(type, ...this.grid.cellAt(x, z), r); }

  canPlace(type: BuildingType, x: number, z: number, r = 0): PlaceError | null {
    const def = BUILDINGS[type];
    if (def.stages) {
      // Castelo e muralhas têm o sítio marcado: só interessa a fase e os materiais.
      if (this.count(type, false) >= def.stages) return 'complete';
      if (this.count(type, false) > this.count(type)) return 'busy';
      return this.affordable(def.cost) ? null : 'cost';
    }
    return this.check(this.fit(type, x, z, r));
  }
  /** Pode-se construir neste lote? */
  check(l: Lot): PlaceError | null { return this.lotError(l) ?? (this.affordable(BUILDINGS[l.type].cost) ? null : 'cost'); }

  private lotError(l: Lot): PlaceError | null {
    const c = this.grid.center(l.i, l.j);
    if (!this.inTerritory(c.x, c.z)) return 'territory';
    const cells = lotCells(l);
    let slope = 0;
    for (const k of cells) {
      if (this.occupied.has(k)) return 'overlap';
      const q = this.land(k);
      if (q.stop) return q.stop;
      if (q.trail) return 'blocked';
      if (this.streets.has(k)) return 'road';
      slope += q.slope;
    }
    if (slope / cells.length > maxSlope(l.type)) return 'slope';
    for (const k of frontCells(l)) if (this.occupied.has(k)) return 'overlap'; // a porta não pode ficar tapada
    return this.land(keyOf(...l.door)).stop && !this.streets.has(keyOf(...l.door)) ? 'blocked' : null;
  }

  /**
   * O melhor encaixe perto deste ponto: o mais próximo, com um puxão para as ruas que já existem (a porta
   * fica virada para elas). Sem rotação escolhida experimenta as quatro. null se não houver nada a `max` metros.
   */
  findSpot(type: BuildingType, x: number, z: number, max = 45, r?: number): Lot | null {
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
          if (s < bs && !this.lotError(l)) { bs = s; best = l; }
        }
      }
    }
    return best;
  }

  // ---------- Ruas ----------

  /** Peso de uma rua nova: aproveita as que há, não atravessa lotes nem muralhas, nem corre colada a outra. */
  private paving(avoid?: Set<number>) {
    return (i: number, j: number) => {
      const k = keyOf(i, j);
      if (this.streets.has(k)) return 0.35;
      if (this.occupied.has(k) || avoid?.has(k) || this.land(k).stop) return Infinity;
      return SIDES.some(([a, b]) => this.streets.has(keyOf(i + a, j + b))) ? 3 : 1;
    };
  }
  private height = (i: number, j: number) => { const { x, z } = this.grid.center(i, j); return this.ground.height?.(x, z) ?? 0; };

  /** Rua que falta para a porta deste lote chegar à Câmara ([] se já lá chega, null se não há caminho). */
  link(l: Lot): number[] | null {
    if (this.dist.has(keyOf(...l.door))) return [];
    const o = { cost: this.paving(new Set(lotCells(l))), height: this.height, turn: 4, min: 0.35 };
    const path = findPath(l.door, cellOf(HUB), { ...o, margin: 12 }) ?? findPath(l.door, cellOf(HUB), { ...o, margin: 60 });
    if (!path) return null;
    const out: number[] = [];
    for (const c of path) { const k = keyOf(...c); if (this.dist.has(k)) break; if (!this.streets.has(k)) out.push(k); }
    return out;
  }

  /** Estrada desenhada pelo jogador: a direito ou com uma curva; se houver alguma coisa pelo meio, dá a volta. */
  roadPlan(a: Cell, b: Cell): { cells: number[]; ok: boolean } {
    const leg = (p: Cell, q: Cell): number[] => {
      const out: number[] = [], di = Math.sign(q[0] - p[0]), dj = Math.sign(q[1] - p[1]);
      for (let [i, j] = p; ; i += di, j += dj) { out.push(keyOf(i, j)); if (i === q[0] && j === q[1]) return out; }
    };
    const long = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]), bend = (first: boolean): Cell => (first ? [b[0], a[1]] : [a[0], b[1]]);
    const ways = [bend(long), bend(!long)].map(c => [...new Set([...leg(a, c), ...leg(c, b)])]);
    const free = (k: number) => this.streets.has(k) || this.cellError('rua', k) === null;
    const good = ways.find(w => w.every(free));
    if (good) return { cells: good, ok: true };
    if (free(ways[0][0]) && free(keyOf(...b))) {
      const w = this.paving(), path = findPath(a, b, { cost: (i, j) => (free(keyOf(i, j)) ? w(i, j) : Infinity), turn: 3, margin: 14, min: 0.35 });
      if (path) return { cells: path.map(c => keyOf(...c)), ok: true };
    }
    return { cells: ways[0], ok: false };
  }

  /** Faz estas ruas; devolve quantos quadrados são novos. */
  pave(cells: number[]): number {
    const fresh = cells.filter(k => !this.streets.has(k) && this.cellError('rua', k) === null);
    if (fresh.length) { this.s.streets.push(...fresh); this.reindex(); }
    return fresh.length;
  }

  /** Apaga ruas; recusa se deixasse algum edifício sem caminho. */
  unpave(cells: number[]): 'inUse' | 'fixed' | 'none' | null {
    const paved = cells.filter(k => this.streets.has(k)), out = new Set(paved.filter(k => !this.fixed.has(k)));
    if (!out.size) return paved.length ? 'fixed' : 'none';
    const dist = this.reach(new Set([...this.streets].filter(k => !out.has(k))));
    if (this.s.buildings.some(b => { const l = this.lotOf(b); return l && this.dist.has(keyOf(...l.door)) && !dist.has(keyOf(...l.door)); })) return 'inUse';
    this.s.streets = this.s.streets.filter(k => !out.has(k));
    this.reindex();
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
    this.s.version = 3; this.s.streets = []; this.s.carriers = [];
    this.s.buildings = old.filter(b => b.type === 'camara' || BUILDINGS[b.type].stages);
    Object.assign(this.hall, { lot: [0, 0, 0], x: this.seat.x, z: this.seat.z, rot: this.seat.rot ?? 0 });
    this.reindex();
    for (const b of old) {
      if (this.s.buildings.includes(b)) continue;
      const l = this.findSpot(b.type, b.x, b.z, 260), road = l && this.link(l);
      if (!l || !road) { for (const r of Object.keys(BUILDINGS[b.type].cost) as Resource[]) this.s.stock[r] += BUILDINGS[b.type].cost[r]!; continue; }
      this.s.buildings.push({ ...b, x: l.x, z: l.z, rot: l.rot, lot: [l.i, l.j, l.r] });
      this.s.streets.push(...road);
      this.reindex();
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
    const def = BUILDINGS[type], road = lot && this.link(lot);
    if (lot && !road) return 'noway';
    for (const r of Object.keys(def.cost) as Resource[]) this.s.stock[r] -= def.cost[r]!;
    const at = lot ?? this.ground.site?.(type, this.count(type, false)) ?? this.hall;
    const b: Building = { id: this.s.nextId++, type, x: at.x, z: at.z, rot: lot?.rot ?? 0, built: 0, progress: 0, working: false, workers: 0 };
    this.s.buildings.push(b);
    if (!lot) return b;
    b.lot = [lot.i, lot.j, lot.r];
    this.s.streets.push(...road!);
    this.reindex();
    // Os materiais saem do castelo às costas de um colono.
    this.dispatch(this.hall, b, undefined, 0);
    return b;
  }

  demolish(id: number) {
    const b = this.s.buildings.find(q => q.id === id);
    if (!b || b.type === 'camara' || BUILDINGS[b.type].stages) return;
    // Devolve metade do custo.
    const cost = BUILDINGS[b.type].cost;
    for (const r of Object.keys(cost) as Resource[]) this.s.stock[r] += Math.floor(cost[r]! / 2);
    this.s.buildings = this.s.buildings.filter(q => q !== b);
    this.reindex();
  }

  // ---------- População ----------

  get housing(): number {
    return this.s.buildings.reduce((n, b) => n + (b.built >= 1 ? BUILDINGS[b.type].housing ?? 0 : 0), 0);
  }
  get employed(): number { return this.s.buildings.reduce((n, b) => n + b.workers, 0); }
  get idle(): number { return this.s.settlers - this.employed; }
  get defence(): number {
    return this.s.soldiers * 1 + this.s.buildings.reduce((n, b) => n + (b.built >= 1 && b.workers >= BUILDINGS[b.type].workers ? BUILDINGS[b.type].defence ?? 0 : 0), 0);
  }
  /** Soldados que os quartéis conseguem ter (mais os da Câmara). */
  get garrison(): number { return BALANCE.startSoldiers + this.s.buildings.reduce((n, b) => n + (b.built >= 1 ? BUILDINGS[b.type].recruits ?? 0 : 0), 0); }
  get wealth(): number { return RESOURCES.reduce((n, r) => n + this.s.stock[r], 0); }

  // ---------- Passo da simulação ----------

  step(dt: number) {
    const s = this.s;
    s.time += dt;
    this.stepConstruction(dt);
    this.assignWorkers();
    this.stepProduction(dt);
    this.stepCarriers(dt);
    this.stepPopulation(dt);
    this.stepThreat(dt);
    this.stepRaids(dt);
    this.stepGoals();
  }

  /** Objetivo cumprido: entrega a recompensa e passa ao seguinte; no fim, a vila está de pé. */
  private stepGoals() {
    const s = this.s, g = GOALS[s.goal];
    if (!g || !goalDone(g, this)) return;
    for (const r of Object.keys(g.reward ?? {}) as Resource[]) s.stock[r] += g.reward![r]!;
    this.events.push({ kind: 'goal', index: s.goal });
    s.goal++;
    if (s.goal >= GOALS.length) { s.won = true; this.events.push({ kind: 'victory' }); }
  }

  private stepConstruction(dt: number) {
    for (const b of this.s.buildings) {
      if (b.built >= 1) continue;
      // A obra só avança depois de os materiais chegarem (carregador a caminho = built 0 e sem avanço).
      if (this.s.carriers.some(c => c.to.x === b.x && c.to.z === b.z && c.cargo === undefined && c.amount === 0)) continue;
      b.built = Math.min(1, b.built + dt / BUILDINGS[b.type].buildTime);
      if (b.built >= 1) this.events.push({ kind: 'built', buildingId: b.id, type: b.type });
    }
  }

  private assignWorkers() {
    // Liberta trabalhadores se a população baixou.
    let over = this.employed - this.s.settlers;
    for (let i = this.s.buildings.length - 1; i >= 0 && over > 0; i--) {
      const b = this.s.buildings[i];
      while (b.workers > 0 && over > 0) { b.workers--; over--; }
    }
    for (const b of this.s.buildings) {
      const need = BUILDINGS[b.type].workers;
      if (b.built >= 1 && b.workers < need && this.idle > 0) b.workers++;
    }
  }

  private stepProduction(dt: number) {
    const s = this.s;
    for (const b of this.s.buildings) {
      const def = BUILDINGS[b.type];
      if (b.built < 1 || !def.cycle || b.workers < def.workers) continue;
      if (!b.working) {
        if (b.paused || (def.recruits && (this.idle <= 0 || s.soldiers >= this.garrison))) continue; // um soldado é um colono armado
        if (def.inputs && !this.affordable(def.inputs)) continue;
        if (def.inputs) {
          for (const r of Object.keys(def.inputs) as Resource[]) this.s.stock[r] -= def.inputs[r]!;
          this.dispatch(this.hall, b, undefined, 0, true);
        }
        b.working = true; b.progress = 0;
      }
      b.progress += dt;
      if (b.progress >= def.cycle) {
        b.working = false; b.progress = 0;
        if (def.recruits) {
          if (this.idle > 0) { this.s.settlers--; this.s.soldiers++; }
          this.events.push({ kind: 'recruited', soldiers: this.s.soldiers });
        }
        if (def.outputs) for (const r of Object.keys(def.outputs) as Resource[]) this.dispatch(b, this.hall, r, def.outputs[r]!);
      }
    }
  }

  /** Cria um colono que leva carga de um ponto a outro. */
  private dispatch(from: Vec2, to: Vec2, cargo: Resource | undefined, amount: number, visualOnly = false) {
    // Vai pela rua: quanto mais direta a estrada, mais depressa chega.
    const b = this.s.buildings.find(q => q.type !== 'camara' && ((q.x === to.x && q.z === to.z) || (q.x === from.x && q.z === from.z)));
    const l = b && this.lotOf(b), n = l && this.dist.get(keyOf(...l.door));
    const d = n === undefined || n === null ? Math.hypot(to.x - from.x, to.z - from.z) : (n + 3) * CELL;
    this.s.carriers.push({
      id: this.s.nextId++, from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, t: 0,
      dur: Math.max(2, d / BALANCE.carrierSpeed), cargo, amount: visualOnly ? -1 : amount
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
    const period = 60 / Math.max(0.0001, BALANCE.breadPerSettlerPerMinute * (s.settlers + s.soldiers));
    let hungry = false;
    while (s.hungerTimer >= period) {
      s.hungerTimer -= period;
      if (s.stock.pao > 0) s.stock.pao--; else hungry = true;
    }
    if (hungry) {
      this.events.push({ kind: 'hunger' });
      if (s.settlers > 2) s.settlers--;
    }
    // Crescimento: chega gente se houver casa e pão.
    s.growthTimer += dt;
    const every = this.s.buildings.reduce((t, b) => (b.built >= 1 ? t * (BUILDINGS[b.type].growth ?? 1) : t), BALANCE.growthEvery);
    if (s.growthTimer >= every) {
      s.growthTimer = 0;
      if (s.settlers + s.soldiers < this.housing && s.stock.pao > 0) s.settlers++;
    }
  }

  private get threatRate() { return (BALANCE.threatPerMinute + BALANCE.threatPerWealth * this.wealth) / 60; }
  /** Segundos de jogo até à próxima incursão, ao ritmo atual, e a força que trará. */
  get nextRaid(): { seconds: number; strength: number } {
    return {
      seconds: Math.max(0, BALANCE.firstRaidGrace - this.s.time) + (BALANCE.raidAt - this.s.threat) / this.threatRate,
      strength: BALANCE.raidBase + BALANCE.raidGrowth * this.s.raidCount
    };
  }

  /** Segundos até a incursão mais próxima chegar ao seu alvo; null se não houver nenhuma a caminho. */
  get raidArrives(): number | null {
    if (!this.s.raids.length) return null;
    return Math.min(...this.s.raids.map(r => {
      const b = this.s.buildings.find(q => q.id === r.targetId) ?? this.hall;
      return Math.max(0, Math.hypot(b.x - r.x, b.z - r.z) - 25) / BALANCE.raiderSpeed;
    }));
  }

  private stepThreat(dt: number) {
    const s = this.s;
    if (s.time < BALANCE.firstRaidGrace) return;
    s.threat += dt * this.threatRate;
    if (s.threat >= BALANCE.raidAt) {
      s.threat = 0;
      this.spawnRaid();
    }
  }

  spawnRaid() {
    const s = this.s;
    const strength = BALANCE.raidBase + BALANCE.raidGrowth * s.raidCount;
    s.raidCount++;
    // Alvo: o edifício mais próximo da fronteira (do ponto de entrada).
    let target = this.hall, best = Infinity;
    for (const b of s.buildings) {
      if (BUILDINGS[b.type].stages) continue; // ninguém deita abaixo uma muralha à paulada
      const d = (b.x - s.raidSpawn.x) ** 2 + (b.z - s.raidSpawn.z) ** 2;
      if (d < best) { best = d; target = b; }
    }
    const raid: Raid = { id: s.nextId++, x: s.raidSpawn.x, z: s.raidSpawn.z, targetId: target.id, strength };
    s.raids.push(raid);
    this.events.push({ kind: 'raidIncoming', raidId: raid.id, strength });
  }

  private stepRaids(dt: number) {
    const s = this.s;
    for (const r of [...s.raids]) {
      const target = s.buildings.find(b => b.id === r.targetId) ?? this.hall;
      const dx = target.x - r.x, dz = target.z - r.z, d = Math.hypot(dx, dz);
      const stepLen = BALANCE.raiderSpeed * dt;
      if (d > 25) { r.x += (dx / d) * Math.min(stepLen, d); r.z += (dz / d) * Math.min(stepLen, d); continue; }
      this.battle(r, target);
      s.raids = s.raids.filter(q => q !== r);
    }
  }

  /** Combate simples: defesa (soldados + torres + muralhas do castelo) contra a força da incursão. */
  battle(r: Raid, target: Building) {
    const s = this.s;
    const walls = target.type === 'camara' ? BUILDINGS.camara.defence! : 0;
    const def = this.defence + walls;
    const roll = 0.75 + this.rng.next() * 0.5;
    if (def * roll >= r.strength) {
      const lost = Math.min(s.soldiers, Math.floor(r.strength / 3));
      s.soldiers -= lost;
      s.raidsSurvived++;
      this.events.push({ kind: 'raidRepelled', strength: r.strength, lost });
    } else {
      const lost = Math.min(s.soldiers, Math.ceil(r.strength / 2));
      s.soldiers -= lost;
      if (target.type === 'camara') {
        // Saque: perde um terço do que está guardado.
        for (const k of RESOURCES) s.stock[k] = Math.floor(s.stock[k] * 0.66);
      } else {
        s.buildings = s.buildings.filter(b => b !== target);
        this.reindex();
      }
      this.events.push({ kind: 'raidWon', targetType: target.type, lost });
    }
  }

  drainEvents(): GameEvent[] { const e = this.events; this.events = []; return e; }

  serialize(): string { return JSON.stringify(this.s); }
}

export { emptyStock };
