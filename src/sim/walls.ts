import type { Building, Game, Vec2 } from './game';
import { BUILDINGS, WALL } from './data';
import { AROUND, CELL, SIDES, cellOf, findPath, keyOf, type Cell } from './grid';

/** Vizinhos a que um quadrado de muralha se liga: os lados e, na falta deles, as diagonais. */
export function wallLinks(at: ReadonlySet<number>, i: number, j: number): Cell[] {
  const on = (a: number, b: number) => at.has(keyOf(i + a, j + b));
  return AROUND.filter(([a, b]) => on(a, b) && (!a || !b || (!on(a, 0) && !on(0, b))));
}

const straight = (l: Cell[]) => l.length === 2 && !(l[0][0] + l[1][0]) && !(l[0][1] + l[1][1]);
/** Distâncias entre torres, em quadrados: a que fica de um canto verdadeiro, de uma curva suave, e a de uma reta comprida. */
export const TOWERS = { corner: 3, bend: 8, run: 12 };
/**
 * Onde a muralha leva um cubelo: nas pontas e nos cantos e, de longe em longe, nas retas compridas, sempre à mesma
 * distância. Ao pé de uma porta (que já tem as suas duas torres) e numa curva feita de cantinhos seguidos não se repetem.
 */
export function towers(at: ReadonlySet<number>, streets: ReadonlySet<number>): Set<number> {
  const out = new Set<number>(), gates: Cell[] = [], ends: Cell[] = [], corners: Cell[] = [], bends: Cell[] = [], runs: Cell[] = [];
  for (const k of [...at].sort((a, b) => a - b)) {
    const c = cellOf(k), l = wallLinks(at, ...c);
    if (streets.has(k) && l.length) { gates.push(c, ...l.map(([a, b]) => [c[0] + a, c[1] + b] as Cell)); continue; }
    (l.length !== 2 ? ends : straight(l) ? runs : l.every(([a, b]) => !a || !b) ? corners : bends).push(c);
  }
  const all = [...gates], clear = ([i, j]: Cell, d: number) => all.every(([a, b]) => Math.max(Math.abs(a - i), Math.abs(b - j)) >= d);
  const put = (c: Cell) => { all.push(c); out.add(keyOf(...c)); };
  for (const c of ends) if (clear(c, 1)) put(c);
  // Primeiro os cantos entre dois panos compridos: são esses que se veem.
  const arm = ([i, j]: Cell) => Math.min(...wallLinks(at, i, j).map(([a, b]) => { let n = 1; while (n < 9 && at.has(keyOf(i + a * (n + 1), j + b * (n + 1)))) n++; return n; }));
  for (const [c] of corners.map(c => [c, arm(c)] as const).sort((a, b) => b[1] - a[1])) if (clear(c, TOWERS.corner)) put(c);
  for (const [c] of bends.map(c => [c, arm(c)] as const).sort((a, b) => b[1] - a[1])) if (clear(c, TOWERS.bend)) put(c);
  // Retas: repartem-se por igual entre o que já lá está.
  const stop = new Set(all.map(c => keyOf(...c))), seen = new Set<number>();
  for (const c of runs) {
    const k = keyOf(...c);
    if (seen.has(k) || stop.has(k)) continue;
    const [a, b] = wallLinks(at, ...c)[0], line: Cell[] = [c];
    for (const s of [1, -1]) for (let n = s; ; n += s) {
      const q: Cell = [c[0] + a * n, c[1] + b * n], e = keyOf(...q);
      if (!at.has(e)) break;
      if (s > 0) line.push(q); else line.unshift(q);
      if (stop.has(e) || !straight(wallLinks(at, ...q))) break;
    }
    for (const q of line) seen.add(keyOf(...q));
    const parts = Math.round((line.length - 1) / TOWERS.run);
    for (let n = 1; n < parts; n++) { const q = line[Math.round((n * (line.length - 1)) / parts)]; if (clear(q, TOWERS.bend)) put(q); }
  }
  return out;
}

