import { tex } from '../builder';
import { Mesh, Scene, Vector3, Color3, MeshBuilder, LinesMesh, Color4, StandardMaterial, ParticleSystem, DynamicTexture, Texture, VertexData } from '@babylonjs/core';
import type { Look } from '../look';
import type { Vegetation } from '../vegetation';
import { Game } from '../sim/game';
import { BUILDINGS, BuildingType } from '../sim/data';
import { Terrain } from '../terrain';
import { buildingModel, scaffoldModel, figureModel, cargoModel } from './models';
import { kitRef, GustPlugin, SwayPlugin } from '../models';
import { hash2 } from '../noise';
import { Animals, AnimalKind } from './animals';
import { Workers } from './workers';
import { Pads, type Pad } from './pads';

const FIG_SCALE = 2.6;
/** Cores das túnicas dos colonos (cada um a sua, como numa feira). */
const TUNICS: [number, number, number][] = [
  [0.85, 0.2, 0.14], [0.18, 0.4, 0.85], [0.26, 0.62, 0.24], [0.97, 0.72, 0.18], [0.9, 0.48, 0.16],
  [0.58, 0.3, 0.62], [0.14, 0.58, 0.62], [1, 1, 1], [0.75, 0.16, 0.36]
];
/** Bichos à volta de cada edifício pronto: espécie, quantos, raio do pasto, distância ao edifício. */
const HERDS: Partial<Record<BuildingType, [AnimalKind, number, number, number | [number, number]][]>> = {
  quinta: [['ovelha', 7, 2.6, [-8.5, -16]], ['galinha', 5, 4, 9]],
  corticeiro: [['porco', 5, 8, 18]],
  padaria: [['galinha', 4, 3.5, 8]],
  casa: [['galinha', 3, 3, 8]],
  lenhador: [['porco', 3, 6, 14]]
};
/** Anexos de cada edifício pronto (modelos do Blender): nome, posição local x, z e rotação. */
const EXTRAS: Partial<Record<BuildingType, [string, number, number, number][]>> = {
  quinta: [['horta', -7, 8.5, 0], ['curral', -7, -15.5, 0]],
  casa: [['horta', 0, 7.6, 0]]
};
const EXTRA_R: Record<string, number> = { horta: 4.4, curral: 6.4 };
/** Edifícios com lume aceso: fumo na chaminé quando trabalham (posição local da chaminé). */
const SMOKE: Partial<Record<BuildingType, [number, number, number]>> = {
  padaria: [4.5, 5.2, 0], armeiro: [3, 7.8, 1.5], quinta: [-10, 7.2, 0], casa: [2, 8.4, 0.9]
};

/** Liga o estado da simulação ao que se vê: edifícios, obras, colonos, estradas, incursões e fronteira. */
export class GameView {
  private templates = new Map<BuildingType, Mesh>();
  private scaffold: Mesh;
  private meshes = new Map<number, { body: Mesh; scaffold?: Mesh; built: boolean; smoke?: ParticleSystem; herds?: number[]; extras?: Mesh[]; pads: Pad[] }>();
  /** Terreiros em socalco debaixo de cada edifício, horta e curral. */
  readonly pads: Pads;
  /** Retângulo ocupado por cada modelo (coordenadas locais): centro e meias-medidas, com folga. */
  private bounds = new Map<string, { cx: number; cz: number; hx: number; hz: number }>();
  private animals: Animals;
  private workers: Workers;
  private extraTpl = new Map<string, Mesh>();
  private tunics = new Float32Array(3 * 1024);
  private smokeTex: Texture;
  private time = 0;
  private carriers: Mesh; private cargo: Mesh; private raiders: Mesh; private soldiers: Mesh;
  private border?: LinesMesh;
  private posts?: Mesh;
  private borderKey = '';
  private roads = new Map<number, Mesh>();
  private roadMat: StandardMaterial;
  private fieldMat?: StandardMaterial;
  private wheatMat?: StandardMaterial;
  private buf = { car: new Float32Array(16 * 1024), crg: new Float32Array(16 * 1024), rai: new Float32Array(16 * 512), sol: new Float32Array(16 * 128) };

