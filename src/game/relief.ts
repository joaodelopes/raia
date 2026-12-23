import type { Terrain } from '../terrain';

/** Cores do relevo desenhado à mão, do vale ao cume: fração da altura e vermelho, verde e azul. */
type Stops = [number, number, number, number][];
const STOPS: Stops = [[0, 118, 166, 84], [0.3, 158, 186, 92], [0.55, 214, 190, 112], [0.8, 196, 150, 98], [1, 214, 204, 190]];
/** As mesmas, mais verdes, para o mapa pequeno: a vila está quase sempre no alto, e a serra não pode ser toda castanha. */
export const GREENS: Stops = [[0, 98, 156, 72], [0.45, 134, 178, 78], [0.8, 172, 186, 92], [1, 206, 194, 138]];

/** O relevo de um pedaço do mapa visto de cima, com o norte ao alto e a luz a vir de noroeste. Pinta-se às fiadas, para não parar o jogo. */
export class Relief {
  readonly canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private row = 0;
  constructor(private T: Terrain, readonly x0: number, readonly x1: number, readonly z0: number, readonly z1: number, width: number, private stops = STOPS, private reach = 0) {
    this.canvas.width = width; this.canvas.height = Math.round((width * (z1 - z0)) / (x1 - x0));
    this.g = this.canvas.getContext('2d')!;
  }
  get done() { return this.row >= this.canvas.height; }

  /** Pinta mais fiadas durante `ms` milissegundos (sem nada: até ao fim). */
  paint(ms = Infinity) {
    const { T, x0, x1, z0, z1 } = this, { width: W, height: H } = this.canvas, top = T.meta.maxH - T.meta.minH, s = Math.max(this.reach, ((x1 - x0) / W) * 1.2), S = this.stops, end = performance.now() + ms, N = 8;
    while (!this.done && performance.now() < end) {
      const rows = Math.min(N, H - this.row), img = this.g.createImageData(W, rows);
      for (let j = 0; j < rows; j++) for (let i = 0; i < W; i++) {
        const x = x0 + ((i + 0.5) * (x1 - x0)) / W, z = z1 - ((this.row + j + 0.5) * (z1 - z0)) / H, u = Math.min(1, T.baseAt(x, z) / top), k = Math.max(1, S.findIndex(q => q[0] >= u));
        const a = S[k - 1], b = S[k], f = (u - a[0]) / (b[0] - a[0]);
        const shade = Math.max(0.55, Math.min(1.35, 1 + ((T.baseAt(x + s, z - s) - T.baseAt(x - s, z + s)) / s) * 0.42)), o = (j * W + i) * 4;
        for (let q = 0; q < 3; q++) img.data[o + q] = (a[q + 1] + (b[q + 1] - a[q + 1]) * f) * shade;
        img.data[o + 3] = 255;
      }
      this.g.putImageData(img, 0, this.row);
      this.row += rows;
    }
    return this;
  }
}
