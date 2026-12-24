import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { CHARTERS, PATH_BUILDING, SETS } from '../src/sim/charters';
import { MARVAO } from '../src/sim/castile';
import { BUILDINGS, type BuildingType } from '../src/sim/data';
import { STEPS } from '../src/sim/pride';
import { dictionary } from '../src/i18n';
import { CHARTER_MEDAL } from '../src/game/medals';
import { TRADE } from '../src/sim/trade';
import { around } from './bot';

type G = ConstructorParameters<typeof Game>[2];
const land: G = { slope: () => 0, inBounds: () => true, eras: { from: 0, to: 2 }, raia: around(MARVAO, { x: 2741, z: -513 }) };
const newGame = (more: Partial<G> = {}, state?: string) => { const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...land, ...more }, state && JSON.parse(state)); if (!state) Object.assign(g.s.stock, { madeira: 300, pedra: 300, pao: 300, moeda: 300, armas: 50 }); return g; };
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const ready = (g: Game, type: BuildingType) => { const b = g.build(g.findSpot(type, 60, 0, 500)!); if (typeof b === 'string') throw new Error(b); b.built = 1; g.touch(); return b; };
const town = (more?: Partial<G>) => { const g = newGame(more); for (const t of ['casa', 'casa', 'lenhador', 'pedreira'] as const) ready(g, t); return g; };

describe('privilégios', () => {
  it('são grupos de três, um de cada caminho, e há tantos como degraus de prestígio', () => {
    expect(SETS).toHaveLength(STEPS.length);
    for (const k of SETS.keys()) expect(CHARTERS.filter(c => c.set === k).map(c => c.path).sort()).toEqual(['comercio', 'diplomacia', 'guerra']);
  });
  it('uma fonte chega para o primeiro, e el-rei avisa uma vez', () => {
    const g = town(); run(g, 1); expect(g.charters.due).toBeUndefined(); expect(g.charters.choose('feira')).toBe('none');
    ready(g, 'fonte'); g.drainEvents(); run(g, 2);
    expect(g.charters.due).toBe(0);
    expect(g.drainEvents().filter(e => e.kind === 'charterDue')).toHaveLength(1);
  });
  it('com o guia no ecrã ninguém chama', () => {
    const g = town(); ready(g, 'fonte'); g.charters.quiet = true; g.drainEvents(); run(g, 2); expect(g.drainEvents().some(e => e.kind === 'charterDue')).toBe(false);
  });
  it('cada degrau dá um, para sempre: primeiro os da época, depois os outros', () => {
    const g = town(), f = ready(g, 'fonte');
    expect(g.charters.choose('casamento')).toBe('none'); // ainda não é a vez dele
    expect(g.charters.choose('feira')).toBeNull();
    expect(g.charters.due).toBeUndefined(); expect(g.charters.choose('fama')).toBe('none'); // falta prestígio
    ready(g, 'pelourinho'); ready(g, 'cruzeiro'); ready(g, 'jardim');
    expect(g.pride.level).toBe(2); expect(g.charters.due).toBe(3); // na Idade Média ainda não há os do século XVI
    g.s.era = 2; expect(g.charters.due).toBe(1);
    expect(g.charters.choose('casamento')).toBeNull(); expect(g.charters.due).toBeUndefined();
    g.demolish(f.id); expect(newGame({}, g.serialize()).charters.mine.map(c => c.id)).toEqual(['feira', 'casamento']);
  });
  it('cada caminho abre o seu edifício', () => {
    for (const c of CHARTERS.filter(q => q.set === 0)) {
      const g = town(), type = PATH_BUILDING[c.path]; ready(g, 'fonte');
      expect(BUILDINGS[type].charter).toBe(c.path);
      expect(g.build(g.findSpot(type, 60, 0, 500)!)).toBe('era'); expect(g.canPlace(type, 80, 40)).toBe('era');
      g.charters.choose(c.id);
      for (const t of Object.values(PATH_BUILDING)) expect(g.allows(t)).toBe(t === type);
      ready(g, type);
    }
  });
  it('tudo tem nome, explicação e medalhão nas duas línguas', () => {
    for (const d of Object.values(dictionary)) for (const c of CHARTERS) for (const k of [`k_${c.id}`, `kh_${c.id}`]) expect((d as Record<string, string>)[k], k).toBeTruthy();
    for (const c of CHARTERS) expect(CHARTER_MEDAL[c.id]).toContain('<svg');
  });
});

describe('o que cada privilégio dá', () => {
  /** Uma vila na época do privilégio, com e sem ele. */
  const pair = (id: string) => [false, true].map(yes => { const g = town(), c = CHARTERS.find(q => q.id === id)!; g.s.era = SETS[c.set].era ?? 0; if (yes) g.s.charters = [id]; return g; });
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
    ready(a, 'fonte'); a.charters.choose('alcanizes');
    expect(a.trade.s.friend).toBe(was + 20); expect(a.trade.truceCost).toBe(Math.round(price / 2)); expect(a.war.next.seconds).toBeGreaterThan(wait);
    const [c, d] = pair('casamento'); expect(d.trade.giftFriend).toBe(Math.round(TRADE.gift.friend * 1.5)); expect(c.trade.giftFriend).toBe(TRADE.gift.friend);
    const [e, f] = pair('franca'); expect(f.trade.allies).toBe(e.trade.allies + 9); expect(f.war.defence).toBe(e.war.defence + 9);
    ready(d, 'paco'); d.s.trade.friend = 0; run(d, 121); expect(d.trade.s.friend).toBeCloseTo(3, 0);
  });
  it('os que servem em qualquer época', () => {
    const at = (id: string, k: 'carry' | 'growth' | 'upgrade' | 'build' | 'bread' | 'train') => pair(id)[1].charters.times(k);
    expect([at('calcada', 'carry'), at('guarda', 'train'), at('fama', 'growth'), at('oficios', 'upgrade'), at('mestres', 'build'), at('celeiro', 'bread')]).toEqual([1.6, 1.4, 0.7, 0.6, 1.5, 0.7]);
  });
});
