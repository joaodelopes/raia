import { tex } from '../builder';
import { Mesh, Scene, Vector3, Color3, MeshBuilder, Color4, StandardMaterial, ParticleSystem, DynamicTexture, Texture, VertexData } from '@babylonjs/core';
import type { Look } from '../look';
import type { Door, Roads } from '../roads';
import type { Settlement, Stage } from '../settlement';
import type { Vegetation } from '../vegetation';
import { Game, type Building, type Carrier } from '../sim/game';
import { BUILDINGS, BuildingType, type Resource } from '../sim/data';
import { CORPS, type Corps } from '../sim/corps';
import { doing, Front } from '../sim/doing';
import { Terrain } from '../terrain';
import { ANNEXES, ATTACHED, buildingModel, scaffoldModel, figureModel, cargoModel, playerHouses, rankHouses, type Home } from './models';
import { kitRef, GustPlugin, SwayPlugin, twin } from '../models';
import { char, syncChar } from '../char-look';
import { hash2 } from '../noise';
import { Animals, AnimalKind } from './animals';
import { Workers } from './workers';
import { Pads, type Pad, type Rect } from './pads';
import { CELL, keyOf } from '../sim/grid';
import { idleMatrix, popScale, walkMatrix } from './motion';
import { Puffs, ResourcePops, puffTexture, smokeTone } from './pops';
import { Troops, type Slot, type Yard } from './troops';
import { Caravans } from './caravans';
import { Bastions } from './bastions';
import { Cannons } from './cannons';
import { Debris, Plumes } from './debris';
import { Greens } from './greens';
import { Signs } from './signs';
import { SPOT, Wares } from './wares';
import { Ramparts } from './ramparts';
import { STYLES } from '../castles';
import type { Flags } from '../flags';
import { blend, onSeason } from '../season-look';
import type { HouseKit } from '../models';

const FIG_SCALE = 2.6;
/** Cores das túnicas dos colonos (cada um a sua, como numa feira). */
const TUNICS: [number, number, number][] = [
  [0.85, 0.2, 0.14], [0.18, 0.4, 0.85], [0.26, 0.62, 0.24], [0.97, 0.72, 0.18], [0.9, 0.48, 0.16],
  [0.58, 0.3, 0.62], [0.14, 0.58, 0.62], [1, 1, 1], [0.75, 0.16, 0.36]
];
/** Bichos à volta de cada edifício pronto: espécie, quantos, raio do pasto, distância ao edifício. */
const HERDS: Partial<Record<BuildingType, [AnimalKind, number, number, number | [number, number]][]>> = {
  quinta: [['ovelha', 7, 2.6, [-8.5, 16]], ['galinha', 5, 4, 9]],
  corticeiro: [['porco', 5, 8, 18]],
  padaria: [['galinha', 4, 3.5, 8]],
  lagar: [['galinha', 3, 3, 9]],
  casa: [['galinha', 3, 3, 8]],
  lenhador: [['porco', 3, 6, 14]]
};
/** Anexos de cada edifício pronto (modelos do Blender): nome, posição local x, z e rotação. */
const EXTRAS: Partial<Record<BuildingType, [string, number, number, number][]>> = {
  quinta: [['horta', -7, 8.5, 0], ['curral', -7, 16.5, 0]],
  casa: [['horta', 0, 7.6, 0]]
};
/** Retângulo da seara da quinta (coordenadas locais). */
const FIELD = { x0: 1.5, x1: 14.5, z0: -10, z1: 10 };
/** Lado da porta de cada edifício que não a tem no meio da frente (−z local): [x, z, direção x, direção z]. */
const DOORS: Partial<Record<BuildingType, [number, number, number, number]>> = {
  igreja: [15.2, 0, 1, 0], quinta: [-6.5, -9.5, 0, -1]
};
/** Edifícios com lume aceso: fumo na chaminé quando trabalham (posição local da chaminé). */
const SMOKE: Partial<Record<BuildingType, [number, number, number]>> = {
  padaria: [4.5, 5.2, 0], quinta: [-10, 7.2, 0], casa: [2, 8.4, 0.9]
};

/** Um edifício no mapa. `key`: sítio e nível com que foi feito; `flame`: de onde sai o fumo. */
interface Shown { /** Como corre o trabalho, visto de fora, e se está com as cores apagadas. */ front?: Front; dull?: boolean; key: string; body: Mesh; scaffold?: Mesh; built: boolean; smoke?: ParticleSystem; flame?: [number, number, number]; herds?: number[]; extras?: Mesh[]; pads: Pad[]; pop: number; prog: number; /** Fase dos estragos que se está a ver, e o entulho à volta. */ harm?: number; rubble?: Mesh[] }

/** Liga o estado da simulação ao que se vê: edifícios, obras, colonos, estradas, incursões e fronteira. */
export class GameView {
  private templates = new Map<BuildingType, Mesh>();
  /** As casas que o jogador constrói, por nível: as pobres, as caiadas (o modelo próprio da terra e a casa comum, com as cores dela) e os solares. */
  private homes: Home[][] = [];
  private scaffold: Mesh;
  private meshes = new Map<number, Shown>();
  /** Edifício que está na mão para mudar de sítio: fica esbatido. */
  private faded: number | null = null;
  readonly puffs: Puffs;
  readonly pops: ResourcePops;
  /** O que falta às oficinas paradas, e a mercadoria à porta das outras. */
  readonly signs: Signs; readonly wares: Wares;
  /** Terreiros em socalco debaixo de cada edifício, horta e curral. */
  readonly pads: Pads;
  /** Retângulo ocupado por cada modelo (coordenadas locais): centro e meias-medidas, com folga. */
  private bounds = new Map<string, { cx: number; cz: number; hx: number; hz: number }>();
  readonly animals: Animals;
  private workers: Workers;
  private extraTpl = new Map<string, Mesh>();
  private tunics = new Float32Array(3 * 1024);
  private smokeTex: Texture;
  private time = 0;
  private carriers: Mesh; private cargo: Mesh;
  readonly ramparts: Ramparts;
  readonly cannons: Cannons;
  /** Pedras a saltar e colunas de fumo. */
  readonly debris: Debris; readonly plumes: Plumes;
  readonly bastions: Bastions;
  /** Árvores, bancos, candeeiros e quintais entre as casas. */
  readonly greens: Greens;
  readonly troops: Troops;
  readonly caravans: Caravans;
  private border?: Mesh; private borderMat?: StandardMaterial;
  private posts?: Mesh;
  private borderKey = '';
  private fieldMat?: StandardMaterial;
  private wheatMat?: StandardMaterial;
  private crops: Mesh[] = [];
  private buf = { car: new Float32Array(16 * 1024), crg: new Float32Array(16 * 1024) };

