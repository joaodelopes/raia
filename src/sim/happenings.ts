import { RESOURCES, type BuildingType, type Resource, type Stock } from './data';
import type { Game } from './game';
import type { Rng } from '../noise';

/** Tudo o que é afinação dos acontecimentos. */
export const LUCK = {
  first: 330, every: 190, more: 110,   // segundos calmos até ao primeiro, e entre um e o seguinte
  answer: 200,                         // tempo para responder; depois acontece a última escolha, a de não fazer nada
  later: 200,                          // quando chega a consequência de uma escolha antiga
  size: [1, 1.5, 2]                    // em cada época, as quantias são maiores
};

/** O que fica a acontecer durante uns minutos: por quanto se multiplica o trabalho (de umas oficinas, ou de todas) e o tempo entre chegadas de gente. */
export interface SpellRules { on?: BuildingType[]; work?: number; growth?: number }
export const SPELLS = {
  seca: { on: ['quinta'], work: 0.4 },
  chuva: { on: ['quinta'], work: 1.5 },
  ceifa: { on: ['quinta'], work: 2 },
  feira: { on: ['mercado'], work: 2 },
  fogo: { on: ['corticeiro', 'lenhador'], work: 0.4 },
  baldes: { work: 0 },
  mestre: { on: ['pedreira'], work: 2 },
  festa: { growth: 0.6 },
  portas: { growth: Infinity }
} satisfies Record<string, SpellRules>;
export type SpellId = keyof typeof SPELLS;

/** `clock`: segundos que Castela se atrasa (ou, abaixo de zero, se adianta). */
export interface Effect { stock?: Partial<Stock>; settlers?: number; soldiers?: number; friend?: number; clock?: number; truce?: number; spell?: { id: SpellId; seconds: number } }
export interface Choice extends Effect {
  cost?: Partial<Stock>;
  /** O que a vila tem de ter para se poder escolher isto. */
  needs?: { type?: BuildingType; men?: number };
  /** Pode correr bem ou mal: a hipótese de correr bem e o que se segue em cada caso. */
  luck?: { p: number; good: Effect; bad: Effect };
  /** Acontecimento que há de vir por causa desta escolha. */
  then?: string;
}
export interface Happening {
  id: string;
  /** Estações (0 = primavera) em que pode aparecer; sem isto, em todas. */
  seasons?: number[];
  /** Primeira época em que pode aparecer. */
  era?: number;
  /** Terras em que pode aparecer; sem isto, em todas. */
  lands?: string[];
  type?: BuildingType[];
  when?(g: Game): boolean;
  /** Só aparece por causa de uma escolha antiga. */
  chained?: boolean;
  /** Pelo menos duas. A última é a de não fazer nada: não custa nem pede nada. */
  choices: Choice[];
}

