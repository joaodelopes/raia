import { Color3, Engine, Scene } from '@babylonjs/core';
import { setupLook } from './look';
import { createTerrainMaterial } from './terrainMaterial';
import { buildStreets, onStreet } from './streets';
import { Roads } from './roads';
import { Fields, FieldWalls } from './fields';
import { insidePoly } from './vegetation';
import { setBuilderQuality } from './builder';
import { Terrain } from './terrain';
import { Rivers } from './rivers';
import { GroundClutter } from './clutter';
import { Vegetation } from './vegetation';
import { buildSettlement, SettlementDef } from './settlement';
import { HouseKit, TreeKit, kitRef } from './models';
import { createRtsCamera, flyTo, rotate } from './camera';
import { applyI18n, getLang, setLang, t } from './i18n';
import { registerSW } from 'virtual:pwa-register';
import { store } from './store';
import { startGame } from './game/play';

type Quality = 'high' | 'low';
const params = new URLSearchParams(location.search);
const isPhone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
const quality: Quality = (params.get('q') as Quality) || (store.get('raia.q') as Quality) || (isPhone ? 'low' : 'high');

const SETTLEMENTS: SettlementDef[] = [
  { id: 'marvao', name: 'Marvão', lon: -7.377, lat: 39.394, wallDrop: 40, castleAtHighEnd: true, outerHouses: 14, seed: 7, townBearing: 160, reachAhead: 330, reachBehind: 45, reachSide: 95 },
  { id: 'cvide', name: 'Castelo de Vide', lon: -7.4565, lat: 39.417, wallDrop: 22, castleAtHighEnd: false, outerHouses: 260, seed: 11, townBearing: 90, reachAhead: 150, reachBehind: 60, reachSide: 80 }
];

const $ = (id: string) => document.getElementById(id)!;

