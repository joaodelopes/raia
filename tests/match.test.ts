import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { BUILDINGS, type BuildingType, type Resource } from '../src/sim/data';
import { GOALS, taskProgress } from '../src/sim/goals';
import { MARVAO, RAIA } from '../src/sim/castile';
import type { Cell } from '../src/sim/grid';

/** A raia de Marvão à volta de uma Câmara no ponto (0, 0). */
const near = <T extends { x: number; z: number }>(l: T[]) => l.map(p => ({ ...p, x: p.x - 2741, z: p.z + 513 }));
const newGame = () => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: () => 0, inBounds: () => true, eras: { from: 0, to: 2 }, raia: { posts: near(MARVAO.posts), villages: near(MARVAO.villages) } });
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
    const log: string[] = [], seen: string[] = [];
    let last = -1;
    while (!g.s.won && g.s.time < 2 * 3600) {
      run(g, 5);
      for (const e of g.drainEvents()) if (/^(raid(Inc|Rep|Won)|siege|storm|sortie|post|town|breach|gunLost|era)/.test(e.kind)) seen.push(`${(g.s.time / 60).toFixed(0)}:${e.kind}${'strength' in e ? e.strength : ''}${'post' in e ? '=' + e.post + e.men : ''}`);
      if (g.s.goal !== last) { last = g.s.goal; log.push(`${GOALS[last]?.id ?? 'fim'} ${(g.s.time / 60).toFixed(0)}min`); }
      const goal = GOALS[g.s.goal];
      if (!goal) break;
      const tasks = [...goal.tasks, ...(goal.paths?.find(p => p.id === path)?.tasks ?? [])], open = (k: string) => tasks.some(t => t.kind === k && taskProgress(t, g) < t.n);
      if (open('trips') || (goal.paths && path !== 'guerra')) T.send(T.s.trips.some(q => q.deal === 'cortica') ? 'pao' : 'cortica');
      if (path === 'diplomacia') T.help();
      if (path === 'diplomacia' && goal.paths && g.s.stock.pao > 25) T.gift();
      if (path !== 'guerra' && !open('soldiers')) for (const b of g.s.buildings) if (b.type === 'quartel') b.paused = g.s.soldiers >= 8;
      if (path !== 'guerra' && goal.paths && g.s.stock.moeda > 120) T.makeTruce();
      // Atalaias: ocupa as que os objetivos pedem, com homens que cheguem para as tomar.
      if (open('era')) g.advance();
      // Uma vila de Castela: primeiro a atalaia de fora desse caminho, depois a tropa com os canhões.
      if (open('villages')) {
        const C = g.castile!, far = MARVAO.posts.filter(p => p.far).sort((a, b) => Number(C.post(b.id).side === 'nossa') - Number(C.post(a.id).side === 'nossa') || C.post(a.id).men - C.post(b.id).men)[0], v = MARVAO.villages.find(q => q.lane === far.lane)!.id;
        if (C.post(far.id).side !== 'nossa') { const men = C.post(far.id).side === 'livre' ? 2 : Math.ceil((C.defence(C.post(far.id)) * 1.3) / C.force(1)); if (g.s.soldiers >= men + 2) C.send(far.id, men); }
        else if (g.s.stock.canhao >= 2 && C.odds(g.s.soldiers - 2, v) >= 0.9) C.send(v, g.s.soldiers - 2);
        if (g.s.soldiers >= g.garrison - 1 && g.count('quartel', false) < 3 && g.count('fundicao', false)) put('quartel');
      }
      if (open('posts')) {
        const C = g.castile!, id = MARVAO.posts.map(p => p.id).filter(i => C.post(i).side !== 'nossa').sort((a, b) => C.post(a).men - C.post(b).men)[0];
        const men = C.post(id).side === 'livre' ? 2 : Math.ceil((C.defence(C.post(id)) * 1.3) / RAIA.force);
        if (g.s.soldiers >= men + 1) C.send(id, men);
      }
      if (g.war.camp && g.war.sortieOdds > 0.8) g.war.sortie();
      if (g.s.buildings.some(b => b.built < 1)) continue;
      const need = tasks.find(t => t.kind === 'build' && taskProgress(t, g) < t.n);
      if (need?.kind === 'build') {
        const cost = BUILDINGS[need.type].cost;
        const lack = (Object.keys(cost) as Resource[]).find(r => g.s.stock[r] < cost[r]!);
        if (!lack) put(need.type);
        else if (lack === 'pedra' && g.count('pedreira') < 3 && g.idle > 0) put('pedreira');
        else if (lack === 'madeira' && g.count('lenhador') < 2 && g.idle > 0) put('lenhador');
      } else if ((open('guns') || open('villages')) && !g.count('fundicao', false)) { if (!put('fundicao') && g.s.stock.madeira < 6 && g.count('lenhador') < 3) put('lenhador'); } else if (open('walled')) {
        if (g.walls.at.size) continue;
        const l = g.s.buildings.filter(b => b.lot).map(b => b.lot!), I = l.map(q => q[0]), J = l.map(q => q[1]);
        box(g, [Math.min(...I) - 5, Math.min(...J) - 5], [Math.max(...I) + 5, Math.max(...J) + 5]);
      } else if (path === 'comercio' && goal.paths && g.idle > 1 && g.count('mercado') < 2) put(g.count('corticeiro') < 2 ? 'corticeiro' : 'mercado');
      else if (g.s.settlers + g.s.soldiers >= g.housing) put('casa');
      else if (open('soldiers') && g.s.soldiers >= g.garrison) put('quartel');
    }
    console.log(path, log.join(' · '), `amizade ${T.s.friend} récuas ${T.s.done} incursões ${g.s.raidsSurvived}/${g.s.raidCount}`, g.s.castile!.villages.map(v => v.size).join('/'), g.s.castile!.posts.map(p => `${p.id}:${p.side}${p.men}`).join(' '), `cercos ${g.s.castile!.sieges}`);
    if (process.env.VER) console.log(seen.join(' '), JSON.stringify(g.s.stock), g.s.settlers, g.s.soldiers, g.housing, g.s.buildings.map(b => b.type + (b.built < 1 ? '?' : '') + b.workers).join(' '), g.walls.inner.size, g.findSpot('baluarte', 60, 0, 500)?.i, g.s.wallQueue.length);
    expect(g.s.won).toBe(true);
    expect(g.s.path).toBe(path);
    expect(g.s.era).toBe(2);
    expect(g.s.time).toBeLessThan(110 * 60);
    expect(g.s.time).toBeGreaterThan(40 * 60);
  });
});
