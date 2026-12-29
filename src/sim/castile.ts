import { BALANCE, POWDER, type Stock } from './data';
import type { Game, Vec2 } from './game';
import type { Rng } from '../noise';
import { battleTime } from './war';
import { ROAD, marchPace, marchTime } from './march';

/** Tudo o que é afinação de Castela e das atalaias da raia. */
export const RAIA = {
  growEvery: 480, sizeMax: 8,          // segundos que uma vila leva a crescer um degrau, e o maior tamanho
  firstMove: 900, moveEvery: 420,      // quando Castela ocupa a primeira atalaia livre, e de quanto em quanto tempo tenta outra
  watchEvery: 300,                     // segundos para chegar mais um homem a cada atalaia deles
  tower: 6, fort: 12,                  // o que a torre soma à guarnição, e um forte em estrela
  cost: { madeira: 3, pedra: 5 } as Partial<Stock>, raise: 30, // levantar a torre numa atalaia livre: materiais e segundos
  pace: 9,                             // m/s da nossa tropa em viagem, sem carga
  men: 8, stay: 2, leave: 4,           // homens que cabem numa torre nossa; quantos ficam numa vila que tomámos, e numa torre que eles tomem (os outros voltam)
  halt: 60,                            // segundos que a tropa que tomou uma vila espera por ordens, antes de voltar para casa
  force: 1.3,                          // quem ataca escolhe os melhores: 10 homens valem 13
  toll: 25,                            // segundos por cada moeda de portagem
  reach: 500,                          // território (m) à volta de cada torre
  appear: 700, stand: 15,              // a que distância (m) de uma torre se dá o alarme, e onde param à volta dela
  road: 11,                            // m/s a que um exército vem pela estrada, da vila dele até se dar o alarme
  siege: { from: 2, extra: 3, seconds: 150, dare: 0.7, helped: 1.6, wear: 45, back: 105, clear: 55, battle: 26, sortie: 1.2, loot: { pao: 12, moeda: 15 } as Partial<Stock>,
    guns: 2, gunsMax: 5, batter: 280, duel: 55 }, // canhões que trazem no século XVII, segundos que dois levam a abrir uma brecha, e a cada quantos lhes calamos um
  town: { fear: 3, /* homens que fogem de cada uma das outras vilas quando lhes tomamos uma */ wall: 4, high: 2, gun: 5, reach: 700, toll: 9 } // tomar uma vila deles: muralha (e a das grandes), quanto vale um canhão nosso, terra e portagem
};

/**
 * Os três caminhos que vêm de Castela: em cada um há uma vila e, à vista da nossa, uma torre que o guarda.
 * `fort`: em vez de uma torre, um forte em estrela (Santa Luzia, em Elvas).
 */
export interface PostSite extends Vec2 { id: string; lane: number; fort?: boolean }
export interface VillageSite extends Vec2 { id: string; name: string; lane: number }
export interface RaiaSites { posts: PostSite[]; villages: VillageSite[] }

/**
 * A raia de Marvão. As atalaias ficam em cabeços verdadeiros do relevo; as vilas têm nomes de aldeias que existem do
 * outro lado, mas estão na beira nascente do mapa, que acaba mesmo antes da fronteira.
 */
export const MARVAO: RaiaSites = {
  posts: [
    { id: 'sever', lane: 0, x: 3894, z: -166 }, { id: 'portagem', lane: 1, x: 3334, z: -1678 }, { id: 'beira', lane: 2, x: 2830, z: 646 }
  ],
  villages: [
    { id: 'casinas', name: 'Las Casiñas', lane: 0, x: 6350, z: -90 },
    { id: 'fontanera', name: 'La Fontañera', lane: 1, x: 6200, z: -2040 },
    { id: 'huertas', name: 'Las Huertas', lane: 2, x: 6410, z: 1240 }
  ]
};

export type Side = 'livre' | 'nossa' | 'deles';
/** `town`: é uma das vilas deles, que só se pode tomar no século XVII. */
export interface Post { id: string; side: Side; men: number; up: number; toll: number; watch: number; town?: boolean }
export interface Village { id: string; size: number; grow: number }
/** Uma luta numa atalaia: já se sabe como acaba, e os homens vão caindo até ao fim. */
export interface PostFight { t: number; dur: number; win: boolean; lostIn: number; lostOut: number }
/** Homens em viagem entre uma vila e uma atalaia (nossos ou deles). */
export interface Band extends Vec2 { id: number; ours: boolean; men: number; guns?: number; post: string; path: Vec2[]; back?: boolean; raid?: boolean; fight?: PostFight; /** Acabou de tomar uma vila e espera ordens: segundos que ainda lá fica antes de voltar para casa. */ wait?: number }
export interface CastileState { villages: Village[]; posts: Post[]; bands: Band[]; moveIn: number; sieges: number; /** Cercos aguentados. */ held?: number; /** As vilas são todas nossas: a guerra acabou. */ over?: boolean }

