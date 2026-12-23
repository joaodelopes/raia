import type { Game, Vec2 } from './game';
import { WALL } from './data';
import { AROUND, CELL, SIDES, cellOf, findPath, keyOf, type Cell } from './grid';

/** Vizinhos a que um quadrado de muralha se liga: os lados e, na falta deles, as diagonais. */
export function wallLinks(at: ReadonlySet<number>, i: number, j: number): Cell[] {
  const on = (a: number, b: number) => at.has(keyOf(i + a, j + b));
  return AROUND.filter(([a, b]) => on(a, b) && (!a || !b || (!on(a, 0) && !on(0, b))));
}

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
    this.inner = new Set();
    if (this.built.size > 3) {
      let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
      for (const k of this.built) { const [i, j] = cellOf(k); i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
      i0--; j0--; i1++; j1++;
      const cerca = this.game.count('castelo') >= 2, solid = (k: number) => this.built.has(k) || (cerca && this.castle(k));
      const wet = new Set<number>(), todo: number[] = [];
      const pour = (i: number, j: number) => { const k = keyOf(i, j); if (!wet.has(k) && !solid(k)) { wet.add(k); todo.push(k); } };
      for (let i = i0; i <= i1; i++) { pour(i, j0); pour(i, j1); }
      for (let j = j0; j <= j1; j++) { pour(i0, j); pour(i1, j); }
      while (todo.length) {
        const [i, j] = cellOf(todo.pop()!);
        for (const [a, b] of SIDES) if (i + a >= i0 && i + a <= i1 && j + b >= j0 && j + b <= j1) pour(i + a, j + b);
      }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = keyOf(i, j); if (!wet.has(k) && !solid(k)) this.inner.add(k); }
    }
    this.sheltered = this.game.s.buildings.filter(b => b.built >= 1 && this.shelters(b.lot)).length;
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

  /** Muralha desenhada pelo jogador entre dois quadrados: como as estradas, a direito ou com um canto. */
  plan(a: Cell, b: Cell): { cells: number[]; ok: boolean } {
    const ways = this.game.elbows(a, b), good = ways.find(w => w.every(k => this.free(k)) && this.crosses(w, this.axis));
    if (good) return { cells: good, ok: true };
    const end = (c: Cell) => this.free(keyOf(...c)) && !this.axis(keyOf(...c));
    const path = end(a) && end(b) ? this.route(a, b, () => 1, 3, false) : null;
    return path ? { cells: path.map(c => keyOf(...c)), ok: true } : { cells: ways[0], ok: false };
  }

  /** O traçado verdadeiro, em quadrados da grelha, a contornar o que o jogador já construiu. */
  trace(): number[] {
    const line = this.game.ground.trace;
    if (!line?.length) return [];
    const G = this.game.grid, away = (i: number, j: number) => { const p = G.center(i, j); return distance(line, p.x, p.z) / CELL; };
    const spots: Cell[] = [];
    for (const p of corners(line, CELL * 1.1)) {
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
      for (const c of this.route(a, spots[(n + 1) % spots.length], (i, j) => 1 + 0.5 * Math.max(0, away(i, j) - 0.6), 1.6, true) ?? []) { const k = keyOf(...c); if (!cells.has(k)) { cells.add(k); order.push(k); } }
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
  /** Deita abaixo (ou desmarca) estes quadrados. */
  remove(cells: number[]): boolean {
    const s = this.game.s, out = new Set(cells.filter(k => this.at.has(k)));
    if (!out.size) return false;
    const done = s.walls.filter(k => out.has(k)), queue = s.wallQueue.filter(k => out.has(k));
    if (out.has(s.wallQueue[0])) s.wallWork = 0;
    s.walls = s.walls.filter(k => !out.has(k)); s.wallQueue = s.wallQueue.filter(k => !out.has(k));
    this.game.touch();
    this.game.history.push({ kind: 'unwall', done, queue });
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
    if (!s.wallQueue.length || s.bell !== undefined || s.raids.some(r => r.breach)) return; // com o inimigo na brecha, ou o povo recolhido, não se trabalha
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

  /** Porta por onde se entra vindo deste lado: o quadrado da porta, o de fora e o de dentro. */
  gateFrom(p: Vec2): { gate: Cell; out: Cell; in: Cell } | null {
    let best: { gate: Cell; out: Cell; in: Cell } | null = null, bd = Infinity;
    for (const k of this.gates()) {
      const [i, j] = cellOf(k), c = this.game.grid.center(i, j), d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d >= bd) continue;
      const side = SIDES.find(([a, b]) => this.inner.has(keyOf(i + a, j + b)) && this.game.streets.has(keyOf(i - a, j - b)));
      if (side) { bd = d; best = { gate: [i, j], in: [i + side[0], j + side[1]], out: [i - side[0], j - side[1]] }; }
    }
    return best;
  }

  /** Jogos gravados com as muralhas antigas, em lanços: ficam no traçado verdadeiro, na mesma proporção. */
  inherit(sections: number) {
    const line = this.trace(), n = Math.round((line.length * Math.min(4, sections)) / 4);
    this.game.s.walls = line.slice(0, n);
    this.game.touch();
  }
}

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
