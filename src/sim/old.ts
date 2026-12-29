import type { Corps } from './corps';
import { RAIA } from './castile';
import { CHARTERS } from './charters';
import { CAMPS, type Stock } from './data';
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

/** Um quartel treinava os três tipos: o que treinava besteiros passa a campo de tiro, e o dos cavaleiros a cavalariça. O fumeiro e a adega passaram a queijarias, que já também não há (ver `shed`). */
function buildings(list: (Omit<Building, 'type'> & { type: string; trains?: Corps; pupil?: Corps; meal?: string; ate?: string })[]) {
  for (const b of list) {
    if (b.type === 'quartel' && b.trains) b.type = CAMPS[b.trains];
    if (b.type === 'fumeiro' || b.type === 'adega') b.type = 'queijaria';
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

/** Bens que saíram do jogo, e quantas moedas se dão por cada um que ainda houvesse. */
const GONE: Record<string, number> = { petiscos: 0.5, azeite: 2, armas: 1, polvora: 0.5 };
/** O que custaram os edifícios que saíram; `UPS`, o que se gastou a melhorá-los (e à Casa da Pólvora, que já não tem níveis). */
const CLOSED: Record<string, Partial<Stock>> = { armeiro: { madeira: 3, pedra: 3 }, queijaria: { madeira: 4, pedra: 3 } }, UPS: Partial<Stock>[] = [{ madeira: 3, pedra: 4 }, { madeira: 5, pedra: 8, moeda: 6 }];
/** O que se dá por cada privilégio que deixou de haver. */
const PARDON = 20;
/** O que aqui houver dos bens que saíram passa a moeda. */
function cash(l?: Rec) {
  let coins = 0;
  for (const [r, k] of Object.entries(GONE)) if (l && r in l) { coins += (Number(l[r]) || 0) * k; delete l[r]; }
  if (l && coins) l.moeda = ((l.moeda as number) ?? 0) + Math.floor(coins);
}
/** Saíram as armas, o queijo, o azeite, a pólvora do armazém e os privilégios que não eram de nenhuma época: ninguém perde o que lá tinha posto. */
function shed(s: GameState & { trade?: { giftIn?: number } }) {
  const gone = (deal: string | null) => !!deal && deal.split('>').some(r => r in GONE), add = (c: Partial<Stock>) => { for (const [r, n] of Object.entries(c) as [keyof Stock, number][]) s.stock[r] = (s.stock[r] ?? 0) + n; };
  const T = s.trade;
  if (T) {
    for (const q of T.trips ?? []) if (gone(q.deal)) { if (!q.ready) add(q.load); else { q.deal = 'cortica'; cash(q.load); cash(q.get); } }
    T.trips = (T.trips ?? []).filter(q => !gone(q.deal));
    if (gone(T.repeat)) T.repeat = null;
    if (T.ask && T.ask.res in GONE) T.ask = null;
    delete (T as { giftIn?: number }).giftIn;
  }
  cash(s.stock);
  for (const r of s.raids ?? []) cash(r.booty);
  s.carriers = (s.carriers ?? []).filter(c => !c.cargo || !(c.cargo in GONE));
  const known = CHARTERS.map(c => c.id), kept = s.charters?.filter(id => known.includes(id));
  if (kept) { add({ moeda: PARDON * (s.charters!.length - kept.length) }); s.charters = kept; }
  for (const b of s.buildings as (Building & { fed?: number })[]) {
    const cost = CLOSED[b.type];
    delete b.fed;
    if (!cost && (b.type as string) !== 'polvorista') continue;
    UPS.slice(0, (b.level ?? 1) - (b.up === undefined ? 1 : 0)).forEach(add);
    if (cost) add(cost); else { delete b.level; delete b.up; Object.assign(b, { workers: 0, working: false, progress: 0 }); }
  }
  s.buildings = s.buildings.filter(b => !CLOSED[b.type]);
  const R = s.rivals, swap = <Q extends { give: [string, number]; want: [string, number] }>(l: Q[]) => l.filter(q => !(q.give[0] in GONE) && !(q.want[0] in GONE));
  if (R) { R.offers = swap(R.offers); R.sent = swap(R.sent); for (const p of R.parties) p.loot = p.loot.filter(([r]) => !(r in GONE)); }
}

/** Põe em dia um jogo gravado por uma versão antiga (menos os objetivos e as muralhas de lanços, que precisam do mapa). */
export function modernise(state: GameState) {
  if ((state.version as number) < 12) towers(state);
  if ((state.version as number) < 11) eleven(state);
  shed(state);
}
function eleven(state: GameState) {
  const s = state as GameState & { boons?: string[] };
  rename(s);
  buildings(s.buildings);
  captains(s);
  // As benfeitorias do prestígio juntaram-se aos privilégios.
  if (s.boons) s.charters = [...(s.charters ?? []), ...s.boons];
  delete s.boons;
}