export type CastileEvent =
  | { kind: 'postOurs' | 'postTheirs' | 'postAttack' | 'postHeld' | 'postLost' | 'postWon' | 'postFail' | 'postJoin'; post: string; men: number; lost?: number }
  | { kind: 'villageGrew'; village: string; size: number }
  | { kind: 'townWon'; post: string; men: number; lost?: number }
  | { kind: 'conquest' }
  | { kind: 'bandHome'; men: number };

export type PostError = 'men' | 'out' | 'siege' | 'cost' | 'full' | 'road' | 'guns';

/** Castela no começo; num jogo gravado antes de haver vilas, já com o tamanho que teriam (`time` em segundos). */
export const freshCastile = (sites: RaiaSites, time = 0): CastileState => ({
  villages: sites.villages.map((v, k) => ({ id: v.id, size: Math.min(RAIA.sizeMax, 1 + Math.floor(time / RAIA.growEvery)), grow: k * 90 })),
  posts: sites.posts.map(p => ({ id: p.id, side: 'livre', men: 0, up: p.fort ? 1 : 0, toll: 0, watch: 0 })),
  bands: [], moveIn: Math.max(RAIA.firstMove - time, 240), sieges: 0
});

/** Ponto a uns passos da torre, do lado de quem vem de `from`. */
const beside = (to: Vec2, from: Vec2): Vec2 => { const d = Math.hypot(from.x - to.x, from.z - to.z) || 1, k = Math.min(1, RAIA.stand / d); return { x: to.x + (from.x - to.x) * k, z: to.z + (from.z - to.z) * k }; };

/** Homens de pé numa atalaia (`inside`) ou num grupo que a ataca, enquanto a luta corre. */
export const upright = (men: number, f: PostFight | undefined, inside: boolean) => (f ? Math.max(0, men - Math.round((inside ? f.lostIn : f.lostOut) * (f.t / f.dur))) : men);

/** As hipóteses de um ataque em cinco graus, de perder de certeza (0) a ganhar de certeza (4): são os textos odds0 a odds4. */
export const oddsGrade = (k: number) => (k >= 0.95 ? 4 : k > 0.65 ? 3 : k > 0.3 ? 2 : k > 0 ? 1 : 0);

/**
 * Castela do outro lado da raia: vilas que crescem, atalaias que vão ocupando, e de onde vem cada incursão. O jogador
 * manda homens tomar as atalaias: alargam o território, cobram portagem e são a primeira linha em cada caminho.
 */
export class Castile {
  constructor(private game: Game, readonly sites: RaiaSites, private rng: Rng) {}
  /** No século XVII já se podem tomar as vilas deles. */
  newEra() {
    if (this.game.era < 2 || this.s.posts.some(p => p.town)) return;
    for (const v of this.s.villages) this.s.posts.push({ id: v.id, side: 'deles', men: 2 + v.size, up: 1, toll: 0, watch: 0, town: true });
  }
  get s(): CastileState { return this.game.s.castile!; }

  /** Uma atalaia, ou uma vila deles depois de aberta a guerra: tudo o que se pode tomar. */
  site(id: string): PostSite { return this.sites.posts.find(p => p.id === id) ?? this.sites.villages.find(v => v.id === id)!; }
  post(id: string) { return this.s.posts.find(p => p.id === id)!; }
  village(lane: number) { return this.s.villages.find(v => v.id === this.sites.villages.find(q => q.lane === lane)?.id); }
  held(side: Side) { return this.s.posts.filter(p => p.side === side); }
  /** Vilas de Castela que tomámos. */
  get conquered() { return this.s.posts.filter(p => p.town && p.side === 'nossa'); }
  private get foe() { return POWDER.foe[this.game.era]; }
  /** Homens nossos fora da vila: nas atalaias e em viagem. */
  get away() { return this.held('nossa').reduce((n, p) => n + p.men, 0) + this.s.bands.reduce((n, b) => n + (b.ours ? b.men : 0), 0); }
  reach(id: string) { return this.post(id).town ? RAIA.town.reach : RAIA.reach; }
  /** Terra à volta das atalaias de um lado. */
  land(side: Side) { return this.held(side).map(p => ({ ...this.site(p.id), r: this.reach(p.id) })); }

