import type { Corps } from './corps';
import { RAIA } from './castile';
import { CAMPS, type BuildingType } from './data';
import type { Building, GameState } from './game';
import type { Goal } from './goals';

/*
 * Jogos gravados por versões mais antigas: o que mudou de nome, o que deixou de haver e onde ia cada um nos objetivos.
 * Corre uma vez, ao abrir; dali para a frente o jogo só conhece as regras de hoje.
 */

type Rec = Record<string, unknown>;
/** Bens que deixaram de existir, e em que se transformam: a farinha volta a trigo, e os três petiscos passam a um. */
const NOW: Record<string, string> = { farinha: 'cereal', queijo: 'petiscos', enchidos: 'petiscos', vinho: 'petiscos' };
/** Muda os nomes onde quer que estejam: armazém, carregos, saques, propostas e trocas («farinha>moeda»). */
function rename(v: unknown) {
  if (!v || typeof v !== 'object') return;
  const o = v as Rec;
  for (const [was, now] of Object.entries(NOW)) if (typeof o[was] === 'number') { o[now] = ((o[now] as number) ?? 0) + (o[was] as number); delete o[was]; }
  for (const k of Object.keys(o)) {
    const q = o[k];
    if (typeof q !== 'string') { rename(q); continue; }
    const p = q.split('>').map(r => NOW[r] ?? r);
    o[k] = p.length === 2 && p[0] === p[1] ? 'cortica' : p.join('>');
  }
}

/** Um quartel treinava os três tipos: o que treinava besteiros passa a campo de tiro, e o dos cavaleiros a cavalariça. O fumeiro e a adega passam a queijarias. */
function buildings(list: (Omit<Building, 'type'> & { type: string; trains?: Corps; pupil?: Corps; meal?: string; ate?: string })[]) {
  for (const b of list) {
    if (b.type === 'quartel' && b.trains) b.type = CAMPS[b.trains];
    if (b.type === 'fumeiro' || b.type === 'adega') b.type = 'queijaria' satisfies BuildingType;
    delete b.trains; delete b.pupil; delete b.meal; delete b.ate;
  }
}

/** O que custou cada capitão, por ordem: já não os há, e o soldo volta para o cofre. */
const SOLDO = [8, 16, 24];
/** Quem andava com um capitão continua onde estava, a caminho de casa; a guarnição que estava no campo também volta. */
function captains(s: GameState & { orders?: unknown }) {
  const old = (s.bands ?? []) as (NonNullable<GameState['bands']>[number] & { who?: string; out?: boolean; size?: number; prefer?: Corps; rest?: number })[], paid = old.filter(b => b.who).length;
  s.stock.moeda += SOLDO.slice(0, paid).reduce((a, b) => a + b, 0);
  s.bands = old.filter(b => b.out !== false);
  for (const b of s.bands as typeof old) { if (b.who) { delete b.orders; b.to = ''; } delete b.who; delete b.out; delete b.size; delete b.prefer; delete b.rest; }
  if (s.orders && s.army) s.army.to = '';
  delete s.orders;
}

/** Os objetivos de antes, por ordem. `9`: só a partir da versão 9; `c`: só nas partidas com privilégios; `s`: só a sós. */
const FREE: [string, string?][] = [['materiais'], ['casas'], ['pao'], ['carta', 'cs'], ['comercio'], ['vizinhos'], ['defesa'], ['atalaia', 's'], ['via0', 'cs'], ['merenda', '9'], ['castelo'], ['bonita', '9'], ['muralhas'], ['capitao', '9'],
  ['foral', 's'], ['merce', 'cs'], ['lagar', 's'], ['polvora', 's'], ['via1', 'cs'], ['restauracao', 's'], ['cortes', 'cs'], ['baluartes', 's'], ['praca', 's']];
/** Os dos capítulos, pelo último de cada um. */
const CHAPTER: Record<string, string[]> = {
  cerco: ['materiais', 'casas', 'pao', 'comercio', 'vizinhos', 'defesa', 'atalaia', 'castelo', 'muralhas', 'gente', 'cerco'],
  mercadores: ['oficios', 'pao', 'familias', 'feira', 'caridade', 'defesa', 'muralhas', 'irmas', 'mercadores'],
  montijo: ['oficios', 'pao', 'soldo', 'terco', 'cerca', 'aclamacao', 'cosmander', 'caminhos', 'montijo'],
  linhas: ['oficios', 'celeiros', 'praca', 'tiro', 'luzia', 'estrela', 'mantimentos', 'linhas']
};
/** Em que objetivo de hoje fica quem ia no `at` de uma versão antiga: no primeiro que ainda falte da lista de agora. */
export function goalNow(list: Goal[], at: number, was: number): number {
  const last = list[list.length - 1]?.id ?? '', solo = last === 'praca', old = CHAPTER[last] ?? FREE.filter(([, f = '']) => (was >= 9 || !f.includes('9')) && (solo || !f.includes('s')) && ((solo && was >= 8) || !f.includes('c'))).map(([id]) => id);
  if (at >= old.length) return list.length;
  const i = list.findIndex(g => old.indexOf(g.id) >= at);
  return i < 0 ? list.length - 1 : i;
}

/** Cada caminho tinha duas torres e ficou só com a de dentro: em que torre de hoje se transforma cada uma das de fora. */
const TOWER: Record<string, string[]> = { pitaranha: ['sever'], galegos: ['portagem'], areias: ['beira'], meada: ['coureleiros'], melrica: ['paianes'], sobral: ['alcogulo'], xevora: ['enxara'], retiro: ['abrilongo'], bolsa: ['graca'], ajuda: ['luzia'], caia: ['godinha', 'conceicao'] };
/** Quem tinha uma das duas fica com a que há; os homens juntam-se, e os que não cabem voltam para a vila, tal como quem ia a caminho. */
function towers(s: GameState) {
  const C = s.castile;
  if (!C) return;
  for (const out of C.posts.filter(p => TOWER[p.id])) {
    const p = C.posts.find(q => TOWER[out.id].includes(q.id));
    if (p) {
      const side = [p, out].some(q => q.side === 'nossa') ? 'nossa' : [p, out].some(q => q.side === 'deles') ? 'deles' : 'livre', men = [p, out].reduce((n, q) => n + (q.side === side ? q.men : 0), 0), fit = side === 'nossa' ? Math.min(men, RAIA.men) : men;
      s.soldiers += men - fit;
      Object.assign(p, { side, men: fit, up: Math.max(p.up, out.up) });
    }
    for (const b of C.bands.filter(q => q.post === out.id && q.ours)) { s.soldiers += b.men; s.stock.canhao = (s.stock.canhao ?? 0) + (b.guns ?? 0); }
    C.bands = C.bands.filter(b => b.post !== out.id);
    C.posts = C.posts.filter(q => q !== out);
  }
}

/** Põe em dia um jogo gravado por uma versão antiga (menos os objetivos e as muralhas de lanços, que precisam do mapa). */
export function modernise(state: GameState) {
  towers(state);
  if ((state.version as number) >= 11) return;
  const s = state as GameState & { boons?: string[] };
  rename(s);
  buildings(s.buildings);
  captains(s);
  // As benfeitorias do prestígio juntaram-se aos privilégios; as que deixaram de haver voltam a escolher-se.
  if (s.boons) s.charters = [...(s.charters ?? []), ...s.boons.filter(id => ['calcada', 'mestres', 'celeiro', 'fama', 'oficios', 'guarda'].includes(id))];
  delete s.boons;
}