  constructor(private scene: Scene, private terrain: Terrain, private game: Game, private castleDisplay: Vector3, private look: Look, private veg?: Vegetation) {
    this.smokeTex = smokeTexture(scene);
    const top = kitRef.kit?.chimneyTop(1);
    if (top) SMOKE.casa = top;
    // Edifícios do Blender: a saída do fumo vem com o modelo.
    for (const v of kitRef.edif?.variants ?? []) if (v.name && v.smoke && v.name in BUILDINGS) SMOKE[v.name as BuildingType] = v.smoke;
    for (const type of Object.keys(BUILDINGS) as BuildingType[]) {
      if (type === 'castelo') continue;
      const { body } = buildingModel(type, scene);
      body.setEnabled(false);
      this.templates.set(type, body);
      this.bounds.set(type, boundsOf(body));
    }
    this.scaffold = scaffoldModel(scene);
    this.carriers = figureModel(scene, [0.55, 0.42, 0.28], false, 'colono');
    this.cargo = cargoModel(scene);
    this.raiders = figureModel(scene, [0.7, 0.12, 0.1], true, 'castelhano');
    this.soldiers = figureModel(scene, [0.16, 0.3, 0.6], true, 'soldado');
    for (const m of [this.carriers, this.cargo, this.raiders, this.soldiers]) {
      m.makeGeometryUnique();
      m.alwaysSelectAsActiveMesh = true; // as instâncias mudam de sítio a cada frame
      look.addCaster(m);
    }
    this.carriers.thinInstanceSetBuffer('matrix', this.buf.car, 16, false);
    this.carriers.thinInstanceSetBuffer('tint', this.tunics, 3, false);
    this.pads = new Pads(scene, terrain, look);
    const ground = { heightAt: (x: number, z: number) => this.ground(x, z) };
    this.animals = new Animals(scene, ground, look);
    this.workers = new Workers(scene, ground, look);
    for (const name of ['horta', 'curral']) {
      const k = kitRef.edif?.index(name) ?? -1;
      if (k < 0 || !kitRef.edif) continue;
      const m = kitRef.edif.single(k, [1, 1, 1], scene, `anexo_${name}`);
      m.isPickable = false; m.setEnabled(false);
      this.extraTpl.set(name, m);
      this.bounds.set(name, boundsOf(m));
    }
    const km = kitRef.edif?.index('marco') ?? -1;
    if (kitRef.edif && km >= 0) {
      this.posts = kitRef.edif.single(km, [1, 1, 1], scene, 'marcos_fronteira');
      this.posts.isPickable = false;
      this.posts.thinInstanceSetBuffer('matrix', new Float32Array(16), 16, true);
      this.posts.thinInstanceCount = 0;
      look.addCaster(this.posts);
    }
    this.ambientHerds();
    this.cargo.thinInstanceSetBuffer('matrix', this.buf.crg, 16, false);
    this.raiders.thinInstanceSetBuffer('matrix', this.buf.rai, 16, false);
    this.soldiers.thinInstanceSetBuffer('matrix', this.buf.sol, 16, false);
    this.roadMat = new StandardMaterial('estrada', scene);
    this.roadMat.diffuseColor = new Color3(1.45, 1.32, 1.18); // terra pisada, mais clara que a do campo
    this.roadMat.diffuseTexture = tex('terra', scene);
    this.roadMat.specularColor = Color3.Black();
    this.roadMat.zOffset = -2;
    this.roadMat.backFaceCulling = false;
  }

