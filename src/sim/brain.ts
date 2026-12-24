import { advise } from './advice';
import { answerTo } from './corps';
import { BUILDINGS, LEVELS as STAGES, WALL, type BuildingType, type Resource, type Stock } from './data';
import type { Building, Game } from './game';
import type { Cell } from './grid';
import type { Level } from './levels';
import { RIVAL, type Load } from './rivals';
import { scoreOf } from './score';
import { DEALS, TRADE } from './trade';
import { Rng } from '../noise';

/** Um senhor do computador: para onde lhe puxa o feitio, de 0 a 1 em cada coisa. */
export interface Lord { id: string; bold: number; trade: number; word: number; pride: number; guard: number; folk: number; boons: string[] }
export const LORDS: Lord[] = [
  { id: 'urraca', bold: 1, trade: 0.4, word: 0.1, pride: 0.2, guard: 0.5, folk: 0.5, boons: ['guarda', 'fama', 'mestres'] },
  { id: 'gil', bold: 0.2, trade: 1, word: 0.6, pride: 0.4, guard: 0.3, folk: 0.5, boons: ['feira', 'calcada', 'mestres'] },
  { id: 'briolanja', bold: 0.1, trade: 0.5, word: 0.6, pride: 1, guard: 0.4, folk: 0.6, boons: ['mestres', 'oficios', 'fama'] },
  { id: 'fuas', bold: 0.7, trade: 0.3, word: 0.3, pride: 0.3, guard: 1, folk: 0.4, boons: ['guarda', 'mestres', 'celeiro'] },
  { id: 'bento', bold: 0, trade: 0.5, word: 1, pride: 0.6, guard: 0.5, folk: 0.7, boons: ['celeiro', 'fama', 'feira'] },
  { id: 'jacinta', bold: 0.3, trade: 0.6, word: 0.5, pride: 0.4, guard: 0.3, folk: 1, boons: ['fama', 'celeiro', 'mesa'] },
  { id: 'lourenco', bold: 0.6, trade: 0.7, word: 0.4, pride: 0.4, guard: 0.6, folk: 0.6, boons: ['mestres', 'feira', 'guarda'] }
];
export const lordOf = (id: string) => LORDS.find(l => l.id === id) ?? LORDS[0];

/** O jeito com que jogam em cada dificuldade. As regras e os materiais são os mesmos para todos. */
export const SKILL: Record<Level, {
  /** Segundos entre decisões e obras ao mesmo tempo. */ think: number; sites: number;
  /** Segundos de partida antes do primeiro ataque, hipótese que exigem para atacar, e segundos entre ataques. */ calm: number; sure: number; rest: number;
  /** Parte da tropa que querem ter. */ army: number;
  /** Sabem melhorar os edifícios, dar merendas, trocar bens? */ clever: boolean;
}> = {
  facil: { think: 28, sites: 1, calm: 960, sure: 0.95, rest: 420, army: 0.5, clever: false },
  normal: { think: 18, sites: 2, calm: 570, sure: 0.75, rest: 210, army: 0.85, clever: true },
  dificil: { think: 3, sites: 3, calm: 480, sure: 0.6, rest: 140, army: 1.1, clever: true }
};

/** O que se vê de outra vila (é o mesmo que a sala mostra a toda a gente). */
export interface Neighbour { id: string; seat: number; here: boolean; points: number; soldiers: number; defence: number; shield: number; held: number; top: number }
/** O que fica gravado de uma cabeça. */
export interface Mind { t: number; hit: number; ask: number; swap: number; wall: number; seed: number; /** Contas por ajustar com quem os atacou. */ sore: Record<string, number>; /** Trocas feitas com cada um: não se aceita outra logo a seguir. */ deals: Record<string, number>; /** Quando se responde a cada proposta. */ mull: Record<string, number> }

/** O que vale cada bem, para saber se uma troca é boa. */
const PRICE: Record<Resource, number> = { madeira: 1, pedra: 1.3, cereal: 0.6, pao: 1.1, queijo: 2, enchidos: 2, vinho: 2, cortica: 1.5, azeite: 2, moeda: 1.6, armas: 3, polvora: 2, canhao: 9 };
type Wish = { type: BuildingType; at: number };

