import type { Building, Finale, Game, Vec2 } from './game';
import { BALANCE, BUILDINGS, FIELD, POWDER, type Resource, type Stock } from './data';
import { RAIA } from './castile';
import { SEASONS } from './seasons';
import { HAVOC, amount, coming } from './havoc';
import { levyMix, type Mix } from './corps';
import { CELL, HUB, cellOf, findPath, keyOf, type Cell } from './grid';
import type { Rng } from '../noise';

/** Uma luta a decorrer: já se sabe como acaba, e os homens vão caindo até ao fim. */
export interface Fight { t: number; dur: number; win: boolean; lost: number; fallen: number; defence: number; /** Quem os combate é o exército que nos veio socorrer. */ relief?: boolean; /** A nossa tropa saiu-lhes ao caminho: em campo aberto, longe da defesa da vila. */ field?: boolean }

/** O exército de socorro: espera ao longe, marcha contra as linhas (`path`) e rompe-as em `at`. */
export interface Relief extends Vec2 { men: number; path: Vec2[]; at: Vec2; go?: boolean }

export interface Raid {
  id: number;
  x: number; z: number;
  targetId: number;
  strength: number;
  /** De que gente é feita, em partes (sem isto, um pouco de cada). */
  mix?: Mix;
  /** Caminho que falta; refaz-se se a muralha mudar. */
  path?: Vec2[];
  /** Porta da muralha que vão atacar, quando não conseguem entrar. */
  gate?: Cell;
  /** Muda de cada vez que o caminho se refaz (a tropa acompanha). */
  leg?: number;
  fight?: Fight;
  /** Tropa de outro jogador: quem a mandou, o lugar dele, o número do ataque e quantos homens são. */
  from?: string; seat?: number; party?: number; men?: number;
  /** De onde veio, quando há vários caminhos. */
  home?: Vec2;
  /** Cerco: acampam à vista da porta (`on`) e esperam que falte o pão. */
  siege?: { on: boolean; left: number; wear: number; sortie?: boolean; guns?: number; batter?: number; duel?: number; relief?: Relief };
  /** Entram por uma brecha que os canhões abriram: até ao fim da luta ninguém a tapa. */
  breach?: boolean;
  /** Já saquearam e vão-se embora carregados com isto, para lá da fronteira (`border`). */
  booty?: Partial<Stock>; border?: Vec2;
}

/** Tropa na rua: sai do quartel quando vem uma incursão e volta no fim. */
export interface Army { x: number; z: number; path: Vec2[]; to: string; /** Vantagem do terreno contra a incursão que avistaram. */ edge?: { raid: number; v: number } }

/** Ordem do jogador à tropa: esperar num sítio, ou ir ao encontro de quem aí vem. Sem ordens, guarda a vila. */
export type Orders = ({ mode: 'hold' } & Vec2) | { mode: 'attack' };
/** O que se ganha (ou perde) em esperar por eles num sítio. */
export interface Survey { force: number; foe: number; odds: number; /** Vantagem da altura, de -1 a 1. */ height: number; towers: number; /** Passam por aqui? */ onWay: boolean; seconds: number }
export type OrderError = 'men' | 'siege' | 'none' | 'place' | 'fight' | 'out';

/** Segundos que dura uma luta com `n` homens: tempo para o jogador dar por ela e lá chegar com a câmara. */
export const battleTime = (n: number) => Math.min(40, 16 + n * 0.8);

/** Quantos castelhanos ainda estão de pé. */
export const standing = (r: Raid) => (r.fight ? Math.max(r.fight.win ? 0 : 1, Math.ceil(r.strength * (1 - (r.fight.t / r.fight.dur) * (r.fight.win && !r.fight.relief ? 1 : 0.45)))) : r.strength);

const lengthOf = (from: Vec2, path: Vec2[]) => path.reduce(([n, p], q) => [n + Math.hypot(q.x - p.x, q.z - p.z), q] as [number, Vec2], [0, from] as [number, Vec2])[0];
/** Anda `d` metros por um caminho; devolve false quando já não há caminho. */
function walk(who: Vec2, path: Vec2[], d: number): boolean {
  while (path.length && d > 0) {
    const q = path[0], l = Math.hypot(q.x - who.x, q.z - who.z);
    if (l > d) { who.x += ((q.x - who.x) / l) * d; who.z += ((q.z - who.z) / l) * d; return true; }
    who.x = q.x; who.z = q.z; d -= l; path.shift();
  }
  return path.length > 0;
}

/** A pressão de Castela: ameaça que cresce, incursões que marcham pelo terreno, e a tropa que lhes sai ao caminho. */
export class War {
  private seen = -1;
  constructor(private game: Game, private rng: Rng) {}

