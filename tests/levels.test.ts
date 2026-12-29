import { describe, expect, it } from 'vitest';
import { Game, type GameEvent } from '../src/sim/game';
import { CHAPTERS, type Chapter } from '../src/sim/chapters';
import { MARVAO } from '../src/sim/castile';
import { START_STOCK } from '../src/sim/data';
import { RULES, type Level } from '../src/sim/levels';
import { around, playthrough, summary } from './bot';

const HALL = { marvao: { x: 2741, z: -513 }, vide: { x: -844, z: 156 }, campomaior: { x: 3183, z: -3009 }, elvas: { x: 3730, z: 174 } };
const chapter = (c: Chapter, level?: Level) => new Game({ x: 0, z: 0 }, c.id === 'vide' ? { x: 300, z: 1260 } : { x: 1300, z: 0 }, {
  slope: () => 0, inBounds: () => true, raia: around(c.raia, HALL[c.id]), eras: c.eras, goals: c.goals, growth: c.growth, finale: c.finale, start: { ...c.start, stock: c.start?.stock ?? START_STOCK }, level
});
const free = (level?: Level) => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: () => 0, inBounds: () => true, eras: { from: 0, to: 2 }, raia: around(MARVAO, HALL.marvao), level });

describe('dificuldade', () => {
  // Quem segue os objetivos ganha em qualquer nível (o normal joga-se em campaign.test.ts e em match.test.ts).
  it.each(CHAPTERS.flatMap(c => (['facil', 'dificil'] as Level[]).map(l => ({ id: c.id, l, c }))))('capítulo $id, $l', ({ c, l }) => {
    const g = chapter(c, l), { log } = playthrough(g, c.id === 'vide' ? 'comercio' : 'guerra', 2.5 * 3600);
    console.log(c.id, l, log.join(' · '), '|', summary(g));
    expect(g.s.won).toBe(true);
    expect(g.s.level).toBe(l);
  });
  it.each(['facil', 'dificil'] as Level[])('jogo livre, %s', l => {
    const g = free(l), { log } = playthrough(g, 'guerra', 2.5 * 3600);
    console.log('livre', l, log.join(' · '), '|', summary(g));
    expect(g.s.won).toBe(true);
  });

  it('muda o que se tem ao começar e a força de quem vem', () => {
    const [a, n, d] = [free('facil'), free(), free('dificil')];
    expect([a, n, d].map(g => g.s.stock.madeira)).toEqual([1.5, 1, 0.8].map(k => Math.round(START_STOCK.madeira * k)));
    expect(a.war.next.seconds).toBeGreaterThan(n.war.next.seconds * 1.3);
    expect(d.war.next.seconds).toBeLessThan(n.war.next.seconds * 0.85);
    const last = [undefined, 'facil', 'dificil'].map(l => { const g = chapter(CHAPTERS[3], l as Level); g.s.goal = g.goals.length - 1; g.step(1); return g.war.next.strength; });
    expect(last).toEqual([42, Math.round(42 * RULES.facil.foe), Math.round(42 * RULES.dificil.foe)]);
  });
  it('uma gravação antiga continua no normal, e pode mudar a meio', () => {
    const g = free(), old = JSON.parse(g.serialize());
    delete old.level;
    const h = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, g.ground, old), was = h.war.next.seconds;
    expect(h.rules).toBe(RULES.normal);
    h.s.level = 'facil';
    expect(h.war.next.seconds).toBeGreaterThan(was);
  });
});

describe('o socorro de Elvas', () => {
  /** Uma vila fechada, já no último objetivo, até aparecer o acampamento. */
  const besieged = () => {
    const g = chapter(CHAPTERS[3]);
    g.s.goal = g.goals.length - 1; g.s.soldiers = 12; g.s.last = { in: 1 };
    for (const [a, b] of [[[-9, -9], [9, -9]], [[9, -9], [9, 9]], [[9, 9], [-9, 9]], [[-9, 9], [-9, -9]]] as [[number, number], [number, number]][]) { const p = g.walls.plan(a, b); if (!p.ok) throw new Error('muralha'); g.walls.add(p.cells); }
    g.s.walls = [...g.walls.at]; g.s.wallQueue = [];
    g.pave(g.roadPlan([0, 2], [14, 2]).cells);
    g.touch();
    return g;
  };
  const play = (g: Game, seconds: number, stop: (e: GameEvent[]) => boolean) => {
    const all: { at: number; e: GameEvent }[] = [], from = g.s.time;
    while (g.s.time - from < seconds) {
      g.s.stock.pao = 200;
      const r = g.war.camp; if (r?.siege) r.siege.batter = 0;
      g.step(0.25);
      const e = g.drainEvents();
      all.push(...e.map(q => ({ at: g.s.time, e: q })));
      if (stop(e)) break;
    }
    return all;
  };

  it('chega de poente, rompe as linhas e acaba com o cerco', () => {
    const g = besieged(), seen = play(g, 900, l => l.some(e => e.kind === 'siegeOver')), at = (k: string) => seen.find(q => q.e.kind === k)!.at;
    expect(at('siege')).toBeLessThan(at('reliefComing'));
    expect(at('reliefComing')).toBeLessThan(at('reliefFight'));
    expect(at('siegeOver') - at('siege')).toBeLessThan(CHAPTERS[3].finale!.seconds + 45);
    expect(g.s.last?.won).toBe(true);
    expect(g.s.soldiers).toBe(12);
  });
  it('guardar e voltar a abrir a meio da marcha não o perde', () => {
    const g = besieged();
    play(g, 900, l => l.some(e => e.kind === 'reliefComing'));
    play(g, 20, () => false);
    const R = g.war.camp!.siege!.relief!;
    expect(R.x).toBeLessThan(R.at.x); // ainda a poente das linhas
    const h = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, g.ground, JSON.parse(g.serialize()));
    expect(h.war.camp!.siege!.relief).toMatchObject({ go: true, men: R.men });
    play(h, 400, l => l.some(e => e.kind === 'siegeOver'));
    expect(h.s.last?.won).toBe(true);
  });
});