/**
 * Quem governa uma vila sem ninguém ao teclado. Faz só o que um jogador pode fazer, com o que um jogador vê: de tempos
 * a tempos olha para a vila, escolhe a obra que mais falta faz, manda récuas, treina tropa, trata com os vizinhos e ataca.
 */
export class Brain {
  mind: Mind;
  private rng: Rng;
  private wait: number;
  constructor(readonly game: Game, readonly lord: Lord, readonly level: Level, private others: () => Neighbour[], mind?: Mind) {
    this.mind = mind ?? { t: 0, hit: 0, ask: 200, swap: 260, wall: 0, seed: Math.floor(Math.random() * 1e9), sore: {}, deals: {}, mull: {} };
    this.rng = new Rng(this.mind.seed); this.wait = this.rng.next() * SKILL[level].think;
  }
  get skill() { return SKILL[this.level]; }

  /** Já é altura de pensar outra vez? */
  tick(dt: number): boolean { this.mind.t += dt; this.wait -= dt; return this.wait <= 0; }
  /** Uma ronda de decisões. */
  think() {
    const { skill, game: g } = this;
    this.wait = skill.think * (0.8 + this.rng.next() * 0.4);
    this.mind.seed = (this.mind.seed * 16807 + 11) % 2147483647;
    for (const e of g.drainEvents()) if (e.kind === 'sacked' || e.kind === 'held') this.mind.sore[e.from] = (this.mind.sore[e.from] ?? 0) + (e.kind === 'sacked' ? 2 : 1);
    this.urgent();
    this.staff();
    this.trade();
    if (skill.clever) this.meals();
    this.court();
    this.war();
    this.build();
  }

  private get people() { const { s } = this.game; return s.settlers + this.game.ranks + (this.game.rivals?.marching ?? 0); }
  private has(cost: Partial<Stock>, keep = 0) { return (Object.keys(cost) as Resource[]).every(r => this.game.s.stock[r] >= cost[r]! + (r === 'canhao' ? 0 : keep)); }

  // ---------- Aflições ----------

  /** O que os avisos mandam fazer já: o sino, o saque, os estragos, gente mal posta. */
  private urgent() {
    const g = this.game;
    for (const a of advise(g)) {
      const f = a.fix;
      if (f?.kind === 'bell' && a.id === 'bell') g.havoc.ring(true);
      else if (f?.kind === 'chase' && a.why === 'chase') g.war.order('attack');
      else if (f?.kind === 'mend') g.havoc.mendAll();
      else if (f?.kind === 'move') g.reassign(f.id);
    }
    if (g.pride.due) { const o = g.pride.options; g.pride.choose((this.lord.boons.map(id => o.find(b => b.id === id)).find(Boolean) ?? o[0]).id); }
  }

  /** Quanta tropa faz falta: a que aguenta o que aí vem, mais a que o feitio pede. */
  private get wanted() {
    const n = this.game.war.next, need = Math.max(0, n.strength * 1.15 - (n.defence - this.game.s.soldiers));
    // Quem gosta de atacar quer gente que chegue para a vila mais fraca.
    const prey = this.lord.bold > 0.4 && this.mind.t > this.skill.calm - 240 ? Math.min(...this.others().filter(o => o.here).map(o => o.defence)) : Infinity;
    return Math.max(4, Math.min(44, Math.round(Math.max(need, prey < 60 ? prey / RIVAL.force * 1.2 + 3 : 0, (4 + this.people * (0.12 + 0.2 * this.lord.bold)) * this.skill.army))));
  }
  /** Quem trabalha e quem descansa: não se fazem armas sem lenha, nem soldados a mais. */
  private staff() {
    const g = this.game, { stock } = g.s, full = g.ranks >= this.wanted && g.war.next.seconds > 90, arms = stock.armas > 4;
    // Quem sabe olha para quem aí vem: os que lhe fazem frente treinam primeiro, e os outros só com moeda de sobra.
    const k = this.skill.clever && !g.s.raids.length && stock.moeda > 14 ? answerTo(g.war.next.mix) : undefined, first = !!k && g.room(k) && g.camps(k).length > 0;
    for (const b of g.s.buildings) {
      const kind = BUILDINGS[b.type].trains;
      if (kind) b.paused = full || stock.moeda < (kind === 'lanca' ? 4 : 9) || (first && kind !== k && stock.moeda < 32);
      if (b.type === 'armeiro') b.paused = stock.madeira < 10 || (arms && full);
      if (b.type === 'fumeiro') b.paused = stock.madeira < 12;
    }
  }

