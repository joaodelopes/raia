import type { BuildingType, Resource } from '../sim/data';
import type { Game } from '../sim/game';
import { SEASONS } from '../sim/seasons';
import type { Person } from './folk';

/** Nomes da época, para a gente não ser anónima. */
const MEN = ['Afonso', 'Gil', 'Vasco', 'Lopo', 'Mem', 'Nuno', 'Fernão', 'Duarte', 'Martim', 'Estêvão', 'Rui', 'Álvaro', 'Pêro', 'Garcia'];
const WOMEN = ['Brites', 'Inês', 'Mécia', 'Leonor', 'Aldonça', 'Violante', 'Guiomar', 'Teresa', 'Constança', 'Iria', 'Catarina', 'Isabel', 'Branca', 'Joana'];
export const nameOf = (id: number, woman: boolean) => { const l = woman ? WOMEN : MEN; return l[(id * 5 + 3) % l.length]; };

/** O que falta à vila e a gente sente, do mais grave para o menos: a frase (tk_<why>) e o desenho do balão. */
export function worries(g: Game): { why: string; icon: string }[] {
  const s = g.s, out: { why: string; icon: string }[] = [], say = (why: string, icon: string) => out.push({ why, icon });
  if (g.war.besieged) say('siege', 'soldado'); else if (g.war.foes.length) say('foe', 'soldado');
  if (s.stock.pao < 1) say('hunger', 'pao'); else if (s.stock.pao < 5) say('bread', 'pao');
  if (s.goal > 0 && s.settlers + g.ranks >= g.housing) say('houses', 'lar');
  for (const r of ['madeira', 'pedra'] as const) if (s.stock[r] < 5) say(r, r);
  if (g.havoc.wounded.some(b => !b.fire && !b.mending)) say('hurt', 'lar');
  const n = g.war.next;
  if (!g.war.foes.length && n.kind !== 'post' && n.seconds < 200 && g.war.defence * 0.75 < n.strength) say('weak', 'soldado');
  return out;
}

/** Do que se fala nas ruas: primeiro o que falta; quando está tudo bem, coisas boas. */
export const topics = (g: Game) => [...worries(g).map(w => w.icon), ...(worries(g).length > 1 ? [] : ['coracao', 'nota', 'pao'])];

const SEASON = { primavera: 'spring', verao: 'summer', outono: 'autumn', inverno: 'winter' } as const;
const GOING = new Set<BuildingType | 'largo'>(['fonte', 'mercado', 'igreja', 'padaria', 'jardim', 'estalagem', 'casa', 'largo']);

/**
 * A frase (chave tk_*) de quem foi tocado. Uma vez sim, uma vez não, diz o que falta à vila; nas outras conta o que está a
 * fazer. `n`: quantas vezes já se falou com alguém, para as frases irem mudando.
 */
export function phrase(g: Game, p: Person, to: BuildingType | 'largo' | undefined, late: boolean, n: number): string {
  const was = p.mode === 'acena' ? p.was : p.mode, w = worries(g);
  if (w.length && (w[0].why === 'foe' || w[0].why === 'siege')) return w[0].why;
  if (p.kid) return n % 2 ? 'brinca2' : 'brinca';
  if (was === 'danca') return 'danca';
  if (was === 'festeja') return 'festeja';
  if (w.length && n % 2 === 0) return w[(n >> 1) % w.length].why;
  if (was === 'fala') return 'fala';
  if (late) return 'noite';
  if (was === 'anda' && n % 3 !== 2) return to && GOING.has(to) ? to : 'trabalho';
  return g.walls.inner.size && n % 4 === 1 ? 'wall' : n % 2 ? 'happy' : SEASON[SEASONS[g.season.index].id];
}

/** Um carregador: o que leva, ou que já entregou. */
export const load = (cargo?: Resource) => (cargo ? 'leva' : 'volta');
