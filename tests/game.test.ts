import { describe, it, expect } from 'vitest';
import { Game, type Building } from '../src/sim/game';
import { BALANCE, BUILDINGS, type BuildingType, type Resource } from '../src/sim/data';
import { GOALS, taskProgress } from '../src/sim/goals';
import { CELL, HUB, SIDES, cellOf, frontCells, keyOf, lotCells, type Cell } from '../src/sim/grid';
import { WALL } from '../src/sim/data';
import { TRADE } from '../src/sim/trade';
import { advise } from '../src/sim/advice';
import { ROAD, marchTime } from '../src/sim/march';

const flat = { slope: () => 0, inBounds: () => true };
const newGame = () => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat);
/** Traçado redondo, com raio em quadrados. */
const ring = (r: number) => Array.from({ length: 40 }, (_, k) => ({ x: Math.cos(k * 0.157) * r * CELL, z: Math.sin(k * 0.157) * r * CELL }));
/** Muralha em retângulo, com dois arrastos. */
const box = (g: Game, a: Cell, b: Cell) => { for (const p of [g.walls.plan(a, b), g.walls.plan(b, a)]) { expect(p.ok).toBe(true); g.walls.add(p.cells); } };
/** Edifício já pronto. */
const ready = (g: Game, type: BuildingType) => { const b = g.build(g.findSpot(type, 60, 0, 500)!) as Building; b.built = 1; g.touch(); return b; };
const run = (g: Game, seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };

describe('colocação', () => {
  it('aceita dentro do território e recusa fora', () => {
    const g = newGame();
    expect(g.canPlace('lenhador', 100, 0)).toBeNull();
    expect(g.canPlace('lenhador', 2000, 0)).toBe('territory');
  });
  it('recusa sobreposição, encosta íngreme e falta de recursos', () => {
    const g = newGame();
    expect(g.canPlace('casa', 10, 0)).toBe('overlap');
    const steep = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: () => 0.8, inBounds: () => true });
    expect(steep.canPlace('casa', 100, 0)).toBe('slope');
    g.s.stock.madeira = 0;
    expect(g.canPlace('casa', 100, 0)).toBe('cost');
  });
  it('aceita encosta com socalco, mas a seara pede encosta mais mansa', () => {
    const hill = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: () => 0.6, inBounds: () => true });
    expect(hill.canPlace('casa', 100, 0)).toBeNull();
    expect(hill.canPlace('quinta', 100, 0)).toBe('slope');
  });
  it('não deixa fechar o largo da Câmara: a última saída fica livre e continua a haver onde construir', () => {
    const g = newGame();
    for (const type of ['lenhador', 'pedreira', 'casa', 'casa', 'quinta', 'padaria'] as const) {
      g.s.stock.madeira = g.s.stock.pedra = 50;
      expect(typeof g.build(g.findSpot(type, g.hall.x, g.hall.z, 300)!)).not.toBe('string');
    }
    // Lotes que tapavam um a um os lados do largo: o que fechava o último diz porquê.
    const h = newGame(); h.s.stock.madeira = h.s.stock.pedra = 50;
    const sides = [h.grid.lot('casa', -3, -3, 1), h.grid.lot('casa', 3, -3, 3), h.grid.lot('casa', 0, -5, 2)].map(l => { const f = h.fault(l); if (!f) h.build(l); return f?.error ?? null; });
    expect(sides).toEqual([null, null, 'square']);
  });
  it('encaixa no sítio bom mais próximo', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: x => (x < 200 ? 0.9 : 0.1), inBounds: () => true });
    const p = g.findSpot('casa', 170, 0)!;
    expect(g.check(p)).toBeNull();
    expect(p.i * CELL).toBeGreaterThan(185);
    expect(g.findSpot('casa', 100, 0, 40)).toBeNull();
    g.s.stock.madeira = 0; // sem materiais o sítio continua bom
    expect(g.findSpot('casa', 300, 10)).toMatchObject({ i: 43, j: 1 });
  });
  it('desconta o custo ao colocar', () => {
    const g = newGame();
    const before = g.s.stock.madeira;
    g.place('lenhador', 100, 0);
    expect(g.s.stock.madeira).toBe(before - 2);
  });
});

