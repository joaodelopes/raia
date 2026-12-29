/**
 * Os ficheiros pesados do jogo (malhas do Blender e relevo) viajam em pacotes (tools/pacotes.ts). Cada pacote é um
 * gzip com um índice em JSON e, a seguir, os números: posições e UV em 16 bits dentro da caixa do modelo, normais em
 * 8 bits, vértices repetidos só uma vez, e tudo guardado como diferenças, byte a byte, que é o que melhor comprime.
 * Numa casa de 10 m o arredondamento é de 0,15 mm: não se vê. O relevo vai sem perder nada.
 */
export interface Entry {
  name: string; kind: 'malha' | 'numeros';
  /** Vértices e índices (malha), ou quantos números (numeros) e em que largura de linha. */
  n: number; m: number;
  /** Mínimo e tamanho de cada coordenada: três da posição e duas da textura. */
  lo: number[]; size: number[];
  /** Árvores: há cor por vértice, e os primeiros vértices e índices são da casca. */
  color?: boolean; bark?: [number, number];
  /** Onde começa no pacote. */
  at: number;
}
export interface Geo { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint16Array | Uint32Array; colors?: Float32Array; bark?: [number, number] }

const MAGIC = 0x31504152; // "RAP1"

/** Escreve uma coluna de 16 bits em diferenças: primeiro os bytes baixos, depois os altos. */
function putWords(out: Uint8Array, at: number, get: (i: number) => number, n: number) {
  for (let i = 0, last = 0; i < n; i++) { const v = get(i), d = (v - last) & 0xffff; out[at + i] = d & 255; out[at + n + i] = d >> 8; last = v; }
  return at + n * 2;
}
function getWords(src: Uint8Array, at: number, put: (i: number, v: number) => void, n: number) {
  for (let i = 0, v = 0; i < n; i++) { v = (v + (src[at + i] | (src[at + n + i] << 8))) & 0xffff; put(i, v); }
  return at + n * 2;
}
function putBytes(out: Uint8Array, at: number, get: (i: number) => number, n: number) {
  for (let i = 0, last = 0; i < n; i++) { const v = get(i) & 255; out[at + i] = (v - last) & 255; last = v; }
  return at + n;
}
function getBytes(src: Uint8Array, at: number, put: (i: number, v: number) => void, n: number) {
  for (let i = 0, v = 0; i < n; i++) { v = (v + src[at + i]) & 255; put(i, v); }
  return at + n;
}

/** Tamanho dos números de uma malha: 6 bytes de posição, 3 de normal, 4 de UV, 3 de cor, e 3 por índice. */
const bytesOf = (e: Omit<Entry, 'at'>) => (e.kind === 'malha' ? e.n * (e.color ? 16 : 13) + e.m * 3 : e.n * 4);

/** Uma malha de triângulos soltos (como sai do Blender): junta os vértices iguais e arredonda. */
export function meshEntry(name: string, positions: ArrayLike<number>, normals: ArrayLike<number>, uvs: ArrayLike<number>, colors?: ArrayLike<number>, nBark?: number): { entry: Omit<Entry, 'at'>; data: Uint8Array } {
  const count = positions.length / 3, lo: number[] = [], size: number[] = [];
  for (let k = 0; k < 5; k++) {
    let a = Infinity, b = -Infinity;
    for (let i = 0; i < count; i++) { const v = k < 3 ? positions[i * 3 + k] : uvs[i * 2 + k - 3]; if (v < a) a = v; if (v > b) b = v; }
    lo.push(a); size.push(b - a || 1);
  }
  const word = (v: number, k: number) => Math.round(((v - lo[k]) / size[k]) * 65535), unit = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 127), tone = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  const rows: number[][] = [], index: number[] = [];
  let seen = new Map<string, number>(), bark: [number, number] | undefined;
  for (let i = 0; i < count; i++) {
    if (i === nBark) { bark = [rows.length, i]; seen = new Map(); }
    const row = [word(positions[i * 3], 0), word(positions[i * 3 + 1], 1), word(positions[i * 3 + 2], 2), unit(normals[i * 3]), unit(normals[i * 3 + 1]), unit(normals[i * 3 + 2]), word(uvs[i * 2], 3), word(uvs[i * 2 + 1], 4)];
    if (colors) row.push(tone(colors[i * 3]), tone(colors[i * 3 + 1]), tone(colors[i * 3 + 2]));
    const key = row.join(), at = seen.get(key) ?? rows.push(row) - 1;
    seen.set(key, at); index.push(at);
  }
  const n = rows.length, m = count, entry: Omit<Entry, 'at'> = { name, kind: 'malha', n, m, lo, size, ...(colors ? { color: true } : {}), ...(nBark !== undefined ? { bark: bark ?? [n, m] } : {}) };
  const data = new Uint8Array(bytesOf(entry));
  let o = 0;
  for (const k of [0, 1, 2, 6, 7]) o = putWords(data, o, i => rows[i][k], n);
  for (const k of colors ? [3, 4, 5, 8, 9, 10] : [3, 4, 5]) o = putBytes(data, o, i => rows[i][k], n);
  // Um índice é a distância ao próximo vértice novo: quase sempre zero ou um número pequeno.
  for (let i = 0, next = 0; i < m; i++) { const d = next - index[i]; data[o + i] = d & 255; data[o + m + i] = (d >> 8) & 255; data[o + 2 * m + i] = d >> 16; if (!d) next++; }
  return { entry, data };
}

