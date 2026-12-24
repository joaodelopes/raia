import { describe, expect, it } from 'vitest';
import { CAPTAIN, LEADERS, heads } from '../src/sim/bands';
import type { BuildingType } from '../src/sim/data';
import { Game, type Building } from '../src/sim/game';
import { MEAL, TREATS } from '../src/sim/meals';
import { BOONS, STEPS } from '../src/sim/pride';
import { BOON_MEDAL, LEADER_MEDAL } from '../src/game/medals';
import { dictionary } from '../src/i18n';

type G = ConstructorParameters<typeof Game>[2];
const land: G = { slope: () => 0, inBounds: () => true };
const newGame = (state?: string) => { const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, land, state && JSON.parse(state)); if (!state) Object.assign(g.s.stock, { madeira: 300, pedra: 300, pao: 200, moeda: 200 }); return g; };
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const ready = (g: Game, type: BuildingType): Building => { const b = g.build(g.findSpot(type, 60, 0, 500)!); if (typeof b === 'string') throw new Error(`${type}: ${b}`); b.built = 1; g.touch(); return b; };

describe('merenda das oficinas', () => {
  const made = (meal?: 'pao' | 'petisco') => {
    const g = newGame(), b = ready(g, 'pedreira'); g.s.stock.queijo = 20; g.s.trade.truce = 1e9;
    g.meals.set(b.id, meal); run(g, 5); g.s.stock.pedra = 0; run(g, 240);
    return { n: g.s.stock.pedra, g };
  };
  it('com pão trabalha-se mais depressa, e com petiscos ainda mais', () => {
    const none = made(), bread = made('pao'), treat = made('petisco');
    expect(bread.n / none.n).toBeGreaterThan(MEAL.pace.pao - 0.25); expect(treat.n / none.n).toBeGreaterThan(MEAL.pace.petisco - 0.3);
    expect(treat.g.s.stock.queijo).toBeLessThan(20); expect(none.g.s.stock.queijo).toBe(20);
  });
  it('o pão da gente nunca se dá às oficinas', () => {
    const g = newGame(), b = ready(g, 'pedreira'); g.s.stock.pao = 3; g.meals.set(b.id, 'pao'); run(g, 3);
    expect(b.fed ?? 0).toBe(0); expect(g.meals.has('pao')).toBe(false);
  });
  it('só merenda quem tem oficina', () => {
    const g = newGame(), b = ready(g, 'fonte'), c = ready(g, 'casa'); g.meals.setAll('pao');
    expect([b.meal, c.meal]).toEqual([undefined, undefined]);
  });
});

describe('prestígio', () => {
  it('o segundo igual conta metade, e o que ardeu não conta', () => {
    const g = newGame(), a = ready(g, 'fonte');
    expect(g.pride.value).toBe(4); expect(g.pride.next('fonte')).toBe(2);
    ready(g, 'fonte'); expect(g.pride.value).toBe(6);
    a.hurt = 0.9; expect(g.pride.value).toBeLessThan(6);
  });
  it('cada degrau dá uma benfeitoria para sempre', () => {
    const g = newGame();
    expect(g.pride.due).toBe(false); expect(g.pride.choose('fama')).toBe('none');
    const f = ready(g, 'fonte'); ready(g, 'pelourinho'); ready(g, 'cruzeiro'); g.step(0.25);
    expect(g.pride.value).toBeGreaterThanOrEqual(STEPS[0]); expect(g.drainEvents().some(e => e.kind === 'prideDue')).toBe(true);
    expect(g.pride.choose('fama')).toBe(null); expect(g.pride.due).toBe(false); expect(g.charters.times('growth')).toBeCloseTo(0.7);
    g.demolish(f.id); const h = newGame(g.serialize());
    expect(h.pride.mine.map(b => b.id)).toEqual(['fama']); expect(h.pride.due).toBe(false);
  });
});