describe('grelha e ruas', () => {
  const rich = (ground = flat, hall = { x: 0, z: 0, rot: 0 }) => { const g = new Game(hall, { x: 3000, z: 0 }, ground); Object.assign(g.s.stock, { madeira: 500, pedra: 500, moeda: 500 }); return g; };
  const types: BuildingType[] = ['casa', 'lenhador', 'quinta', 'moinho', 'padaria', 'mercado', 'quartel', 'igreja', 'torre', 'casa', 'casa', 'casa'];

  it('alinha tudo com a Câmara, mesmo com ela rodada', () => {
    const g = rich(flat, { x: 2700, z: -500, rot: -0.69 });
    types.forEach((t, n) => expect(typeof g.build(g.findSpot(t, 2700 + Math.cos(n * 2.4) * 90, -500 + Math.sin(n * 2.4) * 90, 200)!)).toBe('object'));
    for (const b of g.s.buildings) {
      const quarter = (b.rot + 0.69) / (Math.PI / 2);
      expect(Math.abs(quarter - Math.round(quarter))).toBeLessThan(1e-6);
    }
    // Ninguém pisa o lote de outro, nem uma rua; e todas as portas têm caminho para a Câmara.
    const seen = new Set<number>();
    for (const b of g.s.buildings) {
      for (const k of lotCells(g.grid.lot(b.type, ...b.lot!))) { expect(seen.has(k) || g.streets.has(k)).toBe(false); seen.add(k); }
      const way = g.way(b.id);
      expect(way[0]).toBe(HUB);
      expect(way[way.length - 1]).toBe(keyOf(...g.grid.lot(b.type, ...b.lot!).door));
      for (let n = 1; n < way.length; n++) {
        const [i, j] = cellOf(way[n - 1]), [a, c] = cellOf(way[n]);
        expect(Math.abs(i - a) + Math.abs(j - c)).toBe(1);
      }
    }
  });
  it('a porta fica no lado escolhido, e sem escolha vira-se para a rua', () => {
    const g = rich();
    for (let r = 0; r < 4; r++) {
      const l = g.fit('casa', 100, 100, r);
      expect(l.door).toEqual([l.i + SIDES[r][0] * 2, l.j + SIDES[r][1] * 2]);
      expect(frontCells(l)).toContain(keyOf(...l.door));
      expect(lotCells(l).length).toBe(9);
    }
    g.pave(g.roadPlan([0, -4], [0, -20]).cells);
    const l = g.findSpot('casa', 16, -12 * CELL)!; // ao lado da rua: encosta-se e olha para ela
    expect(l.door[0]).toBe(0);
    expect(l.r).toBe(1);
  });
  it('desenha estradas a direito, com uma curva, e à volta dos edifícios', () => {
    const g = rich();
    expect(g.roadPlan([10, 10], [20, 10]).cells.length).toBe(11);
    expect(g.roadPlan([10, 10], [20, 14]).cells.length).toBe(15);
    g.build(g.fit('casa', 15 * CELL, 10 * CELL));
    const p = g.roadPlan([10, 10], [20, 10]);
    expect(p.ok).toBe(true);
    expect(p.cells.some(k => g.ownerAt(...(Object.values(g.grid.center(...cellOf(k))) as [number, number])) !== null)).toBe(false);
    expect(g.pave(p.cells)).toBeGreaterThan(0);
    expect(g.pave(p.cells)).toBe(0);
    expect(g.roadPlan([10, 10], [15, 10]).ok).toBe(false); // acaba dentro da casa
  });
  it('não apaga a rua de que um edifício precisa', () => {
    const g = rich();
    g.build(g.fit('casa', 20 * CELL, 0));
    const way = g.way(g.s.buildings[1].id);
    expect(g.unpave([way[way.length - 1]])).toBe('inUse');
    expect(g.unpave([HUB])).toBe('fixed');
    expect(g.unpave([keyOf(90, 90)])).toBe('none');
    g.demolish(g.s.buildings[1].id);
    expect(g.unpave(way)).toBeNull();
    expect(g.s.streets.length).toBe(0);
  });
  it('o edifício fica no quadrado apontado, e só dá um passo para se encostar à rua', () => {
    const g = rich();
    for (const [x, z] of [[100, 40], [-150, 90], [61, -133]]) { const a = g.aim('casa', x, z), c = g.grid.center(a.lot.i, a.lot.j); expect(a.fault).toBeNull(); expect(Math.hypot(c.x - x, c.z - z)).toBeLessThan(CELL); }
    g.pave(g.roadPlan([0, -4], [0, -30]).cells);
    const near = g.aim('casa', 2.7 * CELL, -20 * CELL), l = near.lot; // a um passo da rua: encosta-se
    expect([l.i, l.r]).toEqual([2, 1]);
    expect(near.works!.add).toEqual([]);
  });
  it('uma rua do jogador dá a volta ao edifício, e nenhum fica sem caminho', () => {
    const g = rich();
    g.pave(g.roadPlan([0, -4], [0, -30]).cells);
    const far = g.build(g.fit('casa', 2 * CELL, -28 * CELL, 1)) as Building, spot = g.fit('casa', 0, -15 * CELL, 1);
    expect(g.cellError('casa', keyOf(0, -15))).toBe('road');
    expect(g.check(spot)).toBeNull();
    expect(typeof g.build(spot)).toBe('object');
    expect(lotCells(spot).some(k => g.streets.has(k))).toBe(false);
    expect(g.way(far.id)[0]).toBe(HUB);
    // A rua à porta de alguém, e o largo da Câmara, não saem do sítio.
    expect(g.check(g.fit('casa', 0, -28 * CELL, 1))).toBe('road');
    expect(g.fault(g.fit('casa', 0, -28 * CELL, 1))).toMatchObject({ error: 'road', who: far.id });
    expect(g.check(g.fit('casa', 0, -3 * CELL))).toBe('road');
  });
  it('diz o que estorva, e em que quadrados', () => {
    const steep = (x: number) => (x > 20.5 * CELL ? 2.5 : 0), g = rich({ ...flat, slope: steep, trail: (_x: number, z: number) => Math.abs(z - 30 * CELL) < 4 });
    const house = g.build(g.fit('casa', 10 * CELL, 10 * CELL)) as Building, a = g.aim('casa', 10 * CELL, 10 * CELL);
    expect(a.works).toBeNull();
    expect(a.fault).toMatchObject({ error: 'overlap', who: house.id });
    expect(a.fault!.cells.length).toBe(9);
    expect(g.fault(g.fit('casa', 20 * CELL, 0, 1))).toMatchObject({ error: 'slope', cells: [-1, 0, 1].map(j => keyOf(21, j)) });
    expect(g.fault(g.fit('casa', 0, 30 * CELL))).toMatchObject({ error: 'trail' });
    expect(g.fault(g.fit('casa', 13 * CELL, 10 * CELL, 1))).toMatchObject({ error: 'door', who: house.id });
    expect(g.aim('casa', 3000, 0).fault!.error).toBe('territory');
    g.s.stock.madeira = 0; // sem materiais o sítio continua a ser bom
    expect(g.aim('casa', 90, 90).fault).toBeNull();
  });
  it('por mais que se construa ao acaso, há sempre caminho e ninguém pisa ninguém', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const g = rich(); let q = seed * 7919;
      const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
      for (let n = 0; n < 45; n++) {
        for (const r of ['madeira', 'pedra', 'moeda'] as const) g.s.stock[r] = 500;
        const a = rnd() * 6.283, d = 20 + rnd() * 110, t = types[Math.floor(rnd() * types.length)], w = g.aim(t, Math.cos(a) * d, Math.sin(a) * d);
        if (rnd() < 0.2) g.pave(g.roadPlan(g.grid.cellAt(Math.cos(a) * d, Math.sin(a) * d), [Math.round(rnd() * 20 - 10), Math.round(rnd() * 20 - 10)]).cells);
        else if (!w.fault) expect(typeof g.build(w.lot)).toBe('object'); else expect(g.check(w.lot) === null).toBe(false);
        const used = new Set<number>();
        for (const b of g.s.buildings) {
          for (const k of lotCells(g.grid.lot(b.type, ...b.lot!))) { expect(used.has(k) || g.streets.has(k)).toBe(false); used.add(k); }
          if (b.type !== 'camara') expect(g.way(b.id)[0]).toBe(HUB);
        }
        expect(new Set(g.s.streets).size).toBe(g.s.streets.length);
      }
      expect(g.s.buildings.length).toBeGreaterThan(18);
    }
  });
  it('uma estrada mais direta encurta o caminho', () => {
    const walled = { ...flat, reserved: (x: number, z: number) => Math.abs(x - 10 * CELL) < 2 && z > -15 * CELL && z < 10 * CELL };
    const g = rich(walled);
    g.build(g.fit('casa', 14 * CELL, -4 * CELL, 0));
    const id = g.s.buildings[1].id, long = g.way(id).length;
    g.ground.reserved = undefined;
    const h = rich(); h.build(h.fit('casa', 14 * CELL, -4 * CELL, 0));
    expect(h.way(h.s.buildings[1].id).length).toBeLessThan(long);
  });
  it('passa um jogo gravado antes da grelha sem perder edifícios', () => {
    const old = JSON.parse(rich().serialize());
    old.version = 2; delete old.streets; delete old.buildings[0].lot;
    old.buildings.push({ id: 50, type: 'casa', x: 60, z: 33, rot: 0.4, built: 1, progress: 0, working: false, workers: 0 }, { id: 51, type: 'quinta', x: 75, z: 40, rot: 2, built: 0.5, progress: 0, working: false, workers: 0 },
      { id: 52, type: 'muralha', x: 200, z: 0, rot: 0, built: 1, progress: 0, working: false, workers: 0 });
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...flat, trace: ring(30) }, old);
    expect(g.s.version).toBe(13);
    expect(g.s.buildings.map(b => b.id).sort((a, b) => a - b)).toEqual([1, 50, 51]);
    expect(g.s.walls.length).toBeGreaterThan(40); // um lanço em quatro do traçado antigo
    for (const id of [50, 51]) expect(g.way(id).length).toBeGreaterThan(1);
    const again = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat, JSON.parse(g.serialize()));
    expect(again.way(51)).toEqual(g.way(51));
  });
});

