import { describe, expect, it } from 'vitest';
import { Game, type Building } from '../src/sim/game';
import { MARVAO, RAIA } from '../src/sim/castile';
import { BUILDINGS, RESOURCES, type BuildingType, type Resource } from '../src/sim/data';
import { chain, made, more, surplus, used } from '../src/sim/flows';
import { cellOf, keyOf, type Cell } from '../src/sim/grid';
import { GRIT, PRESS } from '../src/sim/grit';
import type { Level } from '../src/sim/levels';
import { barter } from '../src/sim/trade';
import { TOWERS, towers } from '../src/sim/walls';
import { around, playthrough } from './bot';

const land = (more: object = {}) => ({ slope: () => 0, inBounds: () => true, peril: true, raia: around(MARVAO, { x: 2741, z: -513 }), ...more });
const newGame = (more: object = {}) => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, land(more));
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const ready = (g: Game, type: BuildingType, x = 60, z = 0) => { const b = g.build(g.findSpot(type, x, z, 500)!) as Building; b.built = 1; b.workers = BUILDINGS[type].workers; g.touch(); return b; };
const rich = (g: Game) => { for (const r of RESOURCES) g.s.stock[r] = 200; return g; };
/** Uma vila com casas à volta da câmara. */
const town = (g: Game) => { rich(g); for (const [t, x, z] of [['casa', 40, 0], ['casa', 0, 45], ['padaria', -45, 0], ['lenhador', 0, -50]] as const) ready(g, t, x, z); return g; };

describe('a vila pode cair', () => {
  it('cada assalto perdido custa Resistência, mais se eles forem muito mais fortes', () => {
    const g = newGame(), least = g.grit.cost(10, 10), most = g.grit.cost(100, 10);
    expect(least).toBe(GRIT.raid.least); expect(most).toBe(GRIT.raid.least + GRIT.raid.more);
    expect(g.grit.cost(100, 10, true)).toBeLessThan(most); // só arrombaram a porta
    g.grit.hit({ strength: 100 } as never, 10);
    expect(g.grit.value).toBe(100 - most);
    expect(g.drainEvents()).toContainEqual({ kind: 'gritHit', n: most, left: 100 - most });
  });
  it('a zero, a partida acaba e o jogo pára', () => {
    const g = newGame();
    for (let k = 0; k < 4; k++) g.grit.hit({ strength: 100 } as never, 1);
    expect(g.s.fallen).toBe('raid');
    expect(g.drainEvents().filter(e => e.kind === 'fell')).toEqual([{ kind: 'fell', why: 'raid' }]);
    const { time } = g.s; run(g, 5); expect(g.s.time).toBe(time);
    const h = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, land(), JSON.parse(g.serialize()));
    expect(h.s.fallen).toBe('raid');
  });
  it('a fome também a gasta, e a paz devolve-a', () => {
    const g = newGame(); g.s.stock.pao = 0; g.s.starving = true;
    for (let t = 0; t < 60; t++) { g.s.starving = true; g.grit.step(1); }
    expect(g.grit.value).toBeCloseTo(100 - GRIT.hunger, 1);
    g.s.starving = false; for (let t = 0; t < 60; t++) g.grit.step(1);
    expect(g.grit.value).toBeCloseTo(100 - GRIT.hunger + GRIT.peace, 1);
  });
  it('na sala, com outros jogadores, ninguém cai', () => {
    const g = newGame({ peril: false });
    for (let k = 0; k < 9; k++) g.grit.hit({ strength: 100 } as never, 1);
    expect(g.grit.on).toBe(false); expect(g.s.fallen).toBeUndefined();
  });
  it('quem não faz nada perde no normal; no fácil aguenta uma hora', () => {
    const idle = (level: Level) => { const g = newGame({ level }); let t = 0; for (; t < 3600 && !g.s.fallen; t += 0.5) { g.s.stock.pao = 100; g.step(0.5); } return t / 60; };
    expect(idle('normal')).toBeLessThan(50);
    expect(idle('facil')).toBe(60);
  });
  it('de quatro em quatro incursões vem a hoste, e com o tempo vêm mais', () => {
    const g = newGame(); g.s.raidCount = PRESS.host.every - 1;
    expect(g.war.next.host).toBe(true);
    const host = g.war.next.strength; g.s.raidCount++;
    expect(g.war.next.host).toBeFalsy(); expect(g.war.next.strength).toBeLessThan(host);
    const early = g.war.next.strength; g.s.time = 40 * 60;
    expect(g.war.next.strength).toBeGreaterThan(early);
  });
  it('vem um exército de cada vez, e depois de um saque demoram mais a voltar', () => {
    const g = newGame(); g.s.time = 20 * 60; g.war.spawn(); g.s.threat = 99.9;
    run(g, 20);
    expect(g.s.raids.length).toBe(1); // o seguinte já está pronto, mas espera
    for (let t = 0; t < 900 && !g.drainEvents().some(e => e.kind === 'raidWon'); t += 0.25) g.step(0.25);
    expect(g.s.threat).toBeLessThan(0);
    run(g, 60);
    expect(g.s.raids.filter(r => !r.booty).length).toBe(0);
  });
  it('mesmo assim, quem segue os objetivos ganha no normal', () => {
    const g = newGame({ eras: { from: 0, to: 2 } }); playthrough(g, 'comercio', 2.5 * 3600);
    expect(g.s.fallen).toBeUndefined(); expect(g.s.won).toBe(true);
  }, 30000);
});