  // ---------- De onde vem a próxima incursão ----------

  /** Caminho por onde vem a incursão que se está a preparar: vão alternando entre as vilas que ainda são deles. */
  get lane() { const l = this.sites.villages.filter(v => !this.conquered.some(p => p.id === v.id)), v = l.length ? l : this.sites.villages; return v[this.game.s.raidCount % v.length].lane; }
  /** O que é nosso e lhes corta esse caminho: a vila, se a tomámos, ou a torre. */
  barrier(lane = this.lane): Post | undefined {
    return this.held('nossa').filter(p => this.site(p.id).lane === lane).sort((a, b) => Number(!!b.town) - Number(!!a.town))[0];
  }
  /** A torre que guarda um caminho. */
  tower(lane: number): PostSite { return this.sites.posts.find(p => p.lane === lane)!; }
  /** Sítio onde se avistam os que vêm direitos à vila: ao pé da torre desse caminho. */
  origin(lane = this.lane): Vec2 { const { x, z } = this.tower(lane); return { x, z }; }
  /** A vila de onde vem a próxima incursão. */
  get source(): VillageSite { const { lane } = this; return this.sites.villages.find(v => v.lane === lane)!; }
  /** Onde se dá o alarme quando vêm contra esta atalaia. */
  sight(id: string): Vec2 { const to = this.site(id), v = this.sites.villages.find(q => q.lane === to.lane)!, k = Math.min(1, RAIA.appear / Math.hypot(v.x - to.x, v.z - to.z)); return { x: to.x + (v.x - to.x) * k, z: to.z + (v.z - to.z) * k }; }
  /** Força da próxima incursão: a vila desse caminho, mais um homem por cada atalaia que Castela tenha. */
  strength(lane = this.lane) {
    return Math.round((1 + (this.village(lane)?.size ?? 1) + this.held('deles').filter(p => !p.town).length) * this.foe);
  }
  /** Uma vila deixa de crescer enquanto tivermos a torre do caminho dela. */
  watched(lane: number) { return this.held('nossa').some(p => this.site(p.id).lane === lane); }

  // ---------- Ordens do jogador ----------

  defence(p: Post) {
    const men = Math.round(p.men * (p.side === 'deles' ? this.foe : this.game.arms));
    if (p.town) return men + RAIA.town.wall + ((this.s.villages.find(v => v.id === p.id)?.size ?? 1) >= 6 ? RAIA.town.high : 0);
    return men + (p.up < 1 ? 0 : this.site(p.id).fort ? RAIA.fort : RAIA.tower);
  }
  force(men: number, guns = 0) { return Math.round(men * RAIA.force * this.game.arms) + guns * RAIA.town.gun; }
  /** Canhões que podem ir com a tropa: os que estão no armazém, só contra uma vila. */
  train(id: string) { return this.post(id).town && this.post(id).side === 'deles' ? Math.min(4, Math.floor(this.game.s.stock.canhao)) : 0; }
  /** Hipótese de estes homens tomarem a atalaia (0..1). */
  odds(men: number, id: string, guns = this.train(id)) { const p = this.post(id); return p.side !== 'deles' ? 1 : Math.max(0, Math.min(1, (this.force(men, guns) / Math.max(1, this.defence(p)) - 0.75) / 0.5)); }
  /** Segundos de marcha da vila até lá, em linha reta. */
  travel(id: string) { const p = this.site(id), h = this.game.hall, d = Math.hypot(p.x - h.x, p.z - h.z); return marchTime(RAIA.pace, d, Math.min(d, ROAD.home * 2)); }
  /** Metros que faltam a esta tropa. */
  private left(b: Band) { let n = 0, p: Vec2 = b; for (const q of b.path) { n += Math.hypot(q.x - p.x, q.z - p.z); p = q; } return n; }
  /** A que velocidade (m/s) vai agora: devagar ao sair de casa e ao chegar, depressa pelo meio. */
  pace(b: Band) { const h = this.game.hall, a = this.site(b.post); return b.ours ? marchPace(RAIA.pace, this.left(b), ROAD.home, Math.min(Math.hypot(b.x - h.x, b.z - h.z), Math.hypot(b.x - a.x, b.z - a.z))) : marchPace(BALANCE.raiderSpeed, this.left(b)); }
  /** A incursão que vem contra uma atalaia nossa, e os segundos que faltam para lá chegar. */
  get assault(): { band: Band; seconds: number } | undefined {
    const l = this.s.bands.filter(b => b.raid).map(band => ({ band, seconds: band.fight ? 0 : marchTime(BALANCE.raiderSpeed, this.left(band)) }));
    return l.sort((a, b) => a.seconds - b.seconds)[0];
  }
  /** É preciso levar materiais para levantar a torre? */
  needsTower(id: string) { const p = this.post(id); return p.side === 'livre' && p.up < 1; }

