import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { MARVAO } from '../src/sim/castile';
import type { BuildingType } from '../src/sim/data';
import { BEATS, CORPS, answerTo, headcount, levyMix, mainOf, worth, type Corps, type Mix } from '../src/sim/corps';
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
  it('o quartel treina quem se lhe disser, com o seu preço', () => {
    const g = newGame(), b = ready(g, 'quartel'); g.s.settlers = 20;
    g.setDrill(b.id, 'cavalo'); expect(g.drill(b)).toBe('lanca'); // é preciso a cavalariça do segundo nível
    g.setDrill(b.id, 'besta'); run(g, 40); expect(g.corps.besta).toBeGreaterThan(0); expect(g.corps.lanca).toBe(2);
    b.level = 2; g.setDrill(b.id, 'cavalo'); expect(g.inputs(b)).toMatchObject({ moeda: 5 }); run(g, 60); expect(g.corps.cavalo).toBeGreaterThan(0);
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