async function main() {
  applyI18n();
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const engine = new Engine(canvas, quality === 'high', { stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') }, true);
  engine.setHardwareScalingLevel(quality === 'high' ? 1 / Math.min(devicePixelRatio, 1.5) : 1.25);

  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;
  const high = quality === 'high';
  const look = setupLook(scene, high);
  setBuilderQuality(high);

  const base = import.meta.env.BASE_URL;
  const [full, rivers, kit, trees, fort, edif] = await Promise.all([
    Terrain.load(base), Rivers.load(base),
    // Casas modeladas no Blender; se falharem, o casario volta a ser gerado em código.
    params.has('nokit') ? Promise.resolve(undefined) : HouseKit.load(scene, base, high).catch(e => { console.warn('casas', e); return undefined; }),
    params.has('nokit') ? Promise.resolve(undefined) : TreeKit.load(scene, base, high).catch(e => { console.warn('árvores', e); return undefined; }),
    params.has('nokit') ? Promise.resolve(undefined) : HouseKit.load(scene, base, high, 'fortes', 'forte').catch(e => { console.warn('muralhas', e); return undefined; }),
    params.has('nokit') ? Promise.resolve(undefined) : HouseKit.load(scene, base, high, 'edificios', 'edif').catch(e => { console.warn('edifícios', e); return undefined; })
  ]);

  rivers.carve(full); // leito do Sever e das ribeiras escavado no relevo real
  const terrain = full.decimate(high ? 1 : 2);
  if (terrain !== full) rivers.carve(terrain); // a malha reduzida também tem de ter o leito
  terrain.water = rivers;
  const tmesh = terrain.build(scene);
  const water = rivers.build(scene, high, terrain.meta.widthM / (terrain.meta.n - 1));
  look.addReceiver(water);
  look.addReceiver(tmesh);

  kitRef.kit = kit;
  kitRef.edif = edif;
  fort?.tint(new Color3(1.16, 1.07, 0.92)); // muralhas de granito dourado ao sol, não cinzento
  const towns = SETTLEMENTS.map(d => buildSettlement(scene, terrain, d, kit, fort, edif));
  // Dentro das muralhas o chão é calçada de granito e terra batida.
  for (const tw of towns) terrain.paintPolygon(tw.wall, [0.2, 0.22, 0.08]); // erva entre as casas, com terra batida e pouca rocha
  const streetCells = new Set<string>();
  for (const tw of towns) { const st = buildStreets(scene, terrain, tw.streets, tw.streetW, streetCells); if (st) look.addReceiver(st); }
  // Estradas reais entre as portas das vilas e a fronteira; os caminhos dos edifícios ligam-se a elas.
  const roads = new Roads(scene, terrain, look, towns);
  // Campos em mosaico com muros de pedra seca; o terreno pinta cada parcela (seara, lavrado, pousio, vinha).
  const fields = new Fields(terrain, { towns: towns.map(s => s.wall), water: rivers });
  tmesh.material?.dispose();
  tmesh.material = createTerrainMaterial(scene, high, { tex: fields.texture(scene), grid: fields.grid, size: fields.size });
  const outer = towns.flatMap(tw => tw.outer);
  const fwalls = new FieldWalls(scene, terrain, fields, (x, z) =>
    towns.some(tw => insidePoly(tw.wall, x, z, 25)) || rivers.distToWater(x, z) < 10 || roads.near(x, z) || outer.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < 110));
  for (const c of fwalls.casters) { look.addCaster(c); look.addReceiver(c); }
  for (const tw of towns) for (const m of [tw.mesh, tw.housesNear, ...tw.housesNear.getChildMeshes(), tw.housesFar, ...(tw.fort?.getChildMeshes() ?? []), ...(tw.landmarks?.getChildMeshes() ?? [])]) { look.addCaster(m); look.addReceiver(m); }

  const veg = new Vegetation(scene, terrain, {
    density: quality === 'high' ? 0.6 : 0.3,
    chunkSize: 500,
    detail: high ? 2 : 1,
    nearDist: high ? 520 : 320,
    exclusions: [],
    walls: towns.map(s => s.wall),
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
    for (const c of veg.casters) look.addCaster(c);
    $('trees').textContent = veg.count.toLocaleString();
  });

  const marvao = towns[0];
  const cam = createRtsCamera(scene, canvas, terrain, marvao.summit);
  look.attachCamera(cam);
  const cullDist = high ? 4200 : 2600;
  // Tufos de erva e flores ao perto (só em qualidade alta).
  const clutter = high ? new GroundClutter(scene, terrain, (x, z) => rivers.distToWater(x, z) < 9 || onStreet(streetCells, x, z) || roads.near(x, z) || fields.cultivated(x, z)) : null;
  veg.onClear.push(() => clutter?.refresh());
  scene.onBeforeRenderObservable.add(() => {
    veg.cull(cam.target, cullDist + cam.radius * 0.5);
    fwalls.cull(cam.target, Math.min(1500, 650 + cam.radius * 0.8));
    clutter?.update(cam.target, cam.radius);
    // Casario com pormenor só quando a câmara está perto da vila.
    for (const tw of towns) {
      const d = Math.hypot(cam.target.x - tw.center.x, cam.target.z - tw.center.z) - tw.radius;
      const near = d < (high ? 900 : 450) && cam.radius < (high ? 1100 : 600);
      if (tw.housesNear.isEnabled() !== near) { tw.housesNear.setEnabled(near); tw.housesFar.setEnabled(!near); }
    }
  });

  // Interface
  $('go-marvao').onclick = () => flyTo(cam, towns[0].summit, 300);
  $('rot-l').onclick = () => rotate(cam, -Math.PI / 4);
  $('rot-r').onclick = () => rotate(cam, Math.PI / 4);

  startGame(scene, cam, terrain, towns[0], towns.slice(1), look, roads, veg);
  $('lang').onclick = () => setLang(getLang() === 'pt' ? 'en' : 'pt');
  const qBtn = $('quality');
  const showQ = () => (qBtn.textContent = `${t('quality')}: ${t(quality)}`);
  showQ();
  qBtn.onclick = () => { store.set('raia.q', quality === 'high' ? 'low' : 'high'); location.reload(); };
  $('loading').remove();

  let acc = 0;
  engine.runRenderLoop(() => {
    scene.render();
    if ((acc += engine.getDeltaTime()) > 500) {
      acc = 0;
      $('fps').textContent = `${engine.getFps().toFixed(0)} fps`;
    }
  });
  addEventListener('resize', () => engine.resize());
  (window as unknown as { raia: unknown }).raia = { engine, scene, cam, terrain, veg, towns, roads };

  registerSW({ immediate: true, onOfflineReady() { const el = $('offline'); el.hidden = false; setTimeout(() => (el.hidden = true), 4000); } });
}

main().catch(err => {
  console.error(err);
  const el = document.getElementById('loading');
  if (el) el.textContent = String(err);
});