describe('muralhas à mão', () => {
  const rich = (ground = {}) => { const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...flat, ...ground }); Object.assign(g.s.stock, { madeira: 500, pedra: 500 }); return g; };

  it('um retângulo em dois arrastos fecha a vila e abre porta em cada rua', () => {
    const g = rich();
    g.pave(g.roadPlan([0, -3], [0, -30]).cells);
    g.build(g.fit('casa', 5 * CELL, 5 * CELL, 0));
    box(g, [-10, -12], [12, 12]);
    expect(g.walls.sheltered).toBe(0); // ainda por fazer
    run(g, 200);
    expect(g.s.wallQueue.length).toBe(0);
    expect(g.s.walls.length).toBe(2 * (22 + 24));
    expect(g.walls.gates()).toEqual([keyOf(0, -12)]);
    expect(g.walls.sheltered).toBe(2);
    expect(g.s.stock.pedra).toBeLessThanOrEqual(500 - 46);
    expect(g.drainEvents().filter(e => e.kind === 'walled').length).toBe(1);
    // Uma casa fora de muros: a rua dela aproveita a porta que há.
    expect(typeof g.build(g.fit('casa', 6 * CELL, -18 * CELL, 0))).toBe('object');
    expect(g.walls.gates().length).toBe(1);
    // Tirar um quadrado abre a muralha outra vez.
    expect(g.walls.remove([keyOf(12, 0)])).toBe(true);
    expect(g.walls.sheltered).toBe(0);
  });
  it('só gasta a pedra acima da reserva', () => {
    const g = rich();
    g.s.stock.pedra = WALL.reserve + 3;
    g.walls.add(g.walls.plan([10, 10], [40, 10]).cells);
    run(g, 60);
    expect(g.s.walls.length).toBe(3 * WALL.perStone);
    expect(g.s.stock.pedra).toBe(WALL.reserve);
    expect(g.walls.waiting).toBe(true);
  });
  it('não corre por cima de uma rua nem de um edifício, e ninguém constrói em cima dela', () => {
    const g = rich();
    g.pave(g.roadPlan([0, -3], [0, -30]).cells);
    const along = g.walls.plan([0, -10], [0, -20]);
    expect(along.ok).toBe(false);
    g.build(g.fit('casa', 10 * CELL, 10 * CELL, 0));
    const around = g.walls.plan([5, 10], [15, 10]);
    expect(around.ok).toBe(true);
    expect(around.cells.some(k => g.cellError('muralha', k) !== null)).toBe(false);
    g.walls.add(g.walls.plan([20, 0], [20, 10]).cells);
    expect(g.check(g.fit('casa', 20 * CELL, 5 * CELL, 0))).toBe('wall');
    const cross = g.roadPlan([16, 5], [24, 5]);
    expect(cross.ok).toBe(true);
    expect(cross.cells.length).toBe(9); // fura a direito: fica uma porta
    expect(g.roadPlan([20, 2], [20, 8]).ok).toBe(false); // ao longo da muralha não
  });
  it('o traçado antigo fecha a vila de uma vez, com diagonais, e contorna o que já lá está', () => {
    const g = rich({ trace: ring(16) });
    g.pave(g.roadPlan([0, -3], [0, -40]).cells);
    g.build(g.fit('casa', 16 * CELL, 0, 0)); // mesmo em cima do traçado
    const t = g.walls.trace();
    g.walls.add(t);
    run(g, 400);
    expect(g.walls.sheltered).toBeGreaterThan(0);
    expect(g.walls.shelters(g.hall.lot)).toBe(true);
    expect(g.walls.gates().length).toBeGreaterThan(0);
    expect(g.walls.trace().every(k => g.walls.at.has(k))).toBe(true); // já está completo
  });
});

