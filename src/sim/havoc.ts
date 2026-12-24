import type { Building, Game } from './game';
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
  /** Saque: a parte do que está guardado que levam, e quanto pode cada homem. O sino dá tempo de esconder metade. */
  loot: { share: 1 / 3, perMan: 4, hidden: 0.5 },
  /** Carregados andam mais devagar e lutam pior; a fronteira fica a estes metros. */
  laden: { pace: 0.7, force: 0.5, border: 850 },
  /** Gente em perigo: quem trabalha a estes metros do assalto, e quantos caem por cada homem deles. */
  folk: { near: 45, perMan: 0.12, least: 4 },
  /** Segundos que o povo demora a chegar à muralha depois de o sino tocar. */
  run: 14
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
 * e o sino que chama o povo para dentro das muralhas.
 */
export class Havoc {
  constructor(private game: Game) {}

  // ---------- O sino ----------

  /** O sino tocou: ninguém trabalha, está toda a gente a caminho das muralhas ou já lá dentro. */
  get ringing() { return this.game.s.bell !== undefined; }
  /** Parte do povo que já está a salvo (0..1). */
  get safe() { return Math.min(1, (this.game.s.bell ?? 0) / HAVOC.run); }
  /** Há inimigos a caminho da vila, ou já nela? Num cerco parado o povo já está todo cá dentro. */
  get danger() { const s = this.game.s; return s.raids.some(r => coming(r) && !r.siege?.on && !r.fight?.relief) || !!s.rivals?.marches.length; }
  /** Toca o sino, ou manda toda a gente de volta ao trabalho. Devolve false se não houver perigo nenhum. */
  ring(on = !this.ringing): boolean {
    const s = this.game.s;
    if (!on) { s.bell = undefined; return true; }
    if (!this.danger) return false;
    s.bell ??= 0;
    return true;
  }
  /** Com o sino a tocar só se trabalha no que é da guerra. */
  idle(b: Building) { return this.ringing && !BUILDINGS[b.type].recruits && !BUILDINGS[b.type].defence; }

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
    if (this.ringing) {
      s.bell = s.bell! + dt;
      if (!this.danger) { s.bell = undefined; this.game.events.push({ kind: 'allClear' }); }
    }
    for (const b of [...s.buildings]) {
      if (!b.hurt) continue;
      if (b.fire) {
        // Há sempre quem leve água, se não andarem castelhanos ali e o povo não estiver recolhido.
        const near = s.raids.some(r => coming(r) && Math.hypot(r.x - b.x, r.z - b.z) < 60), water = !this.ringing && !near && this.game.idle > 0 ? HAVOC.fire.water : 1;
        const t = Math.min(b.fire, dt * water);
        const stage = this.harm(b, (HAVOC.fire.harm * this.game.rules.havoc * Math.min(dt, t)) / HAVOC.fire.seconds);
        b.fire = b.fire - t > 0.001 ? b.fire - t : undefined;
        if (stage === 4) this.game.events.push({ kind: 'hurt', buildingId: b.id, type: b.type, stage });
      } else if (b.mending && !this.ringing && !this.game.cutOff(b)) {
        b.hurt -= dt / Math.max(HAVOC.mend.least, BUILDINGS[b.type].buildTime * HAVOC.mend.time);
        if (b.hurt > 0.001) continue;
        b.hurt = b.mending = undefined;
        this.game.events.push({ kind: 'mended', type: b.type });
      }
    }
  }
}
