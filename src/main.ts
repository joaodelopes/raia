import { createMist } from './mist';
import { Color3, type Engine, MeshBuilder, Plane, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import { onlyShown, setupLook, type Look } from './look';
import { createTerrainMaterial } from './terrainMaterial';
import { buildStreets, onStreet } from './streets';
import { Roads } from './roads';
import { Fields, FieldWalls } from './fields';
import { zone } from './poly';
import { setBuilderQuality } from './builder';
import { Terrain } from './terrain';
import { GroundClutter } from './clutter';
import { Vegetation } from './vegetation';
import { buildSettlement } from './settlement';
import { HouseKit, TreeKit, kitRef } from './models';
import { skins } from './skins';
import { RtsCamera } from './camera';
import { applyI18n, landName, setChapter, setTown, t } from './i18n';
import { lightSteps, Pacer, PIXELS } from './pace';
import { registerSW } from 'virtual:pwa-register';
import { store } from './store';
import { NoGraphics, openEngine, restWhenHidden, trouble, watchLoss } from './graphics';
import { startGame } from './game/play';
import { again, idle, openTitle } from './game/lobby';
import { LAST_KEY } from './game/going';
import { chapterOf } from './sim/chapters';
import { QUICK_ID } from './sim/quick';
import { aqueduct } from './game/landmarks';
import { CHAPTER_MAPS, homeMap, loadMap } from './maps';
import { STYLES } from './castles';

type Quality = 'high' | 'low';
const params = new URLSearchParams(location.search);
const isPhone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
/** Escolha do jogador; 'auto' começa pelo que o aparelho costuma aguentar e ajusta a nitidez enquanto se joga. */
const asked = params.get('q') ?? store.get('raia.q'), auto = asked !== 'high' && asked !== 'low';
const quality: Quality = auto ? (isPhone || store.get('raia.leve') ? 'low' : 'high') : asked;

const $ = (id: string) => document.getElementById(id)!;

async function main() {
  applyI18n();
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  // Sem a suavização do próprio ecrã: em qualidade alta quem a faz é o acabamento, e as duas juntas custavam o dobro.
  // Num telemóvel é ao contrário: não há acabamento, e a placa dele alisa as arestas quase de graça.
  const engine = await openEngine(canvas, { stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') }, isPhone && quality === 'low');
  // Antes da partida só se adormece no menu: quem espera na sala pelos amigos não pode sair dela.
  let sleep = idle, wake = () => location.reload(), keep = () => {};
  restWhenHidden(engine, isPhone, () => sleep(), () => wake());
  watchLoss(engine, () => { keep(); trouble('lost', () => wake()); });
  /** Nitidez de partida: a do ecrã, mas num ecrã enorme não se desenham mais píxeis do que os que se notam. */
  const crisp = () => (quality === 'high' ? Math.max(1 / Math.min(devicePixelRatio, 1.5), Math.sqrt((innerWidth * innerHeight) / PIXELS)) : 1);
  pixels = steps[first];
  engine.setHardwareScalingLevel(crisp() * pixels);

  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;
  onlyShown(scene);
  const high = quality === 'high';
  const look = setupLook(scene, high);
  setBuilderQuality(high);

  const base = import.meta.env.BASE_URL;
  const marvao = loadMap(base, homeMap(0)), relief = marvao.then(m => m.terrain);
  // A abertura mostra-se enquanto os modelos chegam: a sós em Marvão, ou na sala, num dos oito lugares.
  const chosen = openTitle(relief);
  const [kit, trees, fort, edif] = await Promise.all([
    // Casas modeladas no Blender; se falharem, o casario volta a ser gerado em código.
    params.has('nokit') ? Promise.resolve(undefined) : HouseKit.load(scene, base, high).catch(e => { console.warn('casas', e); return undefined; }),
    params.has('nokit') ? Promise.resolve(undefined) : TreeKit.load(scene, base, high).catch(e => { console.warn('árvores', e); return undefined; }),
    params.has('nokit') ? Promise.resolve(undefined) : HouseKit.load(scene, base, high, 'fortes', 'forte').catch(e => { console.warn('muralhas', e); return undefined; }),
    params.has('nokit') ? Promise.resolve(undefined) : HouseKit.load(scene, base, high, 'edificios', 'edif').catch(e => { console.warn('edifícios', e); return undefined; })
  ]);

  const choice = await chosen, chapter = choice.chapter && chapterOf(choice.chapter), map = chapter ? CHAPTER_MAPS[chapter.id] : homeMap(choice.seat);
  if (choice.room) setTown(landName(choice.seat, choice.room.session.land));
  if (chapter) setChapter(chapter.id, map.home.name, map.neighbour.name);
  if (choice.quick) setChapter(QUICK_ID, 'Marvão', map.neighbour.name);
  const { terrain: full, rivers } = await (map.file ? loadMap(base, map) : marvao);
  // As torres e as casas próprias destas terras (castles.ts).
  await Promise.all([...new Set([map.home, map.neighbour].map(d => d.style))].flatMap(id => id && STYLES[id].sets ? [fort?.add(scene, base, high, `fortes_${id}`, 'forte', 'fortes', id), kit?.add(scene, base, high, `casas_${id}`, 'casa', 'casas', id)] : [])).catch(e => console.warn('castelos', e));
  await new Promise(ok => setTimeout(ok, 30)); // deixa pintar a mensagem de espera
  rivers.carve(full); // leito do Sever e das ribeiras escavado no relevo real
  const terrain = full.decimate(high ? 1 : 2);
  if (terrain !== full) rivers.carve(terrain); // a malha reduzida também tem de ter o leito
  terrain.water = rivers;
  const tmesh = terrain.build(scene);
  const water = rivers.build(scene, high, terrain.meta.widthM / (terrain.meta.n - 1));
  look.addReceiver(water);
  look.addReceiver(tmesh, true);
  // O chão é o material mais caro: desenha-se no fim, e o que as casas e as árvores tapam nem chega a ser calculado.
  const last = (s: { getMaterial(): unknown }) => (s.getMaterial() === tmesh.material ? 1 : 0);
  scene.setRenderingOrder(0, (a, b) => last(a) - last(b));

  kitRef.kit = kit;
  kitRef.edif = edif;
  kitRef.trees = trees;
  edif?.brighten('camara', 1.32); // cal acabada de pintar: é o edifício que manda na vila
  fort?.tint(new Color3(1.32, 1.25, 1.06)); // muralhas de granito dourado ao sol, não cinzento
  const towns = [map.home, map.neighbour].map(d => buildSettlement(scene, terrain, d, kit, fort, edif, full));
  const mine = towns[0], built = towns.filter(tw => !tw.def.empty);
  look.aim(mine.hall.rot);
  // Dentro das muralhas o chão é calçada de granito e terra batida.
  for (const tw of built) terrain.paintPolygon(tw.wall, [0.2, 0.22, 0.08]); // erva entre as casas, com terra batida e pouca rocha
  const streetCells = new Set<string>();
  for (const tw of towns) { const st = buildStreets(scene, terrain, tw.streets, tw.streetW, streetCells); if (st) look.addReceiver(st, true); }
  const castile = map.castile && terrain.lonLatToWorld(...map.castile);
  // Estradas reais entre as portas das vilas e a fronteira; os caminhos dos edifícios ligam-se a elas.
  const roads = new Roads(scene, terrain, look, towns, castile);
  // Campos em mosaico com muros de pedra seca; o terreno pinta cada parcela (seara, lavrado, pousio, vinha).
  // Um forte em estrela conta como uma vila: não há lavouras nem sobreiros lá dentro.
  const forts = (chapter?.raia.posts ?? []).filter(p => p.fort), keeps = forts.map(p => [0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ x: p.x + Math.cos(k * Math.PI / 4) * 58, z: p.z + Math.sin(k * Math.PI / 4) * 58 })));
  const fields = new Fields(terrain, { towns: [...towns.map(s => s.wall), ...keeps], water: rivers });
  tmesh.material?.dispose();
  tmesh.material = createTerrainMaterial(scene, high, { tex: fields.texture(scene), grid: fields.grid, size: fields.size });
  const outer = towns.flatMap(tw => tw.outer);
  const canal = map.aqueduct && aqueduct(scene, look, map.aqueduct.map(p => terrain.lonLatToWorld(...p)), terrain, high);
  const [bx0, bx1, bz0, bz1] = [Math.min(...outer.map(o => o.x)) - 11, Math.max(...outer.map(o => o.x)) + 11, Math.min(...outer.map(o => o.z)) - 11, Math.max(...outer.map(o => o.z)) + 11];
  const beside = (x: number, z: number) => x > bx0 && x < bx1 && z > bz0 && z < bz1 && outer.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < 110);
  const within = [...towns.map(tw => zone(tw.wall, 25)), ...keeps.map(k => zone(k, 0))];
  const fwalls = new FieldWalls(scene, terrain, fields, (x, z) =>
    within.some(w => w(x, z)) || rivers.distToWater(x, z) < 10 || roads.near(x, z) || (canal?.near(x, z) ?? 99) < 4 || beside(x, z), (m, far) => { look.addReceiver(m); if (far) look.addCaster(m); });
  for (const s of mine.stages) for (const m of s.mesh.getChildMeshes()) { look.addCaster(m); look.addReceiver(m); }
  for (const tw of towns) for (const m of [tw.mesh, tw.housesNear, ...tw.housesNear.getChildMeshes(), tw.housesFar, ...(tw.fort?.getChildMeshes() ?? []), ...(tw.landmarks?.getChildMeshes() ?? [])]) { look.addCaster(m); look.addReceiver(m); }

  const veg = new Vegetation(scene, terrain, {
    density: quality === 'high' ? 0.6 : 0.3,
    chunkSize: high ? 580 : 680,
    detail: high ? 2 : 1,
    nearDist: high ? 340 : 200,
    shadeDist: high ? 520 : 130,
    tinyDist: high ? 820 : 620,
    cragDist: high ? 1700 : 1200,
    exclusions: [{ x: mine.hall.x, z: mine.hall.z, r: 42 }, ...mine.stages.flatMap(s => s.spots).map(p => ({ x: p.x, z: p.z, r: 15 })), ...(canal?.spots ?? []), ...forts.map(p => ({ x: p.x, z: p.z, r: 58 }))], // clareiras onde a vila começa, onde se há de erguer o castelo, por baixo dos arcos e nos fortes
    walls: built.map(s => s.wall),
    rivers,
    villages: towns.map(s => ({ x: s.center.x, z: s.center.z })),
    trees,
    props: edif,
    cultivated: (x, z) => fields.cultivated(x, z) || roads.near(x, z),
    hedges: fwalls.hedges
  });
  veg.onClear.push((x, z, r) => fwalls.clearAround(x, z, r));
  // A vegetação é criada depois do primeiro frame: assim o mapa aparece logo e as árvores entram a seguir.
  scene.onAfterRenderObservable.addOnce(() => {
    veg.build();
    createMist(scene, look, terrain, rivers, high);
    for (const c of veg.casters) look.addCaster(c);
    look.onShadows.push(on => veg.shadowPass(on));
  });

  const { hall } = mine;
  const rig = new RtsCamera(scene, canvas, terrain, new Vector3(hall.x, terrain.heightAt(hall.x, hall.z), hall.z), 150, -Math.PI / 2 - hall.rot - 0.45), cam = rig.cam;
  look.attachCamera(cam);
  const cullDist = high ? 4200 : 2600;
  // Tufos de erva e flores ao perto (só em qualidade alta).
  const clutter = high ? new GroundClutter(scene, terrain, (x, z) => rivers.distToWater(x, z) < 9 || onStreet(streetCells, x, z) || roads.near(x, z) || fields.cultivated(x, z)) : null;
  veg.onClear.push(() => clutter?.refresh());
  scene.onBeforeRenderObservable.add(() => {
    veg.cull(cam, cam.target, cullDist + cam.radius * 0.5);
    fwalls.cull(cam.globalPosition, cam.target, Math.min(1500, 650 + cam.radius * 0.8));
    clutter?.update(cam.target, cam.radius);
    // Casario com pormenor só quando a câmara está perto da vila.
    for (const tw of towns) {
      const d = Math.hypot(cam.target.x - tw.center.x, cam.target.z - tw.center.z) - tw.radius;
      const near = d < (high ? 900 : 450) && cam.radius < (high ? 1100 : 600);
      if (tw.housesNear.isEnabled() !== near) { tw.housesNear.setEnabled(near); tw.housesFar.setEnabled(!near); }
    }
  });

  const back = choice.room?.table ? 'mesa' : choice.room ? 'sala' : chapter ? `cap:${chapter.id}` as const : choice.quick ? 'rapida' : 'solo';
  store.set(LAST_KEY, back); // é o que o botão "Jogar" continua da próxima vez
  const { hud, ...play } = startGame(scene, rig, terrain, mine, towns.slice(1), look, roads, veg, fort, {
    quality: auto ? 'auto' : quality, high,
    setQuality(q) { store.set('raia.q', q); store.remove('raia.leve'); again(back); },
    stats: () => `${engine.getFps().toFixed(0)} fps · ${veg.count.toLocaleString()}`
  }, choice.room && { ...choice.room, full }, { chapter, quick: choice.quick, castile, canal: canal?.near });
  wake = () => again(back); keep = play.keep; sleep = play.leave;
  // Um primeiro frame para pôr tudo no mapa (a vegetação entra a seguir a ele), e só se abre com o que está à vista já vestido.
  scene.render();
  await Promise.race([skins.around(scene, cam.target, 900), new Promise(ok => setTimeout(ok, 15000))]);
  $('loading').remove();

  engine.runRenderLoop(() => scene.render());
  if (auto && !params.has('shot')) keepPace(engine, look, crisp, () => {
    if (hud.modalOpen) return false; // não tapa a abertura nem os resultados: fica para depois
    if (high) hud.message(t('slowGame'), () => { store.set('raia.leve', '1'); again(back); }, [t('slowGo'), t('slowStay')]);
    return true;
  });
  addEventListener('resize', () => { engine.setHardwareScalingLevel(crisp() * pixels); engine.resize(); });
  (window as unknown as { raia: unknown }).raia = { skins, kitRef, kit: { MeshBuilder, StandardMaterial, Color3, Plane }, engine, scene, cam, rig, terrain, veg, towns, roads };

  // Na sala não se descarrega o jogo inteiro para jogar sem rede, nem se muda de versão a meio de uma partida.
  if (!choice.room || choice.room.table) registerSW({ immediate: true, onOfflineReady() { const el = $('offline'); el.hidden = false; setTimeout(() => (el.hidden = true), 4000); } });
}

