import { store } from '../store';
import { socketRoom, type Refusal } from './socket';

/** O que cada jogador mostra aos outros. Só estado inteiro, nunca diferenças: um recado perdido não estraga nada. */
export type Data = Record<string, unknown>;
export interface Peer { peer: string; me: boolean; data: Readonly<Data> }

/** Uma sala: toda a gente que tem o jogo aberto agora, e o que cada um mostra. */
export interface Channel {
  /** Muda estes campos do que eu mostro. */
  set(patch: Data): void;
  peers(): Peer[];
  connected(): boolean;
  close(): void;
}

/** A parte da sala do Claude de que o jogo precisa (página partilhada em claude.ai). */
interface ClaudeRoom {
  presence(patch: Data): Promise<void>;
  peers(): readonly { peer: string; sameTab: boolean; kind: string; presence: Readonly<Data> }[];
  onPeers(fn: () => void, onError?: (e: { code: string }) => void): () => void;
  connected(): boolean;
}
declare global { interface Window { claude?: { use(name: string): Promise<unknown> } } }

/** Sala da página do jogo no Claude; null se esta página não a tiver (jogo instalado, sem sessão iniciada…). */
async function claudeRoom(wait: number): Promise<Channel | null> {
  if (!window.claude?.use) return null;
  const late = new Promise<null>(ok => setTimeout(() => ok(null), wait));
  const room = (await Promise.race([window.claude.use('room').catch(() => null), late])) as ClaudeRoom | null;
  if (!room) return null;
  let dead = false;
  const stop = room.onPeers(() => {}, () => { dead = true; });
  return {
    set: patch => { if (!dead) room.presence(patch).catch((e: { code?: string }) => { if (e?.code === 'invalid_argument') console.warn('sala', e); else if (['revoked', 'not_granted'].includes(e?.code ?? '')) dead = true; }); },
    peers: () => room.peers().filter(p => p.kind === 'viewer').map(p => ({ peer: p.peer, me: p.sameTab, data: p.presence })),
    connected: () => !dead && room.connected(),
    close: () => stop()
  };
}

/** Sala entre separadores do mesmo browser, para experimentar sem rede (`?sala=local`). */
function localRoom(): Channel {
  const bc = new BroadcastChannel('raia-sala'), id = Math.random().toString(36).slice(2, 10), others = new Map<string, { data: Data; at: number }>();
  let mine: Data = {};
  const say = () => bc.postMessage({ id, data: mine });
  bc.onmessage = e => {
    if (e.data.bye) { others.delete(e.data.id); return; }
    const fresh = !others.has(e.data.id);
    others.set(e.data.id, { data: e.data.data, at: Date.now() });
    if (fresh) say();
  };
  const beat = setInterval(say, 1000), bye = () => bc.postMessage({ id, bye: true });
  addEventListener('pagehide', bye);
  say();
  return {
    set(patch) { mine = { ...mine, ...patch }; for (const k of Object.keys(mine)) if (mine[k] === null) delete mine[k]; say(); },
    peers: () => [{ peer: id, me: true, data: mine }, ...[...others].filter(([, o]) => Date.now() - o.at < 6000).map(([peer, o]) => ({ peer, me: false, data: o.data }))],
    connected: () => true,
    close() { clearInterval(beat); bye(); bc.close(); }
  };
}

/** Código do convite (`?codigo=`): fica guardado, para o jogo instalado também entrar. */
function invite(): string | null {
  const c = new URLSearchParams(location.search).get('codigo');
  if (c) store.set('raia.codigo', c);
  return c ?? store.get('raia.codigo');
}

/** Porque não há sala: `none` é a página do Claude sem acesso a ela; as outras vêm do servidor. */
export type NoRoom = 'none' | Refusal;
/** Abre a sala que houver: a do link do Claude ou, fora dele, a do servidor de onde veio a página. */
export async function openRoom(wait = 20000): Promise<Channel | NoRoom> {
  if (new URLSearchParams(location.search).get('sala') === 'local') return localRoom();
  if (window.claude?.use) return (await claudeRoom(wait)) ?? 'none';
  return socketRoom(new URL('sala', document.baseURI).href.replace(/^http/, 'ws'), invite(), wait);
}