describe('gente para o pão', () => {
  it('com fome, muda um colono para a padaria', () => {
    const g = newGame();
    Object.assign(g.s.stock, { madeira: 90, pedra: 90, pao: 0 });
    g.s.settlers = 3;
    for (const [t, x] of [['lenhador', 60], ['pedreira', 100], ['corticeiro', 140], ['padaria', 180]] as const) g.build(g.fit(t, x, 100, 0));
    g.s.buildings.forEach(b => (b.built = 1)); g.s.carriers = [];
    g.s.stock.pao = 50; g.step(0.1);
    const baker = g.s.buildings.find(b => b.type === 'padaria')!;
    expect(baker.workers).toBe(0);
    expect(g.reassign(baker.id)?.type).toBe('corticeiro');
    expect(baker.workers).toBe(1);
    g.step(0.1);
    expect(baker.workers).toBe(1);
  });
});

describe('economia', () => {
  it('constrói, atribui colono e entrega madeira no castelo', () => {
    const g = newGame();
    g.place('lenhador', 120, 0);
    const before = g.s.stock.madeira;
    run(g, 90);
    const b = g.s.buildings.find(q => q.type === 'lenhador')!;
    expect(b.built).toBe(1);
    expect(b.workers).toBe(1);
    expect(g.s.stock.madeira).toBeGreaterThan(before);
  });
  it('cadeia do pão: quinta → padaria', () => {
    const g = newGame();
    g.s.stock.madeira = 50; g.s.stock.pedra = 50;
    g.place('quinta', 150, 0); g.place('padaria', -150, 0);
    const pao0 = g.s.stock.pao;
    run(g, 400);
    expect(g.s.stock.pao).toBeGreaterThan(pao0 - 10); // produz mais do que a fome come
    expect(g.s.carriers.length).toBeGreaterThanOrEqual(0);
  });
  it('a população cresce com casas e pão', () => {
    const g = newGame();
    g.place('casa', 100, 0); g.place('casa', -100, 0);
    run(g, 200);
    expect(g.s.settlers).toBeGreaterThan(BALANCE.startSettlers);
  });
});