/** Quanto se tira à nitidez em cada degrau, por onde se começa (ou onde se ficou da última vez) e onde se está. */
const { steps, start } = quality === 'high' ? { steps: [1, 1.15, 1.35, 1.6], start: 0 } : lightSteps(devicePixelRatio || 1, isPhone);
const kept = quality === 'low' && auto ? steps.indexOf(Number(store.get('raia.nitidez'))) : -1, first = kept < 0 ? start : kept;
let pixels = 1;
/** Mede as imagens por segundo de 3 em 3 segundos e tira ou devolve nitidez. `giveUp` chama-se se nem assim chegar, até dizer que tratou do caso. */
function keepPace(engine: Engine, look: Look, crisp: () => number, giveUp: () => boolean) {
  const pacer = new Pacer(steps.length, start, first);
  let frames = 0, since = performance.now() + 5000, told = false; // os primeiros segundos ainda são de carregar
  engine.onEndFrameObservable.add(() => {
    const now = performance.now();
    if (document.hidden || now < since) { frames = 0; if (document.hidden) since = now + 1500; return; }
    frames++;
    if (now - since < 3000) return;
    if (pacer.feed((frames * 1000) / (now - since))) {
      pixels = steps[pacer.level];
      engine.setHardwareScalingLevel(crisp() * pixels);
      look.ease(pacer.stuck ? 1 : Math.max(0, Math.min(3, pacer.level - start)));
      if (quality === 'low') store.set('raia.nitidez', String(pixels));
    }
    if (pacer.slow >= 3 && !told) told = giveUp();
    frames = 0; since = now;
  });
}

main().catch(err => {
  console.error(err);
  $('loading')?.remove();
  trouble(err instanceof NoGraphics ? 'open' : 'load', () => location.reload(), err instanceof NoGraphics ? '' : String(err).slice(0, 160));
});