describe('capitães e companhias', () => {
  const troop = () => { const g = newGame(); ready(g, 'quartel').paused = true; g.s.soldiers = 12; g.s.corps = { besta: 4, cavalo: 2 }; g.s.trade.truce = 1e9; return g; };
  it('contratam-se com moeda, até ao limite', () => {
    const g = newGame(); expect(g.bands.hireError()).toBe('barracks');
    const h = troop(), coin = h.s.stock.moeda;
    expect(h.bands.hire('lopo')).toBe(null); expect(h.bands.hire('lopo')).toBe('none'); expect(h.bands.hire('mem')).toBe(null); expect(h.bands.hire('brites')).toBe('limit');
    expect(coin - h.s.stock.moeda).toBe(CAPTAIN.cost[0] + CAPTAIN.cost[1]);
    h.s.boons = ['capitao']; expect(h.bands.limit).toBe(CAPTAIN.most + 1); expect(h.bands.hire('brites')).toBe(null);
  });
  it('quem sai não guarda a vila, e quem volta junta-se à guarnição', () => {
    const g = troop(); g.bands.hire('lopo'); const [c] = g.bands.captains;
    g.bands.setSize(c.id, 6); expect(g.bands.order(c.id, 'hold', { x: 200, z: 60 })).toBe(null);
    expect(g.s.soldiers).toBe(6); expect(heads(c.men)).toBe(6); expect(g.ranks).toBe(12);
    run(g, 60); expect(Math.hypot(c.x - 200, c.z - 60)).toBeLessThan(5);
    const h = newGame(g.serialize()); expect(h.ranks).toBe(12); expect(h.bands.away.length).toBe(1);
    g.bands.recall(c.id); run(g, 60);
    expect(g.s.soldiers).toBe(12); expect(c.out).toBe(false); expect(g.corps).toEqual({ lanca: 6, besta: 4, cavalo: 2 });
  });
  it('Lopo anda mais depressa do que a tropa', () => {
    const g = troop(); g.bands.hire('lopo'); const [c] = g.bands.captains; g.bands.setSize(c.id, 12);
    expect(g.bands.speed(c)).toBeGreaterThan(g.bands.speed({ ...c, who: undefined }) * 1.3);
  });
  it('soldados escolhidos a dedo vão para onde se manda, e juntam-se uns aos outros', () => {
    const g = troop(), a = g.bands.detach({ lanca: 2, besta: 1, cavalo: 0 })!, b = g.bands.detach({ lanca: 0, besta: 0, cavalo: 2 })!;
    expect(g.s.soldiers).toBe(7); expect(g.bands.detach({ lanca: 99, besta: 0, cavalo: 0 }) === null || g.ranks === 12).toBe(true);
    g.bands.order(a, 'hold', { x: 150, z: 0 }); g.bands.merge(b, a);
    expect(g.bands.of(b)).toBeUndefined(); expect(g.bands.of(a)!.men).toMatchObject({ besta: 1, cavalo: 2 }); expect(g.ranks).toBe(12);
  });
  it('uma companhia luta sozinha e outra vai ajudá-la', () => {
    const g = troop(); g.s.soldiers = 20; g.bands.hire('mem'); g.bands.hire('brites'); g.s.trade.truce = 0;
    const [m, b] = g.bands.captains; g.bands.setSize(m.id, 5); g.bands.setSize(b.id, 8);
    g.war.spawn(); const r = g.s.raids[0]; Object.assign(r, { strength: 6, x: 400, z: 0, path: undefined });
    expect(g.bands.order(m.id, 'attack', undefined, r.id)).toBe(null);
    for (let t = 0; t < 120 && !r.fight; t += 0.25) g.step(0.25);
    expect(r.fight?.parts?.map(p => p.id)).toEqual([m.id]); const alone = r.fight!.defence;
    Object.assign(b, { x: r.x + 60, z: r.z }); g.bands.order(b.id, 'attack', undefined, r.id); Object.assign(b, { x: r.x + 10, z: r.z });
    g.step(0.25); g.step(0.25);
    expect(r.fight!.parts!.length).toBe(2); expect(r.fight!.defence).toBeGreaterThan(alone);
    const before = g.ranks; run(g, 60);
    expect(g.s.raids.includes(r)).toBe(false); expect(g.ranks).toBeLessThanOrEqual(before); expect(g.s.soldiers).toBeGreaterThanOrEqual(7); // a guarnição nem saiu
  });
});

describe('gravações e textos', () => {
  it('uma partida da versão 8 abre no mesmo objetivo', () => {
    const g = newGame(), old = JSON.parse(g.serialize()); delete old.boons; delete old.bands;
    for (const [n, id] of [[5, 'defesa'], [6, 'castelo'], [7, 'muralhas']] as const) {
      const h = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, land, { ...old, version: 8, goal: n });
      expect([h.s.version, h.goals[h.s.goal].id]).toEqual([10, id === 'defesa' ? h.goals.filter(q => !q.since)[5].id : h.goals.filter(q => !q.since)[n].id]);
    }
  });
  it('tudo tem nome, explicação e medalhão nas duas línguas', () => {
    for (const d of Object.values(dictionary)) {
      const has = (k: string) => expect((d as Record<string, string>)[k], k).toBeTruthy();
      for (const b of BOONS) { has(`bo_${b.id}`); has(`boh_${b.id}`); }
      for (const l of LEADERS) { has(`cap_${l.id}`); has(`capx_${l.id}`); }
      for (const r of TREATS) has(`r_${r}`);
    }
    for (const b of BOONS) expect(BOON_MEDAL[b.id]).toContain('<svg'); for (const l of LEADERS) expect(LEADER_MEDAL[l.id]).toContain('<svg');
  });
});
