import { describe, it, expect } from 'vitest';
import { Game, type Building, type GameEvent } from '../src/sim/game';
import { type BuildingType } from '../src/sim/data';
import { type Cell } from '../src/sim/grid';
import { HAVOC, amount, stageOf } from '../src/sim/havoc';
import { advise, stuck } from '../src/sim/advice';
import type { Level } from '../src/sim/levels';

const flat = { slope: () => 0, inBounds: () => true };
const newGame = (level: Level = 'normal') => { const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, { ...flat, level }); Object.assign(g.s.stock, { madeira: 300, pedra: 300, moeda: 90, pao: 90 }); return g; };
const put = (g: Game, type: BuildingType, x: number, z: number) => { const b = g.build(g.findSpot(type, x, z, 500)!) as Building; b.built = 1; g.touch(); return b; };
const run = (g: Game, seconds: number, seen: GameEvent[] = []) => { for (let t = 0; t < seconds; t += 0.25) { g.step(0.25); seen.push(...g.drainEvents()); } return seen; };
const until = (g: Game, max: number, ok: () => boolean) => { for (let t = 0; t < max; t += 0.25) { if (ok()) return true; g.step(0.25); } return ok(); };
const box = (g: Game, a: Cell, b: Cell) => { for (const p of [g.walls.plan(a, b), g.walls.plan(b, a)]) { expect(p.ok).toBe(true); g.walls.add(p.cells); } };
/** Uma incursão já à porta deste edifício. */
const raid = (g: Game, b: Building, strength: number) => { g.s.raids.push({ id: 900 + g.s.raids.length, x: b.x + 10, z: b.z, targetId: b.id, strength, path: [] }); return g.s.raids[g.s.raids.length - 1]; };
const kinds = (l: GameEvent[]) => l.map(e => e.kind);

describe('estragos', () => {
  it('quem perde uma luta fica com o edifício a arder, e não sem ele', () => {
    const g = newGame(), b = put(g, 'lenhador', 200, 0);
    g.s.soldiers = 0;
    raid(g, b, 8);
    const seen: GameEvent[] = [];
    for (let k = 0; k < 60 && !b.hurt; k++) run(g, 1, seen);
    expect(kinds(seen)).toEqual(expect.arrayContaining(['raidWon', 'hurt']));
    expect(g.s.buildings).toContain(b);
    expect(b.hurt).toBeGreaterThan(0.3);
    expect(b.fire).toBeGreaterThan(0);
    const was = b.hurt!;
    run(g, HAVOC.fire.seconds + 5);
    expect(b.fire).toBeUndefined();
    expect(b.hurt).toBeGreaterThan(was); // o fogo ainda estragou mais um pouco
    expect(b.hurt).toBeLessThan(1);
  });
  it('sem arranjo, o segundo assalto deita-o abaixo; no nível fácil nunca cai', () => {
    for (const level of ['normal', 'facil'] as const) {
      const g = newGame(level), b = put(g, 'lenhador', 200, 0);
      g.s.soldiers = 0;
      for (let n = 0; n < 3; n++) { raid(g, b, 40); run(g, 80); g.s.raids = []; }
      expect(g.s.buildings.includes(b), level).toBe(level === 'facil');
    }
  });
  it('a Câmara arde mas nunca cai', () => {
    const g = newGame('dificil');
    g.s.soldiers = 0;
    for (let n = 0; n < 4; n++) { raid(g, g.hall, 60); run(g, 70); g.s.raids = []; }
    expect(g.hall.hurt).toBeGreaterThan(0.6);
  });
  it('estragado trabalha mais devagar, e em ruínas para e larga o colono', () => {
    const g = newGame(), b = put(g, 'lenhador', 60, 0), casa = put(g, 'casa', -60, 0), housing = g.housing;
    run(g, 2);
    expect(g.speed(b)).toBe(1);
    b.hurt = 0.4; expect(g.speed(b)).toBe(HAVOC.speed[2]);
    b.hurt = 0.8; run(g, 1); b.workers = 0; run(g, 1);
    expect(b.workers).toBe(0);
    expect(stuck(g, b)).toMatchObject({ why: 'ruin', fix: { kind: 'mend', id: b.id } });
    casa.hurt = 0.4; expect(g.housing).toBe(housing - 2);
    casa.hurt = 0.8; expect(g.housing).toBe(housing - 4);
    expect([0, 0.2, 0.5, 0.9].map(stageOf)).toEqual([0, 1, 2, 3]);
  });
  it('arranjar custa parte dos materiais e devolve-o inteiro', () => {
    const g = newGame(), b = put(g, 'padaria', 60, 0);
    b.hurt = 0.8; b.fire = 1;
    expect(g.havoc.mendError(b)).toBe('fire');
    run(g, 3);
    const cost = g.havoc.cost(b), stock = { ...g.s.stock };
    expect(amount(cost)).toBeLessThan(5);
    expect(g.havoc.mend(b.id)).toBeNull();
    expect(g.s.stock.madeira).toBe(stock.madeira - (cost.madeira ?? 0));
    expect(g.havoc.mend(b.id)).toBe('busy');
    const seen = run(g, 30);
    expect(kinds(seen)).toContain('mended');
    expect(b.hurt).toBeUndefined();
    expect(b.workers).toBe(1);
  });
  it('sem material, o aviso diz o que falta; com ele, arranja tudo com um toque', () => {
    const g = newGame(), a = put(g, 'padaria', 60, 0), b = put(g, 'casa', -60, 0);
    a.hurt = b.hurt = 0.5;
    Object.assign(g.s.stock, { madeira: 0, pedra: 0 });
    expect(advise(g).find(q => q.id === 'hurts')).toMatchObject({ why: 'mendLack' });
    Object.assign(g.s.stock, { madeira: 20, pedra: 20 });
    expect(advise(g).find(q => q.id === 'hurts')).toMatchObject({ why: 'mendAll', fix: { kind: 'mend' } });
    expect(g.havoc.mendAll()).toBe(2);
    expect(advise(g).some(q => q.id === 'hurts')).toBe(false);
  });
  it('um edifício estragado não se melhora nem se muda, e deitá-lo abaixo devolve menos', () => {
    const g = newGame(), b = put(g, 'quartel', 80, 0);
    b.hurt = 0.5;
    expect(g.upgradeError(b)).toBe('hurt');
    expect(g.moveError(b)).toBe('hurt');
    const pedra = g.s.stock.pedra;
    g.demolish(b.id);
    expect(g.s.stock.pedra - pedra).toBe(1); // e não 3
  });
});

