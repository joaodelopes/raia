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
  // Das benfeitorias (pride.ts):
  carry?: number;       // × pressa de quem carrega
  build?: number;       // × pressa das obras
  bread?: number;       // × pão que a gente come
  upgrade?: number;     // × preço das melhorias dos edifícios
  meal?: number;        // × tempo que a merenda dura
  hire?: number;        // × soldo de um capitão
  captains?: number;    // capitães a mais
}
export interface Charter extends CharterRules { id: string; era: number; path: PathId; year: number }

/**
 * Os privilégios do reino: em cada época o rei concede um, à escolha entre três, um por cada caminho. São factos da
 * História de Portugal; o que cada um dá é invenção do jogo.
 */
export const CHARTERS: Charter[] = [
  { id: 'feira', era: 0, path: 'comercio', year: 1229, mules: 1, gain: 1.2 },
  { id: 'ordem', era: 0, path: 'guerra', year: 1226, train: 1.4, riders: 2 },
  { id: 'alcanizes', era: 0, path: 'diplomacia', year: 1297, friend: 20, truce: 0.5, threat: 0.88 },
  { id: 'portoseco', era: 1, path: 'comercio', year: 1512, toll: 2.5, work: { mercado: 1.4, corticeiro: 1.3, lagar: 1.3 } },
  { id: 'ordenancas', era: 1, path: 'guerra', year: 1570, militia: 5 },
  { id: 'casamento', era: 1, path: 'diplomacia', year: 1497, friend: 20, gift: 1.5, growth: 0.75 },
  { id: 'assento', era: 2, path: 'comercio', year: 1641, paid: true, mules: 1 },
  { id: 'fortificacao', era: 2, path: 'guerra', year: 1647, walls: 2, rampart: 5, guns: 1 },
  { id: 'franca', era: 2, path: 'diplomacia', year: 1641, allies: 9 }
];
/** O edifício que cada caminho abre, com o primeiro privilégio que se escolher dele. */
export const PATH_BUILDING: Record<PathId, BuildingType> = { comercio: 'estalagem', guerra: 'comenda', diplomacia: 'paco' };

/** Edifícios de pé que a vila tem de ter para el-rei dar por ela. */
export const NOTICED = 4;
export type CharterEvent = { kind: 'charterDue'; era: number } | { kind: 'charter'; id: string };

/** Os privilégios que a vila já tem, e o que está por escolher. */
export class Charters {
  /** O guia dos primeiros minutos ainda está no ecrã: el-rei espera. */
  quiet = false;
  private told = -1;
  private cache?: { from: string[] | undefined; n: number; list: Charter[] };
  constructor(private game: Game) {}

  get on() { return !!this.game.ground.charters; }
  /** Os que já se escolheram, por ordem. */
  get mine(): Charter[] {
    const from = this.game.s.charters, n = from?.length ?? 0;
    if (!this.cache || this.cache.from !== from || this.cache.n !== n) this.cache = { from, n, list: (from ?? []).flatMap(id => CHARTERS.find(c => c.id === id) ?? []) };
    return this.cache.list;
  }
  of(era: number) { return this.mine.find(c => c.era === era); }
  has(path: PathId) { return this.mine.some(c => c.path === path); }
  /** A época cujo privilégio está à espera de escolha (a mais antiga primeiro). */
  get due(): number | undefined {
    const g = this.game;
    if (!this.on) return;
    for (let e = g.firstEra; e <= g.era; e++) if (!this.of(e)) return e > g.firstEra || g.s.buildings.reduce((n, b) => n + Number(b.built >= 1), 0) > NOTICED ? e : undefined;
    return;
  }
  options(era: number) { return CHARTERS.filter(c => c.era === era); }
  /** Escolhe um privilégio: fica para sempre. */
  choose(id: string): 'none' | null {
    const g = this.game, c = CHARTERS.find(q => q.id === id);
    if (!c || c.era !== this.due) return 'none';
    g.s.charters = [...(g.s.charters ?? []), id];
    if (c.friend) g.trade.befriend(c.friend);
    g.events.push({ kind: 'charter', id });
    return null;
  }

  /** Tudo o que muda as regras da vila: os privilégios d'el-rei e as benfeitorias que o prestígio trouxe. */
  private get rules(): CharterRules[] { const { mine } = this, more = this.game.pride?.mine; return more?.length ? [...mine, ...more] : mine; }
  sum(key: 'mules' | 'rampart' | 'guns' | 'allies' | 'captains' | 'riders') { return this.rules.reduce((n, c) => n + (c[key] ?? 0), 0); }
  times(key: 'gain' | 'gift' | 'truce' | 'threat' | 'growth' | 'toll' | 'walls' | 'train' | 'carry' | 'build' | 'bread' | 'upgrade' | 'meal' | 'hire') { return this.rules.reduce((n, c) => n * (c[key] ?? 1), 1); }
  work(type: BuildingType) { return this.rules.reduce((n, c) => n * (c.work?.[type] ?? 1), 1); }
  any(key: 'paid') { return this.mine.some(c => c[key]); }
  /** Defesa que os colonos dão quando se juntam à tropa. */
  get militia() { return this.mine.reduce((n, c) => n + (c.militia ? Math.floor(this.game.s.settlers / c.militia) : 0), 0); }

  step() {
    if (this.quiet) return;
    const e = this.due;
    if (e === undefined || e === this.told) return;
    this.told = e;
    this.game.events.push({ kind: 'charterDue', era: e });
  }
}
