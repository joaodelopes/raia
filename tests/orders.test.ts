import { describe, it, expect } from 'vitest';
import { advise } from '../src/sim/advice';
import { Game, type Building, type GameEvent } from '../src/sim/game';
import { BUILDINGS, FIELD, LEVELS, UNDO, WALL, type BuildingType, type Resource } from '../src/sim/data';
import { lotCells, type Cell } from '../src/sim/grid';
import { lean } from '../src/sim/war';
import { decodeTown, encodeTown, townBuildings } from '../src/net/snapshot';

const flat = { slope: () => 0, inBounds: () => true };
const newGame = (ground: ConstructorParameters<typeof Game>[2] = flat) => { const g = new Game({ x: 0, z: 0 }, { x: 1000, z: 0 }, ground); Object.assign(g.s.stock, { madeira: 300, pedra: 300, moeda: 300, pao: 500 }); return g; };
const put = (g: Game, type: BuildingType, x: number, z: number) => { const b = g.build(g.findSpot(type, x, z, 500)!) as Building; b.built = 1; g.touch(); return b; };
const run = (g: Game, seconds: number, seen: GameEvent[] = []) => { for (let t = 0; t < seconds; t += 0.25) { g.step(0.25); seen.push(...g.drainEvents()); } return seen; };
const until = (g: Game, max: number, ok: () => boolean) => { for (let t = 0; t < max; t += 0.25) { if (ok()) return true; g.step(0.25); } return ok(); };
const box = (g: Game, a: Cell, b: Cell) => { for (const p of [g.walls.plan(a, b), g.walls.plan(b, a)]) { expect(p.ok).toBe(true); g.walls.add(p.cells); } };
/** Ruas, edifícios e armazém, para comparar antes e depois. */
const shot = (g: Game) => JSON.stringify([g.s.stock, [...g.s.streets].sort(), g.s.buildings.map(b => [b.id, b.type, b.lot, b.level ?? 1]).sort(), [...g.s.walls, ...g.s.wallQueue].sort()]);

describe('desfazer', () => {
  it('devolve o edifício, os materiais e as ruas', () => {
    const g = newGame(), was = shot(g);
    g.build(g.findSpot('casa', 80, 40)!);
    expect(shot(g)).not.toBe(was);
    expect(g.history.undo()).toMatchObject({ kind: 'build' });
    expect(shot(g)).toBe(was);
    expect(g.s.carriers).toHaveLength(0);
    expect(g.history.undo()).toBe('none');
  });
  it('desfaz várias obras, da última para a primeira', () => {
    const g = newGame(), shots: string[] = [];
    const steps: (() => void)[] = [
      () => put(g, 'casa', 80, 40), () => put(g, 'lenhador', 90, -40), () => g.pave(g.roadPlan([0, -9], [9, -9]).cells),
      () => { const a = g.findSpot('casa', 100, 100)!; g.move(g.s.buildings[1].id, a); }, () => g.upgrade(g.s.buildings[2].id),
      () => box(g, [-24, -24], [24, 24]), () => g.demolish(g.s.buildings[2].id)
    ];
    for (const f of steps) { shots.push(shot(g)); f(); }
    // A muralha são dois traços.
    for (let k = steps.length - 1; k >= 0; k--) { if (k === 5) g.history.undo(); g.history.undo(); expect(shot(g), `obra ${k}`).toBe(shots[k]); }
  });
  it('devolve a pedra da muralha já feita, e refaz a que se apagou', () => {
    const g = newGame(), stone = g.s.stock.pedra;
    g.walls.add(g.walls.plan([-10, 12], [10, 12]).cells);
    run(g, 60);
    const n = g.s.walls.length;
    expect(n).toBeGreaterThan(10);
    g.walls.remove(g.s.walls.slice(0, 5));
    expect(g.s.walls.length).toBe(n - 5);
    g.history.undo();
    expect(g.s.walls.length).toBe(n);
    g.history.undo();
    expect(g.walls.at.size).toBe(0);
    expect(Math.abs(g.s.stock.pedra - stone)).toBeLessThanOrEqual(1);
    expect(WALL.perStone).toBe(2);
  });
  it('só dá durante algum tempo, e não com o edifício debaixo de fogo', () => {
    const g = newGame(), b = put(g, 'casa', 80, 40);
    g.s.raids.push({ id: 99, x: b.x + 20, z: b.z, targetId: b.id, strength: 5 });
    expect(g.history.undo()).toBe('no');
    g.s.raids = [];
    g.s.time += UNDO.seconds + 1;
    expect(g.history.last).toBeUndefined();
  });
});

