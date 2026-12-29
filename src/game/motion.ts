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

/** Corpo inclinado para a frente (`lean` > 0) ou para trás, esticado ou achatado por `stretch`: golpes, encontrões e fugas. */
export function leanMatrix(out: Float32Array, i: number, x: number, y: number, z: number, yaw: number, scale: number, lean: number, stretch = 1) {
  const sy = scale * stretch, sx = scale / Math.sqrt(stretch), ca = Math.cos(lean), sa = -Math.sin(lean), c = Math.cos(yaw), sn = Math.sin(yaw), o = i * 16;
  out[o] = c * sx; out[o + 1] = 0; out[o + 2] = -sn * sx; out[o + 3] = 0;
  out[o + 4] = -sn * sa * sy; out[o + 5] = ca * sy; out[o + 6] = -c * sa * sy; out[o + 7] = 0;
  out[o + 8] = sn * ca * sx; out[o + 9] = sa * sx; out[o + 10] = c * ca * sx; out[o + 11] = 0;
  out[o + 12] = x; out[o + 13] = y; out[o + 14] = z; out[o + 15] = 1;
}

/** Quando o golpe acerta, em partes da volta. */
export const HIT = 0.46;
const ease = (t: number) => t * t * (3 - 2 * t);
/** Um golpe: puxa a arma atrás, atira-se para a frente e volta devagar ao lugar. `c`: 0 a 1. Devolve [inclinação, avanço, esticão]. */
export function strike(c: number): [lean: number, reach: number, stretch: number] {
  if (c < 0.32) { const k = ease(c / 0.32); return [-0.34 * k, -0.4 * k, 1 - 0.09 * k]; }
  if (c < HIT) { const k = (c - 0.32) / (HIT - 0.32); return [-0.34 + 0.98 * k, -0.4 + 1.7 * k, 0.91 + 0.23 * k]; }
  const k = 1 - ease((c - HIT) / (1 - HIT));
  return [0.64 * k, 1.3 * k, 1 + 0.14 * k];
}

/** Edifício acabado de levantar: salta do chão, estica, e assenta a tremer como gelatina. Devolve [xz, y]. */
export function popScale(t: number): [number, number] {
  const k = Math.exp(-4.6 * t) * Math.cos(13 * t);
  return [1 + 0.13 * k, 1 - 0.36 * k];
}
