import { Matrix, Scene, PointerEventTypes, Mesh, Vector3 } from '@babylonjs/core';
import { Game, GameState } from '../sim/game';
import { BALANCE, BUILDINGS, BuildingType, RESOURCES, START_STOCK } from '../sim/data';
import { Terrain } from '../terrain';
import { insidePoly } from '../poly';
import { BuildZone } from './zone';
import { WallPlan } from './wallplan';
import { Bastions } from './bastions';
import type { BastionLot } from '../sim/bastion';
import { GameView } from './view';
import { Village } from './village';
import { TownLife, type Shelter } from './townlife';
import { Birds, Butterflies } from './birds';
import { Flags } from '../flags';
import { SEASONS } from '../sim/seasons';
import { Door } from './door';
import { Court } from './court';
import { forceName, kindsOf, type Force, type StandAct } from './stands';
import { Command } from './command';
import { fine } from './dom';
import { AHEAD, arrivals, partsOf } from './arrivals';
import { seen, showSeason } from '../season-look';
import { Weather } from './weather';
import { TROPHY_MEDAL, CHARTER_MEDAL, EVENT_MEDAL, SEASON_MEDAL } from './medals';
import { Hud, corpsName, levelName, type HudSettings, type Tool, reason } from './hud';
import { advise, stronger, type Cause, type Fix } from '../sim/advice';
import { mainOf, type Corps, type Mix } from '../sim/corps';
import { standing, type OrderError, type Raid } from '../sim/war';
import { TRADE } from '../sim/trade';
import { Sound } from '../audio/sound';
import { ERAS } from '../sim/eras';
import { Moments, type Moment } from './moments';
import { Soundscape } from './soundscape';
import type { RtsCamera } from '../camera';
import { store } from '../store';
import { clock, isTown, landName, namePlaces, place, tk, t, type Key } from '../i18n';
import { castleDistance, wallDistance, type Settlement } from '../settlement';
import { CELL, keyOf, lotCells, type Cell, type Lot } from '../sim/grid';
import type { Look } from '../look';
import type { HouseKit } from '../models';
import { skins } from '../skins';
import type { Rivers } from '../rivers';
import type { Roads } from '../roads';
import type { Vegetation } from '../vegetation';
import { join } from '../net/room';
import type { Session } from '../net/session';
import type { Table } from '../net/table';
import { RIVAL, type Load } from '../sim/rivals';
import { scoreOf } from '../sim/score';
import { SEATS } from '../sim/seats';
import { ROOM_KEY, SOLO_KEYS, TABLE_KEY, again, type RoomSave, type TableGame } from './lobby';
import { RivalTowns, rgb } from './rivaltowns';
import { Alarm, answer, hotspots, type Hot, goods as haul } from './alarm';
import { BattleFx } from './battlefx';
import { OrdersFx } from './ordersfx';
import { Minimap } from './minimap';
import { Guide } from './guide';
import { guideAt, guideDone, keepGuide } from '../guide';
import { FRIEND, Frontier } from './frontier';
import type { TownScene } from './towns';
import { MARVAO } from '../sim/castile';
import { CHAPTERS, inherited, type Chapter } from '../sim/chapters';
import type { Stock } from '../sim/data';
import { QUICK, QUICK_KEY } from '../sim/quick';
import { chapterSave, markWon, nextChapter, wonList } from '../campaign';
import { showHour } from '../daylight';
import { level as chosen, markLevel, setLevel } from '../level';

/** Na sala, segundos que se recuperam de seguida depois de a página estar parada; o resto perde-se. */
const CATCH_UP = 120;
/** O que o jogo precisa de saber da sala. */
export interface RoomPlay { session: Session; /** Contra vilas do computador, tudo neste aparelho. */ table?: Table; saved?: GameState; gap?: number; full: Terrain }
const STEP = 0.1; // passo fixo da simulação (s)
const sum = (a: Partial<Stock>, b: Partial<Stock>): Partial<Stock> => Object.fromEntries(RESOURCES.map(r => [r, (a[r] ?? 0) + (b[r] ?? 0)]));

