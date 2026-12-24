import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { MARVAO } from '../src/sim/castile';
import { CAMPS, type BuildingType } from '../src/sim/data';
import { stuck } from '../src/sim/advice';
import { BEATS, CORPS, DRILL, answerTo, headcount, levyMix, mainOf, worth, type Corps, type Mix } from '../src/sim/corps';
import { around } from './bot';

type G = ConstructorParameters<typeof Game>[2];
const land: G = { slope: () => 0, inBounds: () => true, eras: { from: 0, to: 2 }, raia: around(MARVAO, { x: 2741, z: -513 }) };
const newGame = (more: Partial<G> = {}, state?: string) => { const g = new Game({ x: 0, z: 0 }, { x: 1000, z: 0 }, { ...land, ...more }, state && JSON.parse(state)); if (!state) Object.assign(g.s.stock, { madeira: 300, pedra: 300, pao: 300, moeda: 300, armas: 50 }); return g; };
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const ready = (g: Game, type: BuildingType) => { const b = g.build(g.findSpot(type, 60, 0, 500)!); if (typeof b === 'string') throw new Error(b); b.built = 1; g.touch(); return b; };
const only = (k: Corps): Mix => ({ lanca: 0, besta: 0, cavalo: 0, [k]: 1 });
const sum = (m: Mix) => CORPS.reduce((n, k) => n + m[k], 0);

describe('tipos de tropa', () => {
  it('cada um vence um e perde com outro', () => {
    expect(new Set(CORPS.map(k => BEATS[k])).size).toBe(3);
    for (const k of CORPS) {
      expect(worth(k, only(BEATS[k]))).toBeGreaterThan(1.3); expect(worth(BEATS[k], only(k))).toBeLessThan(0.7); expect(worth(k, only(k))).toBe(1);
      expect(answerTo(only(BEATS[k]))).toBe(k);
    }
    expect(worth('lanca')).toBe(1);
  });
  it('só com lanceiros, e sem se saber quem vem, tudo vale o que valia', () => {
    const g = newGame(); g.s.soldiers = 10;
    expect(g.corps).toEqual({ lanca: 10, besta: 0, cavalo: 0 }); expect(g.might()).toBe(10);
  });
  it('as incursões vêm de todos os tipos, e sabe-se antes', () => {
    for (const salt of [0, 1, 99, 123456]) {
      expect(levyMix(salt, 0)).toEqual({ lanca: 1, besta: 0, cavalo: 0 });
      const list = Array.from({ length: 12 }, (_, n) => levyMix(salt, n + 1));
      for (const m of list) expect(sum(m)).toBeCloseTo(1);
      for (let k = 0; k < 12; k += 3) expect(new Set(list.slice(k, k + 3).map(mainOf)).size).toBe(3);
      expect(sum(levyMix(salt, 4, true))).toBeCloseTo(1);
    }
    expect(new Set(Array.from({ length: 20 }, (_, s) => levyMix(s, 1)).map(mainOf)).size).toBe(3); // muda de partida para partida
    const g = newGame(); g.s.raidCount = 3; const { mix } = g.war.next; g.war.spawn(); expect(g.s.raids[0]?.mix ?? mix).toEqual(mix);
  });
  it('parte homens em tipos sem perder nenhum', () => {
    for (let n = 0; n < 30; n++) expect(sum(headcount({ lanca: 0.55, besta: 0.35, cavalo: 0.1 }, n))).toBe(n);
  });
  it('cada edifício treina só o seu tipo, com o seu preço', () => {
    for (const k of CORPS) {
      const g = newGame(), b = ready(g, CAMPS[k]), had = g.corps; g.s.settlers = 20; expect(g.inputs(b)).toEqual(DRILL[k].cost);
      run(g, 60); for (const q of CORPS) if (q === k) expect(g.corps[q]).toBeGreaterThan(had[q]); else expect(g.corps[q]).toBe(had[q]);
      expect(g.drainEvents().find(e => e.kind === 'recruited')).toMatchObject({ corps: k, buildingId: b.id });
    }
  });
  it('cada um só se enche com os seus, e juntos dão os lugares todos', () => {
    const g = newGame(); for (const t of ['quartel', 'tiro', 'cavalos'] as const) ready(g, t);
    expect(CORPS.reduce((n, k) => n + g.beds(k), 0)).toBe(g.garrison);
    g.s.settlers = 60; g.s.corps = { besta: 0, cavalo: 0 };
    run(g, 400); expect(g.corps).toEqual({ lanca: g.beds('lanca'), besta: 8, cavalo: 8 }); expect(g.room('besta')).toBe(false);
    expect(stuck(g, g.camps('besta')[0])?.why).toMatch(/^garrison/);
  });
  it('jogos de antes: cada quartel fica com o tipo que treinava, e a farinha volta a ser trigo', () => {
    const g = newGame(), b = ready(g, 'quartel'), c = ready(g, 'quartel'); g.s.soldiers = 6; g.s.corps = { besta: 3, cavalo: 1 };
    const old = JSON.parse(g.serialize()); old.version = 9; old.stock.farinha = 7; old.stock.cereal = 2; old.buildings.find((q: { id: number }) => q.id === b.id).trains = 'besta'; old.buildings.find((q: { id: number }) => q.id === c.id).pupil = 'lanca';
    old.carriers.push({ id: 999, from: { x: 0, z: 0 }, to: { x: 0, z: 0 }, t: 0, dur: 5, cargo: 'farinha', amount: 1 });
    const n = newGame({}, JSON.stringify(old));
    expect(n.s.buildings.find(q => q.id === b.id)!.type).toBe('tiro'); expect(n.s.buildings.find(q => q.id === c.id)!.type).toBe('quartel');
    expect(n.s.stock.cereal).toBe(9); expect(n.serialize()).not.toContain('farinha'); expect(n.s.carriers.at(-1)!.cargo).toBe('cereal'); expect(n.corps).toEqual(g.corps);
  });
  it('as contas dos homens batem certo depois de gravar', () => {
    const g = newGame(), b = ready(g, 'tiro'); g.s.settlers = 20; expect(b.built).toBe(1); run(g, 60);
    expect(sum(g.corps)).toBe(g.s.soldiers);
    expect(newGame({}, g.serialize()).corps).toEqual(g.corps);
  });
  it('a defesa conta com quem vem: a tropa certa vale mais', () => {
    const force = (k: Corps, foe: Mix) => { const g = newGame(); g.s.soldiers = 10; if (k !== 'lanca') g.s.corps = { besta: 0, cavalo: 0, [k]: 10 }; g.s.raids.push({ id: 9, x: 900, z: 0, targetId: 1, strength: 10, mix: foe }); return g.war.defence; };
    for (const k of CORPS) expect(force(k, only(BEATS[k]))).toBeGreaterThan(force(BEATS[k], only(k)) + 5);
  });
  it('caem mais depressa os que têm pela frente quem os vence, e as contas batem certo', () => {
    const g = newGame(); g.s.soldiers = 12; g.s.corps = { besta: 4, cavalo: 4 };
    g.lose(3, only('cavalo')); expect(g.corps.besta).toBeLessThan(g.corps.cavalo); expect(sum(g.corps)).toBe(9);
    g.lose(99); expect(g.s.soldiers).toBe(0); expect(sum(g.corps)).toBe(0); expect(g.s.corps).toEqual({ besta: 0, cavalo: 0 });
  });
  it('quem sai para uma atalaia são os lanceiros, e quem se perde lá sai das contas', () => {
    const g = newGame(); g.s.soldiers = 6; g.s.corps = { besta: 2, cavalo: 2 };
    expect(g.castile!.send('sever', 2)).toBeNull(); g.step(0.25); expect(g.corps).toEqual({ lanca: 0, besta: 2, cavalo: 2 });
    g.s.soldiers = 0; g.castile!.s.bands = []; g.step(0.25); expect(g.s.corps).toEqual({ besta: 0, cavalo: 0 });
  });
});