describe('saque', () => {
  const robbed = (soldiers = 0) => {
    const g = newGame();
    g.s.soldiers = 0;
    const r = raid(g, g.hall, 12), had = { ...g.s.stock }, seen = until(g, 60, () => !!r.booty);
    expect(seen).toBe(true);
    g.s.soldiers = soldiers;
    return { g, r, had };
  };
  it('levam do armazém até onde podem carregar, e vão-se embora a pé', () => {
    const { g, r, had } = robbed();
    expect(amount(r.booty!)).toBeGreaterThan(20);
    expect(amount(r.booty!)).toBeLessThanOrEqual(12 * HAVOC.loot.perMan);
    expect(had.madeira - g.s.stock.madeira).toBeGreaterThanOrEqual(r.booty!.madeira! - 5);
    expect(g.war.arrives).toBeNull(); // já não vêm: vão
    const x = r.x, eta = g.war.eta(r);
    run(g, 20);
    expect(r.x).toBeGreaterThan(x + 30);
    const seen = run(g, eta);
    expect(kinds(seen)).toContain('lootGone');
    expect(g.s.raids).toHaveLength(0);
  });
  it('quem os apanha antes da fronteira recupera tudo', () => {
    const { g, r } = robbed(14), booty = { ...r.booty }, pedra = g.s.stock.pedra;
    expect(advise(g).find(a => a.id === 'thief')).toMatchObject({ why: 'chase', fix: { kind: 'chase' } });
    expect(g.war.force(r)).toBeLessThan(r.strength);
    expect(g.war.order('attack')).toBeNull();
    const seen = run(g, 200);
    expect(kinds(seen)).toEqual(expect.arrayContaining(['fieldWon', 'lootBack']));
    expect(seen.find(e => e.kind === 'lootBack')).toMatchObject({ loot: booty });
    expect(g.s.stock.pedra).toBeGreaterThanOrEqual(pedra + booty.pedra!);
    expect(g.s.raidsSurvived).toBe(1);
  });
  it('sem tropa não há quem vá atrás deles, e o aviso diz isso', () => {
    const { g } = robbed();
    expect(advise(g).find(a => a.id === 'thief')).toMatchObject({ why: 'chaseNone' });
  });
  it('de uma oficina levam só o que lá se faz', () => {
    const g = newGame(), b = put(g, 'padaria', 200, 0);
    g.s.soldiers = 0;
    const r = raid(g, b, 9);
    until(g, 60, () => !!r.booty);
    expect(Object.keys(r.booty!)).toEqual(['pao']);
  });
  it('grava-se a meio da fuga', () => {
    const { g } = robbed(), h = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, flat, JSON.parse(g.serialize()));
    expect(h.war.thieves).toHaveLength(1);
    expect(kinds(run(h, 400))).toContain('lootGone');
  });
  it('por uma porta arrombada entram e estragam só metade', () => {
    const g = newGame();
    g.pave(g.roadPlan([0, -3], [40, -3]).cells);
    const b = put(g, 'casa', 50, 0);
    box(g, [-14, -20], [14, 20]);
    expect(until(g, 300, () => g.walls.shelters(g.hall.lot))).toBe(true);
    run(g, 30);
    g.s.soldiers = 0; g.war.spawn(); g.s.raids[0].strength = 30;
    const seen: GameEvent[] = [];
    for (let k = 0; k < 400 && !seen.some(e => e.kind === 'raidWon'); k++) run(g, 1, seen);
    expect(seen.find(e => e.kind === 'raidWon')).toMatchObject({ targetType: 'muralha' });
    const hit = g.s.buildings.find(q => q.hurt)!;
    expect(hit).toBeDefined();
    expect(hit.hurt).toBeLessThanOrEqual(HAVOC.blow.max / 2 + 0.02);
    expect(g.s.buildings).toContain(b);
    expect(g.s.wallQueue.length).toBeGreaterThan(0);
  });
});

