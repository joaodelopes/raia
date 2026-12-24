import { describe, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { CHAPTERS, inherited, type Chapter } from '../src/sim/chapters';
import { START_STOCK } from '../src/sim/data';
import { around, playthrough, summary } from './bot';

/** Onde fica a Câmara em cada mapa. */
const HALL = { marvao: { x: 2741, z: -513 }, vide: { x: -844, z: 156 }, campomaior: { x: 3183, z: -3009 }, elvas: { x: 3730, z: 174 } };
export const chapterGame = (c: Chapter) => new Game({ x: 0, z: 0 }, c.id === 'vide' ? { x: 300, z: 1260 } : { x: 1300, z: 0 }, {
  slope: () => 0, inBounds: () => true, raia: around(c.raia, HALL[c.id]), eras: c.eras, goals: c.goals, growth: c.growth, finale: c.finale, start: { ...c.start, stock: c.start?.stock ?? START_STOCK }
});

describe('campanha', () => {
  it.each(CHAPTERS)('capítulo $id ($year), do princípio ao fim', c => {
    const g = chapterGame(c), { log, seen } = playthrough(g, c.id === 'vide' ? 'comercio' : 'guerra', 2 * 3600);
    console.log(c.id, log.join(' · '), '|', summary(g));
    if (process.env.VER) console.log(seen.join(' '), JSON.stringify(g.s.stock), g.s.buildings.map(b => b.type + (b.built < 1 ? '?' : '') + b.workers).join(' '), g.housing, g.garrison);
    expect(g.s.won).toBe(true);
    expect(g.era).toBe(c.eras.to);
  }, 30000); // partidas inteiras: com a máquina ocupada não cabem nos 5 s do costume

  it('o cerco final que corre mal volta a vir, e só se ganha quando se aguenta', () => {
    const g = chapterGame(CHAPTERS[3]), wait = (s: number) => { for (let t = 0; t < s; t += 0.25) g.step(0.25); };
    g.s.goal = g.goals.length - 1; g.s.soldiers = 0;
    wait(10);
    expect(g.war.next).toMatchObject({ strength: 42 });
    while (g.s.last!.raid === undefined) wait(1);
    // Sem tropa nem muralha entram na vila; ao fim de uns minutos estão de volta.
    while (g.s.last!.raid !== undefined) wait(1);
    expect(g.s.won).toBe(false);
    expect(g.s.last!.in).toBeGreaterThan(CHAPTERS[3].finale!.warn);
    g.s.soldiers = 80;
    while (g.s.last!.raid === undefined) wait(1);
    wait(400);
    expect(g.s.won).toBe(true);
  });

  it('cada capítulo ganho ajuda os outros, e nunca a si próprio', () => {
    expect(inherited('elvas', ['marvao', 'vide', 'campomaior'])).toEqual({ pedra: 20, moeda: 25, canhao: 2, polvora: 6 });
    expect(inherited('marvao', ['marvao', 'campomaior'])).toEqual({}); // na Idade Média não há onde usar canhões
    expect(inherited('vide', ['campomaior'])).toEqual({ polvora: 6 });
  });
});
