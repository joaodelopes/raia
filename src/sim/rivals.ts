import { CORPS, headcount, type Mix } from './corps';
import { RESOURCES, type Resource, type Stock } from './data';
import type { Game, Vec2 } from './game';
import { TROPHIES, TROPHY, feats, type TrophyId } from './score';
import type { Raid } from './war';

/** Tudo o que é afinação da sala de rivais. */
export const RIVAL = {
  points: 120,                  // ganha quem lá chegar…
  hold: 120,                    // … e se aguentar com eles estes segundos, que os troféus ainda se podem perder
  peace: 480,                   // segundos sem ataques entre jogadores no começo
  shield: 240,                  // e depois de uma vila ser atacada
  force: 1.3,                   // quem ataca escolhe os melhores: 10 homens valem 13
  muster: 40, pace: 60,         // viagem: juntar a tropa (s) e andar (m por segundo, que o mapa é grande)
  reach: 620,                   // a que distância (m) da Câmara os defensores os avistam
  loot: { perMan: 4, share: 0.35 },
  truce: 300, answer: 90,       // tréguas entre jogadores e tempo para responder a uma proposta
  patience: 420                 // se não houver notícias do ataque ao fim deste tempo, a tropa volta
};

/** O que se sabe de cada rival (vem da sala). */
export interface RivalInfo extends Vec2 { id: string; seat: number; name: string; here: boolean; shield: number }
/** A ligação da simulação à sala: quem são os outros e como se lhes manda um recado. */
export interface RivalLink {
  rival(id: string): RivalInfo | undefined; send(to: string, msg: Msg): boolean;
  /** O que cada vila que está na sala tem de cada coisa que dá troféu, e os que são dela. */
  claims?(): Claim[]; seat?: number;
}
export interface Claim { id: string; seat: number; feats: number[]; held: number }

export type Load = [Resource, number];
/** Recados entre jogadores: ataque e resultado, tréguas propostas e aceites, troca proposta e resposta. */
export type Msg =
  | { k: 'ataque'; n: number; m: number; w: number; t?: number[] } // t: quantos de cada tipo de tropa
  | { k: 'fim'; n: number; m: number; w: 0 | 1 | 2; l: Load[] }   // w: 0 perdeu, 1 ganhou, 2 nem lutou
  | { k: 'paz' } | { k: 'sim' }
  | { k: 'troca'; n: number; g: Load; q: Load }
  | { k: 'aceito'; n: number } | { k: 'nao'; n: number };

/** Tropa minha fora da vila. */
export interface Party { id: number; to: string; men: number; stage: 'out' | 'fight' | 'back'; left: number; way: number; loot: Load[]; alone: number; /** Quantos vão de cada tipo. */ team?: Mix }
/** Tropa de um rival a caminho daqui. */
export interface March { n: number; from: string; men: number; left: number; mix?: Mix }
export interface Offer { n: number; from: string; give: Load; want: Load; left: number }
export interface RivalsState {
  shield: number;
  parties: Party[]; marches: March[];
  wins: number; holds: number; losses: number; deals: number;
  truces: Record<string, number>;
  asked: Record<string, number>;     // tréguas que propus
  asks: Record<string, number>;      // tréguas que me propuseram
  offers: Offer[];                   // trocas que me propuseram
  sent: { id: number; to: string; give: Load; want: Load; left: number }[];
  /** Troféus que são meus, um bit por cada um. */
  held?: number;
}
export const freshRivals = (shield = RIVAL.peace): RivalsState => ({ shield, parties: [], marches: [], wins: 0, holds: 0, losses: 0, deals: 0, truces: {}, asked: {}, asks: {}, offers: [], sent: [] });

export type RivalEvent =
  | { kind: 'march'; from: string; men: number; seconds: number }
  | { kind: 'held'; from: string; lost: number }
  | { kind: 'sacked'; from: string; loot: Load[]; gate: boolean }
  | { kind: 'duel'; to: string; result: 0 | 1 | 2; men: number; lost: number; loot: Load[] }
  | { kind: 'partyBack'; to: string; men: number }
  | { kind: 'peaceAsk' | 'peaceOn' | 'swapAsk' | 'swapOn' | 'swapOff'; from: string }
  | { kind: 'trophy'; id: TrophyId; got: boolean; from?: string }
  | { kind: 'shieldOver' };

export type RivalError = 'men' | 'shield' | 'peace' | 'gone' | 'party' | 'cost' | 'wait' | 'line';

