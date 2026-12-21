import { Mesh, Scene, Vector3, Color3, MeshBuilder, LinesMesh, Color4, StandardMaterial } from '@babylonjs/core';
import { Game } from '../sim/game';
import { BUILDINGS, BuildingType } from '../sim/data';
import { Terrain } from '../terrain';
import { buildingModel, scaffoldModel, figureModel, cargoModel } from './models';
import { Builder, v } from '../builder';

const FIG_SCALE = 2.2;

/** Liga o estado da simulação ao que se vê: edifícios, obras, colonos, estradas, incursões e fronteira. */
export class GameView {
  private templates = new Map<BuildingType, Mesh>();
  private scaffold: Mesh;
  private meshes = new Map<number, { body: Mesh; scaffold?: Mesh; built: boolean }>();
  private carriers: Mesh; private cargo: Mesh; private raiders: Mesh; private soldiers: Mesh;
  private border?: LinesMesh;
  private borderKey = '';
  private roads = new Map<number, Mesh>();
  private roadMat: StandardMaterial;
  private buf = { car: new Float32Array(16 * 1024), crg: new Float32Array(16 * 1024), rai: new Float32Array(16 * 512), sol: new Float32Array(16 * 128) };

  constructor(private scene: Scene, private terrain: Terrain, private game: Game, private castleDisplay: Vector3) {
    for (const type of Object.keys(BUILDINGS) as BuildingType[]) {
      if (type === 'castelo') continue;
      const { body } = buildingModel(type, scene);
      body.setEnabled(false);
      this.templates.set(type, body);
    }
    this.scaffold = scaffoldModel(scene);
    this.carriers = figureModel(scene, [0.55, 0.42, 0.28]);
    this.cargo = cargoModel(scene);
    this.raiders = figureModel(scene, [0.7, 0.12, 0.1], true);
    this.soldiers = figureModel(scene, [0.16, 0.3, 0.6], true);
    for (const m of [this.carriers, this.cargo, this.raiders, this.soldiers]) {
      m.makeGeometryUnique();
      m.alwaysSelectAsActiveMesh = true; // as instâncias mudam de sítio a cada frame
    }
    this.carriers.thinInstanceSetBuffer('matrix', this.buf.car, 16, false);
    this.cargo.thinInstanceSetBuffer('matrix', this.buf.crg, 16, false);
    this.raiders.thinInstanceSetBuffer('matrix', this.buf.rai, 16, false);
    this.soldiers.thinInstanceSetBuffer('matrix', this.buf.sol, 16, false);
    this.roadMat = new StandardMaterial('estrada', scene);
    this.roadMat.diffuseColor = new Color3(0.62, 0.5, 0.36);
    this.roadMat.specularColor = Color3.Black();
    this.roadMat.zOffset = -2;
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

  ground(x: number, z: number) { return this.terrain.heightAt(x, z); }

  /** Altura de assentamento: o ponto mais baixo da pegada, para não flutuar em encosta. */
  seat(x: number, z: number, r: number) {
    let h = Infinity;
    for (const [dx, dz] of [[0, 0], [-r, -r], [r, -r], [-r, r], [r, r]]) h = Math.min(h, this.ground(x + dx * 0.7, z + dz * 0.7));
    return h;
  }

  sync(realDt: number) {
    const s = this.game.s;
    const alive = new Set<number>();
    for (const b of s.buildings) {
      if (b.type === 'castelo') continue;
      alive.add(b.id);
      let e = this.meshes.get(b.id);
      if (!e) {
        const body = this.templates.get(b.type)!.clone(`b_${b.id}`)!;
        body.setEnabled(true);
        body.position.set(b.x, this.seat(b.x, b.z, BUILDINGS[b.type].footprint * 0.5), b.z);
        body.rotation.y = b.rot;
        body.metadata = { buildingId: b.id };
        const sc = this.scaffold.clone(`obra_${b.id}`)!;
        sc.setEnabled(true); sc.position.copyFrom(body.position); sc.rotation.y = b.rot;
        e = { body, scaffold: sc, built: false };
        this.meshes.set(b.id, e);
      }
      // A obra sobe do chão.
      if (b.built < 1) {
        e.body.scaling.set(1, Math.max(0.02, b.built), 1);
      } else if (!e.built) {
        e.built = true;
        e.body.scaling.set(1, 1, 1);
        e.scaffold?.dispose(); e.scaffold = undefined;
        this.makeRoad(b.id, b.x, b.z);
      }
      // Velas do moinho a rodar quando trabalha.
      if (b.type === 'moinho' && b.working) {
        const sails = e.body.getChildMeshes()[0];
        if (sails) sails.rotation.z += realDt * 1.6;
      }
    }
    for (const [id, e] of this.meshes) if (!alive.has(id)) {
      e.body.dispose(); e.scaffold?.dispose(); this.meshes.delete(id);
      this.roads.get(id)?.dispose(); this.roads.delete(id);
    }
    this.syncFigures();
    this.syncBorder();
  }

  private compose(out: Float32Array, i: number, x: number, z: number, yaw: number, scale = FIG_SCALE) {
    const y = this.ground(x, z);
    const c = Math.cos(yaw) * scale, sn = Math.sin(yaw) * scale, o = i * 16;
    out[o] = c; out[o + 1] = 0; out[o + 2] = -sn; out[o + 3] = 0;
    out[o + 4] = 0; out[o + 5] = scale; out[o + 6] = 0; out[o + 7] = 0;
    out[o + 8] = sn; out[o + 9] = 0; out[o + 10] = c; out[o + 11] = 0;
    out[o + 12] = x; out[o + 13] = y; out[o + 14] = z; out[o + 15] = 1;
  }

  private syncFigures() {
    const s = this.game.s;
    let n = 0, k = 0;
    for (const c of s.carriers) {
      if (n >= 1024) break;
      const x = c.from.x + (c.to.x - c.from.x) * c.t, z = c.from.z + (c.to.z - c.from.z) * c.t;
      const yaw = Math.atan2(c.to.x - c.from.x, c.to.z - c.from.z);
      this.compose(this.buf.car, n++, x, z, yaw);
      if (c.cargo) this.compose(this.buf.crg, k++, x, z, yaw);
    }
    this.carriers.thinInstanceCount = n; this.carriers.thinInstanceBufferUpdated('matrix');
    this.cargo.thinInstanceCount = k; this.cargo.thinInstanceBufferUpdated('matrix');

    let r = 0;
    for (const raid of s.raids) {
      const target = s.buildings.find(b => b.id === raid.targetId);
      const yaw = target ? Math.atan2(target.x - raid.x, target.z - raid.z) : 0;
      for (let i = 0; i < raid.strength && r < 512; i++) {
        const row = Math.floor(i / 4), col = (i % 4) - 1.5;
        this.compose(this.buf.rai, r++, raid.x + Math.cos(yaw) * col * 3 - Math.sin(yaw) * row * 3, raid.z - Math.sin(yaw) * col * 3 - Math.cos(yaw) * row * 3, yaw);
      }
    }
    this.raiders.thinInstanceCount = r; this.raiders.thinInstanceBufferUpdated('matrix');

    // Soldados em formação à porta do castelo.
    const c = this.castleDisplay;
    const sol = Math.min(128, s.soldiers);
    for (let i = 0; i < sol; i++) this.compose(this.buf.sol, i, c.x + 40 + (i % 6) * 3.2, c.z - 30 - Math.floor(i / 6) * 3.2, Math.PI / 2);
    this.soldiers.thinInstanceCount = sol; this.soldiers.thinInstanceBufferUpdated('matrix');
  }

  /** Caminho de terra batida do castelo ao edifício, a acompanhar o relevo. */
  private makeRoad(id: number, x: number, z: number) {
    const c = this.castleDisplay;
    const d = Math.hypot(x - c.x, z - c.z);
    const n = Math.max(2, Math.ceil(d / 6));
    const ux = (x - c.x) / d, uz = (z - c.z) / d;
    const b = new Builder();
    const yaw = -Math.atan2(uz, ux);
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      const px = c.x + (x - c.x) * f, pz = c.z + (z - c.z) * f;
      if (Math.hypot(px - c.x, pz - c.z) < 120) continue; // dentro da vila há ruas
      b.box(v(px, this.ground(px, pz) - 0.3, pz), v(d / n + 0.8, 1.4, 2.6), [0.62, 0.5, 0.36], yaw, 0.05); // grosso para não se enterrar nas encostas
    }
    if (b.empty) return;
    const m = b.build(`estrada_${id}`, this.scene);
    m.isPickable = false;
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
      }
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
