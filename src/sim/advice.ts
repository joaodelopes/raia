import { FOOD, type Building, type Game } from './game';
import { BALANCE, BUILDINGS, CAMPS, type BuildingType, type Resource } from './data';
import { RAIA } from './castile';
import { RIVAL } from './rivals';
import { ERAS } from './eras';
import { answerTo, CORPS, mainOf } from './corps';
import { amount } from './havoc';
import { TREATS } from './meals';
import { GRIT } from './grit';

/** O que se pode fazer com um toque para resolver um aviso. */
export type Fix =
  | { kind: 'build'; type: BuildingType }
  | { kind: 'look' | 'resume' | 'move' | 'improve'; id: number }
  | { kind: 'wall' }
  | { kind: 'raid' }
  | { kind: 'relief' }
  | { kind: 'trade'; /** O que se quer trazer. */ get?: Resource }
  | { kind: 'mission' }
  | { kind: 'rivals' }
  | { kind: 'raia'; id?: string }
  | { kind: 'sortie' }
  | { kind: 'era' }
  | { kind: 'truce' }
  | { kind: 'orders' }
  | { kind: 'bell' }
  | { kind: 'chase' }
  | { kind: 'pride' }
  | { kind: 'scores' }
  | { kind: 'captain' }
  | { kind: 'meal'; id: number }
  | { kind: 'mend'; /** Só este (sem isto, todos os que se puderem pagar). */ id?: number };
export type Vars = { b?: BuildingType; c?: BuildingType; r?: Resource; n?: number; d?: number; p?: string; o?: string; e?: string; /** Tipo de tropa e época (besta_0). */ k?: string };
/** Porque é que uma coisa não anda, e como se resolve. Os textos estão em i18n (w_<why>). */
export interface Cause { why: string; vars?: Vars; fix?: Fix }
/** Um aviso: o problema (a_<id>), a causa e a solução (`also`: outra saída). */
export interface Advice extends Cause { id: string; title?: Vars; bad: boolean; also?: Fix }

const TYPES = Object.keys(BUILDINGS) as BuildingType[];
/** Quem produz cada recurso. */
export const maker = (r: Resource) => TYPES.find(t => BUILDINGS[t].outputs?.[r])!;

const full = (g: Game) => g.s.settlers + g.ranks >= g.housing;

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
  const def = BUILDINGS[b.type], inputs = g.inputs(b), v = { b: b.type };
  if (b.built < 1) return { why: 'building', vars: v, fix: { kind: 'look', id: b.id } };
  if (g.cutOff(b)) return { why: 'siege', vars: v, fix: { kind: 'raid' } };
  if (b.fire) return { why: 'fire', vars: v };
  if (g.havoc.stage(b) > 2) { const c = mending(g, b); return b.mending ? { why: 'mending', vars: v } : c.why === 'mend' ? { ...c, why: 'ruin' } : c; }
  if (g.havoc.idle(b)) return { why: 'bell', vars: v, fix: { kind: 'bell' } };
  if (b.paused && !b.working) return { why: 'paused', vars: v, fix: { kind: 'resume', id: b.id } };
  if (b.workers < def.workers) {
    if (FOOD.includes(b.type) && g.spare(b)) return { why: 'move', vars: v, fix: { kind: 'move', id: b.id } };
    if (full(g)) return { ...make(g, 'casa'), why: 'housesFull', vars: v };
    if (g.s.stock.pao < 1) return { why: 'noBread', vars: v, fix: g.spare(b) ? { kind: 'move', id: b.id } : undefined };
    return { why: 'coming', vars: v, fix: g.spare(b) ? { kind: 'move', id: b.id } : undefined };
  }
  if (b.working || !inputs || depth > 4 || g.plenty(b.type)) return null;
  if (def.trains) {
    if (!g.room(def.trains)) return g.upgradeError(b) === null ? { why: 'garrisonUp', vars: v, fix: { kind: 'improve', id: b.id } } : { ...make(g, b.type), why: 'garrison', vars: v };
    if (g.idle <= 0) return full(g) ? { ...make(g, 'casa'), why: 'noRecruit' } : { why: 'coming', vars: v };
  }
  const r = (Object.keys(inputs) as Resource[]).find(q => g.s.stock[q] < inputs[q]!);
  return r ? supply(g, r, depth + 1) ?? { why: 'onWay', vars: { b: b.type, r } } : null;
}

