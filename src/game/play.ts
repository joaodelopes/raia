import { Scene, PointerEventTypes, Mesh, Vector3 } from '@babylonjs/core';
import { Game, GameState } from '../sim/game';
import { BUILDINGS, BuildingType, RESOURCES, START_STOCK } from '../sim/data';
import { Terrain } from '../terrain';
import { insidePoly } from '../vegetation';
import { BuildZone } from './zone';
import { Bastions } from './bastions';
import type { BastionLot } from '../sim/bastion';
import { GameView } from './view';
import { TownLife } from './townlife';
import { Birds, Butterflies } from './birds';
import { Flags } from '../flags';
import { Hud, type HudSettings, type Tool } from './hud';
import { stronger, type Fix } from '../sim/advice';
import { TRADE } from '../sim/trade';
import { Sound } from '../audio/sound';
import { Soundscape } from './soundscape';
import type { RtsCamera } from '../camera';
import { store } from '../store';
import { clock, isTown, namePlaces, place, tk, t, type Key } from '../i18n';
import { castleDistance, wallDistance, type Settlement } from '../settlement';
import { CELL, keyOf, type Cell, type Lot } from '../sim/grid';
import type { Look } from '../look';
import type { HouseKit } from '../models';
import type { Roads } from '../roads';
import type { Vegetation } from '../vegetation';
import { join } from '../net/room';
import type { Session } from '../net/session';
import { RIVAL, type Load } from '../sim/rivals';
import { scoreOf } from '../sim/score';
import { SEATS } from '../sim/seats';
import { ROOM_KEY, SOLO_KEYS, again, type RoomSave } from './lobby';
import { RivalTowns, rgb } from './rivaltowns';
import { Frontier } from './frontier';
import type { TownScene } from './towns';
import { MARVAO } from '../sim/castile';
import { CHAPTERS, inherited, type Chapter } from '../sim/chapters';
import type { Stock } from '../sim/data';
import { chapterSave, markWon, nextChapter, wonList } from '../campaign';
import { level as chosen, markLevel } from '../level';

/** Na sala, segundos que se recuperam de seguida depois de a página estar parada; o resto perde-se. */
const CATCH_UP = 120;
/** O que o jogo precisa de saber da sala. */
export interface RoomPlay { session: Session; saved?: GameState; gap?: number; full: Terrain }
const STEP = 0.1; // passo fixo da simulação (s)
const sum = (a: Partial<Stock>, b: Partial<Stock>): Partial<Stock> => Object.fromEntries(RESOURCES.map(r => [r, (a[r] ?? 0) + (b[r] ?? 0)]));

