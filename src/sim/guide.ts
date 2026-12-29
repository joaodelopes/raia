import type { Game } from './game';
import { BUILDINGS, type BuildingType, type Resource } from './data';

/** O que o guia vai mostrando no ecrã, à medida que faz falta. */
export type Part = 'build' | 'time' | 'food' | 'castile';
export type StepId = 'ver' | 'lenhador' | 'casas' | 'pao' | 'torre' | 'ataque';
export interface GuideStep {
  id: StepId;
  /** Edifícios a pôr no mapa, por esta ordem, e quantos de cada. */
  build?: [BuildingType, number][];
  /** Só acaba com a obra pronta, e não logo que ela fica marcada no mapa. */
  ready?: boolean;
  /** O que passa a estar à vista a partir deste passo. */
  show?: Part;
}

/** Os primeiros minutos, um gesto de cada vez: ver o mapa, construir, juntar gente, dar-lhe pão e aguentar o primeiro ataque. */
export const GUIDE: GuideStep[] = [
  { id: 'ver' },
  { id: 'lenhador', build: [['lenhador', 1]], show: 'build' },
  { id: 'casas', build: [['pedreira', 1], ['casa', 2]], show: 'time' },
  { id: 'pao', build: [['quinta', 1], ['padaria', 1]], show: 'food' },
  { id: 'torre', build: [['torre', 1]], ready: true, show: 'castile' },
  { id: 'ataque' }
];
/** Os passos do guia antigo, que eram dez: quem lá ficou a meio continua no que lhe corresponde. */
const OLD: Record<string, StepId> = { mover: 'ver', zoom: 'ver', obra: 'casas', pedreira: 'casas', estrada: 'pao', castela: 'torre', objetivos: 'torre' };
/** O número do passo com este nome, ou -1. */
export const stepAt = (id: string | null) => GUIDE.findIndex(s => s.id === (OLD[id ?? ''] ?? id));

/** O que se vê o jogador fazer: onde está a câmara. */
export interface Watch { x: number; z: number; radius: number }

/** Metros que o mapa tem de andar, e quanto tem de mudar a distância, para se dar o gesto por aprendido. */
const MOVED = 25, ZOOMED = Math.log(1.25);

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
  /** O ataque deste guia, depois de se pôr a caminho. */
  private raid?: number;

  constructor(private game: Game, start = 0) { this.at = start - 1; this.next(); }

  get step(): GuideStep | null { return GUIDE[this.at] ?? null; }

  /** O edifício que falta pôr agora, e quantos já há. */
  get wants(): { type: BuildingType; have: number; n: number } | null {
    const left = this.step?.build?.filter(([type, n]) => this.game.count(type, false) < n), q = left?.find(([type]) => type === this.hand) ?? left?.[0];
    return q ? { type: q[0], have: this.game.count(q[0], false), n: q[1] } : null;
  }

  /** Materiais que faltam para esse edifício. */
  get lacks(): [Resource, number][] {
    const w = this.wants, cost = w ? BUILDINGS[w.type].cost : {}, stock = this.game.s.stock;
    return (Object.entries(cost) as [Resource, number][]).filter(([r, n]) => stock[r] < n).map(([r, n]) => [r, Math.ceil(n - stock[r])]);
  }

  /** O que já se pode mostrar. */
  get shown(): Part[] { return GUIDE.slice(0, this.at + 1).flatMap(s => s.show ?? []); }

  /** Já está tudo no mapa, mas a obra ainda não acabou. */
  get waiting() { return !!this.step?.ready && !this.wants && !this.built(this.step); }
  private built(s: GuideStep) { return s.build!.every(([type, n]) => this.game.count(type) >= n); }

  /** O que o jogador tem na mão: se o passo também pede isso, é por aí que se vai, seja qual for a ordem. */
  hand: string | null = null;

  /** O jogador passa este passo à frente. */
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
    if (s.build) return s.ready ? this.built(s) : !this.wants;
    if (s.id === 'ver') return this.walked > MOVED || Math.abs(Math.log(w.radius / this.from!.radius)) > ZOOMED;
    // O primeiro ataque: ou já aí vem um a sério, ou manda-se vir um pequeno, que a vila vence.
    const r = this.game.s.raids[0];
    if (r) { this.raid = r.id; return false; }
    if (this.raid === undefined) { this.raid = this.game.war.scouts().id; return false; }
    return true;
  }

  /** Passa ao passo seguinte que ainda faça falta. */
  next() {
    this.from = this.last = null; this.walked = 0; this.passed = false;
    const s = this.game.s, done = (q: GuideStep) => (q.build ? (q.ready ? this.built(q) : !this.wants) : q.id === 'ataque' && s.raidCount > (s.raids.length ? 1 : 0));
    do this.at++; while (this.step && done(this.step));
  }
}
