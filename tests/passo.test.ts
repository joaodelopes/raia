import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { START_STOCK } from '../src/sim/data';
import { GuideLine } from '../src/sim/guide';
import { advise } from '../src/sim/advice';
import { nextStep, stepOf } from '../src/sim/todo';
import { hasText } from '../src/i18n';
import { MARVAO } from '../src/sim/castile';
import { around } from './bot';

const town = (extra = {}) => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: () => 0, inBounds: () => true, start: { settlers: 6, soldiers: 0, stock: { ...START_STOCK, madeira: 200, pedra: 200, pao: 200, moeda: 200 } }, ...extra });
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const put = (g: Game, type: 'lenhador' | 'pedreira' | 'quartel' | 'casa' | 'padaria') => g.build(g.findSpot(type, 0, 0, 300)!);

describe('o passo seguinte de um objetivo', () => {
  it('diz o que falta construir, e só espera quando está tudo em obra', () => {
    const g = town(), goal = { id: 'x', tasks: [{ kind: 'build', type: 'lenhador', n: 1 }, { kind: 'build', type: 'pedreira', n: 1 }] as const } as never;
    expect(nextStep(g, goal)).toMatchObject({ say: 'build', type: 'lenhador', fix: { kind: 'build', type: 'lenhador' } });
    put(g, 'lenhador');
    expect(nextStep(g, goal)).toMatchObject({ say: 'build', type: 'pedreira' });
    put(g, 'pedreira');
    // Já está mandado fazer: não se propõe outro igual.
    expect(nextStep(g, goal)).toMatchObject({ say: 'building', type: 'lenhador', busy: true, fix: { kind: 'look' } });
    run(g, 40);
    expect(nextStep(g, goal)).toBeNull();
  });
  it('soldados: primeiro o quartel, depois a obra, depois o treino', () => {
    const g = town(), task = { kind: 'soldiers', n: 5 } as const;
    expect(stepOf(g, task)).toMatchObject({ say: 'build', type: 'quartel' });
    put(g, 'quartel');
    expect(stepOf(g, task)).toMatchObject({ say: 'building', type: 'quartel', busy: true });
    run(g, 45);
    expect(stepOf(g, task)).toMatchObject({ say: 'training', busy: true });
  });
  it('colonos: uma casa se estiver tudo cheio, e esperar se houver lugar', () => {
    const g = town(), task = { kind: 'settlers', n: 30 } as const;
    expect(stepOf(g, task)).toMatchObject({ say: 'coming', busy: true });
    g.s.settlers = g.housing;
    expect(stepOf(g, task)).toMatchObject({ say: 'build', type: 'casa' });
    put(g, 'casa');
    expect(stepOf(g, task)).toMatchObject({ say: 'building', type: 'casa' });
  });
  it('muralha: fazê-la, esperar pela obra e, se ficou aberta, fechá-la', () => {
    const g = town(), task = { kind: 'walled', n: 1 } as const;
    expect(stepOf(g, task)).toMatchObject({ say: 'wall', fix: { kind: 'wall' } });
    g.walls.add(g.walls.plan([-12, -12], [12, -12]).cells);
    expect(stepOf(g, task)).toMatchObject({ say: 'walling', busy: true });
    run(g, 60);
    expect(stepOf(g, task)).toMatchObject({ say: 'wallClose', fix: { kind: 'wall' } });
  });
  it('todos os passos têm texto', () => {
    for (const k of ['build', 'building', 'coming', 'training', 'wall', 'wallClose', 'walling', 'trip', 'away', 'aging', 'take', 'befriend', 'help']) expect(hasText('nx_' + k)).toBe(true);
  });
});

describe('guia: por qualquer ordem', () => {
  it('quem escolhe primeiro a padaria não é mandado largá-la', () => {
    const g = town(), line = new GuideLine(g, 3);
    expect(line.wants?.type).toBe('quinta');
    line.hand = 'padaria';
    expect(line.wants?.type).toBe('padaria');
    line.hand = 'casa'; // o passo não pede casas
    expect(line.wants?.type).toBe('quinta');
  });
});

describe('cerco', () => {
  /** A vila cercada por `foe` homens, com `men` soldados cá dentro. */
  const besieged = (men: number, foe: number) => {
    const g = town({ raia: around(MARVAO, { x: 2741, z: -513 }) });
    g.s.soldiers = men;
    const real = g.war;
    Object.defineProperty(real, 'camp', { value: { strength: foe, siege: { on: true, left: 100 } } });
    Object.defineProperty(real, 'besieged', { value: true });
    Object.defineProperty(real, 'storms', { value: () => true });
    Object.defineProperty(real, 'sortieError', { value: () => null });
    Object.defineProperty(real, 'wallLeft', { value: Infinity });
    return g;
  };
  it('não se propõe uma surtida que se perde', () => {
    const g = besieged(4, 20);
    expect(g.war.sortieOdds).toBeLessThan(0.5);
    const a = advise(g).find(q => q.id === 'siege')!;
    expect(a.why).toBe('siegeStrong');
    expect([a.fix, a.also].some(f => f?.kind === 'sortie')).toBe(false);
  });
  it('mas propõe-se quando a tropa chega para ganhar', () => {
    const a = advise(besieged(40, 6)).find(q => q.id === 'siege')!;
    expect([a.fix, a.also].some(f => f?.kind === 'sortie')).toBe(true);
  });
});
