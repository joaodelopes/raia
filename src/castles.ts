import { C, tag, type RGB } from './builder';

/**
 * A planta de cada castelo, em metros e no xadrez da vila: `u` cresce do castelo para a vila e `v` para a
 * esquerda de quem olha para ela. Tudo cabe num retângulo de 54 × 37 m, que é o que o jogo guarda para o castelo.
 * Fontes: as fichas do inventário do património (SIPA); o que não é fiel está escrito no README.
 */
export interface Piece {
  /** Módulo de fortes*.json (ou edifício, com `edif`). */
  name: string;
  u: number; v: number;
  /** Para onde olha a face de fora: 0 = vila, 90 = esquerda, 180 = costas (graus). */
  face: number;
  /** Escala à largura e à altura. */
  w?: number; h?: number;
  /** Mastro: altura do chão do terraço no modelo, tamanho da bandeira e se é a real. */
  flag?: [number, number, boolean];
  edif?: boolean;
  /** Assenta no alto do terreno com um soco de pedra (casas), com estas meias-medidas. */
  seat?: [number, number];
}

/** Um pano de muralha a direito; com `gate`, a porta fica nesse ponto (metros desde o princípio). */
export interface Run { from: [number, number]; to: [number, number]; h: number; th: number; gate?: number; over?: 'brasao' | 'balcao' }

export interface CastlePlan {
  /** Fase 1: a torre de menagem. */
  keep: Piece[];
  /** Fase 2: a cerca, a barbacã e as portas. */
  runs: Run[];
  /** Fase 3: as outras torres e o que há no pátio. */
  rest: Piece[];
}

const loop = (p: [number, number][], h: number, th: number, gate: { side: number; at?: number; over?: Run['over'] }): Run[] =>
  p.map((a, i) => { const b = p[(i + 1) % p.length]; return { from: a, to: b, h, th, ...(i === gate.side ? { gate: gate.at ?? Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, over: gate.over } : {}) }; });
/** Torre quadrada de canto, com o balcão virado para fora na diagonal. */
const corner = (u: number, v: number): Piece => ({ name: 'torre', u, v, face: (Math.atan2(v, u) * 180) / Math.PI, w: 7.5 / 6.5, h: 14 / 12, flag: [10.6, 1.7, false] });
const W = 27.2, D = 18.7;

const PLANS = {
  /** Cerca retangular com torres nos cantos, torre de menagem e a grande cisterna. */
  marvao: {
    keep: [{ name: 'menagem', u: -9.8, v: 0, face: 180, flag: [20.6, 2.6, true] }],
    runs: loop([[-W, -D], [W, -D], [W, D], [-W, D]], 10, 3, { side: 1 }),
    rest: [corner(-W, -D), corner(W, -D), corner(W, D), corner(-W, D), { name: 'cisterna', edif: true, u: 10.9, v: 0, face: -90, seat: [5.4, 5.4] }]
  },
  /** Trapézio com a menagem no ângulo sul ao lado da porta, barbacã à frente e dois cubelos a noroeste. */
  vide: {
    keep: [{ name: 'menagem_vide', u: 15, v: -12.6, face: -90, flag: [19.6, 2.6, true] }],
    runs: [
      ...loop([[-24, -12.5], [20.5, -16.5], [20.5, 13], [-24, 16.5]], 9.5, 2.8, { side: 1, at: 13 }),
      { from: [22, -18], to: [W + 0.8, -14], h: 5.4, th: 1.8 }, { from: [W, -15], to: [W, 15], h: 5.4, th: 1.8, gate: 15 }, { from: [W + 0.8, 14], to: [21, 16.5], h: 5.4, th: 1.8 }
    ],
    rest: [
      { name: 'cubelo', u: -24.6, v: -3.5, face: 180, h: 1.15, flag: [8.6, 1.35, false] }, { name: 'cubelo', u: -24.6, v: 7.5, face: 180, h: 1.15, flag: [8.6, 1.35, false] },
      { name: 'torre', u: 20, v: 13, face: 45, w: 1.05, h: 1.05, flag: [10.6, 1.7, false] }, { name: 'torre', u: -23.5, v: 15.6, face: 90, w: 0.95 }, { name: 'torre', u: -23.5, v: -12.4, face: 180, w: 0.95 },
      { name: 'paco', u: -4, v: 9, face: -90, seat: [6.7, 3.4] }, { name: 'poco', edif: true, u: -14, v: -3, face: 0 }
    ]
  },
  /**
   * Quadrilátero irregular: a porta apertada entre a menagem e uma torre mais baixa, com um balcão por cima, a torre
   * poligonal de D. João II no outro ângulo da frente, duas torres lisas a noroeste, um cubelo grande no ângulo norte
   * e a casa do alcaide encostada ao ângulo nascente (pelas fotografias e pelo inventário).
   */
  elvas: {
    keep: [{ name: 'menagem_elvas', u: 23.7, v: -13, face: 0, flag: [17.6, 2.6, true] }],
    runs: loop([[-24, -10.5], [W - 2, -16.5], [W, 14], [-21, 17.5]], 9.5, 3, { side: 1, at: 12.2, over: 'balcao' }),
    rest: [
      { name: 'torre_porta', u: 25.8, v: 2.1, face: 0 }, { name: 'poligonal', u: 23.6, v: 14.2, face: 40, w: 0.9 }, { name: 'torre_lisa', u: 8, v: -15, face: -90 }, { name: 'torre_lisa', u: -8, v: -13.4, face: -90, h: 0.92 },
      { name: 'cubelo', u: -22.5, v: -9.6, face: 180, w: 1.35, h: 1.1, flag: [8.6, 1.5, false] }, { name: 'torre_lisa', u: -20.5, v: 15.8, face: 90, w: 1.05, h: 0.84 },
      { name: 'paco', u: -8.5, v: 12, face: -90, seat: [6.7, 3.4] }, { name: 'poco', edif: true, u: 5, v: 2, face: 0 }
    ]
  },
  /** Meia elipse com seis torres altas de ameias chanfradas (a do norte com a janela manuelina) e a menagem que explodiu em 1732. */
  campomaior: {
    keep: [{ name: 'menagem_cm', u: -15, v: 0, face: 180, flag: [22.6, 2.8, true] }],
    runs: loop([[-25, -11.5], [0, -17.6], [W, -14.5], [W, 14.5], [0, 17.6], [-25, 11.5]], 9, 2.8, { side: 2, over: 'brasao' }),
    rest: [
      { name: 'esbelta', u: -24.5, v: -11.5, face: 180, flag: [13.7, 1.6, false] }, { name: 'esbelta', u: 0, v: -17, face: -90 }, { name: 'esbelta_janela', u: 26, v: -14, face: 0, flag: [13.7, 1.7, true] },
      { name: 'esbelta', u: 26, v: 14, face: 0, flag: [13.7, 1.7, true] }, { name: 'esbelta', u: 0, v: 17, face: 90 }, { name: 'esbelta', u: -24.5, v: 11.5, face: 180, flag: [13.7, 1.6, false] },
      { name: 'cisterna', edif: true, u: 9, v: 0, face: 0, seat: [7.2, 5.2] }
    ]
  }
} satisfies Record<string, CastlePlan>;