  private get threatRate() { return (BALANCE.threatPerMinute + BALANCE.threatPerWealth * Math.min(BALANCE.threatWealthMax, this.game.wealth)) * this.game.rules.pace * SEASONS[this.game.season.index].threat * this.game.charters.times('threat') / 60; }
  /** Atrasa a próxima incursão estes segundos (ou adianta-a). */
  delay(seconds: number) { this.game.s.threat = Math.min(BALANCE.raidAt * 0.92, this.game.s.threat - seconds * this.threatRate); }
  /** Segundos de paz no começo. */
  private get grace() { return BALANCE.firstRaidGrace / this.game.rules.pace; }
  /** Homens (ou canhões) que Castela traz, conforme a dificuldade. */
  private levy(n: number) { return Math.max(1, Math.round(n * this.game.rules.foe)); }
  /** A próxima incursão: segundos até lá (ao ritmo atual), a força que trará, o que vem fazer e a defesa que vai encontrar. */
  get next(): { seconds: number; strength: number; kind: 'raid' | 'siege' | 'post'; post?: string; defence: number; mix: Mix } {
    const s = this.game.s, C = this.game.castile, f = this.finale;
    if (f && s.last) return { seconds: Math.max(0, s.last.in), strength: f.men, kind: this.game.walls.shelters(this.game.hall.lot) ? 'siege' : 'raid', defence: this.defence, mix: this.omen };
    const post = C?.barrier(), siege = !post && this.willSiege;
    return {
      seconds: Math.max(0, this.grace - s.time, s.trade.truce) + (BALANCE.raidAt - s.threat) / this.threatRate,
      strength: this.levy(this.strength + (siege ? RAIA.siege.extra : 0)),
      kind: post ? 'post' : siege ? 'siege' : 'raid', post: post?.id, defence: post ? C!.defence(post) : this.defence, mix: this.omen
    };
  }
  /** De que gente será a próxima incursão: os espias sabem-no de antemão. */
  get omen(): Mix { const s = this.game.s; return levyMix(s.salt ?? 0, s.raidCount, !!this.finale || (!this.game.castile?.barrier() && this.willSiege)); }
  private get strength() { return this.game.castile?.strength() ?? BALANCE.raidBase + BALANCE.raidGrowth * this.game.s.raidCount; }
  /** Com a vila bem fechada não vale a pena vir às casas: cercam-na, vez sim, vez não. */
  private get willSiege() {
    const { s, castile: C, walls, hall } = this.game;
    return !!C && s.raidCount >= RAIA.siege.from && walls.shelters(hall.lot) && !!walls.gateFrom(s.raidSpawn) && (!C.s.sieges || s.raidCount % 2 === 0);
  }
  /** O acampamento que está à porta, se a vila estiver cercada. */
  get camp(): Raid | undefined { return this.game.s.raids.find(r => r.siege?.on); }
  get besieged() { return !!this.camp; }
  /** Segundos até a incursão mais próxima chegar; null se não houver nenhuma a caminho. */
  get arrives(): number | null {
    const l = this.foes;
    // Conta também a tropa de rivais que ainda vem na estrada, e quem vai contra uma atalaia.
    const far = (this.game.s.rivals?.marches ?? []).map(m => m.left + 520 / BALANCE.raiderSpeed), post = this.game.castile?.assault;
    if (post) far.push(post.seconds);
    return l.length || far.length ? Math.min(...l.map(r => this.eta(r)), ...far) : null;
  }
  /** Segundos até esta incursão chegar (ou, se já vai carregada, até passar a fronteira). */
  eta(r: Raid) { if (!r.path) this.route(r); return lengthOf(r, r.path!) / this.pace(r); }
  private pace(r: Raid) { return BALANCE.raiderSpeed * (r.booty ? HAVOC.laden.pace : 1); }
  /** As incursões que ainda vêm para nos fazer mal. */
  get foes(): Raid[] { return this.game.s.raids.filter(coming); }
  /** As que se vão embora com o que é nosso. */
  get thieves(): Raid[] { return this.game.s.raids.filter(r => r.booty); }
  /** O que estes homens valem em campo aberto: carregados, muito menos. */
  force(r: Raid) { return r.booty ? Math.max(1, Math.round(r.strength * HAVOC.laden.force)) : r.strength; }

  // ---------- Ordens à tropa ----------

  /** A luta em campo aberto que está a decorrer. */
  get skirmish(): Raid | undefined { return this.game.s.raids.find(r => r.fight?.field); }
  /** Por onde vêm: a incursão mais adiantada ou, se ainda não houver, a próxima (`true`: já vêm a caminho). */
  foresee(): { path: Vec2[]; coming: boolean } | null {
    const s = this.game.s, l = this.foes.filter(r => !r.fight && !r.siege?.on);
    if (l.length) { const r = l.map(q => [this.eta(q), q] as const).reduce((a, b) => (b[0] < a[0] ? b : a))[1]; return { path: [{ x: r.x, z: r.z }, ...r.path!], coming: true }; }
    if (this.foes.length || this.next.kind === 'post') return null;
    const key = `${this.game.version},${s.raidSpawn.x},${s.raidSpawn.z}`;
    if (this.guess?.key !== key) {
      const r: Raid = { id: -1, ...s.raidSpawn, home: { ...s.raidSpawn }, targetId: 0, strength: 1 };
      this.route(r);
      this.guess = { key, path: [{ ...s.raidSpawn }, ...r.path!] };
    }
    return { path: this.guess.path, coming: false };
  }
  private guess?: { key: string; path: Vec2[] };