  constructor(private scene: Scene, private terrain: Terrain, readonly game: Game, private home: Settlement, private look: Look, private roads: Roads, flags: Flags, fort?: HouseKit, private veg?: Vegetation) {
    const puff = puffTexture(scene);
    this.smokeTex = puff;
    this.puffs = new Puffs(scene, puff);
    onSeason(() => this.dressCrops());
    this.debris = new Debris(scene, look, (x, z) => this.ground(x, z)); this.plumes = new Plumes(scene, puff);
    this.pops = new ResourcePops(scene); this.signs = new Signs(scene); this.wares = new Wares(scene, look);
    const style = STYLES[home.def.style ?? 'marvao'];
    // Edifícios do Blender: a saída do fumo vem com o modelo.
    for (const v of kitRef.edif?.variants ?? []) if (v.name && v.smoke && v.name in BUILDINGS) SMOKE[v.name as BuildingType] = v.smoke;
    for (const type of Object.keys(BUILDINGS) as BuildingType[]) {
      if (BUILDINGS[type].stages || BUILDINGS[type].guns) continue; // castelo e baluartes fazem-se à parte
      const { body } = buildingModel(type, scene);
      body.setEnabled(false);
      this.templates.set(type, body);
      this.bounds.set(type, boundsOf(body));
    }
    this.homes = [1, 2, 3].map(n => (n === 2 ? playerHouses(scene, style) : rankHouses(scene, style, n)));
    this.homes.forEach((l, n) => l.forEach((h, i) => { h.body.metadata = { size: `casa_${n + 1}_${i}` }; this.bounds.set(`casa_${n + 1}_${i}`, boundsOf(h.body)); }));
    this.scaffold = scaffoldModel(scene);
    this.carriers = figureModel(scene, [0.55, 0.42, 0.28], false, 'colono');
    this.cargo = cargoModel(scene);
    for (const m of [this.carriers, this.cargo]) {
      m.makeGeometryUnique();
      m.alwaysSelectAsActiveMesh = true; // as instâncias mudam de sítio a cada frame
      look.addCaster(m);
    }
    this.carriers.thinInstanceSetBuffer('matrix', this.buf.car, 16, false);
    this.carriers.thinInstanceSetBuffer('tint', this.tunics, 3, false);
    this.pads = new Pads(scene, terrain, look);
    roads.ground = (x, z) => this.pads.groundAt(x, z);
    this.pads.onRoad = (x, z) => roads.near(x, z);
    this.pads.onChange = (x, z, r) => { roads.redrape(x, z, r); this.ramparts?.redrape(); this.greens?.redrape(); };
    this.ramparts = new Ramparts(scene, fort, look, game, (x, z) => this.ground(x, z), flags, this.puffs, veg, style, this);
    this.cannons = new Cannons(scene, look, this.puffs);
    this.bastions = new Bastions(scene, look, game, (x, z) => this.ground(x, z), flags, this.cannons, this.puffs, veg);
    this.troops = new Troops(scene, look, game, (x, z) => roads.heightAt(x, z), this.puffs, this.cannons, this.ramparts, roads.vide);
    this.caravans = new Caravans(scene, look, game, roads.vide, (x, z) => roads.heightAt(x, z));
    roads.onPath = (x, z, r) => this.veg?.clearAround(x, z, r); // o caminho abre clareira
    const ground = { heightAt: (x: number, z: number) => this.ground(x, z) };
    this.animals = new Animals(scene, ground, look);
    this.workers = new Workers(scene, ground, look);
    for (const name of new Set(['horta', 'curral', ...Object.values(ANNEXES).flat().map(e => e[0])])) {
      const k = kitRef.edif?.index(name) ?? -1;
      if (k < 0 || !kitRef.edif) continue;
      const m = kitRef.edif.single(k, name === 'horta' || name === 'curral' ? [1, 1, 1] : style.trims[0][0], scene, `anexo_${name}`);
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
    // A tropa em sentido também precisa de lugar: onde ela forma não se plantam árvores.
    const parade = () => { const at = this.yards(), out = new Set<number>(); for (const k of CORPS) for (let i = 0; i < game.corps[k] + 6; i++) { const q = at(k, i); out.add(keyOf(...game.grid.cellAt(q.x, q.z))); } return out; };
    this.greens = new Greens(scene, look, game, (x, z) => this.ground(x, z), parade, veg, look.shadows ? 240 : 110);
    this.ambientHerds();
    this.cargo.thinInstanceSetBuffer('matrix', this.buf.crg, 16, false);
  }

  /**
   * Seara da quinta: uma malha que acompanha o relevo (a quinta é rígida e, em encosta, a seara
   * ficaria enterrada), com o ladrilho de trigo cozido no Blender. Filha do edifício, cresce com a obra.
   */
  /** A seara ao longo do ano: verde e baixa na primavera, dourada e alta no verão, restolho no outono, a nascer no inverno. */
  private dressCrops() {
    const c = (a: number[], b: number[], d: number[]) => new Color3(blend(a), blend(b), blend(d));
    if (this.fieldMat) this.fieldMat.diffuseColor = c([0.62, 1.1, 0.74, 0.52], [1.02, 1, 0.56, 0.66], [0.5, 0.86, 0.5, 0.44]);
    if (this.wheatMat) this.wheatMat.diffuseColor = c([0.66, 1.08, 0.86, 0.6], [1.12, 1, 0.7, 0.86], [0.6, 0.86, 0.6, 0.6]);
    for (const m of this.crops) if (!m.isDisposed()) m.position.y = blend([-0.16, 0, -0.5, -0.42]);
  }
  makeField(body: Mesh) {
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
      new GustPlugin(m, 0.5); // o vento a passar na seara
      this.fieldMat = m;
    }
    const X0 = FIELD.x0, X1 = FIELD.x1, Z0 = FIELD.z0, Z1 = FIELD.z1, TOP = 0.62, TILE = 4;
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
    this.crops = this.crops.filter(q => !q.isDisposed()); this.crops.push(m); this.dressCrops();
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
      new SwayPlugin(wm, 0.46, 0.0);
      new GustPlugin(wm, 0.5);
      this.wheatMat = wm;
    }
    tufts.material = this.wheatMat; this.dressCrops();
    tufts.parent = m;
    tufts.isPickable = false;
    this.look.addReceiver(tufts);
  }

  /** Modelo-fantasma para colocar edifícios, à frente do terreno e das árvores (o lote é a grelha que o pinta). */
  ghost(type: BuildingType, level = 1): Mesh {
    const g = (this.homeOf(type, level, 0, 0)?.body ?? this.templates.get(type)!).clone(`fantasma_${type}`)!;
    g.makeGeometryUnique();
    g.setEnabled(true);
    for (const m of [g, ...g.getChildMeshes()] as Mesh[]) { m.isPickable = false; m.renderingGroupId = 1; m.renderOverlay = true; }
    return g;
  }

  /** Verde: cabe aqui; amarelo: cabe, mas faltam materiais; vermelho: não cabe. */
  tintGhost(g: Mesh, as: 'good' | 'poor' | 'bad') {
    const c = as === 'good' ? new Color3(0.45, 1, 0.3) : as === 'poor' ? new Color3(1, 0.7, 0.1) : new Color3(1, 0.12, 0.06);
    for (const m of [g, ...g.getChildMeshes()]) { m.overlayColor = c; m.overlayAlpha = as === 'good' ? 0.12 : as === 'poor' ? 0.4 : 0.5; }
  }

  disposeGhost(g: Mesh) { g.dispose(); }

  /** Esbate o edifício que se está a mudar de sítio (sem nada: volta ao normal). */
  fade(id: number | null) {
    const paint = (e: Shown | undefined, v: number) => { for (const m of e ? [e.body, ...e.body.getChildMeshes(), ...(e.extras ?? [])] : []) m.visibility = v; };
    if (this.faded !== null) paint(this.meshes.get(this.faded), 1);
    this.faded = id;
    if (id !== null) paint(this.meshes.get(id), 0.35);
  }

  /** Que modelo de casa cabe a este sítio, em cada nível. */
  private homeOf(type: BuildingType, level: number, x: number, z: number): Home | undefined {
    const l = type === 'casa' ? this.homes[level - 1] : undefined;
    return l?.length ? l[Math.floor(hash2(Math.round(x), Math.round(z), 11) * l.length)] : undefined;
  }
  /** Tudo o que há no terreiro além do edifício: a horta e o curral de sempre, e o que os níveis trazem. */
  extras(type: BuildingType, level = 1): [string, number, number, number][] {
    return [...(EXTRAS[type] ?? []), ...(ANNEXES[type] ?? []).slice(0, level - 1)].filter(e => this.extraTpl.has(e[0]));
  }

  /** Altura do chão, contando com os terreiros dos edifícios. */
  ground(x: number, z: number) { return this.pads ? this.pads.groundAt(x, z) : this.terrain.heightAt(x, z); }

  /** Terreiro de um modelo (edifício ou anexo) posto em x, z com rotação rot: centro no mundo e meias-medidas. */
  private padRect(name: string, x: number, z: number, rot: number) {
    const b = this.bounds.get(name) ?? { cx: 0, cz: 0, hx: 5, hz: 5 };
    const c = Math.cos(rot), s = Math.sin(rot);
    return { x: x + b.cx * c + b.cz * s, z: z - b.cx * s + b.cz * c, hx: b.hx, hz: b.hz };
  }

  /** Retângulo local do terreiro de um edifício (o da quinta inclui a seara). */
  private yard(type: BuildingType, home?: Home) {
    const b = this.bounds.get((home?.body.metadata as { size: string } | undefined)?.size ?? type)!;
    if (type !== 'quinta' || !kitRef.edif) return b;
    const x0 = Math.min(b.cx - b.hx, FIELD.x0 - 0.8), x1 = Math.max(b.cx + b.hx, FIELD.x1 + 0.8), z0 = Math.min(b.cz - b.hz, FIELD.z0 - 0.8), z1 = Math.max(b.cz + b.hz, FIELD.z1 + 0.8);
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2 };
  }

  /** Terreiros de um edifício: o seu e os dos anexos (horta, curral), todos à mesma cota. */
  padRects(type: BuildingType, x: number, z: number, rot: number, level = 1): { main: Rect; extras: Rect[]; top: number } {
    const c = Math.cos(rot), s = Math.sin(rot);
    const b = this.yard(type, this.homeOf(type, level, x, z));
    const main = { x: x + b.cx * c + b.cz * s, z: z - b.cx * s + b.cz * c, hx: b.hx, hz: b.hz, rot };
    const extras = this.extras(type, level).filter(e => !ATTACHED.has(e[0])).map(([name, lx, lz, lr]) =>
      ({ ...this.padRect(name, x + lx * c + lz * s, z - lx * s + lz * c, rot + lr), rot: rot + lr }));
    return { main, extras, top: this.pads.topFor([main, ...extras]) };
  }

  /** Altura a que um edifício assenta (a do seu terreiro), para o fantasma de colocação. */
  seatBuilding(type: BuildingType, x: number, z: number, rot: number) { return this.padRects(type, x, z, rot).top; }

  /** Porta de um edifício no mundo (à beira do terreiro), para a rua lá chegar. */
  private door(type: BuildingType, x: number, z: number, rot: number): Door {
    const b = this.bounds.get(type)!, [lx, lz, nx, nz] = DOORS[type] ?? [b.cx, b.cz - b.hz, 0, -1];
    const c = Math.cos(rot), s = Math.sin(rot);
    return { x: x + lx * c + lz * s, z: z - lx * s + lz * c, nx: nx * c + nz * s, nz: -nx * s + nz * c };
  }

  /** A porta de um edifício já feito, por onde a gente entra e sai. */
  doorOf(b: Building) { const { x, z } = this.door(b.type, b.x, b.z, b.rot); return { x, z }; }

  /** Altura de assentamento: o ponto mais baixo da pegada, para não flutuar em encosta. */
  seat(x: number, z: number, r: number) {
    let h = Infinity;
    for (const [dx, dz] of [[0, 0], [-r, -r], [r, -r], [-r, r], [r, r]]) h = Math.min(h, this.ground(x + dx * 0.7, z + dz * 0.7));
    return h;
  }

  /** Figuras exageradas ao longe (para se verem) e quase à escala ao perto. */
  /** Tamanho com que se desenha a gente (cresce ao longe, para se ver). */
  figScale = FIG_SCALE;

  private dtFig = 0;
  /** Tempo de jogo da última imagem. */
  private clock = -1;

  sync(realDt: number) {
    this.time += realDt;
    this.dtFig = realDt;
    this.syncMarked();
    const cam = this.scene.activeCamera as { radius?: number } | null;
    this.figScale = Math.max(1.3, Math.min(FIG_SCALE, (cam?.radius ?? 300) / 100));
    const s = this.game.s;
    const alive = new Set<number>(), step = this.clock < 0 ? 0 : Math.max(0, Math.min(5, s.time - this.clock));
    this.clock = s.time;
    for (const b of s.buildings) {
      if (BUILDINGS[b.type].stages) { this.syncStage(b); continue; }
      if (BUILDINGS[b.type].guns) continue;
      alive.add(b.id);
      const level = b.level ?? 1, key = `${b.x},${b.z},${b.rot},${level}`;
      let e = this.meshes.get(b.id);
      // Mudou de sítio ou de nível: sai o que lá estava e volta a aparecer, num salto.
      const redo = !!e && e.key !== key, grew = redo && e!.key.startsWith(`${b.x},${b.z},${b.rot},`);
      if (redo) { this.take(b.id, e!); e = undefined; }
      if (!e) {
        const own = this.homeOf(b.type, level, b.x, b.z);
        const body = (own?.body ?? this.templates.get(b.type)!).clone(`b_${b.id}`)!;
        body.setEnabled(true);
        // Primeiro aplana-se o terreiro (com muro de pedra do lado de baixo); o edifício assenta nele.
        const pr = this.padRects(b.type, b.x, b.z, b.rot, level);
        const pad = this.pads.add(pr.main, pr.top, b.id, true);
        const yard = pr.extras.map(e => this.pads.add(e, pr.top, b.id, false));
        body.position.set(b.x, pad.top, b.z);
        body.rotation.y = b.rot;
        body.metadata = { buildingId: b.id };
        this.look.addCaster(body); this.look.addReceiver(body);
        body.getChildMeshes().forEach(c => this.look.addCaster(c));
        const sc = this.scaffold.clone(`obra_${b.id}`)!;
        sc.setEnabled(true); sc.position.copyFrom(body.position); sc.rotation.y = b.rot;
        this.look.addCaster(sc);
        // O que já estava pronto (jogo gravado) aparece assente; o resto salta quando a obra acaba.
        e = { key, body, scaffold: sc, built: false, pads: [pad, ...yard], pop: b.built >= 1 && !redo ? 9 : 0, prog: b.progress, flame: own ? own.smoke : SMOKE[b.type] };
        if (this.faded === b.id) this.faded = null;
        this.meshes.set(b.id, e);
        // Terreiro de terra batida à volta do edifício (a seara fica com erva seca).
        this.veg?.clearAround(b.x, b.z, BUILDINGS[b.type].footprint + 6);
        for (const q of e.pads) this.veg?.clearAround(q.x, q.z, this.pads.reach(q) - q.R * 0.35);
        if (b.type === 'quinta' && kitRef.edif) this.makeField(body);
        const lot = b.lot && this.game.grid.lot(b.type, ...b.lot);
        if (lot && b.type !== 'camara') this.roads.connect(b.id, this.door(b.type, b.x, b.z, b.rot), lot.door);
        this.terrain.paint(b.x, b.z, BUILDINGS[b.type].footprint * 0.5 + 4, b.type === 'quinta' ? [0.5, 0.2, 0] : [0.15, 0.4, 0.03]);
      }
      // A obra sobe do chão.
      if (b.built < 1) {
        // A cada martelada a obra achata e estica um pouco.
        const w = 0.05 * Math.sin(this.time * 9 + b.id);
        e.body.scaling.set(1 - w * 0.4, Math.max(0.02, b.built) * (1 + w), 1 - w * 0.4);
      } else if (!e.built) {
        e.built = true;
        e.body.scaling.set(1, 1, 1);
        if (e.pop < 9) { this.puffs.ring(b.x, e.body.position.y, b.z, BUILDINGS[b.type].footprint * (grew ? 1.1 : 0.75), grew ? 40 : 26); this.onDone?.(b); }
        e.scaffold?.dispose(); e.scaffold = undefined;
        if (e.flame) e.smoke = this.makeSmoke(e.body, e.flame);
        const cr = Math.cos(b.rot), sr = Math.sin(b.rot);
        const toWorld = (lx: number, lz: number) => [b.x + lx * cr + lz * sr, b.z - lx * sr + lz * cr];
        e.herds = (HERDS[b.type] ?? []).map(([kind, n, r, at], i) => {
          if (Array.isArray(at)) { const [hx, hz] = toWorld(at[0], at[1]); return this.animals.addHerd(kind, hx, hz, n, r); }
          const a = b.rot + 2.2 + i * 2.1 + (b.id % 5) * 0.4; // à volta, sem cair em cima do edifício
          return this.animals.addHerd(kind, b.x + Math.sin(a) * at, b.z + Math.cos(a) * at, n, r);
        });
        // Hortas e currais, no mesmo terreiro do edifício.
        e.extras = [];
        for (const [name, lx, lz, lr] of this.extras(b.type, level)) {
          const tpl = this.extraTpl.get(name)!;
          const [wx, wz] = toWorld(lx, lz);
          const m = tpl.clone(`${name}_${b.id}`)!;
          m.setEnabled(true);
          if (ATTACHED.has(name)) m.parent = e.body; // salta com ele
          else { m.position.set(wx, e.body.position.y, wz); m.rotation.y = b.rot + lr; }
          this.look.addCaster(m); this.look.addReceiver(m);
          e.extras.push(m);
        }
        this.workers.add(b.id, b.type, b.x, e.body.position.y, b.z, b.rot, () => b.working, () => !b.fire && b.workers >= BUILDINGS[b.type].workers && !this.game.havoc.idle(b) && this.game.havoc.stage(b) < 3);
      }
      if (b.hurt || e.harm) this.syncHarm(b, e);
      // Obras para o nível seguinte, ou para reparar estragos: andaimes à volta, e o edifício a trabalhar na mesma.
      if (b.built >= 1 && (b.up !== undefined || !!b.mending) !== !!e.scaffold) {
        if (e.scaffold) { e.scaffold.dispose(); e.scaffold = undefined; }
        else { const sc = e.scaffold = this.scaffold.clone(`melhoria_${b.id}`)!; sc.setEnabled(true); sc.position.copyFrom(e.body.position); sc.rotation.y = b.rot; if (b.type === 'torre') sc.scaling.y = 2; this.look.addCaster(sc); }
      }
      // Fumo só quando há lume: casas sempre, oficinas enquanto trabalham.
      if (e.smoke) e.smoke.emitRate = b.type === 'casa' || BUILDINGS[b.type].trains ? 2.4 : b.working ? 3.6 : 0;
      // Velas do moinho a rodar quando trabalha.
      if (b.type === 'moinho' && b.built >= 1) {
        const sails = e.body.getChildMeshes()[0];
        if (sails) sails.rotation.z += realDt * (b.working ? 1.7 : 0.35); // sem padarias a trabalhar, só o vento
      }
      if (e.built && e.pop < 2) {
        e.pop += realDt;
        const [w, h] = e.pop < 2 ? popScale(e.pop) : [1, 1];
        e.body.scaling.set(w, h, w);
      }
      // Ciclo acabado: salta um balão com o que se produziu.
      const done = e.built && b.progress < e.prog - 0.01;
      if (e.built) this.tell(b, e, step, done);
      if (done) {
        const def = BUILDINGS[b.type], out = def.trains ? 'soldado' : def.outputs && (Object.keys(def.outputs)[0] as Resource);
        if (out) this.pops.pop(out, b.x, e.body.position.y + (b.type === 'moinho' ? 15 : 8.5), b.z);
      }
      e.prog = b.progress;
    }
    for (const [id, e] of this.meshes) if (!alive.has(id)) this.take(id, e);
    this.roads.sync(this.game);
    this.pads.flush();
    this.greens.sync(realDt);
    this.ramparts.sync(realDt);
    this.bastions.sync(realDt);
    this.cannons.sync(realDt);
    syncChar();
    this.debris.sync(realDt); this.plumes.sync(realDt);
    this.pops.sync(realDt, cam?.radius ?? 300); this.wares.sync(realDt);
    this.syncFigures();
    this.syncBorder();
  }

  /** Como corre o trabalho, visto de fora: o monte à porta, as cores apagadas de quem parou e o balão com o que lhe falta. */
  private tell(b: Building, e: Shown, dt: number, done: boolean) {
    const broken = !!b.hurt && !b.mending && !b.fire && !this.game.s.raids.length;
    const d = doing(this.game, b), out = BUILDINGS[b.type].outputs, r = out && (Object.keys(out)[0] as Resource);
    if (!e.front && d.as === 'nada') { this.signs.set(b.id, broken ? 'estrago' : null, b.x, e.body.position.y + 9, b.z); return; }
    const f = (e.front ??= new Front(d, !!r)), came = f.step(dt, d, done), idle = f.now.as === 'falta' || f.now.as === 'gente' || f.now.as === 'parado';
    if (r) {
      const q = this.bounds.get(b.type)!, [side, away, back] = SPOT[b.type] ?? [1, -1.6, -0.9], lx = q.cx + side * (q.hx + away), lz = q.cz - q.hz + back, c = Math.cos(b.rot), s = Math.sin(b.rot), x = b.x + lx * c + lz * s, z = b.z - lx * s + lz * c;
      this.wares.set(b.id, r, { x, y: this.ground(x, z), z, yaw: b.rot }, f.heap, came);
    }
    if (idle !== !!e.dull && !e.harm) { e.dull = idle; char([e.body, ...e.body.getChildMeshes(), ...(e.extras ?? [])].filter(m => !/^(seara|espigas)/.test(m.name)), idle ? -1 : 0, twin); }
    this.signs.set(b.id, broken ? 'estrago' : f.now.as === 'falta' ? f.now.r! : f.now.as === 'gente' || f.now.as === 'parado' ? f.now.as : null, b.x, e.body.position.y + (b.type === 'moinho' ? 15 : b.type === 'mercado' || b.type === 'pedreira' ? 6 : 9), b.z);
  }

  /** Edifício que ardeu: chamas e fumo enquanto arde, fuligem e buracos conforme os estragos, e entulho à volta quando está em ruínas. */
  private syncHarm(b: Building, e: Shown) {
    const stage = b.built >= 1 ? this.game.havoc.stage(b) : 0, was = e.harm ?? 0, y = e.body.position.y, F = BUILDINGS[b.type].footprint, tall = Math.min(9, Math.max(4, F * 0.55));
    if (stage !== was) {
      e.harm = stage || undefined; e.dull = false;
      const all = [e.body, ...e.body.getChildMeshes(), ...(e.extras ?? [])], field = all.filter(m => m.name === 'seara');
      char(all.filter(m => !field.includes(m) && !field.some(f => m.parent === f)), stage, twin);
      for (const m of field) m.setEnabled(stage < 2); // a seara ardeu
      if (stage > was) this.debris.burst({ x: b.x, y: y + tall * 0.6, z: b.z }, 10 + stage * 8, 0, 0, 6, 0.45, F * 0.3);
      else this.puffs.ring(b.x, y, b.z, F * 0.7, 18);
      const k = kitRef.edif?.index('escombros') ?? -1;
      if (stage > 2 && !e.rubble && k >= 0) e.rubble = [0, 1, 2].map(i => {
        const m = kitRef.edif!.single(k, [1, 1, 1], this.scene, `entulho_${b.id}`), a = b.rot + 0.7 + i * 2.2 + (b.id % 7) * 0.3, r = F * 0.42;
        m.position.set(b.x + Math.sin(a) * r, y - 0.1, b.z + Math.cos(a) * r); m.rotation.y = a * 3; m.scaling.setAll(0.5 + 0.12 * ((b.id + i) % 3)); m.isPickable = false;
        char([m], 1, twin); this.look.addCaster(m); this.look.addReceiver(m);
        return m;
      });
      else if (stage < 3 && e.rubble) { for (const m of e.rubble) m.dispose(); e.rubble = undefined; }
    }
    const burning = !!b.fire, key = `fogo${b.id}`;
    this.plumes.set(`${key}c`, burning ? { x: b.x, y: y + tall * 0.55, z: b.z, kind: 'chama', rate: 20 + stage * 8, spread: F * 0.32 } : null);
    this.plumes.set(key, burning || stage > 1 ? { x: b.x, y: y + tall * 0.8, z: b.z, kind: 'incendio', rate: burning ? 2.2 : stage > 2 ? 0.7 : 0.35, spread: F * 0.2 } : null);
  }

  /** Tira um edifício do mapa, com tudo o que é dele. */
  private take(id: number, e: Shown) {
    if (e.harm) { this.plumes.set(`fogo${id}c`, null); this.plumes.set(`fogo${id}`, null); for (const m of e.rubble ?? []) m.dispose(); }
    this.wares.remove(id); this.signs.set(id, null);
    e.smoke?.dispose(false); // (a textura da nuvem é de todos)
    for (const m of e.extras ?? []) m.dispose();
    e.body.dispose(); e.scaffold?.dispose(); this.meshes.delete(id);
    for (const h of e.herds ?? []) this.animals.removeHerd(h);
    for (const p of e.pads) this.pads.remove(p);
    this.workers.remove(id);
    this.roads.disconnect(id);
  }

  private compose(out: Float32Array, i: number, x: number, z: number, yaw: number, scale = this.figScale, walk = 0) {
    const y = this.roads.heightAt(x, z);
    if (walk) walkMatrix(out, i, x, y, z, yaw, scale, this.time * 9 + walk);
    else idleMatrix(out, i, x, y, z, yaw, scale, this.time * 2 + i * 1.3);
  }

  /** Rebanhos no campo à volta da vila, desde o início: ovelhas nas pastagens e porcos no montado. */
  private ambientHerds() {
    const c = this.home.center;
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
    const away = this.game.havoc.deserted;
    for (const c of s.carriers) {
      if (n >= 1024) break;
      if (away.length && this.game.hides(c, away)) continue;
      const { x, z, yaw } = this.carrierAt(c);
      this.tunics.set(TUNICS[c.id % TUNICS.length], n * 3);
      this.compose(this.buf.car, n++, x, z, yaw, this.figScale, c.id);
      if (c.cargo) this.compose(this.buf.crg, k++, x, z, yaw, this.figScale, c.id);
    }
    this.carriers.thinInstanceCount = n; this.carriers.thinInstanceBufferUpdated('matrix'); this.carriers.thinInstanceBufferUpdated('tint');
    this.cargo.thinInstanceCount = k; this.cargo.thinInstanceBufferUpdated('matrix');

    this.caravans.sync(this.dtFig, this.figScale);

    this.troops.sync(this.figScale, this.yards());
  }

  /**
   * Em casa, cada tipo de tropa forma ao lado do edifício onde treina ou, dentro da vila, onde o jogador quis. Quem não tem
   * edifício seu fica no do lado, a seguir aos outros; e, enquanto não há nenhum, é ao lado da Câmara.
   */
  private yards(): Yard {
    const g = this.game, men = g.corps, taken = new Map<number, number>(), spots = {} as Record<Corps, (i: number) => Slot>;
    for (const k of CORPS) {
      const ride = k === 'cavalo', deep = ride ? 3 : 5, gapX = ride ? 3.2 : 2.6, gapZ = ride ? 4.6 : 2.6, at = g.bands.standOf(k), h = g.hall;
      if (at && g.bands.inTown(at)) {
        // Num sítio à escolha: em linhas viradas para fora da vila.
        const yaw = Math.hypot(at.x - h.x, at.z - h.z) > 12 ? Math.atan2(at.x - h.x, at.z - h.z) : h.rot + Math.PI, s = Math.sin(yaw), c = Math.cos(yaw);
        spots[k] = i => { const u = ((i % 5) - 2) * gapX, v = -Math.floor(i / 5) * gapZ; return { x: at.x + c * u + s * v, z: at.z - s * u + c * v, yaw }; };
        continue;
      }
      const b = g.camps(k)[0] ?? g.camps()[0] ?? h, yard = this.bounds.get(b.type)!, cr = Math.cos(b.rot), sr = Math.sin(b.rot), off = taken.get(b.id) ?? 0;
      taken.set(b.id, off + (men[k] ? Math.ceil(men[k] / deep) * gapX + 0.6 : 0));
      const side = yard.cx + yard.hx + 3 + off, front = yard.cz - yard.hz + 2 + (ride ? 0.6 : 0);
      spots[k] = i => { const lx = side + Math.floor(i / deep) * gapX, lz = front + (i % deep) * gapZ; return { x: b.x + lx * cr + lz * sr, z: b.z - lx * sr + lz * cr, yaw: b.rot + Math.PI }; };
    }
    return (k, i) => spots[k](i);
  }

  /** Os carregadores que andam na rua: onde vai cada um e o que leva. */
  porters() {
    const away = this.game.havoc.deserted;
    return this.game.s.carriers.filter(c => !away.length || !this.game.hides(c, away)).map(c => ({ id: c.id, cargo: c.cargo, ...this.carrierAt(c) }));
  }
  /** Tocaram neste edifício: dá um saltinho. */
  nudge(id: number) { const e = this.meshes.get(id); if (e?.built && e.pop >= 2 && this.dtFig > 0) e.pop = 0.24; }
  /** Acabou-se uma obra. */
  onDone?: (at: { x: number; z: number }) => void;

  /** Avisa a cada golpe de ferramenta (som). */
  set onStrike(f: NonNullable<Workers['onStrike']>) { this.workers.onStrike = f; }

  /** Onde vai um carregador: pela rua do seu edifício, da Câmara para lá ou de volta. */
  private carrierAt(c: Carrier) {
    const out = this.game.s.buildings.find(b => b.type !== 'camara' && b.x === c.to.x && b.z === c.to.z);
    const b = out ?? this.game.s.buildings.find(b => b.type !== 'camara' && b.x === c.from.x && b.z === c.from.z);
    const r = b && this.roads.route(b.id);
    if (r) {
      const p = r.at(out ? c.t : 1 - c.t);
      return out ? p : { ...p, yaw: p.yaw + Math.PI };
    }
    return { x: c.from.x + (c.to.x - c.from.x) * c.t, z: c.from.z + (c.to.z - c.from.z) * c.t, yaw: Math.atan2(c.to.x - c.from.x, c.to.z - c.from.z) };
  }

  private makeSmoke(body: Mesh, local: [number, number, number]): ParticleSystem {
    const ps = new ParticleSystem('fumo', 40, this.scene);
    ps.particleTexture = this.smokeTex; ps.textureMask = smokeTone;
    const em = new Mesh('fumoEm', this.scene);
    em.parent = body; em.position.set(...local);
    ps.emitter = em;
    // Baforadas redondas, uma a uma, que incham e se desfazem levadas pelo vento.
    ps.minEmitBox = new Vector3(-0.1, 0, -0.1); ps.maxEmitBox = new Vector3(0.1, 0, 0.1);
    ps.addColorGradient(0, new Color4(1, 1, 1, 0)); ps.addColorGradient(0.08, new Color4(1, 1, 1, 0.95));
    ps.addColorGradient(0.6, new Color4(0.98, 0.97, 1, 0.8)); ps.addColorGradient(1, new Color4(0.95, 0.95, 1, 0));
    ps.minSize = 1; ps.maxSize = 1; ps.minLifeTime = 3.2; ps.maxLifeTime = 4.4;
    ps.minEmitPower = 1.3; ps.maxEmitPower = 1.8;
    ps.direction1 = new Vector3(-0.1, 1, -0.05); ps.direction2 = new Vector3(0.2, 1, 0.2);
    ps.gravity = new Vector3(0.55, 0, 0.35); // vento leve
    ps.addSizeGradient(0, 0.7, 1.0); ps.addSizeGradient(0.3, 1.8, 2.3); ps.addSizeGradient(1, 3.0, 4.0);
    ps.minInitialRotation = -0.7; ps.maxInitialRotation = 0.7;
    ps.minAngularSpeed = -0.35; ps.maxAngularSpeed = 0.35;
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.emitRate = 2.6;
    ps.start();
    return ps;
  }

  /** Linhas de fronteira: a do nosso território, com marcos, e a vermelho a terra à volta das atalaias de Castela. */
  private syncBorder() {
    const mine = this.game.territory, theirs = this.game.castile?.land('deles') ?? [], r = (this.scene.activeCamera as { radius?: number } | null)?.radius ?? 300;
    // De longe as tiras são mais largas, senão não se viam.
    const wide = r < 260 ? 0.7 : r < 520 ? 1.5 : r < 950 ? 3 : 5.5;
    const key = [mine, theirs].map(l => l.map(o => `${o.x},${o.z},${o.r}`).join()).join('|') + wide;
    if (key === this.borderKey) return;
    this.borderKey = key;
    this.border?.dispose();
    const pos: number[] = [], col: number[] = [], idx: number[] = [], posts: number[] = [];
    const draw = (owners: readonly { x: number; z: number; r: number }[], c: [number, number, number], mark: boolean) => {
      for (const o of owners) {
        const N = Math.ceil((2 * Math.PI * o.r) / 12);
        const pt = (i: number, d = 0) => { const a = (i / N) * Math.PI * 2; return { x: o.x + Math.cos(a) * (o.r + d), z: o.z + Math.sin(a) * (o.r + d) }; };
        for (let i = 0; i < N; i += 2) {
          const p = pt(i);
          // Só o rebordo exterior (fora do território dos outros donos), em tracejado.
          if (owners.some(w => w !== o && (p.x - w.x) ** 2 + (p.z - w.z) ** 2 < w.r ** 2)) continue;
          const n = pos.length / 3;
          for (const f of [0, 0.6, 1.2]) for (const d of [-wide / 2, wide / 2]) { const q = pt(i + f, d); pos.push(q.x, this.ground(q.x, q.z) + 1.2, q.z); col.push(...c, 1); }
          for (const k of [0, 2]) idx.push(n + k, n + k + 1, n + k + 2, n + k + 1, n + k + 3, n + k + 2);
          // Um marco com a bandeira a cada quatro traços, com a bandeira ao longo da fronteira.
          if (mark && i % 8 === 0) posts.push(p.x, p.z, -((i / N) * Math.PI * 2 + Math.PI / 2));
        }
      }
    };
    draw(mine, [0.95, 0.95, 1], true);
    draw(theirs, [1, 0.12, 0.06], false);
    if (this.posts) {
      const n = posts.length / 3, m = new Float32Array(Math.max(1, n) * 16), S = 1.4;
      for (let j = 0; j < n; j++) this.compose(m, j, posts[j * 3], posts[j * 3 + 1], posts[j * 3 + 2], S);
      this.posts.thinInstanceSetBuffer('matrix', m, 16, true);
      this.posts.thinInstanceCount = n;
      this.posts.thinInstanceRefreshBoundingInfo(false);
    }
    if (!this.borderMat) {
      const m = this.borderMat = new StandardMaterial('fronteira', this.scene);
      m.disableLighting = true; m.emissiveColor = Color3.White(); m.specularColor = Color3.Black(); m.backFaceCulling = false; m.zOffset = -2;
    }
    const vd = new VertexData();
    vd.positions = pos; vd.colors = col; vd.indices = idx; vd.normals = pos.map((_, k) => (k % 3 === 1 ? 1 : 0));
    const b = this.border = new Mesh('fronteira', this.scene);
    vd.applyToMesh(b);
    b.material = this.borderMat; b.isPickable = false; b.freezeWorldMatrix();
  }

  /** Obras marcadas, à espera de materiais: o balão diz o que falta, e os andaimes ficam pelos pés. */
  private marked = new Set<number>();
  private syncMarked() {
    for (const b of this.game.s.buildings) {
      if (!b.waits) continue;
      this.marked.add(b.id);
      const at = this.works.get(b.id)?.stage.spots[0] ?? b, sc = this.meshes.get(b.id)?.scaffold;
      this.signs.set(b.id, this.game.lacks(b)[0] ?? null, at.x, this.ground(at.x, at.z) + 5, at.z);
      if (sc) sc.scaling.y = 0.22;
    }
    for (const id of this.marked) {
      const b = this.game.s.buildings.find(q => q.id === id), sc = this.meshes.get(id)?.scaffold;
      if (b?.waits) continue;
      this.marked.delete(id); this.signs.set(id, null);
      if (sc) sc.scaling.y = 1;
    }
  }

  // ---------- Castelo, por fases ----------

  private works = new Map<number, { stage: Stage; done: boolean; dust: number }>();
  private preview: Stage | null = null;
  /** Fase pronta: põe as bandeiras. */
  onStage?: (s: Stage) => void;

  /** Fase k do castelo. */
  stage(k: number): Stage | undefined { return this.home.stages[k]; }

  /** Mostra (ou esconde, com null) como vai ficar a próxima fase, no sítio dela. */
  showStage(s: Stage | null | undefined) {
    const paint = (g: Stage, on: boolean) => {
      for (const m of g.mesh.getChildMeshes()) { m.renderOverlay = on; m.overlayColor = new Color3(0.45, 1, 0.3); m.overlayAlpha = 0.3; }
      g.mesh.position.y = 0;
      g.mesh.setEnabled(on);
    };
    if (this.preview) paint(this.preview, false);
    this.preview = s ?? null;
    if (s) paint(s, true);
  }

  /** A obra sobe do chão, com pó à volta dos módulos; no fim ficam as bandeiras. */
  /** Meio de uma obra em fases (o castelo inteiro): para onde olhar. */
  heart(type: BuildingType): { x: number; z: number } | null {
    const l = this.game.s.buildings.filter(b => b.type === type).flatMap(b => this.works.get(b.id)?.stage.spots ?? []);
    return l.length ? { x: l.reduce((a, p) => a + p.x, 0) / l.length, z: l.reduce((a, p) => a + p.z, 0) / l.length } : null;
  }
  private syncStage(b: Building) {
    let w = this.works.get(b.id);
    if (!w) {
      const k = this.game.s.buildings.filter(q => q.type === b.type).indexOf(b), stage = this.stage(k);
      if (!stage) return;
      if (this.preview === stage) this.showStage(null);
      this.works.set(b.id, w = { stage, done: false, dust: 0 });
      for (const p of stage.spots) this.veg?.clearAround(p.x, p.z, 7);
      stage.mesh.setEnabled(true);
    }
    if (w.done) return;
    const { stage } = w, f = Math.min(1, b.built);
    stage.mesh.position.y = -stage.rise * (1 - f) + (f < 1 ? Math.sin(this.time * 9) * 0.05 : 0);
    if (f < 1) {
      if ((w.dust += this.dtFig) > 0.35) {
        w.dust = 0;
        const p = stage.spots[Math.floor(hash2(Math.floor(this.time * 10), b.id, 3) * stage.spots.length)];
        this.puffs.ring(p.x, p.y, p.z, 2.5, 5);
      }
      return;
    }
    w.done = true;
    for (const m of stage.mesh.getChildMeshes()) { m.computeWorldMatrix(true); m.freezeWorldMatrix(); }
    this.onStage?.(stage);
  }

  /** Edifício sob um ponto do mapa (para selecionar com toque): o dono do lote, ou a obra ali ao pé. */
  buildingAt(x: number, z: number): number | null {
    for (const [id, w] of this.works) if (w.stage.spots.some(p => Math.hypot(p.x - x, p.z - z) < 5)) return id;
    return this.game.ownerAt(x, z);
  }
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
