import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { BALANCE } from '../src/sim/data';
import { GUIDE, GuideLine, type Watch } from '../src/sim/guide';
import { LEVELS } from '../src/sim/levels';
import { CHAPTERS } from '../src/sim/chapters';
import { pt, en } from '../src/textos-guia';

const flat = { slope: () => 0, inBounds: () => true };
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const still: Watch = { x: 0, z: 0, radius: 150, drawn: 0 };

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
    else if (s.id === 'mover') w.x += 40;
    else if (s.id === 'zoom') w.radius *= 0.8;
    else if (s.id === 'estrada') w.drawn++;
    else if (s.read) line.pass();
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
      expect(g.s.raids.length).toBe(0);
      expect(g.s.stock.pao).toBeGreaterThan(0);
    }
  });
  it('serve também no começo de cada capítulo', () => {
    for (const c of CHAPTERS) {
      const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...flat, start: c.start, goals: c.goals, eras: c.eras });
      expect(follow(g, 8).line.step).toBeNull();
    }
  });
  it('não repete o que já está feito, nem aceita um passo por fazer', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat), line = new GuideLine(g);
    expect(line.look(still)).toBe(false);
    expect(line.look({ ...still, x: 30 })).toBe(false);
    expect(line.look({ ...still, x: 70 })).toBe(true);
    for (const type of ['lenhador', 'pedreira', 'casa'] as const) g.build(g.findSpot(type, 60, 0, 300)!);
    line.next(); expect(line.step!.id).toBe('zoom');
    expect(line.look(still)).toBe(false);
    expect(line.look({ ...still, radius: 220 })).toBe(true);
    // O lenhador já está no mapa, mas ainda em obras.
    line.next(); expect(line.step!.id).toBe('obra');
    expect(line.look(still)).toBe(false);
    run(g, 40); expect(line.look(still)).toBe(true);
    line.next(); expect(line.step!.id).toBe('casas');
    expect(line.wants).toEqual({ type: 'casa', have: 1, n: 2 });
  });
  it('mostra o ecrã aos poucos e retoma no passo onde ia', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat);
    expect(new GuideLine(g).shown).toEqual([]);
    expect(new GuideLine(g, 2).shown).toEqual(['build']);
    expect(new GuideLine(g, 8).shown).toEqual(['build', 'time', 'food', 'castile']);
    g.s.stock.madeira = 0.5;
    const line = new GuideLine(g, 2);
    expect(line.lacks).toEqual([['madeira', 2]]);
  });
  it('tem todos os textos nas duas línguas', () => {
    for (const s of GUIDE) for (const d of [pt, en] as Record<string, string>[]) {
      expect(d['gd_' + s.id]).toBeTruthy();
      for (const k of s.id === 'pao' ? s.build!.map(([b]) => b) : [s.id]) expect(d['gx_' + k]).toBeTruthy();
    }
  });
});