/** Os lados de um retângulo de muralha, em quadrados da grelha. */
export interface Box { i0: number; i1: number; j0: number; j1: number }
const EDGES = ['i0', 'i1', 'j0', 'j1'] as const;
/** O que uma muralha por fazer vai ser: metros, pedra e segundos, se dá a volta, quem fica dentro e fora, portas e pontas soltas. */
export interface Outline { metres: number; stone: number; seconds: number; closed: boolean; inside: Building[]; outside: Building[]; gates: number; ends: Cell[]; inner: Set<number> }

/**
 * Muralhas desenhadas pelo jogador, quadrado a quadrado. Onde uma rua as atravessa a direito fica uma porta.
 * Só protegem quando dão a volta toda (podem encostar à cerca do castelo): `inner` é o que fica lá dentro.
 */
export class Walls {
  /** Toda a muralha: a feita e a que está marcada para fazer. */
  at = new Set<number>();
  built = new Set<number>();
  /** Quadrados dentro da muralha fechada. */
  inner = new Set<number>();
  /** Edifícios prontos que estão lá dentro. */
  sheltered = 0;
  /** Muda sempre que a muralha muda. */
  version = 0;

  constructor(private game: Game) {}

  /** Refaz tudo a partir do estado do jogo. */
  sync() {
    const s = this.game.s;
    this.built = new Set(s.walls);
    this.at = new Set([...s.walls, ...s.wallQueue]);
    this.enclose();
    this.version++;
  }

  private castle(k: number) { const p = this.game.grid.center(...cellOf(k)); return !!this.game.ground.castle?.(p.x, p.z); }

  /** O que a muralha fecha: alaga-se tudo a partir de fora, e o que ficar seco está protegido. */
  private enclose() {
    this.inner = this.dry(this.built);
    this.sheltered = this.game.s.buildings.filter(b => b.built >= 1 && this.shelters(b.lot)).length;
  }
  /** Quadrados que uma muralha feita destes deixa lá dentro. */
  private dry(wall: ReadonlySet<number>): Set<number> {
    const inner = new Set<number>();
    if (wall.size > 3) {
      let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
      for (const k of wall) { const [i, j] = cellOf(k); i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
      i0--; j0--; i1++; j1++;
      const cerca = this.game.count('castelo') >= 2, solid = (k: number) => wall.has(k) || (cerca && this.castle(k));
      const wet = new Set<number>(), todo: number[] = [];
      const pour = (i: number, j: number) => { const k = keyOf(i, j); if (!wet.has(k) && !solid(k)) { wet.add(k); todo.push(k); } };
      for (let i = i0; i <= i1; i++) { pour(i, j0); pour(i, j1); }
      for (let j = j0; j <= j1; j++) { pour(i0, j); pour(i1, j); }
      while (todo.length) {
        const [i, j] = cellOf(todo.pop()!);
        for (const [a, b] of SIDES) if (i + a >= i0 && i + a <= i1 && j + b >= j0 && j + b <= j1) pour(i + a, j + b);
      }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = keyOf(i, j); if (!wet.has(k) && !solid(k)) inner.add(k); }
    }
    return inner;
  }

  /** Este lote está dentro da muralha? */
  shelters(lot?: [number, number, number]) { return !!lot && this.inner.has(keyOf(lot[0], lot[1])); }

  /** Portas: onde uma rua atravessa a muralha feita. */
  gates(): number[] { return [...this.built].filter(k => this.game.streets.has(k)); }

  /** Por onde uma rua pode furar este quadrado de muralha: 1 = ao longo de i, 2 = ao longo de j, -1 = não pode. */
  crossing(k: number): number {
    const [i, j] = cellOf(k), l = wallLinks(this.at, i, j), st = this.game.streets;
    if (l.length !== 2 || l[0][0] + l[1][0] || l[0][1] + l[1][1] || (l[0][0] && l[0][1])) return -1;
    if (l.some(([a, b]) => st.has(keyOf(i + a, j + b)))) return -1; // já há uma porta encostada
    return l[0][0] ? 2 : 1;
  }
  /** Por onde a muralha pode atravessar esta rua (só a direito, longe de esquinas e cruzamentos). */
  private over(k: number): number {
    const [i, j] = cellOf(k), st = this.game.streets, [S, W, N, E] = SIDES.map(([a, b]) => st.has(keyOf(i + a, j + b)));
    return N && S && !E && !W ? 1 : E && W && !N && !S ? 2 : -1;
  }
  /** Um caminho desenhado atravessa bem o que encontra? (0 = livre, 1 ou 2 = só nesse sentido, -1 = nunca) */
  crosses(path: number[], axis: (k: number) => number): boolean {
    return path.every((k, n) => {
      const a = axis(k);
      if (!a) return true;
      if (a < 0 || !n || n === path.length - 1) return false;
      const c = cellOf(k), p = cellOf(path[n - 1]), q = cellOf(path[n + 1]), o = a === 1 ? 1 : 0;
      return p[o] === c[o] && q[o] === c[o];
    });
  }

