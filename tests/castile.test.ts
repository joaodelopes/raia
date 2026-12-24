import { describe, it, expect } from 'vitest';
import { Game, type Building } from '../src/sim/game';
import { BALANCE, type BuildingType } from '../src/sim/data';
import { MARVAO, RAIA } from '../src/sim/castile';
import { advise } from '../src/sim/advice';
import { GOALS, taskProgress } from '../src/sim/goals';
import { keyOf, type Cell } from '../src/sim/grid';

const near = <T extends { x: number; z: number }>(l: T[]) => l.map(p => ({ ...p, x: p.x - 2741, z: p.z + 513 }));
const land = { slope: () => 0, inBounds: () => true, raia: { posts: near(MARVAO.posts), villages: near(MARVAO.villages) } };
const newGame = () => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, land);
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const until = (g: Game, seconds: number, done: () => boolean) => { let t = 0; for (; t < seconds && !done(); t += 0.25) g.step(0.25); return t < seconds; };
/** Muita gente e pão, e tempo parado do lado de Castela. */
const calm = () => { const g = newGame(); g.s.soldiers = 10; g.s.stock.pao = 500; g.castile!.s.moveIn = 1e9; g.s.trade.truce = 1e9; return g; };
const ready = (g: Game, type: BuildingType, x = 60, z = 0) => { const b = g.build(g.findSpot(type, x, z, 500)!) as Building; b.built = 1; g.touch(); return b; };
/** Vila fechada, com uma rua a sair por uma porta para nascente. */
const walled = (g: Game) => {
  g.pave(g.roadPlan([0, -3], [30, -3]).cells);
  const [a, b]: [Cell, Cell] = [[-12, -12], [12, 12]];
  for (const p of [g.walls.plan(a, b), g.walls.plan(b, a)]) g.walls.add(p.cells);
  g.s.walls = [...g.walls.at]; g.s.wallQueue = []; g.touch();
  expect(g.walls.shelters(g.hall.lot)).toBe(true);
  expect(g.walls.gates()).toContain(keyOf(12, -3));
};

describe('vilas de Castela', () => {
  it('crescem com o tempo, menos a que está vigiada', () => {
    const g = calm(), C = g.castile!;
    Object.assign(C.post('portagem'), { side: 'nossa', men: 2, up: 1 });
    run(g, RAIA.growEvery * 3);
    expect(C.village(1)!.size).toBe(1);
    expect(C.village(0)!.size).toBeGreaterThanOrEqual(3);
    expect(C.strength(0)).toBeGreaterThan(C.strength(1));
  });
  it('ocupam as torres livres, a começar pela do caminho da maior vila, e isso dá-lhes força', () => {
    const g = calm(), C = g.castile!, order: string[] = [];
    g.s.trade.truce = 0; g.s.threat = -1e9; C.s.moveIn = 1; C.village(2)!.size = 4;
    for (let k = 0; k < 3; k++) { const n = C.strength(0); run(g, RAIA.moveEvery + 200); for (const e of g.drainEvents()) if (e.kind === 'postTheirs') order.push(e.post); expect(C.strength(0)).toBeGreaterThan(n); }
    expect(order.length).toBe(3);
    expect(order[0]).toBe('beira');
    expect(C.wish).toBeUndefined();
  });
  it('com tréguas não avançam', () => {
    const g = calm(); g.castile!.s.moveIn = 1;
    run(g, 600);
    expect(g.castile!.held('deles').length).toBe(0);
  });
});