const [SPRING, SUMMER, AUTUMN, WINTER] = [0, 1, 2, 3];
export const HAPPENINGS: Happening[] = [
  // Todo o ano
  { id: 'contrabando', choices: [{ stock: { moeda: 5 } }, { needs: { men: 2 }, stock: { pao: 6 }, friend: 4 }, { stock: { moeda: 12 }, clock: -60, then: 'fiscal' }] },
  { id: 'fiscal', chained: true, choices: [{ cost: { moeda: 8 } }, { luck: { p: 0.5, good: {}, bad: { stock: { moeda: -14 }, friend: -5 } } }, { friend: -6 }] },
  { id: 'familias', when: g => g.housing - g.s.settlers - g.ranks >= 3, choices: [{ cost: { pao: 6 }, settlers: 3, clock: -45, then: 'gratidao' }, { cost: { pao: 3 }, friend: 4 }, { friend: -4 }] },
  { id: 'gratidao', chained: true, choices: [{ stock: { madeira: 8, pedra: 8 } }, { stock: { moeda: 10 } }] },
  { id: 'casamento', seasons: [SPRING, SUMMER, AUTUMN], choices: [{ cost: { pao: 8, moeda: 3 }, truce: 150 }, { cost: { pao: 2 }, clock: 60 }, { friend: -3 }] },
  { id: 'almoxarife', when: g => g.s.time > 800, choices: [{ cost: { moeda: 12 }, stock: { madeira: 8, pedra: 12 } }, { cost: { pao: 12 }, clock: 75 }, { luck: { p: 0.5, good: {}, bad: { stock: { moeda: -15 } } } }] },
  { id: 'espia', when: g => g.s.raidCount > 0, choices: [{ needs: { men: 1 }, clock: 60 }, { cost: { moeda: 4 }, luck: { p: 0.65, good: { clock: 120 }, bad: { clock: -60 } } }, { clock: -45 }] },
  // Primavera
  { id: 'cegonhas', seasons: [SPRING], type: ['igreja'], choices: [{ cost: { madeira: 5 }, spell: { id: 'festa', seconds: 180 } }, { clock: 45 }, { spell: { id: 'festa', seconds: 180 }, clock: -45 }] },
  { id: 'pedreiro', seasons: [SPRING, SUMMER, AUTUMN], type: ['pedreira'], choices: [{ cost: { moeda: 8 }, spell: { id: 'mestre', seconds: 200 } }, { cost: { pao: 4 }, stock: { pedra: 7 } }, {}] },
  { id: 'feira', seasons: [SPRING, AUTUMN], type: ['mercado'], choices: [{ friend: 10, spell: { id: 'feira', seconds: 180 } }, { stock: { moeda: 12 } }, {}] },
  // Verão
  { id: 'seca', seasons: [SUMMER], type: ['quinta'], choices: [{ cost: { pedra: 8, madeira: 4 } }, { cost: { moeda: 3 }, needs: { type: 'igreja' }, luck: { p: 0.5, good: { spell: { id: 'chuva', seconds: 150 } }, bad: { spell: { id: 'seca', seconds: 180 } } } }, { spell: { id: 'seca', seconds: 180 } }] },
  { id: 'fogo', seasons: [SUMMER], type: ['corticeiro', 'lenhador'], choices: [{ spell: { id: 'baldes', seconds: 40 } }, { cost: { madeira: 8 } }, { spell: { id: 'fogo', seconds: 200 } }] },
  { id: 'ceifeiros', seasons: [SUMMER], type: ['quinta'], choices: [{ cost: { moeda: 6 }, spell: { id: 'ceifa', seconds: 150 } }, { cost: { pao: 5 }, stock: { cereal: 14 } }, {}] },
  // Outono
  { id: 'castanhas', seasons: [AUTUMN], lands: ['marvao', 'vide'], choices: [{ cost: { madeira: 4 }, friend: 5, spell: { id: 'festa', seconds: 150 } }, { stock: { moeda: 8 } }, { stock: { pao: 7 } }] },
  // Inverno
  { id: 'lobos', seasons: [WINTER], choices: [{ needs: { men: 3 }, luck: { p: 0.75, good: { stock: { pao: 8 } }, bad: { stock: { pao: 4 }, soldiers: -1 } } }, { cost: { madeira: 6 } }, { stock: { pao: -8 } }] },
  { id: 'febre', seasons: [WINTER], when: g => g.s.settlers >= 14, choices: [{ spell: { id: 'portas', seconds: 120 } }, { cost: { pao: 6, moeda: 5 } }, { settlers: -3 }] },
  { id: 'matanca', seasons: [WINTER], choices: [{ friend: 10 }, { spell: { id: 'festa', seconds: 120 } }, { stock: { pao: 9 } }] },
  // Século XVI em diante
  { id: 'marinheiro', era: 1, choices: [{ cost: { moeda: 8 }, luck: { p: 0.6, good: { stock: { moeda: 20 } }, bad: {} } }, { cost: { pao: 2 }, spell: { id: 'festa', seconds: 120 } }, {}] },
  { id: 'desertores', era: 1, choices: [{ cost: { moeda: 6 }, soldiers: 2, clock: -45 }, { cost: { pao: 4 }, settlers: 2 }, {}] },
  // Século XVII
  { id: 'canhao', era: 2, choices: [{ cost: { madeira: 6 }, luck: { p: 0.7, good: { stock: { canhao: 1 } }, bad: { soldiers: -1 } } }, { stock: { moeda: 10 } }, {}] }
];

export interface HappeningState {
  /** Segundos calmos até ao próximo. */
  next: number;
  /** O que está à espera de resposta. */
  now: { id: string; left: number } | null;
  /** Consequências a caminho. */
  later: { id: string; in: number }[];
  /** O que dura uns minutos. */
  spells: { id: SpellId; left: number }[];
  /** Quantas vezes já aconteceu cada um, e qual foi o último. */
  seen: Record<string, number>; last?: string;
}
export const freshHappenings = (): HappeningState => ({ next: LUCK.first, now: null, later: [], spells: [], seen: {} });

export type HappeningEvent =
  | { kind: 'happening'; id: string }
  /** `auto`: ninguém respondeu a tempo. */
  | { kind: 'chosen'; id: string; choice: number; luck?: boolean; auto: boolean }
  | { kind: 'spellOver'; id: SpellId };
export type ChoiceError = 'cost' | 'men' | 'type';

/**
 * Acontecimentos da raia: de vez em quando, com a vila em paz, alguém bate à porta da Câmara e o jogador escolhe o que
 * fazer. Só há a sós; na sala, a sorte de um era injusta para os outros.
 */
export class Happenings {
  /** O guia dos primeiros minutos ainda está no ecrã: ninguém aparece. */
  quiet = false;
  constructor(private game: Game, private rng: Rng) {}
  get s(): HappeningState { return (this.game.s.happenings ??= freshHappenings()); }
  get on() { return !!this.game.ground.happenings; }
  get now(): Happening | undefined { return this.s.now ? HAPPENINGS.find(h => h.id === this.s.now!.id) : undefined; }

  /** O que ainda está a durar. */
  get spells() { return this.game.s.happenings?.spells ?? []; }