  // ---------- Récuas, presentes e merendas ----------

  private trade() {
    const T = this.game.trade, { stock } = this.game.s, { word, trade } = this.lord;
    T.help();
    if (stock.pao > 24 + 20 * (1 - word) && T.s.friend < 97) T.gift();
    if (T.sendError()) return;
    const rich = stock.moeda > 24, id = stock.pedra < 8 && rich ? 'pedra' : stock.madeira < 8 && rich ? 'madeira' : stock.pao > 26 ? 'pao' : stock.cortica >= 6 ? 'cortica' : stock.moeda > 60 ? 'pedra' : null;
    if (id && (trade > 0.3 || this.rng.next() < 0.5) && this.has(DEALS.find(d => d.id === id)!.give, id === 'pao' ? TRADE.keepBread : 0)) T.send(id);
  }
  private meals() {
    const g = this.game, M = g.meals, spare = g.s.stock.pao > M.kept + 12;
    for (const b of g.s.buildings) if (M.serves(b)) M.set(b.id, M.treat && b.type !== 'queijaria' && b.type !== 'adega' && b.type !== 'fumeiro' ? 'petisco' : spare ? 'pao' : undefined);
  }

  // ---------- Vizinhos ----------

  /** Responde a quem propõe alguma coisa, depois de pensar um bocado, e propõe também. */
  private court() {
    const g = this.game, R = g.rivals, m = this.mind, { word, bold } = this.lord;
    if (!R) return;
    const near = this.others().filter(o => o.here), of = (id: string) => near.find(o => o.id === id);
    const ripe = (key: string) => { m.mull[key] ??= m.t + 5 + this.rng.next() * 14; if (m.t < m.mull[key]) return false; delete m.mull[key]; return true; };
    for (const id of Object.keys(R.s.asks)) {
      if (!ripe(`p${id}`)) continue;
      const o = of(id), prey = !o || o.top > 0 || (m.sore[id] ?? 0) > 2 || (bold > 0.6 && R.odds(g.s.soldiers - 2, o.defence) > this.skill.sure);
      if (!prey && (word > 0.4 || o!.soldiers > g.s.soldiers * 0.8 || this.rng.next() < 0.4)) R.offerPeace(id); else R.refusePeace(id);
    }
    for (const q of [...R.s.offers]) if (ripe(`t${q.from}.${q.n}`)) {
      const ok = this.fair(q.give, q.want) && m.t - (m.deals[q.from] ?? -999) > 150;
      if (R.answerSwap(q.from, q.n, ok) === null && ok) m.deals[q.from] = m.t;
    }
    if (m.t > m.ask) {
      m.ask = m.t + 150 + 260 * (1 - word) + this.rng.next() * 60;
      // Tréguas com quem mete medo; quem gosta de paz pede-as a toda a gente.
      const o = near.filter(q => R.peaceError(q.id) === null && !q.top && (word > 0.8 || q.soldiers > g.s.soldiers)).sort((a, b) => b.soldiers - a.soldiers)[0];
      if (o && (bold < 0.9 || o.soldiers > 2 * g.s.soldiers)) R.offerPeace(o.id);
    }
    if (this.skill.clever && m.t > m.swap) {
      m.swap = m.t + 140 + 240 * (1 - this.lord.trade) + this.rng.next() * 80;
      const { stock } = g.s, lack = (['pedra', 'madeira', 'pao', 'moeda'] as Resource[]).filter(r => stock[r] < 10).sort((a, b) => stock[a] - stock[b])[0], over = (Object.keys(PRICE) as Resource[]).filter(r => stock[r] > 34 && r !== lack).sort((a, b) => stock[b] * PRICE[b] - stock[a] * PRICE[a])[0];
      const o = near[Math.floor(this.rng.next() * near.length)];
      if (lack && over && o) R.offerSwap(o.id, [over, Math.max(5, Math.min(Math.floor(stock[over] / 2), Math.round((10 * PRICE[lack]) / PRICE[over])))], [lack, 10]);
    }
  }
  /** Vale a pena dar `out` por `into`? O que falta vale mais, e o que sobra vale menos. */
  fair(into: Load, out: Load) {
    const { stock } = this.game.s, worth = ([r, n]: Load, gain: boolean) => PRICE[r] * n * (stock[r] < 10 ? 1.5 : stock[r] > 60 ? (gain ? 0.5 : 0.7) : 1);
    return out[1] >= 3 && into[1] >= 3 && stock[out[0]] - out[1] >= (out[0] === 'pao' ? this.game.meals.kept : 3) && worth(into, true) >= worth(out, false) * 0.9;
  }