describe('o sino', () => {
  const town = (level: Level = 'normal') => { const g = newGame(level); g.s.settlers = 14; g.s.soldiers = 0; const l = (['lenhador', 'corticeiro', 'pedreira', 'casa'] as const).map((t, k) => put(g, t, 230, -30 + k * 20)); run(g, 3); return { g, b: l[0] }; };
  it('só toca quando há perigo, e cala-se sozinho quando passa', () => {
    const { g, b } = town();
    expect(g.havoc.ring(true)).toBe(false);
    raid(g, b, 4).x += 300; g.s.raids[0].path = undefined;
    expect(g.havoc.ring(true)).toBe(true);
    run(g, 5);
    expect(g.havoc.ringing).toBe(true);
    g.s.soldiers = 20;
    const seen = run(g, 150);
    expect(kinds(seen)).toContain('allClear');
    expect(g.havoc.ringing).toBe(false);
  });
  it('enquanto toca ninguém trabalha, a não ser nas coisas da guerra', () => {
    const { g, b } = town(), wood = g.s.stock.madeira;
    raid(g, b, 4).x += 900; g.s.raids[0].path = undefined;
    g.havoc.ring(true);
    run(g, 12); const was = g.s.stock.madeira; run(g, 40);
    expect(g.s.stock.madeira).toBe(was);
    expect(was - wood).toBeLessThan(3);
    expect(stuck(g, b)).toMatchObject({ why: 'bell' });
    g.havoc.ring(false);
    run(g, 80);
    expect(g.s.stock.madeira).toBeGreaterThan(was);
  });
  it('quem não fugiu pode morrer; quem ouviu o sino a tempo, não; no nível fácil, ninguém', () => {
    const dead = (level: Level, bell: boolean) => {
      const { g, b } = town(level), was = g.s.settlers;
      raid(g, b, 20);
      if (bell) g.havoc.ring(true);
      const seen = run(g, 34);
      expect(kinds(seen)).toContain('raidWon');
      const e = seen.find(q => q.kind === 'killed');
      expect(e ? (e as { n: number }).n : 0).toBeGreaterThanOrEqual(was - g.s.settlers - 1);
      return e ? (e as { n: number }).n : 0;
    };
    expect(dead('normal', false)).toBeGreaterThan(0);
    expect(dead('dificil', false)).toBeGreaterThanOrEqual(dead('normal', false));
    expect(dead('normal', true)).toBe(0);
    expect(dead('facil', false)).toBe(0);
  });
  it('dá tempo de esconder metade do que levariam', () => {
    const take = (bell: boolean) => { const g = newGame(); g.s.soldiers = 0; const r = raid(g, g.hall, 60); if (bell) g.havoc.ring(true); until(g, 60, () => !!r.booty); return amount(r.booty!); };
    expect(take(true)).toBeLessThan(take(false) * 0.6);
  });
  it('o aviso manda tocá-lo quando vamos perder', () => {
    const { g, b } = town();
    raid(g, b, 25).x += 120; g.s.raids[0].path = undefined;
    expect(advise(g).find(a => a.id === 'bell')).toMatchObject({ why: 'bellFolk', fix: { kind: 'bell' } });
    g.s.soldiers = 60; g.havoc.ring(false);
    expect(advise(g).some(a => a.id === 'bell')).toBe(false);
  });
  it('ficam sempre uns poucos vivos para recomeçar', () => {
    const { g, b } = town('dificil');
    g.s.settlers = 5;
    raid(g, b, 90); run(g, 45);
    expect(g.s.settlers).toBeGreaterThanOrEqual(HAVOC.folk.least);
  });
});
