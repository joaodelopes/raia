import type { Building, Game, Vec2 } from './game';
import { BUILDINGS, RESOURCES, type BuildingType, type Resource, type Stock } from './data';
import type { Raid } from './war';

/** O que uma incursão estraga quando ganha, o que leva, e o que o povo pode fazer. */
export const HAVOC = {
  /** Estragos (0..1) de um assalto: o mínimo, o máximo e quanto cresce com a força deles sobre a nossa defesa. */
  blow: { min: 0.35, max: 0.7, edge: 0.25 },
  /** O fogo que lá deixam: quantos segundos arde, quanto estraga até ao fim, e quantas vezes mais depressa se apaga com gente livre a levar água. */
  fire: { seconds: 26, harm: 0.2, water: 2 },
  /** Mesmo repelidos, deitam archotes se vierem quase tão fortes como nós: a partir de que parte da nossa defesa, quanto estragam no máximo, e a partir de quando apanham quem anda na rua. */
  torch: { from: 0.45, max: 0.3, folk: 0.7 },
  /** Daqui para cima: chamuscado, estragado, em ruínas. Com 1, cai. */
  stages: [0.001, 0.34, 0.68],
  /** A que ritmo trabalha um edifício em cada fase. */
  speed: [1, 0.8, 0.5, 0],
  /** Arranjar custa esta parte da madeira e da pedra que lá estão, e demora esta parte da obra, conforme os estragos. */
  mend: { cost: 0.5, time: 0.8, least: 14 },
  /** Saque: a parte do que está guardado que levam, e quanto pode cada homem. Quem foge a tempo ainda esconde metade. */
  loot: { share: 1 / 3, perMan: 4, hidden: 0.5 },
  /** Carregados andam mais devagar e lutam pior; a fronteira fica a estes metros. */
  laden: { pace: 0.7, force: 0.5, border: 850 },
  /** Gente em perigo: quem trabalha a estes metros do assalto, e quantos caem por cada homem deles. */
  folk: { near: 45, perMan: 0.12, least: 4 },
  /**
   * O povo foge sozinho: quando os inimigos estão a estes segundos da vila, ou a estes metros de um edifício. Leva `run`
   * segundos a recolher-se; sem muralha fechada só parte se safa (`open`), e só larga o trabalho quem está perto deles.
   */
  flee: { seconds: 26, metres: 95, run: 14, open: 0.5 }
};

/** De intacto (0) a em ruínas (3). */
export const stageOf = (hurt = 0) => HAVOC.stages.filter(v => hurt >= v).length;
/** Os castelhanos que ainda vêm para nos fazer mal (não os que já se vão embora carregados). */
export const coming = (r: Raid) => !r.booty;
/** Quanto está num saque. */
export const amount = (l: Partial<Stock>) => Object.values(l).reduce((n, v) => n + (v ?? 0), 0);

/** O que há para roubar em cada sítio: o que lá se faz ou, se não se faz nada, isto. */
const GOODS: Partial<Record<BuildingType, Resource[]>> = { casa: ['pao', 'moeda'], quartel: ['armas', 'moeda'], tiro: ['armas', 'madeira'], cavalos: ['armas', 'moeda'], moinho: ['cereal'], comenda: ['armas', 'moeda'], torre: ['armas'], quinta: ['cereal', 'pao'], igreja: ['moeda'], misericordia: ['moeda', 'azeite'], paco: ['moeda', 'azeite'] };

export type HavocEvent =
  | { kind: 'hurt'; buildingId: number; type: BuildingType; stage: number }
  | { kind: 'mended'; type: BuildingType }
  | { kind: 'plundered'; raidId: number; loot: Partial<Stock> }
  | { kind: 'lootBack' | 'lootGone'; loot: Partial<Stock> }
  | { kind: 'killed'; n: number }
  | { kind: 'allClear' };

/**
 * As consequências de um ataque: edifícios que ardem e se reparam, saque que vai às costas dos castelhanos até à fronteira,
 * e o povo, que foge para dentro das muralhas quando os inimigos se aproximam.
 */
export class Havoc {
  constructor(private game: Game) {}

  // ---------- O alarme ----------