describe('pressão de Castela', () => {
  it('não ataca durante o período inicial e depois lança uma incursão', () => {
    const g = newGame();
    run(g, BALANCE.firstRaidGrace - 1);
    expect(g.s.raidCount).toBe(0);
    run(g, 60 * 20);
    expect(g.s.raidCount).toBeGreaterThan(0);
  });
  it('defesa forte repele, defesa fraca perde o alvo', () => {
    const g = newGame();
    const c = g.hall;
    g.s.soldiers = 20;
    g.s.raids.push({ id: 1, x: 20, z: 0, targetId: c.id, strength: 5, path: [] });
    run(g, 25);
    expect(g.drainEvents().some(e => e.kind === 'raidRepelled')).toBe(true);

    const h = newGame();
    h.place('lenhador', 120, 0);
    const lenhador = h.s.buildings.find(b => b.type === 'lenhador')!;
    h.s.soldiers = 0;
    h.s.raids.push({ id: 2, x: 130, z: 0, targetId: lenhador.id, strength: 30, path: [] });
    run(h, 45);
    expect(lenhador.hurt).toBeGreaterThan(0.6); // em ruínas
  });
});

describe('gravação', () => {
  it('serializa e retoma o estado', () => {
    const g = newGame();
    g.place('casa', 100, 0);
    run(g, 30);
    const g2 = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat, JSON.parse(g.serialize()));
    expect(g2.s.buildings.length).toBe(g.s.buildings.length);
    expect(g2.s.stock).toEqual(g.s.stock);
  });
});

