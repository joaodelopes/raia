import { UNDO, type Resource, type Stock } from './data';
import type { Building, Detour, Game } from './game';

/** Uma obra do jogador, com o que é preciso para voltar atrás. */
export type Step =
  | { kind: 'build'; id: number; works: Detour; paid: Partial<Stock> }
  | { kind: 'move'; id: number; was: Pick<Building, 'x' | 'z' | 'rot' | 'lot' | 'built'>; works: Detour }
  | { kind: 'upgrade'; id: number; paid: Partial<Stock> }
  | { kind: 'demolish'; b: Building; back: Partial<Stock> }
  | { kind: 'pave'; cells: number[] } | { kind: 'unpave'; cells: number[] } | { kind: 'wall'; cells: number[] }
  | { kind: 'unwall'; done: number[]; queue: number[]; back?: number };

/**
 * As últimas obras, da mais antiga para a mais nova. Serve para emendar enganos: durante uns minutos volta tudo ao que
 * era, com os materiais inteiros; depois disso já só se pode demolir.
 */
export class History {
  private steps: { step: Step; at: number }[] = [];
  /** A desfazer: o que se mexe agora não conta como obra nova. */
  private busy = false;
  constructor(private game: Game) {}

  push(step: Step) {
    if (this.busy) return;
    this.steps.push({ step, at: this.game.s.time });
    if (this.steps.length > UNDO.steps) this.steps.shift();
  }
  /** A obra que se desfaz a seguir. */
  get last(): Step | undefined {
    const old = this.game.s.time - UNDO.seconds;
    while (this.steps.length && (this.steps[0].at < old || this.stale(this.steps[this.steps.length - 1].step))) { if (this.steps[0].at < old) this.steps.shift(); else this.steps.pop(); }
    return this.steps[this.steps.length - 1]?.step;
  }
  /** Já não há o que desfazer (deitaram o edifício abaixo, ou a melhoria acabou e há outra a seguir). */
  private stale(q: Step) { return (q.kind === 'build' || q.kind === 'move' || q.kind === 'upgrade') && !this.at(q.id); }
  private at(id: number) { return this.game.s.buildings.find(b => b.id === id); }

  /** Desfaz a última obra; devolve-a, ou 'no' se entretanto alguém ocupou o sítio ou se gastaram os materiais. */
  undo(): Step | 'none' | 'no' {
    const q = this.last;
    if (!q) return 'none';
    this.busy = true;
    const ok = this.revert(q);
    this.busy = false;
    if (!ok) return 'no';
    this.steps.pop();
    this.game.touch();
    return q;
  }

  private pay(cost: Partial<Stock>, sign: 1 | -1) {
    const { stock } = this.game.s, l = Object.entries(cost) as [Resource, number][];
    if (sign < 0 && l.some(([r, n]) => stock[r] < n)) return false;
    for (const [r, n] of l) stock[r] += sign * n;
    return true;
  }
  /** Repõe as ruas que saíram do caminho e tira as que se fizeram (se ninguém mais precisar delas). */
  private streets({ cut, add }: Detour) { this.game.pave(cut); if (add.length) this.game.unpave(add); }

  private revert(q: Step): boolean {
    const g = this.game, s = g.s;
    if (q.kind === 'build') {
      const b = this.at(q.id)!;
      if (g.moveError(b) === 'hit') return false;
      if (!b.waits) this.pay(q.paid, 1);
      if (b.guns) s.stock.canhao += b.guns;
      s.buildings = s.buildings.filter(o => o !== b);
      s.carriers = s.carriers.filter(c => !(c.to.x === b.x && c.to.z === b.z));
      g.touch();
      this.streets(q.works);
    } else if (q.kind === 'move') {
      const b = this.at(q.id)!, now = { x: b.x, z: b.z };
      if (g.moveError(b)) return false;
      g.lift(b.id);
      // Entretanto pode ter passado uma rua pelo sítio antigo: dá a volta, como quando se constrói.
      const l = g.grid.lot(b.type, ...q.was.lot!), works = g.fault(l) ? null : g.detour(l);
      if (!works) { g.lift(); return false; }
      s.carriers = s.carriers.filter(c => !(c.to.x === now.x && c.to.z === now.z));
      g.settle(b, q.was);
      g.rework(works);
      g.lift();
      this.streets(q.works);
    } else if (q.kind === 'upgrade') {
      const b = this.at(q.id)!;
      this.pay(q.paid, 1);
      if (b.up !== undefined) b.up = undefined; else b.level = Math.max(1, (b.level ?? 1) - 1);
    } else if (q.kind === 'demolish') {
      const l = q.b.lot && q.b.type !== 'baluarte' ? g.grid.lot(q.b.type, ...q.b.lot) : null;
      if (l ? g.fault(l) : (q.b.cells ?? []).some(k => g.cellError('baluarte', k))) return false;
      const works = l && g.detour(l);
      if (!this.pay(q.back, -1)) return false;
      if (works) g.rework(works);
      s.buildings.push(Object.assign(q.b, { workers: 0, working: false, progress: 0 }));
    } else if (q.kind === 'pave') return g.unpave(q.cells) !== 'inUse';
    else if (q.kind === 'unpave') return g.pave(q.cells) > 0;
    else if (q.kind === 'wall') {
      // As pedras dos quadrados já feitos voltam ao armazém.
      const done = new Set(s.walls), n = q.cells.filter(k => done.has(k)).length;
      g.walls.remove(q.cells, true);
      s.stock.pedra += Math.round(n / this.game.walls.perStone);
    } else {
      const ok = (k: number) => g.cellError('muralha', k) === null && !g.walls.at.has(k);
      if ((q.back ?? 0) > s.stock.pedra) return false; // a pedra que voltou já se gastou
      s.stock.pedra -= q.back ?? 0;
      s.walls.push(...q.done.filter(ok)); s.wallQueue.push(...q.queue.filter(ok));
    }
    return true;
  }
}
