import { describe, it, expect } from 'vitest';
import { Game, type Building } from '../src/sim/game';
import { BUILDINGS, type BuildingType, type Resource } from '../src/sim/data';
import { RIVAL, type RivalEvent } from '../src/sim/rivals';
import { SCORE_CAP, scoreOf } from '../src/sim/score';
import { SEATS, seatLetter } from '../src/sim/seats';
import { GOALS, taskProgress } from '../src/sim/goals';
import type { Cell } from '../src/sim/grid';
import { Session } from '../src/net/session';
import { decodeTown, encodeTown, townBuildings } from '../src/net/snapshot';
import { join } from '../src/net/room';
import type { Channel, Data, Peer } from '../src/net/channel';

/** Uma sala em memória, com os limites da verdadeira: 4 KB por jogador e tudo copiado como texto. */
class Hub {
  now = 1e12;
  max = 0;
  private in = new Map<string, Data>();
  private n = 0;
  join(): Channel & { drop(): void; back(): void } {
    let id = `aba${++this.n}`, on = true, mine: Data = {};
    this.in.set(id, mine);
    const put = () => { const j = JSON.stringify(mine); this.max = Math.max(this.max, new TextEncoder().encode(j).length); if (on) this.in.set(id, JSON.parse(j)); };
    return {
      set: patch => { mine = { ...mine, ...patch }; for (const k of Object.keys(mine)) if (mine[k] === null) delete mine[k]; put(); },
      peers: () => (on ? [...this.in].map(([peer, data]): Peer => ({ peer, me: peer === id, data })) : [{ peer: id, me: true, data: mine }]),
      connected: () => on,
      close: () => { on = false; this.in.delete(id); },
      drop: () => { on = false; this.in.delete(id); },
      back: () => { on = true; id = `aba${++this.n}`; put(); }
    };
  }
}
const pos = SEATS.map((_, k) => ({ x: (k % 4) * 2000, z: Math.floor(k / 4) * 2000 }));
const newGame = (seat: number) => new Game(pos[seat], { x: pos[seat].x + 1300, z: pos[seat].z }, { slope: () => 0, inBounds: () => true });

/** Sala com `n` jogadores, cada um com o seu jogo. */
function room(n: number, start = true) {
  const hub = new Hub(), clock = () => hub.now;
  const all = Array.from({ length: n }, (_, k) => {
    const ch = hub.join(), s = new Session(ch, `jogador${k}`, `Nome ${k}`, clock), events: RivalEvent[] = [];
    return { ch, s, g: undefined as unknown as Game, events };
  });
  for (const p of all) p.s.onStart = () => { p.g ??= newGame(p.s.seat); join(p.g, p.s, pos, true); };
  const pass = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += 0.25) {
      hub.now += 250;
      for (const p of all) { p.s.tick(); if (p.g) { p.g.step(0.25); p.events.push(...(p.g.drainEvents() as RivalEvent[])); } }
      each?.();
    }
  };
  pass(1);
  all.forEach((p, k) => { p.s.sit(k); pass(0.5); });
  pass(4);
  if (start) { all[0].s.start(45); pass(3); }
  return { hub, all, pass };
}
const ready = (g: Game, type: BuildingType) => { Object.assign(g.s.stock, { madeira: 99, pedra: 99, moeda: 99 }); const h = g.hall, b = g.build(g.findSpot(type, h.x + 60, h.z, 500)!) as Building; b.built = 1; g.touch(); return b; };
const box = (g: Game, a: Cell, b: Cell) => { for (const p of [g.walls.plan(a, b), g.walls.plan(b, a)]) { expect(p.ok).toBe(true); g.walls.add(p.cells); } };

describe('planta de uma vila', () => {
  it('vai e volta igual, em pouco espaço', () => {
    const g = newGame(0);
    for (const t of ['casa', 'casa', 'casa', 'lenhador', 'pedreira', 'quinta', 'moinho', 'padaria', 'corticeiro', 'mercado', 'armeiro', 'quartel', 'torre', 'igreja', 'casa', 'casa', 'casa', 'casa', 'quinta', 'padaria', 'casa', 'casa', 'casa', 'casa', 'lenhador', 'quartel', 'torre', 'casa', 'casa', 'casa'] as BuildingType[]) ready(g, t);
    box(g, [-22, -22], [22, 22]);
    g.s.buildings[3].built = 0.5;
    const text = encodeTown(g), town = decodeTown(text)!;
    expect(text.length).toBeLessThan(1800);
    expect(new Set(town.streets)).toEqual(g.streets);
    expect(new Set(town.queue)).toEqual(new Set(g.s.wallQueue));
    const got = townBuildings(town, g.grid, 0).map(b => [b.type, b.x, b.z, b.rot, Math.round(b.built * 10)]);
    expect(got).toEqual(g.s.buildings.slice(1).map(b => [b.type, b.x, b.z, b.rot, Math.round(b.built * 10)]));
  });
  it('não se engasga com lixo', () => {
    for (const x of [null, 3, '', 'a.b', '....', '!!!.@@@.###.$$$', 'z'.repeat(9999), 'AAxxxxxx.AAAA.B.C']) expect(() => decodeTown(x)).not.toThrow();
    expect(decodeTown('9999.///.x.y')!.buildings.length).toBe(0);
  });
});