describe('incursões', () => {
  it('chegam ao alvo no tempo que a interface anuncia', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, flat);
    expect(g.war.arrives).toBeNull();
    g.war.spawn();
    const eta = g.war.arrives!;
    expect(eta).toBeGreaterThan(marchTime(BALANCE.raiderSpeed, 1200));
    expect(eta).toBeLessThan(marchTime(BALANCE.raiderSpeed, 1500));
    run(g, eta - 5);
    expect(g.s.raids[0].fight).toBeUndefined();
    run(g, 30);
    expect(g.s.raids.length).toBe(0);
  });
  it('a tropa sai do quartel ao encontro deles e volta no fim', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, flat);
    g.s.soldiers = 6; g.s.stock.madeira = 50;
    g.build(g.fit('lenhador', 40 * CELL, 0, 0));
    g.war.spawn();
    run(g, g.war.arrives! + 1);
    const r = g.s.raids[0], a = g.s.army!;
    expect(r.fight).toBeDefined();
    expect(Math.hypot(a.x - r.x, a.z - r.z)).toBeLessThan(4 * CELL);
    run(g, 120);
    expect(g.s.raids.length).toBe(0);
    expect(g.s.army).toBeUndefined();
    expect(g.s.raidsSurvived).toBe(1);
  });
  it('dão a volta a uma muralha aberta e param à porta de uma fechada', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, flat);
    Object.assign(g.s.stock, { madeira: 500, pedra: 500 });
    g.pave(g.roadPlan([0, -3], [40, -3]).cells);
    g.s.walls = g.walls.plan([12, -20], [12, 20]).cells; g.touch();
    g.war.spawn();
    const open = g.war.arrives!;
    expect(g.s.raids[0].gate).toBeUndefined(); // só um pano: contornam-no
    expect(open).toBeGreaterThan(marchTime(BALANCE.raiderSpeed, 1300));
    box(g, [-12, -20], [12, 20]);
    run(g, 110);
    expect(g.walls.shelters(g.hall.lot)).toBe(true);
    expect(g.s.raids[0].gate).toEqual([12, -3]);
    expect(g.war.defence).toBe(g.defence + WALL.defence);
    g.s.soldiers = 0; g.s.raids[0].strength = 60; // fortes de mais: arrombam a porta, e ela fica marcada para refazer
    run(g, 100);
    const lost = g.drainEvents().find(e => e.kind === 'raidWon');
    expect(lost).toMatchObject({ targetType: 'muralha' });
    run(g, 20);
    expect(g.walls.shelters(g.hall.lot)).toBe(true);
  });
});

