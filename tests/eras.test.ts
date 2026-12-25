import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { BUILDINGS, POWDER } from '../src/sim/data';
import { ERAS, century } from '../src/sim/eras';
import { centuryName, getLang } from '../src/i18n';
import { MARVAO, RAIA } from '../src/sim/castile';
import { GOALS } from '../src/sim/goals';
import { advise, stronger } from '../src/sim/advice';
import { bastionAt } from '../src/sim/bastion';
import { cellOf, keyOf, lotCells, type Cell } from '../src/sim/grid';

const near = <T extends { x: number; z: number }>(l: T[]) => l.map(p => ({ ...p, x: p.x - 2741, z: p.z + 513 }));
const land = { slope: () => 0, inBounds: () => true, eras: { from: 0, to: 2 }, raia: { posts: near(MARVAO.posts), villages: near(MARVAO.villages) } };
const newGame = (state?: string) => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, land, state ? JSON.parse(state) : undefined);
const run = (g: Game, s: number) => { for (let t = 0; t < s; t += 0.25) g.step(0.25); };
const rich = (g: Game, n = 500) => { for (const r of Object.keys(g.s.stock)) g.s.stock[r as 'pao'] = n; };
/** Vila rica e muralhada em quadrado, na época pedida. */
function town(era: number) {
  const g = newGame();
  rich(g); g.s.era = era; g.castile!.newEra(); g.s.settlers = 20; g.s.soldiers = 10;
  for (const t of ['casa', 'casa', 'casa', 'quartel', 'igreja'] as const) { const b = g.build(g.findSpot(t, 30, 20, 300)!); if (typeof b === 'object') b.built = 1; }
  const box = (a: Cell, b: Cell) => { for (const p of [g.walls.plan(a, b), g.walls.plan(b, a)]) g.walls.add(p.cells); };
  box([-16, -16], [16, 16]);
  g.pave(g.roadPlan([0, -3], [0, -19]).cells);
  g.s.walls = [...g.s.walls, ...g.s.wallQueue]; g.s.wallQueue = [];
  g.touch(); g.drainEvents();
  return g;
}
/** Uma Casa da Pólvora de pé: a tropa e os baluartes têm sempre que chegue. */
const store = (g: Game) => { const b = g.build(g.findSpot('polvorista', 30, 20, 300)!); if (typeof b !== 'object') throw new Error(b); b.built = 1; g.touch(); return b; };

describe('épocas', () => {
  it('cada época diz o seu século', () => {
    expect([1226, 1492, 1500, 1501, 1512, 1641].map(century)).toEqual([13, 15, 15, 16, 16, 17]);
    expect(ERAS.map(e => centuryName(century(e.year)))).toEqual(getLang() === 'pt' ? ['Século XIII', 'Século XVI', 'Século XVII'] : ['13th century', '16th century', '17th century']);
  });
  it('passa-se à época seguinte com a vila que ela pede, materiais e tempo', () => {
    const g = newGame();
    expect(g.era).toBe(0);
    expect(g.advance()).toBe('need');
    rich(g);
    const c = g.build(g.findSpot('igreja', 40, 20, 300)!); if (typeof c === 'object') c.built = 1;
    g.s.settlers = 18;
    const coin = g.s.stock.moeda;
    expect(advise(g).some(a => a.id === 'era')).toBe(true);
    expect(g.advance()).toBeNull();
    expect(g.s.stock.moeda).toBe(coin - ERAS[1].cost.moeda!);
    expect(g.advance()).toBe('busy');
    run(g, ERAS[1].seconds + 1);
    expect(g.era).toBe(1);
    expect(g.drainEvents().some(e => e.kind === 'era' && e.era === 1)).toBe(true);
  });
  it('os edifícios novos só se fazem na época deles', () => {
    const g = newGame();
    rich(g);
    expect(g.canPlace('lagar', 60, 0)).toBe('era');
    g.s.era = 1;
    expect(g.build(g.findSpot('lagar', 60, 0, 300)!)).toBeTypeOf('object');
    expect(g.canPlace('fundicao', 60, 40)).toBe('era');
  });
  it('sem épocas no mapa (sala de rivais) fica tudo na Idade Média', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 800, z: 0 }, { slope: () => 0, inBounds: () => true });
    rich(g);
    expect(g.advanceError()).toBe('last');
    expect(g.goals).toEqual(GOALS.filter(q => !q.solo));
    expect(g.canPlace('lagar', 60, 0)).toBe('era');
  });
  it('um jogo acabado na versão anterior segue para o século XVI', () => {
    const g = newGame();
    const old = JSON.parse(g.serialize());
    delete old.era; delete old.stock.canhao; Object.assign(old, { version: 6, goal: 10, won: true });
    const h = newGame(JSON.stringify(old));
    expect(h.s.won).toBe(false);
    expect(h.goals[h.s.goal].id).toBe('foral');
    run(h, 30);
    expect(h.s.stock.canhao).toBe(0);
  });
});

