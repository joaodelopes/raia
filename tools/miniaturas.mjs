// Fotografa os modelos do jogo para os cartões do menu (public/ui/<tipo>.webp, fundo transparente).
// Uso: npx vite build && npx vite preview --port 4173, e noutra janela: node tools/miniaturas.mjs [nomes]
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright'); // (do projeto ou de NODE_PATH)

const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 600, height: 408 } });
page.on('pageerror', e => console.log(e.message));
await page.goto('http://localhost:4173/?shot=1&q=high&novo=1');
await page.waitForFunction(() => window.raia?.veg.count > 0 && window.raiaGame, null, { timeout: 100000 });
const pics = await page.evaluate(async () => {
  const { engine, scene, cam, towns } = window.raia, { view } = window.raiaGame, MASK = 0x10000000;
  engine.stopRenderLoop();
  engine.setHardwareScalingLevel(1); engine.setSize(600, 408);
  const shot = cam.constructor, V = cam.target.constructor, C4 = scene.clearColor.constructor;
  const eye = new shot('foto', -1.05, 1.08, 30, new V(0, 0, 0), scene);
  eye.layerMask = MASK; eye.fov = 0.5; eye.minZ = 1; eye.maxZ = 4000;
  scene.activeCamera = eye; scene.activeCameras = null; scene.fogEnabled = false; scene.autoClear = true;
  for (const l of scene.lights) l.shadowEnabled = false;
  const canvas = document.getElementById('game');
  const grab = async v => {
    scene.clearColor = new C4(v, v, v, 1);
    for (let i = 0; i < 2; i++) { engine.beginFrame(); scene.render(); engine.endFrame(); }
    const c = new OffscreenCanvas(300, 204).getContext('2d', { willReadFrequently: true });
    c.imageSmoothingQuality = 'high'; c.drawImage(canvas, 0, 0, 300, 204);
    return c.getImageData(0, 0, 300, 204);
  };
  // Transparência: a diferença entre a fotografia em fundo branco e em fundo preto.
  const cutout = async () => {
    const b = await grab(0), w = await grab(1), o = new ImageData(300, 204);
    for (let i = 0; i < b.data.length; i += 4) {
      const a = 1 - Math.max(0, Math.min(1, (w.data[i] + w.data[i + 1] + w.data[i + 2] - b.data[i] - b.data[i + 1] - b.data[i + 2]) / 765));
      for (let k = 0; k < 3; k++) o.data[i + k] = a > 0.01 ? Math.min(255, b.data[i + k] / a) : 0;
      o.data[i + 3] = a * 255;
    }
    const c = document.createElement('canvas'); c.width = 300; c.height = 204;
    c.getContext('2d').putImageData(o, 0, 0);
    return c.toDataURL('image/webp', 0.86).split(',')[1];
  };
  const frame = (list, alpha, beta, zoom = 1, floor = -Infinity) => {
    let lo = new V(1e9, 1e9, 1e9), hi = new V(-1e9, -1e9, -1e9);
    for (const m of list) { m.computeWorldMatrix(true); const b = m.getBoundingInfo().boundingBox; lo = V.Minimize(lo, b.minimumWorld); hi = V.Maximize(hi, b.maximumWorld); }
    lo.y = Math.max(lo.y, floor);
    eye.setTarget(lo.add(hi).scale(0.5)); // (muda os ângulos: acertam-se depois)
    eye.alpha = alpha; eye.beta = beta; eye.radius = (hi.subtract(lo).length() * 1.62) / zoom;
    return { lo, hi };
  };
  // Cada edifício assenta num bolo de terra com relva, como uma peça de maqueta.
  const { MeshBuilder, StandardMaterial, Color3, Plane } = window.raia.kit;
  const flat = (name, c) => { const m = new StandardMaterial(name, scene); m.diffuseColor = Color3.FromHexString(c); m.specularColor = Color3.Black(); return m; };
  const grass = flat('relva', '#5f8f2c'), earth = flat('terra', '#7a4f30');
  const cake = (x, z, a, b) => [[0, 0.5, grass, 1], [-0.5, 1.9, earth, 0.97]].map(([y, h, mat, k]) => {
    const d = MeshBuilder.CreateCylinder('bolo', { diameter: 2, height: h, tessellation: 48 }, scene);
    d.scaling.set(a * k, 1, b * k); d.position.set(x, y - h / 2, z); d.material = mat; d.layerMask = MASK;
    return d;
  });
  const out = {};
  view.ground = () => 0;
  for (const [type, tpl] of view.templates) {
    const m = (view.homeOf(type, 1, 0, 0)?.body ?? tpl).clone('foto'); // (a casa nova é uma casa pobre)
    m.setEnabled(true); m.position.set(0, 0, 0);
    if (type === 'quinta') view.makeField(m);
    const all = [m, ...m.getChildMeshes()];
    for (const q of all) q.layerMask = MASK;
    const { lo, hi } = frame(all, 0, 1, 1, 0);
    const base = cake((lo.x + hi.x) / 2, (lo.z + hi.z) / 2, (hi.x - lo.x) * 0.62, (hi.z - lo.z) * 0.66);
    scene.clipPlane = new Plane(0, -1, 0, -2.3);
    frame([...all, ...base], type === 'igreja' ? -0.6 : type === 'moinho' ? -1.2 : -1.05, 1.12, type === 'quinta' ? 1.3 : type === 'torre' ? 1.08 : 1.18, -2.3);
    out[type] = await cutout();
    for (const d of base) d.dispose();
    m.dispose();
  }
  // Estrada: um cruzamento de calçada.
  const { tiles, grid } = window.raia.roads, road = [], key = (i, j) => (i + 2048) * 4096 + j + 2048;
  const cross = new tiles.constructor(scene, new grid.constructor({ x: 0, z: 0, rot: 0 }), tiles.mats, () => 0.08, () => true, m => { m.layerMask = MASK; road.push(m); });
  cross.set(new Set([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(q => key(...q))));
  cross.flush();
  const soil = cake(0, 3.2, 11.5, 11.5);
  frame([...road, ...soil], -1.05, 0.95, 1.35, -2.3);
  out.estrada = await cutout();
  for (const m of [...road, ...soil]) m.dispose();
  scene.clipPlane = null;
  // Castelo: as três fases. Muralha: só o que está à volta de uma porta.
  const castle = towns[0].stages.flatMap(s => { s.mesh.setEnabled(true); s.mesh.position.y = 0; return s.mesh.getChildMeshes(); });
  const { game } = window.raiaGame;
  game.walls.add(game.walls.trace()); game.s.stock.pedra = 900;
  for (let i = 0; i < 1800; i++) game.walls.step(0.1);
  view.ramparts.sync(5);
  const [gi, gj] = game.walls.gates().map(k => [Math.floor(k / 4096) - 2048, (k % 4096) - 2048])[0], g = game.grid.center(gi, gj), out0 = Math.atan2(g.z - game.hall.z, g.x - game.hall.x);
  const group = async (name, meshes, keep, alpha, zoom) => {
    const all = meshes.filter(m => !m.name.startsWith('soco'));
    for (const m of all) {
      const src = m.thinInstanceGetWorldMatrices?.().map(x => [...x.asArray()]) ?? [];
      const near = src.filter(x => keep(x[12], x[14]));
      if (!near.length) { m.setEnabled(false); continue; }
      m.thinInstanceSetBuffer('matrix', new Float32Array(near.flat()), 16, true);
      m.thinInstanceSetBuffer('tint', new Float32Array(near.length * 3).fill(1), 3, true);
      m.thinInstanceRefreshBoundingInfo(true); m.layerMask = MASK;
    }
    const on = all.filter(m => m.isEnabled());
    frame(on, alpha, 1.08, zoom);
    out[name] = await cutout();
    for (const m of on) m.layerMask = 0;
  };
  // Mula de almocreve, para o separador dos vizinhos.
  const mule = view.caravans.mule;
  mule.thinInstanceSetBuffer('matrix', new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 16, true); mule.thinInstanceSetBuffer('tint', new Float32Array([0.2, 0.5, 0.75]), 3, true);
  mule.thinInstanceRefreshBoundingInfo(true); mule.layerMask = MASK;
  frame([mule], -0.55, 1.2, 1.2);
  out.mula = await cutout();
  mule.layerMask = 0;
  await group('castelo', castle, () => true, Math.atan2(towns[0].castle.az, towns[0].castle.ax) + 0.45, 1.5);
  await group('muralha', view.ramparts.meshes, (x, z) => Math.hypot(x - g.x, z - g.z) < 19, out0 + 0.5, 1.25);
  // Baluarte: um só, encostado à muralha, com as peças e a guarita.
  const st = game.s, cell = game.walls.gates()[0];
  st.era = 2; for (const k in st.stock) st.stock[k] = 900;
  const at = game.grid.center(Math.floor(cell / 4096) - 2048, (cell % 4096) - 2048), spot = game.findSpot('baluarte', at.x, at.z, 200), fort = game.build(spot);
  fort.built = 1; fort.guns = 2;
  view.bastions.sync(0); view.cannons.sync(0);
  const wall = scene.getMeshByName(`baluarte_${fort.id}`), guns = scene.getMeshByName('canhoes'), body = [wall, ...wall.getChildMeshes()];
  for (const m of [...body, guns]) m.layerMask = MASK;
  scene.clipPlane = new Plane(0, -1, 0, -2.3);
  const dirt = cake(fort.x, fort.z, 21.5, 21.5);
  frame([...body, ...dirt], Math.PI / 2 - fort.rot + Math.PI + 0.55, 1.0, 1.3, -2.3);
  out.baluarte = await cutout();
  return out;
});
const only = process.argv.slice(2); // sem nomes, grava todas
for (const [k, v] of Object.entries(pics)) if (!only.length || only.includes(k)) writeFileSync(new URL(`../public/ui/${k}.webp`, import.meta.url), Buffer.from(v, 'base64'));
console.log((only.length ? only : Object.keys(pics)).join(' '));
await browser.close();
