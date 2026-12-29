import { describe, expect, it } from 'vitest';
import { RESOURCES, emptyStock, type BuildingType } from '../src/sim/data';
import { Game } from '../src/sim/game';
import { TRADE } from '../src/sim/trade';

/** O que saiu do jogo a 25 de dezembro (armas, queijo, azeite, pólvora do armazém e dois privilégios) e o que ficou no seu lugar. */
type G = ConstructorParameters<typeof Game>[2];
const land: G = { slope: () => 0, inBounds: () => true, eras: { from: 0, to: 2 }, charters: true, happenings: true };
const open = (state?: string) => new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, land, state && JSON.parse(state));
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
const ready = (g: Game, type: BuildingType) => { const b = g.build(g.findSpot(type, 60, 0, 500)!); if (typeof b === 'string') throw new Error(`${type}: ${b}`); b.built = 1; g.touch(); return b; };

/** Um jogo da versão 12 com tudo o que entretanto saiu. */
function before() {
  const g = open();
  Object.assign(g.s.stock, { madeira: 300, pedra: 300, pao: 100, moeda: 300 }); g.s.era = 1;
  for (const t of ['casa', 'lenhador', 'pedreira', 'polvorista', 'lagar'] as const) ready(g, t);
  const old = JSON.parse(g.serialize());
  old.version = 12;
  Object.assign(old.stock, { madeira: 10, pedra: 10, moeda: 10, armas: 7, petiscos: 4, azeite: 3, polvora: 8 });
  const [wood, stone, mill] = [old.buildings.find((b: { type: string }) => b.type === 'lenhador'), old.buildings.find((b: { type: string }) => b.type === 'pedreira'), old.buildings.find((b: { type: string }) => b.type === 'polvorista')];
  wood.type = 'armeiro'; stone.type = 'queijaria'; stone.level = 2; stone.fed = 12;
  Object.assign(mill, { workers: 1, working: true, progress: 7 });
  old.charters = ['feira', 'celeiro', 'casamento', 'mestres'];
  Object.assign(old.trade, { giftIn: 30, repeat: 'azeite', ask: { res: 'petiscos', n: 4, left: 60 }, trips: [
    { id: 1, deal: 'azeite', load: { azeite: 4 }, ready: true, t: 0.7, get: { moeda: 16 } },
    { id: 2, deal: 'moeda>armas', load: { moeda: 6 }, ready: false, t: 0, get: { armas: 4 } }
  ] });
  return old;
}

describe('partidas gravadas antes dos cortes', () => {
  it('abrem, e o que saiu do armazém passa a moeda', () => {
    const old = before(), g = open(JSON.stringify(old));
    expect(g.s.version).toBe(13);
    expect(Object.keys(g.s.stock).sort()).toEqual([...RESOURCES].sort());
    // 7 armas, 4 petiscos, 3 de azeite e 8 de pólvora; 2 privilégios; e a moeda da récua que ainda estava a carregar.
    expect(g.s.stock.moeda).toBe(10 + 7 + 2 + 6 + 4 + 2 * 20 + 6);
  });
  it('as oficinas que fecharam devolvem o que custaram, e as outras ficam', () => {
    const old = before(), g = open(JSON.stringify(old));
    expect(g.s.buildings.map(b => b.type).sort()).toEqual(['camara', 'casa', 'lagar', 'polvorista'].filter(t => old.buildings.some((b: { type: string }) => b.type === t)).sort());
    expect(g.s.stock.madeira).toBe(10 + 3 + 4 + 3); expect(g.s.stock.pedra).toBe(10 + 3 + 3 + 4);
    expect(g.s.buildings.find(b => b.type === 'polvorista')).toMatchObject({ workers: 0, working: false });
    expect(g.powder).toBe(true); expect(g.s.charters).toEqual(['feira', 'casamento']);
  });
  it('as récuas e os pedidos do que já não há acabam, e o jogo continua', () => {
    const g = open(JSON.stringify(before()));
    expect(g.trade.s).toMatchObject({ repeat: null, ask: null }); expect(g.trade.s).not.toHaveProperty('giftIn');
    expect(g.trade.s.trips).toHaveLength(1);
    const { unread } = (run(g, 400), { unread: Object.values(g.s.stock).filter(n => !Number.isFinite(n)) });
    expect(unread).toEqual([]); expect(g.trade.s.trips).toHaveLength(0);
    expect(open(g.serialize()).s.stock).toEqual(g.s.stock);
  });
});

describe('o que ficou no lugar', () => {
  it('o armazém tem sete recursos', () => { expect(Object.keys(emptyStock())).toHaveLength(7); });
  it('o lagar dá moeda', () => {
    const g = open(); g.s.era = 1; Object.assign(g.s.stock, { madeira: 100, pedra: 100, pao: 100 }); g.s.trade.truce = 1e9;
    ready(g, 'lagar'); g.s.stock.moeda = 0; run(g, 100);
    expect(g.s.stock.moeda).toBeGreaterThan(1);
  });
  it('nunca há duas visitas à porta da Câmara ao mesmo tempo', () => {
    const g = open(); Object.assign(g.s.stock, { madeira: 300, pedra: 300, pao: 900, moeda: 300 }); g.s.trade.truce = 1e9;
    for (const t of ['casa', 'casa', 'lenhador', 'pedreira', 'padaria', 'mercado'] as const) ready(g, t);
    g.s.trade.done = 1; // já se conhecem
    let guests = 0, asks = 0;
    for (let t = 0; t < 3000; t++) {
      g.step(0.25); g.s.trade.truce = 1e9; g.s.stock.pao = 900;
      const now = !!g.happenings.now, ask = !!g.trade.s.ask;
      expect(now && ask).toBe(false);
      guests += +now; asks += +ask;
    }
    expect(guests).toBeGreaterThan(0); expect(asks).toBeGreaterThan(0);
  });
  it('dizer que não a Castelo de Vide custa o mesmo que não responder', () => {
    const g = open(); g.s.trade.ask = { res: 'pao', n: 8, left: 100 }; g.s.trade.friend = 30;
    g.trade.refuse();
    expect(g.s.trade).toMatchObject({ ask: null, friend: 30 - TRADE.ask.ignore }); expect(g.s.trade.askIn).toBeGreaterThan(60);
    g.trade.refuse(); expect(g.s.trade.friend).toBe(30 - TRADE.ask.ignore);
  });
});
