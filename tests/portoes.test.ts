import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { MARVAO, RAIA } from '../src/sim/castile';
import { cellOf, keyOf, type Cell } from '../src/sim/grid';

const near = <T extends { x: number; z: number }>(l: T[]) => l.map(p => ({ ...p, x: p.x - 2741, z: p.z + 513 }));
const land = { slope: () => 0, inBounds: () => true, eras: { from: 0, to: 2 }, raia: { posts: near(MARVAO.posts), villages: near(MARVAO.villages) } };
/** Vila murada em quadrado, com uma rua a sair por um lado, e outra muralha maior à volta se `twice`. */
function town(twice = false) {
  const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, land);
  for (const r of Object.keys(g.s.stock)) g.s.stock[r as 'pao'] = 900;
  g.s.settlers = 20; g.s.soldiers = 12;
  for (const t of ['casa', 'casa', 'quartel'] as const) { const b = g.build(g.findSpot(t, 30, 20, 60)!); if (typeof b === 'object') b.built = 1; }
  const box = (n: number) => { const a: Cell = [-n, -n], b: Cell = [n, n]; for (const p of [g.walls.plan(a, b), g.walls.plan(b, a)]) g.walls.add(p.cells); };
  box(16); if (twice) box(24);
  g.pave(g.roadPlan([0, -3], [0, -28]).cells);
  g.s.walls = [...g.s.walls, ...g.s.wallQueue]; g.s.wallQueue = [];
  g.touch(); g.drainEvents(); g.castile!.s.moveIn = 1e9;
  return g;
}
/** Está em cima de pedra (as portas não contam, a não ser que `shut`). */
const onStone = (g: Game, p: { x: number; z: number }, shut = false) => { const k = keyOf(...g.grid.cellAt(p.x, p.z)); return g.walls.built.has(k) && (shut || !g.streets.has(k)); };
const line = (g: Game, from: { x: number; z: number }, path: { x: number; z: number }[], shut = false) => {
  let hit = 0, a = from;
  for (const b of path) { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)); for (let k = 0; k <= n; k++) if (onStone(g, { x: a.x + ((b.x - a.x) * k) / Math.max(1, n), z: a.z + ((b.z - a.z) * k) / Math.max(1, n) }, shut)) hit++; a = b; }
  return hit;
};

describe('portões', () => {
  it('a tropa entra e sai pela porta, venha de onde vier', () => {
    for (const twice of [false, true]) {
      const g = town(twice);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, from = { x: Math.cos(a) * 1300, z: Math.sin(a) * 1300 }, way = g.war.way(from);
        expect(way.length).toBeGreaterThan(1);
        expect(line(g, from, way)).toBe(0);
      }
    }
  });
  it('os inimigos nem pelas portas: vão até ao lado de fora da primeira', () => {
    const g = town(true), e = g.walls.gateFrom({ x: 900, z: 300 })!;
    expect(g.walls.inner.has(keyOf(...e.out))).toBe(false);
    expect(g.walls.inner.has(keyOf(...e.in))).toBe(true);
    g.s.raidCount = 1; g.war.spawn();
    const r = g.s.raids[0]; r.strength = 3; let stone = 0;
    for (let t = 0; t < 900 && g.s.raids.includes(r) && !r.fight; t += 0.25) { g.step(0.25); if (onStone(g, r, true)) stone++; }
    expect(r.fight).toBeDefined(); expect(r.gate).toEqual(e.gate); expect(stone).toBe(0);
  });
  it('uma muralha sem porta nenhuma também tem por onde se atacar', () => {
    const g = town(), k = [...g.walls.built].filter(q => g.streets.has(q));
    expect(k.length).toBeGreaterThan(0);
    for (const q of k) g.streets.delete(q);
    expect(g.walls.gateFrom({ x: 900, z: 0 })).toBeNull();
    const e = g.walls.wayIn({ x: 900, z: 0 })!;
    expect(g.walls.built.has(keyOf(...e.gate))).toBe(true); expect(g.walls.inner.has(keyOf(...e.out))).toBe(false);
  });
  it('de um lado ao outro da muralha não se vê a direito, a não ser pela porta', () => {
    const g = town(), [i, j] = cellOf(g.walls.gates()[0]), c = g.grid.center(i, j);
    expect(g.walls.clear({ x: 0, z: 60 }, { x: 0, z: 300 })).toBe(false);
    expect(g.walls.clear({ x: c.x, z: c.z - 20 }, { x: c.x, z: c.z + 20 })).toBe(true);
    expect(g.walls.clear({ x: c.x, z: c.z - 20 }, { x: c.x, z: c.z + 20 }, true)).toBe(false);
  });
});

