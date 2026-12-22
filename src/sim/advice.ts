import { FOOD, type Building, type Game } from './game';
import { BUILDINGS, type BuildingType, type Resource } from './data';
import { RIVAL } from './rivals';

/** O que se pode fazer com um toque para resolver um aviso. */
export type Fix =
  | { kind: 'build'; type: BuildingType }
  | { kind: 'look' | 'resume' | 'move'; id: number }
  | { kind: 'wall' }
  | { kind: 'raid' }
  | { kind: 'trade' }
  | { kind: 'rivals' }
  | { kind: 'truce' };
export type Vars = { b?: BuildingType; c?: BuildingType; r?: Resource; n?: number; d?: number; p?: string };
/** Porque é que uma coisa não anda, e como se resolve. Os textos estão em i18n (w_<why>). */
export interface Cause { why: string; vars?: Vars; fix?: Fix }
/** Um aviso: o problema (a_<id>), a causa e a solução. */
export interface Advice extends Cause { id: string; title?: Vars; bad: boolean }

const TYPES = Object.keys(BUILDINGS) as BuildingType[];
/** Quem produz cada recurso. */
export const maker = (r: Resource) => TYPES.find(t => BUILDINGS[t].outputs?.[r])!;

const full = (g: Game) => g.s.settlers + g.s.soldiers >= g.housing;

/** Fazer mais um destes: se faltar material, aponta para quem o produz. */
function make(g: Game, type: BuildingType, why = 'none', depth = 0): Cause {
  const cost = BUILDINGS[type].cost, r = (Object.keys(cost) as Resource[]).find(q => g.s.stock[q] < cost[q]!);
  if (!r) return { why, vars: { b: type }, fix: { kind: 'build', type } };
  const from = maker(r), n = Math.ceil(cost[r]! - g.s.stock[r]);
  if (r === 'madeira' && type === from) return { why: 'twigs' };
  if (!g.count(from, false) && depth < 2) {
    const first = make(g, from, 'none', depth + 1);
    return first.why === 'twigs' ? first : { why: 'lackMaker', vars: { b: type, r, n, c: from }, fix: first.fix };
  }
  return { why: 'lack', vars: { b: type, r, n } };
}

/** Porque é que este edifício não está a trabalhar (null se estiver tudo bem). */
export function stuck(g: Game, b: Building, depth = 0): Cause | null {
  const def = BUILDINGS[b.type], v = { b: b.type };
  if (b.built < 1) return { why: 'building', vars: v, fix: { kind: 'look', id: b.id } };
  if (b.paused && !b.working) return { why: 'paused', vars: v, fix: { kind: 'resume', id: b.id } };
  if (b.workers < def.workers) {
    if (FOOD.includes(b.type) && g.spare(b)) return { why: 'move', vars: v, fix: { kind: 'move', id: b.id } };
    if (full(g)) return { ...make(g, 'casa'), why: 'housesFull', vars: v };
    if (g.s.stock.pao < 1) return { why: 'noBread', vars: v, fix: g.spare(b) ? { kind: 'move', id: b.id } : undefined };
    return { why: 'coming', vars: v, fix: g.spare(b) ? { kind: 'move', id: b.id } : undefined };
  }
  if (b.working || !def.inputs || depth > 4) return null;
  if (def.recruits) {
    if (g.s.soldiers >= g.garrison) return { ...make(g, 'quartel'), why: 'garrison' };
    if (g.idle <= 0) return full(g) ? { ...make(g, 'casa'), why: 'noRecruit' } : { why: 'coming', vars: v };
  }
  const r = (Object.keys(def.inputs) as Resource[]).find(q => g.s.stock[q] < def.inputs![q]!);
  return r ? supply(g, r, depth + 1) ?? { why: 'onWay', vars: { b: b.type, r } } : null;
}

/** Porque é que um recurso não chega: segue a cadeia até ao primeiro elo partido (null se estiver tudo a andar). */
export function supply(g: Game, r: Resource, depth = 0): Cause | null {
  const type = maker(r), have = g.s.buildings.filter(b => b.type === type);
  if (!have.length) return make(g, type);
  const why = have.map(b => stuck(g, b, depth));
  return why.includes(null) ? null : why[0];
}

/** A cadeia do pão tem três elos: diz logo quantos faltam. */
function bread(g: Game): Cause {
  const none = FOOD.filter(t => !g.count(t, false));
  if (none.length > 1) { const c = make(g, none[0]); return c.why === 'none' ? { ...c, why: 'chain', vars: { b: none[0], n: none.length } } : c; }
  return supply(g, 'pao') ?? (g.s.buildings.some(b => b.type === 'quartel' && b.workers >= 0 && b.built >= 1 && !b.paused)
    ? { why: 'soldiersEat', fix: { kind: 'look', id: g.s.buildings.find(b => b.type === 'quartel')!.id } } : { why: 'breadWay' });
}

