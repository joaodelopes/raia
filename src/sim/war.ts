import type { Building, Finale, Game, Vec2 } from './game';
import { BALANCE, BUILDINGS, FIELD, POWDER, type Resource, type Stock } from './data';
import { RAIA } from './castile';
import { SEASONS } from './seasons';
import { marchPace, marchTime } from './march';
import { HAVOC, amount, coming } from './havoc';
import { PRESS } from './grit';
import { levyMix, type Mix } from './corps';
import { heads, inFight, type Band, type BandOrders, type Part } from './bands';
import { CELL, HUB, cellOf, findPath, keyOf, type Cell } from './grid';
import type { Rng } from '../noise';

/** Uma luta a decorrer: já se sabe como acaba, e os homens vão caindo até ao fim. */
export interface Fight { t: number; dur: number; win: boolean; lost: number; fallen: number; defence: number; /** Quem os combate é o exército que nos veio socorrer. */ relief?: boolean; /** A nossa tropa saiu-lhes ao caminho: em campo aberto, longe da defesa da vila. */ field?: boolean; /** Quem dos nossos lá está, a força que não é de ninguém (torres, muralha, aliados) e a sorte que saiu: com isto, quem chega a meio pode mudar o fim. */ parts?: Part[]; base?: number; luck?: number }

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
  /** Os batedores do guia: poucos, não fazem mal a ninguém e não entram na conta das incursões. */
  scouts?: boolean;
  /** A hoste: de tantas em tantas incursões vem uma muito maior. */
  host?: boolean;
  /** Já saquearam e vão-se embora carregados com isto, para lá da fronteira (`border`). */
  booty?: Partial<Stock>; border?: Vec2;
}

/** Tropa na rua: sai do quartel quando vem uma incursão e volta no fim. */
export interface Army { x: number; z: number; path: Vec2[]; to: string; /** Vantagem do terreno contra a incursão que avistaram. */ edge?: { raid: number; v: number } }

/** O que se ganha (ou perde) em esperar por eles num sítio. */
export interface Survey { force: number; foe: number; odds: number; /** Vantagem da altura, de -1 a 1. */ height: number; towers: number; /** Passam por aqui? */ onWay: boolean; seconds: number }
export type OrderError = 'men' | 'siege' | 'none' | 'place' | 'fight' | 'out';

/** A quantos segundos da vila aparecem os batedores do guia. */
const SCOUTS = 45;
/** Sossego entre dois ataques, no normal. */
const LULL = 90;

/** Segundos que dura uma luta com `n` homens: tempo para o jogador dar por ela e lá chegar com a câmara. */
export const battleTime = (n: number) => Math.min(40, 16 + n * 0.8);

/** Quantos castelhanos ainda estão de pé. */
export const standing = (r: Raid) => (r.fight ? Math.max(r.fight.win ? 0 : 1, Math.ceil(r.strength * (1 - (r.fight.t / r.fight.dur) * (r.fight.win && !r.fight.relief ? 1 : 0.45)))) : r.strength);