const isRes = (r: unknown): r is Resource => RESOURCES.includes(r as Resource);
const int = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : lo);
/** A tropa que aí vem, em partes; quem joga com uma versão antiga não diz, e conta como um pouco de cada. */
const mixOf = (t: unknown): Mix | undefined => {
  if (!Array.isArray(t) || t.length !== CORPS.length) return;
  const l = t.map(n => int(n, 0, 120)), all = l.reduce((a, b) => a + b, 0);
  return all ? { lanca: l[0] / all, besta: l[1] / all, cavalo: l[2] / all } : undefined;
};
const load = (l: unknown): Load | null => (Array.isArray(l) && isRes(l[0]) && int(l[1], 0, 200) > 0 ? [l[0], int(l[1], 0, 200)] : null);

/**
 * Os outros jogadores, vistos por uma vila. Cada vila corre no aparelho do seu jogador e só trocam recados: quem é
 * atacado é que faz a luta (com a sua tropa, torres e muralhas) e manda dizer como acabou.
 */
export class Rivals {
  constructor(private game: Game, private link: RivalLink, shield = RIVAL.peace) { this.game.s.rivals ??= freshRivals(shield); }
  get s(): RivalsState { return this.game.s.rivals!; }

  /** Nome de um rival, para as mensagens. */
  name(id: string) { return this.link.rival(id)?.name ?? '?'; }
  /** Segundos de viagem até à vila de um rival. */
  travel(id: string): number {
    const r = this.link.rival(id), h = this.game.hall;
    return r ? Math.round(RIVAL.muster + Math.hypot(r.x - h.x, r.z - h.z) / RIVAL.pace) : 0;
  }
  /** Força com que estes homens atacam. */
  force(men: number) { return Math.round(men * RIVAL.force); }
  /** Hipótese de estes homens ganharem a uma defesa (0..1), com a sorte que a luta tem. */
  odds(men: number, defence: number) { return Math.max(0, Math.min(1, (this.force(men) / Math.max(1, defence) - 0.75) / 0.5)); }
  get marching() { return this.s.parties.reduce((n, p) => n + p.men, 0); }

  // ---------- Guerra ----------

  attackError(id: string): RivalError | null {
    const r = this.link.rival(id);
    if (!r?.here) return 'gone';
    if (this.s.truces[id] > 0) return 'peace';
    if (r.shield > 0) return 'shield';
    if (this.s.parties.length) return 'party';
    return this.game.s.soldiers > 0 ? null : 'men';
  }
  /** Manda homens contra a vila de um rival. Quem ataca deixa de estar protegido. */
  attack(id: string, men: number): RivalError | null {
    const e = this.attackError(id), s = this.game.s;
    if (e) return e;
    men = Math.max(1, Math.min(s.soldiers, Math.floor(men)));
    const way = this.travel(id), n = s.nextId++, team = headcount(this.game.corps, men);
    if (!this.link.send(id, { k: 'ataque', n, m: men, w: way, t: CORPS.map(k => team[k]) })) return 'line';
    s.soldiers -= men;
    this.s.shield = 0;
    this.s.parties.push({ id: n, to: id, men, stage: 'out', left: way, way, loot: [], alone: 0, team });
    return null;
  }
  /** Besteiros e cavaleiros que andam fora, contra os outros. */
  get team() { return this.s.parties.reduce((n, p) => ({ besta: n.besta + (p.team?.besta ?? 0), cavalo: n.cavalo + (p.team?.cavalo ?? 0) }), { besta: 0, cavalo: 0 }); }
  /** Ficam só estes homens: as baixas repartem-se por todos os tipos. */
  private shrink(p: Party, men: number) {
    const was = p.team, now = was && headcount(was, men), c = this.game.s.corps;
    if (was && now && c) for (const k of ['besta', 'cavalo'] as const) c[k] = Math.max(0, c[k] - (was[k] - now[k]));
    p.team = now; p.men = men;
  }
  /** A tropa volta para casa, pelo mesmo caminho. */
  private home(p: Party) { p.stage = 'back'; p.left = p.way; }

  /** Acabou a luta à nossa porta: conta-se quem ficou de pé e o que levam, e manda-se dizer. */
  settle(r: Raid) {
    const s = this.game.s, win = r.fight!.win, men = r.men ?? r.strength, from = r.from!;
    const loot: Load[] = [];
    let left: number;
    if (win) { left = Math.floor(men * 0.35); this.s.holds++; }
    else {
      left = Math.max(1, men - Math.floor(r.fight!.defence / 4));
      this.s.losses++;
      // Com a muralha fechada só arrombam a porta: o armazém fica a salvo.
      if (!r.gate) {
        const total = this.game.wealth, want = Math.min(left * RIVAL.loot.perMan, total * RIVAL.loot.share);
        for (const k of RESOURCES) { const n = Math.floor((s.stock[k] / Math.max(1, total)) * want); if (n > 0) { s.stock[k] -= n; loot.push([k, n]); } }
      }
    }
    this.s.shield = Math.max(this.s.shield, RIVAL.shield);
    this.link.send(from, { k: 'fim', n: r.party ?? 0, m: left, w: win ? 0 : 1, l: loot });
    this.game.events.push(win ? { kind: 'held', from, lost: r.fight!.fallen } : { kind: 'sacked', from, loot, gate: !!r.gate });
  }