describe('sala', () => {
  it('senta oito, começa ao mesmo tempo e todos se veem', () => {
    const { all, hub } = room(8);
    for (const p of all) {
      expect(p.s.playing).toBe(true);
      expect(p.s.match).toBe(all[0].s.match);
      expect(p.s.players.size).toBe(7);
      expect(Math.abs(p.s.elapsed - all[0].s.elapsed)).toBeLessThan(4.1);
      expect(p.s.ranking().length).toBe(8);
    }
    expect(new Set(all.map(p => p.s.seat)).size).toBe(8);
    expect(hub.max).toBeLessThan(4096);
  });
  it('dois no mesmo lugar: fica quem chegou primeiro', () => {
    const { all, pass } = room(2, false);
    all[0].s.sit(-1); all[1].s.sit(-1); pass(1);
    let lost = 0;
    for (const p of all) p.s.onSeatLost = () => lost++;
    all[0].s.sit(5); all[1].s.sit(5); pass(2);
    expect(all.map(p => p.s.seat).sort()).toEqual([-1, 5]);
    expect(lost).toBe(1);
  });
  it('só dá para se sentar num lugar vago', () => {
    const { all, pass } = room(2, false);
    pass(1);
    expect(all[1].s.sit(0)).toBe(false);
    expect(all[1].s.sit(4)).toBe(true);
  });
  it('dois que carregam em começar ao mesmo tempo ficam na mesma partida', () => {
    const { all, pass } = room(3, false);
    all[0].s.start(30); all[1].s.start(60); pass(3);
    expect(new Set(all.map(p => p.s.match)).size).toBe(1);
    expect(new Set(all.map(p => p.s.minutes)).size).toBe(1);
  });
  it('quem sai guarda o lugar, volta à mesma partida e recebe os recados que perdeu', () => {
    const { all, pass, hub } = room(3), [a, b, c] = all;
    pass(5);
    const ticket = JSON.parse(JSON.stringify(b.s.ticket()));
    b.ch.drop(); b.s.tick = () => {};
    pass(20);
    expect(a.s.players.get('jogador1')!.here).toBe(false);
    expect(a.s.owner(1)?.id).toBe('jogador1');
    expect(a.s.send('jogador1', { k: 'paz' })).toBe(true);
    // Um quarto jogador não lhe pode tirar o lugar.
    const d = new Session(hub.join(), 'jogador9', 'Novo', () => hub.now);
    pass(1, () => d.tick());
    expect(d.free(1)).toBe(false); expect(d.free(6)).toBe(true);
    expect(d.running?.match).toBe(a.s.match);
    const got: string[] = [], back = new Session(hub.join(), 'jogador1', 'Nome 1', () => hub.now);
    back.resume(ticket); back.onMessage = (_, m) => got.push(m.k);
    pass(3, () => back.tick());
    expect(got).toEqual(['paz']);
    expect(back.seat).toBe(1);
    expect(Math.abs(back.elapsed - c.s.elapsed)).toBeLessThan(4.1);
    expect(a.s.players.get('jogador1')!.here).toBe(true);
  });
  it('cada um dá o nome à sua terra; sem nome, fica a letra do sítio', () => {
    const { all: [a, b], pass } = room(2);
    const seen = (p: typeof a, id: string) => { const q = p.s.players.get(id)!; return q.land || seatLetter(q.seat); };
    a.s.rename('Ana', '  Vila\u200b   Nova da Fronteira de Cima ');
    pass(1);
    expect(seen(b, 'jogador0')).toBe('Vila Nova da Fronteira d');
    expect(seen(a, 'jogador1')).toBe('B');
    expect(b.s.ranking().map(r => r.land || seatLetter(r.seat)).sort()).toEqual(['B', 'Vila Nova da Fronteira d']);
    a.s.rename('Ana', '');
    pass(1);
    expect(seen(b, 'jogador0')).toBe('A');
  });
  it('a mesma pessoa em dois separadores: manda o mais recente', () => {
    const { all, pass, hub } = room(2);
    hub.now += 100;
    const again = new Session(hub.join(), 'jogador0', 'Nome 0', () => hub.now);
    pass(2, () => again.tick());
    expect(all[0].s.replaced).toBe(true); expect(again.replaced).toBe(false);
  });
  it('acaba no fim do tempo com o mesmo vencedor para todos', () => {
    const { all, pass } = room(4);
    all[2].g.s.trade.helped = 5;
    pass(3);
    for (const p of all) p.g = undefined as unknown as Game; // o resto do tempo passa sem jogar
    pass(45 * 60);
    expect(new Set(all.map(p => p.s.fin?.id))).toEqual(new Set(['jogador2']));
    expect(all[0].s.fin!.time).toBe(true);
  }, 20000);
});