  // ---------- Guerra ----------

  private war() {
    const g = this.game, R = g.rivals, m = this.mind, { bold } = this.lord, { skill } = this;
    if (!R || m.t < Math.max(m.hit, skill.calm + (1 - bold) * 360) || R.s.parties.length || g.s.raids.length) return;
    const n = g.war.next, home = n.seconds < 200 ? Math.max(2, Math.ceil(n.strength * 1.1 - (n.defence - g.s.soldiers))) : 2, men = Math.floor(g.s.soldiers) - Math.max(2, home);
    if (men < 4) return;
    const me = scoreOf(g).total, list = this.others().filter(o => R.attackError(o.id) === null).map(o => {
      const odds = R.odds(men, o.defence), top = o.top > 0 ? 3 : o.points > me ? 0.6 : 0;
      return { o, odds, want: odds * (1 + bold + top + 0.4 * (m.sore[o.id] ?? 0) + (o.held ? 0.3 : 0)) };
    }).filter(q => q.odds >= (q.o.top > 0 ? 0.3 : skill.sure)).sort((a, b) => b.want - a.want)[0];
    if (!list || (bold < 0.15 && !list.o.top && !m.sore[list.o.id])) return;
    m.hit = m.t + skill.rest * (1.6 - bold) * (0.8 + this.rng.next() * 0.4);
    if (R.attack(list.o.id, men) === null) m.sore[list.o.id] = Math.max(0, (m.sore[list.o.id] ?? 0) - 1);
  }

  // ---------- Obras ----------

  /** As obras que fazem falta, da mais precisa para a menos. */
  private wishes(): Wish[] {
    const g = this.game, { stock } = g.s, n = (t: BuildingType) => g.count(t, false), P = this.people, room = g.housing - P, L = this.lord, out: Wish[] = [];
    const want = (type: BuildingType, most: number, at: number) => { if (n(type) < most) out.push({ type, at: at - n(type) * 0.4 }); };
    const next = g.war.next, weak = Math.max(0, Math.min(1, (next.strength * 1.2 - next.defence) / Math.max(4, next.strength)));
    want('lenhador', 1, 100); want('pedreira', 1, 98); want('lenhador', 2, 96);
    want('quinta', 1, 94); want('padaria', 1, 92);
    if (room <= 1 + P / 14 && stock.pao > 2) out.push({ type: 'casa', at: 95 - Math.max(0, room) * 2 });
    want('corticeiro', 1, 88); want('mercado', 1, 86);
    if (P > 11) { want('pedreira', 2, 84); want('corticeiro', 2, 80); }
    if (P > 12) { want('armeiro', 1, 78 + 14 * weak); want('quartel', 1, 77 + 15 * weak); }
    if (P > 15) { want('castelo', 1, 74 + 6 * L.guard + 8 * weak); want('igreja', 1, 70 + 6 * L.folk + 3 * L.pride); want('lenhador', 3, 72); }
    if (P > 18) { want('mercado', 1 + Math.round(1 + 1.4 * L.trade), 62 + 14 * L.trade); want('corticeiro', 2 * n('mercado'), 60 + 10 * L.trade); want('pedreira', 3, 66); }
    if (P > 18) { want('fonte', 1, 58 + 16 * L.pride); want('pelourinho', 1, 56 + 16 * L.pride); want('cruzeiro', 1, 54 + 16 * L.pride); want('castelo', 3, 60 + 12 * L.guard); }
    if (P > 22) { want('jardim', 1, 52 + 16 * L.pride); want('queijaria', 1, 54 + 8 * L.pride); want('adega', 1, 50 + 8 * L.pride); want('torre', 1 + Math.round(2 * L.guard), 48 + 16 * L.guard); want('quartel', Math.max(1, Math.ceil(this.wanted / 11) - 2), 56 + 14 * L.bold); want('tiro', 1, 57 + 14 * L.bold); if (this.wanted > 20) want('cavalos', 1, 54 + 14 * L.bold); want('armeiro', 2, 50 + 12 * L.bold); }
    if (P > 30) { want('moinho', 1, 61); want('quinta', 2, 60); want('padaria', 2, 58); want('fumeiro', 1, 46); want('lenhador', 4, 48); if (L.pride > 0.5) { want('jardim', 2, 44); want('fonte', 2, 42); } }
    // Quem está de braços cruzados serve para alguma coisa: casas dão gente, e gente dá pontos.
    if (room < 4) out.push({ type: 'casa', at: 64 });
    return out.sort((a, b) => b.at - a.at);
  }