describe('mudar de sítio', () => {
  it('não gasta materiais, mas repete metade da obra', () => {
    const g = newGame(), b = put(g, 'padaria', 80, 40), stock = JSON.stringify(g.s.stock), to = g.findSpot('padaria', -120, 60)!;
    expect(g.move(b.id, to)).toBeNull();
    expect(JSON.stringify(g.s.stock)).toBe(stock);
    expect(b).toMatchObject({ x: to.x, z: to.z, built: 0.5 });
    expect(g.way(b.id).length).toBeGreaterThan(0);
    run(g, BUILDINGS.padaria.buildTime + 40);
    expect(b.built).toBe(1);
  });
  it('pode andar só um passo, por cima do lote onde estava', () => {
    const g = newGame(), b = put(g, 'casa', 80, 40), [i, j, r] = b.lot!;
    g.lift(b.id);
    const next = g.grid.lot('casa', i + 1, j, r);
    expect(g.fault(next)).toBeNull();
    expect(g.move(b.id, next)).toBeNull();
    const own = new Set(lotCells(next));
    expect(g.s.streets.some(k => own.has(k))).toBe(false);
    expect(g.ownerAt(b.x, b.z)).toBe(b.id);
  });
  it('a torre não sai de onde não havia terra nossa sem ela', () => {
    const g = newGame(), b = put(g, 'torre', 600, 0), far = b.x + 200;
    expect(g.inTerritory(far, 0)).toBe(true);
    g.lift(b.id);
    expect(g.inTerritory(far, 0)).toBe(false);
    g.lift();
    expect(g.inTerritory(far, 0)).toBe(true);
    expect(g.move(b.id, g.fit('torre', far, 0))).toBe('territory');
    expect(g.move(g.hall.id, g.fit('casa', 100, 0))).toBe('fixed');
  });
});

describe('níveis dos edifícios', () => {
  it('uma casa melhorada aloja mais gente e custa materiais', () => {
    const g = newGame(), b = put(g, 'casa', 80, 40), room = g.housing, wood = g.s.stock.madeira;
    expect(g.upgrade(b.id)).toBeNull();
    expect(g.s.stock.madeira).toBe(wood - LEVELS.casa![0].cost.madeira!);
    expect(g.upgradeError(b)).toBe('busy');
    const seen = run(g, 30);
    expect(seen.find(e => e.kind === 'upgraded')).toMatchObject({ type: 'casa', level: 2 });
    expect(g.housing).toBe(room - 4 + 6);
    g.upgrade(b.id); run(g, 40);
    expect(g.housing).toBe(room - 4 + 9);
    expect(g.upgradeError(b)).toBe('max');
  });
  it('uma oficina de nível 3 faz o dobro no mesmo tempo, e não para durante as obras', () => {
    const made = (level: number) => { const g = newGame(), b = put(g, 'lenhador', 60, 0); b.level = level; const n = g.s.stock.madeira; run(g, 200); return g.s.stock.madeira - n; };
    const one = made(1);
    expect(made(3)).toBeGreaterThanOrEqual(one * 2 - 2);
    const g = newGame(), b = put(g, 'lenhador', 60, 0);
    run(g, 5); g.upgrade(b.id);
    const n = g.s.stock.madeira; run(g, 24);
    expect(b.up).toBeGreaterThan(0);
    expect(g.s.stock.madeira).toBeGreaterThan(n);
  });
  it('o terceiro nível espera pelo século XVI, quando a partida lá chega', () => {
    const g = newGame({ ...flat, eras: { from: 0, to: 2 } }), b = put(g, 'casa', 80, 40);
    b.level = 2;
    expect(g.upgradeError(b)).toBe('era');
    g.s.era = 1;
    expect(g.upgradeError(b)).toBeNull();
    const m = newGame(), c = put(m, 'casa', 80, 40); c.level = 2; // na sala não há épocas
    expect(m.upgradeError(c)).toBeNull();
  });
  it('torre e quartel melhorados defendem e recrutam mais', () => {
    const g = newGame(), t = put(g, 'torre', 200, 0), q = put(g, 'quartel', 80, 60);
    run(g, 2);
    const d = g.defence, n = g.garrison;
    t.level = 3; q.level = 3; g.touch();
    expect(g.defence).toBe(d + 3);
    expect(g.garrison).toBe(n + 8);
    expect(g.inTerritory(t.x + 400, t.z)).toBe(true);
  });
  it('demolir devolve metade de tudo o que custou', () => {
    const g = newGame(), b = put(g, 'casa', 80, 40);
    b.level = 3;
    const all: Partial<Record<Resource, number>> = g.worth(b), had = g.s.stock.pedra;
    expect(all.pedra).toBe(2 + 3 + 7);
    g.demolish(b.id);
    expect(g.s.stock.pedra).toBe(had + 6);
  });
  it('os rivais veem o nível de cada edifício', () => {
    const g = newGame(), l = [1, 2, 3].map(n => { const b = put(g, 'casa', 60 + n * 30, 40); b.level = n; return b; });
    const seen = townBuildings(decodeTown(encodeTown(g))!, g.grid, 1).filter(b => b.type === 'casa');
    expect(seen.map(b => [b.built, b.level ?? 1])).toEqual([[1, 1], [1, 2], [1, 3]]);
    l[0].built = 0.99;
    expect(townBuildings(decodeTown(encodeTown(g))!, g.grid, 1).find(b => b.type === 'casa')!.built).toBeLessThan(1);
  });
});