  // ---------- Tréguas e trocas ----------

  peaceError(id: string): RivalError | null { return !this.link.rival(id)?.here ? 'gone' : this.s.truces[id] > 0 ? 'peace' : this.s.asked[id] > 0 ? 'wait' : null; }
  /** Propõe tréguas, ou aceita as que já foram propostas. */
  offerPeace(id: string): RivalError | null {
    const e = this.peaceError(id);
    if (e) return e;
    if (this.s.asks[id] > 0) { delete this.s.asks[id]; if (!this.link.send(id, { k: 'sim' })) return 'line'; this.calm(id); return null; }
    if (!this.link.send(id, { k: 'paz' })) return 'line';
    this.s.asked[id] = RIVAL.answer;
    return null;
  }
  refusePeace(id: string) { delete this.s.asks[id]; }
  private calm(id: string) { this.s.truces[id] = RIVAL.truce; this.game.events.push({ kind: 'peaceOn', from: id }); }

  swapError(id: string, give: Load): RivalError | null {
    if (!this.link.rival(id)?.here) return 'gone';
    if (this.s.sent.some(o => o.to === id)) return 'wait';
    return this.game.s.stock[give[0]] >= give[1] ? null : 'cost';
  }
  /** Propõe uma troca. O que se dá fica logo de parte e volta se o outro não quiser. */
  offerSwap(id: string, give: Load, want: Load): RivalError | null {
    const e = this.swapError(id, give);
    if (e) return e;
    const n = this.game.s.nextId++;
    if (!this.link.send(id, { k: 'troca', n, g: give, q: want })) return 'line';
    this.game.s.stock[give[0]] -= give[1];
    this.s.sent.push({ id: n, to: id, give, want, left: RIVAL.answer + 30 });
    return null;
  }
  answerSwap(from: string, n: number, yes: boolean): RivalError | null {
    const o = this.s.offers.find(q => q.from === from && q.n === n), stock = this.game.s.stock;
    if (!o) return 'gone';
    if (yes && stock[o.want[0]] < o.want[1]) return 'cost';
    if (!this.link.send(from, { k: yes ? 'aceito' : 'nao', n })) return 'line';
    this.s.offers = this.s.offers.filter(q => q !== o);
    if (yes) { stock[o.want[0]] -= o.want[1]; stock[o.give[0]] += o.give[1]; this.s.deals++; this.game.events.push({ kind: 'swapOn', from }); }
    return null;
  }
  private refund(o: RivalsState['sent'][number]) {
    this.s.sent = this.s.sent.filter(q => q !== o);
    this.game.s.stock[o.give[0]] += o.give[1];
    this.game.events.push({ kind: 'swapOff', from: o.to });
  }

  // ---------- Recados ----------