describe('rivais', () => {
  const calm = (all: ReturnType<typeof room>['all']) => { for (const p of all) { p.g.rivals!.s.shield = 0; p.g.s.trade.truce = 9999; } };
  it('no começo ninguém ataca ninguém', () => {
    const { all: [a, b] } = room(2);
    expect(a.g.rivals!.attack(b.s.id, 2)).toBe('shield');
    expect(b.g.rivals!.s.shield).toBeGreaterThan(RIVAL.peace - 10);
  });
  it('um ataque leva os homens, saqueia e traz o saque para casa', () => {
    const { all, pass } = room(3), [a, b] = all;
    calm(all); pass(6);
    a.g.s.soldiers = 20; b.g.s.soldiers = 0;
    Object.assign(b.g.s.stock, { madeira: 100, pedra: 100 });
    const wood = a.g.s.stock.madeira;
    expect(a.g.rivals!.attack(b.s.id, 16)).toBeNull();
    expect(a.g.s.soldiers).toBe(4);
    expect(a.g.rivals!.attackError(b.s.id)).toBe('party');
    pass(2);
    expect(b.g.rivals!.s.marches).toHaveLength(1);
    expect(b.g.war.arrives).toBeGreaterThan(60);
    pass(420);
    expect(b.events.some(e => e.kind === 'sacked')).toBe(true);
    const duel = a.events.find(e => e.kind === 'duel') as Extract<RivalEvent, { kind: 'duel' }>;
    expect(duel.result).toBe(1);
    expect(a.g.rivals!.s.wins).toBe(1); expect(b.g.rivals!.s.losses).toBe(1);
    expect(a.g.rivals!.s.parties).toHaveLength(0);
    expect(a.g.s.soldiers).toBe(4 + duel.men);
    expect(a.g.s.stock.madeira).toBeGreaterThan(wood + 10);
    // Quem foi atacado fica protegido uns minutos.
    expect(b.s.players.get(a.s.id)!.here).toBe(true);
  });
  it('quem se defende bem fica com os pontos e quem ataca perde homens', () => {
    const { all, pass } = room(2), [a, b] = all;
    calm(all); pass(6);
    a.g.s.soldiers = 6; b.g.s.soldiers = 30; b.g.s.stock.pao = 300;
    a.g.rivals!.attack(b.s.id, 6); pass(400);
    expect(b.events.some(e => e.kind === 'held')).toBe(true);
    expect(b.g.rivals!.s.holds).toBe(1);
    expect(a.g.s.soldiers).toBe(2);
    expect(a.s.players.get(b.s.id)!.shield).toBeGreaterThan(0);
  });
  it('com a muralha fechada só arrombam a porta', () => {
    const { all, pass } = room(2), [a, b] = all;
    calm(all); pass(6);
    for (const t of ['casa', 'casa', 'lenhador'] as BuildingType[]) ready(b.g, t);
    b.g.pave(b.g.roadPlan([0, -4], [0, -28]).cells); // a porta
    box(b.g, [-20, -20], [20, 20]);
    Object.assign(b.g.s.stock, { pedra: 400, madeira: 300 });
    pass(300);
    expect(b.g.walls.inner.size).toBeGreaterThan(0);
    calm(all); b.g.s.soldiers = 0; a.g.s.soldiers = 60; a.g.s.stock.pao = 400;
    pass(4);
    const built = b.g.walls.built.size, wood = b.g.s.stock.madeira;
    expect(a.g.rivals!.attack(b.s.id, 60)).toBeNull();
    pass(260);
    const e = b.events.find(q => q.kind === 'sacked') as Extract<RivalEvent, { kind: 'sacked' }>;
    expect(e.gate).toBe(true); expect(e.loot).toEqual([]);
    expect(b.g.s.stock.madeira).toBeGreaterThanOrEqual(wood);
    expect(built).toBeGreaterThan(100);
  });
  it('tréguas: propõe-se, aceita-se e não há ataques', () => {
    const { all, pass } = room(2), [a, b] = all;
    calm(all); pass(6); a.g.s.soldiers = 5;
    expect(a.g.rivals!.offerPeace(b.s.id)).toBeNull();
    pass(2);
    expect(b.events.some(e => e.kind === 'peaceAsk')).toBe(true);
    b.g.rivals!.offerPeace(a.s.id); pass(2);
    expect(a.g.rivals!.s.truces[b.s.id]).toBeGreaterThan(290); expect(b.g.rivals!.s.truces[a.s.id]).toBeGreaterThan(290);
    expect(a.g.rivals!.attack(b.s.id, 3)).toBe('peace');
    pass(RIVAL.truce + 2);
    expect(a.g.rivals!.attackError(b.s.id)).toBeNull();
  });
  it('trocas: os bens mudam de mãos uma só vez, ou voltam', () => {
    const { all, pass } = room(2), [a, b] = all;
    Object.assign(a.g.s.stock, { madeira: 50, pedra: 0 }); Object.assign(b.g.s.stock, { madeira: 0, pedra: 50 });
    expect(a.g.rivals!.offerSwap(b.s.id, ['madeira', 20], ['pedra', 10])).toBeNull();
    pass(2);
    const o = b.g.rivals!.s.offers[0];
    expect(b.g.rivals!.answerSwap(a.s.id, o.n, true)).toBeNull();
    pass(2);
    expect([a.g.s.stock.pedra, b.g.s.stock.pedra].map(Math.floor)).toEqual([10, 40]);
    expect(b.g.s.stock.madeira).toBeGreaterThanOrEqual(20); expect(a.g.s.stock.madeira).toBeLessThan(31);
    a.g.rivals!.offerSwap(b.s.id, ['pedra', 5], ['pedra', 5]); pass(2);
    b.g.rivals!.answerSwap(a.s.id, b.g.rivals!.s.offers[0].n, false); pass(2);
    expect(a.g.s.stock.pedra).toBe(10);
    a.g.rivals!.offerSwap(b.s.id, ['pedra', 5], ['madeira', 1]); pass(RIVAL.answer + 35);
    expect(a.g.s.stock.pedra).toBe(10); // ninguém respondeu
  });
  it('se o rival sair a meio, a tropa volta para casa', () => {
    const { all, pass } = room(2), [a, b] = all;
    calm(all); pass(6); a.g.s.soldiers = 9; a.g.s.stock.pao = 200;
    a.g.rivals!.attack(b.s.id, 9);
    b.ch.drop(); b.s.tick = () => {};
    pass(200);
    expect(a.g.s.soldiers).toBe(9);
  });
  it('recados estragados não fazem nada', () => {
    const { all: [a, b] } = room(2), R = a.g.rivals!, before = JSON.stringify(a.g.s.stock);
    for (const m of [null, 5, {}, { k: 'fim', n: 1, m: 9, w: 1, l: [['moeda', 1e9]] }, { k: 'aceito', n: 4 }, { k: 'troca', n: 1, g: ['ouro', 5], q: 3 }, { k: 'ataque', n: 'x', m: NaN, w: 1 }]) R.receive(b.s.id, m as never);
    expect(JSON.stringify(a.g.s.stock)).toBe(before);
    expect(R.s.marches).toHaveLength(0);
  });
});

