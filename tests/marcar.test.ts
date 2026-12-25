import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { BUILDINGS } from '../src/sim/data';
import { stuck } from '../src/sim/advice';

const newGame = () => new Game({ x: 0, z: 0 }, { x: 900, z: 0 }, { slope: () => 0, inBounds: () => true });
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
/** Marca um destes no sítio que o jogo sugere. */
const plan = (g: Game, type: 'casa' | 'igreja' | 'lenhador' | 'pedreira') => { const l = g.findSpot(type, 60, 0, 400)!, b = g.plan(type, l); if (typeof b === 'string') throw new Error(b); return b; };

describe('marcar uma obra sem ter materiais', () => {
  it('fica à espera, não gasta nada, e começa sozinha quando os há', () => {
    const g = newGame(); g.s.stock.madeira = 2; g.s.stock.pedra = 0;
    const b = plan(g, 'casa');
    expect(b.waits).toBe(true); expect(g.s.stock.madeira).toBe(2); expect(g.lacks(b)).toEqual(['madeira', 'pedra']);
    run(g, 30); expect(b.built).toBe(0);
    g.s.stock.madeira = 5; g.s.stock.pedra = 4; run(g, 0.5);
    expect(b.waits).toBeUndefined(); expect(g.s.stock.madeira).toBe(5 - BUILDINGS.casa.cost.madeira!); expect(g.drainEvents().some(e => e.kind === 'begun')).toBe(true);
    run(g, 120); expect(b.built).toBe(1);
  });
  it('com materiais é como construir', () => { const g = newGame(), b = plan(g, 'casa'); expect(b.waits).toBeUndefined(); });
  it('uma obra cara não empata as mais baratas', () => {
    const g = newGame(); g.s.stock.madeira = 3; g.s.stock.pedra = 2;
    g.s.stock.pedra = 0; const big = plan(g, 'igreja'), small = plan(g, 'casa'); expect(small.waits).toBe(true);
    g.s.stock.pedra = 2; run(g, 0.5);
    expect(big.waits).toBe(true); expect(small.waits).toBeUndefined();
  });
  it('desfazer e demolir não devolvem o que não se pagou', () => {
    const g = newGame(); g.s.stock.madeira = 0; plan(g, 'casa'); const n = g.s.buildings.length;
    g.history.undo(); expect(g.s.buildings.length).toBe(n - 1); expect(g.s.stock.madeira).toBe(0);
    const b = plan(g, 'casa'); g.demolish(b.id); expect(g.s.stock.madeira).toBe(0); expect(g.s.stock.pedra).toBe(16);
  });
  it('sobrevive a gravar e a abrir, e diz o que lhe falta mesmo quando tudo espera por tudo', () => {
    const g = newGame(); g.s.stock.madeira = 0; plan(g, 'lenhador'); const b = plan(g, 'pedreira');
    expect(stuck(g, b)!.why).toBe('waits');
    const o = new Game({ x: 0, z: 0 }, { x: 900, z: 0 }, { slope: () => 0, inBounds: () => true }, JSON.parse(g.serialize()));
    expect(o.s.buildings.filter(q => q.waits).length).toBe(2);
  });
});
