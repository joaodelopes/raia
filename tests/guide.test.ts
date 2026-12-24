import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { BALANCE } from '../src/sim/data';
import { GUIDE, GuideLine, stepAt, type Watch } from '../src/sim/guide';
import { LEVELS } from '../src/sim/levels';
import { CHAPTERS } from '../src/sim/chapters';
import { pt, en } from '../src/textos-guia';

const flat = { slope: () => 0, inBounds: () => true };
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const still: Watch = { x: 0, z: 0, radius: 150 };

/** Quem faz só o que o guia pede, a demorar `pause` segundos em cada gesto. Devolve os passos por que passou. */
function follow(g: Game, pause: number) {
  const line = new GuideLine(g), w = { ...still }, seen: string[] = [];
  let waited = 0;
  for (let n = 0; line.step && n < 400; n++) {
    const s = line.step, q = line.wants;
    if (seen.at(-1) !== s.id) seen.push(s.id);
    line.look({ ...w });
    if (q && !line.lacks.length) { const r = g.build(g.findSpot(q.type, g.hall.x, g.hall.z, 300)!); expect(typeof r === 'string' ? `${q.type}: ${r}` : 'ok').toBe('ok'); }
    else if (q) waited += pause;
    else if (s.id === 'ver') w.x += 40;
    run(g, pause);
    if (line.look({ ...w })) line.next();
  }
  return { line, seen, waited };
}

describe('guia dos primeiros minutos', () => {
  it('passa por todos os passos, sem ficar à espera de materiais, muito antes da primeira incursão', () => {
    for (const level of LEVELS) {
      const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...flat, level }), { line, seen, waited } = follow(g, 8);
      expect(line.step).toBeNull();
      expect(seen).toEqual(GUIDE.map(s => s.id));
      expect(waited).toBeLessThan(90);
      expect(g.s.time).toBeLessThan(BALANCE.firstRaidGrace);
      expect(g.s.stock.pao).toBeGreaterThan(0);
      // Os batedores foram vencidos sem estragos, e as incursões a sério continuam todas por vir.
      expect(g.s.raids.length).toBe(0);
      expect([g.s.raidCount, g.s.raidsSurvived]).toEqual([0, 0]);
      expect(g.s.buildings.every(b => !b.fire && !b.hurt)).toBe(true);
      expect(g.grit.value).toBe(100);
    }
  });
  it('serve também no começo de cada capítulo', () => {
    for (const c of CHAPTERS) {
      const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...flat, start: c.start, goals: c.goals, eras: c.eras });
      expect(follow(g, 8).line.step).toBeNull();
    }
  });
  it('os batedores perdem sempre, com sorte ou com azar, e mesmo sem a torre', () => {
    for (let seed = 1; seed < 30; seed++) {
      const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat); g.s.seed = seed;
      const men = g.s.soldiers;
      const r = g.war.scouts();
      expect(g.war.eta(r)).toBeLessThan(60);
      run(g, 120);
      expect(g.s.raids.length).toBe(0);
      expect([g.grit.value, g.s.soldiers]).toEqual([100, men]);
    }
  });
  it('não repete o que já está feito, nem aceita um passo por fazer', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat), line = new GuideLine(g);
    expect(line.look(still)).toBe(false);
    expect(line.look({ ...still, x: 30 })).toBe(false);
    expect(line.look({ ...still, x: 70 })).toBe(true);
    for (const type of ['lenhador', 'pedreira', 'casa'] as const) g.build(g.findSpot(type, 60, 0, 300)!);
    line.next(); expect(line.step!.id).toBe('casas');
    expect(line.wants).toEqual({ type: 'casa', have: 1, n: 2 });
    for (const type of ['casa', 'quinta', 'padaria', 'torre'] as const) g.build(g.findSpot(type, 60, 0, 300)!);
    // A torre já está no mapa, mas ainda em obras.
    line.next(); expect(line.step!.id).toBe('torre');
    expect([line.wants, line.waiting, line.look(still)]).toEqual([null, true, false]);
    run(g, 200); expect(line.look(still)).toBe(true);
    // O ataque põe-se a caminho sozinho, e o passo acaba com ele.
    line.next(); expect(line.step!.id).toBe('ataque');
    expect(line.look(still)).toBe(false);
    expect(g.s.raids.length).toBe(1);
    expect(line.look(still)).toBe(false);
    run(g, 120); expect(line.look(still)).toBe(true);
    line.next(); expect(line.step).toBeNull();
  });
  it('quem já aguentou uma incursão a sério não precisa da outra', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat);
    g.s.raidCount = 1;
    expect(new GuideLine(g, stepAt('ataque')).step).toBeNull();
  });
  it('mostra o ecrã aos poucos e retoma no passo onde ia, mesmo no guia antigo', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat);
    expect(new GuideLine(g).shown).toEqual([]);
    expect(new GuideLine(g, 1).shown).toEqual(['build']);
    expect(new GuideLine(g, stepAt('ataque')).shown).toEqual(['build', 'time', 'food', 'castile']);
    g.s.stock.madeira = 0.5;
    expect(new GuideLine(g, 1).lacks).toEqual([['madeira', 2]]);
    for (const [old, now] of [['mover', 'ver'], ['pedreira', 'casas'], ['castela', 'torre'], ['pao', 'pao']]) expect(GUIDE[stepAt(old)].id).toBe(now);
    for (const none of [null, 'feito']) expect(stepAt(none)).toBe(-1);
  });
  it('tem todos os textos nas duas línguas', () => {
    for (const s of GUIDE) for (const d of [pt, en] as Record<string, string>[]) {
      expect(d['gd_' + s.id]).toBeTruthy();
      for (const k of s.build?.map(([b]) => b) ?? [s.id]) expect(d['gx_' + k]).toBeTruthy();
    }
  });
});