/** Números de vírgula flutuante numa grelha (o relevo): os bits de cada um menos os do anterior, sem perder nada. */
export function gridEntry(name: string, values: Float32Array): { entry: Omit<Entry, 'at'>; data: Uint8Array } {
  const n = values.length, bits = new Uint32Array(values.buffer, values.byteOffset, n), data = new Uint8Array(n * 4);
  for (let i = 0, last = 0; i < n; i++) { const d = (bits[i] - last) >>> 0; for (let k = 0; k < 4; k++) data[k * n + i] = (d >>> (k * 8)) & 255; last = bits[i]; }
  return { entry: { name, kind: 'numeros', n, m: 0, lo: [], size: [] }, data };
}

/** Junta tudo num pacote, ainda por comprimir. */
export function join(parts: { entry: Omit<Entry, 'at'>; data: Uint8Array }[]): Uint8Array {
  let at = 0;
  const index = parts.map(p => { const e = { ...p.entry, at }; at += p.data.length; return e; });
  const head = new TextEncoder().encode(JSON.stringify(index)), out = new Uint8Array(8 + head.length + at), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, head.length, true);
  out.set(head, 8);
  parts.forEach((p, i) => out.set(p.data, 8 + head.length + index[i].at));
  return out;
}

/** Um pacote já descomprimido: cada peça só se desfaz quando a pedem. */
export class Pack {
  private at = new Map<string, Entry>(); private body: Uint8Array;
  constructor(raw: Uint8Array) {
    const dv = new DataView(raw.buffer, raw.byteOffset);
    if (dv.getUint32(0, true) !== MAGIC) throw new Error('pacote: formato');
    const head = dv.getUint32(4, true);
    for (const e of JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + head))) as Entry[]) this.at.set(e.name, e);
    this.body = raw.subarray(8 + head);
  }
  get names() { return [...this.at.keys()]; }
  private find(name: string, kind: Entry['kind']) { const e = this.at.get(name); if (e?.kind !== kind) throw new Error(`${name}: não está no pacote`); return e; }

  mesh(name: string): Geo {
    const e = this.find(name, 'malha'), { n, m, lo, size } = e, s = this.body;
    const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), uvs = new Float32Array(n * 2), indices = n > 65535 ? new Uint32Array(m) : new Uint16Array(m);
    let o = e.at;
    for (let k = 0; k < 3; k++) o = getWords(s, o, (i, v) => { positions[i * 3 + k] = lo[k] + (v / 65535) * size[k]; }, n);
    for (let k = 0; k < 2; k++) o = getWords(s, o, (i, v) => { uvs[i * 2 + k] = lo[3 + k] + (v / 65535) * size[3 + k]; }, n);
    for (let k = 0; k < 3; k++) o = getBytes(s, o, (i, v) => { normals[i * 3 + k] = (v > 127 ? v - 256 : v) / 127; }, n);
    for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1; normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l; }
    let colors: Float32Array | undefined;
    if (e.color) { const c = colors = new Float32Array(n * 4).fill(1); for (let k = 0; k < 3; k++) o = getBytes(s, o, (i, v) => { c[i * 4 + k] = v / 255; }, n); }
    for (let i = 0, next = 0; i < m; i++) { const d = s[o + i] | (s[o + m + i] << 8) | (s[o + 2 * m + i] << 16); indices[i] = next - d; if (!d) next++; }
    return { positions, normals, uvs, indices, colors, bark: e.bark };
  }

  numbers(name: string): Float32Array {
    const e = this.find(name, 'numeros'), { n } = e, bits = new Uint32Array(n), s = this.body;
    for (let i = 0, v = 0, o = e.at; i < n; i++) { v = (v + (s[o + i] | (s[o + n + i] << 8) | (s[o + 2 * n + i] << 16) | (s[o + 3 * n + i] << 24))) >>> 0; bits[i] = v; }
    return new Float32Array(bits.buffer);
  }
}