  private free(k: number) { return this.at.has(k) || this.game.cellError('muralha', k) === null; }
  private axis = (k: number) => (this.at.has(k) || !this.game.streets.has(k) ? 0 : this.over(k));
  private route(a: Cell, b: Cell, weight: (i: number, j: number) => number, turn: number, diagonal: boolean) {
    return findPath(a, b, {
      cost: (i, j) => { const k = keyOf(i, j); return !this.free(k) || this.axis(k) < 0 ? Infinity : this.at.has(k) ? 0.3 : weight(i, j); },
      axis: (i, j) => this.axis(keyOf(i, j)), turn, diagonal, margin: 16, min: 0.3
    });
  }

  /** Entre dois quadrados com uma reta e uma diagonal, se não houver nada no caminho. */
  private slant(a: Cell, b: Cell): Cell[] | null {
    const [di, dj] = [b[0] - a[0], b[1] - a[1]], n = Math.min(Math.abs(di), Math.abs(dj)), m = Math.max(Math.abs(di), Math.abs(dj)) - n;
    const skew: Cell = [Math.sign(di), Math.sign(dj)], flat: Cell = Math.abs(di) > Math.abs(dj) ? [skew[0], 0] : [0, skew[1]];
    for (const legs of [[[skew, n], [flat, m]], [[flat, m], [skew, n]]] as [Cell, number][][]) {
      const out: Cell[] = [a];
      for (const [d, k] of legs) for (let q = 0; q < k; q++) { const l = out[out.length - 1]; out.push([l[0] + d[0], l[1] + d[1]]); }
      const keys = out.map(c => keyOf(...c));
      if (keys.every(k => this.free(k)) && this.crosses(keys, this.axis)) return out;
    }
    return null;
  }

  /** Muralha desenhada pelo jogador entre dois quadrados: como as estradas, a direito ou com um canto. */
  plan(a: Cell, b: Cell): { cells: number[]; ok: boolean } {
    const ways = this.game.elbows(a, b), good = ways.find(w => w.every(k => this.free(k)) && this.crosses(w, this.axis));
    if (good) return { cells: good, ok: true };
    const end = (c: Cell) => this.free(keyOf(...c)) && !this.axis(keyOf(...c));
    const path = end(a) && end(b) ? this.route(a, b, () => 1, 3, false) : null;
    return path ? { cells: path.map(c => keyOf(...c)), ok: true } : { cells: ways[0], ok: false };
  }