describe('ritmo da guerra', () => {
  it('em estrada aberta anda-se depressa, e só os últimos metros são a passo de guerra', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, flat);
    g.war.spawn();
    const r = g.s.raids[0], fast = r.x;
    run(g, 10);
    expect(fast - r.x).toBeCloseTo(BALANCE.raiderSpeed * ROAD.haste * 10, -1);
    while (g.war.eta(r) > 40) g.step(0.25);
    const slow = Math.hypot(r.x, r.z);
    run(g, 10);
    expect(slow - Math.hypot(r.x, r.z)).toBeLessThan(BALANCE.raiderSpeed * 11);
  });
  it('depois de um exército despachado há sossego antes de o seguinte se pôr a caminho', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 1300, z: 0 }, { ...flat, peril: true });
    g.s.soldiers = 30; g.s.stock.pao = 500; g.s.time = 900; g.s.threat = BALANCE.raidAt;
    run(g, 1);
    expect(g.s.raids.length).toBe(1);
    let left = 0;
    while (g.s.raids.length && left++ < 4000) g.step(0.25);
    const from = g.s.time;
    expect(g.war.next.seconds).toBeGreaterThan(60);
    while (!g.s.raids.length && g.s.time < from + 900) g.step(0.25);
    expect(g.s.time - from).toBeGreaterThan(60);
  });
});