  /**
   * Seara da quinta: uma malha que acompanha o relevo (a quinta é rígida e, em encosta, a seara
   * ficaria enterrada), com o ladrilho de trigo cozido no Blender. Filha do edifício, cresce com a obra.
   */
  private makeField(body: Mesh) {
    if (!this.fieldMat) {
      const base = import.meta.env.BASE_URL;
      const m = new StandardMaterial('seara', this.scene);
      const t = new Texture(`${base}models/seara.webp`, this.scene);
      t.anisotropicFilteringLevel = 8;
      m.diffuseTexture = t;
      if (this.look.shadows) {
        m.bumpTexture = new Texture(`${base}models/seara_n.jpg`, this.scene);
        m.invertNormalMapX = true; m.invertNormalMapY = true;
      }
      m.specularColor = Color3.Black();
      m.backFaceCulling = false; m.twoSidedLighting = true;
      new GustPlugin(m, 0.38); // o vento a passar na seara
      this.fieldMat = m;
    }
    const X0 = 1.5, X1 = 14.5, Z0 = -10, Z1 = 10, TOP = 0.62, TILE = 4;
    const rot = body.rotation.y, c = Math.cos(rot), s = Math.sin(rot);
    const { x: bx, y: by, z: bz } = body.position;
    const h = (lx: number, lz: number) => this.ground(bx + lx * c + lz * s, bz - lx * s + lz * c) - by;
    const nx = 13, nz = 20;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [];
    const P = (i: number, j: number): [number, number] => [X0 + ((X1 - X0) * i) / nx, Z0 + ((Z1 - Z0) * j) / nz];
    // Manchas grandes (mais verde, mais dourado) e bordas um pouco mais escuras, para a seara se ler de longe.
    const tone = (lx: number, lz: number, edge: number) => {
      const n = 0.5 + 0.25 * Math.sin(lx * 0.55 + lz * 0.2 + bx * 0.01) + 0.25 * Math.sin(lz * 0.45 - lx * 0.3 + bz * 0.01);
      const e = 1 - 0.18 * edge;
      col.push((0.9 + 0.2 * n) * e, (0.92 + 0.1 * n) * e, (0.95 - 0.12 * n) * e, 1);
    };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const [lx, lz] = P(i, j);
      pos.push(lx, h(lx, lz) + TOP, lz); uv.push(lx / TILE, lz / TILE);
      tone(lx, lz, i === 0 || j === 0 || i === nx || j === nz ? 1 : 0);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    // Bordas: uma fita do topo das espigas até abaixo do chão, à volta.
    const ring: [number, number][] = [];
    for (let i = 0; i < nx; i++) ring.push([i, 0]);
    for (let j = 0; j < nz; j++) ring.push([nx, j]);
    for (let i = nx; i > 0; i--) ring.push([i, nz]);
    for (let j = nz; j > 0; j--) ring.push([0, j]);
    ring.push(ring[0]);
    let u = 0;
    for (let k = 0; k < ring.length; k++) {
      const [lx, lz] = P(...ring[k]);
      if (k) { const [px, pz] = P(...ring[k - 1]); u += Math.hypot(lx - px, lz - pz) / TILE; }
      const y = h(lx, lz);
      pos.push(lx, y + TOP, lz, lx, y - 0.5, lz); uv.push(u, 0, u, 0.3);
      col.push(0.8, 0.8, 0.8, 1, 0.55, 0.55, 0.55, 1);
      if (k) { const n = pos.length / 3; idx.push(n - 4, n - 3, n - 2, n - 2, n - 3, n - 1); }
    }
    const vd = new VertexData();
    vd.positions = pos; vd.indices = idx; vd.uvs = uv; vd.colors = col;
    const normals: number[] = [];
    VertexData.ComputeNormals(pos, idx, normals);
    if (normals[1] < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } VertexData.ComputeNormals(pos, idx, normals); }
    vd.normals = normals;
    const m = new Mesh('seara', this.scene);
    vd.applyToMesh(m);
    m.material = this.fieldMat;
    m.parent = body;
    m.isPickable = false;
    this.look.addReceiver(m);
    // Espigas soltas por cima da seara, a ondular ao vento (dão volume e movimento ao campo).
    const tufts = wheatTufts(this.scene);
    const mats: number[] = [];
    const cx = (X0 + X1) / 2;
    for (let lx = X0 + 0.35; lx < X1 - 0.2; lx += 0.62) for (let lz = Z0 + 0.35; lz < Z1 - 0.2; lz += 0.62) {
      const jx = lx + (hash2(Math.round(lx * 10), Math.round(lz * 10), 7) - 0.5) * 0.5;
      const jz = lz + (hash2(Math.round(lx * 10), Math.round(lz * 10), 8) - 0.5) * 0.5;
      if (Math.hypot(jx - cx, jz) < 2.4) continue; // a meda no meio
      const k = 0.8 + hash2(Math.round(lx * 10), Math.round(lz * 10), 9) * 0.45;
      const a = hash2(Math.round(lx * 10), Math.round(lz * 10), 10) * 6.28;
      const c = Math.cos(a) * k, sn = Math.sin(a) * k;
      mats.push(c, 0, -sn, 0, 0, k, 0, 0, sn, 0, c, 0, jx, h(jx, jz) + 0.22, jz, 1);
    }
    tufts.thinInstanceSetBuffer('matrix', new Float32Array(mats), 16, true);
    if (!this.wheatMat) {
      const wm = new StandardMaterial('espigas', this.scene);
      wm.specularColor = Color3.Black(); wm.diffuseColor = Color3.White(); wm.backFaceCulling = false;
      new SwayPlugin(wm, 0.34, 0.0);
      new GustPlugin(wm, 0.38);
      this.wheatMat = wm;
    }
    tufts.material = this.wheatMat;
    tufts.parent = m;
    tufts.isPickable = false;
    this.look.addReceiver(tufts);
  }

  /** Mostra um modelo-fantasma para colocar edifícios. */
  ghost(type: BuildingType): Mesh {
    const g = this.templates.get(type)!.clone(`fantasma_${type}`)!;
    g.makeGeometryUnique();
    g.setEnabled(true);
    const mat = new StandardMaterial('fantasma', this.scene);
    mat.alpha = 0.6; mat.diffuseColor = Color3.White(); mat.specularColor = Color3.Black();
    g.material = mat;
    g.getChildMeshes().forEach(c => (c.material = mat));
    return g;
  }

  setGhostValid(g: Mesh, ok: boolean) {
    (g.material as StandardMaterial).emissiveColor = ok ? new Color3(0.05, 0.35, 0.05) : new Color3(0.5, 0.05, 0.05);
  }

  /** Altura do chão, contando com os terreiros dos edifícios. */
  ground(x: number, z: number) { return this.pads ? this.pads.groundAt(x, z) : this.terrain.heightAt(x, z); }

  /** Terreiro de um modelo (edifício ou anexo) posto em x, z com rotação rot: centro no mundo e meias-medidas. */
  private padRect(name: string, x: number, z: number, rot: number) {
    const b = this.bounds.get(name) ?? { cx: 0, cz: 0, hx: 5, hz: 5 };
    const c = Math.cos(rot), s = Math.sin(rot);
    return { x: x + b.cx * c + b.cz * s, z: z - b.cx * s + b.cz * c, hx: b.hx, hz: b.hz };
  }

  /** Altura a que um edifício assenta (a do seu terreiro), para o fantasma de colocação. */
  seatBuilding(type: BuildingType, x: number, z: number, rot: number) {
    const r = this.padRect(type, x, z, rot);
    return this.pads.topFor(r.x, r.z, rot, r.hx, r.hz);
  }

  /** Altura de assentamento: o ponto mais baixo da pegada, para não flutuar em encosta. */
  seat(x: number, z: number, r: number) {
    let h = Infinity;
    for (const [dx, dz] of [[0, 0], [-r, -r], [r, -r], [-r, r], [r, r]]) h = Math.min(h, this.ground(x + dx * 0.7, z + dz * 0.7));
    return h;
  }

  /** Figuras exageradas ao longe (para se verem) e quase à escala ao perto. */
  private figScale = FIG_SCALE;

  private dtFig = 0;

  sync(realDt: number) {
    this.time += realDt;
    this.dtFig = realDt;
    const cam = this.scene.activeCamera as { radius?: number } | null;
    this.figScale = Math.max(1.3, Math.min(FIG_SCALE, (cam?.radius ?? 300) / 100));
    const s = this.game.s;
    const alive = new Set<number>();
    for (const b of s.buildings) {
      if (b.type === 'castelo') continue;
      alive.add(b.id);
      let e = this.meshes.get(b.id);
      if (!e) {
        const body = this.templates.get(b.type)!.clone(`b_${b.id}`)!;
        body.setEnabled(true);
        // Primeiro aplana-se o terreiro (com muro de pedra do lado de baixo); o edifício assenta nele.
        const pr = this.padRect(b.type, b.x, b.z, b.rot);
        const pad = this.pads.add(pr.x, pr.z, b.rot, pr.hx, pr.hz);
        body.position.set(b.x, pad.top, b.z);
        body.rotation.y = b.rot;
        body.metadata = { buildingId: b.id };
        this.look.addCaster(body); this.look.addReceiver(body);
        body.getChildMeshes().forEach(c => this.look.addCaster(c));
        const sc = this.scaffold.clone(`obra_${b.id}`)!;
        sc.setEnabled(true); sc.position.copyFrom(body.position); sc.rotation.y = b.rot;
        this.look.addCaster(sc);
        e = { body, scaffold: sc, built: false, pads: [pad] };
        this.meshes.set(b.id, e);
        // Terreiro de terra batida à volta do edifício (a seara fica com erva seca).
        this.veg?.clearAround(b.x, b.z, BUILDINGS[b.type].footprint + 6);
        if (b.type === 'quinta' && kitRef.edif) this.makeField(body);
        this.terrain.paint(b.x, b.z, BUILDINGS[b.type].footprint * 0.5 + 4, b.type === 'quinta' ? [0.5, 0.2, 0] : [0.15, 0.4, 0.03]);
      }
      // A obra sobe do chão.
      if (b.built < 1) {
        e.body.scaling.set(1, Math.max(0.02, b.built), 1);
      } else if (!e.built) {
        e.built = true;
        e.body.scaling.set(1, 1, 1);
        e.scaffold?.dispose(); e.scaffold = undefined;
        this.makeRoad(b.id, b.x, b.z);
        const sm = SMOKE[b.type];
        if (sm) e.smoke = this.makeSmoke(e.body, sm);
        const cr = Math.cos(b.rot), sr = Math.sin(b.rot);
        const toWorld = (lx: number, lz: number) => [b.x + lx * cr + lz * sr, b.z - lx * sr + lz * cr];
        e.herds = (HERDS[b.type] ?? []).map(([kind, n, r, at], i) => {
          if (Array.isArray(at)) { const [hx, hz] = toWorld(at[0], at[1]); return this.animals.addHerd(kind, hx, hz, n, r); }
          const a = b.rot + 2.2 + i * 2.1 + (b.id % 5) * 0.4; // à volta, sem cair em cima do edifício
          return this.animals.addHerd(kind, b.x + Math.sin(a) * at, b.z + Math.cos(a) * at, n, r);
        });
        // Hortas e currais, assentes no ponto mais baixo (como os edifícios), sem árvores por cima.
        e.extras = [];
        for (const [name, lx, lz, lr] of EXTRAS[b.type] ?? []) {
          const tpl = this.extraTpl.get(name);
          if (!tpl) continue;
          const [wx, wz] = toWorld(lx, lz), r = EXTRA_R[name] ?? 4;
          const m = tpl.clone(`${name}_${b.id}`)!;
          m.setEnabled(true);
          const pr = this.padRect(name, wx, wz, b.rot + lr);
          const pad = this.pads.add(pr.x, pr.z, b.rot + lr, pr.hx, pr.hz);
          e.pads.push(pad);
          m.position.set(wx, pad.top, wz);
          m.rotation.y = b.rot + lr;
          this.look.addCaster(m); this.look.addReceiver(m);
          this.veg?.clearAround(wx, wz, r + 2);
          e.extras.push(m);
        }
        this.workers.add(b.id, b.type, b.x, e.body.position.y, b.z, b.rot, () => b.working);
      }
      // Fumo só quando há lume: casas sempre, oficinas enquanto trabalham.
      if (e.smoke) e.smoke.emitRate = b.type === 'casa' || b.working ? 6 : 0;
      // Velas do moinho a rodar quando trabalha.
      if (b.type === 'moinho' && b.working) {
        const sails = e.body.getChildMeshes()[0];
        if (sails) sails.rotation.z += realDt * 1.6;
      }
    }
    for (const [id, e] of this.meshes) if (!alive.has(id)) {
      e.smoke?.dispose(); e.body.dispose(); e.scaffold?.dispose(); this.meshes.delete(id);
      for (const h of e.herds ?? []) this.animals.removeHerd(h);
      for (const m of e.extras ?? []) m.dispose();
      for (const p of e.pads) this.pads.remove(p);
      this.workers.remove(id);
      this.roads.get(id)?.dispose(); this.roads.delete(id);
    }
    this.syncFigures();
    this.syncBorder();
  }

  private compose(out: Float32Array, i: number, x: number, z: number, yaw: number, scale = this.figScale, walk = 0) {
    // Passo: pequeno salto ritmado enquanto anda.
    const y = this.ground(x, z) + (walk ? Math.abs(Math.sin(this.time * 9 + walk)) * 0.35 : 0);
    const c = Math.cos(yaw) * scale, sn = Math.sin(yaw) * scale, o = i * 16;
    out[o] = c; out[o + 1] = 0; out[o + 2] = -sn; out[o + 3] = 0;
    out[o + 4] = 0; out[o + 5] = scale; out[o + 6] = 0; out[o + 7] = 0;
    out[o + 8] = sn; out[o + 9] = 0; out[o + 10] = c; out[o + 11] = 0;
    out[o + 12] = x; out[o + 13] = y; out[o + 14] = z; out[o + 15] = 1;
  }

  /** Rebanhos no campo à volta da vila, desde o início: ovelhas nas pastagens e porcos no montado. */
  private ambientHerds() {
    const c = this.castleDisplay;
    let st = 12345;
    const rnd = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
    const flat = (x: number, z: number) => {
      const h = [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]].map(([dx, dz]) => this.ground(x + dx, z + dz));
      return Math.max(...h) - Math.min(...h) < 7;
    };
    let placed = 0;
    for (let tries = 0; tries < 200 && placed < 12; tries++) {
      const a = rnd() * Math.PI * 2, d = 260 + rnd() * 320;
      const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      if (!flat(x, z)) continue;
      const pigs = placed % 3 === 2;
      this.animals.addHerd(pigs ? 'porco' : 'ovelha', x, z, pigs ? 5 : 8 + Math.floor(rnd() * 5), pigs ? 10 : 14);
      placed++;
    }
  }

  private syncFigures() {
    this.animals.sync(this.dtFig, this.figScale * 1.2);
    this.workers.sync(this.dtFig);
    const s = this.game.s;
    let n = 0, k = 0;
    for (const c of s.carriers) {
      if (n >= 1024) break;
      const x = c.from.x + (c.to.x - c.from.x) * c.t, z = c.from.z + (c.to.z - c.from.z) * c.t;
      const yaw = Math.atan2(c.to.x - c.from.x, c.to.z - c.from.z);
      this.tunics.set(TUNICS[c.id % TUNICS.length], n * 3);
      this.compose(this.buf.car, n++, x, z, yaw, this.figScale, c.id);
      if (c.cargo) this.compose(this.buf.crg, k++, x, z, yaw, this.figScale, c.id);
    }
    this.carriers.thinInstanceCount = n; this.carriers.thinInstanceBufferUpdated('matrix'); this.carriers.thinInstanceBufferUpdated('tint');
    this.cargo.thinInstanceCount = k; this.cargo.thinInstanceBufferUpdated('matrix');

    let r = 0;
    for (const raid of s.raids) {
      const target = s.buildings.find(b => b.id === raid.targetId);
      const yaw = target ? Math.atan2(target.x - raid.x, target.z - raid.z) : 0;
      for (let i = 0; i < raid.strength && r < 512; i++) {
        const row = Math.floor(i / 4), col = (i % 4) - 1.5;
        this.compose(this.buf.rai, r++, raid.x + Math.cos(yaw) * col * 3 - Math.sin(yaw) * row * 3, raid.z - Math.sin(yaw) * col * 3 - Math.cos(yaw) * row * 3, yaw, this.figScale, i + 1);
      }
    }
    this.raiders.thinInstanceCount = r; this.raiders.thinInstanceBufferUpdated('matrix');

    // Soldados em formação à porta do castelo.
    const c = this.castleDisplay;
    const sol = Math.min(128, s.soldiers);
    for (let i = 0; i < sol; i++) this.compose(this.buf.sol, i, c.x + 40 + (i % 6) * 3.2, c.z - 30 - Math.floor(i / 6) * 3.2, Math.PI / 2);
    this.soldiers.thinInstanceCount = sol; this.soldiers.thinInstanceBufferUpdated('matrix');
  }

  private makeSmoke(body: Mesh, local: [number, number, number]): ParticleSystem {
    const ps = new ParticleSystem('fumo', 60, this.scene);
    ps.particleTexture = this.smokeTex;
    const em = new Mesh('fumoEm', this.scene);
    em.parent = body; em.position.set(...local);
    ps.emitter = em;
    ps.minEmitBox = new Vector3(-0.2, 0, -0.2); ps.maxEmitBox = new Vector3(0.2, 0, 0.2);
    ps.color1 = new Color4(0.85, 0.85, 0.85, 0.55); ps.color2 = new Color4(0.75, 0.74, 0.72, 0.45);
    ps.colorDead = new Color4(0.8, 0.8, 0.8, 0);
    ps.minSize = 1.2; ps.maxSize = 2.4; ps.minLifeTime = 3; ps.maxLifeTime = 5;
    ps.minEmitPower = 0.6; ps.maxEmitPower = 1.2;
    ps.direction1 = new Vector3(-0.2, 1, -0.1); ps.direction2 = new Vector3(0.3, 1, 0.3);
    ps.gravity = new Vector3(0.4, 0.15, 0.2); // vento leve
    ps.addSizeGradient(0, 0.6); ps.addSizeGradient(1, 2.8);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.emitRate = 6;
    ps.start();
    return ps;
  }

  /** Caminho de terra batida do castelo ao edifício: uma fita contínua que acompanha o relevo. */
  private makeRoad(id: number, x: number, z: number) {
    const c = this.castleDisplay;
    const d = Math.hypot(x - c.x, z - c.z);
    const ux = (x - c.x) / d, uz = (z - c.z) / d;
    const px = -uz, pz = ux; // perpendicular
    const left: Vector3[] = [], right: Vector3[] = [];
    const start = Math.min(d - 10, 120); // dentro da vila há ruas
    for (let s = start; s <= d - 6; s += 4) {
      const cx = c.x + ux * s, cz = c.z + uz * s;
      // Ligeira ondulação para não parecer traçada a régua.
      const wob = Math.sin(s * 0.03 + id) * 3;
      const mx = cx + px * wob, mz = cz + pz * wob;
      if (Math.round(s) % 12 === 0) this.veg?.clearAround(mx, mz, 4.5); // o caminho abre clareira
      for (const [arr, side] of [[left, -1.6], [right, 1.6]] as const) {
        const ex = mx + px * side, ez = mz + pz * side;
        arr.push(new Vector3(ex, this.ground(ex, ez) + 0.25, ez));
      }
    }
    if (left.length < 2) return;
    const m = MeshBuilder.CreateRibbon(`estrada_${id}`, { pathArray: [right, left] }, this.scene); // normais para cima
    m.material = this.roadMat;
    // Textura projetada de cima, em metros, para ligar bem com o chão.
    const pos = m.getVerticesData('position')!;
    const uv = new Float32Array((pos.length / 3) * 2);
    for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = pos[i * 3] / 6; uv[i * 2 + 1] = pos[i * 3 + 2] / 6; }
    m.setVerticesData('uv', uv);
    m.isPickable = false;
    this.look.addReceiver(m);
    this.roads.set(id, m);
  }

  /** Linha de fronteira do território (castelo + torres), refeita quando muda. */
  private syncBorder() {
    const owners = this.game.s.buildings.filter(b => b.built >= 1 && BUILDINGS[b.type].territory);
    const key = owners.map(b => b.id).join(',');
    if (key === this.borderKey) return;
    this.borderKey = key;
    this.border?.dispose();
    const lines: Vector3[][] = [];
    const colors: Color4[][] = [];
    const col = new Color4(0.95, 0.95, 1, 1);
    const posts: number[] = [];
    for (const o of owners) {
      const R = BUILDINGS[o.type].territory!;
      const N = Math.ceil((2 * Math.PI * R) / 12);
      const pt = (i: number) => {
        const a = (i / N) * Math.PI * 2;
        return { x: o.x + Math.cos(a) * R, z: o.z + Math.sin(a) * R };
      };
      for (let i = 0; i < N; i += 2) {
        const p = pt(i), q = pt(i + 1);
        // Só o rebordo exterior (fora do território dos outros donos), em tracejado.
        const inside = owners.some(w => w !== o && (p.x - w.x) ** 2 + (p.z - w.z) ** 2 < BUILDINGS[w.type].territory! ** 2);
        if (inside) continue;
        lines.push([new Vector3(p.x, this.ground(p.x, p.z) + 2, p.z), new Vector3(q.x, this.ground(q.x, q.z) + 2, q.z)]);
        colors.push([col, col]);
        // Um marco com a bandeira a cada quatro traços, com a bandeira ao longo da fronteira.
        if (i % 8 === 0) posts.push(p.x, p.z, -((i / N) * Math.PI * 2 + Math.PI / 2));
      }
    }
    if (this.posts) {
      const n = posts.length / 3, m = new Float32Array(Math.max(1, n) * 16), S = 1.4;
      for (let j = 0; j < n; j++) this.compose(m, j, posts[j * 3], posts[j * 3 + 1], posts[j * 3 + 2], S);
      this.posts.thinInstanceSetBuffer('matrix', m, 16, true);
      this.posts.thinInstanceCount = n;
      this.posts.thinInstanceRefreshBoundingInfo(false);
    }
    this.border = MeshBuilder.CreateLineSystem('fronteira', { lines, colors }, this.scene);
    this.border.isPickable = false;
  }

  /** Edifício sob um ponto do mapa (para selecionar com toque). */
  buildingAt(x: number, z: number): number | null {
    let best: number | null = null, bd = Infinity;
    for (const b of this.game.s.buildings) {
      const r = BUILDINGS[b.type].footprint + 4;
      const d = (b.x - x) ** 2 + (b.z - z) ** 2;
      if (d < r * r && d < bd) { bd = d; best = b.id; }
    }
    return best;
  }
}

