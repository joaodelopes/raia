import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { BUILDINGS, type BuildingType, type Resource } from '../src/sim/data';
import { GOALS, taskProgress } from '../src/sim/goals';
import type { Cell } from '../src/sim/grid';

const newGame = () => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: () => 0, inBounds: () => true });
/** Muralha em retângulo, com dois arrastos. */
const box = (g: Game, a: Cell, b: Cell) => { for (const p of [g.walls.plan(a, b), g.walls.plan(b, a)]) { expect(p.ok).toBe(true); g.walls.add(p.cells); } };
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };

describe('partidas inteiras', () => {
  // Três maneiras de ganhar, cada uma jogada do princípio ao fim por quem só segue os objetivos.
  it.each(['guerra', 'comercio', 'diplomacia'] as const)('uma partida pelo caminho: %s', path => {
    const g = newGame(), T = g.trade;
    const put = (type: BuildingType) => {
      if (g.canPlace(type, 0, 0) === null && BUILDINGS[type].stages) return !!g.place(type, 0, 0);
      const p = g.findSpot(type, 60, 0, 500);
      return !!p && typeof g.build(p) !== 'string';
    };
    const log: string[] = [];
    let last = -1;
    while (!g.s.won && g.s.time < 3 * 3600) {
      run(g, 5);
      if (g.s.goal !== last) { last = g.s.goal; log.push(`${GOALS[last]?.id ?? 'fim'} ${(g.s.time / 60).toFixed(0)}min`); }
      const goal = GOALS[g.s.goal];
      if (!goal) break;
      const tasks = [...goal.tasks, ...(goal.paths?.find(p => p.id === path)?.tasks ?? [])], open = (k: string) => tasks.some(t => t.kind === k && taskProgress(t, g) < t.n);
      if (open('trips') || (goal.paths && path !== 'guerra')) T.send(T.s.trips.some(q => q.deal === 'cortica') ? 'pao' : 'cortica');
      if (path === 'diplomacia') T.help();
      if (path === 'diplomacia' && goal.paths && g.s.stock.pao > 25) T.gift();
      if (path !== 'guerra') for (const b of g.s.buildings) if (b.type === 'quartel') b.paused = g.s.soldiers >= 8;
      if (path !== 'guerra' && goal.paths && g.s.stock.moeda > 120) T.makeTruce();
      if (g.s.buildings.some(b => b.built < 1)) continue;
      const need = tasks.find(t => t.kind === 'build' && taskProgress(t, g) < t.n);
      if (need?.kind === 'build') {
        const cost = BUILDINGS[need.type].cost;
        const lack = (Object.keys(cost) as Resource[]).find(r => g.s.stock[r] < cost[r]!);
        if (!lack) put(need.type);
        else if (lack === 'pedra' && g.count('pedreira') < 3 && g.idle > 0) put('pedreira');
        else if (lack === 'madeira' && g.count('lenhador') < 2 && g.idle > 0) put('lenhador');
      } else if (open('walled')) {
        if (g.walls.at.size) continue;
        const l = g.s.buildings.filter(b => b.lot).map(b => b.lot!), I = l.map(q => q[0]), J = l.map(q => q[1]);
        box(g, [Math.min(...I) - 5, Math.min(...J) - 5], [Math.max(...I) + 5, Math.max(...J) + 5]);
      } else if (path === 'comercio' && goal.paths && g.idle > 1 && g.count('mercado') < 2) put(g.count('corticeiro') < 2 ? 'corticeiro' : 'mercado');
      else if (g.s.settlers + g.s.soldiers >= g.housing) put('casa');
      else if (open('soldiers') && g.s.soldiers >= g.garrison) put('quartel');
    }
    console.log(path, log.join(' · '), `amizade ${T.s.friend} récuas ${T.s.done} incursões ${g.s.raidsSurvived}/${g.s.raidCount}`);
    expect(g.s.won).toBe(true);
    expect(g.s.path).toBe(path);
    expect(g.s.time).toBeLessThan(100 * 60);
    expect(g.s.time).toBeGreaterThan(20 * 60);
  });
});
