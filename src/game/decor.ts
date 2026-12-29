import { hash2 } from '../noise';
import { CELL, SIDES, cellOf, keyOf } from '../sim/grid';

/**
 * O que enche a vila entre as casas: candeeiros, árvores e bancos à beira das ruas, quintais atrás das casas e pomares
 * à volta. É só enfeite: não ocupa lugar, não estorva quem constrói (sai do caminho sozinho) e a simulação não o conhece.
 * O sítio de cada coisa sai do número do quadrado, por isso a vila fica sempre igual a si própria, e tudo alinha com a grelha.
 */
export interface Yard {
  streets: ReadonlySet<number>;
  /** Quadrados de cada edifício já feito. */
  lots: ReadonlyMap<number, number>;
  /** Pode-se pôr aqui alguma coisa? (nem muralha, nem castelo, nem água, nem encosta, nem tropa formada) */
  free(i: number, j: number): boolean;
  /** Encosta íngreme: só árvores. */
  steep(i: number, j: number): boolean;
  /** Há muralha encostada a este quadrado? Aí não se põem árvores. */
  walled(i: number, j: number): boolean;
  /** Quadrados dos dois lados das portas nobres (Câmara, igreja…), onde ficam ciprestes. */
  noble: ReadonlySet<number>;
}
export type Tree = 'laranjeira' | 'cipreste' | 'oliveira' | 'freixo' | 'castanheiro';
/** Uma peça: o nome do modelo, o quadrado a que pertence, onde fica (metros da grelha), para onde olha e o tamanho. */
export interface Piece { id: number; name: string; cell: number; gx: number; gz: number; turn: number; size: number; tree?: boolean }

const STREET_TREES: Tree[] = ['laranjeira', 'freixo', 'laranjeira', 'castanheiro'], TREE_SIZE: Record<Tree, number> = { laranjeira: 1.7, cipreste: 1.15, oliveira: 1.35, freixo: 0.95, castanheiro: 0.85 }, BIG = 1.3;
/** O que há nos quintais, com o peso de cada coisa. */
const YARD: [string, number][] = [['laranjeira', 3], ['estendal', 2], ['lenha', 1.6], ['barris', 1.4], ['carroca', 1], ['poco', 0.6], ['canteiro', 1.2]];
const TOTAL = YARD.reduce((a, y) => a + y[1], 0);
/** A rotação (em relação à grelha) que vira a frente de um modelo para este lado. */
const face = (di: number, dj: number) => Math.atan2(-di, -dj);

/** As peças de uma vila, das mais perto da Câmara para as mais longe, até `most`. */
export function furnish(y: Yard, most = 230): Piece[] {
  const near = new Map<number, number>(), out: Piece[] = [];
  for (const k of y.lots.keys()) { const [i, j] = cellOf(k); for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const q = keyOf(i + a, j + b), d = Math.max(Math.abs(a), Math.abs(b)); near.set(q, Math.min(near.get(q) ?? 9, d)); } }
  const cells = [...near].filter(([k]) => !y.lots.has(k) && !y.streets.has(k)).map(([k, d]) => ({ k, d, at: cellOf(k) })).filter(c => y.free(...c.at)).sort((a, b) => Math.hypot(...a.at) - Math.hypot(...b.at) || a.k - b.k);
  let n = 0;
  const put = (name: string, cell: number, gx: number, gz: number, turn: number, size = 1, tree = false) => { out.push({ id: cell * 4 + (n++ % 4), name, cell, gx, gz, turn, size: tree ? size : size * BIG, tree }); };
  for (const { k, d, at: [i, j] } of cells) {
    if (out.length >= most) break;
    n = 0;
    const h = hash2(i, j, 71), h2 = hash2(i, j, 72), h3 = hash2(i, j, 73), X = i * CELL, Z = j * CELL, wall = y.walled(i, j), steep = y.steep(i, j);
    const plant = (sp: Tree, x: number, z: number) => put(sp, k, x, z, Math.floor(hash2(i, j, 74) * 4) * Math.PI / 2, TREE_SIZE[sp] * (0.9 + 0.22 * h3), true);
    if (y.noble.has(k)) { plant('cipreste', X, Z); continue; }
    const side = SIDES.find(([a, b]) => y.streets.has(keyOf(i + a, j + b)));
    if (side) {
      // À beira da rua, a passo certo: candeeiro, árvore, e entre eles um banco, um canteiro ou uma sebe.
      const [a, b] = side, along = a ? j : i, step = ((along % 4) + 4) % 4, x = X + a * 2.3, z = Z + b * 2.3, turn = face(a, b);
      if (step === 0) put('candeeiro', k, x, z, turn);
      else if (steep) { if (h < 0.5 && !wall) plant('oliveira', x, z); }
      else if (step === 2) { if (wall) put('canteiro', k, x, z, turn); else plant(STREET_TREES[Math.floor(hash2(a ? i : j, a ? 5 : 9, 75) * STREET_TREES.length)], x, z); }
      else if (h < 0.34) put('banco', k, x, z, turn);
      else if (h < 0.62) put('canteiro', k, x, z, turn);
      else if (h < 0.84) for (const s of [-2.05, 2.05]) put('sebe', k, x + (a ? 0 : s), z + (a ? s : 0), turn);
      if (!wall && h2 < 0.4) plant(h2 < 0.2 ? 'laranjeira' : 'oliveira', X - a * 1.9 + (a ? 0 : (h3 - 0.5) * 3), Z - b * 1.9 + (a ? (h3 - 0.5) * 3 : 0));
      continue;
    }
    const home = SIDES.find(([a, b]) => y.lots.has(keyOf(i + a, j + b)));
    if (home) {
      if (h > 0.72) continue;
      if (steep) { if (h < 0.4 && !wall) plant('laranjeira', X, Z); continue; }
      let r = h2 * TOTAL, name = YARD[0][0];
      for (const [q, w] of YARD) { name = q; if ((r -= w) <= 0) break; }
      const [a, b] = home, x = X + a * 1.2, z = Z + b * 1.2;
      if (name !== 'laranjeira') put(name, k, x, z, face(-a, -b));
      else if (!wall) { plant('laranjeira', x, z); if (h3 > 0.5) plant('laranjeira', x - a * 3.5, z - b * 3.5); }
      continue;
    }
    // Mais longe, pomar e olival em linhas.
    if (!wall && h < (d < 3 ? 0.42 : 0.3)) plant(hash2(i >> 2, j >> 2, 76) < 0.6 ? 'oliveira' : 'laranjeira', X, Z);
  }
  return out;
}