/** Arranjar um edifício: com um toque, ou o que falta para isso. */
export function mending(g: Game, b: Building): Cause {
  const e = g.havoc.mendError(b), cost = g.havoc.cost(b), r = (Object.keys(cost) as Resource[]).find(q => g.s.stock[q] < cost[q]!);
  if (e === 'cost' && r) return { why: 'mendLack', vars: { b: b.type, r, n: Math.ceil(cost[r]! - g.s.stock[r]) }, fix: supply(g, r)?.fix };
  return { why: 'mend', vars: { b: b.type }, fix: e ? undefined : { kind: 'mend', id: b.id } };
}

/** Porque é que um recurso não chega: segue a cadeia até ao primeiro elo partido (null se estiver tudo a andar). */
export function supply(g: Game, r: Resource, depth = 0): Cause | null {
  const type = maker(r), have = g.s.buildings.filter(b => b.type === type);
  if (!have.length) return make(g, type);
  const why = have.map(b => stuck(g, b, depth));
  return why.includes(null) ? null : why[0];
}

/** A cadeia do pão tem dois elos: diz logo quais faltam. */
function bread(g: Game): Cause {
  const none = FOOD.filter(t => !g.count(t, false));
  if (none.length > 1) { const c = make(g, none[0]); return c.why === 'none' ? { ...c, why: 'chain', vars: { b: none[0], n: none.length } } : c; }
  const stop = supply(g, 'pao'), camp = g.camps().find(b => !b.paused);
  if (stop) return stop;
  if (!g.count('moinho', false) && g.affordable(BUILDINGS.moinho.cost) && g.s.stock.cereal > 2) return { why: 'mill', vars: { b: 'moinho', c: 'padaria' }, fix: { kind: 'build', type: 'moinho' } };
  return camp ? { why: 'soldiersEat', vars: { b: camp.type }, fix: { kind: 'look', id: camp.id } } : { why: 'breadWay' };
}

/** Falta pólvora para a tropa disparar? Ou alguém a faz, ou compra-se. */
function powder(g: Game): Cause | null {
  if (!g.era || g.powder || g.s.soldiers < 2) return null;
  if (!g.count('polvorista', false)) return { ...make(g, 'polvorista'), why: 'noPowder', vars: { b: 'polvorista' } };
  return supply(g, 'polvora') ?? { why: 'powderWay' };
}

/** Como ficar mais forte já: a pólvora e o castelo primeiro, depois soldados, baluartes e torres. */
export function stronger(g: Game): Cause {
  const dry = powder(g);
  if (dry?.fix) return dry;
  if (g.canPlace('castelo', 0, 0) === null) return { why: 'castle', fix: { kind: 'build', type: 'castelo' } };
  const all = g.s.buildings.filter(b => BUILDINGS[b.type].trains), open = all.filter(b => b.built < 1 || g.room(BUILDINGS[b.type].trains!));
  if (!all.length) return { ...make(g, 'quartel'), why: 'barracks' };
  if (open.length) {
    const on = open.find(b => !stuck(g, b)), camp = on ?? open[0];
    return on ? { why: 'training', vars: { b: camp.type }, fix: { kind: 'look', id: camp.id } } : stuck(g, camp)!;
  }
  // Está tudo cheio: falta algum dos outros tipos de tropa?
  const kind = CORPS.find(k => !g.count(CAMPS[k], false)), more = kind && make(g, CAMPS[kind]);
  if (more?.why === 'none') return { ...more, why: 'newCamp', vars: { b: CAMPS[kind!], k: `${kind}_${g.era}` } };
  if (g.allows('baluarte') && g.walls.inner.size && g.guns >= g.count('baluarte', false) * BUILDINGS.baluarte.guns!) { const b = make(g, 'baluarte'); if (b.why === 'none') return { ...b, why: 'bastion' }; }
  const t = make(g, 'torre');
  return t.why === 'none' ? { ...t, why: 'tower' } : t;
}

