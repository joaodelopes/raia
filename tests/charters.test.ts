import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { CHARTERS, PATH_BUILDING } from '../src/sim/charters';
import { MARVAO } from '../src/sim/castile';
import { BUILDINGS, type BuildingType } from '../src/sim/data';
import { GOALS, GOALS_V7 } from '../src/sim/goals';
import { TRADE } from '../src/sim/trade';
import { around } from './bot';

type G = ConstructorParameters<typeof Game>[2];
const land: G = { slope: () => 0, inBounds: () => true, eras: { from: 0, to: 2 }, charters: true, raia: around(MARVAO, { x: 2741, z: -513 }) };
const newGame = (more: Partial<G> = {}, state?: string) => { const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...land, ...more }, state && JSON.parse(state)); if (!state) Object.assign(g.s.stock, { madeira: 300, pedra: 300, pao: 300, moeda: 300, armas: 50 }); return g; };
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const ready = (g: Game, type: BuildingType) => { const b = g.build(g.findSpot(type, 60, 0, 500)!); if (typeof b === 'string') throw new Error(b); b.built = 1; g.touch(); return b; };
const town = (more?: Partial<G>) => { const g = newGame(more); for (const t of ['casa', 'casa', 'lenhador', 'pedreira'] as const) ready(g, t); return g; };

describe('privilégios', () => {
  it('há três por época, um de cada caminho', () => {
    for (const era of [0, 1, 2]) expect(CHARTERS.filter(c => c.era === era).map(c => c.path).sort()).toEqual(['comercio', 'diplomacia', 'guerra']);
  });
  it('el-rei só dá pela vila quando já há alguma coisa feita, e avisa uma vez', () => {
    const g = newGame(); run(g, 1); expect(g.charters.due).toBeUndefined();
    for (const t of ['casa', 'casa', 'lenhador', 'pedreira'] as const) ready(g, t);
    g.drainEvents(); run(g, 2);
    expect(g.charters.due).toBe(0);
    expect(g.drainEvents().filter(e => e.kind === 'charterDue')).toHaveLength(1);
  });
  it('com o guia no ecrã, ou na sala, ninguém chama', () => {
    const g = town(); g.charters.quiet = true; g.drainEvents(); run(g, 2); expect(g.drainEvents().some(e => e.kind === 'charterDue')).toBe(false);
    expect(town({ charters: false }).charters.due).toBeUndefined();
  });
  it('escolhe-se um por época, para sempre', () => {
    const g = town();
    expect(g.charters.choose('casamento')).toBe('none'); // ainda não é a vez dele
    expect(g.charters.choose('feira')).toBeNull();
    expect(g.charters.choose('ordem')).toBe('none');
    g.s.era = 2; expect(g.charters.due).toBe(1);
    expect(g.charters.choose('casamento')).toBeNull(); expect(g.charters.due).toBe(2);
    expect(newGame({}, g.serialize()).charters.mine.map(c => c.id)).toEqual(['feira', 'casamento']);
  });
  it('cada caminho abre o seu edifício', () => {
    for (const c of CHARTERS.filter(q => !q.era)) {
      const g = town(), type = PATH_BUILDING[c.path];
      expect(BUILDINGS[type].charter).toBe(c.path);
      expect(g.build(g.findSpot(type, 60, 0, 500)!)).toBe('era'); expect(g.canPlace(type, 80, 40)).toBe('era');
      g.charters.choose(c.id);
      for (const t of Object.values(PATH_BUILDING)) expect(g.allows(t)).toBe(t === type);
      ready(g, type);
    }
  });
  it('os objetivos seguem o caminho escolhido', () => {
    const g = town(), at = GOALS.findIndex(q => q.id === 'via0');
    expect(g.goals[at].id).toBe('via0');
    g.charters.choose('ordem');
    expect(g.goals[at].id).toBe('via0_guerra'); expect(g.goals[at].tasks[0]).toMatchObject({ type: 'comenda' });
    expect(g.goals).toHaveLength(GOALS.length);
  });
  it('uma partida gravada antes de haver privilégios continua no mesmo objetivo', () => {
    const g = newGame();
    for (const id of ['materiais', 'comercio', 'castelo', 'polvora', 'praca']) {
      const h = newGame({}, JSON.stringify({ ...g.s, version: 7, goal: GOALS_V7.indexOf(id) }));
      expect(h.goals[h.s.goal].id).toBe(id);
      expect(newGame({}, h.serialize()).s.goal).toBe(h.s.goal);
    }
    const won = newGame({}, JSON.stringify({ ...g.s, version: 7, goal: GOALS_V7.length, won: true })); run(won, 1); expect(won.s.goal).toBe(GOALS.length);
  });
});