  sendError(id: string): PostError | null {
    const p = this.post(id);
    if (this.game.war.besieged) return 'siege';
    if (this.s.bands.some(b => b.ours && !b.back && b.post === id)) return 'out';
    if (p.side === 'nossa' && p.men >= RAIA.men) return 'full';
    if (this.game.s.soldiers < 1) return 'men';
    // Para chegar a uma vila é preciso ter a torre que lhe guarda o caminho, e canhões para as muralhas.
    if (p.town && p.side === 'deles') return this.post(this.tower(this.site(id).lane).id).side !== 'nossa' ? 'road' : this.train(id) < 1 ? 'guns' : null;
    return this.needsTower(id) && !this.game.affordable(RAIA.cost) ? 'cost' : null;
  }
  /** Quantos homens se podem mandar. */
  room(id: string) { const p = this.post(id); return Math.min(this.game.s.soldiers, p.side === 'deles' ? 99 : RAIA.men - (p.side === 'nossa' ? p.men : 0)); }
  /** Manda homens a uma atalaia: ocupar, reforçar ou atacar. Atacar Castela acaba com as tréguas. */
  send(id: string, men: number): PostError | null {
    const e = this.sendError(id), g = this.game, p = this.post(id);
    if (e) return e;
    men = Math.max(1, Math.min(this.room(id), Math.floor(men)));
    if (this.needsTower(id)) for (const [r, n] of Object.entries(RAIA.cost)) g.s.stock[r as keyof Stock] -= n;
    if (p.side === 'deles') this.breakTruce();
    const guns = this.train(id);
    g.s.soldiers -= men; g.s.stock.canhao -= guns;
    const to = this.site(id), path = g.war.way(to).reverse(), from = path.shift() ?? g.hall;
    this.s.bands.push({ id: g.s.nextId++, ours: true, men, guns: guns || undefined, post: id, x: from.x, z: from.z, path: [...path, beside(to, path[path.length - 1] ?? from)] });
    return null;
  }
  private breakTruce() { const g = this.game; if (g.s.trade.truce > 0) { g.s.trade.truce = 0; g.events.push({ kind: 'truceOver' }); } }

  // ---------- De uma vila tomada para a seguinte ----------

  /** A tropa que acabou de tomar uma vila e espera ordens. */
  get ready(): Band | undefined { return this.s.bands.find(b => b.wait !== undefined); }
  /** Para onde pode seguir dali: as vilas que ainda são deles, primeiro a que tiver melhores hipóteses e, em caso de empate, a mais perto. */
  get onward(): { id: string; odds: number; seconds: number }[] {
    const b = this.ready;
    if (!b) return [];
    return this.s.posts.filter(p => p.town && p.side === 'deles' && !this.fightAt(p.id)).map(p => {
      const to = this.site(p.id), d = Math.hypot(to.x - b.x, to.z - b.z);
      return { id: p.id, odds: this.odds(b.men, p.id, b.guns ?? 0), seconds: marchTime(RAIA.pace, d, Math.min(d, ROAD.home * 2)) };
    }).sort((a, q) => q.odds - a.odds || a.seconds - q.seconds);
  }
  /** Segue direita para outra vila de Castela, sem voltar a casa: chega-se lá por trás, e por isso não é preciso a torre desse caminho. */
  press(id: string): boolean {
    const b = this.ready;
    if (!b || !this.onward.some(o => o.id === id)) return false;
    this.breakTruce();
    b.wait = undefined; b.back = undefined; b.post = id; b.path = [beside(this.site(id), b)];
    return true;
  }

