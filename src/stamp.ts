import { BoundingInfo, Mesh, SubMesh, Vector3 } from '@babylonjs/core';
import { dress } from './branches';

/**
 * Cópia de um modelo para levar as suas próprias instâncias: a geometria tem de ser só dela, senão o WebGL usava as
 * instâncias da primeira cópia em todas. O `clone` do Babylon também serve, mas percorre cada propriedade da malha e,
 * com centenas de quadrículas, eram segundos à espera de o jogo abrir.
 */
export function stamp(src: Mesh, name: string): Mesh {
  const m = new Mesh(name, src.getScene());
  src.geometry!.copy(name).applyToMesh(m);
  m.material = src.material;
  // Os modelos feitos em código têm um material por bloco de triângulos.
  m.subMeshes = [];
  for (const s of src.subMeshes) new SubMesh(s.materialIndex, s.verticesStart, s.verticesCount, s.indexStart, s.indexCount, m);
  m.isPickable = false;
  if (src.metadata?.twigs) { m.metadata = src.metadata; dress(m); }
  return m;
}

/** A caixa à volta de todas as instâncias de um modelo (matrizes seguidas, 16 números cada). */
export function boundsOf(src: Mesh, mats: Float32Array): BoundingInfo {
  const b = src.getBoundingInfo().boundingBox, c = b.center, e = b.extendSize, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let o = 0; o < mats.length; o += 16) for (let k = 0; k < 3; k++) {
    const x = mats[o + k], y = mats[o + 4 + k], z = mats[o + 8 + k], m = x * c.x + y * c.y + z * c.z + mats[o + 12 + k], r = Math.abs(x) * e.x + Math.abs(y) * e.y + Math.abs(z) * e.z;
    if (m - r < lo[k]) lo[k] = m - r;
    if (m + r > hi[k]) hi[k] = m + r;
  }
  return new BoundingInfo(new Vector3(...lo), new Vector3(...hi));
}
