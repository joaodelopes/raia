import { DurableObject } from 'cloudflare:workers';
import { Sala } from '../server/sala.ts';

/*
 * O Raia no Cloudflare: os ficheiros do jogo (dist/) são entregues pelo próprio Cloudflare e só /sala chega aqui.
 * É a mesma sala do servidor em Node (server/servidor.ts), num Durable Object, para todos caírem na mesma.
 *   RAIA_CODIGO  se existir, só entra na sala quem abrir o jogo com ?codigo=…
 */
interface Env { SALA: DurableObjectNamespace<SalaRaia>; RAIA_CODIGO?: string }

/** Maior recado que se aceita (letras), sinal de vida (ms), e quanto se espera por quem se calou (ms). */
const BIGGEST = 16 * 1024, BEAT = 5000, SILENCE = 45_000;

export class SalaRaia extends DurableObject<Env> {
  private sala = new Sala({ code: this.env.RAIA_CODIGO?.trim() || undefined });
  /** Ligações abertas: quando cada uma falou pela última vez, e como se larga. */
  private lines = new Map<WebSocket, { heard: number; hello: boolean; drop(clean: boolean): void }>();
  private beat: ReturnType<typeof setInterval> | null = null;

  override fetch(): Response {
    const { 0: page, 1: ws } = new WebSocketPair();
    ws.accept();
    const close = (code: number, why: string) => { try { ws.close(code, why); } catch { /* já estava fechada */ } };
    const me = this.sala.connect({ send: text => { try { ws.send(text); } catch { /* caiu: o fecho vem a seguir */ } }, close });
    const line = { heard: Date.now(), hello: false, drop: (clean: boolean) => { if (this.lines.delete(ws)) me.closed(clean); } };
    this.lines.set(ws, line);
    ws.addEventListener('message', e => {
      line.heard = Date.now(); line.hello = true;
      if (typeof e.data !== 'string') close(1003, 'texto'); else if (e.data.length > BIGGEST) close(1009, 'grande'); else me.receive(e.data);
    });
    ws.addEventListener('close', e => { line.drop(e.code === 1000 || e.code === 1001); close(1000, ''); });
    ws.addEventListener('error', () => { line.drop(false); close(1011, 'erro'); });
    this.beat ??= setInterval(() => this.pulse(), BEAT);
    return new Response(null, { status: 101, webSocket: page });
  }

  /** De 5 em 5 segundos: dá sinal de vida, larga quem se calou e, sem ninguém, deixa a sala adormecer. */
  private pulse() {
    const now = Date.now();
    for (const [ws, l] of [...this.lines]) {
      if (now - l.heard > (l.hello ? SILENCE : 10_000)) { l.drop(false); try { ws.close(1008, 'calado'); } catch { /* já estava fechada */ } continue; }
      try { ws.send('{}'); } catch { l.drop(false); }
    }
    this.sala.sweep();
    if (!this.lines.size && !this.sala.people) { if (this.beat) clearInterval(this.beat); this.beat = null; }
  }
}

export default {
  async fetch(req, env) {
    if (new URL(req.url).pathname !== '/sala') return new Response('Não existe.', { status: 404 });
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('A sala do Raia está ligada.', { status: 426, headers: { Upgrade: 'websocket', 'Cache-Control': 'no-store' } });
    return env.SALA.get(env.SALA.idFromName('raia'), { locationHint: 'weur' }).fetch(req);
  }
} satisfies ExportedHandler<Env>;