describe('ordens à tropa', () => {
  const field = (soldiers: number, strength: number, ground = flat) => {
    const g = newGame(ground);
    g.s.soldiers = soldiers;
    g.s.raids.push({ id: 500, x: 700, z: 0, targetId: g.hall.id, strength });
    return g;
  };
  /** A luta em campo aberto que estiver a decorrer. */
  const clash = (g: Game) => g.s.raids.find(r => r.fight?.field);
  it('esperar num sítio: a luta dá-se lá, longe da vila', () => {
    const g = field(20, 8);
    expect(g.bands.setStand('lanca', { x: 350, z: 20 })).toBeNull();
    expect(until(g, 200, () => !!clash(g))).toBe(true);
    const r = clash(g)!;
    expect(Math.hypot(r.x - 350, r.z - 20)).toBeLessThan(FIELD.reach + 20);
    const coin = g.s.stock.moeda, seen = run(g, 45);
    expect(seen.some(e => e.kind === 'fieldWon')).toBe(true);
    expect(g.s.raids).toHaveLength(0);
    expect(g.s.raidsSurvived).toBe(1);
    expect(g.s.stock.moeda).toBeGreaterThan(coin);
    // Continua no posto, e volta quando se manda.
    run(g, 20);
    expect(Math.hypot(g.bands.list[0].x - 350, g.bands.list[0].z - 20)).toBeLessThan(6);
    g.bands.callBack();
    expect(until(g, 120, () => !g.bands.list.length)).toBe(true);
  });
  it('atacar: vão ao encontro deles e voltam no fim', () => {
    const g = field(20, 6);
    expect(g.war.advance!.odds).toBe(1);
    expect(g.bands.charge()).toBeNull();
    expect(until(g, 90, () => !!clash(g))).toBe(true);
    expect(clash(g)!.x).toBeGreaterThan(250);
    expect(until(g, 200, () => !g.bands.list.length)).toBe(true);
    expect(g.bands.charge()).toBe('none');
  });
  it('perder no campo não perde a vila: eles seguem com menos gente e a tropa foge para casa', () => {
    const g = field(6, 30);
    g.bands.charge();
    until(g, 90, () => !!clash(g));
    const seen = run(g, 42), lost = seen.find(e => e.kind === 'fieldLost');
    expect(lost).toBeDefined();
    expect(g.s.raids[0].strength).toBeLessThan(30);
    expect(g.bands.list.every(b => !b.orders)).toBe(true);
  });
  it('recuar a meio salva os que restam', () => {
    const stay = field(12, 30), go = field(12, 30);
    for (const g of [stay, go]) { g.bands.charge(); until(g, 90, () => !!clash(g)); }
    run(stay, 40);
    run(go, 6); go.bands.callBack();
    expect(clash(go)).toBeUndefined();
    expect(go.ranks).toBeGreaterThan(stay.ranks);
    expect(go.drainEvents().some(e => e.kind === 'retreat')).toBe(true);
    // Voltam para a vila à frente deles, e lutam lá com a defesa toda.
    until(go, 200, () => !!go.s.raids[0]?.fight);
    expect(go.s.raids[0].fight!.field).toBeUndefined();
    expect(go.s.raids[0].fight!.lost).toBeGreaterThan(0);
  });
  it('com a tropa longe, a vila defende-se sem ela, e o aviso lembra que se pode chamar', () => {
    const g = field(20, 5);
    g.bands.setStand('lanca', { x: -500, z: 0 });
    expect(advise(g).find(a => a.id === 'raid')).toMatchObject({ why: 'callHome', fix: { kind: 'home' } });
    expect(until(g, 300, () => !!g.s.raids[0]?.fight)).toBe(true);
    expect(g.s.raids[0].fight!.defence).toBeLessThan(6);
    expect(g.s.raids[0].fight!.lost).toBe(0);
  });
  it('mais alto do que eles, luta-se melhor; o estudo do sítio diz se passam por lá', () => {
    const hill = { ...flat, height: (x: number) => (x > 280 && x < 385 ? 30 : 0) }, g = field(10, 10, hill), low = field(10, 10);
    const a = g.war.survey({ x: 350, z: 0 }), b = low.war.survey({ x: 350, z: 0 });
    expect(a.onWay && b.onWay).toBe(true);
    expect(a.force).toBeGreaterThan(b.force);
    expect(low.war.survey({ x: 350, z: 400 }).onWay).toBe(false);
    expect(low.bands.standError('lanca', { x: 0, z: 0 })).toBe('place');
    low.s.soldiers = 0;
    expect(low.bands.charge()).toBe('men');
  });
  it('um exército que vinha cercar a vila também se pode travar no campo', () => {
    const g = newGame();
    box(g, [-12, -12], [12, 12]);
    g.pave(g.roadPlan([0, -9], [0, -20]).cells);
    g.s.walls = [...g.walls.at]; g.s.wallQueue = []; g.touch();
    g.s.soldiers = 40;
    g.s.raids.push({ id: 7, x: 1500, z: 0, targetId: g.hall.id, strength: 10, siege: { on: false, left: 100, wear: 0 } });
    g.bands.setStand('lanca', { x: 500, z: 0 });
    const seen = run(g, 200);
    expect(seen.some(e => e.kind === 'fieldWon')).toBe(true);
    expect(seen.some(e => e.kind === 'siege')).toBe(false);
  });
  it('com a vila cercada só se sai numa surtida, de que se pode recuar', () => {
    const g = newGame();
    box(g, [-12, -12], [12, 12]);
    g.pave(g.roadPlan([0, -9], [0, -20]).cells);
    g.s.walls = [...g.walls.at]; g.s.wallQueue = []; g.touch();
    g.s.soldiers = 5;
    g.s.raids.push({ id: 7, x: 500, z: 0, targetId: g.hall.id, strength: 10, siege: { on: false, left: 400, wear: 0 } });
    expect(until(g, 200, () => g.war.besieged)).toBe(true);
    expect(g.bands.setStand('lanca', { x: 300, z: 0 })).toBe('siege');
    expect(g.bands.charge()).toBe('siege');
    expect(g.war.sallying).toBe(false); expect(g.war.sortie()).toBeNull(); expect(g.war.sallying).toBe(true);
    expect(until(g, 150, () => !!g.war.camp?.fight)).toBe(true);
    run(g, 3); g.war.retreat();
    expect(g.war.camp!.fight).toBeUndefined();
    expect(g.war.besieged).toBe(true);
  });
});

describe('para que lado pende uma luta', () => {
  it('começa pela força de cada um e acaba do lado de quem ganha', () => {
    expect(lean(10, 10, true, 0)).toBeCloseTo(0.5); expect(lean(20, 10, true, 0)).toBeGreaterThan(lean(10, 20, true, 0));
    for (const [a, b] of [[10, 10], [8, 12], [30, 5]]) { expect(lean(a, b, true, 1)).toBeGreaterThan(0.85); expect(lean(a, b, true, 0.6)).toBeGreaterThan(lean(a, b, true, 0.2)); expect(lean(a, b, false, 0.6)).toBeLessThan(lean(a, b, false, 0.2)); }
  });
});