describe('de onde vem Castela', () => {
  it('o exército sai da vila dele e chega ao sítio do alarme quando a incursão começa', () => {
    const g = town(), C = g.castile!, v = C.source, far = Math.hypot(v.x - g.s.raidSpawn.x, v.z - g.s.raidSpawn.z);
    g.s.time = 3000; g.s.threat = 0;
    let first: { x: number; z: number } | null = null, last = first, step = 0;
    for (let t = 0; t < 2500 && !g.s.raids.length; t += 0.5) {
      g.step(0.5);
      const c = g.war.column;
      if (c && last) step = Math.max(step, Math.hypot(c.x - last.x, c.z - last.z));
      if (c) { first ??= c; last = c; }
    }
    expect(Math.hypot(first!.x - v.x, first!.z - v.z)).toBeLessThan(60);
    expect(Math.hypot(last!.x - g.s.raids[0].x, last!.z - g.s.raids[0].z)).toBeLessThan(60);
    expect(step).toBeLessThan(far / 2); // (só dá um salto quando a estação muda a pressa deles; o desenho vai lá ter a passo)
    expect(g.war.eta(g.s.raids[0])).toBeGreaterThan(60);
  });
  it('cada vila tomada é um caminho a menos; com todas, acaba a guerra e ganha-se', () => {
    const g = town(), C = g.castile!;
    g.s.era = 2; C.newEra(); g.s.time = 3000;
    const take = (id: string) => Object.assign(C.post(id), { side: 'nossa', men: 2 });
    take('casinas');
    for (g.s.raidCount = 0; g.s.raidCount < 9; g.s.raidCount++) expect(C.source.id).not.toBe('casinas');
    expect(C.s.over).toBeUndefined();
    g.war.spawn(); take('fontanera'); g.s.trade.truce = 50;
    g.step(0.1); expect(g.s.won).toBe(false);
    take('huertas'); Object.assign(C.post('beira'), { side: 'deles', men: 3, up: 1 });
    g.step(0.1);
    expect(C.s.over).toBe(true); expect(g.s.won).toBe(true); expect(g.s.path).toBe('guerra');
    expect(g.drainEvents().map(e => e.kind)).toEqual(expect.arrayContaining(['conquest', 'victory']));
    expect(g.s.raids).toEqual([]); expect(C.post('beira').side).toBe('livre'); expect(g.war.next.seconds).toBe(Infinity); expect(g.war.column).toBeNull();
    for (let t = 0; t < 1800; t += 0.5) g.step(0.5);
    const kinds = g.drainEvents().map(e => e.kind);
    for (const k of ['raidIncoming', 'siegeIncoming', 'postAttack', 'conquest', 'victory'] as const) expect(kinds).not.toContain(k);
    expect(C.s.bands.filter(b => !b.ours)).toEqual([]);
    // E fica assim ao voltar a abrir.
    const h = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, land, JSON.parse(JSON.stringify(g.s)));
    h.step(1); expect(h.war.over).toBe(true); expect(h.drainEvents().map(e => e.kind)).not.toContain('victory');
  });
  it('uma torre livre ocupa-se com gente que vem a pé da vila', () => {
    const g = town(), C = g.castile!, to = C.wish!, v = C.sites.villages.find(q => q.lane === to.lane)!;
    C.s.moveIn = 0; g.s.time = 100; g.step(0.1);
    const b = C.s.bands.find(q => q.post === to.id)!;
    expect(Math.hypot(b.x - v.x, b.z - v.z)).toBeLessThan(5);
    expect(RAIA.road).toBeGreaterThan(5);
  });
});