describe('o que cada privilégio dá', () => {
  /** Uma vila na época do privilégio, com e sem ele. */
  const pair = (id: string) => [false, true].map(yes => { const g = town(), c = CHARTERS.find(q => q.id === id)!; g.s.era = c.era; if (yes) g.s.charters = [id]; return g; });
  it('comércio: récuas, trocas, portagens e soldo', () => {
    const [a, b] = pair('feira'); for (const g of [a, b]) ready(g, 'mercado');
    expect(b.trade.mules).toBe(a.trade.mules + 1); expect(b.trade.gain(b.trade.deal('cortica')).moeda).toBeGreaterThan(a.trade.gain(a.trade.deal('cortica')).moeda!);
    ready(b, 'estalagem'); expect(b.trade.mules).toBe(a.trade.mules + 2);
    const [c, d] = pair('portoseco'); expect(d.pace('mercado')).toBeCloseTo(c.pace('mercado') * 1.4); expect(d.pace('padaria')).toBe(c.pace('padaria'));
    const [e, f] = pair('assento'), camp = [e, f].map(g => ready(g, 'quartel'));
    expect(e.inputs(camp[0])!.moeda).toBe(2); expect(f.inputs(camp[1])!.moeda).toBeUndefined();
  });
  it('guerra: cavaleiros, ordenanças e fortificação', () => {
    const [a, b] = pair('ordem'), q = [a, b].map(g => ready(g, 'quartel'));
    expect(b.inputs(q[1])).toEqual(a.inputs(q[0])); expect(b.pace('quartel')).toBeGreaterThan(a.pace('quartel'));
    expect(a.inputs(ready(a, 'cavalos'))!.moeda).toBe(5); expect(b.inputs(ready(b, 'comenda'))!.moeda).toBe(3);
    const [c, d] = pair('ordenancas'); c.s.settlers = d.s.settlers = 26; expect(d.defence).toBe(c.defence + 5);
    const [e, f] = pair('fortificacao'); expect(f.rampart).toBe(e.rampart + 5); expect(f.walls.perStone).toBe(e.walls.perStone * 2);
  });
  it('diplomacia: amizade, tréguas, gente e aliados', () => {
    const [a] = pair('alcanizes'), was = a.trade.s.friend, price = a.trade.truceCost, wait = a.war.next.seconds;
    a.charters.choose('alcanizes');
    expect(a.trade.s.friend).toBe(was + 20); expect(a.trade.truceCost).toBe(Math.round(price / 2)); expect(a.war.next.seconds).toBeGreaterThan(wait);
    const [c, d] = pair('casamento'); expect(d.trade.giftFriend).toBe(Math.round(TRADE.gift.friend * 1.5)); expect(c.trade.giftFriend).toBe(TRADE.gift.friend);
    const [e, f] = pair('franca'); expect(f.trade.allies).toBe(e.trade.allies + 9); expect(f.war.defence).toBe(e.war.defence + 9);
    ready(d, 'paco'); d.s.trade.friend = 0; run(d, 121); expect(d.trade.s.friend).toBeCloseTo(3, 0);
  });
});