  /** Quantias desta época. */
  sized(what: Partial<Stock> | undefined): Partial<Stock> {
    const k = LUCK.size[this.game.era];
    return Object.fromEntries(Object.entries(what ?? {}).map(([r, n]) => [r, r === 'canhao' ? n : Math.round(n! * k)]));
  }
  error(c: Choice): ChoiceError | null {
    const g = this.game;
    if (c.needs?.type && !g.count(c.needs.type)) return 'type';
    if (c.needs?.men && g.s.soldiers < c.needs.men) return 'men';
    return g.affordable(this.sized(c.cost)) ? null : 'cost';
  }

  /** O jogador escolhe. */
  choose(k: number, auto = false): ChoiceError | 'none' | null {
    const h = this.now, c = h?.choices[k];
    if (!h || !c) return 'none';
    const e = this.error(c);
    if (e) return e;
    const cost = this.sized(c.cost), stock = this.game.s.stock;
    for (const r of Object.keys(cost) as Resource[]) stock[r] -= cost[r]!;
    this.s.now = null;
    this.apply(c);
    const luck = c.luck && this.rng.next() < c.luck.p;
    if (c.luck) this.apply(luck ? c.luck.good : c.luck.bad);
    if (c.then) this.s.later.push({ id: c.then, in: LUCK.later });
    this.game.events.push({ kind: 'chosen', id: h.id, choice: k, luck, auto });
    return null;
  }

  private apply(e: Effect) {
    const g = this.game, s = g.s, gain = this.sized(e.stock);
    for (const r of RESOURCES) if (gain[r]) s.stock[r] = Math.max(0, s.stock[r] + gain[r]!);
    if (e.settlers) s.settlers = Math.max(2, s.settlers + e.settlers);
    if (e.soldiers) s.soldiers = Math.max(0, s.soldiers + e.soldiers);
    if (e.friend) g.trade.befriend(e.friend);
    if (e.truce) s.trade.truce = Math.max(s.trade.truce, e.truce);
    if (e.clock) g.war.delay(e.clock);
    if (e.spell) { const { id, seconds } = e.spell; this.s.spells = [...this.s.spells.filter(q => q.id !== id), { id, left: seconds }]; }
  }

  /** Isto mexe com o trabalho desta oficina? */
  touches(id: SpellId, type: BuildingType) { const r: SpellRules = SPELLS[id]; return r.work !== undefined && (!r.on || r.on.includes(type)); }
  /** Por quanto se multiplica agora o trabalho desta oficina. */
  work(type: BuildingType): number {
    return this.spells.reduce((k, q) => (this.touches(q.id, type) ? k * (SPELLS[q.id] as SpellRules).work! : k), 1);
  }
  get growth(): number { return this.spells.reduce((k, q) => k * ((SPELLS[q.id] as SpellRules).growth ?? 1), 1); }

  /** Pode acontecer agora? */
  fits(h: Happening): boolean {
    const g = this.game;
    return !h.chained && h.id !== this.s.last && (h.era ?? 0) <= g.era && (!h.seasons || h.seasons.includes(g.season.index)) && (!h.lands || h.lands.includes(g.ground.land ?? ''))
      && (!h.type || h.type.some(q => g.count(q))) && (!h.when || h.when(g));
  }
  private pick(): string | undefined {
    const l = HAPPENINGS.filter(h => this.fits(h)).map(h => ({ id: h.id, w: (h.seasons ? 2 : 1) / (1 + 3 * (this.s.seen[h.id] ?? 0)) }));
    let n = this.rng.next() * l.reduce((a, h) => a + h.w, 0);
    return (l.find(h => (n -= h.w) <= 0) ?? l[l.length - 1])?.id;
  }
  /** Há paz para receber alguém? (E ninguém de Castelo de Vide está já à espera.) */
  private get calm() { const g = this.game; return !this.quiet && !g.s.trade.ask && !g.s.raids.length && !g.war.besieged && !g.s.last && g.war.next.seconds > 25; }

  step(dt: number) {
    if (!this.on) return;
    const s = this.s, g = this.game;
    for (const q of s.spells) q.left -= dt;
    for (const q of s.spells) if (q.left <= 0) g.events.push({ kind: 'spellOver', id: q.id });
    s.spells = s.spells.filter(q => q.left > 0);
    for (const q of s.later) q.in -= dt;
    if (!this.calm) return;
    if (s.now) { if ((s.now.left -= dt) <= 0) this.choose(this.now ? this.now.choices.length - 1 : 0, true); if (!this.now) s.now = null; return; }
    s.next -= dt;
    const due = s.later.find(q => q.in <= 0), id = due?.id ?? (s.next <= 0 ? this.pick() : undefined);
    if (due) s.later = s.later.filter(q => q !== due);
    if (due || s.next <= 0) s.next = LUCK.every + this.rng.next() * LUCK.more;
    if (id) this.start(id);
  }
  start(id: string) {
    this.s.now = { id, left: LUCK.answer };
    this.s.seen[id] = (this.s.seen[id] ?? 0) + 1; this.s.last = id;
    this.game.events.push({ kind: 'happening', id });
  }
}
