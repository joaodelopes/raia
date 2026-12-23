import { describe, expect, it } from 'vitest';
import { LORD_MEDAL, TROPHY_MEDAL } from '../src/game/medals';
import { dictionary } from '../src/i18n';
import { join } from '../src/net/room';
import { Table, type TableSetup } from '../src/net/table';
import { decodeTown, encodeTown } from '../src/net/snapshot';
import { Brain, LORDS, lordOf } from '../src/sim/brain';
import { BUILDINGS, RESOURCES } from '../src/sim/data';
import { Game, type GameState } from '../src/sim/game';
import { RIVAL } from '../src/sim/rivals';
import { TROPHIES, TROPHY, scoreOf, trophies } from '../src/sim/score';
import { SEATS } from '../src/sim/seats';

const land = (seat: number) => ({ slope: () => 0, inBounds: () => true, foreign: (x: number, z: number) => { const d = Math.hypot(x - SEATS[seat].x, z - SEATS[seat].z); return SEATS.some((q, k) => k !== seat && Math.hypot(x - q.x, z - q.z) < d); } });
const make = (seat: number, was?: GameState) => new Game(SEATS[seat], { x: SEATS[seat].x + 1300, z: SEATS[seat].z }, land(seat), was);
const setup = (foes: string[], more: Partial<TableSetup> = {}): TableSetup => ({ seat: 0, name: 'Eu', land: '', minutes: 45, level: 'dificil', foes: foes.map((lord, k) => ({ lord, seat: k + 1, name: lord })), ...more });
/** Uma mesa com o meu jogo já ligado, sem ninguém a jogar por mim. */
const open = (s: TableSetup) => { const t = new Table(s); t.settle(make); const me = make(0); join(me, t.session, SEATS, true); return { t, me }; };
const pass = (q: ReturnType<typeof open>, seconds: number, each?: () => void) => { for (let k = 0; k < seconds && !q.t.session.fin; k += 0.25) { q.t.advance(0.25); q.me.step(0.25); each?.(); } };

describe('troféus', () => {
  const q = open(setup(['bento', 'gil'])), [a, b] = q.t.foes, held = (g: Game) => trophies(g.s.rivals!.held ?? 0).map(t => t.id);
  for (const f of q.t.foes) f.brain!.think = () => {}; // quietos: só conta o que aqui se lhes der
  const wait = () => pass(q, 4);
  it('são de quem tem mais, a partir de um mínimo', () => {
    for (const g of [q.me, a.game!, b.game!]) g.s.stock.moeda = 10;
    wait(); expect(held(q.me)).not.toContain('tesouro');
    q.me.s.stock.moeda = TROPHIES[1].least + 60; wait();
    expect(held(q.me)).toEqual(['tesouro']); expect(scoreOf(q.me).trofeus).toBe(TROPHY.points); expect(q.t.session.players.get(a.session.id)!.held).toBe(0);
  });
  it('tiram-se com uma décima parte a mais, e voltam da mesma maneira', () => {
    a.game!.s.stock.moeda = 105; wait(); expect(held(q.me)).toContain('tesouro'); // mais, mas não chega
    q.me.drainEvents(); a.game!.s.stock.moeda = 130; wait();
    expect([held(q.me), held(a.game!)]).toEqual([[], ['tesouro']]);
    expect(q.me.drainEvents().find(e => e.kind === 'trophy')).toMatchObject({ id: 'tesouro', got: false, from: a.session.id });
    q.me.s.stock.moeda = 200; wait(); expect([held(q.me), held(a.game!)]).toEqual([['tesouro'], []]);
  });
  it('quem fica abaixo do mínimo perde-o, e dois iguais não o têm os dois', () => {
    q.me.s.stock.moeda = 0; a.game!.s.stock.moeda = 0; wait(); expect(held(q.me)).toEqual([]);
    for (const g of [q.me, a.game!, b.game!]) g.s.stock.moeda = 90;
    wait(); expect([q.me, a.game!, b.game!].filter(g => held(g).includes('tesouro')).length).toBe(1);
  });
});

describe('chegar aos pontos não chega: é preciso aguentá-los', () => {
  it('a contagem recomeça se os pontos se perderem', () => {
    const { t } = open(setup(['bento'])), S = t.session, go = (s: number, pts: number) => { for (let k = 0; k < s; k += 0.25) { t.advance(0.25); S.reach(pts, RIVAL.points, RIVAL.hold); } };
    for (const f of t.foes) f.brain!.think = () => {};
    go(5, RIVAL.points); expect(S.leader).toMatchObject({ me: true }); expect(t.foes[0].session.leader).toMatchObject({ id: S.id, me: false });
    go(RIVAL.hold - 20, RIVAL.points + 3); expect(S.fin).toBeNull();
    go(1, RIVAL.points - 1); expect(S.leader).toBeNull();
    go(RIVAL.hold - 5, RIVAL.points); expect(S.fin).toBeNull();
    go(12, RIVAL.points); expect(S.fin).toMatchObject({ id: S.id, time: false });
  });
});

