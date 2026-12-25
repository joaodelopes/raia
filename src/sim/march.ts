/**
 * O passo da tropa: em estrada aberta, longe de tudo, anda-se depressa; só os últimos metros se fazem a passo de guerra,
 * que é quando há que ver e que decidir. Assim quem joga espera menos, sem ter menos tempo para reagir ao pé da vila.
 */
export const ROAD = {
  /** A que distância (m) de onde vai é que uma tropa abranda; a nossa também sai de casa devagar. */
  near: 420, home: 220,
  haste: 2.5
};
/** Velocidade a esta distância de chegar (e, para a nossa tropa, de onde saiu). */
export const marchPace = (v: number, left: number, near = ROAD.near, gone = Infinity) => (left > near && gone > near ? v * ROAD.haste : v);
/** Segundos para o que falta. */
export const marchTime = (v: number, left: number, near = ROAD.near) => (Math.min(left, near) + Math.max(0, left - near) / ROAD.haste) / v;
