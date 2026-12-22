import { Color3, Mesh, MeshBuilder, Scene, StandardMaterial, Vector3, VertexBuffer } from '@babylonjs/core';
import type { Terrain } from './terrain';
import { tex, texQuality } from './textures';
import { catmull } from './roads';

type P = { x: number; z: number };

/**
 * Ruas calcetadas das vilas: fitas de calçada de granito (pedra arredondada, terra e musgo nas juntas)
 * estendidas sobre o relevo ao longo das ruas e dos becos, entre as filas de casas.
 */
/** Quadrículas de 2 m ocupadas pelas ruas (para não nascer erva alta em cima da calçada). */
export const onStreet = (cells: Set<string>, x: number, z: number) => cells.has(`${Math.floor(x / 2)},${Math.floor(z / 2)}`);

export function buildStreets(scene: Scene, terrain: Terrain, streets: P[][], widths: number[], cells?: Set<string>): Mesh | null {
  const parts: Mesh[] = [];
  const mark = (x: number, z: number) => cells?.add(`${Math.floor(x / 2)},${Math.floor(z / 2)}`);
  streets.forEach((pts, k) => {
    if (pts.length < 2) return;
    const w = widths[k] ?? 4;
    const path = catmull(pts, 1.5);
    const left: Vector3[] = [], right: Vector3[] = [];
    for (let i = 0; i < path.length; i++) {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      // a largura varia um pouco, como numa rua antiga
      const hw = (w / 2) * (1 + 0.14 * Math.sin(i * 0.37 + k * 1.7) * Math.sin(i * 0.11 + k));
      for (const [arr, s] of [[left, -1], [right, 1]] as const) {
        const ex = path[i].x - dz * hw * s, ez = path[i].z + dx * hw * s;
        for (let f = 0; f <= 1; f += 0.25) mark(path[i].x - dz * hw * s * f, path[i].z + dx * hw * s * f);
        arr.push(new Vector3(ex, terrain.heightAt(ex, ez) + 0.22, ez));
      }
    }
    parts.push(MeshBuilder.CreateRibbon('rua', { pathArray: [right, left] }, scene)); // normais para cima
  });
  if (!parts.length) return null;
  const m = Mesh.MergeMeshes(parts, true, true)!;
  m.name = 'calcada';
  // Textura projetada de cima, em metros: as pedras não esticam nas curvas.
  const pos = m.getVerticesData(VertexBuffer.PositionKind)!;
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = pos[i * 3] / 4.5; uv[i * 2 + 1] = pos[i * 3 + 2] / 4.5; }
  m.setVerticesData(VertexBuffer.UVKind, uv, false);
  const mat = new StandardMaterial('calcada', scene);
  mat.diffuseTexture = tex('calcada', scene);
  if (texQuality.high) { mat.bumpTexture = tex('calcada_n', scene); mat.bumpTexture.level = 0.9; }
  mat.diffuseColor = new Color3(1.4, 1.27, 1.08); // granito quente ao sol
  mat.specularColor = Color3.Black();
  mat.zOffset = -3;
  mat.backFaceCulling = false;
  m.material = mat;
  m.isPickable = false;
  m.freezeWorldMatrix();
  return m;
}
