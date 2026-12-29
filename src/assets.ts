import { Pack } from './pack';

/**
 * Os pacotes de malhas e de relevo (tools/pacotes.ts), cada um descarregado uma vez, quando o pedem. Na versão para
 * jogar num link só se servem tipos conhecidos da web, por isso lá vêm em base64 dentro de um JSON; aqui escolhe-se.
 */
const LINK = import.meta.env.MODE === 'link';
const open = new Map<string, Promise<Pack>>();

export function loadPack(id: string): Promise<Pack> {
  let p = open.get(id);
  if (!p) open.set(id, p = fetchPack(id).catch(e => { open.delete(id); throw e; }));
  return p;
}

async function fetchPack(id: string): Promise<Pack> {
  const url = `${import.meta.env.BASE_URL}data/${id}.${LINK ? 'json' : 'bin'}`, res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const zipped = new Blob([LINK ? Uint8Array.from(atob((await res.json() as { gzip: string }).gzip), c => c.charCodeAt(0)) : await res.arrayBuffer()]);
  return new Pack(new Uint8Array(await new Response(zipped.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()));
}