  /** Quantos se podem chamar a casa: numa atalaia, todos (e fica livre, com a torre de pé); numa vila tomada fica sempre alguém. */
  spare(id: string) { const p = this.post(id); return p.side !== 'nossa' || this.fightAt(id) ? 0 : Math.max(0, p.men - (p.town ? 1 : 0)); }
  /** Chama homens a casa; devolve quantos vêm. */
  recall(id: string, n = Infinity): number {
    const p = this.post(id), men = Math.min(this.spare(id), Math.floor(n));
    if (men < 1) return 0;
    p.men -= men; if (!p.men) p.side = 'livre';
    this.home(id, men);
    this.game.touch();
    return men;
  }
  fightAt(id: string) { return this.s.bands.find(b => b.post === id && b.fight); }
  private home(id: string, men: number, guns = 0) { const { x, z } = this.site(id); this.s.bands.push({ id: this.game.s.nextId++, ours: true, back: true, men, guns: guns || undefined, post: id, x, z, path: this.game.war.way({ x, z }) }); }

  // ---------- Castela ----------

  /** Homens que uma vila deste tamanho junta para se defender: menos por cada uma das outras que já caiu. */
  private levy(size: number) { return Math.max(2, 2 + size - RAIA.town.fear * this.conquered.length); }

  /** A incursão desta vez bate numa atalaia nossa; devolve false se o caminho até à vila estiver aberto. */
  raid(strength: number): boolean {
    const p = this.barrier();
    if (!p) return false;
    this.march(p.id, strength, true);
    this.game.events.push({ kind: 'postAttack', post: p.id, men: strength });
    return true;
  }
  /** Põe uma coluna castelhana a caminho de uma atalaia, vinda do lado da vila dela. */
  private march(id: string, men: number, raid = false) {
    // As incursões já vieram pela estrada até ao sítio do alarme (`War.column`); quem vem só ocupar sai agora da vila.
    const to = this.site(id), v = this.sites.villages.find(q => q.lane === to.lane)!, { x, z } = raid ? this.sight(id) : v;
    this.s.bands.push({ id: this.game.s.nextId++, ours: false, raid, men, post: id, x, z, path: [beside(to, v)] });
  }
  /** A próxima torre livre que Castela quer: a do caminho da maior vila dela. */
  get wish(): PostSite | undefined {
    return this.sites.posts.filter(p => this.post(p.id).side === 'livre' && !this.conquered.some(q => q.id === this.village(p.lane)?.id) && !this.s.bands.some(b => b.post === p.id && !b.back))
      .sort((a, b) => (this.village(b.lane)?.size ?? 0) - (this.village(a.lane)?.size ?? 0))[0];
  }

  private arrive(b: Band) {
    const s = this.s, g = this.game, p = this.post(b.post), side: Side = b.ours ? 'nossa' : 'deles';
    const leave = () => { s.bands = s.bands.filter(q => q !== b); };
    if (b.back) { leave(); g.s.soldiers += b.men; g.s.stock.canhao += b.guns ?? 0; g.events.push({ kind: 'bandHome', men: b.men }); return; }
    if (p.side !== 'livre' && p.side !== side) {
      // Está lá o outro: luta-se. Quem defende tem a torre.
      const def = this.defence(p), att = b.ours ? this.force(b.men, b.guns) : b.men, win = def * (0.75 + this.rng.next() * 0.5) < att;
      b.fight = { t: 0, dur: battleTime(b.men + p.men), win, lostOut: win ? Math.min(b.men - 1, Math.floor(def / 3 / (b.ours ? g.arms : this.foe))) : Math.ceil(b.men * 0.65), lostIn: win ? Math.ceil(p.men * 0.6) : Math.min(p.men - 1, Math.floor(att / 3 / (b.ours ? this.foe : g.arms))) };
      // Quem é nosso tem a Misericórdia à espera.
      if (b.ours) b.fight.lostOut = g.heal(b.fight.lostOut); else b.fight.lostIn = g.heal(b.fight.lostIn);
      return;
    }
    leave();
    if (p.side === side) {
      const fit = b.ours ? Math.min(b.men, RAIA.men - p.men) : b.men;
      p.men += fit;
      if (b.ours) g.events.push({ kind: 'postJoin', post: p.id, men: p.men });
      if (fit < b.men) this.home(p.id, b.men - fit);
    } else this.take(p, side, b.men, b.ours ? 'postOurs' : 'postTheirs');
  }
  private take(p: Post, side: Side, men: number, kind: 'postOurs' | 'postTheirs' | 'postWon' | 'postLost', lost = 0) {
    Object.assign(p, { side, men, toll: 0, watch: 0 });
    this.game.events.push({ kind: p.town ? 'townWon' : kind, post: p.id, men, lost });
    this.game.touch();
  }