/** A vila está cercada: abrir as portas e lutar, ou esperar que desistam. */
function siege(g: Game): Advice {
  const w = g.war, camp = w.camp!, q = camp.siege!, bread = g.s.stock.pao, left = q.left / (g.trade.allies ? RAIA.siege.helped : 1);
  const need = Math.ceil((left / 60) * BALANCE.breadPerSettlerPerMinute * (g.s.settlers + g.ranks + g.castile!.away)), title = { n: camp.strength, d: w.sortieForce };
  if (camp.fight || q.sortie) return { id: 'siege', title, bad: true, why: 'sortieNow', fix: { kind: 'raid' } };
  // Com canhões a bater na muralha, esperar só serve se ela durar mais do que eles.
  const falls = w.wallLeft < left;
  if (w.sortieOdds >= 0.8) return { id: 'siege', title, bad: true, why: 'sortie', fix: { kind: 'sortie' } };
  if (falls) return { id: 'siege', title, bad: true, why: g.count('baluarte') && !g.powder ? 'siegeDry' : 'siegeGuns', vars: { n: Math.max(1, Math.ceil(w.wallLeft / 60)) }, fix: { kind: w.sortieError() ? 'raid' : 'sortie' } };
  // Só se conta o pão: o tempo certo está no contador em cima.
  return bread > need ? { id: 'siege', title, bad: false, why: 'siegeHold', fix: { kind: 'raid' }, also: w.sortieError() ? undefined : { kind: 'sortie' } } : { id: 'siege', title, bad: true, why: 'siegeBread', vars: { n: need }, fix: { kind: w.sortieError() ? 'raid' : 'sortie' } };
}

/** Vêm aí, e a tropa está fora da vila por ordem do jogador: conta a força que tem lá, sem muralhas nem castelo. */
function field(g: Game, n: number): Advice {
  const o = g.s.orders!, v = o.mode === 'hold' ? g.war.survey(o) : g.war.advance, d = Math.floor(v?.force ?? g.war.fieldForce(g.s.army ?? g.hall, 0, false)), title = { n, d };
  if (v && !v.onWay) return { id: 'field', title, bad: true, why: 'fieldOff', fix: { kind: 'orders' }, also: { kind: 'raid' } };
  const sure = d * 0.75 >= n;
  return { id: 'field', title, bad: !sure, why: sure ? 'fieldOk' : 'fieldWeak', fix: { kind: sure ? 'raid' : 'orders' }, also: { kind: sure ? 'orders' : 'raid' } };
}

