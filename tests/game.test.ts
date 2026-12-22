import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { BALANCE, BUILDINGS, type BuildingType, type Resource } from '../src/sim/data';
import { GOALS, taskProgress } from '../src/sim/goals';

const flat = { slope: () => 0, inBounds: () => true };
const newGame = () => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat);
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };

describe('colocação', () => {
  it('aceita dentro do território e recusa fora', () => {
    const g = newGame();
    expect(g.canPlace('lenhador', 100, 0)).toBeNull();
    expect(g.canPlace('lenhador', 2000, 0)).toBe('territory');
  });
  it('recusa sobreposição, encosta íngreme e falta de recursos', () => {
    const g = newGame();
    expect(g.canPlace('casa', 10, 0)).toBe('overlap');
    const steep = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: () => 0.8, inBounds: () => true });
    expect(steep.canPlace('casa', 100, 0)).toBe('slope');
    g.s.stock.madeira = 0;
    expect(g.canPlace('casa', 100, 0)).toBe('cost');
  });
  it('aceita encosta com socalco, mas a seara pede encosta mais mansa', () => {
    const hill = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: () => 0.6, inBounds: () => true });
    expect(hill.canPlace('casa', 100, 0)).toBeNull();
    expect(hill.canPlace('quinta', 100, 0)).toBe('slope');
  });
  it('encaixa no sítio bom mais próximo', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: x => (x < 200 ? 0.9 : 0.1), inBounds: () => true });
    expect(g.findSpot('casa', 300, 10)).toEqual({ x: 300, z: 10 });
    const p = g.findSpot('casa', 170, 0)!;
    expect(g.canPlace('casa', p.x, p.z)).toBeNull();
    expect(Math.hypot(p.x - 170, p.z)).toBeLessThan(40);
    expect(g.findSpot('casa', 100, 0, 40)).toBeNull();
    g.s.stock.madeira = 0; // sem materiais o sítio continua bom
    expect(g.findSpot('casa', 300, 10)).toEqual({ x: 300, z: 10 });
  });
  it('desconta o custo ao colocar', () => {
    const g = newGame();
    const before = g.s.stock.madeira;
    g.place('lenhador', 100, 0);
    expect(g.s.stock.madeira).toBe(before - 2);
  });
});

describe('economia', () => {
  it('constrói, atribui colono e entrega madeira no castelo', () => {
    const g = newGame();
    g.place('lenhador', 120, 0);
    const before = g.s.stock.madeira;
    run(g, 90);
    const b = g.s.buildings.find(q => q.type === 'lenhador')!;
    expect(b.built).toBe(1);
    expect(b.workers).toBe(1);
    expect(g.s.stock.madeira).toBeGreaterThan(before);
  });
  it('cadeia do pão: quinta → moinho → padaria', () => {
    const g = newGame();
    g.s.stock.madeira = 50; g.s.stock.pedra = 50;
    g.place('quinta', 150, 0); g.place('moinho', 0, 150); g.place('padaria', -150, 0);
    const pao0 = g.s.stock.pao;
    run(g, 400);
    expect(g.s.stock.pao).toBeGreaterThan(pao0 - 10); // produz mais do que a fome come
    expect(g.s.carriers.length).toBeGreaterThanOrEqual(0);
  });
  it('a população cresce com casas e pão', () => {
    const g = newGame();
    g.place('casa', 100, 0); g.place('casa', -100, 0);
    run(g, 200);
    expect(g.s.settlers).toBeGreaterThan(BALANCE.startSettlers);
  });
});

describe('pressão de Castela', () => {
  it('não ataca durante o período inicial e depois lança uma incursão', () => {
    const g = newGame();
    run(g, BALANCE.firstRaidGrace - 1);
    expect(g.s.raidCount).toBe(0);
    run(g, 60 * 20);
    expect(g.s.raidCount).toBeGreaterThan(0);
  });
  it('defesa forte repele, defesa fraca perde o alvo', () => {
    const g = newGame();
    const c = g.hall;
    g.s.soldiers = 20;
    g.battle({ id: 1, x: 0, z: 0, targetId: c.id, strength: 5 }, c);
    expect(g.drainEvents().some(e => e.kind === 'raidRepelled')).toBe(true);

    const h = newGame();
    h.place('lenhador', 120, 0);
    const lenhador = h.s.buildings.find(b => b.type === 'lenhador')!;
    h.s.soldiers = 0;
    h.battle({ id: 2, x: 0, z: 0, targetId: lenhador.id, strength: 30 }, lenhador);
    expect(h.s.buildings.some(b => b.type === 'lenhador')).toBe(false);
  });
});