export type TownStyleId = keyof typeof PLANS;

/** O que distingue uma terra da outra: o castelo, o tom da pedra, as torres das portas e o casario. */
export interface TownStyle {
  plan: CastlePlan;
  /** Tom da cantaria (multiplica a cor cozida nos módulos). */
  stone: RGB;
  /** Torres que ladeiam as portas da vila e altura do seu terraço. */
  gate: { name: string; floor: number };
  /** Modelos que se carregam só para esta terra (fortes_<set>.json e casas_<set>.json). */
  sets: boolean;
  /** Modelo de casa próprio da terra (casas_<set>.json) e quanto pesa no sorteio, contra os outros seis juntos. */
  house?: { name: string; share: number };
  /** Cores das barras, com o peso de cada uma. */
  trims: [RGB, number][];
}

const GREY: RGB = tag([0.62, 0.6, 0.56], 'cal'), YELLOW: RGB = tag([1.0, 0.78, 0.16], 'cal');
const TORRE = { name: 'torre', floor: 10.6 };
export const STYLES: Record<TownStyleId, TownStyle> = {
  marvao: { plan: PLANS.marvao, stone: [1.12, 1.1, 1.06], gate: TORRE, sets: false, trims: [[C.barraAzul, 0.45], [C.barraOcre, 0.27], [C.barraAlmagre, 0.16], [GREY, 0.12]] },
  vide: { plan: PLANS.vide, stone: [1.24, 1.17, 1.07], gate: TORRE, sets: true, house: { name: 'gotica', share: 0.45 }, trims: [[C.barraOcre, 0.4], [GREY, 0.3], [C.barraAzul, 0.18], [C.barraAlmagre, 0.12]] },
  campomaior: { plan: PLANS.campomaior, stone: [1.38, 1.28, 1.13], gate: { name: 'facetada', floor: 12 }, sets: true, house: { name: 'florida', share: 0.45 }, trims: [[C.barraAzul, 0.62], [C.barraOcre, 0.26], [C.barraAlmagre, 0.12]] },
  elvas: { plan: PLANS.elvas, stone: [1.38, 1.2, 0.97], gate: { name: 'cubelo', floor: 8.6 }, sets: true, house: { name: 'varanda', share: 0.45 }, trims: [[YELLOW, 0.78], [GREY, 0.14], [C.barraAzul, 0.08]] }
};
