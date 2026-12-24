import { BALANCE, BUILDINGS, type BuildingType, type Resource } from './data';
import type { Building, Game } from './game';
import { SEASONS } from './seasons';
import { maker, supply, type Cause } from './advice';

const TYPES = Object.keys(BUILDINGS) as BuildingType[];

/** Os edifícios que fazem um bem, do primeiro ao último: o pão vem da quinta e da padaria. */
export function chain(r: Resource): BuildingType[] {
  const last = maker(r), first = Object.keys(BUILDINGS[last].inputs ?? {}) as Resource[];
  // Só a cadeia principal: a lenha e a moeda que também se gastam pelo caminho têm a sua própria folha.
  const from = first.find(q => q !== 'madeira' && q !== 'moeda' && q !== 'pedra');
  return [...(from ? chain(from) : []), last];
}
/** Quem gasta este bem a trabalhar. */
export const users = (r: Resource): BuildingType[] => TYPES.filter(t => BUILDINGS[t].inputs?.[r]);

/** Está a trabalhar, ou só à espera de matéria-prima? */
const able = (g: Game, b: Building) => b.built >= 1 && !b.paused && b.workers >= BUILDINGS[b.type].workers && !g.cutOff(b) && g.speed(b) > 0;
/** Voltas por minuto, se nada lhe faltar. */
const turns = (g: Game, b: Building) => (able(g, b) ? (60 / Math.max(0.1, g.cycle(b))) * g.speed(b) * g.pace(b.type) * g.milled(b) : 0);
const total = (g: Game, type: BuildingType) => g.s.buildings.reduce((n, b) => (b.type === type ? n + turns(g, b) : n), 0);

/** O que se faz por minuto, contando com o que falta às oficinas. */
export function made(g: Game, r: Resource, depth = 0): number {
  return TYPES.filter(t => BUILDINGS[t].outputs?.[r]).reduce((sum, type) => {
    const def = BUILDINGS[type], n = total(g, type);
    if (!n) return sum;
    // A matéria-prima chega para a oficina toda, ou só para parte dela?
    const share = depth > 3 ? 1 : Math.min(1, ...(Object.entries(def.inputs ?? {}) as [Resource, number][]).map(([q, k]) => (g.s.stock[q] > 25 ? 1 : made(g, q, depth + 1) / (n * k))));
    return sum + n * def.outputs![r]! * share;
  }, 0);
}
/** O que a gente come por minuto. */
export const eaten = (g: Game) => BALANCE.breadPerSettlerPerMinute * SEASONS[g.season.index].bread * g.charters.times('bread') * (g.s.settlers + g.ranks + (g.castile?.away ?? 0));
/** O que se gasta por minuto, com todos a trabalhar. */
export function used(g: Game, r: Resource): number {
  const work = g.s.buildings.reduce((n, b) => {
    const def = BUILDINGS[b.type], need = g.inputs(b)?.[r];
    if (!need || (def.trains && !g.room(def.trains)) || g.plenty(b.type)) return n;
    return n + turns(g, b) * need;
  }, 0);
  return work + (r === 'pao' ? eaten(g) : 0);
}

/** Como ter mais de um bem: o que está parado ou, se tudo trabalha, o elo que aperta. */
export function more(g: Game, r: Resource, depth = 0): Cause {
  const type = maker(r), stop = supply(g, r);
  if (stop && stop.why !== 'onWay') return stop;
  const n = total(g, type);
  for (const [q, k] of Object.entries(BUILDINGS[type].inputs ?? {}) as [Resource, number][])
    if (depth < 3 && g.s.stock[q] < 10 && made(g, q) < n * k * 0.95) { const c = more(g, q, depth + 1); return c.why === 'another' ? { ...c, why: 'narrow', vars: { ...c.vars, r: q, c: type } } : c; }
  // Uma oficina que um moinho pode ajudar anda mais depressa com ele do que com outra igual ao lado.
  const mill = TYPES.find(t => BUILDINGS[t].boost?.type === type);
  if (mill && !g.count(mill, false)) return { why: 'mill', vars: { b: mill, c: type }, fix: { kind: 'build', type: mill } };
  return { why: 'another', vars: { b: type, r }, fix: { kind: 'build', type } };
}

/** O que há mais de sobra e o que mais falta: a primeira troca que faz sentido propor. */
export function surplus(g: Game, goods: Resource[]): [Resource, Resource] {
  const { stock } = g.s, spare = (r: Resource) => stock[r] - (r === 'pao' ? 12 : r === 'madeira' || r === 'pedra' ? 14 : 2);
  const give = goods.filter(r => r !== 'moeda').reduce((a, b) => (spare(b) > spare(a) ? b : a)), poor = (['madeira', 'pedra', 'pao'] as const).filter(r => r !== give).reduce((a, b) => (stock[b] < stock[a] ? b : a));
  return stock.moeda > 12 && stock[poor] < 12 ? ['moeda', poor] : [give, 'moeda'];
}