  private settle(b: Band) {
    const s = this.s, g = this.game, f = b.fight!, p = this.post(b.post), men = b.men - f.lostOut, in_ = p.men - f.lostIn;
    s.bands = s.bands.filter(q => q !== b);
    if (f.win) {
      // Fica só quem lá faz falta, e os canhões não ficam sem ninguém: os outros voltam para casa ou, tomada uma vila, esperam por ordens.
      const stay = Math.min(men, b.ours ? (p.town ? Math.min(RAIA.stay, Math.max(1, men - 2)) : RAIA.men) : RAIA.leave), free = men - stay;
      this.take(p, b.ours ? 'nossa' : 'deles', stay, b.ours ? 'postWon' : 'postLost', b.ours ? f.lostOut : f.lostIn);
      // Sabida a notícia, foge gente das vilas que ainda são deles.
      if (b.ours && p.town) for (const q of s.posts) if (q.town && q.side === 'deles') q.men = Math.max(2, q.men - RAIA.town.fear);
      if (b.guns && !free) g.s.stock.canhao += b.guns;
      if (b.ours && free) {
        this.home(p.id, free, b.guns);
        const out = s.bands[s.bands.length - 1];
        if (p.town) { Object.assign(out, { x: b.x, z: b.z, wait: RAIA.halt }); if (!this.onward.some(o => o.odds > 0)) out.wait = undefined; }
      }
      if (!b.ours && in_ > 0) this.home(p.id, in_); // os que escaparam voltam para a vila
      return;
    }
    p.men = in_;
    if (b.ours) { if (men > 0) this.home(p.id, men); g.events.push({ kind: 'postFail', post: p.id, men, lost: f.lostOut }); return; }
    if (b.raid) g.s.raidsSurvived++;
    g.events.push({ kind: 'postHeld', post: p.id, men: p.men, lost: f.lostIn });
  }

  /** As vilas são todas nossas: Castela já não tem de onde mandar ninguém. O que ainda tinha deste lado fica livre, e a guerra acaba. */
  private finish() {
    const s = this.s, g = this.game;
    s.over = true;
    s.bands = s.bands.filter(b => b.ours);
    for (const b of s.bands) b.wait = undefined;
    for (const p of s.posts) if (p.side === 'deles') Object.assign(p, { side: 'livre', men: 0, watch: 0 });
    g.s.raids = g.s.raids.filter(r => r.from); g.s.threat = 0; g.s.trade.truce = 0; g.s.last = undefined;
    g.touch();
    g.events.push({ kind: 'conquest' });
  }

  step(dt: number) {
    const s = this.s, g = this.game;
    if (!s.over && this.conquered.length === s.villages.length) this.finish();
    for (const v of s.villages) {
      const lane = this.sites.villages.find(q => q.id === v.id)!.lane;
      if (v.size >= RAIA.sizeMax || this.watched(lane) || this.conquered.some(p => p.id === v.id) || (v.grow += dt * g.rules.pace) < RAIA.growEvery) continue;
      v.grow = 0; v.size++;
      g.events.push({ kind: 'villageGrew', village: v.id, size: v.size });
    }
    for (const p of s.posts) {
      if (p.side === 'livre') continue;
      p.up = Math.min(1, p.up + dt / RAIA.raise);
      if (p.side === 'nossa' && (p.toll += dt * g.charters.times('toll')) >= (p.town ? RAIA.town.toll : RAIA.toll)) { p.toll = 0; g.s.stock.moeda++; }
      if (p.side === 'deles' && (p.watch += dt * g.rules.pace) >= RAIA.watchEvery) { p.watch = 0; const size = this.village(this.site(p.id).lane)?.size ?? 1; if (p.men < (p.town ? this.levy(size) : 2 + Math.floor(size / 2))) p.men++; }
    }
    // Com tréguas, Castela não ocupa mais terra.
    if (!s.over && !(g.s.trade.truce > 0) && (s.moveIn -= dt * g.rules.pace) <= 0) {
      s.moveIn = RAIA.moveEvery;
      const to = this.wish;
      if (to) this.march(to.id, 2);
    }
    for (const b of [...s.bands]) {
      if (b.wait !== undefined) { if ((b.wait -= dt) > 0) continue; b.wait = undefined; }
      if (b.fight) { if ((b.fight.t += dt) >= b.fight.dur) this.settle(b); continue; }
      if (this.fightAt(b.post) && Math.hypot(b.x - this.site(b.post).x, b.z - this.site(b.post).z) < 40 && !b.back) continue; // espera que a luta acabe
      if (!g.war.walk(b, b.path, this.pace(b) * dt)) this.arrive(b);
    }
  }
}