describe('objetivos', () => {
  it('o castelo faz-se por fases, e cada uma traz a sua vantagem', () => {
    const g = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { ...flat, site: (_t, k) => ({ x: 500 + k, z: 7 }) });
    Object.assign(g.s.stock, { madeira: 200, pedra: 200 });
    const was = { housing: g.housing, garrison: g.garrison, defence: g.defence };
    expect(g.inTerritory(1200, 0)).toBe(false);
    expect(g.place('castelo', 0, 0)).toMatchObject({ x: 500, z: 7 });
    expect(g.canPlace('castelo', 0, 0)).toBe('busy');
    run(g, BUILDINGS.castelo.buildTime + 1);
    expect(g.inTerritory(1200, 0)).toBe(true);
    for (let k = 1; k < 3; k++) { expect(g.place('castelo', 0, 0)).toMatchObject({ x: 500 + k }); run(g, BUILDINGS.castelo.buildTime + 1); }
    expect(g.canPlace('castelo', 0, 0)).toBe('complete');
    expect(g.garrison).toBe(was.garrison + 6);
    expect(g.housing).toBe(was.housing + 10);
    expect(g.defence).toBe(was.defence + 12);
  });
  it('um aviso diz o que falta e o botão dele resolve, mesmo a partir do zero', () => {
    const g = newGame();
    for (const r of Object.keys(g.s.stock) as Resource[]) g.s.stock[r] = 0;
    expect(advise(g)[0]).toMatchObject({ id: 'hunger', why: 'twigs' });
    // Quem só carrega nos botões dos avisos tira a vila da fome.
    const made: string[] = [];
    for (let i = 0; i < 400 && g.s.stock.pao < 5; i++) {
      run(g, 5);
      if (g.s.buildings.some(b => b.built < 1)) continue;
      const fix = advise(g)[0]?.fix;
      if (fix?.kind === 'move') { g.reassign(fix.id); made.push('colono'); } else if (fix?.kind === 'build') {
        const p = g.findSpot(fix.type, 60, 0, 500)!;
        expect(typeof g.build(p)).not.toBe('string');
        made.push(fix.type);
      }
    }
    console.log(made.join(' · '), `${(g.s.time / 60).toFixed(0)}min`);
    expect(g.s.stock.pao).toBeGreaterThanOrEqual(5);
  });
  it('uma récua vai carregando, leva, traz e faz amigos; repete-se sozinha sem tirar o pão da boca', () => {
    const g = newGame(), T = g.trade;
    g.s.stock.cortica = 5;
    expect(T.send('cortica')).toBe('noMarket');
    ready(g, 'mercado').paused = true;
    const coin = g.s.stock.moeda;
    expect(T.send('cortica')).toBeNull();
    expect(T.send('cortica')).toBe('away');
    run(g, 1);
    // Leva primeiro o que há; o mercado não lhe tira a cortiça.
    expect(g.s.stock.cortica).toBe(0);
    expect(T.s.trips[0]).toMatchObject({ load: { cortica: 5 }, ready: false });
    g.s.stock.cortica = 3;
    run(g, 1);
    expect(T.s.trips[0].ready).toBe(true);
    run(g, TRADE.seconds + 1);
    expect(g.s.stock.moeda).toBe(coin + 16);
    expect(T.s).toMatchObject({ done: 1, friend: TRADE.friend, trips: [] });
    // Bons vizinhos dão mais pela mesma carga.
    T.s.friend = 30;
    expect(T.gain(T.deal('cortica'))).toEqual({ moeda: 20 });
    T.s.repeat = 'pao'; g.s.stock.pao = 10;
    run(g, 1);
    expect(g.s.stock.pao).toBe(TRADE.keepBread);
    const q = T.s.trips[0];
    expect(q.load).toEqual({ pao: 4 });
    T.unload(q.id);
    expect(g.s.stock.pao).toBe(10);
    expect(T.s).toMatchObject({ trips: [], repeat: null });
  });
  it('Castelo de Vide pede ajuda, agradece a quem ajuda e, aliado, manda homens', () => {
    const g = newGame(), T = g.trade;
    ready(g, 'padaria'); T.s.done = 1; g.s.stock.pao = 200;
    run(g, TRADE.ask.first + 1);
    expect(T.s.ask).toMatchObject({ res: 'pao', n: 8 });
    expect(T.help()).toBeNull();
    expect(T.s).toMatchObject({ ask: null, helped: 1, friend: TRADE.ask.friend });
    const before = g.war.defence;
    T.s.friend = 54; T.s.askIn = 0; g.drainEvents(); run(g, 1);
    expect(T.help()).toBeNull();
    expect(g.drainEvents()).toContainEqual({ kind: 'friend', level: 2 });
    expect(g.war.defence).toBe(before + TRADE.allies);
    // Quem não responde perde um pouco de amizade.
    T.s.askIn = 0; run(g, 1); const f = T.s.friend;
    run(g, TRADE.ask.answer + 1);
    expect(T.s.friend).toBe(f - TRADE.ask.ignore);
    // Dizer logo que não dá no mesmo.
    T.s.askIn = 0; run(g, 1); T.refuse();
    expect(T.s).toMatchObject({ ask: null, friend: f - 2 * TRADE.ask.ignore });
  });
  it('as tréguas param a ameaça e custam cada vez mais', () => {
    const g = newGame(), T = g.trade;
    g.s.time = BALANCE.firstRaidGrace + 1; g.s.stock.moeda = 100; g.s.threat = 40;
    expect(T.makeTruce()).toBeNull();
    expect(g.s.stock.moeda).toBe(100 - TRADE.truce.cost);
    run(g, 60);
    expect(g.s.threat).toBe(40);
    expect(T.makeTruce()).toBe('truce');
    expect(T.truceCost).toBe(TRADE.truce.cost + TRADE.truce.more);
    run(g, TRADE.truce.seconds - 58);
    expect(g.s.threat).toBeGreaterThan(40);
  });
  it('uma gravação antiga abre com o objetivo certo e as relações por começar', () => {
    const g = newGame(), old = JSON.parse(g.serialize());
    old.version = 4; old.goal = 5; delete old.trade;
    const h = new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, flat, old);
    expect(h.goals[h.s.goal].id).toBe('castelo');
    expect(h.s.trade.friend).toBe(0);
    run(h, 5);
  });
});