function smokeTexture(scene: Scene): Texture {
  const t = new DynamicTexture('fumoTex', { width: 64, height: 64 }, scene, false);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  t.hasAlpha = true;
  t.update();
  return t;
}

/** Retângulo que um modelo ocupa no chão (coordenadas locais), com meio metro de folga. */
function boundsOf(m: Mesh) {
  m.computeWorldMatrix(true);
  const { min, max } = m.getHierarchyBoundingVectors(true);
  return { cx: (min.x + max.x) / 2, cz: (min.z + max.z) / 2, hx: (max.x - min.x) / 2 + 0.5, hz: (max.z - min.z) / 2 + 0.5 };
}

/** Molho de espigas: cinco hastes finas com a espiga dourada no topo (cor por vértice). */
function wheatTufts(scene: Scene): Mesh {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let k = 0; k < 5; k++) {
    const a = k * 1.37, r = 0.07 + (k % 2) * 0.06, hgt = 0.55 + (k % 3) * 0.09, lean = 0.08 + (k % 2) * 0.05;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const tx = bx + Math.cos(a) * lean, tz = bz + Math.sin(a) * lean;
    const px = -Math.sin(a) * 0.012, pz = Math.cos(a) * 0.012;
    const n = pos.length / 3;
    // haste
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx + px, hgt, tz + pz, tx - px, hgt, tz - pz);
    col.push(0.62, 0.56, 0.26, 1, 0.62, 0.56, 0.26, 1, 0.86, 0.74, 0.36, 1, 0.86, 0.74, 0.36, 1);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    // espiga: losango alongado, mais largo, no topo
    const m = pos.length / 3, ex = tx + Math.cos(a) * 0.03, ez = tz + Math.sin(a) * 0.03;
    pos.push(tx, hgt - 0.02, tz, tx + px * 3.2, hgt + 0.09, tz + pz * 3.2, ex, hgt + 0.21, ez, tx - px * 3.2, hgt + 0.09, tz - pz * 3.2);
    col.push(0.86, 0.7, 0.32, 1, 0.98, 0.82, 0.42, 1, 1.0, 0.9, 0.55, 1, 0.98, 0.82, 0.42, 1);
    idx.push(m, m + 1, m + 2, m, m + 2, m + 3);
  }
  const vd = new VertexData();
  vd.positions = pos; vd.colors = col; vd.indices = idx;
  const nor: number[] = [];
  VertexData.ComputeNormals(pos, idx, nor);
  // normais viradas para cima (folhas finas: a luz vem de cima, de qualquer lado)
  for (let i = 0; i < nor.length; i += 3) { nor[i] *= 0.3; nor[i + 1] = 1; nor[i + 2] *= 0.3; }
  vd.normals = nor;
  const mesh = new Mesh('espigas', scene);
  vd.applyToMesh(mesh);
  return mesh;
}