describe('torres da fronteira', () => {
  it('podem voltar só alguns homens, e a torre continua nossa', () => {
    const g = newGame(), C = g.castile!, p = C.post('sever'); Object.assign(p, { side: 'nossa', men: 5, up: 1 });
    expect(C.recall('sever', 3)).toBe(3); expect([p.side, p.men]).toEqual(['nossa', 2]);
    expect(C.recall('sever')).toBe(2); expect([p.side, p.men]).toEqual(['livre', 0]);
    expect(C.recall('sever')).toBe(0);
  });
  it('numa vila tomada fica sempre alguém', () => {
    const g = newGame(), C = g.castile!, v = C.sites.villages[0].id;
    C.s.posts.push({ id: v, side: 'nossa', men: 4, up: 1, town: true } as never);
    expect(C.recall(v)).toBe(3); expect(C.post(v).men).toBe(1); expect(C.recall(v, 9)).toBe(0);
  });
  it('contra uma torre vem só parte da força', () => {
    const g = newGame(), C = g.castile!, whole = g.war.next.strength;
    for (const p of C.s.posts) Object.assign(p, { side: 'nossa', men: RAIA.men, up: 1 });
    expect(g.war.next.post).toBeDefined(); expect(g.war.next.strength).toBeLessThan(whole);
  });
});

describe('trocar tudo por tudo', () => {
  const pairs = RESOURCES.flatMap(a => RESOURCES.filter(b => b !== a).map(b => [a, b] as [Resource, Resource]));
  it('há sempre uma troca, e cada uma leva e traz alguma coisa', () => {
    for (const [a, b] of pairs) { const d = barter(a, b); expect(d.give[a], `${a}>${b}`).toBeGreaterThan(0); expect(d.get[b], `${a}>${b}`).toBeGreaterThan(0); }
  });
  it('ir e voltar com a mesma coisa nunca dá lucro', () => {
    for (const [a, b] of pairs) { const out = barter(a, b), back = barter(b, a); expect((out.get[b]! / out.give[a]!) * (back.get[a]! / back.give[b]!), `${a}>${b}>${a}`).toBeLessThan(1); }
  });
  it('a récua leva lenha e traz pão', () => {
    const g = rich(newGame()); ready(g, 'mercado'); const { madeira, pao } = g.s.stock, d = barter('madeira', 'pao');
    expect(g.trade.goods).toContain('madeira'); expect(g.trade.send(d.id)).toBeNull();
    run(g, 200);
    expect(g.s.trade.done).toBe(1); expect(g.s.stock.madeira).toBeLessThan(madeira); expect(g.s.stock.pao).toBeGreaterThan(pao - 20);
  });
});

