/**
 * Passo de desenho animado: a figura ginga de um pé para o outro, estica no ar e achata ao pousar.
 * Escreve a matriz (linhas, convenção do Babylon) diretamente no buffer das instâncias.
 */
export function walkMatrix(out: Float32Array, i: number, x: number, y: number, z: number, yaw: number, scale: number, phase: number, hop = 0.16, roll = 0.13) {
  const s = Math.sin(phase), h = Math.abs(s);
  const sy = scale * (0.93 + 0.14 * h), sx = scale * (1.04 - 0.07 * h);
  const a = s * roll, ca = Math.cos(a), sa = Math.sin(a), c = Math.cos(yaw), sn = Math.sin(yaw), o = i * 16;
  out[o] = ca * c * sx; out[o + 1] = sa * sx; out[o + 2] = -ca * sn * sx; out[o + 3] = 0;
  out[o + 4] = -sa * c * sy; out[o + 5] = ca * sy; out[o + 6] = sa * sn * sy; out[o + 7] = 0;
  out[o + 8] = sn * sx; out[o + 9] = 0; out[o + 10] = c * sx; out[o + 11] = 0;
  out[o + 12] = x; out[o + 13] = y + h * hop * scale; out[o + 14] = z; out[o + 15] = 1;
}

/** Cavalo a galope: empina e baixa a frente a cada salto. `lift`: altura do salto; `rear`: quanto balança. */
export function gallopMatrix(out: Float32Array, i: number, x: number, y: number, z: number, yaw: number, scale: number, phase: number, lift = 0.3, rear = 0.16) {
  const a = Math.sin(phase) * rear, h = Math.max(0, Math.sin(phase + 0.9)) * lift, ca = Math.cos(a), sa = Math.sin(a), c = Math.cos(yaw), sn = Math.sin(yaw), o = i * 16;
  out[o] = c * scale; out[o + 1] = 0; out[o + 2] = -sn * scale; out[o + 3] = 0;
  out[o + 4] = -sn * sa * scale; out[o + 5] = ca * scale; out[o + 6] = -c * sa * scale; out[o + 7] = 0;
  out[o + 8] = sn * ca * scale; out[o + 9] = sa * scale; out[o + 10] = c * ca * scale; out[o + 11] = 0;
  out[o + 12] = x; out[o + 13] = y + h * scale; out[o + 14] = z; out[o + 15] = 1;
}

/** Quem está parado: respira (sobe e desce um nada) e olha à volta. */
export function idleMatrix(out: Float32Array, i: number, x: number, y: number, z: number, yaw: number, scale: number, phase = 0) {
  const b = Math.sin(phase) * 0.025, sy = scale * (1 + b), sx = scale * (1 - b * 0.5);
  const c = Math.cos(yaw) * sx, sn = Math.sin(yaw) * sx, o = i * 16;
  out[o] = c; out[o + 1] = 0; out[o + 2] = -sn; out[o + 3] = 0;
  out[o + 4] = 0; out[o + 5] = sy; out[o + 6] = 0; out[o + 7] = 0;
  out[o + 8] = sn; out[o + 9] = 0; out[o + 10] = c; out[o + 11] = 0;
  out[o + 12] = x; out[o + 13] = y; out[o + 14] = z; out[o + 15] = 1;
}

/** Edifício acabado de levantar: salta do chão, estica, e assenta a tremer como gelatina. Devolve [xz, y]. */
export function popScale(t: number): [number, number] {
  const k = Math.exp(-4.6 * t) * Math.cos(13 * t);
  return [1 + 0.13 * k, 1 - 0.36 * k];
}