describe('onde a tropa espera', () => {
  const town = () => {
    const g = newGame(); for (const t of ['quartel', 'tiro', 'cavalos'] as const) ready(g, t).paused = true;
    g.s.soldiers = 12; g.s.corps = { besta: 4, cavalo: 2 }; g.s.trade.truce = 1e9; g.touch(); return g;
  };
  const far = { x: 0, z: 400 };
  it('dentro da vila só muda o sítio onde formam', () => {
    const g = town(), before = g.garrison, b = g.camps('besta')[0], near = [8, 14, 20, 26].flatMap(d => [{ x: b.x + d, z: b.z }, { x: b.x, z: b.z + d }]).find(p => g.bands.standError('besta', p) === null)!;
    expect(g.bands.inTown(near)).toBe(true); expect(g.bands.setStand('besta', near)).toBe(null); run(g, 5);
    expect(g.bands.standOf('besta')).toBeDefined(); expect(g.bands.standing('besta')).toBe(0);
    expect(g.corps.besta).toBe(4); expect(g.garrison).toBe(before); expect(g.bands.list).toHaveLength(0);
  });
  it('longe da vila vão para lá, e os novos vão lá ter', () => {
    const g = town(), post = () => g.bands.list.filter(b => b.stand === 'besta');
    expect(g.bands.inTown(far)).toBe(false); expect(g.bands.setStand('besta', far)).toBe(null);
    expect([g.corps.besta, g.bands.standing('besta'), g.s.soldiers]).toEqual([0, 4, 8]);
    run(g, 200); expect(Math.hypot(post()[0].x - far.x, post()[0].z - far.z)).toBeLessThan(6);
    g.camps('besta')[0].paused = false; g.s.settlers = 20; Object.assign(g.s.stock, { armas: 20, pao: 200, moeda: 200, madeira: 200 }); run(g, 260);
    expect(g.corps.besta).toBe(0); expect(g.bands.standing('besta')).toBeGreaterThan(4); expect(g.bands.standing('besta')).toBeLessThanOrEqual(g.beds('besta'));
    run(g, 200); expect(post()).toHaveLength(1); // os que chegam juntam-se aos outros
  });
  it('voltam para casa quando se pede, e o sítio guarda-se com a partida', () => {
    const g = town(); g.bands.setStand('cavalo', far); run(g, 60);
    const h = newGame({}, g.serialize()); expect(h.bands.standOf('cavalo')).toEqual(far); expect(h.bands.standing('cavalo')).toBe(2);
    expect(h.bands.setStand('cavalo')).toBe(null); run(h, 200);
    expect(h.bands.standOf('cavalo')).toBeUndefined(); expect([h.corps.cavalo, h.bands.list.length, h.s.soldiers]).toEqual([2, 0, 12]);
  });
  it('se caírem todos, os novos já não vão para lá um a um', () => {
    const g = town(); g.bands.setStand('cavalo', far); run(g, 5); g.drainEvents();
    const b = g.bands.list.find(q => q.stand === 'cavalo')!; g.bands.fall(b); g.bands.fall(b);
    expect(g.bands.standOf('cavalo')).toBeUndefined(); expect(g.drainEvents().some(e => e.kind === 'standLost')).toBe(true);
    expect(g.corps).toEqual({ lanca: 6, besta: 4, cavalo: 0 });
  });
});