  private build() {
    const g = this.game, { skill } = this, sites = g.s.buildings.filter(b => b.built < 1 || b.up !== undefined).length;
    if (g.war.besieged || g.havoc.ringing || sites >= skill.sites) return;
    const lack = new Set<Resource>();
    let hands = g.idle - g.s.buildings.reduce((n, b) => n + (b.built < 1 ? BUILDINGS[b.type].workers : 0), 0);
    for (const w of this.wishes()) {
      const def = BUILDINGS[w.type], cost = Object.keys(def.cost) as Resource[];
      if (def.workers > hands || cost.some(r => lack.has(r))) continue;
      if (!g.affordable(def.cost)) { for (const r of cost) if (g.s.stock[r] < def.cost[r]!) lack.add(r); continue; }
      if (this.put(w.type)) return;
    }
    if (!this.fence() && skill.clever) this.improve(lack);
  }
  private put(type: BuildingType): boolean {
    const g = this.game, h = g.hall;
    if (BUILDINGS[type].stages) return g.canPlace(type, 0, 0) === null && typeof g.place(type, 0, 0) !== 'string';
    // Cada coisa no seu canto: o que é barulhento um pouco mais longe da Câmara, os enfeites logo ali.
    const far = ['lenhador', 'pedreira', 'quinta', 'corticeiro', 'armeiro'].includes(type) ? 85 : type === 'torre' ? 160 : BUILDINGS[type].beauty ? 25 : 45, a = this.rng.next() * Math.PI * 2;
    const p = g.findSpot(type, h.x + Math.cos(a) * far, h.z + Math.sin(a) * far, 260) ?? g.findSpot(type, h.x, h.z, 420);
    return !!p && typeof g.build(p) !== 'string';
  }
  /** Melhora o que mais falta faz: casas quando não há onde pôr gente, e as oficinas do que é escasso. */
  private improve(lack: Set<Resource>) {
    const g = this.game, full = g.housing - this.people < 5, short = (b: Building) => { const o = BUILDINGS[b.type].outputs; return !!o && (Object.keys(o) as Resource[]).some(r => lack.has(r)); };
    const l = g.s.buildings.filter(b => STAGES[b.type] && b.built >= 1 && g.upgradeError(b) === null && this.has(g.nextLevel(b)!.cost, 4));
    const rate = (b: Building) => (short(b) ? 5 : b.type === 'casa' ? (full ? 4 : 1) : b.type === 'mercado' ? 2 + 2 * this.lord.trade : BUILDINGS[b.type].trains ? 3 * this.lord.bold : b.type === 'torre' ? 3 * this.lord.guard : 1.5) - (b.level ?? 1);
    const b = l.sort((x, y) => rate(y) - rate(x))[0];
    if (b && rate(b) > 0) g.upgrade(b.id);
  }
  /** Uma muralha à volta do que já está feito, quando houver pedra. */
  private fence(): boolean {
    const g = this.game, m = this.mind, lots = g.s.buildings.filter(b => b.lot).map(b => b.lot!);
    if (g.walls.at.size || m.t < m.wall || lots.length < 14 || g.s.stock.pedra < 24 - 10 * this.lord.guard + WALL.reserve) return false;
    m.wall = m.t + 90;
    const I = lots.map(q => q[0]), J = lots.map(q => q[1]);
    for (let e = 4; e < 13; e++) {
      const i0 = Math.min(...I) - e, i1 = Math.max(...I) + e, j0 = Math.min(...J) - e, j1 = Math.max(...J) + e, c: Cell[] = [[i0, j0], [i1, j0], [i1, j1], [i0, j1]], p = c.map((a, k) => g.walls.plan(a, c[(k + 1) % 4]));
      if (p.every(q => q.ok)) { for (const q of p) g.walls.add(q.cells); return true; }
    }
    return false;
  }
}