describe('como ter mais de cada coisa', () => {
  it('o pão vem da quinta e da padaria', () => {
    expect(chain('cereal')).toEqual(['quinta']); expect(chain('pao')).toEqual(['quinta', 'padaria']); expect(chain('madeira')).toEqual(['lenhador']);
    for (const r of RESOURCES) expect(chain(r).length, r).toBeGreaterThan(0);
  });
  it('sem quinta nem padaria, começa pelo princípio', () => {
    const g = rich(newGame()); g.s.settlers = 40; expect(more(g, 'pao').fix).toEqual({ kind: 'build', type: 'padaria' });
    ready(g, 'padaria'); g.s.stock.cereal = 0; expect(more(g, 'pao').fix).toEqual({ kind: 'build', type: 'quinta' });
  });
  it('com tudo a trabalhar, propõe um moinho e depois o que aperta', () => {
    const g = town(newGame()); g.s.settlers = 40;
    ready(g, 'quinta', 90, 40); expect(more(g, 'pao')).toMatchObject({ why: 'mill', fix: { kind: 'build', type: 'moinho' } });
    const before = made(g, 'pao'); expect(before).toBeGreaterThan(0); expect(used(g, 'pao')).toBeGreaterThan(0);
    ready(g, 'moinho', 60, -80); expect(made(g, 'pao')).toBeGreaterThan(before * 1.4);
    expect(more(g, 'pao')).toMatchObject({ why: 'another', fix: { kind: 'build', type: 'padaria' } });
    // Três padarias para uma quinta: falta trigo, e não padarias.
    ready(g, 'padaria', 120, -40); ready(g, 'padaria', 150, -40); g.s.stock.cereal = 0;
    expect(more(g, 'pao')).toMatchObject({ why: 'narrow', fix: { kind: 'build', type: 'quinta' } });
  });
  it('a primeira troca que se propõe dá o que sobra', () => {
    const g = newGame(); for (const r of RESOURCES) g.s.stock[r] = 0;
    g.s.stock.madeira = 90; expect(surplus(g, g.trade.goods)).toEqual(['madeira', 'moeda']);
    g.s.stock.moeda = 40; g.s.stock.pedra = 60; expect(surplus(g, g.trade.goods)).toEqual(['moeda', 'pao']);
  });
});

describe('muralhas a direito', () => {
  const ring = (n: number, m = n) => { const out = new Set<number>(); for (let i = 0; i <= n; i++) { out.add(keyOf(i, 0)); out.add(keyOf(i, m)); } for (let j = 0; j <= m; j++) { out.add(keyOf(0, j)); out.add(keyOf(n, j)); } return out; };
  it('um retângulo leva torres nos cantos e, longe umas das outras, nos lados compridos', () => {
    expect([...towers(ring(10), new Set())].map(cellOf).sort()).toEqual([[0, 0], [0, 10], [10, 0], [10, 10]].sort());
    const big = [...towers(ring(24, 24), new Set())].map(cellOf);
    expect(big.length).toBe(8);
    for (const a of big) for (const b of big) if (a !== b) expect(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]))).toBeGreaterThanOrEqual(TOWERS.run);
  });
  it('a proposta fecha à volta da vila e só depois de mandada é que é obra', () => {
    const g = town(newGame()), q = g.walls.suggest()!, o = g.walls.inspect(q.cells);
    expect(q.ok).toBe(true); expect(o.closed).toBe(true); expect(o.inside).toContain(g.hall); expect(o.outside.length).toBeLessThan(2); expect(o.stone).toBe(g.walls.cost(q.cells));
    expect(g.walls.at.size).toBe(0);
    expect(g.walls.add(q.cells)).toBe(q.cells.length);
  });
  it('durante a obra pode-se cancelar o resto, e apagar o que está feito devolve a pedra', () => {
    const g = town(newGame()), q = g.walls.suggest()!; g.walls.add(q.cells); run(g, 60);
    const done = g.walls.built.size; expect(done).toBeGreaterThan(4); expect(g.s.wallQueue.length).toBeGreaterThan(0);
    const stone = g.s.stock.pedra, back = g.walls.refund(4); g.walls.remove([...g.walls.built].slice(0, 4));
    expect(g.s.stock.pedra).toBe(stone + back); expect(back).toBe(Math.floor(4 / g.walls.perStone));
    g.walls.cancel(); expect(g.s.wallQueue).toEqual([]); expect(g.walls.built.size).toBe(done - 4);
  });
  it('as pontas soltas unem-se com um botão', () => {
    const g = newGame(), side = (a: Cell, b: Cell) => g.walls.plan(a, b).cells, cells = [...new Set([...side([-12, -12], [12, -12]), ...side([12, -12], [12, 12]), ...side([12, 12], [-12, 12])])];
    expect(g.walls.inspect(cells).closed).toBe(false);
    const q = g.walls.shut(cells)!; expect(q.ok).toBe(true); expect(g.walls.inspect([...cells, ...q.cells]).closed).toBe(true);
  });
});