  /** O sino toca a rebate: quem está fora das muralhas foge para dentro, e os portões fecham-se. */
  get ringing() { return this.game.s.bell !== undefined; }
  /** Parte do povo que já está a salvo (0..1). */
  get safe() { return Math.min(1, (this.game.s.bell ?? 0) / HAVOC.flee.run) * (this.shut ? 1 : HAVOC.flee.open); }
  /** Já chegou toda a gente a um abrigo? */
  get hidden() { return (this.game.s.bell ?? 0) >= HAVOC.flee.run; }
  /** A vila tem uma muralha fechada onde o povo se possa abrigar? */
  private get shut() { return this.game.walls.shelters(this.game.hall.lot); }
  private close(p: Vec2, d: number) { return this.game.s.buildings.some(b => Math.hypot(b.x - p.x, b.z - p.z) < d); }
  /** Quem mete medo ao povo agora: os que estão quase a chegar, os que nos cercam, os que lutam ao pé da vila e os que ainda por ali andam com o saque. */
  get near(): Raid[] {
    const { s, war } = this.game, { seconds, metres } = HAVOC.flee;
    return s.raids.filter(r => (r.siege?.on || r.fight?.relief ? true : r.booty || r.fight ? this.close(r, metres) : war.eta(r) < seconds || this.close(r, metres)));
  }
  /** Este edifício está parado porque a gente dele fugiu. O que é da guerra nunca para. */
  idle(b: Building) { return this.ringing && !BUILDINGS[b.type].recruits && !BUILDINGS[b.type].defence && this.fled(b); }
  /** Com a muralha fechada para tudo o que está de fora; sem ela, só o que está perto dos inimigos ou de onde eles vão bater. */
  private fled(b: Building) {
    if (this.shut) return !this.game.walls.shelters(b.lot);
    return this.near.some(r => { const t = this.game.s.buildings.find(q => q.id === r.targetId), d = HAVOC.flee.metres; return Math.hypot(r.x - b.x, r.z - b.z) < d || (!!t && Math.hypot(t.x - b.x, t.z - b.z) < d * 0.7); });
  }
  /** Quem leva ou traz carga destes edifícios também se escondeu. */
  get deserted(): Building[] { return this.ringing ? this.game.s.buildings.filter(b => b.type !== 'camara' && this.idle(b)) : []; }

  // ---------- Estragos ----------

  stage(b: Building) { return stageOf(b.hurt); }
  /** Edifícios com estragos, dos piores para os melhores. */
  get wounded(): Building[] { return this.game.s.buildings.filter(b => b.hurt).sort((a, b) => b.hurt! - a.hurt!); }
  /** O que custa arranjar um edifício. */
  cost(b: Building): Partial<Stock> {
    const out: Partial<Stock> = {}, worth = b.type === 'camara' ? { madeira: 8, pedra: 12 } : this.game.worth(b), k = (b.hurt ?? 0) * HAVOC.mend.cost;
    for (const r of ['madeira', 'pedra'] as const) { const n = Math.round((worth[r] ?? 0) * k); if (n) out[r] = n; }
    return amount(out) ? out : { madeira: 1 };
  }
  /** Segundos de obra que faltam. */
  time(b: Building) { return (b.hurt ?? 0) * Math.max(HAVOC.mend.least, BUILDINGS[b.type].buildTime * HAVOC.mend.time); }
  mendError(b: Building): 'none' | 'fire' | 'busy' | 'siege' | 'cost' | null {
    if (!b.hurt) return 'none';
    if (b.fire) return 'fire';
    if (b.mending) return 'busy';
    return this.game.cutOff(b) ? 'siege' : this.game.affordable(this.cost(b)) ? null : 'cost';
  }
  /** Manda arranjar: os materiais saem logo do armazém. */
  mend(id: number) {
    const b = this.game.s.buildings.find(q => q.id === id), e = b ? this.mendError(b) : 'none';
    if (!b || e) return e;
    const cost = this.cost(b), { stock } = this.game.s;
    for (const r of Object.keys(cost) as Resource[]) stock[r] -= cost[r]!;
    b.mending = b.hurt;
    if (b.type !== 'camara') this.game.supply(b);
    return null;
  }
  /** Arranja tudo o que se puder pagar, primeiro o que faz mais falta: a comida, a madeira, a guerra. Devolve quantas obras começaram. */
  mendAll(): number {
    const first = (b: Building) => { const d = BUILDINGS[b.type]; return d.outputs?.pao || d.outputs?.cereal ? 0 : d.outputs?.madeira || d.outputs?.pedra ? 1 : d.recruits || d.defence ? 2 : 3; };
    return this.wounded.sort((a, b) => first(a) - first(b)).filter(b => this.mend(b.id) === null).length;
  }

  /** Estraga um edifício; se já não aguentar mais, cai. Devolve em que fase ficou (4: caiu). */
  private harm(b: Building, n: number): number {
    const was = this.stage(b), { rules } = this.game;
    b.hurt = (b.hurt ?? 0) + n; b.mending = undefined;
    // A Câmara nunca cai, e no nível fácil não cai nada.
    if (b.type === 'camara' || !rules.raze) b.hurt = Math.min(0.9, b.hurt);
    if (b.hurt >= 1) { this.game.s.buildings = this.game.s.buildings.filter(q => q !== b); this.game.touch(); return 4; }
    const now = this.stage(b);
    if (now >= 3) { b.workers = 0; b.working = false; }
    return Math.max(was, now);
  }
  /** Os castelhanos entraram: estragos e fogo. `half`: a muralha ainda os travou. */
  strike(b: Building, r: Raid, half = false): number {
    const { min, max, edge } = HAVOC.blow, over = r.strength / Math.max(1, r.fight?.defence ?? 1) - 1;
    const stage = this.harm(b, Math.max(min, Math.min(max, min + over * edge)) * this.game.rules.havoc * (half ? 0.5 : 1));
    if (stage < 4) b.fire = HAVOC.fire.seconds;
    this.game.events.push({ kind: 'hurt', buildingId: b.id, type: b.type, stage });
    return stage;
  }

