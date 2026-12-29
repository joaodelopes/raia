import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join as path } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';
import { gridEntry, join, meshEntry } from '../src/pack.ts';

/**
 * Junta as malhas do Blender (public/models/*.bin) e o relevo (public/data/terrain.f32) em pacotes pequenos, a
 * servir em data/<pacote>.bin. O formato está em src/pack.ts. Os ficheiros originais ficam no repositório, como
 * saem do Blender, e não vão na versão final.
 */

/** Malha do Blender: uint32 n.º de vértices, depois posições, normais e UV; as árvores (RAI2) trazem casca, folhas e cor. */
function mesh(file: string, name: string) {
  const b = readFileSync(file), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, dv = new DataView(buf), tree = dv.getUint32(0, true) === 0x32494152;
  const bark = tree ? dv.getUint32(4, true) : undefined, n = tree ? bark! + dv.getUint32(8, true) : dv.getUint32(0, true), from = tree ? 12 : 4;
  const f = (at: number, k: number) => new Float32Array(buf, from + at * n * 4, n * k);
  return meshEntry(name, f(0, 3), f(3, 3), f(6, 2), tree ? f(8, 3) : undefined, bark);
}

/** Que malhas vão em cada pacote: as de qualquer partida, as árvores de cada qualidade e as que são só de uma vila. */
function contents(dir: string): Map<string, string[]> {
  const files = readdirSync(dir).filter(f => f.endsWith('.bin')).map(f => f.slice(0, -4)), out = new Map<string, string[]>();
  const put = (pack: string, name: string) => out.set(pack, [...(out.get(pack) ?? []), name]);
  const town = new Map<string, string>();
  for (const f of readdirSync(dir)) {
    const m = /^(casa|forte)s_(\w+)\.json$/.exec(f);
    if (m) for (const v of JSON.parse(readFileSync(path(dir, f), 'utf8')) as { i: number }[]) town.set(`${m[1]}_${v.i}`, m[2]);
  }
  for (const f of files) {
    if (!f.startsWith('arv_')) put(town.get(f) ?? 'modelos', f);
    else { if (!f.endsWith('_m')) put('arvores', f); if (f.endsWith('_m') || f.endsWith('_l')) put('arvores-leves', f); }
  }
  return out;
}

/** Os pacotes todos, comprimidos. */
export function packs(pub: string): Map<string, Uint8Array> {
  const dir = path(pub, 'models'), out = new Map<string, Uint8Array>(), zip = (parts: Parameters<typeof join>[0]) => gzipSync(join(parts), { level: 9 });
  for (const [pack, names] of contents(dir)) out.set(pack, zip(names.map(n => mesh(path(dir, `${n}.bin`), n))));
  const t = readFileSync(path(pub, 'data/terrain.f32'));
  out.set('relevo', zip([gridEntry('relevo', new Float32Array(t.buffer.slice(t.byteOffset, t.byteOffset + t.length) as ArrayBuffer))]));
  return out;
}

/** `link`: só se servem tipos conhecidos da web, por isso cada pacote vai em base64 dentro de um JSON. */
export function pacotes(outDir: string, link: boolean): Plugin {
  let made: Map<string, Uint8Array> | undefined;
  return {
    name: 'raia-pacotes',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const id = /\/data\/([\w-]+)\.bin(\?|$)/.exec(req.url ?? '')?.[1], data = id && (made ??= packs('public')).get(id);
        if (!data) return next();
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(data);
      });
    },
    closeBundle() {
      for (const f of readdirSync(path(outDir, 'models'))) if (f.endsWith('.bin')) rmSync(path(outDir, 'models', f));
      rmSync(path(outDir, 'data/terrain.f32'));
      for (const [id, data] of packs('public')) {
        if (link) writeFileSync(path(outDir, `data/${id}.json`), JSON.stringify({ gzip: Buffer.from(data).toString('base64') }));
        else writeFileSync(path(outDir, `data/${id}.bin`), data);
      }
    }
  };
}