describe('pólvora', () => {
  it('com uma Casa da Pólvora de pé a tropa vale mais, sem ninguém ter de contar barris', () => {
    const g = town(1), dry = g.defence;
    expect(g.powder).toBe(false);
    const b = store(g);
    expect(g.powder).toBe(true);
    expect(g.defence).toBe(dry - g.s.soldiers + Math.round(g.s.soldiers * POWDER.arms[1]));
    b.hurt = 0.9; expect(g.powder).toBe(false); // em ruínas não há pólvora para ninguém
    expect(stronger(g).why).toBe('powderRuin');
  });
  it('sem pólvora avisa e diz quem a faz', () => {
    const g = town(1);
    const a = advise(g).find(q => q.id === 'dry');
    expect(a?.fix).toEqual({ kind: 'build', type: 'polvorista' });
  });
  it('a Misericórdia salva parte dos feridos', () => {
    const g = town(1);
    expect(g.heal(6)).toBe(6);
    const b = g.build(g.findSpot('misericordia', 30, -30, 300)!); if (typeof b === 'object') b.built = 1;
    expect(g.heal(6)).toBe(3);
  });
});

describe('baluartes', () => {
  it('encosta-se à muralha por fora, virado para fora, sem precisar de rua', () => {
    const g = town(2), l = g.findSpot('baluarte', 16 * 7 + 15, 30, 60)!;
    expect(l).not.toBeNull();
    const cells = lotCells(l);
    expect(cells.length).toBeGreaterThan(9);
    expect(cells.some(k => g.walls.inner.has(k) || g.walls.at.has(k))).toBe(false);
    expect(Math.hypot(l.x, l.z)).toBeGreaterThan(16 * 7);
    const streets = g.streets.size, b = g.build(l);
    expect(b).toBeTypeOf('object');
    expect(g.streets.size).toBe(streets);
    expect(g.canPlace('casa', l.x, l.z)).toBe('overlap');
  });
  it('nos cantos vira-se na diagonal, e não tapa as portas', () => {
    const g = town(2), corner = bastionAt(g, keyOf(16, 16), () => true)!;
    expect(corner.r).toBe(4);
    expect(corner.back[0]).toBeCloseTo(corner.back[1], 1);
    expect(corner.back[0]).toBeLessThan(-1.5);
    const gate = g.walls.gates()[0], [i, j] = cellOf(gate), c = g.grid.center(i, j);
    const l = g.findSpot('baluarte', c.x, c.z, 60);
    if (l) expect(lotCells(l).some(k => g.streets.has(k))).toBe(false);
  });
  it('recebe os canhões da fundição e soma-os à defesa', () => {
    const g = town(2), b = g.build(g.findSpot('baluarte', 16 * 7, 30, 60)!);
    if (typeof b !== 'object') throw new Error(b);
    b.built = 1; g.s.stock.canhao = 3; store(g);
    const was = g.defence;
    run(g, POWDER.mount * 2 + 2);
    expect(b.guns).toBe(2);
    expect(g.s.stock.canhao).toBe(1);
    expect(g.defence).toBe(was + 2 * POWDER.gun);
    const again = newGame(g.serialize());
    expect(again.guns).toBe(2);
    expect(again.canPlace('casa', b.x, b.z)).toBe('overlap');
  });
});