/** Junta simulação, desenho e interface; trata de toques, gravação e do relógio do jogo. */
export function startGame(scene: Scene, rig: RtsCamera, terrain: Terrain, vila: Settlement, others: Settlement[], look: Look, roads: Roads, veg: Vegetation, fort: HouseKit | undefined, settings: HudSettings, room?: RoomPlay, level: { chapter?: Chapter; castile?: { x: number; z: number }; canal?: (x: number, z: number) => number } = {}) {
  const cam = rig.cam, { chapter } = level;
  // Cada capítulo tem a sua gravação; no jogo livre, a antiga passa para a grelha ao abrir.
  const [SAVE_KEY, OLD_KEY] = chapter ? [chapterSave(chapter.id), undefined] : SOLO_KEYS;
  const gift = chapter ? inherited(chapter.id, wonList()) : {}, sites = chapter?.raia ?? MARVAO;
  // Castela fica a nascente (num capítulo, para onde o mapa disser): as incursões avistam-se a 1300 m da Câmara, a uns minutos de marcha.
  const beyond = level.castile ?? { x: terrain.xMax, z: vila.summit.z - 400 }, east = Math.atan2(beyond.z - vila.hall.z, beyond.x - vila.hall.x);
  const raidSpawn = { x: vila.hall.x + Math.cos(east) * 1300, z: vila.hall.z + Math.sin(east) * 1300 };
  // Os lugares da sala mais perto da fronteira: aparecem na beira do mapa.
  { const k = Math.min(1, (terrain.xMax - 60 - vila.hall.x) / Math.max(1, raidSpawn.x - vila.hall.x)); raidSpawn.x = vila.hall.x + (raidSpawn.x - vila.hall.x) * k; raidSpawn.z = vila.hall.z + (raidSpawn.z - vila.hall.z) * k; }
  const towns = [vila, ...others];
  const near = (s: Settlement, x: number, z: number) => Math.hypot(x - s.center.x, z - s.center.z) < s.radius + 300;
  const ground = {
    slope: (x: number, z: number) => terrain.slopeAt(x, z),
    inBounds: (x: number, z: number) => x > terrain.xMin + 50 && x < terrain.xMax - 50 && z > terrain.zMin + 50 && z < terrain.zMax - 50,
    height: (x: number, z: number) => terrain.heightAt(x, z),
    blocked: (x: number, z: number, r: number) => others.some(s => near(s, x, z)
        && (insidePoly(s.wall, x, z, r + 7) || s.outer.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (r + 8) ** 2)))
      || (terrain.water ? terrain.water.distToWater(x, z) < r : false) || (level.canal ? level.canal(x, z) < r + 1 : false),
    trail: (x: number, z: number, r: number) => roads.trail(x, z, r),
    // O cume é do castelo; a muralha pode encostar-se à cerca dele.
    reserved: (x: number, z: number, r: number) => near(vila, x, z) && castleDistance(vila, x, z) < r + 5,
    // Na sala, cada um constrói do seu lado: a terra é de quem está mais perto.
    foreign: room && ((x: number, z: number) => { const d = Math.hypot(x - vila.hall.x, z - vila.hall.z); return SEATS.some((q, k) => k !== room.session.seat && Math.hypot(x - q.x, z - q.z) < d); }),
    castle: (x: number, z: number) => near(vila, x, z) && castleDistance(vila, x, z) < 3,
    castleGate: vila.castleGate,
    trace: vila.wall,
    streets: roads.streets,
    raia: room ? undefined : sites, // a sós, há Castela do outro lado…
    eras: room ? undefined : chapter?.eras ?? { from: 0, to: 2 }, // … e o tempo passa da Idade Média ao século XVII
    level: room ? undefined : chosen(), goals: chapter?.goals, growth: chapter?.growth, finale: chapter?.finale,
    // Os capítulos já ganhos ajudam os outros a começar.
    start: chapter && { ...chapter.start, stock: sum(chapter.start?.stock ?? START_STOCK, gift) },
    site: (_type: BuildingType, k: number) => vila.stages[k] ?? vila.hall
  };
  let saved = room?.saved;
  if (!room) try { const raw = store.get(SAVE_KEY) ?? (OLD_KEY && store.get(OLD_KEY)); if (raw) saved = JSON.parse(raw); } catch { /* gravação estragada: começa de novo */ }
  if (ground.raia) namePlaces(ground.raia.villages);
  const game = new Game(vila.hall, raidSpawn, ground, saved), session = room?.session;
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
  let placingType: BuildingType | null = null;
  let ghost: Mesh | null = null;
  /** Lote onde se vai construir ('marcado' nas obras com sítio certo). */
  let spot: Lot | 'marcado' | null = null;
  /** Último ponto apontado, e a rotação escolhida pelo jogador (null = virado para a rua). */
  let aim: { x: number; z: number; mouse: boolean } | null = null;
  let turned: number | null = null, facing = 0;
  /** Encaixe que já está à vista (não se refaz enquanto o rato anda no mesmo lote). */
  let shown = '';
  /** Ferramenta de desenhar no chão (estradas ou muralhas): fazer ou apagar, e o quadrado onde o traço começa. */
  let tool: { what: Tool; mode: 'make' | 'erase' } | null = null;
  let anchor: Cell | null = null;
  let drawing: { fresh: boolean } | null = null;

  /**
   * Na sala o relógio é de todos: sem pausa nem velocidades, e com a página escondida o jogo continua (o browser só
   * deixa trabalhar de segundo a segundo). Quem perdeu tempo recupera até dois minutos.
   */
  let gap = session ? room.gap ?? (session.elapsed > 60 ? session.elapsed : 0) : 0;
  /** A recomeçar: já não se grava por cima. */
  let over = false;
  const save = () => {
    if (over) return;
    if (session) store.set(ROOM_KEY, JSON.stringify({ ticket: session.ticket(), gap, game: game.s } satisfies RoomSave)); else store.set(SAVE_KEY, game.serialize());
  };

  const stopPlacing = () => {
    if (ghost) view.disposeGhost(ghost);
    ghost = null; placingType = null; spot = null; aim = null; turned = null; shown = '';
    tool = null; anchor = null; drawing = null; rig.drawing = false;
    zone.hide(); view.showStage(null); hud.placing(null); rig.setCursor('grab');
  };
  /** A grelha acompanha a câmara enquanto se constrói. */
  const showGrid = () => {
    const kind = tool ? tool.what : placingType && !BUILDINGS[placingType].stages ? placingType : null;
    if (kind) zone.show(kind, cam.target.x, cam.target.z, 90 + cam.radius * 0.75);
  };
  const startPlacing = (type: BuildingType) => {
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
    showGrid();
    rig.setCursor('crosshair');
    hud.placing(type, game.affordable(BUILDINGS[type].cost) ? undefined : 'cost');
  };
  /** Constrói onde está o fantasma; com `again` fica pronto para pôr outro igual. */
  const build = (again = false) => {
    if (!placingType || !spot) return;
    const type = placingType, keep = turned, r = spot === 'marcado' ? game.place(type, 0, 0) : game.build(spot);
    if (typeof r === 'string') { hud.toast(tk('e_' + r), 'bad'); return; }
    sound.play('pousar', r.x, r.z);
    stopPlacing();
    save();
    if (again) { startPlacing(type); turned = keep; }
  };
  const home = () => rig.flyTo(new Vector3(vila.hall.x, terrain.heightAt(vila.hall.x, vila.hall.z), vila.hall.z), 150);
  const sound = new Sound();
  const hud = new Hud(game, {
    onPick: startPlacing,
    onTool: (what, mode) => startTool(what, mode),
    onTrace: () => drawTrace(),
    onFix: f => fix(f),
    onTrade(what, id) {
      const T = game.trade, q = T.s.trips.find(o => o.deal === id && !o.ready);
      if (what === 'send') { if (q) T.unload(q.id); else T.send(id!); }
      else if (what === 'repeat') T.s.repeat = T.s.repeat === id ? null : id!;
      else if (what === 'gift') { if (!T.gift()) hud.toast(t('ev_gift', { n: TRADE.gift.friend }), 'good'); }
      else if (what === 'help') { if (!T.help()) hud.toast(t('ev_help', { n: TRADE.ask.friend }), 'good'); }
      else truce();
      save();
    },
    onTurn: () => turnGhost(),
    onConfirm: () => build(),
    onCancel: stopPlacing,
    onDemolish(id) { game.demolish(id); save(); },
    onPause(id) { const b = game.s.buildings.find(q => q.id === id); if (b) b.paused = !b.paused; },
    onSpeed(v) { speed = v; },
    onTitle() {
      save(); over = true;
      if (session?.fin) store.remove(ROOM_KEY);
      again(null);
    },
    onNewGame() {
      if (session) { hud.cb.onTitle(); return; } // uma partida nova na sala começa-se na abertura
      over = true; store.remove(SAVE_KEY); if (OLD_KEY) store.remove(OLD_KEY);
      again(chapter ? `cap:${chapter.id}` : 'solo');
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
    onRotate: d => rig.rotate((d * Math.PI) / 4),
    onZoom: f => rig.zoomBy(f),
    onHome: home,
    onRaid: () => seeRaid(),
    onPost(what, id, men) {
      const C = game.castile!, p = C.site(id);
      if (what === 'see') { rig.flyTo(new Vector3(p.x, terrain.heightAt(p.x, p.z), p.z), 200); return; }
      if (what === 'recall') { const n = C.post(id).men; C.recall(id); hud.toast(t('ev_recall', { n, o: place(id) })); }
      else {
        const e = C.send(id, men!);
        if (e) hud.toast(tk('pe_' + e), 'bad'); else { hud.toast(t('ev_postSent', { n: men!, o: place(id), t: clock(C.travel(id)) }), 'gold'); sound.play('pousar', vila.hall.x, vila.hall.z); }
      }
      save();
    },
    onEra() { const e = game.advance(); if (e) hud.toast(tk('ae_' + e), 'bad'); else sound.play('pousar', vila.hall.x, vila.hall.z); save(); }
  }, { ...settings, sound, campaign: chapter && {
    n: CHAPTERS.indexOf(chapter) + 1, year: chapter.year, gift, legacy: chapter.legacy,
    get last() { return !nextChapter(chapter.id); },
    get next() { const c = nextChapter(chapter.id); return c && { id: c.id, name: t(`${c.id}.town` as Key) }; },
    go(id) { save(); over = true; again(id ? `cap:${id}` : 'campanha'); }
  } }, session);
  const see = (seat: number) => {
    const p = SEATS[seat];
    rig.flyTo(new Vector3(p.x, terrain.heightAt(p.x, p.z), p.z), 230);
  };
  const stage3d: TownScene = { scene, terrain, fort, look, roads, flags, veg, view, rig, high: settings.high, tags: hud.tags };
  const rivalTowns = session && new RivalTowns(stage3d, room.full, session, seat => (seat === session.seat ? home() : hud.openRivals(seat)));
  const frontier = game.castile && new Frontier(stage3d, game, id => hud.openRaia(id));
  if (session) {
    view.troops.rival = seat => ({ x: SEATS[seat].x, z: SEATS[seat].z, color: rgb(SEATS[seat].color) });
    view.troops.seatOf = id => session.players.get(id)?.seat;
  }
  const seeRaid = () => { const r = game.s.raids[0] ?? game.castile?.assault?.band; if (r) rig.flyTo(new Vector3(r.x, terrain.heightAt(r.x, r.z), r.z), r.fight ? 90 : 220); };
  /** O socorro a caminho ou, depois de chegar, a batalha nas linhas. */
  const seeRelief = () => { const R = game.war.camp?.siege?.relief; if (R) rig.flyTo(new Vector3(R.x, terrain.heightAt(R.x, R.z), R.z), 150); };
  const truce = () => { if (!game.trade.makeTruce()) hud.toast(t('ev_truce', { m: TRADE.truce.seconds / 60 }), 'good'); };
  /** Botão de um aviso: faz (ou mostra) o que resolve o problema. */
  const fix = (f: Fix) => {
    if (f.kind === 'build') startPlacing(f.type);
    else if (f.kind === 'wall') { startTool('muralha', 'make'); home(); }
    else if (f.kind === 'raid') seeRaid();
    else if (f.kind === 'relief') seeRelief();
    else if (f.kind === 'trade') hud.openTrade();
    else if (f.kind === 'rivals') hud.openRivals();
    else if (f.kind === 'raia') hud.openRaia(f.id);
    else if (f.kind === 'sortie') { if (!game.war.sortie()) { hud.toast(t('ev_sortie'), 'gold'); seeRaid(); } hud.update(); }
    else if (f.kind === 'truce') { truce(); hud.update(); }
    else if (f.kind === 'era') hud.eraSheet();
    else {
      const b = game.s.buildings.find(q => q.id === f.id);
      if (!b) return;
      if (f.kind === 'look') { hud.select(b.id); rig.flyTo(new Vector3(b.x, terrain.heightAt(b.x, b.z), b.z), 90); return; }
      if (f.kind === 'resume') b.paused = false;
      else { const from = game.reassign(b.id); if (from) hud.toast(t('ev_moved', { a: name(from.type), b: name(b.type) }), 'good'); }
      save(); hud.update();
    }
  };
  /** Pausa enquanto uma janela pede atenção; depois volta à velocidade que estava. */
  const setSpeed = (v: number) => { speed = v; hud.setSpeed(v); };

  /** Encaixa o fantasma no lote bom mais próximo do ponto apontado, e mostra a rua que se vai fazer até ele. */
  const moveGhost = (x: number, z: number, mouse: boolean) => {
    if (!placingType || BUILDINGS[placingType].stages) return;
    aim = { x, z, mouse };
    const good = game.findSpot(placingType, x, z, 45, turned ?? undefined);
    if (BUILDINGS[placingType].guns) { moveBastion(good as BastionLot | null, x, z, mouse); return; }
    const lot = good ?? game.fit(placingType, x, z, turned ?? facing);
    if (!ghost) return;
    const key = [!!good, lot.i, lot.j, lot.r, mouse, game.version, game.affordable(BUILDINGS[placingType].cost)].join();
    if (key === shown) return;
    shown = key;
    const road = good && game.link(good);
    spot = road ? good : null;
    facing = lot.r;
    ghost.setEnabled(true);
    ghost.position.set(lot.x, view.seatBuilding(placingType, lot.x, lot.z, lot.rot), lot.z);
    ghost.rotation.y = lot.rot;
    const err = !good ? 'none' : !road ? 'noway' : game.check(good);
    zone.mark(road ?? [], err === null || err === 'cost');
    view.setGhostValid(ghost, err === null);
    hud.placing(placingType, err, mouse);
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
    hud.placing('baluarte', err, mouse);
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
    tool = { what, mode }; rig.drawing = true;
    showGrid();
    rig.setCursor('crosshair');
    hud.toolBar(what, mode);
  };
  /** Mostra o traço do começo até ao quadrado apontado (ou só esse quadrado). */
  const preview = (c: Cell) => {
    const { what, mode } = tool!, wall = what === 'muralha', a = anchor ?? c;
    if (mode === 'erase') {
      const at = wall ? game.walls.at : game.streets, cells = game.elbows(a, c)[0];
      zone.mark(cells.filter(k => at.has(k)), false);
      return { cells, ok: true };
    }
    const p = wall ? game.walls.plan(a, c) : game.roadPlan(a, c);
    zone.mark(p.cells, p.ok);
    let err: string | null = null;
    if (!p.ok) err = wall ? game.cellError('muralha', p.cells.find(k => !game.walls.at.has(k) && game.cellError('muralha', k) !== null) ?? -1) ?? 'wallRoad'
      : game.cellError('rua', p.cells.find(k => !game.streets.has(k) && game.cellError('rua', k) !== null) ?? keyOf(...c)) ?? 'wall';
    const n = p.cells.filter(k => !game.walls.at.has(k)).length;
    hud.toolBar(what, 'make', err, wall && anchor && n ? t('wallCost', { m: n * CELL, n: game.walls.cost(p.cells) }) : undefined);
    return p;
  };
  const finish = (c: Cell) => {
    const p = preview(c), { what, mode } = tool!;
    if (mode === 'erase') {
      const e = what === 'muralha' ? (game.walls.remove(p.cells), null) : game.unpave(p.cells);
      if (e && e !== 'none') hud.toast(tk('e_' + e), 'bad');
    } else if (!p.ok) { hud.toast(what === 'muralha' ? t('e_wallRoad') : t('noRoad'), 'bad'); return false; } else if (what === 'muralha') game.walls.add(p.cells); else game.pave(p.cells);
    save();
    { const q = game.grid.center(...c); sound.play('pousar', q.x, q.z, 0.7); }
    zone.mark([], true);
    hud.toolBar(what, mode);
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
  /** Marca de uma vez o traçado verdadeiro da muralha de Marvão (o que já lá está fica). */
  const drawTrace = () => {
    const cells = game.walls.trace(), n = cells.filter(k => !game.walls.at.has(k)).length, stone = game.walls.cost(cells);
    if (!game.walls.add(cells)) { hud.toast(t('wallDone')); return; }
    hud.toast(t('wallTraced', { m: n * CELL, n: stone }), 'good');
    save();
    anchor = null; zone.mark([], true);
    hud.toolBar('muralha', 'make');
    const c = vila.center;
    rig.flyTo(new Vector3(c.x, terrain.heightAt(c.x, c.z), c.z), vila.radius * 1.7);
  };

  const pickGround = () => {
    const r = scene.createPickingRay(scene.pointerX, scene.pointerY, null, cam);
    return terrain.raycast(r.origin, r.direction);
  };

  let hoverAt = 0;
  const cellHere = (): Cell | null => { const p = pickGround(); return p && game.grid.cellAt(p.x, p.z); };
  scene.onPointerObservable.add(info => {
    const ev = info.event as PointerEvent, mouse = ev.pointerType === 'mouse';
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
    if (info.type === PointerEventTypes.POINTERTAP) {
      if (ev.button > 0) { if (ev.button === 2) stopPlacing(); return; }
      if (placingType && BUILDINGS[placingType].stages) return; // confirma-se na barra
      const p = pickGround();
      if (!p) return;
      if (!placingType) { hud.select(view.buildingAt(p.x, p.z)); return; }
      // Com rato, um clique constrói; com o dedo, o primeiro toque escolhe e o segundo no mesmo sítio confirma.
      const c = spot && spot !== 'marcado' && game.grid.center(spot.i, spot.j), hit = (q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z) < CELL * 1.5;
      const again = !mouse && c && (hit(c) || (!!aim && hit(aim)));
      if (!again) moveGhost(p.x, p.z, mouse);
      if (mouse || again) build(ev.shiftKey);
    } else if (info.type === PointerEventTypes.POINTERMOVE && placingType && mouse && !ev.buttons) {
      if (BUILDINGS[placingType].stages) return;
      const p = pickGround();
      if (p) moveGhost(p.x, p.z, true);
    } else if (info.type === PointerEventTypes.POINTERMOVE && mouse && !ev.buttons && performance.now() - hoverAt > 80) {
      hoverAt = performance.now();
      const p = pickGround();
      rig.setCursor(p && view.buildingAt(p.x, p.z) !== null ? 'pointer' : 'grab');
    }
  });
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    // Esc larga o que se está a fazer; sem nada na mão, abre o menu.
    if (e.key === 'Escape' && !hud.asking && !hud.closeModal()) { if (placingType || tool || hud.busy) { stopPlacing(); hud.select(null); } else hud.openMenu(); return; }
    if (hud.modalOpen) return;
    if (e.key === 'Enter' && placingType) hud.cb.onConfirm();
    if (e.key === ' ' && !session) { setSpeed(speed ? 0 : 1); e.preventDefault(); }
    if (e.key === 'r' || e.key === 'R') turnGhost();
    if (e.key === 'b' || e.key === 'B') hud.toggleMenu();
  });

  const name = (type: BuildingType) => tk('b_' + type), post = place, goods = (l: Load[]) => l.map(([r, n]) => `${n} ${tk('r_' + r).toLowerCase()}`).join(', ');
  const scape = new Soundscape(sound, game, view, view.animals, cam);
  /** Muda a época: bandeiras, tropa, e uma janela que conta o que aconteceu (com o relógio parado). */
  const newEra = () => { flags.era(game.era); const was = speed; setSpeed(0); hud.era(game.era, () => setSpeed(was || 1)); save(); };
  const handleEvents = () => {
    for (const e of game.drainEvents()) {
      scape.event(e);
      switch (e.kind) {
        case 'raidIncoming': hud.toast(t('ev_raid', { n: e.strength }), 'bad', hud.remedy('raid')); break;
        case 'raidFight': hud.toast(t('ev_fight'), 'bad', { why: '', fix: { kind: 'raid' } }); break;
        case 'raidRepelled': hud.toast(t('ev_repelled', { n: e.lost }), 'good'); view.troops.cheer(); break;
        case 'raidWon': {
          const v = { n: e.strength, d: e.defence };
          hud.toast(e.targetType === 'camara' ? t('ev_lostHall', v) : e.targetType === 'muralha' ? t('ev_breach', v) : t('ev_lost', { ...v, b: name(e.targetType) }), 'bad', stronger(game));
          break;
        }
        case 'trip': hud.toast(t('ev_trip', { x: Object.entries(e.get).map(([r, n]) => `${n} ${tk('r_' + r).toLowerCase()}`).join(', ') }), 'good'); break;
        case 'friend': hud.toast(`${tk('ev_friend_' + e.level)} ${tk('perk_' + e.level)}.`, 'gold'); break;
        case 'ask': hud.toast(t('ev_ask', { n: e.n, r: tk('r_' + e.res).toLowerCase() }), 'info', { why: '', fix: { kind: 'trade' } }); break;
        case 'askGone': hud.toast(t('ev_askGone')); break;
        case 'siegeIncoming': hud.toast(t(e.raidId === game.s.last?.raid ? 'ev_lines' : 'ev_siegeComes', { n: e.strength }), 'bad', hud.remedy('raid')); break;
        case 'siege': hud.toast(t('ev_siege'), 'bad', hud.remedy('siege')); seeRaid(); break;
        case 'storm': hud.toast(t('ev_storm', { n: e.strength }), 'bad', { why: '', fix: { kind: 'raid' } }); break;
        case 'siegeOver': hud.toast(t(e.relief ? 'ev_relief' : 'ev_siegeOver'), 'gold'); view.troops.cheer(e.relief ? 12 : 4); break;
        case 'reliefComing': hud.toast(t('ev_reliefComes'), 'gold', { why: '', fix: { kind: 'relief' } }); break;
        case 'reliefFight': hud.toast(t('ev_reliefFight'), 'gold', { why: '', fix: { kind: 'relief' } }); seeRelief(); break;
        case 'sortieWon': hud.toast(t('ev_sortieWon', { n: e.lost, x: goods(Object.entries(e.get) as Load[]) }), 'gold'); view.troops.cheer(); break;
        case 'sortieLost': hud.toast(t('ev_sortieLost', { n: e.lost, m: e.strength }), 'bad', stronger(game)); break;
        case 'postOurs': hud.toast(t('ev_postOurs', { o: post(e.post), m: game.castile!.reach(e.post) }), 'gold'); break;
        case 'postJoin': hud.toast(t('ev_postJoin', { o: post(e.post), n: e.men }), 'good'); break;
        case 'postTheirs': hud.toast(t('ev_postTheirs', { o: post(e.post) }), 'bad', { why: '', fix: { kind: 'raia', id: e.post } }); break;
        case 'postAttack': hud.toast(t(isTown(e.post) ? 'ev_townAttack' : 'ev_postAttack', { o: post(e.post), n: e.men }), 'bad', hud.remedy('postRaid')); break;
        case 'postHeld': hud.toast(t('ev_postHeld', { o: post(e.post), n: e.lost ?? 0 }), 'good'); break;
        case 'postLost': hud.toast(t('ev_postLost', { o: post(e.post) }), 'bad', { why: '', fix: { kind: 'raia', id: e.post } }); break;
        case 'postWon': hud.toast(t('ev_postWon', { o: post(e.post), n: e.lost ?? 0 }), 'gold'); break;
        case 'postFail': hud.toast(t(isTown(e.post) ? 'ev_townFail' : 'ev_postFail', { o: post(e.post), n: e.lost ?? 0, m: e.men }), 'bad'); break;
        case 'townWon': hud.toast(t('ev_townWon', { o: post(e.post), n: e.lost ?? 0 }), 'gold'); view.troops.cheer(); break;
        case 'townLost': hud.toast(t('ev_townLost', { o: post(e.post) }), 'bad', { why: '', fix: { kind: 'raia', id: e.post } }); break;
        case 'mounted': hud.toast(t('ev_mounted', { n: e.guns }), 'good'); break;
        case 'gunLost': hud.toast(e.n ? t('ev_gunLost', { n: e.n }) : t('ev_gunsOut'), e.n ? 'good' : 'gold'); break;
        case 'breach': hud.toast(t('ev_breachGuns', { n: e.n }), 'bad', { why: '', fix: { kind: 'raid' } }); break;
        case 'era': newEra(); break;
        case 'villageGrew': if (e.size === 3 || e.size === 6) hud.toast(t(e.size === 3 ? 'ev_grew' : 'ev_walls', { v: sites.villages.find(q => q.id === e.village)!.name }), 'info', { why: '', fix: { kind: 'raia' } }); break;
        case 'bandHome': hud.toast(t('ev_back', { n: e.men })); break;
        case 'truceOver': hud.toast(t('ev_truceOver'), 'bad'); break;
        case 'walled': hud.toast(t('ev_walled', { n: e.n }), 'gold'); break;
        case 'built': hud.toast(t('ev_built', { b: name(e.type) }), 'good'); break;
        case 'recruited': hud.toast(t('ev_recruit', { n: e.soldiers })); break;
        case 'goal': hud.toast(t('ev_goal', { g: tk('g_' + game.goals[e.index].id) }), 'gold'); break;
        case 'victory': if (chapter) { markWon(chapter.id, game.s.time / 60); markLevel(chapter.id, game.s.level ?? 'normal'); } save(); setSpeed(0); hud.victory(() => setSpeed(1)); break;
        case 'march': hud.toast(t('ev_march', { p: rivals!.name(e.from), n: e.men, t: clock(e.seconds) }), 'bad', stronger(game)); break;
        case 'held': hud.toast(t('ev_held', { p: rivals!.name(e.from), n: e.lost }), 'good'); view.troops.cheer(); break;
        case 'sacked': hud.toast(e.gate ? t('ev_sackGate', { p: rivals!.name(e.from) }) : t('ev_sacked', { p: rivals!.name(e.from), x: goods(e.loot) || t('nothing') }), 'bad', stronger(game)); break;
        case 'duel': hud.toast(t(e.result === 1 ? 'ev_won' : e.result ? 'ev_noFight' : 'ev_beaten', { p: rivals!.name(e.to), n: e.men, l: e.lost, x: goods(e.loot) || t('nothing') }), e.result === 1 ? 'gold' : e.result ? 'info' : 'bad'); break;
        case 'partyBack': hud.toast(t('ev_back', { n: e.men })); break;
        case 'peaceAsk': hud.toast(t('ev_peaceAsk', { p: rivals!.name(e.from) }), 'info', { why: '', fix: { kind: 'rivals' } }); break;
        case 'peaceOn': hud.toast(t('ev_peaceOn', { p: rivals!.name(e.from), m: RIVAL.truce / 60 }), 'good'); break;
        case 'swapAsk': hud.toast(t('ev_swapAsk', { p: rivals!.name(e.from) }), 'info', { why: '', fix: { kind: 'rivals' } }); break;
        case 'swapOn': hud.toast(t('ev_swapOn', { p: rivals!.name(e.from) }), 'good'); break;
        case 'swapOff': hud.toast(t('ev_swapOff', { p: rivals!.name(e.from) })); break;
        case 'shieldOver': hud.toast(t('ev_shieldOver'), 'bad'); break;
        case 'hunger': hud.toast(t('ev_hunger'), 'bad', hud.remedy('hunger')); break;
      }
    }
  };

  const advance = (max: number) => {
    let lag = session!.elapsed - gap - game.s.time;
    if (lag > CATCH_UP) { gap += lag - CATCH_UP; lag = CATCH_UP; }
    for (let n = 0; n < max && lag >= STEP && !session!.fin; n++, lag -= STEP) game.step(STEP);
    if (!session!.fin && scoreOf(game).total >= RIVAL.points) session!.win(scoreOf(game).total);
  };
  let ended = false, cut = 0;
  if (session) setInterval(() => {
    // Sem ligação a vila continua a correr; avisa-se se passar de uns segundos, e outra vez quando volta.
    if (session.connected) { if (cut > 6) hud.toast(t('roomRejoin'), 'good'); cut = 0; }
    else if (++cut === 7 && !ended) hud.toast(t('roomDrop'), 'bad');
    if (session.replaced && !ended) { ended = over = true; hud.message(t('roomTwice'), () => again('sala')); }
    if (document.hidden) { advance(CATCH_UP / STEP); handleEvents(); }
    if (session.fin && !ended) { ended = true; handleEvents(); store.remove(ROOM_KEY); over = true; hud.results(); sound.cue(session.fin.id === session.id ? 'victory' : 'lost'); }
  }, 500);

  let hudTimer = 0, saveTimer = 0;
  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(0.25, scene.getEngine().getDeltaTime() / 1000), pace = hud.menuOpen && !session ? 0 : speed;
    if (session) advance(40);
    else { acc += dt * pace; for (let n = 0; acc >= STEP && n < 40; n++) { game.step(STEP); acc -= STEP; } }
    view.sync(dt * (pace ? 1 : 0));
    scape.sync(dt, dt * (pace ? 1 : 0));
    rivalTowns?.sync(dt, scoreOf(game).total);
    frontier?.sync(dt);
    showGrid();
    const sc = Math.max(1.0, Math.min(2.2, cam.radius / 110));
    townLife.sync(dt * (pace ? 1 : 0), sc, game.s.settlers);
    flags.sync(dt * (pace ? 1 : 0));
    butterflies.sync(dt * (pace ? 1 : 0), cam.target, cam.radius);
    birds.sync(dt * (pace ? 1 : 0), Math.max(1, Math.min(2, cam.radius / 260)));
    if ((hudTimer += dt) > 0.25) { hudTimer = 0; hud.update(); handleEvents(); }
    if ((saveTimer += dt) > (session ? 6 : 20)) { saveTimer = 0; save(); }
  });
  addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('pagehide', save);

  // Jogo novo: a abertura explica o que se quer, com o relógio parado.
  if (session) { if (!saved) hud.roomIntro(); }
  else if (!saved && !new URLSearchParams(location.search).has('novo')) { setSpeed(0); hud.intro(() => setSpeed(1)); }
  else if (chapter && game.s.won) { setSpeed(0); hud.victory(() => setSpeed(1)); } // voltou a um capítulo já ganho

  // Atalho para testes e depuração.
  (window as unknown as { raiaGame: unknown }).raiaGame = { flags, session, rivals, rivalTowns, frontier, see, sound, game, view, hud, zone, setSpeed, startPlacing, startTool, drawTrace, fix, moveGhost, turnGhost, build, focus: (x: number, z: number) => cam.target.copyFrom(new Vector3(x, terrain.heightAt(x, z), z)) };
  return hud;
}
