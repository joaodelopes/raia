import { describe, expect, it } from 'vitest';
import { DAY, hourAt } from '../src/daylight';
import { furnish, type Yard } from '../src/game/decor';
import { DANCE, Folk, streetsBetween, type Mood, type Place, type Town } from '../src/game/folk';
import { cellOf, keyOf } from '../src/sim/grid';

const c = (k: number) => { const [i, j] = cellOf(k); return { x: i * 7, z: j * 7 }; };
/** Uma rua direita com casas dos dois lados, uma fonte e um mercado ao fundo. */
function town(fire = false): Town {
  const way = (n: number) => Array.from({ length: n }, (_, k) => keyOf(0, -2 - k));
  const at = (id: number, type: Place['type'], n: number, side: number): Place => ({ id, type, way: way(n), door: { x: side * 5, z: (-1 - n) * 7 } });
  return { places: [{ id: 0, type: 'largo', way: way(1), door: c(keyOf(0, -2)) }, at(1, 'camara', 1, 0), at(2, 'casa', 3, 1), at(3, 'casa', 5, -1), at(4, 'fonte', 6, 1), at(5, 'mercado', 9, -1), at(6, 'padaria', 12, 1)], center: c, fire: fire ? { x: 7, z: -21 } : null, square: (u, v) => ({ x: -7 + 14 * u, z: -21 + 7 * v }) };
}
const mood = (o: Partial<Mood> = {}): Mood => ({ people: 24, late: false, foes: [], topics: ['pao'], ...o });
const run = (f: Folk, secs: number, m: Mood, each?: () => void) => { for (let i = 0; i < secs * 10; i++) { f.sync(0.1, m); each?.(); } };

