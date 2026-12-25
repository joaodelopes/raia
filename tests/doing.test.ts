import { describe, it, expect } from 'vitest';
import { Game, type Building } from '../src/sim/game';
import { BUILDINGS, type BuildingType } from '../src/sim/data';
import { Front, HEAP, doing, type Doing } from '../src/sim/doing';

const newGame = () => { const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, { slope: () => 0, inBounds: () => true }); Object.assign(g.s.stock, { madeira: 100, pedra: 100, moeda: 60, pao: 60 }); return g; };
const put = (g: Game, type: BuildingType) => { const b = g.build(g.findSpot(type, 60, 0, 500)!) as Building; b.built = 1; b.workers = BUILDINGS[type].workers; g.touch(); return b; };

describe('o que se vê de um edifício', () => {
  it('diz o que lhe falta, quem não tem gente, quem já fez que chegue e quem foi parado', () => {
    const g = newGame(), b = put(g, 'padaria'); g.s.era = 2;
    g.s.stock.pao = 0; g.s.stock.cereal = 0;
    expect(doing(g, b)).toEqual({ as: 'falta', r: 'cereal' });
    g.s.stock.cereal = 50;
    expect(doing(g, b).as).toBe('faz');
    b.workers = 0;
    expect(doing(g, b).as).toBe('gente');
    b.workers = BUILDINGS.padaria.workers; b.paused = true;
    expect(doing(g, b).as).toBe('parado');
    const a = put(g, 'fundicao');
    g.s.stock.canhao = 999;
    expect(doing(g, a).as).toBe('cheio');
  });
  it('obras, casas e edifícios a arder não dizem nada', () => {
    const g = newGame(), b = put(g, 'lenhador'), c = put(g, 'casa');
    expect(doing(g, c).as).toBe('nada');
    b.fire = 5; expect(doing(g, b).as).toBe('nada');
    b.fire = undefined; b.built = 0.5; expect(doing(g, b).as).toBe('nada');
  });
  it('quem está a trabalhar a sério aparece a trabalhar', () => {
    const g = newGame(), b = put(g, 'lenhador');
    g.s.settlers = 12; g.s.stock.madeira = 0;
    for (let t = 0; t < 43; t += 0.25) g.step(0.25);
    expect(b.working).toBe(true); expect(doing(g, b).as).toBe('faz');
  });
});

describe('o monte à porta', () => {
  const on: Doing = { as: 'faz' }, out: Doing = { as: 'falta', r: 'cereal' };
  const wait = (f: Front, d: Doing, s: number) => { for (let t = 0; t < s; t += 0.5) f.step(0.5, d, false); };
  it('cresce uma peça por volta, até seis', () => {
    const f = new Front(out, true);
    expect(f.heap).toBe(0);
    for (let k = 0; k < 9; k++) expect(f.step(1, on, true)).toBe(true);
    expect(f.heap).toBe(HEAP);
  });
  it('uma paragem curta não se nota; uma longa apaga a oficina e leva o monte', () => {
    const f = new Front(on, true);
    expect(f.heap).toBe(3);
    wait(f, out, 4); expect(f.now.as).toBe('faz');
    f.step(0.5, on, false); wait(f, out, 4); expect(f.now.as).toBe('faz');
    wait(f, out, 4); expect(f.now).toEqual(out);
    wait(f, out, 60); expect(f.heap).toBe(0);
    f.step(0.5, on, false); expect(f.now.as).toBe('faz');
  });
  it('quem descansa por já haver que chegue fica com o monte cheio', () => {
    const f = new Front(on, true);
    wait(f, { as: 'cheio' }, 60);
    expect(f.heap).toBe(HEAP);
  });
  it('quem não faz mercadoria não tem monte, e o jogador vê logo que parou', () => {
    const f = new Front(on, false);
    f.step(1, on, true); expect(f.heap).toBe(0);
    f.step(0.5, { as: 'parado' }, false); expect(f.now.as).toBe('parado');
  });
});