  /** Chegou um recado. Vem de outro aparelho: só se aceita o que faz sentido. */
  receive(from: string, m: Msg) {
    const s = this.s, g = this.game;
    if (!m || typeof m !== 'object' || !this.link.rival(from)) return;
    if (m.k === 'ataque') {
      const n = int(m.n, 0, 1e9), men = int(m.m, 0, 120), w = int(m.w, 10, 400);
      if (!men || s.marches.some(q => q.from === from)) return;
      if (s.truces[from] > 0 || s.shield > 0) { this.link.send(from, { k: 'fim', n, m: men, w: 2, l: [] }); return; }
      s.marches.push({ n, from, men, left: w, mix: mixOf(m.t) });
      g.events.push({ kind: 'march', from, men, seconds: w });
    } else if (m.k === 'fim') {
      const p = s.parties.find(q => q.id === m.n && q.to === from);
      if (!p || p.stage === 'back') return;
      const men = int(m.m, 0, p.men), result = m.w === 1 ? 1 : m.w === 2 ? 2 : 0;
      p.loot = (Array.isArray(m.l) ? m.l : []).slice(0, RESOURCES.length).map(load).filter(l => l !== null);
      g.events.push({ kind: 'duel', to: from, result, men, lost: p.men - men, loot: p.loot });
      if (result === 1) s.wins++;
      this.shrink(p, men);
      if (men) this.home(p); else s.parties = s.parties.filter(q => q !== p);
    } else if (m.k === 'paz') {
      if (s.asked[from] > 0) { delete s.asked[from]; this.calm(from); this.link.send(from, { k: 'sim' }); } // os dois quiseram ao mesmo tempo
      else if (!(s.truces[from] > 0)) { s.asks[from] = RIVAL.answer; g.events.push({ kind: 'peaceAsk', from }); }
    } else if (m.k === 'sim') {
      if (s.asked[from] > 0) { delete s.asked[from]; if (!(s.truces[from] > 0)) this.calm(from); }
    } else if (m.k === 'troca') {
      const give = load(m.g), want = load(m.q);
      if (!give || !want || s.offers.some(o => o.from === from)) return;
      s.offers.push({ n: int(m.n, 0, 1e9), from, give, want, left: RIVAL.answer });
      g.events.push({ kind: 'swapAsk', from });
    } else if (m.k === 'aceito' || m.k === 'nao') {
      const o = s.sent.find(q => q.id === m.n && q.to === from);
      if (!o) return;
      if (m.k === 'nao') { this.refund(o); return; }
      s.sent = s.sent.filter(q => q !== o);
      g.s.stock[o.want[0]] += o.want[1];
      s.deals++;
      g.events.push({ kind: 'swapOn', from });
    }
  }

  /** Quem tem mais de cada coisa: tira-se um troféu a outro com uma décima parte a mais, para não andar cá e lá. */
  private contest() {
    const mine = feats(this.game), seat = this.link.seat ?? 0, others = this.link.claims?.() ?? [], s = this.s;
    TROPHIES.forEach(({ id, least }, k) => {
      const bit = 1 << k, v = mine[k], have = !!((s.held ?? 0) & bit), owner = others.find(o => o.held & bit);
      const more = (o: Claim) => o.feats[k] > v || (o.feats[k] === v && o.seat < seat); // está à minha frente
      if (have ? v >= least && !(owner && more(owner)) : v < least || others.some(o => (o === owner ? v < Math.max(o.feats[k] + 1, o.feats[k] * TROPHY.ahead) : more(o)))) return;
      s.held = (s.held ?? 0) ^ bit;
      this.game.events.push({ kind: 'trophy', id, got: !have, from: owner?.id });
    });
  }
  private sinceContest = 0;

  step(dt: number) {
    const s = this.s, g = this.game;
    if ((this.sinceContest += dt) >= 1) { this.sinceContest = 0; this.contest(); }
    if (s.shield > 0 && (s.shield = Math.max(0, s.shield - dt)) === 0) g.events.push({ kind: 'shieldOver' });
    for (const l of [s.truces, s.asked, s.asks]) for (const k of Object.keys(l)) if ((l[k] -= dt) <= 0) delete l[k];
    s.offers = s.offers.filter(o => (o.left -= dt) > 0);
    for (const o of [...s.sent]) if ((o.left -= dt) <= 0) this.refund(o);
    // Vêm aí: ao fim da viagem aparecem no campo, do lado da vila deles.
    for (const m of [...s.marches]) {
      if ((m.left -= dt) > 0) continue;
      s.marches = s.marches.filter(q => q !== m);
      const r = this.link.rival(m.from), h = g.hall, a = r ? Math.atan2(r.z - h.z, r.x - h.x) : 0;
      g.war.assault({ x: h.x + Math.cos(a) * RIVAL.reach, z: h.z + Math.sin(a) * RIVAL.reach }, this.force(m.men), { from: m.from, party: m.n, men: m.men, seat: r?.seat ?? 0, mix: m.mix });
    }
    for (const p of [...s.parties]) {
      p.left -= dt;
      if (p.stage !== 'back') {
        // O rival saiu da sala: não há com quem lutar.
        p.alone = this.link.rival(p.to)?.here ? 0 : p.alone + dt;
        if (p.stage === 'out' && p.left <= 0) { p.stage = 'fight'; p.left = RIVAL.patience; }
        if (p.alone > 45 || (p.stage === 'fight' && p.left <= 0)) { this.home(p); g.events.push({ kind: 'duel', to: p.to, result: 2, men: p.men, lost: 0, loot: [] }); }
      } else if (p.left <= 0) {
        s.parties = s.parties.filter(q => q !== p);
        g.s.soldiers += p.men;
        for (const [r, n] of p.loot) g.s.stock[r] += n;
        g.events.push({ kind: 'partyBack', to: p.to, men: p.men });
      }
    }
  }
}
