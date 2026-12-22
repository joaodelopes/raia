import { Color3, DynamicTexture, Mesh, Scene, StandardMaterial, Texture, VertexData } from '@babylonjs/core';
import type { Terrain } from '../terrain';
import type { Game } from '../sim/game';
import { BUILDINGS, type BuildingType } from '../sim/data';

/**
 * Mancha no chão que mostra, dentro do território, onde se pode construir (clara, com pontinhos brancos)
 * e onde não (vermelha).
 * Os vértices caem em cima dos triângulos do terreno, para a mancha não o furar.
 */
export class BuildZone {
  private mesh?: Mesh;
  private mat: StandardMaterial;
  private dots?: Mesh;
  private dotMat: StandardMaterial;

  constructor(private scene: Scene, private terrain: Terrain, private game: Game) {
    const m = new StandardMaterial('zona', scene);
    m.disableLighting = true;
    m.emissiveColor = Color3.White();
    m.specularColor = Color3.Black();
    m.zOffset = -4;
    m.disableDepthWrite = true;
    m.fogEnabled = false;
    this.mat = m;
    const t = new DynamicTexture('ponto', 64, scene, true), c = t.getContext() as CanvasRenderingContext2D;
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 31);
    g.addColorStop(0, '#fff'); g.addColorStop(0.55, '#fff'); g.addColorStop(0.75, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64); t.update(); t.hasAlpha = true; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    const d = m.clone('pontos');
    d.emissiveTexture = t; d.opacityTexture = t; d.alpha = 0.8; d.zOffset = -6;
    this.dotMat = d;
  }

  hide() { this.mesh?.dispose(); this.dots?.dispose(); this.mesh = this.dots = undefined; }

  show(type: BuildingType) {
    this.hide();
    const T = this.terrain, g = this.game;
    const own = g.s.buildings.filter(b => b.built >= 1 && BUILDINGS[b.type].territory).map(b => ({ x: b.x, z: b.z, r: BUILDINGS[b.type].territory! }));
    if (!own.length) return;
    const sub = Math.max(1, Math.round(T.cellX / 10)), dx = T.cellX / sub, dz = T.cellZ / sub;
    const i0 = Math.floor((Math.min(...own.map(o => o.x - o.r)) - T.xMin) / dx), i1 = Math.ceil((Math.max(...own.map(o => o.x + o.r)) - T.xMin) / dx);
    const j0 = Math.floor((T.zMax - Math.max(...own.map(o => o.z + o.r))) / dz), j1 = Math.ceil((T.zMax - Math.min(...own.map(o => o.z - o.r))) / dz);
    const dot = { pos: [] as number[], uv: [] as number[], idx: [] as number[] };
    const w = i1 - i0 + 1, pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = T.xMin + i * dx, z = T.zMax - j * dz;
      const inside = own.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < o.r * o.r);
      const e = inside ? g.canPlace(type, x, z) : 'territory';
      const ok = e === null || e === 'cost';
      pos.push(x, T.heightAt(x, z) + 0.5, z);
      col.push(...(e === 'territory' || e === 'bounds' ? [0.45, 0.9, 0.2, 0] : ok ? [0.85, 1, 0.5, 0.2] : e === 'reserved' ? [1, 0.72, 0.1, 0.4] : [0.92, 0.14, 0.06, 0.36]));
      if (ok) this.dot(dot, x, z);
      if (i > i0 && j > j0) { const d = pos.length / 3 - 1, b = d - w; idx.push(b - 1, d - 1, b, b, d - 1, d); }
    }
    const vd = new VertexData();
    vd.positions = pos; vd.colors = col; vd.indices = idx;
    vd.normals = pos.map((_, k) => (k % 3 === 1 ? 1 : 0));
    const m = new Mesh('zona_construir', this.scene);
    vd.applyToMesh(m);
    m.hasVertexAlpha = true;
    m.material = this.mat;
    m.isPickable = false;
    m.freezeWorldMatrix();
    this.mesh = m;
    const dv = new VertexData();
    dv.positions = dot.pos; dv.uvs = dot.uv; dv.indices = dot.idx; dv.normals = dot.pos.map((_, k) => (k % 3 === 1 ? 1 : 0));
    if (!dot.idx.length) return;
    const dm = new Mesh('zona_pontos', this.scene);
    dv.applyToMesh(dm);
    dm.material = this.dotMat;
    dm.isPickable = false;
    dm.freezeWorldMatrix();
    this.dots = dm;
  }

  /** Pontinho deitado na encosta. */
  private dot(o: { pos: number[]; uv: number[]; idx: number[] }, x: number, z: number) {
    const R = 1.1, n = o.pos.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const px = x + (u * 2 - 1) * R, pz = z + (v * 2 - 1) * R;
      o.pos.push(px, this.terrain.heightAt(px, pz) + 0.6, pz); o.uv.push(u, v);
    }
    o.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
}
