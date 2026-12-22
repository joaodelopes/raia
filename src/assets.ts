/**
 * Ficheiros binários (relevo e malhas dos modelos). Na versão para jogar num link só se servem tipos
 * conhecidos da web, por isso a construção (vite.config.ts) junta-os num JSON em base64; aqui escolhe-se.
 */
const LINK = import.meta.env.MODE === 'link';
let pack: Promise<Map<string, string>> | undefined;

export async function loadBinary(url: string): Promise<ArrayBuffer> {
  if (!LINK) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.arrayBuffer();
  }
  pack ??= fetch(`${import.meta.env.BASE_URL}data/binarios.json`)
    .then(r => { if (!r.ok) throw new Error(`binarios.json: ${r.status}`); return r.json(); })
    .then((rows: { path: string; data: string }[]) => new Map(rows.map(r => [r.path, r.data])));
  const key = url.replace(/^\.\//, ''), b64 = (await pack).get(key);
  if (!b64) throw new Error(`${key}: não está em binarios.json`);
  const raw = atob(b64), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}