/** Como ficar mais forte já: o castelo primeiro, depois soldados, depois torres. */
export function stronger(g: Game): Cause {
  if (g.canPlace('castelo', 0, 0) === null) return { why: 'castle', fix: { kind: 'build', type: 'castelo' } };
  const camp = g.s.buildings.find(b => b.type === 'quartel');
  if (!camp) return { ...make(g, 'quartel'), why: 'barracks' };
  if (g.s.soldiers < g.garrison) return stuck(g, camp) ?? { why: 'training', fix: { kind: 'look', id: camp.id } };
  const t = make(g, 'torre');
  return t.why === 'none' ? { ...t, why: 'tower' } : t;
}

/** Os avisos de agora, do mais urgente para o menos. */
export function advise(g: Game): Advice[] {
  const s = g.s, out: Advice[] = [], war = g.war, march = s.rivals?.marches[0], raid = s.raids[0];
  if (raid || march) {
    const n = raid?.strength ?? g.rivals!.force(march!.men), from = raid ? raid.from : march!.from, d = Math.floor(from ? war.guard : war.defence), sure = d * 0.75 >= n;
    const how: Cause = sure ? { why: 'raidOk', fix: raid && { kind: 'raid' } } : stronger(g);
    out.push(from ? { id: 'rival', title: { n, d, p: g.rivals?.name(from) }, bad: !sure, ...how } : { id: 'raid', title: { n, d }, bad: !sure, ...how });
  }
  if (s.stock.pao < 1) out.push({ id: 'hunger', bad: true, ...bread(g) });
  else if (s.stock.pao < 5) { const c = bread(g); if (c.why !== 'breadWay' && c.why !== 'soldiersEat') out.push({ id: 'bread', bad: true, ...c }); }
  const next = war.next;
  if (!raid && !march && next.seconds < 150 && war.defence * 0.75 < next.strength) {
    // Já não há tempo para obras: se houver moeda, compram-se tréguas.
    const peace = next.seconds < 100 && g.trade.truceError() === null;
    out.push({ id: 'weak', title: { n: next.strength, d: Math.floor(war.defence) }, bad: true, ...(peace ? { why: 'truce', vars: { n: g.trade.truceCost }, fix: { kind: 'truce' } as Fix } : stronger(g)) });
  }
  // Na sala: propostas dos outros jogadores à espera de resposta.
  const R = s.rivals, offer = R?.offers[0], peace = R && Object.keys(R.asks)[0];
  if (offer) out.push({ id: 'swap', title: { p: g.rivals!.name(offer.from) }, bad: false, why: 'swap', fix: { kind: 'rivals' } });
  if (peace) out.push({ id: 'peace', title: { p: g.rivals!.name(peace) }, bad: false, why: 'peace', vars: { n: RIVAL.truce / 60 }, fix: { kind: 'rivals' } });
  const ask = s.trade.ask;
  if (ask) out.push({ id: 'ask', title: { n: ask.n, r: ask.res }, bad: false, why: g.trade.helpError() ? 'askLack' : 'askHave', fix: { kind: 'trade' } });
  if (s.goal > 0 && full(g)) out.push({ id: 'houses', bad: false, ...make(g, 'casa', 'house') });
  for (const r of ['madeira', 'pedra'] as const) if (s.stock[r] < 3 && !g.count(maker(r), false)) out.push({ id: 'none', title: { r }, bad: true, ...make(g, maker(r)) });
  for (const b of s.buildings) {
    if (b.built < 1 || b.paused || out.length > 3) continue;
    const def = BUILDINGS[b.type], c = stuck(g, b);
    if (!c || c.why === 'garrison' || c.why === 'onWay') continue;
    if (b.workers < def.workers) out.push({ id: 'worker', title: { b: b.type }, bad: false, ...c });
    else if (def.inputs && c.why !== 'building') {
      const r = (Object.keys(def.inputs) as Resource[]).find(q => s.stock[q] < def.inputs![q]!);
      if (r) out.push({ id: 'starved', title: { b: b.type, r }, bad: false, ...c });
    }
  }
  if (g.walls.waiting) out.push({ id: 'wallStone', bad: false, ...(supply(g, 'pedra') ?? { why: 'stoneWay' }) });
  else if (g.walls.at.size && !s.wallQueue.length && !g.walls.inner.size) out.push({ id: 'wallOpen', bad: false, why: 'wallOpen', fix: { kind: 'wall' } });
  // Um aviso por problema: não vale a pena dizer duas vezes a mesma solução.
  const seen = new Set<string>();
  return out.filter(a => { const k = a.fix ? JSON.stringify(a.fix) : a.id + a.why; if (seen.has(k) || seen.has(a.id)) return false; seen.add(k); seen.add(a.id); return true; });
}
