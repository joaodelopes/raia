import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { BUILDINGS, START_STOCK, type BuildingType } from '../src/sim/data';
import { HAPPENINGS, LUCK, SPELLS } from '../src/sim/happenings';
import { SEASONS, YEAR, seasonAt } from '../src/sim/seasons';
import { MARVAO } from '../src/sim/castile';
import { around } from './bot';
import { dictionary } from '../src/i18n';

const land = { slope: () => 0, inBounds: () => true, eras: { from: 0, to: 2 }, happenings: true, land: 'marvao', raia: around(MARVAO, { x: 2741, z: -513 }) };
const newGame = (more = {}, state?: string) => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...land, ...more }, state ? JSON.parse(state) : undefined);
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const ready = (g: Game, type: BuildingType) => { const p = g.findSpot(type, 60, 0, 400)!, was = { ...g.s.stock }; Object.assign(g.s.stock, { madeira: 500, pedra: 500, moeda: 500 }); const b = g.build(p); if (typeof b === 'string') throw new Error(b); Object.assign(g.s.stock, was); b.built = 1; b.workers = BUILDINGS[type].workers; g.touch(); return b; };

describe('estações do ano', () => {
  it('seguem-se por ordem, a partir daquela em que a partida começa', () => {
    expect([0, 1, 2, 3, 4].map(n => seasonAt(n * YEAR.season + 1).index)).toEqual([0, 1, 2, 3, 0]);
    expect(seasonAt(1, 3).index).toBe(3);
    expect(seasonAt(YEAR.season - YEAR.turn / 2).turn).toBeCloseTo(0.5);
    expect(seasonAt(YEAR.season / 2).turn).toBe(0);
  });
  it('ao longo do ano nenhuma oficina ganha nem perde', () => {
    for (const type of ['quinta', 'corticeiro', 'lagar'] as const) expect(SEASONS.reduce((n, s) => n + s.work[type]!, 0)).toBeCloseTo(4);
    expect(SEASONS.reduce((n, s) => n + s.threat, 0)).toBeCloseTo(4);
    expect(Math.abs(SEASONS.reduce((n, s) => n + s.growth, 0) - 4)).toBeLessThan(0.05);
  });
  it('o verão enche o celeiro e o inverno quase o esvazia', () => {
    const grain = (season: number) => { const g = newGame({ season, happenings: false }); ready(g, 'quinta'); run(g, 175); return g.s.stock.cereal; };
    expect(grain(1)).toBeGreaterThan(grain(3) * 2);
  });
  it('avisa quando muda, e Castela tem menos pressa no inverno', () => {
    const g = newGame({ happenings: false }); run(g, YEAR.season + 1);
    expect(g.drainEvents().filter(e => e.kind === 'season')).toEqual([{ kind: 'season', index: 1 }]);
    const eta = (season: number) => { const q = newGame({ season }); return q.war.next.seconds; };
    expect(eta(3)).toBeGreaterThan(eta(1) * 1.2);
  });
});

