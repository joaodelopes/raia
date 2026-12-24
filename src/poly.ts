type P = { x: number; z: number };

/** Dentro de um contorno, ou a menos de `margin` metros dele? */
export function insidePoly(poly: P[], x: number, z: number, margin: number): boolean { return zone(poly, margin)(x, z); }

/** O mesmo, para perguntar muitas vezes: o que está longe do contorno resolve-se logo pela caixa dele. */
export function zone(poly: P[], margin: number): (x: number, z: number) => boolean {
  const n = poly.length, X = poly.map(p => p.x), Z = poly.map(p => p.z), r = Math.max(0, margin), r2 = r * r;
  const x0 = Math.min(...X) - r, x1 = Math.max(...X) + r, z0 = Math.min(...Z) - r, z1 = Math.max(...Z) + r;
  return (x, z) => {
    if (!(x >= x0 && x <= x1 && z >= z0 && z <= z1)) return false;
    let c = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = X[i], az = Z[i], dx = X[j] - ax, dz = Z[j] - az, px = x - ax, pz = z - az;
      if ((az > z) !== (Z[j] > z) && px < (dx * pz) / dz) c = !c;
      const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz))), ex = px - t * dx, ez = pz - t * dz;
      if (ex * ex + ez * ez < r2) return true;
    }
    return c;
  };
}
