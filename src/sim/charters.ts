import type { BuildingType } from './data';
import type { Game } from './game';
import type { PathId } from './goals';

/** O que um privilégio muda. Os que se multiplicam valem 1 se não disserem nada; os que se somam, 0. */
export interface CharterRules {
  mules?: number;       // récuas a mais, desde que haja um mercado
  gain?: number;        // × o que cada récua traz
  friend?: number;      // amizade com Castelo de Vide, logo ali
  gift?: number;        // × amizade de cada presente e de cada pedido atendido
  truce?: number;       // × preço das tréguas
  threat?: number;      // × pressa de Castela
  growth?: number;      // × tempo entre chegadas de gente
  toll?: number;        // × portagens das atalaias
  work?: Partial<Record<BuildingType, number>>; // × ritmo destas oficinas
  militia?: number;     // colonos por cada ponto de defesa que dão
  paid?: boolean;       // o soldo dos recrutas não sai do nosso cofre
  walls?: number;       // × quadrados de muralha por pedra e pressa da obra
  rampart?: number;     // defesa a mais atrás de uma muralha fechada
  guns?: number;        // defesa a mais de cada canhão montado
  allies?: number;      // homens que acodem a cada incursão, sejamos ou não amigos de Castelo de Vide
  train?: number;       // × pressa dos quartéis
  riders?: number;      // moedas a menos por cada cavaleiro que se treina
  carry?: number;       // × pressa de quem carrega
  build?: number;       // × pressa das obras
  bread?: number;       // × pão que a gente come
  upgrade?: number;     // × preço das melhorias dos edifícios
}
export interface Charter extends CharterRules { id: string; /** O grupo de três a que pertence (índice em SETS). */ set: number; path: PathId }

/** Os grupos de três: um por época, e dois que servem em qualquer uma. */
export const SETS: { era?: number }[] = [{ era: 0 }, { era: 1 }, { era: 2 }, {}, {}];
/**
 * Os privilégios do reino: de cada vez que o prestígio da vila sobe um degrau, el-rei concede um, à escolha entre três,
 * um por cada caminho. O que se conta de cada um é da História de Portugal; o que dá é invenção do jogo.
 */
export const CHARTERS: Charter[] = [
  { id: 'feira', set: 0, path: 'comercio', mules: 1, gain: 1.2 },
  { id: 'ordem', set: 0, path: 'guerra', train: 1.4, riders: 2 },
  { id: 'alcanizes', set: 0, path: 'diplomacia', friend: 20, truce: 0.5, threat: 0.88 },
  { id: 'portoseco', set: 1, path: 'comercio', toll: 2.5, work: { mercado: 1.4, corticeiro: 1.3, lagar: 1.3 } },
  { id: 'ordenancas', set: 1, path: 'guerra', militia: 5 },
  { id: 'casamento', set: 1, path: 'diplomacia', friend: 20, gift: 1.5, growth: 0.75 },
  { id: 'assento', set: 2, path: 'comercio', paid: true, mules: 1 },
  { id: 'fortificacao', set: 2, path: 'guerra', walls: 2, rampart: 5, guns: 1 },
  { id: 'franca', set: 2, path: 'diplomacia', allies: 9 },
  { id: 'calcada', set: 3, path: 'comercio', carry: 1.6 },
  { id: 'guarda', set: 3, path: 'guerra', train: 1.4, rampart: 2 },
  { id: 'fama', set: 3, path: 'diplomacia', growth: 0.7 },
  { id: 'oficios', set: 4, path: 'comercio', upgrade: 0.6 },
  { id: 'mestres', set: 4, path: 'guerra', build: 1.5, rampart: 2 },
  { id: 'celeiro', set: 4, path: 'diplomacia', bread: 0.7 }
];
/** O edifício que cada caminho abre, com o primeiro privilégio que se escolher dele. */
export const PATH_BUILDING: Record<PathId, BuildingType> = { comercio: 'estalagem', guerra: 'comenda', diplomacia: 'paco' };

export type CharterEvent = { kind: 'charterDue'; set: number } | { kind: 'charter'; id: string };

/** Os privilégios que a vila já tem, e o que está por escolher. */
export class Charters {
  /** O guia dos primeiros minutos ainda está no ecrã: el-rei espera. */
  quiet = false;
  private told = -1;
  private cache?: { from: string[] | undefined; n: number; list: Charter[] };
  constructor(private game: Game) {}

  /** Os que já se escolheram, por ordem. */
  get mine(): Charter[] {
    const from = this.game.s.charters, n = from?.length ?? 0;
    if (!this.cache || this.cache.from !== from || this.cache.n !== n) this.cache = { from, n, list: (from ?? []).flatMap(id => CHARTERS.find(c => c.id === id) ?? []) };
    return this.cache.list;
  }
  has(path: PathId) { return this.mine.some(c => c.path === path); }
  /** O próximo grupo por onde escolher: os das épocas a que já se chegou, do mais antigo para o mais novo, e depois os outros. */
  get set(): number | undefined {
    const { game: g, mine } = this, i = SETS.findIndex(({ era }, k) => (era === undefined || (era >= g.firstEra && era <= g.era)) && !mine.some(c => c.set === k));
    return i < 0 ? undefined : i;
  }
  /** Há um privilégio à espera de escolha: a vila já subiu mais degraus do que os que gastou. */
  get due(): number | undefined { return this.mine.length < this.game.pride.level ? this.set : undefined; }
  options(set: number) { return CHARTERS.filter(c => c.set === set); }
  /** Escolhe um privilégio: fica para sempre. */
  choose(id: string): 'none' | null {
    const g = this.game, c = CHARTERS.find(q => q.id === id);
    if (!c || c.set !== this.due) return 'none';
    g.s.charters = [...(g.s.charters ?? []), id];
    if (c.friend) g.trade.befriend(c.friend);
    g.events.push({ kind: 'charter', id });
    return null;
  }

  sum(key: 'mules' | 'rampart' | 'guns' | 'allies' | 'riders') { return this.mine.reduce((n, c) => n + (c[key] ?? 0), 0); }
  times(key: 'gain' | 'gift' | 'truce' | 'threat' | 'growth' | 'toll' | 'walls' | 'train' | 'carry' | 'build' | 'bread' | 'upgrade') { return this.mine.reduce((n, c) => n * (c[key] ?? 1), 1); }
  work(type: BuildingType) { return this.mine.reduce((n, c) => n * (c.work?.[type] ?? 1), 1); }
  any(key: 'paid') { return this.mine.some(c => c[key]); }
  /** Defesa que os colonos dão quando se juntam à tropa. */
  get militia() { return this.mine.reduce((n, c) => n + (c.militia ? Math.floor(this.game.s.settlers / c.militia) : 0), 0); }

  step() {
    if (this.quiet || this.told === this.mine.length) return;
    const { due } = this;
    if (due === undefined) return;
    this.told = this.mine.length;
    this.game.events.push({ kind: 'charterDue', set: due });
  }
}
