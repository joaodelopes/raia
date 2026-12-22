import { BALANCE, BUILDINGS, BuildingType, RESOURCES, Resource, START_STOCK, Stock, emptyStock } from './data';
import { Rng } from '../noise';

export interface Vec2 { x: number; z: number; }

export interface Building {
  id: number;
  type: BuildingType;
  x: number; z: number; rot: number;
  built: number;          // 0..1 (1 = pronto)
  progress: number;       // progresso do ciclo atual (s)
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
  | { kind: 'hunger' };

/** Consulta ao relevo, injetada pela camada de desenho (e por testes). */
export interface Ground {
  slope(x: number, z: number): number;
  inBounds(x: number, z: number): boolean;
  blocked?(x: number, z: number, r: number): boolean; // muralhas, vila existente…
}

export interface GameState {
  version: 1;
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
}

/** Declive máximo (1 = 45°): os edifícios fazem socalcos; a seara pede encosta mais mansa. */
export const MAX_SLOPE = { building: 0.72, field: 0.5 };

export type PlaceError = 'territory' | 'slope' | 'overlap' | 'cost' | 'bounds' | 'blocked';

/**
 * Simulação pura: não sabe nada de Babylon. Avança com step(dt) a passo fixo,
 * pode ser gravada como JSON e, mais tarde, corrida num Web Worker.
 */
export class Game {
  s: GameState;
  events: GameEvent[] = [];
  private rng: Rng;

  constructor(castle: Vec2, raidSpawn: Vec2, public ground: Ground, state?: GameState) {
    if (state) {
      this.s = state;
    } else {
      this.s = {
        version: 1, time: 0, stock: { ...START_STOCK }, settlers: BALANCE.startSettlers, soldiers: BALANCE.startSoldiers,
        buildings: [], carriers: [], raids: [], threat: 0, raidsSurvived: 0, raidCount: 0, nextId: 1,
        growthTimer: 0, hungerTimer: 0, seed: 20261221, raidSpawn
      };
      this.s.buildings.push({ id: this.s.nextId++, type: 'castelo', x: castle.x, z: castle.z, rot: 0, built: 1, progress: 0, working: false, workers: 0 });
    }
    this.rng = new Rng(this.s.seed + Math.floor(this.s.time));
  }

  get castle(): Building { return this.s.buildings.find(b => b.type === 'castelo')!; }

  // ---------- Território e colocação ----------

  inTerritory(x: number, z: number): boolean {
    return this.s.buildings.some(b => {
      const r = BUILDINGS[b.type].territory;
      return r && b.built >= 1 && (x - b.x) ** 2 + (z - b.z) ** 2 < r * r;
    });
  }

  canPlace(type: BuildingType, x: number, z: number): PlaceError | null {
    const def = BUILDINGS[type];
    if (!this.ground.inBounds(x, z)) return 'bounds';
    if (!this.inTerritory(x, z)) return 'territory';
    if (this.ground.slope(x, z) > MAX_SLOPE[type === 'quinta' ? 'field' : 'building']) return 'slope';
    if (this.ground.blocked?.(x, z, def.footprint)) return 'blocked';
    for (const b of this.s.buildings) {
      const r = def.footprint + BUILDINGS[b.type].footprint + 3;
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
    const b: Building = { id: this.s.nextId++, type, x, z, rot, built: 0, progress: 0, working: false, workers: 0 };
    this.s.buildings.push(b);
    // Os materiais saem do castelo às costas de um colono.
    this.dispatch(this.castle, b, undefined, 0);
    return b;
  }

  demolish(id: number) {
    const b = this.s.buildings.find(q => q.id === id);
    if (!b || b.type === 'castelo') return;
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
    for (const b of this.s.buildings) {
      const def = BUILDINGS[b.type];
      if (b.built < 1 || !def.cycle || b.workers < def.workers) continue;
      if (!b.working) {
        if (def.recruits && this.idle <= 0) continue; // um soldado é um colono armado
        if (def.inputs && !this.affordable(def.inputs)) continue;
        if (def.inputs) {
          for (const r of Object.keys(def.inputs) as Resource[]) this.s.stock[r] -= def.inputs[r]!;
          this.dispatch(this.castle, b, undefined, 0, true);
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
        if (def.outputs) for (const r of Object.keys(def.outputs) as Resource[]) this.dispatch(b, this.castle, r, def.outputs[r]!);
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
    if (s.growthTimer >= BALANCE.growthEvery) {
      s.growthTimer = 0;
      if (s.settlers + s.soldiers < this.housing && s.stock.pao > 0) s.settlers++;
    }
  }

  private stepThreat(dt: number) {
    const s = this.s;
    if (s.time < BALANCE.firstRaidGrace) return;
    s.threat += (dt / 60) * (BALANCE.threatPerMinute + BALANCE.threatPerWealth * this.wealth);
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
    let target = this.castle, best = Infinity;
    for (const b of s.buildings) {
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
      const target = s.buildings.find(b => b.id === r.targetId) ?? this.castle;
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
    const walls = target.type === 'castelo' ? BUILDINGS.castelo.defence! : 0;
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
      if (target.type === 'castelo') {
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
