import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Pack, gridEntry, join, meshEntry } from '../src/pack';
import { packs } from '../tools/pacotes';

/** Dois triângulos de um quadrado: seis vértices soltos, dos quais dois se repetem. */
const P = [0, 0, 0, 4, 0, 0, 4, 3, 0, 0, 0, 0, 4, 3, 0, 0, 3, 0], N = Array.from({ length: 6 }, () => [0, 0, -1]).flat(), U = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];

describe('pacotes de malhas e relevo', () => {
  it('junta os vértices iguais e devolve os mesmos triângulos', () => {
    const g = new Pack(join([meshEntry('q', P, N, U)])).mesh('q');
    expect(g.positions.length / 3).toBe(4);
    expect([...g.indices].flatMap(i => [...g.positions.subarray(i * 3, i * 3 + 3)])).toEqual(P);
    expect([...g.indices].flatMap(i => [...g.uvs.subarray(i * 2, i * 2 + 2)])).toEqual(U);
    expect([...g.normals.subarray(0, 3)].map(v => v + 0)).toEqual([0, 0, -1]);
  });

  it('nas árvores a casca e as folhas não partilham vértices', () => {
    const g = new Pack(join([meshEntry('a', P, N, U, Array(18).fill(0.5), 3)])).mesh('a');
    expect(g.bark).toEqual([3, 3]);
    expect(Math.min(...g.indices.subarray(3))).toBe(3);
    expect(g.colors!.length).toBe(24);
    expect(g.colors![0]).toBeCloseTo(0.5, 2);
    expect(g.colors![3]).toBe(1);
  });

  it('o relevo não perde nada', () => {
    const v = Float32Array.from({ length: 500 }, (_, i) => 386.123 + Math.sin(i / 7) * 90);
    expect(new Pack(join([gridEntry('r', v)])).numbers('r')).toEqual(v);
  });

  it('os modelos do jogo cabem em menos de um quinto e ficam no mesmo sítio', { timeout: 60000 }, () => {
    const all = packs('public'), files = readdirSync('public/models').filter(f => f.endsWith('.bin'));
    const open = new Map([...all].map(([id, z]) => [id, new Pack(gunzipSync(z))]));
    const names = new Set([...open.values()].flatMap(p => p.names));
    for (const f of files) expect(names.has(f.slice(0, -4)), f).toBe(true);
    expect([...all.values()].reduce((s, z) => s + z.length, 0)).toBeLessThan(3e6);
    for (const id of ['vide', 'campomaior', 'elvas']) expect(open.get(id)!.names.length).toBeGreaterThan(2);
    // A igreja, vértice a vértice, a menos de um milímetro.
    const b = readFileSync('public/models/edif_0.bin'), n = b.readUInt32LE(0), g = open.get('modelos')!.mesh('edif_0');
    let worst = 0;
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(b.readFloatLE(4 + (i * 3 + k) * 4) - g.positions[g.indices[i] * 3 + k]));
    expect(g.indices.length).toBe(n);
    expect(worst).toBeLessThan(0.001);
  });
});