/** Junta simulação, desenho e interface; trata de toques, gravação e do relógio do jogo. */
export function startGame(scene: Scene, rig: RtsCamera, terrain: Terrain, vila: Settlement, others: Settlement[], look: Look, roads: Roads, veg: Vegetation, fort: HouseKit | undefined, settings: HudSettings, room?: RoomPlay, level: { chapter?: Chapter; /** A partida rápida. */ quick?: boolean; castile?: { x: number; z: number }; canal?: (x: number, z: number) => number } = {}) {
  const cam = rig.cam, { chapter, quick } = level;
  // Cada capítulo tem a sua gravação; no jogo livre, a antiga passa para a grelha ao abrir.
  const [SAVE_KEY, OLD_KEY] = chapter ? [chapterSave(chapter.id), undefined] : quick ? [QUICK_KEY, undefined] : SOLO_KEYS;
  /** Para onde se volta ao recarregar a página. */
  const here = chapter ? `cap:${chapter.id}` as const : quick ? 'rapida' : 'solo';
  const gift = chapter ? inherited(chapter.id, wonList()) : {}, sites = chapter?.raia ?? MARVAO;
  // Castela fica a nascente (num capítulo, para onde o mapa disser): as incursões avistam-se a 1300 m da Câmara, a uns minutos de marcha.
  const beyond = level.castile ?? { x: terrain.xMax, z: vila.summit.z - 400 }, east = Math.atan2(beyond.z - vila.hall.z, beyond.x - vila.hall.x);
  /** Donde vem Castela para uma vila: do lado da fronteira, e nunca de fora do mapa (os lugares da sala mais perto dela). */
  const spawnFor = (hall: { x: number; z: number }) => {
    const p = { x: hall.x + Math.cos(east) * 1300, z: hall.z + Math.sin(east) * 1300 }, k = Math.min(1, (terrain.xMax - 60 - hall.x) / Math.max(1, p.x - hall.x));
    return { x: hall.x + (p.x - hall.x) * k, z: hall.z + (p.z - hall.z) * k };
  };
  const raidSpawn = spawnFor(vila.hall);
  const towns = [vila, ...others];
  const near = (s: Settlement, x: number, z: number) => Math.hypot(x - s.center.x, z - s.center.z) < s.radius + 300;
  /** O chão de uma vila: o relevo e a água, as outras povoações, o castelo dela e, na sala, a terra que é dos outros. */
  const landOf = (own: Settlement, seat?: number) => ({
    slope: (x: number, z: number) => terrain.slopeAt(x, z),
    inBounds: (x: number, z: number) => x > terrain.xMin + 50 && x < terrain.xMax - 50 && z > terrain.zMin + 50 && z < terrain.zMax - 50,
    height: (x: number, z: number) => terrain.heightAt(x, z),
    blocked: (x: number, z: number, r: number) => others.some(s => near(s, x, z)
        && (insidePoly(s.wall, x, z, r + 7) || s.outer.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (r + 8) ** 2)))
      || (terrain.water ? terrain.water.distToWater(x, z) < r : false) || (level.canal ? level.canal(x, z) < r + 1 : false),
    trail: (x: number, z: number, r: number) => roads.trail(x, z, r),
    // O cume é do castelo; a muralha pode encostar-se à cerca dele.
    reserved: (x: number, z: number, r: number) => near(own, x, z) && castleDistance(own, x, z) < r + 5,
    // Na sala, cada um constrói do seu lado: a terra é de quem está mais perto.
    foreign: seat === undefined ? undefined : (x: number, z: number) => { const d = Math.hypot(x - own.hall.x, z - own.hall.z); return SEATS.some((q, k) => k !== seat && Math.hypot(x - q.x, z - q.z) < d); },
    castle: (x: number, z: number) => near(own, x, z) && castleDistance(own, x, z) < 3,
    castleGate: own.castleGate,
    trace: own.wall,
    site: (_type: BuildingType, k: number) => own.stages[k] ?? own.hall
  });
  const table = room?.table, ground = {
    ...landOf(vila, room?.session.seat),
    streets: roads.streets,
    peril: !room, // a sós, a vila pode cair
    raia: room ? undefined : sites, // a sós, há Castela do outro lado…
    eras: room ? undefined : chapter?.eras ?? { from: 0, to: 2 }, // … e o tempo passa da Idade Média ao século XVII
    level: table?.setup.level ?? (room ? undefined : chosen()), goals: chapter?.goals, growth: chapter?.growth, season: chapter?.season, happenings: !room, land: chapter?.id ?? 'marvao', finale: chapter?.finale,
    // Os capítulos já ganhos ajudam os outros a começar.
    start: chapter && { ...chapter.start, stock: sum(chapter.start?.stock ?? START_STOCK, gift) },
    ...(quick ? { eras: QUICK.eras, goals: QUICK.goals, growth: QUICK.growth, start: QUICK.start } : {})
  };
  let saved = room?.saved;
  if (!room) try { const raw = store.get(SAVE_KEY) ?? (OLD_KEY && store.get(OLD_KEY)); if (raw) saved = JSON.parse(raw); } catch { /* gravação estragada: começa de novo */ }
  if (ground.raia) namePlaces(ground.raia.villages);
  const game = new Game(vila.hall, raidSpawn, ground, saved), session = room?.session;
  /** Em rede o relógio é de todos; contra o computador, ou a sós, é do jogador. */
  const online = !!session && !table;
  if (!saved) game.s.salt = Math.floor(Math.random() * 1e6); // de que gente são as incursões muda de partida para partida
  if (!session) game.s.level = chosen(); // quem mudou de dificuldade entre duas sessões joga já com a nova
  const rivals = session && join(game, session, SEATS, !saved);
  const flags = new Flags(scene, look, towns.flatMap(s => s.flags));
  const view = new GameView(scene, terrain, game, vila, look, roads, flags, fort, veg);
  view.pads.clearance = (x, z) => {
    let d = Infinity;
    for (const s of others) if (near(s, x, z)) d = Math.min(d, wallDistance(s, x, z) - 2, ...s.outer.map(o => Math.hypot(o.x - x, o.z - z) - 7));
    return near(vila, x, z) ? Math.min(d, castleDistance(vila, x, z) - 4) : d;
  };
  flags.era(game.era);
  const zone = new BuildZone(scene, terrain, game);
  // Vida nas vilas e no céu: gente nas ruas e cegonhas a planar.
  const townLife = new TownLife(scene, roads, look, towns);
  view.onStage = s => flags.add(s.flags);
  const butterflies = new Butterflies(scene, terrain);
  const birds = new Birds(scene, terrain, towns.map(s => s.summit));

  let speed = 1, acc = 0;
  /** Velocidade a que se volta quando a luta acabar (0: não se mexeu nela). */
  let fast = 0;
  let placingType: BuildingType | null = null;
  let ghost: Mesh | null = null;
  /** Lote onde se vai construir ('marcado' nas obras com sítio certo). */
  let spot: Lot | 'marcado' | null = null;
  /** Último ponto apontado, e a rotação escolhida pelo jogador (null = virado para a rua). */
  let aim: { x: number; z: number; mouse: boolean } | null = null;
  let turned: number | null = null, facing = 0;
  /** Edifício já feito que está na mão, para mudar de sítio. */
  let lifting: number | null = null;
  /** O que se escolheu (edifício a construir ou inimigos a atacar) ainda é o sugerido; `near` é o mais perto que o rato já esteve da barra de confirmar. Com o dedo, agarra-se e arrasta-se (`grip`: por onde se agarrou). */
  let fresh: { near: number } | null = null, grip: { dx: number; dz: number } | null = null;
  /** A escolher no mapa para onde vai uma tropa: o sítio apontado ou, por baixo dele, a incursão a atacar (`foe`). */
  let posting: { who: Force; at?: { x: number; z: number }; foe?: number; err: OrderError | null; ask: boolean } | null = null;
  /** Encaixe que já está à vista (não se refaz enquanto o rato anda no mesmo lote). */
  let shown = '';
  /** Ferramenta de desenhar no chão (estradas ou muralhas): fazer ou apagar, e o quadrado onde o traço começa. */
  let tool: { what: Tool; mode: 'make' | 'erase' } | null = null;
  let anchor: Cell | null = null;
  let drawing: { fresh: boolean } | null = null;
  /** Estradas desenhadas nesta sessão, e o guia dos primeiros minutos enquanto está no ecrã. */
  let guide: Guide | null = null;

  /**
   * Na sala em rede o relógio é de todos: sem pausa nem velocidades, e com a página escondida o jogo continua (o browser só
   * deixa trabalhar de segundo a segundo). Quem perdeu tempo recupera até dois minutos.
   */
  let gap = session ? room.gap ?? (session.elapsed > 60 ? session.elapsed : 0) : 0;
  /** A recomeçar: já não se grava por cima. */
  let over = false;
  const forget = () => store.remove(table ? TABLE_KEY : ROOM_KEY);
  const save = () => {
    if (over) return;
    if (table) store.set(TABLE_KEY, JSON.stringify({ table: table.save(), gap, game: game.s } satisfies TableGame));
    else if (session) store.set(ROOM_KEY, JSON.stringify({ ticket: session.ticket(), gap, game: game.s } satisfies RoomSave)); else store.set(SAVE_KEY, game.serialize());
  };

  const stopPlacing = () => {
    if (ghost) view.disposeGhost(ghost);
    ghost = null; placingType = null; spot = null; aim = null; turned = null; shown = ''; fresh = grip = null;
    if (walling.mode) walling.shut();
    tool = null; anchor = null; drawing = null; rig.drawing = rig.holding = false;
    if (lifting !== null) { lifting = null; game.lift(); view.fade(null); }
    if (posting) { posting = null; orders.plan(null); }
    hud.moving = false;
    zone.hide(); view.showStage(null); hud.placing(null); rig.setCursor('grab');
  };
  /** A grelha acompanha a câmara enquanto se constrói. */
  const showGrid = () => {
    const kind = tool ? tool.what : placingType && !BUILDINGS[placingType].stages ? placingType : null;
    if (kind) zone.show(kind, cam.target.x, cam.target.z, 90 + cam.radius * 0.75);
  };
  const startPlacing = (type: BuildingType) => {
    void skins.need(partsOf(type, game.era).slice(0, 2));
    stopPlacing();
    hud.select(null);
    placingType = type;
    if (BUILDINGS[type].stages) {
      // Castelo: a câmara vai ao sítio e mostra como a fase vai ficar; falta só confirmar.
      const s = view.stage(game.count(type, false));
      const err = game.canPlace(type, 0, 0);
      if (s && err !== 'busy') { view.showStage(s); rig.flyTo(new Vector3(s.x, terrain.heightAt(s.x, s.z), s.z), Math.max(150, s.r * 2.6)); }
      spot = 'marcado';
      hud.placing(type, err);
      return;
    }
    if (!BUILDINGS[type].guns) { ghost = view.ghost(type); ghost.setEnabled(false); }
    rig.holding = true;
    showGrid();
    rig.setCursor('crosshair');
    hud.placing(type, game.affordable(BUILDINGS[type].cost) ? undefined : 'cost');
    // Aparece logo num sítio bom: falta só confirmar, ou levá-lo para outro.
    const good = guide?.spotFor(type) ?? game.goodSpot(type, cam.target);
    if (good) offer(good);
  };
  /** Mostra o edifício já encaixado neste lote, à espera de confirmação; se não estiver à vista, a câmara vai lá. */
  const offer = (l: Lot) => {
    fresh = { near: Infinity }; turned = l.r;
    moveGhost(l.x, l.z, false);
    turned = null;
    if (!inView(l.x, l.z)) rig.flyTo(new Vector3(l.x, terrain.heightAt(l.x, l.z), l.z), Math.min(cam.radius, 240), cam.alpha, 0.6);
  };
  /** Vê-se bem este ponto do chão, longe das bordas e dos painéis? */
  const inView = (x: number, z: number) => {
    const eng = scene.getEngine(), W = eng.getRenderWidth(), H = eng.getRenderHeight(), v = Vector3.Project(new Vector3(x, terrain.heightAt(x, z), z), Matrix.IdentityReadOnly, scene.getTransformMatrix(), cam.viewport.toGlobal(W, H));
    return cam.radius < 420 && v.z > 0 && v.z < 1 && v.x > W * 0.2 && v.x < W * 0.8 && v.y > H * 0.2 && v.y < H * 0.72;
  };
  /** Pega num edifício para o pôr noutro sítio: é como construir, mas os materiais já lá estão. */
  const startMove = (id: number) => {
    const b = game.s.buildings.find(q => q.id === id), e = b ? game.moveError(b) : 'fixed';
    if (!b || e) { hud.toast(tk('me_' + e), 'bad'); return; }
    stopPlacing();
    hud.select(null);
    placingType = b.type; lifting = id; hud.moving = true;
    game.lift(id); view.fade(id);
    ghost = view.ghost(b.type, b.level); ghost.setEnabled(false);
    rig.holding = true;
    showGrid();
    rig.setCursor('crosshair');
    hud.placing(b.type);
    if (b.lot && !fine()) { offer(game.grid.lot(b.type, ...b.lot)); fresh = null; }
  };
  /** Constrói onde está o fantasma; com `again` fica pronto para pôr outro igual. */
  const build = (again = false) => {
    if (posting) { confirmPost(); return; }
    if (!placingType) return;
    if (!spot) { hud.nudge(); return; } // o porquê já está ao pé do rato
    if (lifting !== null && spot !== 'marcado') {
      const { x, z } = spot, b = placingType, was = game.s.buildings.find(q => q.id === lifting)?.lot;
      if (was && was[0] === spot.i && was[1] === spot.j && was[2] === spot.r) { stopPlacing(); return; } // ficou onde estava
      const e = game.move(lifting, spot);
      if (e) hud.toast(tk((e === 'fixed' || e === 'siege' || e === 'hit' ? 'me_' : 'e_') + e), 'bad'); else { hud.toast(t('ev_relocated', { b: name(b) }), 'good'); sound.play('pousar', x, z); }
      stopPlacing(); save();
      return;
    }
    const type = placingType, keep = turned, r = game.plan(type, spot === 'marcado' ? null : spot);
    if (typeof r === 'string') { hud.toast(tk('e_' + r), 'bad'); return; }
    sound.play('pousar', r.x, r.z);
    if (r.waits) hud.toast(t('ev_marked', { b: name(type) }));
    stopPlacing();
    save();
    if (again) { startPlacing(type); turned = keep; } else hud.carryOn();
  };
  /** Volta à vila e mostra-a toda no bocado do ecrã que os painéis deixam livre (as torres e o castelo ficam de fora da conta). */
  const home = (dur = 1.2) => {
    const at = vila.hall, near = game.s.buildings.filter(b => b.type !== 'torre' && !BUILDINGS[b.type].stages && !BUILDINGS[b.type].guns && Math.hypot(b.x - at.x, b.z - at.z) < 190);
    rig.frame(near.map(b => ({ x: b.x, z: b.z, r: BUILDINGS[b.type].footprint / 2 })), hud.clear, 150, innerWidth < innerHeight ? 230 : 250, dur);
  };
  const sound = new Sound();
  const hud = new Hud(game, {
    onPick: startPlacing,
    onTool: (what, mode) => startTool(what, mode),
    onFix: f => fix(f),
    onTrade(what, id) {
      const T = game.trade, q = T.s.trips.find(o => o.deal === id && !o.ready);
      if (what === 'send') { if (q) T.unload(q.id); else T.send(id!); }
      else if (what === 'repeat') T.s.repeat = T.s.repeat === id ? null : id!;
      else if (what === 'help') { if (!T.help()) hud.toast(t('ev_help', { n: T.askFriend }), 'good'); }
      else if (what === 'refuse') T.refuse();
      else truce();
      save();
    },
    onTurn: () => turnGhost(),
    onConfirm: () => build(),
    onCancel: stopPlacing,
    onDemolish(id) { game.demolish(id); save(); },
    onPause(id) { const b = game.s.buildings.find(q => q.id === id); if (b) b.paused = !b.paused; },
    onSpeed(v) { speed = v; fast = 0; },
    onTitle() {
      save(); over = true;
      if (session?.fin) forget();
      again(null);
    },
    onNewGame() {
      if (table) { over = true; forget(); again('mesa'); return; }
      if (session) { hud.cb.onTitle(); return; } // uma partida nova na sala começa-se na abertura
      over = true; store.remove(SAVE_KEY); store.remove(`${SAVE_KEY}.antes`); if (OLD_KEY) store.remove(OLD_KEY);
      again(here);
    },
    onRival(what, id, a) {
      const R = rivals!, q = session!.players.get(id);
      const e = what === 'attack' ? R.attack(id, a as number) : what === 'peace' ? R.offerPeace(id) : what === 'noPeace' ? (R.refusePeace(id), null) : what === 'swap' ? R.offerSwap(id, ...(a as [Load, Load]))
        : what === 'yes' || what === 'no' ? R.answerSwap(id, a as number, what === 'yes') : null;
      if (what === 'see') { if (q) see(q.seat); return; }
      if (e) hud.toast(tk('re_' + e), 'bad');
      else if (what === 'attack') hud.toast(t('ev_sent', { n: a as number, p: q?.name ?? '' }), 'gold');
      else if (what === 'peace' || what === 'swap') hud.toast(t(R.s.truces[id] ? 'ev_peaceYes' : 'ev_asked', { p: q?.name ?? '' }), 'good');
      save();
    },
    onHome: () => home(),
    onRaid: () => seeRaid(),
    onPost(what, id, men) {
      const C = game.castile!, p = C.site(id);
      if (what === 'see') { rig.flyTo(new Vector3(p.x, terrain.heightAt(p.x, p.z), p.z), 200); return; }
      if (what === 'recall') { const n = C.recall(id, men); if (n) hud.toast(t(C.post(id).men ? 'ev_recallSome' : 'ev_recall', { n, o: place(id) })); }
      else {
        const e = C.send(id, men!);
        if (e) hud.toast(tk('pe_' + e), 'bad'); else { hud.toast(t('ev_postSent', { n: men!, o: place(id), t: clock(C.travel(id)) }), 'gold'); sound.play('pousar', vila.hall.x, vila.hall.z); }
      }
      save();
    },
    onUndo: () => undo(),
    onMove: id => startMove(id),
    onUpgrade(id) {
      const b = game.s.buildings.find(q => q.id === id), e = game.upgrade(id);
      if (e) hud.toast(tk('ue_' + e), 'bad'); else if (b) sound.play('pousar', b.x, b.z);
      save();
    },
    onStand: (k, what) => stand(k, what),
    onSortie: () => sally(),
    onMap: () => hud.toggleMap(),
    onGuide: () => { stopPlacing(); hud.select(null); startGuide(0, true); },
    onEra() { const e = game.advance(); if (e) hud.toast(tk('ae_' + e), 'bad'); else sound.play('pousar', vila.hall.x, vila.hall.z); save(); }
  }, { ...settings, sound, campaign: chapter && {
    n: CHAPTERS.indexOf(chapter) + 1, year: chapter.year, gift, legacy: chapter.legacy,
    get last() { return !nextChapter(chapter.id); },
    get next() { const c = nextChapter(chapter.id); return c && { id: c.id, name: t(`${c.id}.town` as Key) }; },
    go(id) { save(); over = true; again(id ? `cap:${id}` : 'campanha'); }
  } }, session, table);
  const see = (seat: number) => {
    const p = SEATS[seat];
    rig.flyTo(new Vector3(p.x, terrain.heightAt(p.x, p.z), p.z), 230);
  };
  const stage3d: TownScene = { scene, terrain, fort, look, roads, flags, veg, view, rig, high: settings.high, tags: hud.tags };
  const rivalTowns = session && new RivalTowns(stage3d, room.full, session, seat => (seat === session.seat ? home() : hud.openRivals(seat)));
  // As vilas do computador jogam no mesmo mapa, com as mesmas regras.
  table?.settle((seat, was) => { const own = rivalTowns!.settle(seat); return new Game(own.hall, spawnFor(own.hall), { ...landOf(own, seat), level: table.setup.level }, was); });
  /** A vila vizinha: não se ataca nem se visita, mas é com ela que se troca. */
  const friend = !session && others[0] ? { x: others[0].center.x, z: others[0].center.z, r: others[0].radius + 40, name: t('neighbour') } : undefined;
  const visit = (id: string) => (id === FRIEND ? hud.openTrade() : hud.openRaia(id));
  const frontier = game.castile && new Frontier(stage3d, game, visit, friend);
  /** O que está neste ponto do mapa fora da nossa vila: a vizinha, uma vila de Castela ou uma torre da fronteira. */
  const landmark = (p: { x: number; z: number }): string | null => {
    const near = (q: { x: number; z: number }, r: number) => Math.hypot(p.x - q.x, p.z - q.z) < r;
    return friend && near(friend, friend.r) ? FRIEND : game.castile?.sites.villages.find(v => near(v, 130))?.id ?? game.castile?.sites.posts.find(q => near(q, 30))?.id ?? null;
  };
  // O mapa pequeno: na sala mostra as vilas dos outros; a sós, a raia.
  const mini = new Minimap(scene, {
    terrain: room?.full ?? terrain, game, rig, rivers: (terrain.water as Rivers | undefined)?.lines ?? [], roads: roads.trunks,
    towns: others.map(s => ({ x: s.center.x, z: s.center.z, r: s.radius, name: s.def.name })),
    rivals: session && (() => [...session.players.values()].filter(p => p.playing && p.seat >= 0 && p.seat !== session.seat).map(p => ({ x: SEATS[p.seat].x, z: SEATS[p.seat].z, color: SEATS[p.seat].color, name: landName(p.seat, p.land) }))),
    mine: session && SEATS[session.seat]?.color,
    go: (at, close) => rig.flyTo(new Vector3(at.x, terrain.heightAt(at.x, at.z), at.z), close ? Math.min(cam.radius, 220) : cam.radius, cam.alpha, 0.35),
    fold: () => hud.toggleMap()
  });
  hud.addMap(mini);
  if (session) {
    view.troops.rival = seat => ({ x: SEATS[seat].x, z: SEATS[seat].z, color: rgb(SEATS[seat].color) });
    view.troops.seatOf = id => session.players.get(id)?.seat;
  }
  /** As lutas à vista: painel, alfinetes no mapa, estandartes, pó e fogo. */
  const centre = (r: Raid) => (r.fight ? (r.fight.relief ? r.siege!.relief!.at : view.troops.face(r).mid) : r);
  const goSee = (h?: Hot) => { if (h) watch(h.raid ? centre(h.raid) : h, h.theirs + (h.ours ?? 0), h.kind === 'fight'); };
  /** Põe a câmara de modo a ver esta tropa toda no bocado do ecrã que os painéis e o aviso deixam livre: de perto quando se luta. */
  const watch = (at: { x: number; z: number }, men: number, fight: boolean) => {
    rig.frame([{ x: at.x, z: at.z, r: fight ? 7 + Math.sqrt(men) * 1.9 : 34 }], alarm.spare(hud.clear), fight ? 62 : 150, fight ? 130 : 220);
  };
  const alarm = new Alarm(scene, hud.root, hud.toasts, (x, z) => terrain.heightAt(x, z), goSee, h => flee(h)), battle = new BattleFx(scene, view, flags), orders = new OrdersFx(scene, view, flags);
  /** O jogador tem as mãos livres? (a câmara só vai sozinha a um sítio se não lhe estragar nada) */
  const idle = () => !placingType && !tool && !posting && !hud.modalOpen && !hud.busy;
  /** Onde está o edifício que a última luta ameaçou. */
  let struck: { x: number; z: number } | null = null;
  const won = (text: string) => alarm.over(true, text);
  /** Perdeu-se: o painel conta o que aconteceu e o aviso diz o que fazer. */
  const advised = (c?: Cause & { calm?: boolean }) => c && { text: reason(c), fix: c.fix, calm: c.calm };
  const beaten = (text: string) => alarm.over(false, text, false, advised(advise(game).find(a => a.id === 'thief') ?? stronger(game)));
  alarm.help = h => advised(answer(game, h)); alarm.button = f => hud.fixButton(f, 'do');
  const syncFights = (dt: number, on: boolean, tick: boolean) => {
    alarm.hots = hotspots(game, id => rivals?.name(id) ?? '');
    for (const h of alarm.hots) if (h.raid?.fight && !h.raid.fight.field && h.home) struck = game.s.buildings.find(b => b.id === h.raid!.targetId) ?? struck;
    if (fast && !alarm.hots.some(h => h.home && h.kind === 'fight')) { if (speed === 1) setSpeed(fast); fast = 0; }
    alarm.note = fast ? t('hotSlow') : '';
    const H = game.havoc;
    alarm.folk = !H.ringing ? '' : !H.hidden ? t('folkRun') : game.walls.shelters(game.hall.lot) ? '' : t('folkOpen'); // (já a salvo: não é preciso dizer nada)
    if (tick) alarm.update();
    alarm.sync(dt);
    battle.sync(dt, alarm.hots, on, cam.radius);
  };
  const seeRaid = () => { const r = game.war.foes[0] ?? game.s.raids[0] ?? game.castile?.assault?.band; if (r) watch('post' in r ? r : centre(r), 'post' in r ? r.men ?? 0 : standing(r) + game.s.soldiers, !!r.fight); };
  /** O socorro a caminho ou, depois de chegar, a batalha nas linhas. */
  const seeRelief = () => { const R = game.war.camp?.siege?.relief; if (R) watch(R, R.men, true); };
  const truce = () => { if (!game.trade.makeTruce()) hud.toast(t('ev_truce', { m: TRADE.truce.seconds / 60 }), 'good'); };
  /** Botão de um aviso: faz (ou mostra) o que resolve o problema. */
  const fix = (f: Fix) => {
    if (f.kind === 'build') startPlacing(f.type);
    else if (f.kind === 'wall') { startTool('muralha', 'make'); if (game.walls.at.size) home(); } // (sem muralha, a proposta já mostra a volta toda)
    else if (f.kind === 'raid') seeRaid();
    else if (f.kind === 'relief') seeRelief();
    else if (f.kind === 'trade') hud.openTrade(f.get);
    else if (f.kind === 'mission') hud.showMission();
    else if (f.kind === 'rivals') hud.openRivals();
    else if (f.kind === 'raia') hud.openRaia(f.id);
    else if (f.kind === 'sortie') sally();
    else if (f.kind === 'press') press(f.id);
    else if (f.kind === 'truce') { truce(); hud.update(); }
    else if (f.kind === 'era') hud.eraSheet();
    else if (f.kind === 'orders') hud.openDefence(true);
    else if (f.kind === 'scores') hud.scores();
    else if (f.kind === 'charter') court.ask();
    else if (f.kind === 'home') stand('todos', 'back');
    else if (f.kind === 'chase') { charge('todos', game.war.thieves[0]?.id); seeRaid(); }
    else if (f.kind === 'mend') mend(f.id);
    else {
      const b = game.s.buildings.find(q => q.id === f.id);
      if (!b) return;
      if (f.kind === 'look' || f.kind === 'improve') { hud.select(b.id); rig.flyTo(new Vector3(b.x, terrain.heightAt(b.x, b.z), b.z), 90); return; }
      if (f.kind === 'resume') b.paused = false;
      else { const from = game.reassign(b.id); if (from) hud.toast(t('ev_moved', { a: name(from.type), b: name(b.type) }), 'good'); }
      save(); hud.update();
    }
  };
  /** A tropa que acabou de tomar uma vila segue para outra. */
  const press = (id: string) => {
    const C = game.castile!, on = C.onward.find(o => o.id === id);
    if (!on || !C.press(id)) return;
    hud.toast(t('ev_press', { o: place(id), t: clock(on.seconds) }), 'gold');
    const { x, z } = C.site(id); sound.play('pousar', x, z);
    save(); hud.update();
  };
  /** Repara um edifício, ou todos os que se puderem pagar. */
  const mend = (id?: number) => {
    const b = game.s.buildings.find(q => q.id === id), n = b ? Number(game.havoc.mend(b.id) === null) : game.havoc.mendAll();
    if (!n) return;
    hud.toast(b || n < 2 ? t('ev_mendOne', { b: name(b?.type ?? game.s.buildings.find(q => q.mending)!.type) }) : t('ev_mendMany', { n }), 'good');
    sound.play('martelo', cam.target.x, cam.target.z, 0.7);
    save(); hud.update();
  };
  /** Um tipo de tropa, ou toda: escolher para onde vai, chamá-la de volta, ou ir vê-la. */
  const stand = (k: Force, what: StandAct) => {
    const { bands } = game;
    if (what === 'move') { startPost(k); return; }
    if (what === 'back') { bands.callBack(k === 'todos' ? undefined : k); hud.toast(t('ev_standBack', { w: forceName(game, k) }), 'good'); save(); hud.update(); return; }
    if (k === 'todos') return;
    const at = bands.standOf(k), band = bands.list.find(b => b.stand === k), camp = game.camps(k)[0] ?? game.camps()[0] ?? game.hall, p = band ?? at ?? camp;
    if (!matchMedia('(min-width: 1024px)').matches) { hud.select(null); hud.closePanel(); }
    rig.flyTo(new Vector3(p.x, terrain.heightAt(p.x, p.z), p.z), 70);
  };
  /** Tipos de tropa de que já se explicou, nesta partida, onde ficam os soldados novos. */
  const met = new Set<Corps>();
  /** Saiu um soldado novo: vai a pé da porta até ao seu lugar, e da primeira vez diz-se onde fica e como se muda. */
  const recruited = (k: Corps, id: number) => {
    const b = game.s.buildings.find(q => q.id === id), c = corpsName(k, game.era, true), n = game.enlisted(k), first = !met.has(k) && n <= (k === 'lanca' ? BALANCE.startSoldiers + 1 : 1);
    met.add(k);
    if (b?.lot) view.troops.hatch(k, game.grid.center(...game.grid.lot(b.type, ...b.lot).door));
    if (first) hud.toast(t('ev_recruitFirst', { c }), 'good', { why: '', fix: { kind: 'orders' } });
  };
  /** Pausa enquanto uma janela pede atenção; depois volta à velocidade que estava. */
  const setSpeed = (v: number) => { speed = v; hud.setSpeed(v); };

  /** Desfaz a última obra: os materiais voltam todos, e o que lá estava também. */
  const undo = () => {
    const last = game.history.last, x = last ? hud.stepName(last) : '';
    if (placingType || posting) stopPlacing();
    const q = game.history.undo();
    if (q === 'none') hud.toast(t('undoNone')); else if (q === 'no') hud.toast(t('undoNo'), 'bad');
    else { hud.toast(t('undone', { x }), 'good'); sound.play('pousar', cam.target.x, cam.target.z, 0.8); save(); }
    hud.update();
  };

  // ---------- Mandar na tropa ----------

  /** Um tipo de tropa, ou toda, vai ao encontro deles. */
  const charge = (who: Force, raid?: number) => {
    const e = game.bands.charge(who === 'todos' ? undefined : who, raid);
    if (e) { hud.toast(tk('oe_' + e), 'bad'); return false; }
    hud.toast(t('ev_charge', { w: forceName(game, who) }), 'gold'); sound.play('grito', vila.hall.x, vila.hall.z, 0.8);
    save(); hud.update();
    return true;
  };
  /** Com a vila cercada: abrir as portas e atacar o acampamento ou, já lá fora, voltar para dentro. */
  const sally = () => {
    const { war } = game;
    if (war.sallying) war.retreat();
    else { const e = war.sortie(); if (e) hud.toast(tk('oe_' + e), 'bad'); else { hud.toast(t('ev_sortie'), 'gold'); sound.play('grito', vila.hall.x, vila.hall.z, 0.8); hud.closePanel(); seeRaid(); } }
    save(); hud.update();
  };
  /** Recuar da luta que se está a ver: quem lá estiver volta para a vila. */
  const flee = (h: Hot | null) => {
    for (const p of h?.raid?.fight?.parts ?? []) if (p.id) game.bands.recall(p.id);
    game.war.retreat(); save(); hud.update();
  };
  /** Escolher no mapa para onde vai esta tropa: num sítio espera lá, em cima deles ataca-os. A linha vermelha é por onde vêm. */
  const startPost = (who: Force) => {
    stopPlacing();
    hud.select(null); hud.closePanel();
    posting = { who, err: null, ask: false };
    rig.holding = true; rig.setCursor('crosshair');
    const { war } = game, f = war.foresee();
    orders.plan(f?.path ?? []);
    // Se já aí vêm, a câmara recua até se ver o último troço do caminho deles.
    if (f?.coming) {
      let left = 260, k = f.path.length - 1;
      for (; k > 0 && left > 0; k--) left -= Math.hypot(f.path[k].x - f.path[k - 1].x, f.path[k].z - f.path[k - 1].z);
      const a = f.path[k], b = f.path[f.path.length - 1], x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      rig.flyTo(new Vector3(x, terrain.heightAt(x, z), z), Math.max(cam.radius, 330));
    }
    // Já com inimigos no mapa, os mais próximos vêm escolhidos: falta só confirmar o ataque, ou apontar para outro sítio.
    const r = foes().reduce<Raid | null>((a, b) => (a && war.eta(a) <= war.eta(b) ? a : b), null);
    if (!r || game.bands.chargeError(who === 'todos' ? undefined : who)) { hud.posting(who, fine(), !!r); return; }
    fresh = { near: Infinity };
    movePost(r.x, r.z, false);
  };
  /** Os inimigos no mapa a quem se pode ir. */
  const foes = () => game.s.raids.filter(r => !r.fight?.relief);
  const movePost = (x: number, z: number, mouse: boolean) => {
    if (!posting) return;
    const at = { x, z }, { who } = posting, { bands, war } = game, kinds = kindsOf(game, who), men: Mix = { lanca: 0, besta: 0, cavalo: 0 }, foe = view.troops.foeAt(at, Math.max(14, cam.radius * 0.07)) ?? undefined;
    for (const k of kinds) men[k] = game.enlisted(k);
    const err = foe !== undefined ? bands.chargeError(who === 'todos' ? undefined : who) : kinds.reduce<OrderError | null>((e, k) => e ?? bands.standError(k, at), null);
    const survey = foe !== undefined ? war.assess(0, foe, men) : war.survey(at, 0, men), town = foe === undefined && bands.inTown(at), left = Math.max(0, Math.floor(game.defence - kinds.reduce((n, k) => n + game.corps[k], 0) * game.arms));
    // Com o dedo não se veem as hipóteses antes de tocar: se forem más, pergunta-se.
    const ask = !mouse && !err && foe !== undefined && !!survey && (!!fresh || survey.odds < 0.45);
    posting = { who, at, foe, err, ask };
    if (survey) orders.point(foe !== undefined ? game.s.raids.find(r => r.id === foe)! : at, survey, !err);
    hud.posting(who, mouse, foes().length > 0, { err, survey, hit: foe !== undefined, town, left, ask });
  };
  const confirmPost = () => {
    if (!posting?.at) return;
    const { who, at, foe, err } = posting, { bands } = game;
    if (err) { hud.toast(tk('oe_' + err), 'bad'); hud.nudge(); return; }
    if (foe !== undefined) { stopPlacing(); charge(who, foe); return; }
    // Cada tipo forma ao lado dos outros, de frente para quem vem.
    const kinds = kindsOf(game, who), town = bands.inTown(at), from = game.s.raids[0] ?? raidSpawn, d = Math.hypot(from.x - at.x, from.z - at.z) || 1, fx = (from.x - at.x) / d, fz = (from.z - at.z) / d;
    kinds.forEach((k, i) => {
      const off = (i - (kinds.length - 1) / 2) * 13, spots = [[off, 0], [0, -off], [off, -off], [off, off]].map(([a, b]) => ({ x: at.x + fz * a + fx * b, z: at.z - fx * a + fz * b }));
      bands.setStand(k, spots.find(q => !bands.standError(k, q) && bands.inTown(q) === town) ?? at);
    });
    stopPlacing();
    hud.toast(t(town ? 'ev_standTown' : 'ev_standOut', { w: forceName(game, who), n: Math.floor(game.defence) }), 'good'); sound.play('pousar', at.x, at.z);
    save(); hud.update();
  };

  /**
   * Põe o fantasma onde se aponta. Se couber, mostra a rua que se vai fazer até ele; se não, pinta de vermelho só os
   * quadrados que estorvam, diz porquê e marca o sítio bom mais perto.
   */
  const moveGhost = (x: number, z: number, mouse: boolean) => {
    if (!placingType || BUILDINGS[placingType].stages) return;
    aim = { x, z, mouse };
    if (BUILDINGS[placingType].guns) { moveBastion(game.findSpot(placingType, x, z, 45) as BastionLot | null, x, z, mouse); return; }
    if (!ghost) return;
    const { lot, works, fault } = game.aim(placingType, x, z, turned ?? undefined, facing), rich = lifting !== null || game.affordable(BUILDINGS[placingType].cost);
    const key = [!!works, lot.i, lot.j, lot.r, mouse, game.version, rich].join();
    if (key === shown) return;
    shown = key;
    spot = works ? lot : null;
    facing = lot.r;
    ghost.setEnabled(true);
    ghost.position.set(lot.x, view.seatBuilding(placingType, lot.x, lot.z, lot.rot), lot.z);
    ghost.rotation.y = lot.rot;
    const own = lotCells(lot), y = ghost.position.y + 0.1, door = keyOf(...lot.door);
    if (works) zone.paint([[own, rich ? 'good' : 'poor', y], [[...works.add, door], 'road']], true);
    const near = works ? null : game.findSpot(placingType, x, z, 45, turned ?? undefined);
    if (!works) zone.paint([[fault!.cells, 'bad', y], [own, 'dim', y], [near ? lotCells(near) : [], 'hint']], true);
    view.tintGhost(ghost, !works ? 'bad' : rich ? 'good' : 'poor');
    hud.placing(placingType, fault?.error ?? (rich ? null : 'cost'), mouse, game.s.buildings.find(q => q.id === fault?.who)?.type, !!near, !!fresh);
  };
  /** O baluarte encaixa-se na muralha: a forma é outra em cada sítio, por isso faz-se de novo quando muda de quadrado. */
  const moveBastion = (good: BastionLot | null, x: number, z: number, mouse: boolean) => {
    const err = good ? game.check(good) : game.canPlace('baluarte', x, z), key = [good?.i, good?.j, good?.r, err, mouse].join();
    if (key === shown) return;
    shown = key;
    if (ghost) view.disposeGhost(ghost);
    ghost = null; spot = good;
    if (good) { ghost = view.bastions.ghost(good); Bastions.paint(ghost, err === null); }
    zone.mark(good?.cells ?? [], err === null || err === 'cost');
    hud.placing('baluarte', err, mouse, undefined, false, !!fresh);
  };
  /** Roda o edifício um quarto de volta. */
  const turnGhost = () => {
    if (!ghost || !placingType) return;
    turned = (facing + 1) % 4;
    if (aim) moveGhost(aim.x, aim.z, aim.mouse);
  };

  // ---------- Estradas e muralhas à mão ----------

  const startTool = (what: Tool, mode: 'make' | 'erase') => {
    stopPlacing();
    hud.select(null);
    tool = { what, mode }; rig.drawing = rig.holding = true;
    showGrid();
    rig.setCursor('crosshair');
    if (what === 'muralha') walling.open(mode === 'erase' ? 'erase' : 'box'); else hud.roadBar(mode);
  };
  /** Mostra o traço do começo até ao quadrado apontado (ou só esse quadrado). */
  const preview = (c: Cell) => {
    const { mode } = tool!, a = anchor ?? c;
    if (mode === 'erase') {
      const cells = game.elbows(a, c)[0];
      zone.mark(cells.filter(k => game.streets.has(k)), false);
      return { cells, ok: true };
    }
    const p = game.roadPlan(a, c);
    zone.mark(p.cells, p.ok);
    hud.roadBar('make', p.ok ? null : game.cellError('rua', p.cells.find(k => !game.streets.has(k) && game.cellError('rua', k) !== null) ?? keyOf(...c)) ?? 'wall');
    return p;
  };
  const finish = (c: Cell) => {
    const p = preview(c), { mode } = tool!;
    if (mode === 'erase') {
      const e = game.unpave(p.cells);
      if (e && e !== 'none') hud.toast(tk('e_' + e), 'bad');
    } else if (!p.ok) { hud.toast(t('noRoad'), 'bad'); return false; } else game.pave(p.cells);
    save();
    { const q = game.grid.center(...c); sound.play('pousar', q.x, q.z, 0.7); }
    zone.mark([], true);
    hud.roadBar(mode);
    return true;
  };
  /** Carregar e arrastar faz logo o traço; com cliques, o primeiro começa e cada um dos seguintes acrescenta um troço. */
  const toolDown = (c: Cell) => { drawing = { fresh: !anchor }; anchor ??= c; preview(c); };
  const toolUp = (c: Cell) => {
    if (!drawing || !anchor) return;
    const { fresh } = drawing, moved = c[0] !== anchor[0] || c[1] !== anchor[1];
    drawing = null;
    if (moved) { if (finish(c)) anchor = fresh || tool!.mode === 'erase' ? null : c; else if (fresh) anchor = null; }
    else if (tool!.mode === 'erase') { finish(c); anchor = null; } else if (!fresh) { anchor = null; preview(c); }
  };
  const walling = new WallPlan({
    scene, game, hud, rig, zone, ramparts: view.ramparts, height: (x, z) => view.ground(x, z), save, close: () => stopPlacing(),
    sound: at => sound.play('pousar', at.x, at.z, 0.7),
    cellAt: (x, y) => { const r = scene.getEngine().getRenderingCanvas()!.getBoundingClientRect(), q = scene.createPickingRay(x - r.left, y - r.top, null, cam), p = terrain.raycast(q.origin, q.direction); return p && game.grid.cellAt(p.x, p.z); }
  });
  hud.addWall(walling.nodes);

  /** Tocaram num edifício: salta e ouve-se o que lá se faz. */
  const VOICE: Partial<Record<BuildingType, string>> = { igreja: 'sineta', quinta: 'galinha', lenhador: 'machado', corticeiro: 'cortica', pedreira: 'pedra', fundicao: 'bigorna', moinho: 'ranger', mercado: 'moeda', cavalos: 'chocalho', quartel: 'espada', tiro: 'seta', camara: 'sineta' };
  const greet = (id: number) => {
    const b = game.s.buildings.find(q => q.id === id);
    if (!b || b.built < 1) return;
    view.nudge(id); sound.play(VOICE[b.type] ?? 'toque', b.x, b.z, 0.7);
  };

  const pickGround = () => {
    const r = scene.createPickingRay(scene.pointerX, scene.pointerY, null, cam);
    return terrain.raycast(r.origin, r.direction);
  };

  const command = new Command({
    scene, canvas: scene.getEngine().getRenderingCanvas()!, game, view, rig, hud, pickGround,
    busy: () => !!placingType || !!tool || !!posting || hud.modalOpen, sound: (what, at) => sound.play(what, at.x, at.z, 0.8), save
  });
  if (fine()) hud.addPick(command);
  let hoverAt = 0;
  const cellHere = (): Cell | null => { const p = pickGround(); return p && game.grid.cellAt(p.x, p.z); };
  /** O mapa mexeu-se debaixo do rato parado: volta a apontar. */
  let seenAt = '';
  const reaim = () => {
    if (!placingType && !tool && !posting) return;
    const at = [cam.alpha, cam.radius, cam.target.x, cam.target.z].map(v => v.toFixed(2)).join();
    if (at === seenAt) return;
    seenAt = at;
    if (rig.dragging || !hud.pointing) return;
    if (walling.mode) walling.move(cellHere()); else if (tool) { const c = cellHere(); if (c) preview(c); } else if (posting?.at) { const p = pickGround(); if (p) movePost(p.x, p.z, true); } else if (aim?.mouse) { const p = pickGround(); if (p) moveGhost(p.x, p.z, true); }
  };
  /** O que se acabou de escolher fica no sítio sugerido enquanto o rato não se afastar do botão de confirmar. */
  const still = (e: PointerEvent) => {
    if (!fresh) return false;
    const d = hud.toPlace(e.clientX, e.clientY);
    fresh.near = Math.min(fresh.near, d);
    if (d < Math.min(260, fresh.near + 60)) return true;
    fresh = null;
    return false;
  };
  // Um toque no mapa acaba no mapa: sem isto, o clique que o telemóvel manda a seguir caía no painel que entretanto apareceu por baixo do dedo.
  scene.getEngine().getRenderingCanvas()!.addEventListener('touchend', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  scene.onPointerObservable.add(info => {
    const ev = info.event as PointerEvent, mouse = ev.pointerType === 'mouse';
    if (info.type === PointerEventTypes.POINTERTAP && rig.dragged) return; // foi um puxão no mapa, não um clique
    if (walling.mode) {
      if (rig.pinching || ev.isPrimary === false) { walling.cancel(); return; }
      if (info.type === PointerEventTypes.POINTERDOWN && !ev.button) { const c = cellHere(); if (c) walling.down(c); }
      else if (info.type === PointerEventTypes.POINTERUP && !ev.button) walling.up(cellHere());
      else if (info.type === PointerEventTypes.POINTERMOVE && (ev.buttons === 1 || (mouse && !ev.buttons))) walling.move(cellHere());
      else if (info.type === PointerEventTypes.POINTERTAP && ev.button === 2 && !walling.drop()) stopPlacing();
      return;
    }
    if (tool) {
      if (rig.pinching || ev.isPrimary === false) { // dois dedos: é para mexer o mapa
        if (drawing) { if (drawing.fresh) anchor = null; drawing = null; zone.mark([], true); }
        return;
      }
      if (info.type === PointerEventTypes.POINTERDOWN && !ev.button) {
        const c = cellHere(); if (c) toolDown(c);
      } else if (info.type === PointerEventTypes.POINTERUP && !ev.button) { const c = cellHere(); if (c) toolUp(c); else drawing = null; }
      else if (info.type === PointerEventTypes.POINTERMOVE && (drawing || (mouse && !ev.buttons))) { const c = cellHere(); if (c) preview(c); }
      else if (info.type === PointerEventTypes.POINTERTAP && ev.button === 2) { if (anchor) { anchor = null; zone.mark([], true); } else stopPlacing(); }
      return;
    }
    // Com o dedo, agarra-se o edifício e arrasta-se; fora dele, o dedo puxa o mapa.
    if (grip && (rig.pinching || ev.isPrimary === false)) { grip = null; rig.drawing = false; return; }
    if (info.type === PointerEventTypes.POINTERDOWN && !mouse && ghost?.isEnabled() && placingType && !BUILDINGS[placingType].stages && !rig.pinching) {
      const p = pickGround(), g = ghost.position;
      if (p && Math.hypot(p.x - g.x, p.z - g.z) < Math.max(CELL * 2, cam.radius * 0.07)) { grip = { dx: g.x - p.x, dz: g.z - p.z }; rig.drawing = true; }
    } else if (grip && info.type === PointerEventTypes.POINTERMOVE) { const p = pickGround(); if (p) { fresh = null; moveGhost(p.x + grip.dx, p.z + grip.dz, false); } return; }
    else if (grip && info.type === PointerEventTypes.POINTERUP) { grip = null; rig.drawing = false; }
    if (info.type === PointerEventTypes.POINTERTAP) {
      if (ev.button > 0) { if (ev.button === 2 && !command.active) stopPlacing(); return; }
      if (command.active && (ev.shiftKey || rig.drawing)) return; // está a escolher soldados
      if (placingType && BUILDINGS[placingType].stages) return; // confirma-se na barra
      const p = pickGround();
      if (!p) return;
      if (posting) { // um toque chega; só um ataque com poucas hipóteses pede outro
        const same = !fresh && posting.ask && posting.foe;
        fresh = null;
        movePost(p.x, p.z, mouse);
        if (!posting.ask || (same && same === posting.foe)) confirmPost();
        return;
      }
      if (!placingType) {
        if (mouse && command.click(ev)) return;
        const sign = view.signs.at(ev.clientX, ev.clientY, mouse ? 12 : 22), id = sign ?? view.buildingAt(p.x, p.z);
        // Quem anda na rua responde a quem lhe toca.
        if (sign === null && village.tap(ev.clientX, ev.clientY, mouse, id !== null)) { if (hud.busy) hud.select(null); return; }
        village.hush();
        if (id !== null) greet(id);
        // Carregar numa muralha abre o desenho dela, para a mudar, cancelar ou apagar.
        if (id === null && !hud.busy && walling.has(game.grid.cellAt(p.x, p.z))) startTool('muralha', 'make');
        else { const mark = id === null && !hud.busy ? landmark(p) : null; if (mark) visit(mark); else hud.select(id); }
        return;
      }
      // Com rato, um clique constrói; com o dedo, o primeiro toque escolhe e o segundo no mesmo sítio confirma.
      const c = spot && spot !== 'marcado' && game.grid.center(spot.i, spot.j), hit = (q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z) < CELL * 1.5;
      const again = !mouse && c && (hit(c) || (!!aim && hit(aim)));
      if (!again) { fresh = null; moveGhost(p.x, p.z, mouse); }
      if (mouse || again) build(ev.shiftKey);
    } else if (info.type === PointerEventTypes.POINTERMOVE && posting && mouse && !ev.buttons) {
      if (performance.now() - hoverAt < 40 || still(ev)) return;
      hoverAt = performance.now();
      const p = pickGround();
      if (p) movePost(p.x, p.z, true);
    } else if (info.type === PointerEventTypes.POINTERMOVE && placingType && mouse && !ev.buttons) {
      if (BUILDINGS[placingType].stages) return;
      if (still(ev)) return;
      const p = pickGround();
      if (p) moveGhost(p.x, p.z, true);
    } else if (info.type === PointerEventTypes.POINTERMOVE && mouse && !ev.buttons && performance.now() - hoverAt > 80) {
      hoverAt = performance.now();
      const p = pickGround();
      const id = p && view.buildingAt(p.x, p.z);
      rig.setCursor(p && (id !== null || landmark(p) || view.signs.at(ev.clientX, ev.clientY, 12) !== null || village.hover(ev.clientX, ev.clientY, false)) ? 'pointer' : 'grab');
    }
  });
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    // Esc larga o que se está a fazer; sem nada na mão, abre o menu.
    if (e.key === 'Escape' && !hud.asking && !hud.modalOpen && command.drop()) return;
    if (e.key === 'Escape' && walling.mode && !hud.modalOpen) { if (!walling.drop()) stopPlacing(); return; }
    if (e.key === 'Escape' && !hud.asking && !hud.closeModal()) { if (placingType || tool || posting || hud.busy) { stopPlacing(); hud.select(null); hud.closePanel(); } else hud.openMenu(); return; }
    if (e.key === 'h' || e.key === 'H') { if (!hud.modalOpen) hud.showMission(); return; }
    if (hud.modalOpen) return;
    if (e.ctrlKey || e.metaKey) { if (e.key.toLowerCase() === 'z' && !e.shiftKey) { if (!walling.mode || !walling.back()) undo(); e.preventDefault(); } return; }
    if (e.key === 'Enter' && walling.mode) walling.confirm(); else if (e.key === 'Enter' && (placingType || posting)) hud.cb.onConfirm();
    if (e.key === ' ' && !online) { setSpeed(speed ? 0 : 1); e.preventDefault(); }
    if (e.key === 'r' || e.key === 'R') turnGhost();
    if (e.key === 'b' || e.key === 'B') hud.toggleMenu();
    if (e.key === 't' || e.key === 'T') { if (posting) stopPlacing(); hud.openDefence(); }
    if (e.key === 'c' || e.key === 'C') command.toggle();
    if (e.key === 'm' || e.key === 'M') hud.toggleMap();
    if (e.key === 'p' || e.key === 'P') court.ask();
    if (e.key === 'f' || e.key === 'F') goSee(alarm.top ?? alarm.hots[0]);
  });

  const door = new Door(game, hud, scene, (x, z) => terrain.heightAt(x, z));
  const court = new Court(game, hud, id => { if (!game.charters.choose(id)) save(); });
  hud.addDoor(door, court);
  // A paisagem segue o calendário. Neva na serra; quanto mais baixa a terra, menos (em Elvas e Campo Maior, chove).
  const weather = new Weather(scene, settings.high), hallY = terrain.heightAt(vila.hall.x, vila.hall.z), cold = Math.max(0.1, Math.min(1, (hallY - 330) / 330));
  seen.low = hallY - 60; seen.high = hallY + 170;
  const showYear = () => { const q = game.season; showSeason(q.index, q.turn, cold); };
  showYear();
  const name = (type: BuildingType) => tk('b_' + type), post = place, goods = (l: Load[]) => haul(Object.fromEntries(l));
  const scape = new Soundscape(sound, game, view, view.animals, cam);
  /** Muda a época: bandeiras, tropa, e uma janela que conta o que aconteceu (com o relógio parado). */
  const moments: Moments = new Moments({
    root: hud.root, rig, cam,
    free: () => !online && !guide && !document.hidden && !hud.modalOpen && !placingType && !tool && !posting && lifting === null && !game.war.foes.length && !game.s.raids.length && !matchMedia('(prefers-reduced-motion: reduce)').matches,
    party: m => { const p = m.at(); village.party(70, Math.hypot(p.x - game.hall.x, p.z - game.hall.z) > 60 ? p : undefined, m.radius * 0.24); scape.feast(); view.troops.cheer(9); },
    pace: () => speed, setPace: v => setSpeed(v)
  });
  /** A Câmara vista de frente, com o largo e quem lá dança. */
  const square = () => { const f = -Math.PI / 2 - game.hall.rot; return { at: () => { const x = game.hall.x + Math.cos(f) * 13, z = game.hall.z + Math.sin(f) * 13; return new Vector3(x, terrain.heightAt(x, z), z); }, radius: innerWidth < innerHeight ? 82 : 60, alpha: f + 0.42 }; };
  /** Onde esteve o último arraial de um cerco. */
  let camped: { x: number; z: number } | null = null;
  const unbesieged = (relief: boolean): Moment => {
    const h = game.hall, c = camped ?? { x: h.x + 100, z: h.z }, d = Math.max(1, Math.hypot(c.x - h.x, c.z - h.z)), k = Math.min(0.6, 110 / d), x = h.x + (c.x - h.x) * k, z = h.z + (c.z - h.z) * k;
    return { over: t('moSiege'), title: t(relief ? 'moRelief' : 'moHeld'), at: () => new Vector3(x, terrain.heightAt(x, z), z), radius: 150, alpha: Math.atan2(h.z - c.z, h.x - c.x) + 0.3 };
  };
  const newEra = () => { flags.era(game.era); const was = speed; setSpeed(0); hud.era(game.era, () => setSpeed(was || 1)); save(); };
  const handleEvents = () => {
    const news = game.drainEvents();
    // Uma luta que acaba mal traz várias notícias de uma vez: juntam-se todas no mesmo painel.
    const lost = news.some(e => e.kind === 'raidWon' || e.kind === 'sacked'), dead = news.reduce((n, e) => n + (e.kind === 'killed' ? e.n : 0), 0), fell = lost && news.some(e => e.kind === 'hurt' && e.stage > 3);
    const grit = news.find(e => e.kind === 'gritHit'), hold = grit && grit.kind === 'gritHit' ? ` ${t('gritLoss', { n: grit.n, m: grit.left })}.` : '';
    const toll = dead ? t(dead > 1 ? 'ev_killed' : 'ev_killed1', { n: dead }) : '', also = (text: string) => (toll || hold ? `${text}.${toll ? ` ${toll}.` : ''}${hold}` : text);
    for (const e of news) {
      scape.event(e);
      switch (e.kind) {
        case 'raidIncoming': {
          // Por onde passam, deixam fumo: vê-se ao longe, do lado da raia.
          const r = game.s.raids.find(q => q.id === e.raidId); if (r) battle.burn(r.x, r.z);
          break; // (o painel do ataque é que o anuncia, e mais ninguém)
        }
        case 'raidFight': case 'reliefFight':
          // O painel de batalha já o anuncia; o tempo abranda para se ver, e a primeira luta de todas mostra-se sozinha.
          if (!online && speed > 1) { const was = speed; setSpeed(1); fast = was; }
          if (idle() && (e.kind === 'reliefFight' || (!session && game.s.raidsSurvived === 0 && game.s.raidCount <= 1))) { if (e.kind === 'reliefFight') seeRelief(); else seeRaid(); }
          break;
        case 'raidRepelled': won(t('ev_repelled', { n: e.lost })); view.troops.cheer(); break;
        case 'raidWon': {
          const v = { n: e.strength, d: e.defence };
          beaten(also(e.targetType === 'camara' ? t('ev_lostHall', v) : e.targetType === 'muralha' ? t('ev_breach', v) : t(fell ? 'ev_razed' : 'ev_lost', { ...v, b: name(e.targetType) })));
          break;
        }
        case 'hurt':
          if (e.stage > 3 && struck) battle.burn(struck.x, struck.z);
          if (!lost) hud.toast(e.stage > 3 ? t('ev_fell', { b: name(e.type) }) : t('ev_hurt', { b: name(e.type), s: tk('dm_' + e.stage) }), 'bad', e.stage > 3 ? undefined : { why: '', fix: { kind: 'look', id: e.buildingId } });
          break;
        case 'killed': if (!lost) hud.toast(toll, 'bad'); break;
        case 'lootBack': hud.toast(t('ev_lootBack', { x: haul(e.loot) }), 'gold'); break;
        case 'lootGone': hud.toast(t('ev_lootGone', { x: haul(e.loot) }), 'bad'); break;
        case 'mended': hud.toast(t('ev_mended', { b: name(e.type) }), 'good'); break;
        case 'trip': hud.toast(t('ev_trip', { x: Object.entries(e.get).map(([r, n]) => `${n} ${tk('r_' + r).toLowerCase()}`).join(', ') }), 'good'); break;
        case 'friend': hud.toast(`${tk('ev_friend_' + e.level)} ${tk('perk_' + e.level)}.`, 'gold'); break;
        case 'ask': door.update(); if (innerWidth >= 1024) hud.toast(t('ev_ask', { n: e.n, r: tk('r_' + e.res).toLowerCase() }), 'gold', undefined, EVENT_MEDAL.pedido); break;
        case 'askGone': hud.toast(t('ev_askGone')); break;
        case 'siege': if (idle()) seeRaid(); break;
        case 'siegeOver': moments.play(unbesieged(!!e.relief)); won(t(e.relief ? 'ev_relief' : 'ev_siegeOver')); view.troops.cheer(e.relief ? 12 : 4); break;
        case 'reliefComing': hud.toast(t('ev_reliefComes'), 'gold', { why: '', fix: { kind: 'relief' } }); break;
        case 'sortieWon': won(t('ev_sortieWon', { n: e.lost, x: goods(Object.entries(e.get) as Load[]) })); view.troops.cheer(); break;
        case 'sortieLost': beaten(t('ev_sortieLost', { n: e.lost, m: e.strength })); break;
        case 'fieldWon': won(t('ev_fieldWon', { n: e.lost, x: goods(Object.entries(e.get) as Load[]) || t('nothing') })); view.troops.cheer(); break;
        case 'fieldLost': beaten(t('ev_fieldLost', { n: e.lost, m: e.strength })); break;
        case 'retreat': alarm.over(false, t('ev_retreat', { n: e.lost, m: e.strength }), true); break;
        case 'upgraded': hud.toast(t('ev_upgraded', { b: name(e.type), x: levelName(e.type, e.level).toLowerCase() }), 'good'); break;
        case 'postOurs': hud.toast(t('ev_postOurs', { o: post(e.post), m: game.castile!.reach(e.post) }), 'gold'); break;
        case 'postJoin': hud.toast(t('ev_postJoin', { o: post(e.post), n: e.men }), 'good'); break;
        case 'postTheirs': hud.toast(t('ev_postTheirs', { o: post(e.post) }), 'bad', { why: '', fix: { kind: 'raia', id: e.post } }); break;
        case 'postHeld': hud.toast(t('ev_postHeld', { o: post(e.post), n: e.lost ?? 0 }), 'good'); break;
        case 'postLost': hud.toast(t('ev_postLost', { o: post(e.post) }), 'bad', { why: '', fix: { kind: 'raia', id: e.post } }); break;
        case 'postWon': hud.toast(t('ev_postWon', { o: post(e.post), n: e.lost ?? 0 }), 'gold'); break;
        case 'postFail': hud.toast(t(isTown(e.post) ? 'ev_townFail' : 'ev_postFail', { o: post(e.post), n: e.lost ?? 0, m: e.men }), 'bad'); break;
        case 'townWon': hud.toast(t('ev_townWon', { o: post(e.post), n: e.lost ?? 0 }) + (game.castile!.s.posts.some(p => p.town && p.side === 'deles') ? ` ${t('ev_fear')}` : ''), 'gold'); view.troops.cheer(); break;
        case 'conquest': hud.toast(t('ev_conquest'), 'gold'); view.troops.cheer(); break;
        case 'mounted': hud.toast(t('ev_mounted', { n: e.guns }), 'good'); break;
        case 'gunLost': hud.toast(e.n ? t('ev_gunLost', { n: e.n }) : t('ev_gunsOut'), e.n ? 'good' : 'gold'); break;
        case 'breach': hud.toast(t('ev_breachGuns', { n: e.n }), 'bad', { why: '', fix: { kind: 'raid' } }); break;
        case 'era': flags.era(game.era); moments.play({ over: t('moEra'), title: tk('era_' + ERAS[game.era].id), ...square(), then: newEra }); break;
        case 'villageGrew': if (!(quick && innerWidth < 1024) && (e.size === 3 || e.size === 6) && !alarm.hots.some(h => h.home)) hud.toast(t(e.size === 3 ? 'ev_grew' : 'ev_walls', { v: sites.villages.find(q => q.id === e.village)!.name }), 'info', { why: '', fix: { kind: 'raia' } }); break;
        case 'bandHome': hud.toast(t('ev_back', { n: e.men })); break;
        case 'truceOver': hud.toast(t('ev_truceOver'), 'bad'); break;
        case 'walled': hud.toast(t('ev_walled', { n: e.n }), 'gold'); break;
        case 'begun': hud.toast(t('ev_begun', { b: name(e.type) })); break;
        case 'built':
          if (e.type === 'castelo') {
            // Cada fase tem festa; a última tem uma cena.
            const n = game.s.buildings.filter(b => b.type === 'castelo' && b.built >= 1).length, p = view.heart('castelo') ?? game.hall, all = n >= BUILDINGS.castelo.stages!;
            moments.play({ over: t(all ? 'moCastle' : 'moStage', { n, of: BUILDINGS.castelo.stages! }), title: tk('b_castelo'), at: () => new Vector3(p.x, terrain.heightAt(p.x, p.z), p.z), radius: innerWidth < innerHeight ? 190 : 140, alpha: Math.atan2(game.hall.z - p.z, game.hall.x - p.x) + 0.35, quiet: !all });
          }
          if (!guide) hud.toast(t('ev_built', { b: name(e.type) }), 'good'); break;
        case 'recruited': recruited(e.corps, e.buildingId); break;
        case 'standLost': hud.toast(t('ev_standLost', { c: corpsName(e.corps, game.era).toLowerCase() }), 'bad'); break;
        case 'charterDue': court.update(); break;
        case 'charter': court.update(); hud.charter(); hud.toast(court.news(e.id), 'gold', undefined, CHARTER_MEDAL[e.id]); sound.play('pousar', vila.hall.x, vila.hall.z); view.troops.cheer(3); break;
        case 'joined': hud.toast(t('ev_joined'), 'gold'); break;
        case 'goal': if (hud.guided('goals')) hud.toast(t('ev_goal', { g: tk('g_' + game.goals[e.index].id) }), 'gold'); break;
        case 'fell': save(); fall(); break;
        case 'victory': if (chapter) { markWon(chapter.id, game.s.time / 60); markLevel(chapter.id, game.s.level ?? 'normal'); } save(); moments.play({ over: t('moWin'), title: tk(chapter ? 'winTitle' : 'win_' + (game.s.path ?? 'vila')), ...square(), then: () => { setSpeed(0); hud.victory(() => setSpeed(1)); } }); break;
        case 'march': hud.toast(t('ev_march', { p: rivals!.name(e.from), n: e.men, t: clock(e.seconds) }), 'bad', stronger(game)); break;
        case 'held': won(t('ev_held', { p: rivals!.name(e.from), n: e.lost })); view.troops.cheer(); break;
        case 'sacked': beaten(also(e.gate ? t('ev_sackGate', { p: rivals!.name(e.from) }) : t('ev_sacked', { p: rivals!.name(e.from), x: goods(e.loot) || t('nothing') }))); break;
        case 'duel': hud.toast(t(e.result === 1 ? 'ev_won' : e.result ? 'ev_noFight' : 'ev_beaten', { p: rivals!.name(e.to), n: e.men, l: e.lost, x: goods(e.loot) || t('nothing') }), e.result === 1 ? 'gold' : e.result ? 'info' : 'bad'); break;
        case 'partyBack': hud.toast(t('ev_back', { n: e.men })); break;
        case 'peaceAsk': hud.toast(t('ev_peaceAsk', { p: rivals!.name(e.from) }), 'info', { why: '', fix: { kind: 'rivals' } }); break;
        case 'peaceOn': hud.toast(t('ev_peaceOn', { p: rivals!.name(e.from), m: RIVAL.truce / 60 }), 'good'); break;
        case 'swapAsk': hud.toast(t('ev_swapAsk', { p: rivals!.name(e.from) }), 'info', { why: '', fix: { kind: 'rivals' } }); break;
        case 'swapOn': hud.toast(t('ev_swapOn', { p: rivals!.name(e.from) }), 'good'); break;
        case 'swapOff': hud.toast(t('ev_swapOff', { p: rivals!.name(e.from) })); break;
        case 'trophy': {
          const x = tk('tr_' + e.id), p = e.from && rivals!.name(e.from);
          hud.toast(e.got ? t(p ? 'ev_trophyTook' : 'ev_trophyGot', { p: p ?? '', x }) : t(p ? 'ev_trophyLost' : 'ev_trophyGone', { p: p ?? '', x }), e.got ? 'gold' : 'bad', { why: '', fix: { kind: 'scores' } }, TROPHY_MEDAL[e.id]);
          if (e.got) sound.play('pousar', vila.hall.x, vila.hall.z);
          break;
        }
        case 'shieldOver': hud.toast(t('ev_shieldOver'), 'bad'); break;
        case 'season': if (!alarm.hots.some(h => h.home)) hud.toast(t('ev_season', { s: tk('a_' + SEASONS[e.index].id), d: tk('sd_' + SEASONS[e.index].id) }), 'info', undefined, SEASON_MEDAL[e.index]); break;
        case 'happening': door.update(); if (innerWidth >= 1024) hud.toast(`${t('hAsk')}: ${tk('h_' + e.id)}`, 'gold', undefined, EVENT_MEDAL[e.id]); break;
        case 'chosen': door.told(e.id, e.choice, e.luck, e.auto); break;
        case 'spellOver': hud.toast(t('spellOver', { s: tk('sp_' + e.id).toLowerCase() })); break;
        case 'hunger': hud.toast(t('ev_hunger'), 'bad', hud.remedy('hunger')); break;
      }
    }
  };

  /** De quatro em quatro minutos guarda-se um ponto de regresso, se a vila estiver bem: serve se ela cair. */
  const BACK_KEY = `${SAVE_KEY}.antes`, BACK = { every: 240, keep: 4, gap: 180, least: 45 };
  type Mark = { at: number; save: string };
  const marks = (): Mark[] => { try { return JSON.parse(store.get(BACK_KEY) ?? '[]'); } catch { return []; } };
  let marked = marks().at(-1)?.at ?? -Infinity;
  if (marked > game.s.time) { store.remove(BACK_KEY); marked = -Infinity; } // são de outra partida
  const mark = () => {
    if (session || game.s.fallen || game.s.time - marked < BACK.every || game.war.foes.length || game.grit.value < BACK.least || game.s.starving) return;
    marked = game.s.time;
    store.set(BACK_KEY, JSON.stringify([...marks().filter(q => q.at < marked), { at: marked, save: game.serialize() }].slice(-BACK.keep)));
  };
  /** A vila caiu: a janela conta porquê e deixa voltar atrás. */
  const fall = () => {
    setSpeed(0); stopPlacing(); hud.select(null);
    const l = marks(), back = l.filter(q => q.at <= game.s.time - BACK.gap).at(-1) ?? l[0];
    hud.fallen({
      back: back && { minutes: Math.max(1, Math.round((game.s.time - back.at) / 60)), go: () => { over = true; store.set(SAVE_KEY, back.save); store.set(BACK_KEY, JSON.stringify(l.filter(q => q.at <= back.at))); again(here); } },
      again: () => hud.cb.onNewGame(),
      easy: chosen() === 'facil' ? undefined : () => { setLevel('facil'); hud.cb.onNewGame(); },
      title: () => hud.cb.onTitle()
    });
  };
  const advance = (max: number) => {
    let lag = session!.elapsed - gap - game.s.time;
    if (lag > CATCH_UP) { gap += lag - CATCH_UP; lag = CATCH_UP; }
    for (let n = 0; n < max && lag >= STEP && !session!.fin; n++, lag -= STEP) game.step(STEP);
    session!.reach(scoreOf(game).total, RIVAL.points, RIVAL.hold);
  };
  let ended = false, cut = 0, near100: string | null = null;
  /** Alguém chegou aos pontos da vitória, ou perdeu-os. */
  const race = () => {
    const l = session!.leader, who = l && !session!.fin ? l.id : null, left = clock(Math.min(RIVAL.hold, Math.max(0, RIVAL.hold - (session!.elapsed - (l?.top ?? 0)))));
    if (who === near100) return;
    if (who) { hud.toast(l!.me ? t('topMe', { t: left }) : t('topThey', { p: l!.name, t: left }), l!.me ? 'gold' : 'bad', l!.me ? undefined : { why: '', fix: { kind: 'scores' } }); sound.cue(l!.me ? 'built' : 'lost'); }
    else if (!session!.fin) { const p = session!.players.get(near100!); hud.toast(p ? t('topLostThey', { p: p.name }) : t('topLostMe'), p ? 'good' : 'bad'); }
    near100 = who;
  };
  if (session) setInterval(() => {
    // Sem ligação a vila continua a correr; avisa-se se passar de uns segundos, e outra vez quando volta.
    if (session.connected) { if (cut > 6) hud.toast(t('roomRejoin'), 'good'); cut = 0; }
    else if (++cut === 7 && !ended) hud.toast(t('roomDrop'), 'bad');
    race();
    if (session.replaced && !ended) { ended = over = true; hud.message(t('roomTwice'), () => again('sala')); }
    if (document.hidden) { advance(CATCH_UP / STEP); handleEvents(); }
    if (session.fin && !ended) { ended = true; handleEvents(); forget(); over = true; hud.results(); sound.cue(session.fin.id === session.id ? 'victory' : 'lost'); }
  }, 500);

  // Quem trabalha onde os inimigos vão chegar sai da oficina a correr, e volta para lá no fim. Num cerco, a vida continua do lado de dentro.
  const calm = () => game.war.besieged && !game.s.raids.some(r => r.fight && !r.fight.relief), inside = (p: { x: number; z: number }) => game.walls.inner.has(keyOf(...game.grid.cellAt(p.x, p.z)));
  const scare = () => {
    const C = game.castile, l = [...game.s.raids, ...(C?.s.bands.filter(b => !b.ours) ?? [])].map(r => ({ x: r.x, z: r.z, r: 95 })), c = game.war.column;
    if (c) l.push({ x: c.x, z: c.z, r: 95 });
    // Com os portões fechados, nas estradas à volta da vila também não anda ninguém.
    if (game.havoc.ringing) l.push({ x: game.hall.x, z: game.hall.z, r: 60 + Math.max(120, game.walls.span([0, 0]) * CELL * 1.42) });
    return l;
  };
  const village = new Village(scene, look, game, view, roads, cam, sound);
  view.onDone = b => village.cheer(b);
  const shelter: Shelter = { on: game.havoc.ringing && !calm(), foes: [], out: () => village.folk.clear(), doors: () => game.s.buildings.flatMap(b => (b.built >= 1 && ((b.workers && (shelter.on ? game.havoc.idle(b) : true)) || b.type === 'casa') ? Array.from({ length: Math.min(2, b.workers || 1) }, () => ({ x: b.x, z: b.z })) : [])).slice(0, 80), way: p => game.homeward(p) };
  view.ramparts.passing = p => view.troops.through(p) || townLife.running(p, 9);
  let hudTimer = 0, saveTimer = 0;
  // As imagens do que ainda não se vê chegam enquanto se joga: as desta época e, passado um bocado, as da seguinte.
  let since = 0, age = game.era, asked = -1;
  const dress = (dt: number) => {
    if (age !== game.era) { age = game.era; since = 0; }
    since += dt;
    const era = Math.min(2, age + Number(since > AHEAD));
    if (since > 1.5 && asked !== era) skins.later(arrivals(asked = era, skins.names()));
  };
  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(0.25, scene.getEngine().getDeltaTime() / 1000), pace = hud.waiting && !online ? 0 : speed;
    dress(dt); showHour(game.s.time);
    table?.advance(dt * pace);
    if (session) advance(40);
    else { acc += dt * pace; for (let n = 0; acc >= STEP && n < 40; n++) { game.step(STEP); acc -= STEP; } }
    view.sync(dt * (pace ? 1 : 0)); view.signs.sync(dt, cam.radius, moments.on); moments.sync(dt);
    const siege = game.war.camp; if (siege) camped = { x: siege.x, z: siege.z };
    scape.sync(dt, dt * (pace ? 1 : 0));
    rivalTowns?.sync(dt, scoreOf(game).total);
    frontier?.sync(dt);
    showGrid(); reaim();
    walling.sync(); orders.sync(cam.radius); command.sync(dt, view.figScale);
    mini.sync(dt);
    const sc = Math.max(1.0, Math.min(2.2, cam.radius / 110));
    shelter.on = game.havoc.ringing && !calm(); shelter.foes = scare();
    townLife.sync(dt * (pace ? 1 : 0), sc, shelter);
    village.sync(dt, dt * (pace ? 1 : 0), sc, townLife.empty ? 0 : game.s.settlers, shelter.foes, game.war.besieged ? inside : undefined);
    flags.sync(dt * (pace ? 1 : 0));
    weather.sync(pace ? dt : 0, cam.target, cam.radius, game.happenings.spells.some(q => q.id === 'chuva'));
    butterflies.sync(dt * (pace ? 1 : 0), cam.target, cam.radius);
    birds.sync(dt * (pace ? 1 : 0), Math.max(1, Math.min(2, cam.radius / 260)));
    const tick = (hudTimer += dt) > 0.25;
    if (tick) { hudTimer = 0; hud.update(); game.happenings.quiet = game.charters.quiet = !!guide; handleEvents(); mark(); door.update(); court.update(); showYear(); if (!hud.modalOpen) guide?.update(0.25); }
    guide?.sync(); door.sync();
    syncFights(dt, !!pace, tick);
    if ((saveTimer += dt) > (online ? 6 : 20)) { saveTimer = 0; save(); }
  });
  addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('pagehide', save);

  /** Mestre Vasco ensina os primeiros gestos; `calm`: a vila já vai adiantada, por isso não se esconde nada. */
  const startGuide = (at: number, calm = false) => {
    guide?.end(true);
    guide = new Guide(game, hud, scene, {
      watch: () => ({ x: cam.target.x, z: cam.target.z, radius: cam.radius }),
      hand: () => tool?.what ?? (lifting === null ? placingType : null),
      pick: type => hud.cb.onPick(type),
      aim: l => offer(l),
      look: (x, z, r) => rig.flyTo(new Vector3(x, terrain.heightAt(x, z), z), r),
      height: (x, z) => terrain.heightAt(x, z), speed: () => speed,
      cheer: () => sound.cue('built'),
      // Já sabe jogar: agora diz-se-lhe como se ganha e como se perde.
      over: skipped => { guide = null; if (skipped) hud.toast(t('guideGone')); else if (!hud.modalOpen) hud.showMission(); }
    }, at, calm);
  };

  // Quem nunca jogou entra logo no guia. A quem já sabe, ou num capítulo, a abertura diz onde se está, com o relógio parado. Quem deixou o guia a meio continua onde ia.
  const half = guideAt();
  home(0);
  if (session) { if (!saved) hud.roomIntro(); }
  else if (game.s.fallen) fall();
  else if (!saved && !chapter && !quick && !guideDone() && !new URLSearchParams(location.search).has('novo')) startGuide(0);
  else if (!saved && !new URLSearchParams(location.search).has('novo')) { setSpeed(0); hud.intro(g => { setSpeed(1); if (g) startGuide(0); else keepGuide(null); }, guideDone()); }
  else if (saved && half !== null && !game.s.won) startGuide(half);
  else if ((chapter || quick) && game.s.won) { setSpeed(0); hud.victory(() => setSpeed(1)); } // voltou a um capítulo já ganho

  // Atalho para testes e depuração.
  (window as unknown as { raiaGame: unknown }).raiaGame = { get guide() { return guide; }, moments, square, table, door, court, flags, session, rivals, rivalTowns, frontier, see, sound, game, view, village, hud, zone, setSpeed, startPlacing, startMove, startPost, movePost, confirmPost, charge, sally, stand, undo, mini, alarm, startTool, walling, fix, moveGhost, turnGhost, build, focus: (x: number, z: number) => cam.target.copyFrom(new Vector3(x, terrain.heightAt(x, z), z)) };
  // Escondido, o jogo já está gravado (e outro separador pode ter seguido com a partida): só se deixa de gravar por cima.
  return { hud, keep: save, leave: () => { if (online) return false; over = true; return true; } };
}
