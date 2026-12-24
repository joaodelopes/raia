import { describe, expect, it } from 'vitest';
import { heads } from '../src/sim/bands';
import type { BuildingType } from '../src/sim/data';
import { Game, type Building } from '../src/sim/game';
import { MEAL } from '../src/sim/meals';

type G = ConstructorParameters<typeof Game>[2];
const land: G = { slope: () => 0, inBounds: () => true };
const newGame = (state?: string) => { const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, land, state && JSON.parse(state)); if (!state) Object.assign(g.s.stock, { madeira: 300, pedra: 300, pao: 200, moeda: 200 }); return g; };
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const ready = (g: Game, type: BuildingType): Building => { const b = g.build(g.findSpot(type, 60, 0, 500)!); if (typeof b === 'string') throw new Error(`${type}: ${b}`); b.built = 1; g.touch(); return b; };

describe('merenda das oficinas', () => {
  const made = (treats: number) => {
    const g = newGame(); ready(g, 'pedreira'); g.s.stock.petiscos = treats; g.s.trade.truce = 1e9;
    run(g, 5); g.s.stock.pedra = 0; run(g, 240);
    return { n: g.s.stock.pedra, g };
  };
  it('havendo petiscos, as oficinas comem e trabalham mais depressa, sem ninguém mandar', () => {
    const none = made(0), treat = made(20);
    expect(treat.n / none.n).toBeGreaterThan(MEAL.pace - 0.25);
    expect(treat.g.s.stock.petiscos).toBe(17); // uma merenda a cada minuto e meio
  });
  it('só merenda quem tem oficina, e quem faz os petiscos não os come', () => {
    const g = newGame(), l = (['fonte', 'casa', 'quartel', 'torre', 'queijaria', 'padaria'] as const).map(t => ready(g, t));
    expect(l.map(b => g.meals.serves(b))).toEqual([false, false, false, false, false, true]);
  });
});

describe('prestígio', () => {
  it('o segundo igual conta metade, e o que ardeu não conta', () => {
    const g = newGame(), a = ready(g, 'fonte');
    expect(g.pride.value).toBe(4); expect(g.pride.next('fonte')).toBe(2);
    ready(g, 'fonte'); expect(g.pride.value).toBe(6);
    a.hurt = 0.9; expect(g.pride.value).toBeLessThan(6);
  });
});

