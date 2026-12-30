import type { Channel, Data } from './channel';

/** Porque não se entrou na sala do servidor (os códigos são os de server/sala.ts). */
export type Refusal = 'server' | 'code' | 'full';
const REFUSED: Record<number, Refusal> = { 4001: 'code', 4002: 'full' };

/** Quanto se espera (ms) por: um sinal do servidor, os outros depois de perder a rede, e a primeira ligação quando falha logo. */
const SILENCE = 16000, GRACE = 8000, FIRST = 6000;

const plain = (v: unknown): v is Data => !!v && typeof v === 'object' && !Array.isArray(v);

/** Sala num servidor próprio (server/servidor.ts). Volta a ligar-se sozinha e, ao voltar, mostra o estado inteiro. */
export function socketRoom(url: string, code: string | null, wait: number, now: () => number = Date.now): Promise<Channel | Refusal> {
  return new Promise(resolve => {
    const token = Array.from({ length: 24 }, () => Math.floor(Math.random() * 36).toString(36)).join(''), began = now();
    let ws: WebSocket | null = null, me = 'eu', mine: Data = {}, others = new Map<string, Data>();
    let ready = false, ended = false, settled = false, tries = 0, heard = now(), lost = now(), again: ReturnType<typeof setTimeout> | undefined;

    const settle = (r: Channel | Refusal) => { if (settled) return; settled = true; if (typeof r === 'string') stop(); resolve(r); };
    const stop = () => { ended = true; clearTimeout(again); clearInterval(watch); globalThis.removeEventListener?.('online', hurry); ws?.close(1000); };
    const channel: Channel = {
      set(patch) {
        mine = { ...mine, ...patch };
        for (const k of Object.keys(mine)) if (mine[k] === null) delete mine[k];
        if (ready) ws!.send(JSON.stringify({ s: patch }));
      },
      peers: () => [{ peer: me, me: true, data: mine }, ...(ready || now() - lost < GRACE ? [...others].map(([peer, data]) => ({ peer, me: false, data })) : [])],
      connected: () => ready,
      close: stop
    };

    const hear = (text: string) => {
      heard = now();
      let m: unknown;
      try { m = JSON.parse(text); } catch { return; }
      if (!plain(m)) return;
      if (typeof m.eu === 'string' && Array.isArray(m.todos)) {
        me = m.eu; ready = true; tries = 0;
        others = new Map(m.todos.filter(q => Array.isArray(q) && typeof q[0] === 'string' && plain(q[1])));
        settle(channel);
      } else if (typeof m.p === 'string' && plain(m.s)) {
        const d = { ...others.get(m.p), ...m.s };
        for (const k of Object.keys(m.s)) if (d[k] === null) delete d[k];
        others.set(m.p, d);
      } else if (typeof m.f === 'string') others.delete(m.f);
      else ws?.send('{}'); // sinal de vida: responde-se, para o servidor saber que ainda cá estou
    };

    const open = () => {
      if (ended) return;
      const s = (ws = new WebSocket(url));
      heard = now();
      s.onopen = () => { heard = now(); s.send(JSON.stringify({ ola: token, ...(code ? { codigo: code } : {}), s: mine })); };
      s.onmessage = e => { if (s === ws) hear(String(e.data)); };
      s.onclose = e => { if (s === ws) drop(REFUSED[e.code]); };
    };
    /** Caiu a ligação: tenta outra vez, cada vez com mais calma. */
    const drop = (why?: Refusal) => {
      ws = null;
      if (ready) { ready = false; lost = now(); }
      if (why) settle(why); else if (now() - began > FIRST) settle('server');
      if (!ended) again = setTimeout(open, Math.min(5000, 400 * 2 ** tries++) * (0.7 + Math.random() * 0.6));
    };
    /** Voltou a rede: não vale a pena esperar pela próxima tentativa. */
    const hurry = () => { if (!ws && !ended) { clearTimeout(again); open(); } };
    // Uma ligação pode morrer sem avisar: se o servidor se calou, larga-se e começa-se outra.
    const watch = setInterval(() => { const s = ws; if (s && now() - heard > SILENCE) { s.onclose = null; s.close(); drop(); } }, 2000);
    globalThis.addEventListener?.('online', hurry);
    setTimeout(() => settle('server'), wait);
    open();
  });
}