/** Os avisos de agora, do mais urgente para o menos. */
export function advise(g: Game): Advice[] {
  const s = g.s, out: Advice[] = [], war = g.war, march = s.rivals?.marches[0], raid = war.foes[0], thief = war.thieves[0];
  const C = g.castile, hit = C?.assault?.band;
  if (hit) { const p = C!.post(hit.post), d = C!.defence(p), sure = d * 0.75 >= hit.men; out.push({ id: 'postRaid', title: { o: p.id, n: hit.men, d }, bad: !sure, why: sure ? 'postOk' : 'postWeak', fix: { kind: 'raia', id: p.id } }); }
  if (g.war.besieged) out.push(siege(g));
  else if (raid && !raid.from && s.orders && !raid.fight) out.push(field(g, raid.strength));
  else if ((raid && !raid.fight?.field) || march) {
    const n = raid?.strength ?? g.rivals!.force(march!.men), from = raid ? raid.from : march!.from, d = Math.floor(from ? war.guard : war.defence), sure = d * 0.75 >= n;
    const how: Cause = sure ? { why: 'raidOk', fix: raid && { kind: 'raid' } } : stronger(g);
    out.push(from ? { id: 'rival', title: { n, d, p: g.rivals?.name(from) }, bad: !sure, ...how } : { id: 'raid', title: { n, d }, bad: !sure, ...how, also: raid && !raid.fight && s.soldiers >= 1 ? { kind: 'orders' } : undefined });
  }
  // Vão ganhar e há gente na rua: que toque o sino.
  if (raid && !g.havoc.ringing && g.havoc.danger && !raid.siege && !raid.fight && war.eta(raid) < 60 && (raid.from ? war.guard : war.defence) * 0.75 < raid.strength) {
    const n = g.rules.toll ? g.havoc.exposed(g.s.buildings.find(b => b.id === raid.targetId) ?? raid) : 0;
    out.push({ id: 'bell', bad: true, why: n ? 'bellFolk' : 'bellGoods', fix: { kind: 'bell' } });
  }
  const no = war.orderError('attack');
  if (thief && (!no || no === 'men')) {
    // Ainda se vai a tempo? A tropa anda o dobro, mas eles levam avanço.
    const o = war.advance, late = !!o && o.seconds > war.eta(thief), title = { n: amount(thief.booty!) };
    out.push({ id: 'thief', title, bad: true, ...(s.orders?.mode === 'attack' ? { why: 'chasing', fix: { kind: 'raid' } } : no ? { why: 'chaseNone', fix: { kind: 'raid' } }
      : { why: late ? 'chaseLate' : o && o.odds >= 0.5 ? 'chase' : 'chaseHard', fix: { kind: 'chase' }, also: { kind: 'raid' } }) });
  }
  const hurt = g.havoc.wounded.filter(b => !b.mending && !b.fire);
  if (hurt.length && !raid) {
    const ready = hurt.filter(b => !g.havoc.mendError(b));
    out.push({ id: hurt.length > 1 ? 'hurts' : 'hurt', title: { n: hurt.length, b: hurt[0].type }, bad: false, ...(ready.length ? { why: hurt.length > 1 ? 'mendAll' : 'mend', fix: hurt.length > 1 ? { kind: 'mend' } : { kind: 'mend', id: ready[0].id } } : mending(g, hurt[0])) });
  }
  if (s.stock.pao < 1) out.push({ id: 'hunger', bad: true, ...bread(g) });
  else if (s.stock.pao < 5) { const c = bread(g); if (c.why !== 'breadWay' && c.why !== 'soldiersEat') out.push({ id: 'bread', bad: true, ...c }); }
  // A vila está por um fio.
  if (g.grit.on && g.grit.value < GRIT.low && !raid) out.push({ id: 'grit', title: { n: Math.ceil(g.grit.value) }, bad: true, why: s.stock.pao < 1 ? 'gritBread' : 'gritLow', fix: { kind: 'mission' } });
  const next = war.next;
  if (next.kind === 'post' && next.seconds < 150 && next.defence * 0.75 < next.strength) out.push({ id: 'weakPost', title: { o: next.post, n: next.strength, d: next.defence }, bad: true, why: C!.sendError(next.post!) ? 'noReinforce' : 'reinforce', fix: { kind: 'raia', id: next.post } });
  else if (!raid && !march && next.kind !== 'post' && next.seconds < 150 && war.defence * 0.75 < next.strength) {
    // Já não há tempo para obras: se houver moeda, compram-se tréguas.
    const peace = next.seconds < 100 && g.trade.truceError() === null;
    out.push({ id: 'weak', title: { n: next.strength, d: Math.floor(war.defence) }, bad: true, ...(peace ? { why: 'truce', vars: { n: g.trade.truceCost }, fix: { kind: 'truce' } as Fix } : stronger(g)) });
  }
  // Já se sabe de que gente é a próxima: se ninguém está a treinar quem lhe faz frente, ainda se vai a tempo.
  else if (!raid && !march && next.kind !== 'post' && next.seconds < 240 && s.soldiers >= 3) {
    const k = answerTo(next.mix), camp = g.camps(k)[0] ?? s.buildings.find(b => BUILDINGS[b.type].trains === k), vars = { k: `${k}_${g.era}`, b: CAMPS[k] };
    const how: Cause | null = !camp ? { ...make(g, CAMPS[k]), vars } : camp.paused && g.room(k) ? { why: 'counterOn', vars, fix: { kind: 'resume', id: camp.id } } : null;
    if (how?.fix && g.corps[k] < 0.35 * s.soldiers) out.push({ id: 'counter', title: { k: `${mainOf(next.mix)}_${g.era}` }, bad: false, ...how, why: camp ? how.why : 'counter', vars });
  }
  // Na sala: propostas dos outros jogadores à espera de resposta.
  const R = s.rivals, offer = R?.offers[0], peace = R && Object.keys(R.asks)[0];
  if (offer) out.push({ id: 'swap', title: { p: g.rivals!.name(offer.from) }, bad: false, why: 'swap', fix: { kind: 'rivals' } });
  if (peace) out.push({ id: 'peace', title: { p: g.rivals!.name(peace) }, bad: false, why: 'peace', vars: { n: RIVAL.truce / 60 }, fix: { kind: 'rivals' } });
  if (g.pride.due) out.push({ id: 'boon', bad: false, why: 'boon', fix: { kind: 'pride' } });
  if (g.advanceError() === null) out.push({ id: 'era', title: { e: ERAS[g.era + 1].id }, bad: false, why: 'era', fix: { kind: 'era' } });
  else if (!raid && !out.some(a => a.id === 'weak' || a.id === 'weakPost')) { const dry = powder(g); if (dry) out.push({ id: 'dry', bad: true, ...dry }); }
  const ask = s.trade.ask;
  if (ask) out.push({ id: 'ask', title: { n: ask.n, r: ask.res }, bad: false, why: g.trade.helpError() ? 'askLack' : 'askHave', fix: { kind: 'trade' } });
  if (s.goal > 0 && full(g)) out.push({ id: 'houses', bad: false, ...make(g, 'casa', 'house') });
  for (const r of ['madeira', 'pedra'] as const) if (s.stock[r] < 3 && !g.count(maker(r), false)) out.push({ id: 'none', title: { r }, bad: true, ...make(g, maker(r)) });
  for (const b of s.buildings) {
    if (b.built < 1 || b.paused || out.length > 3) continue;
    const def = BUILDINGS[b.type], inputs = g.inputs(b), c = stuck(g, b);
    if (!c || c.why === 'garrison' || c.why === 'garrisonUp' || c.why === 'onWay') continue;
    if (b.workers < def.workers) out.push({ id: 'worker', title: { b: b.type }, bad: false, ...c });
    else if (inputs && c.why !== 'building') {
      const r = (Object.keys(inputs) as Resource[]).find(q => s.stock[q] < inputs[q]!);
      if (r) out.push({ id: 'starved', title: { b: b.type, r }, bad: false, ...c });
    }
  }
  // Uma casa melhor aloja mais gente no mesmo lote: diz-se uma vez, até se fazer a primeira.
  if (!out.length && s.goal > 1 && !s.buildings.some(b => b.type === 'casa' && (b.level || b.up !== undefined))) { const b = s.buildings.find(q => q.type === 'casa' && g.upgradeError(q) === null); if (b) out.push({ id: 'improve', bad: false, why: 'improve', fix: { kind: 'improve', id: b.id } }); }
  // Petiscos no armazém e ninguém a merendar: que os ganhe a oficina que mais trabalha.
  if (!out.length && !s.buildings.some(b => b.meal === 'petisco') && TREATS.some(r => s.stock[r] >= 4)) {
    const b = s.buildings.filter(q => q.built >= 1 && q.working && g.meals.serves(q) && !TREATS.some(r => BUILDINGS[q.type].outputs![r])).sort((x, y) => (y.level ?? 1) - (x.level ?? 1))[0];
    if (b) out.push({ id: 'meal', bad: false, why: 'meal', vars: { b: b.type }, fix: { kind: 'meal', id: b.id } });
  }
  // Já se pode ter um capitão, e a vila ainda não tem nenhum.
  if (!out.length && s.goal > 6 && !g.bands.captains.length && g.ranks >= 4 && g.bands.hireError() === null && s.stock.moeda >= g.bands.cost.moeda! + 8) out.push({ id: 'captain', bad: false, why: 'captain', vars: { n: g.bands.cost.moeda }, fix: { kind: 'captain' } });
  if (g.walls.waiting) out.push({ id: 'wallStone', bad: false, ...(supply(g, 'pedra') ?? { why: 'stoneWay' }) });
  else if (g.walls.at.size && !s.wallQueue.length && !g.walls.inner.size) out.push({ id: 'wallOpen', bad: false, why: 'wallOpen', fix: { kind: 'wall' } });
  // Um aviso por problema: não vale a pena dizer duas vezes a mesma solução.
  const seen = new Set<string>();
  return out.filter(a => { const k = a.fix ? JSON.stringify(a.fix) : a.id + a.why; if (seen.has(k) || seen.has(a.id)) return false; seen.add(k); seen.add(a.id); return true; });
}