describe('atalaias', () => {
  it('ocupar uma alarga o território, levanta a torre e cobra portagem', () => {
    const g = calm(), C = g.castile!, at = C.site('sever'), stone = g.s.stock.pedra;
    expect(g.inTerritory(at.x, at.z)).toBe(false);
    expect(C.send('sever', 3)).toBeNull();
    expect(g.s.stock.pedra).toBe(stone - RAIA.cost.pedra!);
    expect(g.s.soldiers).toBe(7);
    expect(C.send('sever', 2)).toBe('out'); // já lá vai gente
    expect(C.sendError('portagem')).toBe(null); // para outra torre pode ir outra
    expect(until(g, 400, () => C.post('sever').side === 'nossa')).toBe(true);
    expect(g.inTerritory(at.x, at.z)).toBe(true);
    const coin = g.s.stock.moeda;
    run(g, 60);
    expect(C.post('sever').up).toBe(1);
    expect(g.s.stock.moeda).toBeGreaterThanOrEqual(coin + 2);
    expect(taskProgress(GOALS.find(q => q.id === 'atalaia')!.tasks[0], g)).toBe(1);
    // Os homens que lá estão contam para a tropa, mas não para a defesa da vila.
    expect(C.away).toBe(3);
    expect(g.defence).toBe(7 + 2);
    C.recall('sever');
    expect(g.inTerritory(at.x, at.z)).toBe(false);
    expect(until(g, 400, () => g.s.soldiers === 10)).toBe(true);
    // A torre ficou de pé: voltar lá já não custa nada.
    expect(C.needsTower('sever')).toBe(false);
  });
  it('tomar uma a Castela pede homens que cheguem e acaba com as tréguas', () => {
    const g = calm(), C = g.castile!, p = C.post('sever');
    Object.assign(p, { side: 'deles', men: 2, up: 1 });
    expect(C.odds(2, 'sever')).toBe(0);
    expect(C.odds(8, 'sever')).toBe(1);
    expect(C.send('sever', 8)).toBeNull();
    expect(g.s.trade.truce).toBe(0);
    g.s.threat = -1e9;
    expect(until(g, 400, () => !!C.fightAt('sever'))).toBe(true);
    expect(until(g, 60, () => p.side === 'nossa')).toBe(true);
    expect(p.men).toBe(8 - Math.floor((2 + RAIA.tower) / 3));
    expect(g.drainEvents().some(e => e.kind === 'postWon')).toBe(true);
  });
  it('com poucos homens perde-se, e os que sobram voltam', () => {
    const g = calm(), C = g.castile!, p = C.post('sever');
    Object.assign(p, { side: 'deles', men: 6, up: 1 });
    C.send('sever', 3); g.s.threat = -1e9;
    until(g, 500, () => C.s.bands.some(b => !!b.back));
    expect(p.side).toBe('deles');
    until(g, 500, () => !C.s.bands.length);
    expect(g.s.soldiers).toBe(8);
  });
  it('são a primeira linha: a incursão desse caminho bate nelas e não na vila', () => {
    const g = calm(), C = g.castile!;
    g.s.trade.truce = 0; g.s.time = BALANCE.firstRaidGrace;
    Object.assign(C.post('sever'), { side: 'nossa', men: 6, up: 1 });
    expect(g.war.next).toMatchObject({ kind: 'post', post: 'sever', defence: 6 + RAIA.tower });
    g.war.spawn();
    expect(g.s.raids.length).toBe(0);
    expect(C.assault!.band.post).toBe('sever');
    g.s.threat = -1e9;
    expect(until(g, 400, () => g.s.raidsSurvived === 1)).toBe(true);
    expect(C.post('sever').side).toBe('nossa');
    // A seguinte vem por outro caminho, que está aberto.
    expect(g.war.next.kind).toBe('raid');
  });
  it('mal guardadas perdem-se, e avisa-se antes', () => {
    const g = calm(), C = g.castile!;
    g.s.trade.truce = 0; g.s.time = BALANCE.firstRaidGrace; g.s.threat = 95;
    Object.assign(C.post('sever'), { side: 'nossa', men: 1, up: 1 });
    C.village(0)!.size = 7; C.village(0)!.grow = -1e9;
    expect(advise(g).find(a => a.id === 'weakPost')?.fix).toEqual({ kind: 'raia', id: 'sever' });
    g.war.spawn(); g.s.threat = -1e9;
    expect(until(g, 400, () => C.post('sever').side === 'deles')).toBe(true);
    expect(g.inTerritory(C.site('sever').x, C.site('sever').z)).toBe(false);
  });
});