describe('o dia', () => {
  it('é de dia quase sempre, doura à tarde, e a noite passa', () => {
    const h = Array.from({ length: DAY.len }, (_, t) => hourAt(t));
    expect(h.filter(q => q.night < 0.05).length).toBeGreaterThan(DAY.len * 0.65);
    expect(hourAt(DAY.night + 6).night).toBe(1); expect(hourAt(0).night).toBe(0); expect(hourAt(DAY.gold + 20).gold).toBeGreaterThan(0.8);
    expect(hourAt(5).mist).toBe(1); expect(hourAt(120).mist).toBe(0); expect(hourAt(DAY.night + 6).mist).toBe(0); // neblina só de manhã
    for (const q of h) for (const v of [q.night, q.gold, q.high]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
  it('muda sem saltos, também de um dia para o outro', () => {
    for (let t = 0; t < DAY.len * 2; t++) { const a = hourAt(t), b = hourAt(t + 1); for (const k of ['night', 'gold', 'swing', 'high', 'mist'] as const) expect(Math.abs(a[k] - b[k]), `${k} ${t}`).toBeLessThan(0.14); }
  });
});

describe('os enfeites da vila', () => {
  const streets = new Set(Array.from({ length: 16 }, (_, k) => keyOf(0, -2 - k))), lots = new Map<number, number>();
  for (const [id, i, j] of [[1, 1, -4], [2, -2, -7], [3, 1, -11]]) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) lots.set(keyOf(i + a, j + b), id);
  const wall = new Set(Array.from({ length: 20 }, (_, k) => keyOf(6, -k)));
  const yard: Yard = { streets, lots, free: (i, j) => !wall.has(keyOf(i, j)), steep: () => false, walled: (i, j) => wall.has(keyOf(i + 1, j)), noble: new Set() };
  it('nunca ficam na rua, num edifício nem na muralha', () => {
    const l = furnish(yard, 200);
    expect(l.length).toBeGreaterThan(20);
    for (const p of l) { const k = keyOf(Math.round(p.gx / 7), Math.round(p.gz / 7)); expect(k).toBe(p.cell); expect(streets.has(k) || lots.has(k) || wall.has(k), `${p.name} ${p.gx},${p.gz}`).toBe(false); }
  });
  it('são sempre os mesmos para a mesma vila, e respeitam o máximo', () => {
    expect(furnish(yard, 200)).toEqual(furnish(yard, 200));
    expect(furnish(yard, 12).length).toBeLessThanOrEqual(12);
  });
});

describe('o povo', () => {
  it('vai de um edifício a outro só até à rua que têm em comum', () => {
    expect(streetsBetween([1, 2, 3, 4], [1, 2, 7])).toEqual([4, 3, 2, 7]);
    expect(streetsBetween([1, 2], [1, 2, 3])).toEqual([2, 3]);
    expect(streetsBetween([1], [1])).toEqual([1]);
    expect(streetsBetween([], [1, 2])).toEqual([1, 2]);
  });
  it('sai de casa, anda pelas ruas, entra nas portas e para à conversa', () => {
    const f = new Folk(3), seen = new Set<string>(); let said = 0;
    f.setTown(town());
    run(f, 240, mood(), () => { for (const p of f.people) { seen.add(p.mode); if (p.say) { said++; expect(p.say).toBe('pao'); } expect(Number.isFinite(p.x + p.z + p.yaw)).toBe(true); expect(Math.abs(p.x)).toBeLessThan(13); } });
    expect(f.people.length).toBe(24); expect(f.dogs.length).toBe(3);
    for (const m of ['anda', 'dentro', 'fica', 'fala', 'brinca']) expect(seen, m).toContain(m);
    expect(said).toBeGreaterThan(3); expect(seen).not.toContain('danca');
  });
  it('à noite dança à volta da fogueira, e de manhã volta à vida', () => {
    const f = new Folk(3), T = town(true);
    f.setTown(T); run(f, 60, mood()); run(f, 45, mood({ late: true }));
    const ring = f.people.filter(p => p.mode === 'danca');
    expect(ring.length).toBeGreaterThan(5); expect(ring.length).toBeLessThanOrEqual(DANCE.most);
    for (const p of ring) expect(Math.abs(Math.hypot(p.x - T.fire!.x, p.z - T.fire!.z) - DANCE.r)).toBeLessThan(1.5);
    expect(f.people.filter(p => p.kid && p.mode !== 'dentro').length).toBe(0);
    T.fire = null; run(f, 30, mood());
    expect(f.people.some(p => p.mode === 'danca')).toBe(false); expect(f.people.some(p => p.mode === 'brinca')).toBe(true);
  });
  it('quem é tocado para e acena, e depois continua o caminho', () => {
    const f = new Folk(3); f.setTown(town()); run(f, 30, mood());
    const p = f.people.find(q => q.mode === 'anda')!, { x, z, at } = p;
    f.greet(p.id, 1); f.greet(p.id, 1); run(f, 3, mood());
    expect(p.mode).toBe('acena'); expect([p.x, p.z]).toEqual([x, z]);
    run(f, 1.5, mood()); expect(['anda', 'fala']).toContain(p.mode); expect(p.at).toBe(at);
  });
  it('foge dos inimigos e só volta quando eles se vão', () => {
    const f = new Folk(3); f.setTown(town()); run(f, 30, mood());
    run(f, 14, mood({ foes: [{ x: 0, z: -40, r: 300 }] }));
    expect(f.people.filter(p => p.mode !== 'dentro' && p.mode !== 'brinca').length).toBe(0);
    run(f, 30, mood()); expect(f.people.some(p => p.mode === 'anda')).toBe(true);
  });
  it('se lhe demolirem o destino, volta ao largo; recolher esvazia as ruas', () => {
    const f = new Folk(3), T = town(); f.setTown(T); run(f, 60, mood());
    f.setTown({ ...T, places: T.places.slice(0, 2) }); run(f, 20, mood());
    for (const p of f.people) expect([0, 1]).toContain(p.at);
    const out = f.clear(); expect(out.length).toBeGreaterThan(0); expect(f.people.length).toBe(0);
  });
});