describe('Castela no século XVII', () => {
  /** Põe um cerco à porta. */
  const siege = (g: Game) => {
    g.s.time = 3000; g.s.raidCount = 3; g.castile!.s.moveIn = 1e9; g.war.spawn();
    for (let n = 0; n < 4000 && !g.war.besieged; n++) g.step(0.25);
    expect(g.war.besieged).toBe(true);
    g.s.threat = -1e9; g.drainEvents();
  };
  it('os cercos trazem canhões, que abrem uma brecha se ninguém lhes responder', () => {
    const g = town(2);
    siege(g);
    const camp = g.war.camp!;
    expect(camp.siege!.guns).toBeGreaterThan(1);
    camp.siege!.left = 1e5; g.s.soldiers = 0;
    const left = g.war.wallLeft;
    expect(left).toBeLessThanOrEqual(RAIA.siege.batter);
    run(g, left + 1);
    expect(g.drainEvents().some(e => e.kind === 'breach')).toBe(true);
    expect(g.walls.inner.size).toBe(0);
    expect(g.war.besieged).toBe(false);
  });
  it('baluartes com canhões e pólvora aguentam a muralha e calam os canhões deles', () => {
    const g = town(2); store(g);
    for (const [x, z] of [[112, 30], [112, -40]]) { const b = g.build(g.findSpot('baluarte', x, z, 60)!); if (typeof b === 'object') { b.built = 1; b.guns = 2; } }
    siege(g);
    const n = g.war.camp!.siege!.guns!;
    expect(g.war.wallLeft).toBeGreaterThan(RAIA.siege.seconds);
    run(g, RAIA.siege.duel + 5);
    expect(g.war.camp!.siege!.guns).toBeLessThan(n);
    run(g, RAIA.siege.seconds);
    const kinds = g.drainEvents().map(e => e.kind);
    expect(kinds).toContain('siegeOver');
    expect(kinds).not.toContain('breach');
  });
  it('uma vila de Castela toma-se com a atalaia do caminho, homens e canhões', () => {
    const g = town(2), C = g.castile!;
    g.s.soldiers = 20; g.s.stock.canhao = 0; g.s.threat = -1e9; C.s.moveIn = 1e9;
    expect(C.sendError('casinas')).toBe('road');
    Object.assign(C.post('sever'), { side: 'nossa', men: 3, up: 1 }); g.touch();
    expect(C.sendError('casinas')).toBe('guns');
    g.s.stock.canhao = 3;
    expect(C.sendError('casinas')).toBeNull();
    expect(C.odds(18, 'casinas')).toBe(1);
    const reach = g.territory.length;
    C.send('casinas', 18);
    expect(g.s.stock.canhao).toBe(0);
    run(g, 900);
    expect(g.drainEvents().some(e => e.kind === 'townWon')).toBe(true);
    expect(C.conquered.length).toBe(1);
    expect(g.territory.length).toBe(reach + 1);
    expect(g.s.stock.canhao).toBe(3);
    // A vila não se abandona, e é lá que batem as incursões desse caminho.
    C.recall('casinas');
    expect(C.post('casinas').side).toBe('nossa');
    expect(C.barrier(0)?.id).toBe('casinas');
  });
  it('na Idade Média ninguém toma vilas', () => {
    const g = town(0);
    expect(g.castile!.s.posts.some(p => p.town)).toBe(false);
    expect(BUILDINGS.baluarte.era).toBe(2);
  });
});