  /** Ganhámos, mas a luta foi à porta deste edifício: quanto mais apertada, mais ele sofre. */
  scorch(b: Building, r: Raid) {
    const { from, max, folk } = HAVOC.torch, k = r.strength / Math.max(1, r.fight!.defence);
    if (k <= from) return;
    if (k >= folk) this.slay(b, r.strength / 2);
    const stage = this.harm(b, Math.min(max, (max * (k - from)) / (1 - from)) * this.game.rules.havoc);
    if (stage < 4) b.fire = HAVOC.fire.seconds / 3;
    this.game.events.push({ kind: 'hurt', buildingId: b.id, type: b.type, stage });
  }

  // ---------- Saque ----------

  /** Tiram do armazém o que há neste sítio (na Câmara, um pouco de tudo) e põem-no às costas. */
  plunder(b: Building, men: number): Partial<Stock> {
    const { stock } = this.game.s, all = b.type === 'camara', list = all ? RESOURCES : GOODS[b.type] ?? (Object.keys(BUILDINGS[b.type].outputs ?? { moeda: 1 }) as Resource[]);
    const share = HAVOC.loot.share * (1 - HAVOC.loot.hidden * this.safe), out: Partial<Stock> = {};
    const want = list.map(r => [r, Math.min(stock[r], Math.max(all ? 0 : 1, stock[r] * share))] as const), sum = want.reduce((n, w) => n + w[1], 0), k = Math.min(1, (men * HAVOC.loot.perMan) / Math.max(1, sum));
    for (const [r, n] of want) { const m = Math.floor(n * k); if (m > 0) { stock[r] -= m; out[r] = m; } }
    return out;
  }
  /** Apanhámo-los: volta tudo ao armazém. */
  recover(r: Raid) {
    if (!r.booty) return;
    for (const k of Object.keys(r.booty) as Resource[]) this.game.s.stock[k] += r.booty[k]!;
    this.game.events.push({ kind: 'lootBack', loot: r.booty });
  }

  // ---------- Gente ----------

  /** Quem está a trabalhar (ou em casa) ao pé de um sítio, sem contar com quem já se recolheu. */
  exposed(at: { x: number; z: number }): number {
    const s = this.game.s;
    let n = 0, homes = 0;
    for (const b of s.buildings) {
      if (b.built < 1 || Math.hypot(b.x - at.x, b.z - at.z) > HAVOC.folk.near) continue;
      if (b.type === 'casa') homes++; else if (!BUILDINGS[b.type].defence) n += b.workers;
    }
    return Math.max(0, Math.min(s.settlers - HAVOC.folk.least, Math.ceil((n + Math.min(homes, this.game.idle)) * (1 - this.safe))));
  }
  /** Quantos cairiam se eles ganhassem agora aqui. */
  toll(at: { x: number; z: number }, men: number): number {
    const k = this.game.rules.toll;
    return k ? Math.min(this.exposed(at), Math.max(1, Math.round(men * HAVOC.folk.perMan * k))) : 0;
  }
  /** Quem não fugiu a tempo. */
  slay(at: { x: number; z: number }, men: number) {
    const n = this.toll(at, men);
    if (n <= 0) return;
    this.game.s.settlers -= n;
    this.game.events.push({ kind: 'killed', n });
  }

  step(dt: number) {
    const { s } = this.game;
    if (this.near.length) s.bell = (s.bell ?? 0) + dt;
    else if (this.ringing) { s.bell = undefined; this.game.events.push({ kind: 'allClear' }); }
    for (const b of [...s.buildings]) {
      if (!b.hurt) continue;
      if (b.fire) {
        // Há sempre quem leve água, se não andarem castelhanos ali e o povo não estiver recolhido.
        const near = s.raids.some(r => coming(r) && Math.hypot(r.x - b.x, r.z - b.z) < 60), water = !near && !this.idle(b) && this.game.idle > 0 ? HAVOC.fire.water : 1;
        const t = Math.min(b.fire, dt * water);
        const stage = this.harm(b, (HAVOC.fire.harm * this.game.rules.havoc * Math.min(dt, t)) / HAVOC.fire.seconds);
        b.fire = b.fire - t > 0.001 ? b.fire - t : undefined;
        if (stage === 4) this.game.events.push({ kind: 'hurt', buildingId: b.id, type: b.type, stage });
      } else if (b.mending && !this.idle(b) && !this.game.cutOff(b)) {
        b.hurt -= dt / Math.max(HAVOC.mend.least, BUILDINGS[b.type].buildTime * HAVOC.mend.time);
        if (b.hurt > 0.001) continue;
        b.hurt = b.mending = undefined;
        this.game.events.push({ kind: 'mended', type: b.type });
      }
    }
  }
}