describe('cercos', () => {
  const siege = () => {
    const g = calm(); walled(g);
    g.s.trade.truce = 0; g.s.time = BALANCE.firstRaidGrace; g.s.raidCount = 3;
    expect(g.war.next.kind).toBe('siege');
    g.war.spawn(); g.s.threat = -1e9;
    expect(until(g, 600, () => g.war.besieged)).toBe(true);
    return g;
  };
  it('acampam fora do alcance da porta; o que está fora das muralhas para', () => {
    const g = siege(), camp = g.war.camp!, gate = g.grid.center(12, -3);
    const d = Math.hypot(camp.x - gate.x, camp.z - gate.z);
    expect(d).toBeGreaterThan(80); expect(d).toBeLessThan(140);
    g.s.stock.madeira = 20;
    const out = ready(g, 'lenhador', 200, 100), within = ready(g, 'lenhador', 40, 40);
    run(g, 5);
    expect(g.walls.shelters(out.lot)).toBe(false);
    expect(out.working).toBe(false);
    expect(within.working).toBe(true);
    expect(g.castile!.send('sever', 2)).toBe('siege');
  });
  it('com pão que chegue, desistem', () => {
    const g = siege(), n = g.s.raidsSurvived, strength = g.war.camp!.strength;
    run(g, 100);
    expect(g.war.camp!.strength).toBeLessThan(strength); // os besteiros não param
    expect(until(g, RAIA.siege.seconds, () => !g.war.besieged)).toBe(true);
    expect(g.s.raidsSurvived).toBe(n + 1);
    expect(g.drainEvents().some(e => e.kind === 'siegeOver')).toBe(true);
  });
  it('sem pão, assaltam a porta', () => {
    const g = siege();
    g.s.stock.pao = 0;
    run(g, 1);
    expect(g.drainEvents().some(e => e.kind === 'storm')).toBe(true);
    expect(until(g, 120, () => !!g.s.raids[0]?.fight)).toBe(true);
    expect(g.s.raids[0].gate).toEqual([12, -3]);
  });
  it('uma surtida com tropa que chegue acaba com o cerco e traz os mantimentos', () => {
    const g = siege(), coin = g.s.stock.moeda;
    g.s.soldiers = 20;
    expect(g.war.sortieOdds).toBe(1);
    expect(advise(g)[0]).toMatchObject({ id: 'siege', fix: { kind: 'sortie' } });
    expect(g.war.sortie()).toBeNull();
    expect(until(g, 200, () => !g.war.besieged)).toBe(true);
    expect(g.s.stock.moeda).toBeGreaterThanOrEqual(coin + RAIA.siege.loot.moeda!);
    expect(until(g, 200, () => !g.s.army)).toBe(true);
  });
  it('uma surtida fraca falha, e o cerco continua', () => {
    const g = siege();
    g.war.camp!.strength = 30; g.s.soldiers = 4;
    g.war.sortie();
    expect(until(g, 200, () => g.drainEvents().some(e => e.kind === 'sortieLost'))).toBe(true);
    expect(g.war.besieged).toBe(true);
    expect(g.s.soldiers).toBe(0);
  });
});

describe('gravações', () => {
  it('guarda a raia a meio de uma marcha', () => {
    const g = calm();
    g.castile!.send('sever', 3); run(g, 60);
    const h = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, land, JSON.parse(g.serialize()));
    expect(until(h, 400, () => h.castile!.post('sever').side === 'nossa')).toBe(true);
    expect(h.inTerritory(h.castile!.site('sever').x, h.castile!.site('sever').z)).toBe(true);
  });
  it('uma partida de antes da raia abre com as vilas já crescidas e o objetivo certo', () => {
    const g = newGame(), old = JSON.parse(g.serialize());
    delete old.castile; Object.assign(old, { version: 5, time: 2000, goal: 7 });
    const h = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...land, eras: { from: 0, to: 2 } }, old);
    expect(h.goals[h.s.goal].id).toBe('muralhas');
    expect(h.castile!.village(0)!.size).toBe(5);
    expect(h.castile!.held('livre').length).toBe(3);
  });
  it('das duas torres de cada caminho fica uma: quem tinha qualquer delas fica com ela, e ninguém se perde', () => {
    const g = newGame(), old = JSON.parse(g.serialize()), livre = { men: 0, up: 0, toll: 0, watch: 0 };
    old.version = 11; old.soldiers = 4;
    old.castile.posts = [
      { ...livre, id: 'sever', side: 'nossa', men: 5, up: 1 }, { ...livre, id: 'pitaranha', side: 'nossa', men: 6, up: 1 },
      { ...livre, id: 'portagem', side: 'deles', men: 3, up: 1 }, { ...livre, id: 'galegos', side: 'nossa', men: 2, up: 1 },
      { ...livre, id: 'beira', side: 'livre' }, { ...livre, id: 'areias', side: 'deles', men: 4, up: 1 }
    ];
    old.castile.bands = [{ id: 900, ours: true, men: 3, post: 'areias', x: 100, z: 0, path: [] }, { id: 901, ours: false, men: 9, post: 'galegos', x: 100, z: 0, path: [], raid: true }];
    const h = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, land, old), C = h.castile!;
    expect(C.s.posts.map(p => `${p.id}:${p.side}${p.men}`)).toEqual(['sever:nossa8', 'portagem:nossa2', 'beira:deles4']);
    expect(h.s.soldiers).toBe(4 + 3 + 3);
    expect(C.s.bands.length).toBe(0);
    run(h, 60);
  });
  it('na sala não há vilas nem atalaias', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: () => 0, inBounds: () => true });
    expect(g.castile).toBeUndefined();
    expect(g.goals.some(q => q.id === 'atalaia')).toBe(false);
    expect(g.war.next.kind).toBe('raid');
  });
});