  /** Um lado que passa por aqui não estorva: está livre, já é muralha, ou é a cerca do castelo que lá faz de muralha. */
  private good(k: number) { return this.free(k) || (this.game.count('castelo') >= 2 && this.castle(k)); }
  /** Quadrados deste lado (`k`: i0, i1, j0 ou j1) onde a muralha não pode passar. */
  private blocks(b: Box, k: keyof Box): number[] {
    const at = b[k], along = k[0] === 'i', from = along ? b.j0 : b.i0, to = along ? b.j1 : b.i1, line: number[] = [];
    for (let n = from; n <= to; n++) line.push(along ? keyOf(at, n) : keyOf(n, at));
    return line.filter((q, n) => {
      if (!this.good(q)) return true;
      const a = this.axis(q);
      // Uma rua só se atravessa a direito, e não num canto; e duas portas não ficam encostadas.
      return !!a && (a !== (along ? 1 : 2) || !n || n === line.length - 1);
    });
  }
  /** Chega cada lado ao sítio onde estorva menos: `offs` são os passos para fora que se podem experimentar, por ordem de gosto. */
  private settle(was: Box, offs: number[]): Box {
    const b = { ...was };
    for (let turn = 0; turn < 3; turn++) {
      const before = { ...b };
      for (const k of EDGES) {
        const out = k[1] === '0' ? -1 : 1;
        let best = Infinity;
        for (const n of offs) {
          const v = was[k] + n * out, bad = this.blocks({ ...before, ...b, [k]: v }, k).length;
          if (bad < best) { best = bad; b[k] = v; }
          if (!bad) break;
        }
      }
      if (EDGES.every(k => b[k] === before[k])) break;
    }
    return b.i1 - b.i0 < 2 || b.j1 - b.j0 < 2 ? { ...was } : b;
  }
  /**
   * Muralha em retângulo entre dois cantos. Se um lado bater numa casa ou correr ao longo de uma rua, chega-se um pouco
   * para fora (ou para dentro) até caber a direito; se nem assim couber, contorna o que estorva com cantos retos. Quando não
   * há maneira, `bad` diz onde está o problema.
   */
  box(want: Box, slack = 4): { box: Box; cells: number[]; bad: number[]; ok: boolean } {
    const was = { i0: Math.min(want.i0, want.i1), i1: Math.max(want.i0, want.i1), j0: Math.min(want.j0, want.j1), j1: Math.max(want.j0, want.j1) };
    return this.around(this.settle(was, [0, 1, 2, -1, 3, -2, 4, -3, 5, 6].filter(n => Math.abs(n) <= slack)));
  }
  private around(b: Box): ReturnType<Walls['box']> {
    const big = b.i1 - b.i0 > 1 && b.j1 - b.j0 > 1, bad = new Set<number>(), out = new Set<number>();
    const corner: Cell[] = [[b.i0, b.j0], [b.i1, b.j0], [b.i1, b.j1], [b.i0, b.j1]], order = ['j0', 'i1', 'j1', 'i0'] as const;
    order.forEach((k, n) => {
      const wrong = this.blocks(b, k), [p, q] = [corner[n], corner[(n + 1) % 4]], end = (c: Cell) => this.free(keyOf(...c)) && !this.axis(keyOf(...c));
      // O desvio não pode ser maior do que o próprio lado: antes disso, mais vale puxar o lado para outro sítio.
      const way = wrong.length && big && end(p) && end(q) ? this.route(p, q, (i, j) => 1 + 0.08 * Math.abs(k[0] === 'i' ? i - b[k] : j - b[k]), 4, false) : null;
      if (way && way.length < 1.8 * (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1])) + 6) for (const c of way) out.add(keyOf(...c));
      else {
        for (const c of wrong) bad.add(c);
        const from = k[0] === 'i' ? b.j0 : b.i0, to = k[0] === 'i' ? b.j1 : b.i1;
        for (let m = from; m <= to; m++) { const c = k[0] === 'i' ? keyOf(b[k], m) : keyOf(m, b[k]); if (this.free(c) || bad.has(c)) out.add(c); }
      }
    });
    return { box: b, cells: [...out], bad: [...bad], ok: !bad.size && big };
  }
  /** O retângulo mais justo que protege a vila; o que está muito longe fica de fora, para a muralha não custar o dobro por causa de uma casa. */
  suggest(): ReturnType<Walls['box']> | null {
    const { hall, grid } = this.game, lots = this.game.s.buildings.filter(b => b.lot && !BUILDINGS[b.type].guns).map(b => { const l = grid.lot(b.type, ...b.lot!); return { hall: b === hall, i0: l.i - l.hi, i1: l.i + l.hi, j0: l.j - l.hj, j1: l.j + l.hj }; });
    const span = (l: Box[]): Box => ({ i0: Math.min(...l.map(q => q.i0)), i1: Math.max(...l.map(q => q.i1)), j0: Math.min(...l.map(q => q.j0)), j1: Math.max(...l.map(q => q.j1)) }), round = (b: Box) => b.i1 - b.i0 + b.j1 - b.j0;
    let in_ = lots;
    for (const least = Math.max(1, Math.ceil(lots.length * 0.7)); in_.length > least;) {
      const now = round(span(in_)), cut = in_.filter(q => !q.hall).map(q => ({ q, gain: now - round(span(in_.filter(o => o !== q))) })).sort((a, c) => c.gain - a.gain)[0];
      if (!cut || cut.gain < 9) break;
      in_ = in_.filter(o => o !== cut.q);
    }
    if (!in_.length) return null;
    // Cada lado procura, a partir das casas, a primeira linha onde caiba a direito.
    return this.around(this.settle(span(in_), [3, 4, 2, 5, 6, 7, 8, 9, 10, 11, 12]));
  }
  /** O que estes quadrados vão ser, juntos à muralha que já lá está. */
  inspect(cells: number[]): Outline {
    const at = new Set([...this.at, ...cells]), fresh = cells.filter(k => !this.at.has(k)).length, inner = this.dry(at), g = this.game, st = g.streets;
    const lots = g.s.buildings.filter(b => b.lot && !BUILDINGS[b.type].stages && !BUILDINGS[b.type].guns), inside = lots.filter(b => inner.has(keyOf(b.lot![0], b.lot![1])));
    const cerca = g.count('castelo') >= 2, ends = [...at].filter(k => { const c = cellOf(k), n = wallLinks(at, ...c).length; return n < 2 && !(cerca && SIDES.some(([a, b]) => this.castle(keyOf(c[0] + a, c[1] + b)))); }).map(cellOf);
    return { metres: fresh * CELL, stone: Math.ceil(fresh / this.perStone), seconds: (fresh * WALL.seconds) / g.charters.times('walls'), closed: inside.length > 0, inside, outside: lots.filter(b => !inside.includes(b)), gates: [...at].filter(k => st.has(k)).length, ends, inner };
  }
  /** Une as duas pontas soltas, a direito ou com um canto. */
  shut(cells: number[]): { cells: number[]; ok: boolean } | null {
    const { ends } = this.inspect(cells);
    if (ends.length < 2) return null;
    // As duas mais perto uma da outra.
    let best: [Cell, Cell] | null = null, bd = Infinity;
    ends.forEach((a, n) => ends.slice(n + 1).forEach(b => { const d = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); if (d > 1 && d < bd) { bd = d; best = [a, b]; } }));
    return best && this.plan(...(best as [Cell, Cell]));
  }

  /** O traçado verdadeiro, em quadrados da grelha, a contornar o que o jogador já construiu. */
  trace(): number[] {
    const line = this.game.ground.trace;
    if (!line?.length) return [];
    const G = this.game.grid, away = (i: number, j: number) => { const p = G.center(i, j); return distance(line, p.x, p.z) / CELL; };
    const spots: Cell[] = [];
    for (const p of corners(line, CELL * 2.6)) {
      // O quadrado livre mais perto de cada canto do traçado.
      const [ci, cj] = G.cellAt(p.x, p.z);
      let best: Cell | null = null, bd = Infinity;
      for (let i = ci - 5; i <= ci + 5; i++) for (let j = cj - 5; j <= cj + 5; j++) {
        const d = Math.hypot(i - ci, j - cj), k = keyOf(i, j);
        if (d < bd && this.free(k) && !this.game.streets.has(k)) { bd = d; best = [i, j]; }
      }
      if (best) spots.push(best);
    }
    const cells = new Set<number>(), order: number[] = [];
    spots.forEach((a, n) => {
      const b = spots[(n + 1) % spots.length];
      for (const c of this.slant(a, b) ?? this.route(a, b, (i, j) => 1 + 0.25 * Math.max(0, away(i, j) - 1.5), 4, true) ?? []) { const k = keyOf(...c); if (!cells.has(k)) { cells.add(k); order.push(k); } }
    });
    // Pontas soltas (onde dois troços se sobrepõem) não fazem falta.
    for (let cut = true; cut;) {
      cut = false;
      for (const k of cells) if (wallLinks(cells, ...cellOf(k)).length < 2) { cells.delete(k); cut = true; }
    }
    return order.filter(k => cells.has(k));
  }

  /** Marca estes quadrados para fazer; devolve quantos são novos. */
  add(cells: number[]): number {
    const fresh = [...new Set(cells)].filter(k => !this.at.has(k) && this.game.cellError('muralha', k) === null);
    if (fresh.length) { this.game.s.wallQueue.push(...fresh); this.game.touch(); this.game.history.push({ kind: 'wall', cells: fresh }); }
    return fresh.length;
  }
  /** Pedras que voltam se se deitar abaixo `n` quadrados feitos: todas enquanto a obra dura, metade depois. */
  refund(n: number) { return Math.floor((n / this.perStone) * (this.game.s.wallQueue.length ? 1 : 0.5)); }
  /** Deixa por fazer o que falta: ainda não gastou pedra nenhuma. */
  cancel() { return this.remove([...this.game.s.wallQueue]); }
  /** Deita abaixo (ou desmarca) estes quadrados. */
  remove(cells: number[], quiet = false): boolean {
    const s = this.game.s, out = new Set(cells.filter(k => this.at.has(k)));
    if (!out.size) return false;
    const done = s.walls.filter(k => out.has(k)), queue = s.wallQueue.filter(k => out.has(k)), back = quiet ? 0 : this.refund(done.length);
    if (out.has(s.wallQueue[0])) s.wallWork = 0;
    s.stock.pedra += back;
    s.walls = s.walls.filter(k => !out.has(k)); s.wallQueue = s.wallQueue.filter(k => !out.has(k));
    this.game.touch();
    this.game.history.push({ kind: 'unwall', done, queue, back });
    return true;
  }
  /** Pedras que custam estes quadrados. */
  cost(cells: number[]) { return Math.ceil(cells.filter(k => !this.at.has(k)).length / this.perStone); }
  /** Quadrados que uma pedra faz. */
  get perStone() { return WALL.perStone * this.game.charters.times('walls'); }
  /** Está à espera de pedra para continuar? */
  get waiting() { const s = this.game.s; return s.wallQueue.length > 0 && s.wallWork <= 0 && s.wallStone <= 0 && s.stock.pedra <= WALL.reserve; }

  /** A obra anda quadrado a quadrado, com a pedra que houver acima da reserva. */
  step(dt: number) {
    const s = this.game.s;
    if (!s.wallQueue.length || (s.bell !== undefined && !this.game.war.besieged) || s.raids.some(r => r.breach)) return; // com o inimigo na brecha, ou o povo recolhido, não se trabalha
    if (s.wallWork <= 0) {
      if (s.wallStone <= 0) { if (s.stock.pedra <= WALL.reserve) return; s.stock.pedra--; s.wallStone = this.perStone; }
      s.wallStone--;
    }
    s.wallWork += (dt / WALL.seconds) * this.game.charters.times('walls');
    if (s.wallWork < 1) return;
    s.wallWork = 0;
    s.walls.push(s.wallQueue.shift()!);
    const open = !this.inner.size;
    this.game.touch();
    if (open && this.inner.size) this.game.events.push({ kind: 'walled', n: this.sheltered });
  }

  /** Os quadrados de muralha mais perto de um ponto, sem contar as portas. */
  private closest(p: Vec2, n: number): number[] {
    const G = this.game.grid, d = new Map([...this.built].filter(k => !this.game.streets.has(k)).map(k => { const c = G.center(...cellOf(k)); return [k, Math.hypot(c.x - p.x, c.z - p.z)]; }));
    return [...d.keys()].sort((a, b) => d.get(a)! - d.get(b)!).slice(0, n);
  }
  /** O troço que os canhões de um cerco querem deitar abaixo. */
  target(p: Vec2) { return this.closest(p, 3); }
  /** Meio do pano mais perto deste ponto (para onde os canhões do cerco atiram). */
  near(p: Vec2): Vec2 | null { const [k] = this.closest(p, 1); return k === undefined ? null : this.game.grid.center(...cellOf(k)); }

  /** Os canhões deitam abaixo a muralha no sítio mais perto deste ponto; fica marcada para se voltar a fazer. */
  breach(p: Vec2): boolean {
    const s = this.game.s, out = this.target(p);
    if (!out.length) return false;
    s.walls = s.walls.filter(k => !out.includes(k)); s.wallQueue = [...out, ...s.wallQueue]; s.wallWork = 0;
    this.game.touch();
    return true;
  }

  /** Entrada neste quadrado de muralha: ele, o que fica fora de tudo e o de dentro; `null` se não for daqui que se entra. */
  private entry(k: number, street: boolean): Entry | null {
    const [i, j] = cellOf(k);
    const side = SIDES.find(([a, b]) => { const o = keyOf(i - a, j - b); return this.inner.has(keyOf(i + a, j + b)) && !this.inner.has(o) && !this.at.has(o) && (!street || this.game.streets.has(o)); });
    return side ? { gate: [i, j], in: [i + side[0], j + side[1]], out: [i - side[0], j - side[1]] } : null;
  }
  private nearest(cells: number[], p: Vec2, street: boolean): Entry | null {
    let best: Entry | null = null, bd = Infinity;
    for (const k of cells) {
      const c = this.game.grid.center(...cellOf(k)), d = Math.hypot(c.x - p.x, c.z - p.z), e = d < bd ? this.entry(k, street) : null;
      if (e) { bd = d; best = e; }
    }
    return best;
  }
  /** Porta por onde se entra vindo deste lado. Com muralhas umas dentro das outras, é a de fora. */
  gateFrom(p: Vec2): Entry | null { return this.nearest(this.gates(), p, true); }
  /** O mesmo, mas numa vila sem porta nenhuma serve o pano de muralha mais à mão. */
  wayIn(p: Vec2): Entry | null { return this.gateFrom(p) ?? this.nearest([...this.built], p, false); }

  /** Sentido em que se atravessa este quadrado, se for uma porta: 1 = ao longo de i, 2 = ao longo de j, 0 = não é porta a direito. */
  through(k: number): number {
    if (!this.built.has(k) || !this.game.streets.has(k)) return 0;
    const l = wallLinks(this.built, ...cellOf(k)), i = l.some(([a, b]) => a && !b), j = l.some(([a, b]) => b && !a);
    return i === j ? 0 : i ? 2 : 1;
  }
  /** Pode-se ir a direito de um ponto ao outro sem bater em muralha? As portas contam como pedra se `shut`. */
  clear(a: Vec2, b: Vec2, shut = false): boolean {
    if (!this.built.size) return true;
    const G = this.game.grid, n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
    for (let m = 0; m <= n; m++) {
      const k = keyOf(...G.cellAt(a.x + ((b.x - a.x) * m) / n, a.z + ((b.z - a.z) * m) / n));
      if (this.built.has(k) && (shut || !this.game.streets.has(k))) return false;
    }
    return true;
  }
  /** Quanto a muralha se afasta deste quadrado, em quadrados. */
  span([i, j]: Cell): number { let n = 0; for (const k of this.built) { const [a, b] = cellOf(k); n = Math.max(n, Math.abs(a - i), Math.abs(b - j)); } return n; }

  /** Jogos gravados com as muralhas antigas, em lanços: ficam no traçado verdadeiro, na mesma proporção. */
  inherit(sections: number) {
    const line = this.trace(), n = Math.round((line.length * Math.min(4, sections)) / 4);
    this.game.s.walls = line.slice(0, n);
    this.game.touch();
  }
}