/** Para que lado pende uma luta (0 = eles, 1 = nós): começa pela força de cada um e vai-se decidindo. */
export const lean = (ours: number, theirs: number, win: boolean, k: number) => { const a = ours * (win ? 1 : 1 - 0.85 * k), b = theirs * (win ? 1 - 0.95 * k : 1 - 0.3 * k); return a / Math.max(0.01, a + b); };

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

  private get threatRate() { return (BALANCE.threatPerMinute + BALANCE.threatPerWealth * Math.min(BALANCE.threatWealthMax, this.game.wealth)) * this.game.rules.pace * (this.game.grit.on ? this.game.rules.tempo : 1) * SEASONS[this.game.season.index].threat * this.game.charters.times('threat') / 60; }
  /** Atrasa a próxima incursão estes segundos (ou adianta-a). */
  delay(seconds: number) { this.game.s.threat = Math.min(BALANCE.raidAt * 0.92, this.game.s.threat - seconds * this.threatRate); }
  /** Sossego (s) entre um exército despachado e o seguinte se pôr a caminho: é quando se constrói. */
  private get lull() { return this.game.grit.on ? LULL / this.game.rules.pace : 0; }
  private was = false;
  /** Segundos de paz no começo. */
  private get grace() { return (BALANCE.firstRaidGrace / this.game.rules.pace) * (this.game.grit.on ? this.game.rules.rest : 1); }
  /** Homens a mais que Castela já junta, por a partida ir adiantada. Cada vila que lhe tomamos são menos. */
  get swell() {
    if (!this.game.grit.on) return 0;
    const m = this.game.s.time / 60, { from, to, k } = PRESS.mid, C = this.game.castile, left = C ? 1 - C.conquered.length / C.sites.villages.length : 1;
    return (Math.max(0, m - PRESS.from) + Math.max(0, Math.min(m, to) - from) * k) * this.game.rules.rise * left;
  }
  /** A próxima é a hoste? */
  get host() { return this.game.grit.on && this.game.s.raidCount % PRESS.host.every === PRESS.host.every - 1; }
  /** Homens (ou canhões) que Castela traz, conforme a dificuldade. */
  private levy(n: number) { return Math.max(1, Math.round(n * this.game.rules.foe)); }
  /** A próxima incursão: segundos até lá (ao ritmo atual), a força que trará, o que vem fazer e a defesa que vai encontrar. */
  get next(): { seconds: number; strength: number; kind: 'raid' | 'siege' | 'post'; post?: string; defence: number; mix: Mix; host?: boolean } {
    const s = this.game.s, C = this.game.castile, f = this.finale;
    if (this.over) return { seconds: Infinity, strength: 0, kind: 'raid', defence: this.defence, mix: this.omen };
    if (f && s.last) return { seconds: Math.max(0, s.last.in), strength: f.men, kind: this.game.walls.shelters(this.game.hall.lot) ? 'siege' : 'raid', defence: this.defence, mix: this.omen };
    const host = this.host, post = host ? undefined : C?.barrier(), siege = !post && this.willSiege, more = this.swell, part = post && this.game.grit.on ? PRESS.post : 1;
    return {
      seconds: Math.max(Math.max(0, this.grace - s.time, s.trade.truce) + (BALANCE.raidAt - s.threat) / this.threatRate, this.busy ? (this.arrives ?? 0) + this.lull : 0),
      strength: this.levy((this.strength + (siege ? RAIA.siege.extra : 0) + more) * part * (host ? PRESS.host.k : 1)), host,
      kind: post ? 'post' : siege ? 'siege' : 'raid', post: post?.id, defence: post ? C!.defence(post) : this.defence, mix: this.omen
    };
  }
  /** Anda por cá um exército de Castela (os que se vão embora com o saque já não contam). */
  private get busy() { return !!this.game.castile?.assault || this.game.s.raids.some(r => !r.from && !r.booty); }
  /** Já não há quem nos ataque: as vilas de Castela são todas nossas. */
  get over() { return !!this.game.castile?.s.over; }
  /** O próximo exército, já na estrada: sai da vila dele a tempo de chegar ao sítio do alarme quando a incursão começa. */
  get column(): { x: number; z: number; to: Vec2; from: string; seconds: number; men: number; mix: Mix; host?: boolean } | null {
    const C = this.game.castile;
    if (!C || this.over) return null;
    const n = this.next, v = C.source, to = n.post ? C.sight(n.post) : this.game.s.raidSpawn, d = Math.hypot(v.x - to.x, v.z - to.z), k = (n.seconds * RAIA.road) / Math.max(1, d);
    return k < 1 ? { x: to.x + (v.x - to.x) * k, z: to.z + (v.z - to.z) * k, to, from: v.id, seconds: n.seconds, men: n.strength, mix: n.mix, host: n.host } : null;
  }
  /** De que gente será a próxima incursão: os espias sabem-no de antemão. */
  get omen(): Mix { const s = this.game.s; return levyMix(s.salt ?? 0, s.raidCount, !!this.finale || ((this.host || !this.game.castile?.barrier()) && this.willSiege)); }
  private get strength() { return this.game.castile?.strength() ?? BALANCE.raidBase + BALANCE.raidGrowth * this.game.s.raidCount; }
  /** Com a vila bem fechada não vale a pena vir às casas: cercam-na, vez sim, vez não. */
  private get willSiege() {
    const { s, castile: C, walls, hall } = this.game;
    return !!C && s.raidCount >= RAIA.siege.from && walls.shelters(hall.lot) && !!walls.wayIn(s.raidSpawn) && (!C.s.sieges || s.raidCount % 2 === 0);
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
  eta(r: Raid) { if (!r.path) this.route(r); const left = lengthOf(r, r.path!); return r.from || r.booty ? left / this.pace(r) : marchTime(BALANCE.raiderSpeed, left); }
  /** A que velocidade (m/s) anda agora esta gente: os de Castela vêm depressa pela estrada e abrandam ao pé da vila ou de tropa nossa; quem vai carregado vai devagar. */
  pace(r: Raid) {
    if (r.booty) return BALANCE.raiderSpeed * HAVOC.laden.pace;
    if (r.from || !r.path || this.game.bands.list.some(b => Math.hypot(b.x - r.x, b.z - r.z) < FIELD.reach * 2.5)) return BALANCE.raiderSpeed;
    return marchPace(BALANCE.raiderSpeed, lengthOf(r, r.path));
  }
  /** As incursões que ainda vêm para nos fazer mal. */
  get foes(): Raid[] { return this.game.s.raids.filter(coming); }
  /** As que se vão embora com o que é nosso. */
  get thieves(): Raid[] { return this.game.s.raids.filter(r => r.booty); }
  /** O que estes homens valem em campo aberto: carregados, muito menos. */
  force(r: Raid) { return r.booty ? Math.max(1, Math.round(r.strength * HAVOC.laden.force)) : r.strength; }

  // ---------- Ordens à tropa ----------

  /** A luta em que está esta tropa (0 = a guarnição). */
  fighting(id: number): Raid | undefined { return this.game.s.raids.find(r => !r.fight?.relief && inFight(r, id)); }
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
  fieldForce(at: Vec2, edge: number, still: boolean, rival = false, foe?: Mix, id = 0, men?: Mix) { return this.punch(id, edge, still, foe, men) + this.around(at, rival); }
  /** O que conta em campo aberto sem ser a tropa: as torres ali perto e os aliados. */
  private around(at: Vec2, rival: boolean) { return this.cover2(at) + (rival ? 0 : this.game.trade.allies); }
  /** O que estes homens valem ali: a guarnição, uma companhia, ou só estes (`men`). */
  private punch(id: number, edge: number, still: boolean, foe?: Mix, men?: Mix) {
    const g = this.game, b = id ? g.bands.of(id) : undefined;
    return Math.round((men ? g.bands.might(men, foe) : b ? g.bands.might(b.men, foe) : g.might(foe, 'field')) * (1 + edge + (still ? FIELD.still : 0)));
  }
  /** Hipótese de esta força vencer aquela (a sorte vale até um quarto, para cima ou para baixo). */
  chance(force: number, foe: number) { return force <= 0 ? 0 : Math.max(0, Math.min(1, (1.25 - foe / force) / 0.5)); }
  /** O que acontece se a tropa (ou só estes homens) esperar neste sítio. */
  survey(at: Vec2, id = 0, men?: Mix): Survey {
    const f = this.foresee(), s = this.game.s, near = this.foes.find(r => !r.fight && !r.siege?.on), foe = near?.strength ?? this.next.strength;
    let first: Vec2 | null = null;
    // O primeiro ponto do caminho deles à distância a que a tropa lhes sai.
    for (let k = 1; f && k < f.path.length && !first; k++) {
      const a = f.path[k - 1], b = f.path[k], l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(l / 12));
      for (let i = 0; i <= n && !first; i++) { const p = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }; if (Math.hypot(p.x - at.x, p.z - at.z) < FIELD.reach) first = p; }
    }
    const edge = first ? this.rise(at, first) : 0, force = this.fieldForce(at, edge, true, !!near?.from, near ? near.mix : this.omen, id, men), from = this.where(id);
    return { force, foe, odds: this.chance(force, foe), height: edge > 0 ? edge / FIELD.high : -edge / FIELD.low, towers: this.cover2(at), onWay: !!first, seconds: Math.hypot(at.x - from.x, at.z - from.z) / this.speed(id) };
  }
  /** Onde está esta tropa (em casa, à porta do quartel). */
  where(id: number): Vec2 { return (id ? this.game.bands.of(id) : this.game.s.army) ?? this.gate; }
  /** A porta por onde a tropa sai. */
  get gate(): Vec2 { return this.game.grid.center(...this.barracks); }
  private speed(id: number) { const b = id ? this.game.bands.of(id) : undefined; return b ? this.game.bands.speed(b) : BALANCE.soldierSpeed; }
  /** Quem esta tropa vai procurar se sair daqui agora: os que se apontaram (`raid`) ou os que estiverem mais perto. A quem já luta com outros dos nossos, vai-se ajudar. */
  private quarry(at: Vec2, id = 0, raid?: number): Raid | undefined {
    const l = this.game.s.raids.filter(r => !r.fight?.relief && !inFight(r, id)), aimed = l.find(r => r.id === raid);
    if (aimed) return aimed;
    const near = (q: Raid[]) => q.map(r => [Math.hypot(r.x - at.x, r.z - at.z), r] as const).sort((a, b) => a[0] - b[0])[0]?.[1];
    // Um acampamento de cerco só se ataca por fora se não houver mais ninguém a quem ir; a guarnição faz para isso uma surtida.
    return near(l.filter(r => !r.siege?.on)) ?? (id ? near(l) : undefined);
  }
  /** Hipótese de vencer indo já ao encontro deles, com quem está em casa. */
  get advance(): Survey | null { return this.assess(0); }
  assess(id: number, raid?: number, men?: Mix): Survey | null {
    const s = this.game.s, at = id ? this.where(id) : s.army ?? this.game.hall, r = this.quarry(at, id, raid);
    if (!r) return null;
    const edge = this.rise(at, r), force = this.fieldForce(r, edge, false, !!r.from, r.mix, id, men) + (r.fight ? r.fight.defence - this.around(r, !!r.from) : 0), foe = this.force(r);
    return { force, foe, odds: this.chance(force, foe), height: edge / FIELD.high, towers: this.cover2(r), onWay: true, seconds: Math.hypot(at.x - r.x, at.z - r.z) / (r.fight ? this.speed(id) : r.booty ? Math.max(1, this.speed(id) - this.pace(r)) : this.speed(id) + BALANCE.raiderSpeed) };
  }

  /** Não há onde a tropa se pôr aqui? */
  barred(at: Vec2): boolean {
    const { ground, streets, grid } = this.game;
    return !ground.inBounds(at.x, at.z) || this.game.ownerAt(at.x, at.z) !== null || (!streets.has(keyOf(...grid.cellAt(at.x, at.z))) && !!ground.blocked?.(at.x, at.z, 3)) || !!ground.castle?.(at.x, at.z);
  }
  /** A tropa anda lá fora numa surtida, e ainda se pode chamar para dentro. */
  get sallying() { const c = this.camp; return !!c?.siege!.sortie && !c.fight?.relief; }
  /** De volta à vila. A meio da luta perde-se mais um homem, mas os outros salvam-se; eles ficam com menos os que já caíram. */
  retreat() {
    const s = this.game.s, r = this.sallying ? this.camp! : undefined;
    if (!r) return;
    if (s.army) s.army.to = '';
    r.siege!.sortie = false;
    const f = r.fight;
    if (!f || !inFight(r, 0)) return;
    const lost = Math.max(0, Math.min(s.soldiers, f.fallen + 1) - f.fallen);
    this.game.lose(lost, r.mix);
    this.leave(r, 0, lost);
  }
  /** Uma companhia larga a luta em que está. */
  quit(id: number) { const r = this.fighting(id), b = this.game.bands.of(id); if (r && b) { this.game.bands.fall(b, r.mix); this.leave(r, id, 1); } }
  /** Esta tropa sai da luta: se não ficar lá mais ninguém dos nossos, acabou; se ficar, seguem com menos força. */
  private leave(r: Raid, id: number, lost: number) {
    const f = r.fight!;
    f.parts = f.parts?.filter(p => p.id !== id);
    if (f.parts?.length || !(f.field || r.siege)) { f.fallen += lost; this.weigh(r); return; }
    this.thin(r, Math.floor((f.defence / 3) * (f.t / f.dur)));
    r.fight = undefined;
    if (!r.siege?.on) r.path = undefined;
    this.game.events.push({ kind: 'retreat', lost: f.fallen + lost, strength: r.strength });
  }
  /** Mudou quem está na luta: com a mesma sorte, vê-se outra vez quem a ganha. */
  private weigh(r: Raid) {
    const f = r.fight!;
    if (!f.parts || f.luck === undefined) return;
    f.defence = (f.base ?? 0) + f.parts.reduce((n, p) => n + p.force, 0);
    f.win = f.defence * f.luck >= this.force(r);
    f.lost = Math.max(f.fallen, this.losses(r, f.win, f.parts));
  }
  /** Chega mais gente nossa a uma luta que já começou. */
  private join(r: Raid, id: number, force: number) {
    const f = r.fight!;
    (f.parts ??= [{ id: 0, force: f.defence }]).push({ id, force });
    this.weigh(r);
    f.t = Math.min(f.t, f.dur * 0.8);
    this.game.events.push({ kind: 'joined', raidId: r.id, win: f.win });
  }
  /** Quantos dos nossos ainda estão de pé nesta luta. */
  engaged(parts: Part[] | undefined) { const { s, bands } = this.game; return (parts ?? [{ id: 0, force: 0 }]).reduce((n, p) => { const b = p.id ? bands.of(p.id) : undefined; return n + (b ? heads(b.men) : p.id ? 0 : s.soldiers); }, 0); }
  /** Cai um dos nossos: da tropa que lá tiver mais gente. */
  private casualty(r: Raid) {
    const { s, bands } = this.game, l = (r.fight!.parts ?? [{ id: 0, force: 0 }]).map(p => ({ b: p.id ? bands.of(p.id) : undefined, id: p.id })).filter(q => !q.id || q.b);
    const n = (q: typeof l[0]) => (q.b ? heads(q.b.men) : s.soldiers), who = l.length ? l.reduce((a, b) => (n(b) > n(a) ? b : a)) : undefined;
    if (!who || n(who) < 1) return;
    if (who.b) { bands.fall(who.b, r.mix); if (!bands.of(who.id)) r.fight!.parts = r.fight!.parts!.filter(p => p.id !== who.id); } else this.game.lose(1, r.mix);
  }
  /** Baixas deles numa luta que não ganhámos. */
  private thin(r: Raid, n: number) {
    const was = r.strength;
    r.strength = Math.max(1, was - n);
    if (r.men) r.men = Math.max(1, Math.round((r.men * r.strength) / was));
  }
  /** Uma companhia segue as ordens que tem: vai para o sítio (ou atrás deles) e luta com quem lhe chegar perto. */
  drive(a: Band, o: BandOrders, dt: number) {
    const g = this.game, { id } = a;
    if (this.fighting(id)) return;
    const near = this.quarry(a, id, o.mode === 'attack' ? o.raid : undefined), open = near && { r: near, d: Math.hypot(near.x - a.x, near.z - a.z) };
    const post = o.mode === 'hold' ? `sitio.${o.x.toFixed(0)}.${o.z.toFixed(0)}` : '', foe = open?.r;
    // À vista deles: conta a altura a que cada um está agora.
    if (open && open.d < FIELD.reach && a.edge?.raid !== foe!.id) a.edge = { raid: foe!.id, v: this.rise(o.mode === 'hold' ? o : a, foe!) };
    const home = o.mode === 'hold' ? Math.hypot(a.x - o.x, a.z - o.z) : 0, seen = o.mode === 'attack' || (!!foe && !foe.siege?.on && Math.hypot(foe.x - o.x, foe.z - o.z) < FIELD.reach);
    if (open && open.d < FIELD.contact && (seen || !foe!.siege?.on) && g.walls.clear(a, foe!)) {
      const force = this.punch(id, a.edge?.v ?? 0, home < FIELD.reach && o.mode === 'hold', foe!.mix);
      a.path = []; a.to = 'luta';
      if (foe!.fight) { this.join(foe!, id, force); return; }
      this.begin(foe!, [{ id, force }], this.around(a, !!foe!.from), { field: true });
      return;
    }
    if (foe && seen) {
      // Vão direitos a eles; de longe, pelo caminho que der.
      const to = `atras.${foe.id}.${foe.x.toFixed(0).slice(0, -1)}.${foe.z.toFixed(0).slice(0, -1)}`;
      if (open.d < FIELD.reach && g.walls.clear(a, foe)) { a.to = 'perto'; a.path = [{ x: foe.x, z: foe.z }]; }
      else if (a.to !== to && (a.to.split('.')[1] !== String(foe.id) || !a.path.length || Math.hypot(a.path[a.path.length - 1].x - foe.x, a.path[a.path.length - 1].z - foe.z) > 45)) { a.to = to; a.path = this.march(a, g.grid.cellAt(foe.x, foe.z), false); }
    } else if (o.mode === 'attack') { this.free(id); return; } // já não há ninguém para atacar
    else if (a.to !== post) { a.to = post; a.path = [...this.march(a, g.grid.cellAt(o.x, o.z), false), { x: o.x, z: o.z }]; }
    walk(a, a.path, this.speed(id) * dt);
  }
  /** Fica sem ordens: volta para casa. */
  private free(id: number) { const b = this.game.bands.of(id); if (b) { b.orders = undefined; b.to = ''; } }
  /** Começa uma luta: a força de cada um dos nossos, mais a que não é de ninguém, e a sorte. */
  private begin(r: Raid, parts: Part[], base: number, more: Partial<Fight> = {}) {
    const defence = base + parts.reduce((n, p) => n + p.force, 0), luck = 0.75 + this.rng.next() * 0.5, win = defence * luck >= this.force(r);
    r.fight = { t: 0, dur: battleTime(r.strength), win, lost: this.losses(r, win, parts), fallen: 0, defence, parts, base, luck, ...more };
    this.game.events.push({ kind: 'raidFight', raidId: r.id });
  }
  private settleField(r: Raid) {
    const s = this.game.s, f = r.fight!;
    if (f.win) {
      if (r.from && this.game.rivals) { this.game.rivals.settle(r); s.raids = s.raids.filter(q => q !== r); return; }
      const get: Partial<Record<Resource, number>> = { moeda: Math.ceil(r.strength / 3), madeira: Math.ceil(r.strength / 3) };
      for (const [k, n] of Object.entries(get)) s.stock[k as Resource] += n;
      this.game.havoc.recover(r);
      if (r.siege) this.lifted(r); else { if (!r.scouts) s.raidsSurvived++; s.raids = s.raids.filter(q => q !== r); if (s.last?.raid === r.id) s.last.won = true; }
      this.game.events.push({ kind: 'fieldWon', lost: f.fallen, get });
      return;
    }
    // Fogem para a vila, e eles seguem caminho com menos gente.
    this.thin(r, Math.floor(f.defence / 3));
    r.fight = undefined; if (!r.siege?.on) r.path = undefined;
    for (const p of f.parts ?? [{ id: 0 }]) this.free(p.id);
    this.game.events.push({ kind: 'fieldLost', lost: f.fallen, strength: r.strength });
  }

  /** Quem vai ser atacado a seguir. */
  get target(): Building { return this.aim(this.game.s.raidSpawn); }
  /** O edifício mais perto de onde eles vêm, primeiro os que estão fora das muralhas. */
  private aim(from: Vec2): Building {
    const { s, walls, hall } = this.game;
    let out = hall, best = Infinity;
    for (const b of s.buildings) {
      if (BUILDINGS[b.type].stages || BUILDINGS[b.type].guns || b.waits) continue; // ninguém deita abaixo um castelo à paulada, nem uma obra por começar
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
    return f && !this.over && g.goals[g.s.goal]?.finale && !g.s.last?.won ? { ...f, men: this.levy(f.men), guns: f.guns && this.levy(f.guns) } : undefined;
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
    else if (!this.over && s.time >= this.grace && !(s.trade.truce > 0) && !this.besieged) {
      // Um exército de cada vez: o seguinte só parte quando este estiver despachado.
      s.threat = Math.min(BALANCE.raidAt, s.threat + dt * this.threatRate);
      if (s.threat >= BALANCE.raidAt && !this.busy) { s.threat = 0; this.spawn(); }
    }
    if (this.seen !== this.game.walls.version) { // a muralha mudou: quem ainda vem a caminho procura outra entrada
      this.seen = this.game.walls.version;
      for (const r of s.raids) if (!r.fight && !r.siege?.on) r.path = undefined;
    }
    for (const r of [...s.raids]) if (r.booty && !r.fight) this.stepThief(r, dt); else this.stepRaid(r, dt);
    this.stepArmy(dt);
    this.game.bands.step(dt);
    const { busy } = this;
    if (this.was && !busy) s.threat = Math.min(s.threat, BALANCE.raidAt - this.lull * this.threatRate);
    this.was = busy;
  }

  spawn() {
    const s = this.game.s, C = this.game.castile, { kind, strength, mix, host } = this.next;
    if (kind === 'post' && C!.raid(strength)) { s.raidCount++; return; }
    const raid: Raid = { id: s.nextId++, x: s.raidSpawn.x, z: s.raidSpawn.z, home: { ...s.raidSpawn }, targetId: this.target.id, strength, mix, ...(host ? { host } : {}) };
    if (kind === 'siege') { raid.siege = { on: false, left: RAIA.siege.seconds, wear: 0, guns: this.game.era >= 2 ? this.levy(Math.min(RAIA.siege.gunsMax, RAIA.siege.guns + Math.floor(C!.s.sieges / 2))) : 0 }; C!.s.sieges++; }
    s.raidCount++;
    s.raids.push(raid);
    this.game.events.push({ kind: kind === 'siege' ? 'siegeIncoming' : 'raidIncoming', raidId: raid.id, strength });
  }

  /**
   * O primeiro ataque de quem está a aprender: uns poucos batedores, que a vila vence mesmo com azar, já perto para não se
   * esperar muito. As incursões a sério continuam na altura delas, como se estes não tivessem vindo.
   */
  scouts(): Raid {
    const s = this.game.s, men = Math.max(1, Math.min(BALANCE.raidBase, Math.floor(this.defence * 0.75)));
    const r: Raid = { id: s.nextId++, x: s.raidSpawn.x, z: s.raidSpawn.z, home: { ...s.raidSpawn }, targetId: this.target.id, strength: men, mix: { lanca: 1, besta: 0, cavalo: 0 }, scouts: true };
    this.route(r);
    walk(r, r.path!, Math.max(0, lengthOf(r, r.path!) - SCOUTS * BALANCE.raiderSpeed));
    s.raids.push(r);
    this.game.events.push({ kind: 'raidIncoming', raidId: r.id, strength: men });
    return r;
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
  /** Por onde se vai a pé de um ponto ao outro sem atravessar a muralha. */
  walkway(from: Vec2, to: Vec2, foe: boolean): Vec2[] { return this.march(from, this.game.grid.cellAt(to.x, to.z), foe); }
  walk = walk;

  private at(id: number) { return this.game.s.buildings.find(b => b.id === id); }

  /**
   * Caminho a pé entre dois pontos, à volta do que está construído: a muralha só se atravessa pelas portas, e a direito.
   * `foe`: as portas estão fechadas para ele.
   */
  private march(from: Vec2, to: Cell, foe: boolean): Vec2[] {
    const { grid: G, walls, ground, streets } = this.game, cerca = this.game.count('castelo') >= 2, wide = walls.span(to);
    const end = G.center(...to), d = Math.hypot(end.x - from.x, end.z - from.z), far = Math.max(60, wide * 1.42 + 12) * CELL;
    // De longe vem a direito; só ao pé da vila é que escolhe por onde passar.
    const near = d > far ? { x: end.x + ((from.x - end.x) / d) * far, z: end.z + ((from.z - end.z) / d) * far } : from;
    const find = (stone: number) => findPath(G.cellAt(near.x, near.z), to, {
      cost: (i, j) => {
        const k = keyOf(i, j), c = G.center(i, j);
        if (this.game.ownerAt(c.x, c.z) !== null || (cerca && ground.castle?.(c.x, c.z))) return Infinity;
        if (walls.built.has(k) && (foe || !streets.has(k))) return stone;
        return streets.has(k) ? 0.6 : 1;
      },
      hard: (i, j) => walls.built.has(keyOf(i, j)),
      axis: (i, j) => (foe ? 0 : walls.through(keyOf(i, j))),
      height: (i, j) => { const c = G.center(i, j); return ground.height?.(c.x, c.z) ?? 0; },
      turn: 0.4, margin: Math.max(30, wide + 6), min: 0.85, diagonal: true
    });
    // Fechado por todos os lados? Então salta-se o muro no sítio que der menos volta.
    const path = find(Infinity) ?? (walls.built.size ? find(40) : null);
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
    const way = walls.shelters(t.lot) ? walls.wayIn(r) : null;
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
      if (walk(r, r.path!, this.pace(r) * dt)) return;
      if (r.siege) {
        r.siege.on = true;
        this.game.events.push({ kind: 'siege', strength: r.strength });
      } else this.engage(r);
      return;
    }
    const f = r.fight;
    f.t = Math.min(f.dur, f.t + dt);
    const down = Math.min(this.engaged(f.parts), Math.round(f.lost * (f.t / f.dur)) - f.fallen);
    for (let n = 0; n < down; n++) { this.casualty(r); f.fallen++; }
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
    // Antes de desistirem tentam a porta, a não ser que já não tenham gente para isso. O grande cerco de um capítulo acaba à maneira dele.
    if (this.storms(r)) { r.siege = undefined; r.path = undefined; events.push({ kind: 'storm', strength: r.strength }); return; }
    if (q.relief) { this.breakLines(r); return; }
    this.lifted(r);
    events.push({ kind: 'siegeOver', relief: s.last?.raid === r.id });
  }
  /** Este cerco acaba num assalto à porta? */
  storms(r: Raid) { return this.game.s.last?.raid !== r.id && r.strength >= this.defence * RAIA.siege.dare; }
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
    r.fight = { t: 0, dur: RAIA.siege.battle, win: true, lost: 0, fallen: 0, defence: q.relief!.men, relief: true, parts: [] };
    if (s.soldiers) q.sortie = true;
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
      q.duel = 0; q.guns--;
      g.events.push({ kind: 'gunLost', n: q.guns });
    }
    if (q.batter < 1 || !g.walls.breach(r)) return;
    r.siege = undefined; r.path = undefined; r.breach = true;
    g.events.push({ kind: 'breach', n: r.strength });
  }
  sortieError(): 'none' | 'men' | 'out' | null { const r = this.camp; return !r ? 'none' : this.game.s.soldiers < 1 ? 'men' : r.siege!.sortie || (r.fight && !r.fight.field) ? 'out' : null; }
  /** Força da tropa numa surtida: sai de surpresa, mas sem a muralha. */
  get sortieForce() { return Math.round(this.game.might(this.camp?.mix, 'field') * RAIA.siege.sortie) + this.game.trade.allies; }
  /** Hipótese de a surtida correr bem (0..1). */
  get sortieOdds() { const r = this.camp; return r ? Math.max(0, Math.min(1, (this.sortieForce / Math.max(1, r.strength) - 0.75) / 0.5)) : 0; }
  /** Abre as portas e manda a tropa toda ao acampamento. */
  sortie() { const e = this.sortieError(); if (!e) this.camp!.siege!.sortie = true; return e; }
  private clash(r: Raid) {
    const { allies } = this.game.trade, force = this.sortieForce - allies;
    // Uma companhia já lá anda por fora? Junta-se a ela.
    if (r.fight) this.join(r, 0, force); else this.begin(r, [{ id: 0, force }], allies);
  }
  /** Baixas nossas numa luta: conforme a força deles, a época e a Misericórdia. */
  private losses(r: Raid, win: boolean, parts?: Part[]) {
    const n = r.strength / (r.from ? 1 : POWDER.foe[this.game.era]);
    if (r.scouts && win) return 0;
    return Math.min((r.fight?.fallen ?? 0) + this.engaged(parts), this.game.heal(win ? Math.floor(n / 3) : Math.ceil(n / 2)));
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
    const t = this.at(r.targetId) ?? this.game.hall, force = Math.round(this.game.might(r.mix, r.gate ? 'wall' : undefined));
    const base = this.game.hold(r.mix, !!r.gate, false) + (r.from ? 0 : this.game.trade.allies) + (r.gate ? this.game.rampart : 0) + (t.type === 'camara' ? BUILDINGS.camara.defence! : 0);
    this.begin(r, [{ id: 0, force }], base);
  }

  private settle(r: Raid) {
    const s = this.game.s, f = r.fight!, t = this.at(r.targetId) ?? this.game.hall;
    if (f.win && !r.gate && !r.scouts) this.game.havoc.scorch(t, r);
    if (r.from && this.game.rivals) { if (!f.win) this.sack(r, t); this.game.rivals.settle(r); return; }
    if (f.win) { if (!r.scouts) s.raidsSurvived++; this.game.grit.won(); if (s.last?.raid === r.id) s.last.won = true; this.game.events.push({ kind: 'raidRepelled', strength: r.strength, lost: f.fallen }); return; }
    const hit = this.sack(r, t), booty = this.game.havoc.plunder(hit, r.strength);
    if (!r.from) s.threat = Math.min(s.threat, -PRESS.rest * BALANCE.raidAt); // com a barriga cheia, demoram mais a voltar
    this.game.events.push({ kind: 'raidWon', targetType: r.gate ? 'muralha' : t.type, lost: f.fallen, strength: r.strength, defence: Math.floor(f.defence) });
    this.game.grit.hit(r, f.defence);
    if (amount(booty)) this.makeOff(r, booty);
  }
  /** Entraram: deitam fogo ao que lá está e caem em cima de quem não fugiu. Por uma porta arrombada, é o edifício mais perto dela que paga. */
  private sack(r: Raid, t: Building): Building {
    const { havoc, walls, grid } = this.game;
    if (r.gate) {
      const at = grid.center(...r.gate), near = this.game.s.buildings.filter(b => b.lot && !b.waits && !BUILDINGS[b.type].stages && !BUILDINGS[b.type].guns && walls.shelters(b.lot)).map(b => [Math.hypot(b.x - at.x, b.z - at.z), b] as const).sort((a, b) => a[0] - b[0])[0];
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

  /** De onde sai a tropa: do quartel (ou de onde se treine outra) e, enquanto não há, da Câmara. */
  private get barracks(): Cell {
    const b = this.game.camps('lanca')[0] ?? this.game.camps()[0];
    return b?.lot ? this.game.grid.lot(b.type, ...b.lot).door : cellOf(HUB);
  }

  private stepArmy(dt: number) {
    const s = this.game.s, l = this.foes, foe = l.length ? l.reduce((a, b) => (this.eta(b) < this.eta(a) ? b : a)) : null;
    if (foe && s.soldiers > 0) {
      if (!s.army) { const c = this.game.grid.center(...this.barracks); s.army = { ...c, path: [], to: '' }; }
      if (!foe.path) this.route(foe);
      const out = !!foe.siege?.sortie, to = `${foe.id}.${foe.leg}${out ? '.s' : ''}`;
      if (s.army.to !== to && (!foe.fight || foe.fight.relief)) {
        s.army.to = to;
        s.army.path = this.march(s.army, out ? this.game.grid.cellAt(foe.x, foe.z) : this.post(foe), false);
      }
      if (out && s.army.path.length && Math.hypot(s.army.x - foe.x, s.army.z - foe.z) < 16) { s.army.path = []; if (!inFight(foe, 0)) this.clash(foe); }
    } else if (s.army && s.army.to !== 'casa') { s.army.to = 'casa'; s.army.path = this.march(s.army, this.barracks, false); }
    if (s.army && !walk(s.army, s.army.path, BALANCE.soldierSpeed * dt) && s.army.to === 'casa') s.army = undefined;
  }

  /** Onde a tropa espera: por dentro da porta atacada, ou à porta do alvo. */
  private post(r: Raid): Cell {
    const { walls, grid } = this.game, t = this.at(r.targetId);
    if (r.gate) { const g = walls.wayIn(grid.center(...r.gate)); if (g) return g.in; }
    return t?.lot ? grid.lot(t.type, ...t.lot).door : cellOf(HUB);
  }
}