describe('tropa fora da vila', () => {
  const troop = () => { const g = newGame(); ready(g, 'quartel').paused = true; g.s.soldiers = 12; g.s.corps = { besta: 4, cavalo: 2 }; g.s.trade.truce = 1e9; return g; };
  /** Uma incursão a este sítio. */
  const foe = (g: Game, x: number, strength: number) => { g.s.trade.truce = 0; g.war.spawn(); const r = g.s.raids[g.s.raids.length - 1]; Object.assign(r, { strength, x, z: 0, path: undefined }); return r; };
  it('quem espera longe não guarda a vila, e quem volta junta-se à guarnição', () => {
    const g = troop(); expect(g.bands.setStand('lanca', { x: 260, z: 60 })).toBe(null);
    const [c] = g.bands.list;
    expect(g.s.soldiers).toBe(6); expect(heads(c.men)).toBe(6); expect(g.ranks).toBe(12);
    run(g, 60); expect(Math.hypot(c.x - 260, c.z - 60)).toBeLessThan(5);
    const h = newGame(g.serialize()); expect(h.ranks).toBe(12); expect(h.bands.list.length).toBe(1);
    g.bands.callBack('lanca'); run(g, 60);
    expect(g.s.soldiers).toBe(12); expect(g.bands.list).toHaveLength(0); expect(g.bands.standOf('lanca')).toBeUndefined(); expect(g.corps).toEqual({ lanca: 6, besta: 4, cavalo: 2 });
  });
  it('um tipo vai atacar e volta; os outros ficam a guardar a vila', () => {
    const g = troop(); expect(g.bands.charge('cavalo')).toBe('none');
    const r = foe(g, 500, 1);
    expect(g.bands.charge('cavalo', r.id)).toBe(null);
    expect(g.s.soldiers).toBe(10); expect(g.bands.list[0]).toMatchObject({ men: { lanca: 0, besta: 0, cavalo: 2 }, orders: { mode: 'attack', raid: r.id } });
    expect(g.bands.charge('cavalo')).toBe(null); // já lá vão: podem mudar de alvo
    run(g, 140);
    expect(g.s.raids.includes(r)).toBe(false); expect(g.bands.list).toHaveLength(0); expect(g.s.soldiers).toBe(12);
  });
  it('quem tinha um posto longe da vila ataca e volta ao posto', () => {
    const g = troop(); g.bands.setStand('besta', { x: 260, z: 60 }); run(g, 60);
    const r = foe(g, 600, 1); g.s.raids = [r]; expect(g.bands.charge('besta', r.id)).toBe(null);
    for (let t = 0; t < 200 && g.s.raids.includes(r); t += 0.25) g.step(0.25);
    run(g, 60); const [c] = g.bands.list;
    expect(c).toMatchObject({ stand: 'besta', orders: { mode: 'hold' } }); expect(Math.hypot(c.x - 260, c.z - 60)).toBeLessThan(8);
  });
  it('atacam todos, e voltam todos quando se chamam', () => {
    const g = troop(); foe(g, 700, 30); expect(g.bands.charge()).toBe(null);
    expect(g.s.soldiers).toBe(0); expect(g.bands.list).toHaveLength(1); run(g, 5);
    g.bands.callBack(); run(g, 40); expect(g.s.soldiers).toBe(12);
  });
  it('os cavaleiros andam mais depressa', () => {
    const g = troop(), a = g.bands.of(g.bands.detach({ lanca: 2, besta: 0, cavalo: 0 })!)!, b = g.bands.of(g.bands.detach({ lanca: 0, besta: 0, cavalo: 2 })!)!;
    expect(g.bands.speed(b)).toBeGreaterThan(g.bands.speed(a) * 1.3);
  });
  it('soldados escolhidos a dedo vão para onde se manda, e juntam-se uns aos outros', () => {
    const g = troop(), a = g.bands.detach({ lanca: 2, besta: 1, cavalo: 0 })!, b = g.bands.detach({ lanca: 0, besta: 0, cavalo: 2 })!;
    expect(g.s.soldiers).toBe(7); expect(g.bands.detach({ lanca: 99, besta: 0, cavalo: 0 }) === null || g.ranks === 12).toBe(true);
    g.bands.order(a, 'hold', { x: 150, z: 0 }); g.bands.merge(b, a);
    expect(g.bands.of(b)).toBeUndefined(); expect(g.bands.of(a)!.men).toMatchObject({ besta: 1, cavalo: 2 }); expect(g.ranks).toBe(12);
  });
  it('uma companhia luta sozinha e outra vai ajudá-la', () => {
    const g = troop(); g.s.soldiers = 20;
    const m = g.bands.of(g.bands.detach({ lanca: 5, besta: 0, cavalo: 0 })!)!, b = g.bands.of(g.bands.detach({ lanca: 8, besta: 0, cavalo: 0 })!)!, r = foe(g, 400, 6);
    expect(g.bands.order(m.id, 'attack', undefined, r.id)).toBe(null); g.bands.order(b.id, 'hold', { x: 60, z: 200 });
    for (let t = 0; t < 120 && !r.fight; t += 0.25) g.step(0.25);
    expect(r.fight?.parts?.map(p => p.id)).toEqual([m.id]); const alone = r.fight!.defence;
    g.bands.order(b.id, 'attack', undefined, r.id); Object.assign(b, { x: r.x + 10, z: r.z });
    g.step(0.25); g.step(0.25);
    expect(r.fight!.parts!.length).toBe(2); expect(r.fight!.defence).toBeGreaterThan(alone);
    const before = g.ranks; run(g, 60);
    expect(g.s.raids.includes(r)).toBe(false); expect(g.ranks).toBeLessThanOrEqual(before); expect(g.s.soldiers).toBeGreaterThanOrEqual(7); // a guarnição nem saiu
  });
});
