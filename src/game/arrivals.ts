import type { BuildingType } from '../sim/data';
import { BUILDINGS } from '../sim/data';
import { ANNEXES, RANKS } from './models';
import { troopFigures } from './troops';

/** Segundos de jogo até se começarem a pedir as imagens da época seguinte. */
export const AHEAD = 240;

/** O que cada edifício traz consigo, além do próprio modelo. */
const WITH: Partial<Record<BuildingType, string[]>> = { moinho: ['moinho_velas'], quinta: ['horta', 'curral', 'porco', 'galinha', 'ovelha'], quartel: ['recruta', 'braco_lanca'], tiro: ['besteiro'], estalagem: ['mula'], mercado: ['mula'], fundicao: ['canhao'] };
/** Quem trabalha, os adereços da rua e o que só se vê em perigo, por ordem. */
const HANDS = ['obreiro', 'braco', 'braco_machado', 'braco_marreta', 'braco_martelo', 'braco_enxada', 'braco_pa'];
const ALWAYS = ['mulher', 'candeeiro', 'crianca', 'cao', 'canteiro', 'cipreste', 'sebe', 'gato', 'lenha', 'barris', 'banco', 'estendal', 'poco', 'carroca', 'laranjeira', 'pano', 'porta', 'cubelo', 'torre', 'menagem', 'escombros', 'fogueira'];
const LATER = [[], ['canhao', 'tenda', 'trincheira'], ['guarita', 'canhao']];

const eraOf = (t: BuildingType) => BUILDINGS[t].era ?? 0;
/** Os modelos de um edifício em todos os níveis a que chega nesta época. */
export function partsOf(type: BuildingType, era = 2): string[] {
  const own = type === 'casa' ? [...RANKS[0], 'casa_1', ...(era > 0 ? RANKS[2] : [])] : [type, ...(WITH[type] ?? [])];
  return [...own, ...(ANNEXES[type] ?? []).slice(0, era > 0 ? 2 : 1).map(a => a[0])];
}
/** As imagens que uma época traz de novo, pela ordem em que costumam fazer falta: primeiro os edifícios, depois os anexos e a tropa. */
export function needs(era: number): string[] {
  const types = (Object.keys(BUILDINGS) as BuildingType[]).filter(t => eraOf(t) === era), first = types.filter(t => t !== 'camara').flatMap(t => partsOf(t, era).slice(0, t === 'casa' ? 2 : 1));
  const rest = (Object.keys(BUILDINGS) as BuildingType[]).filter(t => eraOf(t) <= era).flatMap(t => partsOf(t, era));
  return [...new Set([...first.slice(0, 3), ...(era ? [] : HANDS), ...first, ...rest, ...troopFigures(era), ...(era ? LATER[era] : ALWAYS)])];
}
/** Tudo o que se pede numa época: o dela e o das anteriores e, no fim, o que não é de nenhuma. */
export function arrivals(era: number, all: string[]): string[] {
  const later = new Set([1, 2].filter(e => e > era).flatMap(needs)), now = [...new Set([...needs(era), ...Array.from({ length: era }, (_, e) => needs(e)).flat()])];
  for (const n of now) later.delete(n);
  return [...now, ...all.filter(n => !later.has(n) && !now.includes(n))];
}