describe('vilas do computador', () => {
  it('jogam uma partida inteira com as regras de toda a gente, e alguém ganha', () => {
    const q = open(setup(['urraca', 'gil', 'fuas']));
    pass(q, 45 * 60, () => { for (const f of q.t.foes) for (const r of RESOURCES) expect(f.game!.s.stock[r]).toBeGreaterThanOrEqual(0); });
    const fin = q.t.session.fin!;
    expect(fin.time).toBe(false); expect(fin.points).toBeGreaterThanOrEqual(RIVAL.points); expect(fin.at).toBeGreaterThan(15 * 60);
    for (const f of q.t.foes) { expect(scoreOf(f.game!).total).toBeGreaterThan(60); expect(f.game!.s.buildings.length).toBeGreaterThan(25); expect(f.session.fin!.id).toBe(fin.id); }
  }, 60000);
  it('as fáceis demoram mais a crescer do que as difíceis', () => {
    const at = (level: 'facil' | 'dificil') => { const q = open(setup(['lourenco'], { level })); pass(q, 900); return scoreOf(q.t.foes[0].game!).total; };
    expect(at('dificil')).toBeGreaterThan(at('facil') + 20);
  }, 30000);
  it('uma partida gravada a meio continua onde ia', () => {
    const q = open(setup(['jacinta', 'gil'])); pass(q, 600);
    const s = JSON.parse(JSON.stringify(q.t.save())), t = new Table(s.setup, s); t.settle(make);
    expect(t.session.match).toBe(q.t.session.match); expect(Math.abs(t.session.elapsed - q.t.session.elapsed)).toBeLessThan(5);
    t.foes.forEach((f, k) => { expect(f.game!.s.buildings.length).toBe(q.t.foes[k].game!.s.buildings.length); expect(f.session.seat).toBe(k + 1); expect(f.brain!.mind.t).toBeCloseTo(q.t.foes[k].brain!.mind.t); });
    for (let k = 0; k < 1200; k++) t.advance(0.25);
    expect(t.foes[0].game!.s.time).toBeGreaterThan(890); expect(t.session.players.size).toBe(2);
  }, 30000);
  it('não se deixam enganar nas trocas', () => {
    const g = make(1), b = new Brain(g, lordOf('gil'), 'normal', () => []); Object.assign(g.s.stock, { madeira: 50, pedra: 4, moeda: 50, pao: 40 });
    expect(b.fair(['madeira', 1], ['madeira', 1])).toBe(false); expect(b.fair(['madeira', 5], ['moeda', 20])).toBe(false);
    expect(b.fair(['pedra', 10], ['madeira', 10])).toBe(true); expect(b.fair(['pedra', 10], ['moeda', 49])).toBe(false);
  });
  it('quem gosta de paz aceita tréguas', () => {
    const q = open(setup(['bento'])); pass(q, 5); q.me.rivals!.offerPeace(q.t.foes[0].session.id); pass(q, 40);
    expect(q.me.s.rivals!.truces[q.t.foes[0].session.id]).toBeGreaterThan(0);
  });
});

it('a planta de uma vila leva todos os edifícios que se podem fazer na sala', () => {
  const g = make(0); Object.assign(g.s.stock, { madeira: 999, pedra: 999, moeda: 999 });
  const types = (Object.keys(BUILDINGS) as (keyof typeof BUILDINGS)[]).filter(t => BUILDINGS[t].buildable && !BUILDINGS[t].stages && !BUILDINGS[t].era && !BUILDINGS[t].charter);
  for (const t of types) { const b = g.build(g.findSpot(t, g.hall.x + 60, g.hall.z, 600)!); if (typeof b === 'string') throw new Error(b); b.built = 1; }
  g.touch();
  const town = decodeTown(encodeTown(g))!;
  expect(town.buildings.map(b => b.type).sort()).toEqual([...types].sort());
  expect(town.buildings.map(b => b.lot)).toEqual(g.s.buildings.filter(b => b.lot && b.type !== 'camara').map(b => b.lot!.map(v => v + 0)));
});
it('senhores e troféus têm nome, feitio e cara nas duas línguas', () => {
  for (const d of Object.values(dictionary)) for (const k of [...LORDS.flatMap(l => [`ld_${l.id}`, `lx_${l.id}`]), ...TROPHIES.flatMap(t => [`tr_${t.id}`, `trh_${t.id}`])]) expect((d as Record<string, string>)[k], k).toBeTruthy();
  for (const l of LORDS) { expect(LORD_MEDAL[l.id]).toContain('<svg'); expect((dictionary.pt as Record<string, string>)[`ld_${l.id}`].length).toBeLessThanOrEqual(16); } // cabe no nome da sala
  for (const t of TROPHIES) expect(TROPHY_MEDAL[t.id]).toContain('<svg');
});
