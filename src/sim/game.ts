import { BALANCE, BUILDINGS, BuildingType, RESOURCES, Resource, START_STOCK, Stock, emptyStock } from './data';
import { GOALS, goalDone } from './goals';
import { Rng } from '../noise';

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
  blocked?(x: number, z: number, r: number): boolean; // outra vila, estrada real, rio…
  reserved?(x: number, z: number, r: number): boolean; // guardado para o castelo e as muralhas
  site?(type: BuildingType, stage: number): Vec2; // sítio de cada fase das obras com lugar marcado
}

export interface GameState {
  version: 2;
  time: number;
  stock: Stock;
  settlers: number;
  soldiers: number;
  buildings: Building[];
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

export type PlaceError = 'territory' | 'slope' | 'overlap' | 'cost' | 'bounds' | 'blocked' | 'reserved' | 'complete' | 'busy';

/**
 * Simulação pura: não sabe nada de Babylon. Avança com step(dt) a passo fixo,
 * pode ser gravada como JSON e, mais tarde, corrida num Web Worker.
 */
export class Game {
  s: GameState;
  events: GameEvent[] = [];
  private rng: Rng;

  constructor(hall: Vec2 & { rot?: number }, raidSpawn: Vec2, public ground: Ground, state?: GameState) {
    if (state) {
      this.s = state;
    } else {
      this.s = {
        version: 2, time: 0, stock: { ...START_STOCK }, settlers: BALANCE.startSettlers, soldiers: BALANCE.startSoldiers,
        buildings: [], carriers: [], raids: [], threat: 0, raidsSurvived: 0, raidCount: 0, nextId: 1,
        growthTimer: 0, hungerTimer: 0, seed: 20261221, raidSpawn, goal: 0, won: false
      };
      this.s.buildings.push({ id: this.s.nextId++, type: 'camara', x: hall.x, z: hall.z, rot: hall.rot ?? 0, built: 1, progress: 0, working: false, workers: 0 });
    }
    this.rng = new Rng(this.s.seed + Math.floor(this.s.time));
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

  canPlace(type: BuildingType, x: number, z: number): PlaceError | null {
    const def = BUILDINGS[type];
    if (def.stages) {
      // Castelo e muralhas têm o sítio marcado: só interessa a fase e os materiais.
      if (this.count(type, false) >= def.stages) return 'complete';
      if (this.count(type, false) > this.count(type)) return 'busy';
      return this.affordable(def.cost) ? null : 'cost';
    }
    if (!this.ground.inBounds(x, z)) return 'bounds';
    if (!this.inTerritory(x, z)) return 'territory';
    if (this.ground.slope(x, z) > MAX_SLOPE[type === 'quinta' ? 'field' : 'building']) return 'slope';
    if (this.ground.blocked?.(x, z, def.footprint)) return 'blocked';
    if (this.ground.reserved?.(x, z, def.footprint)) return 'reserved';
    for (const b of this.s.buildings) {
      if (BUILDINGS[b.type].stages) continue; // (o sítio deles já está guardado)
      const r = def.footprint + BUILDINGS[b.type].footprint + BALANCE.gap;
      if ((x - b.x) ** 2 + (z - b.z) ** 2 < r * r) return 'overlap';
    }
    if (!this.affordable(def.cost)) return 'cost';
    return null;
  }

  /** O sítio bom mais próximo deste (ou o próprio); null se não houver nenhum a menos de `max` metros. */
  findSpot(type: BuildingType, x: number, z: number, max = 45): Vec2 | null {
    const ok = (e: PlaceError | null) => e === null || e === 'cost';
    if (ok(this.canPlace(type, x, z))) return { x, z };
    for (let r = 4; r <= max; r += 4) {
      const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 6));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (ok(this.canPlace(type, px, pz))) return { x: px, z: pz };
      }
    }
    return null;
  }

  affordable(cost: Partial<Stock>): boolean {
    return (Object.keys(cost) as Resource[]).every(r => this.s.stock[r] >= (cost[r] ?? 0));
  }

  place(type: BuildingType, x: number, z: number, rot = 0): Building | PlaceError {
    const err = this.canPlace(type, x, z);
    if (err) return err;
    const def = BUILDINGS[type];
    for (const r of Object.keys(def.cost) as Resource[]) this.s.stock[r] -= def.cost[r]!;
    if (def.stages) {
      const p = this.ground.site?.(type, this.count(type, false)) ?? this.hall;
      x = p.x; z = p.z;
    }
    const b: Building = { id: this.s.nextId++, type, x, z, rot, built: 0, progress: 0, working: false, workers: 0 };
    this.s.buildings.push(b);
    if (def.stages) return b;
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
    const d = Math.hypot(to.x - from.x, to.z - from.z);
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
      }
      this.events.push({ kind: 'raidWon', targetType: target.type, lost });
    }
  }

  drainEvents(): GameEvent[] { const e = this.events; this.events = []; return e; }

  serialize(): string { return JSON.stringify(this.s); }
}

export { emptyStock };
