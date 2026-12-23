import type { Building, Finale, Game, Vec2 } from './game';
import { BALANCE, BUILDINGS, POWDER, RESOURCES, WALL, type Resource } from './data';
import { RAIA } from './castile';
import { CELL, HUB, cellOf, findPath, keyOf, type Cell } from './grid';
import type { Rng } from '../noise';

/** Uma luta a decorrer: já se sabe como acaba, e os homens vão caindo até ao fim. */
export interface Fight { t: number; dur: number; win: boolean; lost: number; fallen: number; defence: number; /** Quem os combate é o exército que nos veio socorrer. */ relief?: boolean }

/** O exército de socorro: espera ao longe, marcha contra as linhas (`path`) e rompe-as em `at`. */
export interface Relief extends Vec2 { men: number; path: Vec2[]; at: Vec2; go?: boolean }

export interface Raid {
  id: number;
  x: number; z: number;
  targetId: number;
  strength: number;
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
}

/** Tropa na rua: sai do quartel quando vem uma incursão e volta no fim. */
export interface Army { x: number; z: number; path: Vec2[]; to: string }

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

  private get threatRate() { return (BALANCE.threatPerMinute + BALANCE.threatPerWealth * Math.min(BALANCE.threatWealthMax, this.game.wealth)) * this.game.rules.pace / 60; }
  /** Segundos de paz no começo. */
  private get grace() { return BALANCE.firstRaidGrace / this.game.rules.pace; }
  /** Homens (ou canhões) que Castela traz, conforme a dificuldade. */
  private levy(n: number) { return Math.max(1, Math.round(n * this.game.rules.foe)); }
  /** A próxima incursão: segundos até lá (ao ritmo atual), a força que trará, o que vem fazer e a defesa que vai encontrar. */
  get next(): { seconds: number; strength: number; kind: 'raid' | 'siege' | 'post'; post?: string; defence: number } {
    const s = this.game.s, C = this.game.castile, f = this.finale;
    if (f && s.last) return { seconds: Math.max(0, s.last.in), strength: f.men, kind: this.game.walls.shelters(this.game.hall.lot) ? 'siege' : 'raid', defence: this.defence };
    const post = C?.barrier(), siege = !post && this.willSiege;
    return {
      seconds: Math.max(0, this.grace - s.time, s.trade.truce) + (BALANCE.raidAt - s.threat) / this.threatRate,
      strength: this.levy(this.strength + (siege ? RAIA.siege.extra : 0)),
      kind: post ? 'post' : siege ? 'siege' : 'raid', post: post?.id, defence: post ? C!.defence(post) : this.defence
    };
  }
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
    const l = this.game.s.raids;
    // Conta também a tropa de rivais que ainda vem na estrada, e quem vai contra uma atalaia.
    const far = (this.game.s.rivals?.marches ?? []).map(m => m.left + 520 / BALANCE.raiderSpeed), post = this.game.castile?.assault;
    if (post) far.push(post.seconds);
    return l.length || far.length ? Math.min(...l.map(r => this.eta(r)), ...far) : null;
  }
  /** Segundos até esta incursão chegar. */
  eta(r: Raid) { if (!r.path) this.route(r); return lengthOf(r, r.path!) / BALANCE.raiderSpeed; }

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
  get guard() { return this.game.defence + (this.game.walls.shelters(this.game.hall.lot) ? WALL.defence : 0); }
  /** Defesa contra o próximo ataque: a de sempre, mais a muralha se o alvo estiver lá dentro. */
  get defence() { return this.game.defence + this.game.trade.allies + (this.game.walls.shelters(this.target.lot) ? WALL.defence : 0); }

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
    const raid: Raid = { id: s.nextId++, x: s.raidSpawn.x, z: s.raidSpawn.z, home: { ...s.raidSpawn }, targetId: this.target.id, strength: f.men, siege: { on: false, left: f.seconds, wear: 0, guns: f.guns } };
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
    for (const r of [...s.raids]) this.stepRaid(r, dt);
    this.stepArmy(dt);
  }

  spawn() {
    const s = this.game.s, C = this.game.castile, { kind, strength } = this.next;
    if (kind === 'post' && C!.raid(strength)) { s.raidCount++; return; }
    const raid: Raid = { id: s.nextId++, x: s.raidSpawn.x, z: s.raidSpawn.z, home: { ...s.raidSpawn }, targetId: this.target.id, strength };
    if (kind === 'siege') { raid.siege = { on: false, left: RAIA.siege.seconds, wear: 0, guns: this.game.era >= 2 ? this.levy(Math.min(RAIA.siege.gunsMax, RAIA.siege.guns + Math.floor(C!.s.sieges / 2))) : 0 }; C!.s.sieges++; }
    s.raidCount++;
    s.raids.push(raid);
    this.game.events.push({ kind: kind === 'siege' ? 'siegeIncoming' : 'raidIncoming', raidId: raid.id, strength });
  }

  /** Ataque de outro jogador, vindo do lado da vila dele. */
  assault(at: Vec2, strength: number, who: Pick<Raid, 'from' | 'seat' | 'party' | 'men'>) {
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
      if (r.siege) { r.siege.on = true; this.game.events.push({ kind: 'siege', strength: r.strength }); } else this.engage(r);
      return;
    }
    const f = r.fight;
    f.t = Math.min(f.dur, f.t + dt);
    const down = Math.min(s.soldiers, Math.round(f.lost * (f.t / f.dur)) - f.fallen);
    if (down > 0) { s.soldiers -= down; f.fallen += down; }
    if (f.t < f.dur) return;
    if (f.relief) { this.lifted(r); this.game.events.push({ kind: 'siegeOver', relief: true }); return; }
    if (r.siege) { this.settleSortie(r); return; }
    this.settle(r); s.raids = s.raids.filter(q => q !== r);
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
  get sortieForce() { return Math.round(this.game.s.soldiers * RAIA.siege.sortie * this.game.arms) + this.game.trade.allies; }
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
    const defence = this.game.defence + (r.from ? 0 : this.game.trade.allies) + (r.gate ? WALL.defence : 0) + (t.type === 'camara' ? BUILDINGS.camara.defence! : 0);
    const win = defence * (0.75 + this.rng.next() * 0.5) >= r.strength;
    r.fight = { t: 0, dur: battleTime(r.strength), win, lost: this.losses(r, win), fallen: 0, defence };
    this.game.fire(s.soldiers);
    this.game.events.push({ kind: 'raidFight', raidId: r.id });
  }

  private settle(r: Raid) {
    const s = this.game.s, f = r.fight!, t = this.at(r.targetId) ?? this.game.hall;
    if (r.from && this.game.rivals) { this.game.rivals.settle(r); if (!f.win && r.gate) this.breach(r.gate); return; }
    if (f.win) { s.raidsSurvived++; if (s.last?.raid === r.id) s.last.won = true; this.game.events.push({ kind: 'raidRepelled', strength: r.strength, lost: f.fallen }); return; }
    if (r.gate) this.breach(r.gate);
    else if (t.type === 'camara') for (const k of RESOURCES) s.stock[k] = Math.floor(s.stock[k] * 0.66); // saque: perde um terço do que está guardado
    else { s.buildings = s.buildings.filter(b => b !== t); this.game.touch(); }
    this.game.events.push({ kind: 'raidWon', targetType: r.gate ? 'muralha' : t.type, lost: f.fallen, strength: r.strength, defence: Math.floor(f.defence) });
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
    const s = this.game.s, foe = s.raids.length ? s.raids.reduce((a, b) => (this.eta(b) < this.eta(a) ? b : a)) : null;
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