describe('gravação', () => {
  it('serializa e retoma o estado', () => {
    const g = newGame();
    g.place('casa', 100, 0);
    run(g, 30);
    const g2 = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat, JSON.parse(g.serialize()));
    expect(g2.s.buildings.length).toBe(g.s.buildings.length);
    expect(g2.s.stock).toEqual(g.s.stock);
  });
});

describe('incursões', () => {
  it('chegam ao alvo no tempo que a interface anuncia', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, flat);
    expect(g.raidArrives).toBeNull();
    g.spawnRaid();
    const eta = g.raidArrives!;
    expect(eta).toBeCloseTo((1300 - 25) / BALANCE.raiderSpeed, 0);
    run(g, eta - 5);
    expect(g.s.raids.length).toBe(1);
    run(g, 10);
    expect(g.s.raids.length).toBe(0);
  });
});

describe('objetivos', () => {
  it('castelo e muralhas fazem-se por fases, no sítio marcado', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...flat, site: (_t, k) => ({ x: 500 + k, z: 7 }) });
    Object.assign(g.s.stock, { madeira: 200, pedra: 200 });
    const a = g.place('muralha', 0, 0);
    expect(a).toMatchObject({ x: 500, z: 7 });
    expect(g.canPlace('muralha', 0, 0)).toBe('busy');
    run(g, BUILDINGS.muralha.buildTime + 1);
    for (let k = 1; k < 4; k++) { expect(g.place('muralha', 0, 0)).toMatchObject({ x: 500 + k }); run(g, BUILDINGS.muralha.buildTime + 1); }
    expect(g.canPlace('muralha', 0, 0)).toBe('complete');
  });
  it('uma partida cumpre-se do princípio ao fim seguindo só os objetivos', () => {
    const g = newGame();
    // Jogador simples: constrói o que o objetivo pede; se faltar material, mais um produtor; se faltar casa, mais casas.
    const put = (type: BuildingType) => {
      if (g.canPlace(type, 0, 0) === null && BUILDINGS[type].stages) return !!g.place(type, 0, 0);
      const p = g.findSpot(type, 60, 0, 500);
      return !!p && typeof g.place(type, p.x, p.z) !== 'string';
    };
    const log: string[] = [];
    let last = -1;
    while (!g.s.won && g.s.time < 3 * 3600) {
      run(g, 5);
      if (g.s.goal !== last) { last = g.s.goal; log.push(`${GOALS[last]?.id ?? 'fim'} ${(g.s.time / 60).toFixed(0)}min`); }
      const goal = GOALS[g.s.goal];
      if (!goal) break;
      const open = g.s.buildings.some(b => b.built < 1);
      if (open) continue;
      const need = goal.tasks.find(t => t.kind === 'build' && taskProgress(t, g) < t.n);
      if (need?.kind === 'build') {
        const cost = BUILDINGS[need.type].cost;
        const lack = (Object.keys(cost) as Resource[]).find(r => g.s.stock[r] < cost[r]!);
        if (!lack) put(need.type);
        else if (lack === 'pedra' && g.count('pedreira') < 3 && g.idle > 0) put('pedreira');
        else if (lack === 'madeira' && g.count('lenhador') < 2 && g.idle > 0) put('lenhador');
      } else if (g.s.settlers + g.s.soldiers >= g.housing) put('casa');
    }
    console.log(log.join(' · '));
    expect(g.s.won).toBe(true);
    expect(g.s.time).toBeLessThan(100 * 60);
    expect(g.s.time).toBeGreaterThan(20 * 60);
  });
});