/** Joga sozinho: segue os objetivos e gosta mais de um dos caminhos. */
function bot(p: ReturnType<typeof room>['all'][number], style: number) {
  const g = p.g, T = g.trade, R = g.rivals!, h = g.hall;
  const put = (type: BuildingType) => {
    if (BUILDINGS[type].stages) return g.canPlace(type, 0, 0) === null && !!g.place(type, 0, 0);
    const q = g.findSpot(type, h.x + 60, h.z, 500);
    return !!q && typeof g.build(q) !== 'string';
  };
  if (g.charters.due !== undefined) g.charters.choose(g.charters.options(g.charters.due)[style % 3].id);
  if (g.count('mercado')) T.send(style % 2 ? 'cortica' : T.s.trips.some(q => q.deal === 'cortica') ? 'pao' : 'cortica');
  T.help();
  if (g.s.stock.pao > 25) T.gift();
  if (style % 3 === 0 && g.s.soldiers >= 10) {
    const foe = [...p.s.players.values()].filter(q => R.attackError(q.id) === null).sort((a, b) => a.defence - b.defence)[0];
    if (foe && R.odds(g.s.soldiers - 2, foe.defence) > 0.6) R.attack(foe.id, g.s.soldiers - 2);
  }
  if (style % 3 === 1) for (const q of p.s.players.values()) if (R.peaceError(q.id) === null) R.offerPeace(q.id);
  for (const id of Object.keys(R.s.asks)) if (style % 3) R.offerPeace(id);
  if (g.s.buildings.some(b => b.built < 1)) return;
  const goal = g.goals[g.s.goal], tasks = goal?.tasks ?? [], open = (k: string) => tasks.some(t => t.kind === k && taskProgress(t, g) < t.n);
  const need = tasks.find(t => t.kind === 'build' && taskProgress(t, g) < t.n);
  const buy = (type: BuildingType) => {
    const cost = BUILDINGS[type].cost, lack = (Object.keys(cost) as Resource[]).find(r => g.s.stock[r] < cost[r]!);
    if (!lack) put(type);
    else if (lack === 'pedra' && g.count('pedreira') < 3 && g.idle > 0) put('pedreira');
    else if (lack === 'madeira' && g.count('lenhador') < 2 && g.idle > 0) put('lenhador');
  };
  if (style % 3 === 0 && g.s.goal >= 5 && g.s.soldiers >= g.garrison && g.count('quartel', false) < 4) buy('quartel');
  else if (need?.kind === 'build') buy(need.type);
  else if (open('charter')) buy('fonte');
  else if (open('walled')) { if (!g.walls.at.size) { const l = g.s.buildings.filter(b => b.lot).map(b => b.lot!), I = l.map(q => q[0]), J = l.map(q => q[1]); box(g, [Math.min(...I) - 5, Math.min(...J) - 5], [Math.max(...I) + 5, Math.max(...J) + 5]); } }
  else if (g.s.settlers + g.s.soldiers >= g.housing) buy('casa');
  else if (g.s.goal >= g.goals.length) { if (!g.count('igreja')) buy('igreja'); else if (g.s.soldiers >= g.garrison && style % 3 === 0) buy('quartel'); else if (g.idle > 1) buy((['mercado', 'corticeiro', 'quinta', 'padaria', 'torre'] as BuildingType[])[g.s.buildings.length % 5]); }
}

