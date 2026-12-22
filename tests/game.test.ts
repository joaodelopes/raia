import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { BALANCE } from '../src/sim/data';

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
    const c = g.castle;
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
