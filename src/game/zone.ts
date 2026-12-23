import { Color3, Mesh, Scene, StandardMaterial, VertexData } from '@babylonjs/core';
import type { Terrain } from '../terrain';
import type { Game } from '../sim/game';
import type { BuildingType } from '../sim/data';
import { CELL, cellOf, keyOf } from '../sim/grid';

type RGBA = [number, number, number, number];
type Tile = [cell: number, color: RGBA, flat?: number];
/** Cor de cada quadrado: branco = livre, amarelo = guardado para o castelo (ou o traçado antigo da muralha), vermelho = não dá. */
const FREE: RGBA = [1, 1, 0.92, 0.2], KEPT: RGBA = [1, 0.72, 0.1, 0.36], BAD: RGBA = [0.92, 0.14, 0.06, 0.3];
/** Chão dos outros edifícios: vê-se até onde vai o lote de cada um. */
const TAKEN: RGBA = [0.25, 0.5, 1, 0.34];
/** O que se marca por cima da grelha: o lote que cabe, o que estorva, o resto de um lote que não cabe, a rua que se vai fazer e o sítio bom mais perto. */
const MARK = { good: [0.25, 1, 0.12, 0.9], bad: [1, 0.1, 0.05, 0.9], dim: [1, 0.72, 0.62, 0.5], road: [1, 0.84, 0.32, 0.95], poor: [1, 0.7, 0.1, 0.9], hint: [0.3, 1, 0.25, 0.5] } satisfies Record<string, RGBA>;
export type Mark = keyof typeof MARK;

/**
 * A grelha no chão enquanto se constrói: mostra à volta do sítio para onde se olha que quadrados estão
 * livres, e por cima os que a rua que se está a desenhar vai ocupar.
 */
export class BuildZone {
  private mesh?: Mesh;
  private marks?: Mesh;
  private mat: StandardMaterial;
  private markMat: StandardMaterial;
  private key = '';
  private markKey = '';
  private trace = new Set<number>();
  private traceKey = -1;

  constructor(private scene: Scene, private terrain: Terrain, private game: Game) {
    const m = new StandardMaterial('grelha', scene);
    m.disableLighting = true;
    m.emissiveColor = Color3.White();
    m.specularColor = Color3.Black();
    m.zOffset = -4;
    m.disableDepthWrite = true;
    m.fogEnabled = false;
    m.backFaceCulling = false;
    this.mat = m;
    this.markMat = m.clone('grelha_marcas');
    this.markMat.zOffset = -7;
  }

  hide() { this.mesh?.dispose(); this.marks?.dispose(); this.mesh = this.marks = undefined; this.key = this.markKey = ''; }

  /** Grelha à volta de (x, z), até `r` metros; só se refaz quando se anda uns quadrados ou alguma coisa muda. */
  show(type: BuildingType | 'rua' | 'muralha', x: number, z: number, r: number) {
    const G = this.game.grid, [ci, cj] = G.cellAt(x, z), n = Math.min(44, Math.round(r / CELL / 4) * 4);
    const at = [Math.round(ci / 4) * 4, Math.round(cj / 4) * 4], key = [type, ...at, n, this.game.version].join();
    if (key === this.key) return;
    this.key = key;
    if (type === 'muralha' && this.traceKey !== this.game.version) { this.traceKey = this.game.version; this.trace = new Set(this.game.walls.trace().filter(k => !this.game.walls.at.has(k))); }
    const tiles: Tile[] = [];
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const d = Math.hypot(i, j) / n;
      if (d >= 1) continue;
      const k = keyOf(at[0] + i, at[1] + j), e = this.game.cellError(type, k);
      if (e === 'territory' || e === 'bounds' || e === 'road') continue;
      if (type === 'muralha' && this.game.walls.at.has(k)) continue;
      const c = e === 'overlap' ? TAKEN : type === 'muralha' && this.trace.has(k) ? KEPT : e === null ? FREE : e === 'reserved' ? KEPT : BAD;
      tiles.push([k, [c[0], c[1], c[2], c[3] * Math.min(1, (1 - d) * 3)]]);
    }
    this.mesh?.dispose();
    this.mesh = this.build('grelha', tiles, 0.3, 0.45, this.mat);
  }

  /** Realça estes quadrados (a rua ou a muralha que se vai fazer). */
  mark(cells: number[], ok: boolean) { this.paint([[cells, ok ? 'good' : 'bad']]); }
  /** Realça vários grupos de quadrados, cada um com a sua cor; se um quadrado vier duas vezes, vale a primeira. `flat`: altura certa, em vez de seguir o terreno; `top`: vê-se por cima das árvores e das casas. */
  paint(groups: [cells: number[], as: Mark, flat?: number][], top = false) {
    const key = `${top}${groups.map(([c, m, y]) => m + (y?.toFixed(1) ?? '') + c.join()).join('|')}`;
    if (key === this.markKey) return;
    this.markKey = key;
    this.marks?.dispose();
    const seen = new Set<number>(), tiles = groups.flatMap(([cells, as, y]) => cells.filter(k => !seen.has(k) && seen.add(k)).map(k => [k, MARK[as], y] as Tile));
    this.marks = this.build('grelha_marcas', tiles, 0.6, 0.7, this.markMat);
    if (this.marks && top) this.marks.renderingGroupId = 1;
  }

  private build(name: string, tiles: Tile[], gap: number, lift: number, mat: StandardMaterial): Mesh | undefined {
    if (!tiles.length) return undefined;
    const pos: number[] = [], col: number[] = [], idx: number[] = [], h = CELL / 2 - gap, G = this.game.grid;
    for (const [k, c, y] of tiles) {
      const [i, j] = cellOf(k), n = pos.length / 3;
      // 3 × 3 pontos por quadrado, para acompanhar os socalcos.
      for (const v of [-h, 0, h]) for (const u of [-h, 0, h]) {
        const p = G.world(i * CELL + u, j * CELL + v);
        pos.push(p.x, y ?? this.terrain.heightAt(p.x, p.z) + lift, p.z); col.push(...c);
      }
      for (const q of [0, 1, 3, 4]) idx.push(n + q, n + q + 1, n + q + 3, n + q + 1, n + q + 4, n + q + 3);
    }
    const vd = new VertexData();
    vd.positions = pos; vd.colors = col; vd.indices = idx;
    vd.normals = pos.map((_, k) => (k % 3 === 1 ? 1 : 0));
    const m = new Mesh(name, this.scene);
    vd.applyToMesh(m);
    m.hasVertexAlpha = true;
    m.material = mat;
    m.isPickable = false;
    m.freezeWorldMatrix();
    return m;
  }
}