it('oito jogadores jogam uma partida inteira', () => {
  const { all, pass, hub } = room(8);
  let t = 0;
  const log: string[] = [];
  while (!all[0].s.fin && t < 46 * 60) {
    pass(5); t += 5;
    all.forEach((p, k) => bot(p, k));
    if (t % 600 === 0) log.push(`${t / 60}min ${all.map(p => scoreOf(p.g).total).join(' ')}`);
    for (const p of all) if (scoreOf(p.g).total >= RIVAL.points && !p.s.fin) p.s.win(scoreOf(p.g).total);
  }
  pass(3);
  const kinds = (k: string) => all.reduce((n, p) => n + p.events.filter(e => e.kind === k).length, 0);
  console.log(log.join(' · '), `fim aos ${(t / 60).toFixed(0)} min`, all.map(p => Object.values(scoreOf(p.g)).join('/')).join(' '), `ataques ${kinds('march')}, ganhos ${kinds('sacked')}, repelidos ${kinds('held')}, tréguas ${kinds('peaceOn')}, maior recado ${hub.max} bytes`);
  expect(new Set(all.map(p => p.s.fin?.id)).size).toBe(1);
  expect(kinds('march')).toBeGreaterThan(0);
  // Cada ataque teve um fim, menos os que ainda iam a caminho quando a partida acabou.
  const going = all.reduce((n, p) => n + p.g.rivals!.s.parties.filter(q => q.stage !== 'back').length, 0);
  expect(kinds('march')).toBe(kinds('duel') + going);
  expect(hub.max).toBeLessThan(4096);
  for (const p of all) for (const v of Object.values(p.g.s.stock)) expect(v).toBeGreaterThanOrEqual(0);
  expect(SCORE_CAP.vila + SCORE_CAP.armas).toBeLessThan(RIVAL.points);
  // Na sala não há a vitória a solo, nem as atalaias de Castela, nem as épocas.
  expect(all[0].g.goals).toEqual(GOALS.filter(q => !q.solo));
  expect(all[0].g.goals.at(-1)!.id).toBe('muralhas');
}, 240000);