describe('acontecimentos', () => {
  it('cada um tem pelo menos duas escolhas, e a última está sempre ao alcance', () => {
    for (const h of HAPPENINGS) {
      expect(h.choices.length, h.id).toBeGreaterThan(1);
      const last = h.choices.at(-1)!;
      expect(last.cost ?? last.needs, h.id).toBeUndefined();
      for (const c of h.choices) if (c.then) expect(HAPPENINGS.find(q => q.id === c.then)?.chained, h.id).toBe(true);
    }
  });
  it('estão todos escritos nas duas línguas', () => {
    for (const d of Object.values(dictionary)) for (const h of HAPPENINGS) {
      const keys = [`h_${h.id}`, `ht_${h.id}`, ...h.choices.flatMap((c, k) => [`hc_${h.id}_${k}`, `hr_${h.id}_${k}`, ...(c.luck ? [`hr_${h.id}_${k}b`] : [])])];
      for (const k of keys) expect(d[k as keyof typeof d], k).toBeTruthy();
    }
    for (const d of Object.values(dictionary)) for (const k of [...Object.keys(SPELLS).map(q => 'sp_' + q), ...SEASONS.flatMap(q => ['s_' + q.id, 'sd_' + q.id])]) expect(d[k as keyof typeof d], k).toBeTruthy();
  });
  it('aparecem com a vila em paz; sem resposta, fica a última escolha', () => {
    const g = newGame();
    run(g, LUCK.first - 2); expect(g.happenings.now).toBeUndefined();
    run(g, 4); expect(g.happenings.now).toBeDefined();
    const id = g.happenings.now!.id;
    g.war.delay(2000); // sem incursões pelo meio
    run(g, LUCK.answer + 1);
    const e = g.drainEvents().find(q => q.kind === 'chosen');
    expect(e).toMatchObject({ id, choice: HAPPENINGS.find(h => h.id === id)!.choices.length - 1, auto: true });
  });
  it('não aparecem com castelhanos a caminho, com o guia no ecrã, nem na sala', () => {
    const g = newGame(); g.happenings.quiet = true; run(g, LUCK.first + 60); expect(g.happenings.now).toBeUndefined();
    const h = newGame(); h.war.spawn(); h.s.happenings = { ...h.happenings.s, next: 1 }; h.step(0.25); h.step(0.25); expect(h.happenings.now).toBeUndefined();
    const room = newGame({ happenings: false }); run(room, LUCK.first + 60); expect(room.s.happenings).toBeUndefined();
  });
  it('uma escolha custa, dá, mexe com a amizade e com Castela, e pode ter consequências', () => {
    const g = newGame(); run(g, 10);
    g.happenings.start('contrabando');
    expect(g.happenings.error(g.happenings.now!.choices[1])).toBeNull();
    const coin = g.s.stock.moeda, eta = g.war.next.seconds;
    expect(g.happenings.choose(2)).toBeNull();
    expect(g.s.stock.moeda).toBe(coin + 12);
    expect(g.war.next.seconds).toBeLessThan(eta - 45);
    expect(g.happenings.s.later).toEqual([{ id: 'fiscal', in: LUCK.later }]);
    run(g, LUCK.later + 5);
    expect(g.happenings.now?.id).toBe('fiscal');
    g.s.stock.moeda = 2;
    expect(g.happenings.choose(0)).toBe('cost');
    expect(g.happenings.now?.id).toBe('fiscal');
  });
  it('um encanto dura o seu tempo: com baldes ninguém trabalha, com seca a quinta quase para', () => {
    const g = newGame({ season: 1 }), b = ready(g, 'quinta');
    g.happenings.start('seca'); g.happenings.choose(2);
    expect(g.pace('quinta')).toBeCloseTo(1.6 * 0.4); expect(g.pace('moinho')).toBe(1);
    g.happenings.start('fogo'); g.happenings.choose(0);
    const was = b.progress; g.step(0.25); g.step(0.25); expect(b.progress).toBe(was === 0 ? b.progress : was);
    expect(g.pace('moinho')).toBe(0);
    run(g, 41); expect(g.pace('moinho')).toBe(1); expect(g.drainEvents().some(e => e.kind === 'spellOver' && e.id === 'baldes')).toBe(true);
  });
  it('cada um só aparece na sua estação, na sua época e na sua terra', () => {
    const fits = (id: string, g: Game) => g.happenings.fits(HAPPENINGS.find(h => h.id === id)!);
    expect(fits('castanhas', newGame({ season: 2 }))).toBe(true);
    expect(fits('castanhas', newGame({ season: 2, land: 'elvas' }))).toBe(false);
    expect(fits('castanhas', newGame({ season: 1 }))).toBe(false);
    expect(fits('marinheiro', newGame())).toBe(false);
    const g = newGame(); g.s.era = 1; expect(fits('marinheiro', g)).toBe(true);
    expect(fits('fiscal', g)).toBe(false);
  });
  it('fica gravado: a pergunta, o que dura e o que ainda há de vir', () => {
    const g = newGame(); run(g, 5); g.happenings.start('contrabando'); g.happenings.choose(2); g.happenings.start('lobos');
    const h = newGame({}, g.serialize());
    expect(h.happenings.now?.id).toBe('lobos'); expect(h.happenings.s.later).toHaveLength(1);
    expect(START_STOCK.moeda + 12).toBe(h.s.stock.moeda);
  });
});
