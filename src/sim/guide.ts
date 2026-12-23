import type { Game } from './game';
import { BUILDINGS, type BuildingType, type Resource } from './data';

/** O que o guia vai mostrando no ecrã, à medida que faz falta. */
export type Part = 'build' | 'time' | 'food' | 'castile' | 'goals';
export type StepId = 'mover' | 'zoom' | 'lenhador' | 'obra' | 'pedreira' | 'casas' | 'estrada' | 'pao' | 'castela' | 'objetivos';
export interface GuideStep {
  id: StepId;
  /** Edifícios a pôr no mapa, por esta ordem, e quantos de cada. */
  build?: [BuildingType, number][];
  /** Acaba quando o jogador diz que leu. */
  read?: boolean;
  /** Pode ficar para depois. */
  later?: boolean;
  /** O que passa a estar à vista a partir deste passo. */
  show?: Part;
}

/** Os primeiros minutos, um gesto de cada vez: ver o mapa, construir, juntar gente, dar-lhe pão e saber o que aí vem. */
export const GUIDE: GuideStep[] = [
  { id: 'mover' },
  { id: 'zoom' },
  { id: 'lenhador', build: [['lenhador', 1]], show: 'build' },
  { id: 'obra', show: 'time' },
  { id: 'pedreira', build: [['pedreira', 1]] },
  { id: 'casas', build: [['casa', 2]] },
  { id: 'estrada', later: true },
  { id: 'pao', build: [['quinta', 1], ['moinho', 1], ['padaria', 1]], show: 'food' },
  { id: 'castela', read: true, show: 'castile' },
  { id: 'objetivos', read: true, show: 'goals' }
];

/** O que se vê o jogador fazer: onde está a câmara e quantas estradas já desenhou. */
export interface Watch { x: number; z: number; radius: number; drawn: number }

/** Metros que o mapa tem de andar, e quanto tem de mudar a distância, para se dar o gesto por aprendido. */
const MOVED = 60, ZOOMED = Math.log(1.25);

/**
 * Em que passo do guia se está. Só olha para a vila e para a câmara: quem se adianta não repete nada, e quem fecha o jogo
 * a meio continua onde ia.
 */
export class GuideLine {
  /** Passo em que se está (`GUIDE.length` quando acabou). */
  at: number;
  private from: Watch | null = null;
  private last: Watch | null = null;
  private walked = 0;
  private passed = false;

  constructor(private game: Game, start = 0) { this.at = start - 1; this.next(); }

  get step(): GuideStep | null { return GUIDE[this.at] ?? null; }

  /** O edifício que falta pôr agora, e quantos já há. */
  get wants(): { type: BuildingType; have: number; n: number } | null {
    const q = this.step?.build?.find(([type, n]) => this.game.count(type, false) < n);
    return q ? { type: q[0], have: this.game.count(q[0], false), n: q[1] } : null;
  }

  /** Materiais que faltam para esse edifício. */
  get lacks(): [Resource, number][] {
    const w = this.wants, cost = w ? BUILDINGS[w.type].cost : {}, stock = this.game.s.stock;
    return (Object.entries(cost) as [Resource, number][]).filter(([r, n]) => stock[r] < n).map(([r, n]) => [r, Math.ceil(n - stock[r])]);
  }

  /** O que já se pode mostrar. */
  get shown(): Part[] { return GUIDE.slice(0, this.at + 1).flatMap(s => s.show ?? []); }

  /** O jogador leu, ou deixou este passo para depois. */
  pass() { this.passed = true; }

  /** Vê o que o jogador fez desde a última vez; diz se o passo está feito. */
  look(w: Watch): boolean {
    const s = this.step;
    if (!s) return false;
    this.from ??= w;
    if (this.last) this.walked += Math.hypot(w.x - this.last.x, w.z - this.last.z);
    this.last = w;
    return this.passed || this.does(s, w);
  }

  private does(s: GuideStep, w: Watch) {
    if (s.build) return !this.wants;
    switch (s.id) {
      case 'mover': return this.walked > MOVED;
      case 'zoom': return Math.abs(Math.log(w.radius / this.from!.radius)) > ZOOMED;
      case 'obra': return this.game.count('lenhador') > 0;
      case 'estrada': return w.drawn > this.from!.drawn;
    }
    return false;
  }

  /** Passa ao passo seguinte que ainda faça falta. */
  next() {
    this.from = this.last = null; this.walked = 0; this.passed = false;
    do this.at++; while (this.step && ((this.step.build && !this.wants) || (this.step.id === 'obra' && this.game.count('lenhador') > 0)));
  }
}