  /** Vantagem (ou desvantagem) de lutar em `at` contra quem está em `foe`: quem está mais alto leva a melhor. */
  private rise(at: Vec2, foe: Vec2) { const h = this.game.ground.height; return h ? Math.max(FIELD.low, Math.min(FIELD.high, (h(at.x, at.z) - h(foe.x, foe.z)) / FIELD.rise * FIELD.high)) : 0; }
  /** Defesa das torres com gente que ficam perto deste sítio. */
  private cover2(at: Vec2) { return this.game.s.buildings.reduce((n, b) => n + (b.type === 'torre' && b.workers >= BUILDINGS.torre.workers && Math.hypot(b.x - at.x, b.z - at.z) < FIELD.tower ? this.game.perk(b, 'defence') : 0), 0); }
  /** Força da tropa em campo aberto: os homens e a pólvora, o terreno e as torres ali perto; a muralha e o castelo não contam. */
  fieldForce(at: Vec2, edge: number, still: boolean, rival = false, foe?: Mix) {
    const g = this.game;
    return Math.round(g.might(foe, 'field') * (1 + edge + (still ? FIELD.still : 0))) + this.cover2(at) + (rival ? 0 : g.trade.allies);
  }
  /** Hipótese de esta força vencer aquela (a sorte vale até um quarto, para cima ou para baixo). */
  chance(force: number, foe: number) { return force <= 0 ? 0 : Math.max(0, Math.min(1, (1.25 - foe / force) / 0.5)); }
  /** O que acontece se a tropa esperar neste sítio. */
  survey(at: Vec2): Survey {
    const f = this.foresee(), s = this.game.s, near = this.foes.find(r => !r.fight && !r.siege?.on), foe = near?.strength ?? this.next.strength;
    let first: Vec2 | null = null;
    // O primeiro ponto do caminho deles à distância a que a tropa lhes sai.
    for (let k = 1; f && k < f.path.length && !first; k++) {
      const a = f.path[k - 1], b = f.path[k], l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(l / 12));
      for (let i = 0; i <= n && !first; i++) { const p = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }; if (Math.hypot(p.x - at.x, p.z - at.z) < FIELD.reach) first = p; }
    }
    const edge = first ? this.rise(at, first) : 0, force = this.fieldForce(at, edge, true, !!near?.from, near ? near.mix : this.omen), from = s.army ?? this.game.grid.center(...this.barracks);
    return { force, foe, odds: this.chance(force, foe), height: edge > 0 ? edge / FIELD.high : -edge / FIELD.low, towers: this.cover2(at), onWay: !!first, seconds: Math.hypot(at.x - from.x, at.z - from.z) / BALANCE.soldierSpeed };
  }
  /** Quem a tropa vai procurar se sair daqui agora: os que estiverem mais perto. */
  private quarry(at: Vec2): Raid | undefined { return this.game.s.raids.filter(r => !r.fight && !r.siege?.on).map(r => [Math.hypot(r.x - at.x, r.z - at.z), r] as const).sort((a, b) => a[0] - b[0])[0]?.[1]; }
  /** Hipótese de vencer indo já ao encontro deles. */
  get advance(): Survey | null {
    const s = this.game.s, at = s.army ?? this.game.hall, r = this.quarry(at);
    if (!r) return null;
    const edge = this.rise(at, r), force = this.fieldForce(r, edge, false, !!r.from, r.mix);
    return { force, foe: this.force(r), odds: this.chance(force, this.force(r)), height: edge / FIELD.high, towers: this.cover2(r), onWay: true, seconds: Math.hypot(at.x - r.x, at.z - r.z) / (r.booty ? BALANCE.soldierSpeed - this.pace(r) : BALANCE.soldierSpeed + BALANCE.raiderSpeed) };
  }

  orderError(mode: 'hold' | 'attack', at?: Vec2): OrderError | null {
    const { s, ground, streets, grid } = this.game;
    if (s.soldiers < 1) return 'men';
    if (this.skirmish || s.raids.some(r => r.fight && !r.fight.relief)) return 'fight';
    if (this.besieged) return mode === 'attack' ? (this.sortieError() ? 'out' : null) : 'siege';
    if (mode === 'attack') return s.raids.some(r => !r.fight) ? null : 'none';
    if (!at) return null;
    return !ground.inBounds(at.x, at.z) || this.game.ownerAt(at.x, at.z) !== null || (!streets.has(keyOf(...grid.cellAt(at.x, at.z))) && ground.blocked?.(at.x, at.z, 3)) || ground.castle?.(at.x, at.z) ? 'place' : null;
  }
  /** Manda a tropa para o campo. Com a vila cercada, avançar é fazer uma surtida. */
  order(mode: 'hold' | 'attack', at?: Vec2): OrderError | null {
    const e = this.orderError(mode, at), s = this.game.s;
    if (e) return e;
    if (this.besieged) { this.sortie(); return null; }
    s.orders = mode === 'hold' ? { mode, x: at!.x, z: at!.z } : { mode };
    return null;
  }
  /** Pode recuar: está fora da vila por ordem do jogador, ou a lutar numa surtida. */
  get canRetreat() { const c = this.camp; return !!this.game.s.orders || !!this.skirmish || (!!c?.siege!.sortie && !c.fight?.relief); }
  /** De volta à vila. A meio de uma luta perde-se mais um homem, mas os outros salvam-se; eles ficam com menos os que já caíram. */
  retreat() {
    const s = this.game.s, r = this.skirmish ?? (this.camp?.siege!.sortie ? this.camp : undefined);
    if (!this.canRetreat) return;
    s.orders = undefined;
    if (s.army) s.army.to = '';
    if (!r) return;
    if (r.siege) r.siege.sortie = false;
    const f = r.fight;
    if (!f) return;
    const lost = Math.min(s.soldiers, f.fallen + 1) - f.fallen;
    this.game.lose(Math.max(0, lost), r.mix);
    this.thin(r, Math.floor((f.defence / 3) * (f.t / f.dur)));
    r.fight = undefined;
    if (!r.siege?.on) r.path = undefined;
    this.game.events.push({ kind: 'retreat', lost: f.fallen + Math.max(0, lost), strength: r.strength });
  }
  /** Baixas deles numa luta que não ganhámos. */
  private thin(r: Raid, n: number) {
    const was = r.strength;
    r.strength = Math.max(1, was - n);
    if (r.men) r.men = Math.max(1, Math.round((r.men * r.strength) / was));
  }
  /** A tropa está longe demais para acudir a esta luta. */
  absent(r: Raid) { const s = this.game.s; return !!s.orders && !!s.army && Math.hypot(s.army.x - r.x, s.army.z - r.z) > FIELD.present; }

  /** Segue as ordens: vai para o sítio (ou atrás deles) e luta com quem lhe chegar perto. */
  private command(o: Orders, dt: number) {
    const g = this.game, s = g.s, a = (s.army ??= { ...g.grid.center(...this.barracks), path: [], to: '' });
    if (this.skirmish) return;
    const near = this.quarry(a), open = near && { r: near, d: Math.hypot(near.x - a.x, near.z - a.z) };
    const post = o.mode === 'hold' ? `sitio.${o.x.toFixed(0)}.${o.z.toFixed(0)}` : '', foe = open?.r;
    // À vista deles: conta a altura a que cada um está agora.
    if (open && open.d < FIELD.reach && a.edge?.raid !== foe!.id) a.edge = { raid: foe!.id, v: this.rise(o.mode === 'hold' ? o : a, foe!) };
    const home = o.mode === 'hold' ? Math.hypot(a.x - o.x, a.z - o.z) : 0, seen = o.mode === 'attack' || (!!foe && Math.hypot(foe.x - o.x, foe.z - o.z) < FIELD.reach);
    if (open && open.d < FIELD.contact) {
      const force = this.fieldForce(a, a.edge?.v ?? 0, home < FIELD.reach && o.mode === 'hold', !!foe!.from, foe!.mix), win = force * (0.75 + this.rng.next() * 0.5) >= this.force(foe!);
      a.path = []; a.to = 'luta';
      foe!.fight = { t: 0, dur: battleTime(foe!.strength), win, lost: this.losses(foe!, win), fallen: 0, defence: force, field: true };
      g.fire(s.soldiers);
      g.events.push({ kind: 'raidFight', raidId: foe!.id });
      return;
    }
    if (foe && seen) {
      // Vão direitos a eles; de longe, pelo caminho que der.
      const to = `atras.${foe.id}.${foe.x.toFixed(0).slice(0, -1)}.${foe.z.toFixed(0).slice(0, -1)}`;
      if (open.d < FIELD.reach) { a.to = 'perto'; a.path = [{ x: foe.x, z: foe.z }]; }
      else if (a.to !== to && (a.to.split('.')[1] !== String(foe.id) || !a.path.length || Math.hypot(a.path[a.path.length - 1].x - foe.x, a.path[a.path.length - 1].z - foe.z) > 45)) { a.to = to; a.path = this.march(a, g.grid.cellAt(foe.x, foe.z), false); }
    } else if (o.mode === 'attack') { s.orders = undefined; return; } // já não há ninguém para atacar
    else if (a.to !== post) { a.to = post; a.path = [...this.march(a, g.grid.cellAt(o.x, o.z), false), { x: o.x, z: o.z }]; }
    walk(a, a.path, BALANCE.soldierSpeed * dt);
  }
  private settleField(r: Raid) {
    const s = this.game.s, f = r.fight!;
    if (f.win) {
      if (r.from && this.game.rivals) { this.game.rivals.settle(r); s.raids = s.raids.filter(q => q !== r); return; }
      const get: Partial<Record<Resource, number>> = { moeda: Math.ceil(r.strength / 3), armas: Math.ceil(r.strength / 6) };
      for (const [k, n] of Object.entries(get)) s.stock[k as Resource] += n;
      this.game.havoc.recover(r);
      if (r.siege) this.lifted(r); else { s.raidsSurvived++; s.raids = s.raids.filter(q => q !== r); if (s.last?.raid === r.id) s.last.won = true; }
      this.game.events.push({ kind: 'fieldWon', lost: f.fallen, get });
      return;
    }
    // Fogem para a vila, e eles seguem caminho com menos gente.
    this.thin(r, Math.floor(f.defence / 3));
    r.fight = undefined; r.path = undefined; s.orders = undefined;
    if (s.army) s.army.to = '';
    this.game.events.push({ kind: 'fieldLost', lost: f.fallen, strength: r.strength });
  }

  /** Quem vai ser atacado a seguir. */
  get target(): Building { return this.aim(this.game.s.raidSpawn); }
  /** O edifício mais perto de onde eles vêm, primeiro os que estão fora das muralhas. */
  private aim(from: Vec2): Building {
    const { s, walls, hall } = this.game;
    let out = hall, best = Infinity;
    for (const b of s.buildings) {
      if (BUILDINGS[b.type].stages || BUILDINGS[b.type].guns) continue; // ninguém deita abaixo um castelo à paulada
      const d = Math.hypot(b.x - from.x, b.z - from.z) + (walls.shelters(b.lot) ? 1e6 : 0);
      if (d < best) { best = d; out = b; }
    }
    return out;
  }
  /** Defesa contra outro jogador: Castelo de Vide só ajuda contra Castela. */
  get guard() { const shut = this.game.walls.shelters(this.game.hall.lot); return this.game.hold(this.game.s.raids.find(r => r.from)?.mix, shut) + (shut ? this.game.rampart : 0); }
  /** Defesa contra quem aí vem (ou contra a próxima incursão): a de sempre, com os aliados, mais a muralha se o alvo estiver lá dentro. */
  get defence() { const shut = this.game.walls.shelters(this.target.lot), r = this.foes.find(q => !q.from); return this.game.hold(r ? r.mix : this.omen, shut) + this.game.trade.allies + (shut ? this.game.rampart : 0); }

  /** O grande cerco com que o capítulo acaba, se já for a vez dele: até lá, as outras incursões ficam à espera. */
  get finale(): Finale | undefined {
    const g = this.game, f = g.ground.finale;
    return f && g.goals[g.s.goal]?.finale && !g.s.last?.won ? { ...f, men: this.levy(f.men), guns: f.guns && this.levy(f.guns) } : undefined;
  }
  private stepFinale(f: Finale, dt: number) {
    const s = this.game.s, last = (s.last ??= { in: f.warn });
    if (last.raid !== undefined) {
      if (s.raids.some(r => r.id === last.raid)) return;
      s.last = { in: f.warn * 1.6 }; // entraram na vila, levaram o que quiseram e vão voltar
      return;
    }
    if ((last.in -= dt) > 0) return;
    const raid: Raid = { id: s.nextId++, x: s.raidSpawn.x, z: s.raidSpawn.z, home: { ...s.raidSpawn }, targetId: this.target.id, strength: f.men, mix: this.omen, siege: { on: false, left: f.seconds, wear: 0, guns: f.guns } };
    last.raid = raid.id;
    if (this.game.castile) this.game.castile.s.sieges++;
    s.raids.push(raid);
    this.game.events.push({ kind: 'siegeIncoming', raidId: raid.id, strength: f.men });
  }
  /** Um cerco que acabou bem para nós. */
  private lifted(r: Raid) {
    const { s, castile } = this.game;
    s.raidsSurvived++;
    s.raids = s.raids.filter(o => o !== r);
    if (castile) castile.s.held = (castile.s.held ?? 0) + 1;
    if (s.last?.raid === r.id) s.last.won = true;
  }

  step(dt: number) {
    const s = this.game.s, f = this.finale;
    if (f) this.stepFinale(f, dt);
    else if (s.time >= this.grace && !(s.trade.truce > 0) && !this.besieged && (s.threat += dt * this.threatRate) >= BALANCE.raidAt) { s.threat = 0; this.spawn(); }
    if (this.seen !== this.game.walls.version) { // a muralha mudou: quem ainda vem a caminho procura outra entrada
      this.seen = this.game.walls.version;
      for (const r of s.raids) if (!r.fight && !r.siege?.on) r.path = undefined;
    }
    for (const r of [...s.raids]) if (r.booty && !r.fight) this.stepThief(r, dt); else this.stepRaid(r, dt);
    this.stepArmy(dt);
  }

  spawn() {
    const s = this.game.s, C = this.game.castile, { kind, strength, mix } = this.next;
    if (kind === 'post' && C!.raid(strength)) { s.raidCount++; return; }
    const raid: Raid = { id: s.nextId++, x: s.raidSpawn.x, z: s.raidSpawn.z, home: { ...s.raidSpawn }, targetId: this.target.id, strength, mix };
    if (kind === 'siege') { raid.siege = { on: false, left: RAIA.siege.seconds, wear: 0, guns: this.game.era >= 2 ? this.levy(Math.min(RAIA.siege.gunsMax, RAIA.siege.guns + Math.floor(C!.s.sieges / 2))) : 0 }; C!.s.sieges++; }
    s.raidCount++;
    s.raids.push(raid);
    this.game.events.push({ kind: kind === 'siege' ? 'siegeIncoming' : 'raidIncoming', raidId: raid.id, strength });
  }

  /** Ataque de outro jogador, vindo do lado da vila dele. */
  assault(at: Vec2, strength: number, who: Pick<Raid, 'from' | 'seat' | 'party' | 'men' | 'mix'>) {
    const s = this.game.s, h = this.game.hall;
    // Nunca nasce fora do mapa: encurta-se a distância.
    for (let n = 0; n < 8 && !this.game.ground.inBounds(at.x, at.z); n++) at = { x: h.x + (at.x - h.x) * 0.8, z: h.z + (at.z - h.z) * 0.8 };
    const raid: Raid = { id: s.nextId++, ...at, targetId: h.id, strength, ...who };
    s.raids.push(raid);
    return raid;
  }

  /** Caminho de um sítio ao longe até à porta do quartel (ou da Câmara). */
  way(from: Vec2): Vec2[] { return this.march(from, this.barracks, false); }
  walk = walk;

  private at(id: number) { return this.game.s.buildings.find(b => b.id === id); }

  /** Caminho a pé entre dois pontos, à volta do que está construído. `foe`: as portas estão fechadas para ele. */
  private march(from: Vec2, to: Cell, foe: boolean): Vec2[] {
    const { grid: G, walls, ground } = this.game, cerca = this.game.count('castelo') >= 2;
    const end = G.center(...to), d = Math.hypot(end.x - from.x, end.z - from.z), far = 60 * CELL;
    // De longe vem a direito; só ao pé da vila é que escolhe por onde passar.
    const near = d > far ? { x: end.x + ((from.x - end.x) / d) * far, z: end.z + ((from.z - end.z) / d) * far } : from;
    const path = findPath(G.cellAt(near.x, near.z), to, {
      cost: (i, j) => {
        const k = keyOf(i, j), c = G.center(i, j);
        if (this.game.ownerAt(c.x, c.z) !== null || (cerca && ground.castle?.(c.x, c.z))) return Infinity;
        if (walls.built.has(k) && (foe || !this.game.streets.has(k))) return Infinity;
        return this.game.streets.has(k) ? 0.6 : 1;
      },
      height: (i, j) => { const c = G.center(i, j); return ground.height?.(c.x, c.z) ?? 0; },
      turn: 0.4, margin: 30, min: 0.6, diagonal: true
    });
    if (!path) return [end];
    const pts = path.map(c => G.center(...c));
    if (d > far) pts.unshift(near);
    return pts.filter((p, n) => !n || n === pts.length - 1 || Math.abs((pts[n + 1].x - p.x) * (p.z - pts[n - 1].z) - (pts[n + 1].z - p.z) * (p.x - pts[n - 1].x)) > 0.1).slice(d > far ? 0 : 1);
  }

  /** Escolhe alvo e caminho. Se o alvo estiver bem fechado, vão direitos à porta mais próxima. */
  private route(r: Raid) {
    if (r.booty) { r.leg = (r.leg ?? 0) + 1; r.path = this.march(r, this.game.grid.cellAt(r.border!.x, r.border!.z), false); return; }
    // Os rivais vêm pelo armazém; os castelhanos, pelo que estiver mais à mão.
    const { walls, grid, hall } = this.game, t = r.from || r.siege ? hall : this.aim(r.home ?? this.game.s.raidSpawn);
    r.targetId = t.id; r.gate = undefined; r.leg = (r.leg ?? 0) + 1;
    const way = walls.shelters(t.lot) ? walls.gateFrom(r) : null;
    if (!way) r.siege = undefined; // sem muralha fechada não há cerco: vão direitos às casas
    if (way && !r.siege) { r.gate = way.gate; r.path = this.march(r, way.out, true); return; }
    const door = way ? way.out : t.lot ? grid.lot(t.type, ...t.lot).door : cellOf(HUB);
    if (way) r.gate = way.gate;
    r.path = this.march(r, door, true);
    // Param a uns passos da porta, onde a tropa os espera; para um cerco, fora do alcance das bestas.
    let cut = way ? RAIA.siege.back : CELL * 2;
    while (r.path.length && cut > 0) {
      const q = r.path[r.path.length - 1], p = r.path[r.path.length - 2] ?? r, l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l <= cut) { r.path.pop(); cut -= l; continue; }
      q.x += ((p.x - q.x) / l) * cut; q.z += ((p.z - q.z) / l) * cut; cut = 0;
      // O caminho pode ir ao longo da muralha: recuam até terem campo livre para as tendas.
      if (way && r.path.length && this.tight(q)) cut = CELL;
    }
  }

  /** Perto de mais de uma muralha ou de uma casa para montar um acampamento. */
  private tight(p: Vec2) {
    const { walls, grid, s } = this.game, d = RAIA.siege.clear, near = (q: Vec2) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < d * d;
    return s.buildings.some(near) || [...walls.built].some(k => near(grid.center(...cellOf(k))));
  }

  private stepRaid(r: Raid, dt: number) {
    const s = this.game.s;
    if (!r.fight) {
      if (r.siege?.on) { this.stepSiege(r, dt); return; }
      if (!r.path || !this.at(r.targetId)) this.route(r);
      if (walk(r, r.path!, BALANCE.raiderSpeed * dt)) return;
      if (r.siege) {
        r.siege.on = true;
        // Quem estava à espera no campo recolhe às muralhas antes que fechem o cerco.
        if (this.game.s.orders) { this.retreat(); this.game.events.push({ kind: 'fellBack' }); }
        this.game.events.push({ kind: 'siege', strength: r.strength });
      } else this.engage(r);
      return;
    }
    const f = r.fight;
    f.t = Math.min(f.dur, f.t + dt);
    const down = Math.min(s.soldiers, Math.round(f.lost * (f.t / f.dur)) - f.fallen);
    if (down > 0) { this.game.lose(down, r.mix); f.fallen += down; }
    if (f.t < f.dur) return;
    if (f.relief) { this.lifted(r); this.game.events.push({ kind: 'siegeOver', relief: true }); return; }
    if (f.field) { this.settleField(r); return; }
    if (r.siege) { this.settleSortie(r); return; }
    this.settle(r);
    if (!r.booty) s.raids = s.raids.filter(q => q !== r);
  }

  // ---------- Saque ----------

  /** Saem da vila com o que apanharam, pelo mesmo lado por onde vieram. */
  private makeOff(r: Raid, booty: Partial<Stock>) {
    const from = r.home ?? this.game.s.raidSpawn, d = Math.hypot(from.x - r.x, from.z - r.z), k = Math.min(1, HAVOC.laden.border / Math.max(1, d)), f = r.fight!;
    this.thin(r, Math.floor(f.defence * 0.4));
    Object.assign(r, { booty, border: { x: r.x + (from.x - r.x) * k, z: r.z + (from.z - r.z) * k }, fight: undefined, path: undefined, gate: undefined, siege: undefined, breach: undefined, targetId: -1 });
    this.game.events.push({ kind: 'plundered', raidId: r.id, loot: booty });
  }
  private stepThief(r: Raid, dt: number) {
    if (!r.path) this.route(r);
    if (walk(r, r.path!, this.pace(r) * dt)) return;
    const s = this.game.s;
    s.raids = s.raids.filter(q => q !== r);
    this.game.events.push({ kind: 'lootGone', loot: r.booty! });
  }

  // ---------- Cerco ----------

  /** À espera: as bestas vão-lhes tirando homens; se faltar o pão, assaltam a porta; se aguentarmos, vão-se embora. */
  private stepSiege(r: Raid, dt: number) {
    const { s, walls, hall, events, trade } = this.game, q = r.siege!;
    if (!walls.shelters(hall.lot) || s.stock.pao < 1) { r.siege = undefined; r.path = undefined; events.push({ kind: 'storm', strength: r.strength }); return; }
    q.left -= dt * (trade.allies ? RAIA.siege.helped : 1); // Castelo de Vide aperta-os por fora
    if (s.soldiers && (q.wear += dt) >= RAIA.siege.wear) { q.wear = 0; r.strength = Math.max(1, r.strength - 1); }
    this.bombard(r, dt);
    if (!r.siege || !this.relieved(r, dt) || q.left > 0) return;
    if (q.relief) { this.breakLines(r); return; }
    this.lifted(r);
    events.push({ kind: 'siegeOver', relief: s.last?.raid === r.id });
  }
  /** Distância da Câmara a que nos cercam: à volta de toda a muralha, onde as bestas já não chegam. */
  get ring() {
    const { walls, grid, hall } = this.game;
    let far = 0;
    for (const k of walls.built) { const c = grid.center(...cellOf(k)); far = Math.max(far, Math.hypot(c.x - hall.x, c.z - hall.z)); }
    return far + RAIA.siege.back * 0.8;
  }
  /** Sítio das linhas deste lado da vila, desviado do que estiver construído; `null` se não houver. */
  spot(angle: number, r = this.ring): Vec2 | null {
    const { hall, ground } = this.game;
    for (let n = 0; n < 12; n++) {
      const a = angle + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.1, p = { x: hall.x + Math.cos(a) * r, z: hall.z + Math.sin(a) * r };
      if (ground.inBounds(p.x, p.z) && !ground.blocked?.(p.x, p.z, 12) && !this.tight(p)) return p;
    }
    return null;
  }
  /** O socorro põe-se a caminho a tempo de chegar quando o cerco acaba. Devolve true quando já não falta ninguém. */
  private relieved(r: Raid, dt: number) {
    const s = this.game.s, f = s.last?.raid === r.id ? this.game.ground.finale?.relief : undefined, q = r.siege!;
    if (!f) return true;
    if (!q.relief) {
      const h = this.game.hall, a = Math.atan2(f.dir.z, f.dir.x), ux = Math.cos(a), uz = Math.sin(a), at = this.spot(a) ?? { x: h.x + ux * this.ring, z: h.z + uz * this.ring };
      let d = f.from;
      while (d > 200 && !this.game.ground.inBounds(at.x + ux * d, at.z + uz * d)) d -= 40;
      const from = { x: at.x + ux * d, z: at.z + uz * d }, G = this.game.grid;
      q.relief = { ...from, men: f.men, at, path: this.march(from, G.cellAt(at.x + ux * CELL * 3, at.z + uz * CELL * 3), false) };
    }
    const R = q.relief;
    if (!R.go) {
      if (q.left > (lengthOf(R, R.path) / BALANCE.soldierSpeed) * (this.game.trade.allies ? RAIA.siege.helped : 1)) return false;
      R.go = true;
      this.game.events.push({ kind: 'reliefComing', men: R.men });
    }
    return !walk(R, R.path, BALANCE.soldierSpeed * dt);
  }
  /** A batalha das linhas: o socorro ataca-as por fora e a nossa tropa sai pela porta. */
  private breakLines(r: Raid) {
    const q = r.siege!, s = this.game.s;
    r.fight = { t: 0, dur: RAIA.siege.battle, win: true, lost: 0, fallen: 0, defence: q.relief!.men, relief: true };
    if (s.soldiers) q.sortie = true;
    this.game.fire(s.soldiers);
    this.game.events.push({ kind: 'reliefFight', men: q.relief!.men });
  }
  /** Quanto os nossos canhões atrapalham os deles. */
  private get cover() { return this.game.powder ? this.game.guns : 0; }
  /** Segundos até a muralha cair, ao ritmo de agora (Infinity se não houver canhões a bater-lhe). */
  get wallLeft(): number { const q = this.camp?.siege; return q?.guns ? ((1 - (q.batter ?? 0)) * RAIA.siege.batter * (1 + this.cover * 0.5)) / (q.guns / 2) : Infinity; }
  /** No século XVII o cerco traz canhões: ou os baluartes lhes respondem, ou a muralha acaba por cair. */
  private bombard(r: Raid, dt: number) {
    const g = this.game, q = r.siege!;
    if (!q.guns) return;
    q.batter = (q.batter ?? 0) + (dt * (q.guns / 2)) / (RAIA.siege.batter * (1 + this.cover * 0.5));
    if (this.cover && (q.duel = (q.duel ?? 0) + (dt * this.cover) / 2) >= RAIA.siege.duel) {
      q.duel = 0; q.guns--; g.s.stock.polvora = Math.max(0, g.s.stock.polvora - 1);
      g.events.push({ kind: 'gunLost', n: q.guns });
    }
    if (q.batter < 1 || !g.walls.breach(r)) return;
    r.siege = undefined; r.path = undefined; r.breach = true;
    g.events.push({ kind: 'breach', n: r.strength });
  }
  sortieError(): 'none' | 'men' | 'out' | null { const r = this.camp; return !r ? 'none' : this.game.s.soldiers < 1 ? 'men' : r.siege!.sortie || r.fight ? 'out' : null; }
  /** Força da tropa numa surtida: sai de surpresa, mas sem a muralha. */
  get sortieForce() { return Math.round(this.game.might(this.camp?.mix, 'field') * RAIA.siege.sortie) + this.game.trade.allies; }
  /** Hipótese de a surtida correr bem (0..1). */
  get sortieOdds() { const r = this.camp; return r ? Math.max(0, Math.min(1, (this.sortieForce / Math.max(1, r.strength) - 0.75) / 0.5)) : 0; }
  /** Abre as portas e manda a tropa toda ao acampamento. */
  sortie() { const e = this.sortieError(); if (!e) this.camp!.siege!.sortie = true; return e; }
  private clash(r: Raid) {
    const s = this.game.s, force = this.sortieForce, win = force * (0.75 + this.rng.next() * 0.5) >= r.strength;
    r.fight = { t: 0, dur: battleTime(r.strength), win, lost: this.losses(r, win), fallen: 0, defence: force };
    this.game.fire(s.soldiers);
    this.game.events.push({ kind: 'raidFight', raidId: r.id });
  }
  /** Baixas nossas numa luta: conforme a força deles, a época e a Misericórdia. */
  private losses(r: Raid, win: boolean) {
    const n = r.strength / (r.from ? 1 : POWDER.foe[this.game.era]);
    return Math.min(this.game.s.soldiers, this.game.heal(win ? Math.floor(n / 3) : Math.ceil(n / 2)));
  }
  private settleSortie(r: Raid) {
    const s = this.game.s, f = r.fight!;
    if (f.win) {
      this.lifted(r);
      for (const [k, n] of Object.entries(RAIA.siege.loot)) s.stock[k as Resource] += n;
      this.game.events.push({ kind: 'sortieWon', lost: f.fallen, get: RAIA.siege.loot });
      return;
    }
    r.strength = Math.max(1, r.strength - Math.floor(f.defence / 3));
    r.fight = undefined; r.siege!.sortie = false;
    this.game.events.push({ kind: 'sortieLost', lost: f.fallen, strength: r.strength });
  }

  /** Começa a luta: a defesa (soldados, torres, castelo, muralha) contra a força da incursão. */
  engage(r: Raid) {
    const s = this.game.s, t = this.at(r.targetId) ?? this.game.hall;
    const away = this.absent(r);
    const defence = this.game.hold(r.mix, !!r.gate, !away) + (r.from ? 0 : this.game.trade.allies) + (r.gate ? this.game.rampart : 0) + (t.type === 'camara' ? BUILDINGS.camara.defence! : 0);
    const win = defence * (0.75 + this.rng.next() * 0.5) >= r.strength;
    r.fight = { t: 0, dur: battleTime(r.strength), win, lost: away ? 0 : this.losses(r, win), fallen: 0, defence };
    if (!away) this.game.fire(s.soldiers);
    this.game.events.push({ kind: 'raidFight', raidId: r.id });
  }

  private settle(r: Raid) {
    const s = this.game.s, f = r.fight!, t = this.at(r.targetId) ?? this.game.hall;
    if (f.win && !r.gate) this.game.havoc.scorch(t, r);
    if (r.from && this.game.rivals) { if (!f.win) this.sack(r, t); this.game.rivals.settle(r); return; }
    if (f.win) { s.raidsSurvived++; if (s.last?.raid === r.id) s.last.won = true; this.game.events.push({ kind: 'raidRepelled', strength: r.strength, lost: f.fallen }); return; }
    const hit = this.sack(r, t), booty = this.game.havoc.plunder(hit, r.strength);
    this.game.events.push({ kind: 'raidWon', targetType: r.gate ? 'muralha' : t.type, lost: f.fallen, strength: r.strength, defence: Math.floor(f.defence) });
    if (amount(booty)) this.makeOff(r, booty);
  }
  /** Entraram: deitam fogo ao que lá está e caem em cima de quem não fugiu. Por uma porta arrombada, é o edifício mais perto dela que paga. */
  private sack(r: Raid, t: Building): Building {
    const { havoc, walls, grid } = this.game;
    if (r.gate) {
      const at = grid.center(...r.gate), near = this.game.s.buildings.filter(b => b.lot && !BUILDINGS[b.type].stages && !BUILDINGS[b.type].guns && walls.shelters(b.lot)).map(b => [Math.hypot(b.x - at.x, b.z - at.z), b] as const).sort((a, b) => a[0] - b[0])[0];
      this.breach(r.gate);
      t = near?.[1] ?? t;
    }
    havoc.slay(t, r.strength);
    havoc.strike(t, r, !!r.gate);
    return t;
  }

  /** Arrombaram a porta: esse troço cai e fica marcado para refazer. */
  private breach([i, j]: Cell) {
    const s = this.game.s, down = new Set([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => keyOf(i + a, j + b)).filter(k => this.game.walls.built.has(k)));
    s.walls = s.walls.filter(k => !down.has(k));
    s.wallQueue.unshift(...down); s.wallWork = 0;
    this.game.touch();
  }

  /** De onde sai a tropa: do quartel ou, enquanto não há, da Câmara. */
  private get barracks(): Cell {
    const b = this.game.s.buildings.find(q => q.type === 'quartel' && q.built >= 1);
    return b?.lot ? this.game.grid.lot(b.type, ...b.lot).door : cellOf(HUB);
  }

  private stepArmy(dt: number) {
    if (this.game.s.orders && this.game.s.soldiers < 1) this.game.s.orders = undefined;
    if (this.game.s.orders) { this.command(this.game.s.orders, dt); return; }
    const s = this.game.s, l = this.foes, foe = l.length ? l.reduce((a, b) => (this.eta(b) < this.eta(a) ? b : a)) : null;
    if (foe && s.soldiers > 0) {
      if (!s.army) { const c = this.game.grid.center(...this.barracks); s.army = { ...c, path: [], to: '' }; }
      if (!foe.path) this.route(foe);
      const out = !!foe.siege?.sortie, to = `${foe.id}.${foe.leg}${out ? '.s' : ''}`;
      if (s.army.to !== to && (!foe.fight || foe.fight.relief)) {
        s.army.to = to;
        s.army.path = this.march(s.army, out ? this.game.grid.cellAt(foe.x, foe.z) : this.post(foe), false);
      }
      if (out && s.army.path.length && Math.hypot(s.army.x - foe.x, s.army.z - foe.z) < 16) { s.army.path = []; if (!foe.fight) this.clash(foe); }
    } else if (s.army && s.army.to !== 'casa') { s.army.to = 'casa'; s.army.path = this.march(s.army, this.barracks, false); }
    if (s.army && !walk(s.army, s.army.path, BALANCE.soldierSpeed * dt) && s.army.to === 'casa') s.army = undefined;
  }

  /** Onde a tropa espera: por dentro da porta atacada, ou à porta do alvo. */
  private post(r: Raid): Cell {
    const { walls, grid } = this.game, t = this.at(r.targetId);
    if (r.gate) { const g = walls.gateFrom(grid.center(...r.gate)); if (g) return g.in; }
    return t?.lot ? grid.lot(t.type, ...t.lot).door : cellOf(HUB);
  }
}