/** Uma entrada na vila: o quadrado da muralha, o de fora e o de dentro. */
export interface Entry { gate: Cell; out: Cell; in: Cell }

/** Distância (m) de um ponto a uma linha fechada. */
function distance(line: Vec2[], x: number, z: number): number {
  let d = Infinity;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const a = line[i], b = line[j], dx = b.x - a.x, dz = b.z - a.z;
    const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(x - a.x - u * dx, z - a.z - u * dz));
  }
  return d;
}

/** Cantos de uma linha fechada, sem os pontos que ficam a menos de `tol` metros da reta (Douglas-Peucker). */
function corners(line: Vec2[], tol: number): Vec2[] {
  const cut = (a: number, b: number): number[] => {
    const p = line[a], q = line[b % line.length], L = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    let far = -1, fd = tol;
    for (let k = a + 1; k < b; k++) {
      const d = Math.abs((line[k].x - p.x) * (q.z - p.z) - (line[k].z - p.z) * (q.x - p.x)) / L;
      if (d > fd) { fd = d; far = k; }
    }
    return far < 0 ? [a] : [...cut(a, far), ...cut(far, b)];
  };
  let half = 0, d = 0;
  line.forEach((p, k) => { const q = Math.hypot(p.x - line[0].x, p.z - line[0].z); if (q > d) { d = q; half = k; } });
  return [...cut(0, half), ...cut(half, line.length)].map(k => line[k]);
}
