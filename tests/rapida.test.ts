import { describe, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { MARVAO, RAIA } from '../src/sim/castile';
import { QUICK } from '../src/sim/quick';
import { START_STOCK } from '../src/sim/data';
import { advise } from '../src/sim/advice';
import { resumes } from '../src/game/going';
import { around, playthrough, summary } from './bot';

const hall = { x: 2741, z: -513 }, land = { slope: () => 0, inBounds: () => true, raia: around(MARVAO, hall) };
const quick = (level?: 'facil' | 'dificil') => new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, { ...land, peril: true, happenings: true, land: 'marvao', level, eras: QUICK.eras, goals: QUICK.goals, growth: QUICK.growth, start: QUICK.start });

describe('partida rápida', () => {
  it.each((['guerra', 'comercio', 'diplomacia'] as const).flatMap(path => ([undefined, 'facil', 'dificil'] as const).map(level => ({ path, level }))))('ganha-se em pouco tempo: $path, $level', ({ path, level }) => {
    const g = quick(level), { log } = playthrough(g, path, 3600);
    console.log('rapida', path, level, log.join(' · '), '|', summary(g));
    expect(g.s.won).toBe(true);
    expect(g.s.path).toBe(path);
    expect(g.s.time).toBeLessThan(25 * 60);
    expect(g.s.time).toBeGreaterThan(12 * 60);
  }, 30000);
  it('guarda-se e abre-se a meio sem perder o objetivo', () => {
    const g = quick();
    g.s.goal = 3;
    const h = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, g.ground, JSON.parse(g.serialize()));
    expect(h.s.goal).toBe(3);
    expect(h.goals).toBe(QUICK.goals);
  });
  it('o botão Jogar continua-a', () => { expect(resumes(['solo', 'rapida'], 'rapida')).toBe('rapida'); });
});

describe('de uma vila de Castela para a seguinte', () => {
  /** Século XVII, com a primeira vila acabada de tomar por `men` homens e `guns` canhões. */
  const taken = (men: number, guns: number) => {
    const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, { ...land, eras: { from: 2, to: 2 }, start: { settlers: 10, soldiers: 60, stock: { ...START_STOCK, pao: 400, canhao: guns } } }), C = g.castile!;
    C.s.moveIn = 1e6;
    const v = C.sites.villages[0], p = C.post(C.tower(v.lane).id);
    Object.assign(p, { side: 'nossa', men: 8, up: 1 });
    expect(C.send(v.id, men)).toBeNull();
    const before = C.s.posts.filter(q => q.town && q.id !== v.id).map(q => q.men);
    run(g, 600, () => C.post(v.id).side === 'nossa');
    expect(C.post(v.id).side).toBe('nossa');
    return { g, C, v, before };
  };
  const run = (g: Game, seconds: number, stop: () => boolean) => { for (let t = 0; t < seconds && !stop(); t += 0.25) { g.s.threat = 0; g.step(0.25); } };

  it('quem a tomou espera ordens, e as outras ficam com menos gente', () => {
    const { g, C, before } = taken(30, 4), b = C.ready!;
    expect(b.wait).toBeGreaterThan(0);
    expect(b.guns).toBe(4);
    expect(C.s.posts.filter(q => q.town && q.side === 'deles').every((q, k) => q.men < before[k])).toBe(true);
    expect(advise(g)[0]).toMatchObject({ id: 'press', fix: { kind: 'press' } });
    expect(C.onward).toHaveLength(2);
  });
  it('seguindo de umas para as outras, a guerra acaba sem se voltar a casa', () => {
    const { g, C } = taken(40, 4), from = g.s.time;
    while (C.ready) { expect(C.press(C.onward[0].id)).toBe(true); expect(C.ready).toBeUndefined(); run(g, 600, () => !!C.ready || !C.s.bands.some(b => b.ours && !b.back)); }
    run(g, 5, () => false);
    expect(C.s.over).toBe(true);
    expect(g.s.won).toBe(true);
    expect(g.s.time - from).toBeLessThan(6 * 60);
  });
  it('sem ordens, voltam para casa com os canhões e ninguém se perde', () => {
    const { g, C } = taken(30, 4), all = g.s.soldiers + C.away;
    run(g, RAIA.halt - 5, () => false);
    expect(C.ready).toBeDefined();
    run(g, 10, () => false);
    expect(C.ready).toBeUndefined();
    expect(C.press(C.sites.villages[1].id)).toBe(false);
    run(g, 600, () => !C.s.bands.some(b => b.ours));
    expect(g.s.stock.canhao).toBe(4);
    expect(g.s.soldiers + C.away).toBe(all);
  });
  it('a ordem que falta dar fica na gravação', () => {
    const { g } = taken(30, 4), h = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, g.ground, JSON.parse(g.serialize()));
    expect(h.castile!.ready?.wait).toBe(g.castile!.ready!.wait);
    expect(h.castile!.press(h.castile!.onward[0].id)).toBe(true);
  });
});
