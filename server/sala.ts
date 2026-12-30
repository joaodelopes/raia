/** Quem está ligado: por onde se lhe escreve e como se corta. */
export interface Line { send(text: string): void; close(code: number, why: string): void }
type Json = Record<string, unknown>;

/** Razões para não deixar entrar (códigos de fecho do WebSocket, lidos em src/net/socket.ts). */
export const REFUSED = { code: 4001, full: 4002 } as const;
/** Limites por pessoa: a sala leva estados pequenos, um por segundo. */
export const LIMITS = {
  /** Letras do estado de cada um (o jogo não passa de 4 KB). */
  state: 6000,
  /** Recados por segundo, e quantos se deixam juntar. */
  rate: 20, burst: 60,
  /** Tempo (ms) que se espera por quem perdeu a rede antes de o dar por saído. */
  grace: 8000
};

interface Member { peer: string; token: string; line: Line | null; data: Map<string, unknown>; left: number; allowance: number; at: number }

const plain = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * A sala: guarda em memória o que cada um mostra e passa-o aos outros. Não sabe as regras do jogo nem grava nada; se o
 * servidor reiniciar, cada jogador volta a ligar-se e a mostrar o seu estado inteiro.
 */
export class Sala {
  private members = new Map<string, Member>();
  private count = 0;
  private opts: { code?: string; max?: number; now?: () => number };

  constructor(opts: { code?: string; max?: number; now?: () => number } = {}) { this.opts = opts; }

  private get now() { return (this.opts.now ?? Date.now)(); }
  /** Pessoas com ligação aberta. */
  get online() { return [...this.members.values()].filter(m => m.line).length; }

  /** Pessoas com lugar, contando quem perdeu a rede há pouco. */
  get people() { return this.members.size; }

  /** Nova ligação. A primeira mensagem tem de ser o "olá"; devolve por onde entram as mensagens e o aviso de fecho. */
  connect(line: Line): { receive(text: string): void; closed(clean: boolean): void } {
    let me: Member | null = null;
    return {
      receive: text => {
        let m: unknown;
        try { m = JSON.parse(text); } catch { return line.close(1007, 'json'); }
        if (!plain(m)) return line.close(1007, 'json');
        if (!me) me = this.enter(line, m);
        else if (me.line === line && this.allowed(me) && plain(m.s)) this.show(me, m.s);
      },
      closed: clean => {
        if (!me || me.line !== line) return; // já voltou por outra ligação
        me.line = null; me.left = this.now;
        if (clean) this.remove(me);
      }
    };
  }

  /** Tira quem perdeu a rede e não voltou a tempo. Chama-se de vez em quando. */
  sweep() { for (const m of [...this.members.values()]) if (!m.line && this.now - m.left > LIMITS.grace) this.remove(m); }

  private enter(line: Line, m: Json): Member | null {
    if (typeof m.ola !== 'string' || !/^[a-z0-9]{8,40}$/.test(m.ola)) { line.close(1007, 'ola'); return null; }
    if (this.opts.code && m.codigo !== this.opts.code) { line.close(REFUSED.code, 'codigo'); return null; }
    let me = this.members.get(m.ola);
    if (!me) {
      if (this.members.size >= (this.opts.max ?? 16)) { line.close(REFUSED.full, 'cheia'); return null; }
      me = { peer: `p${++this.count}`, token: m.ola, line, data: new Map(), left: 0, allowance: LIMITS.burst, at: this.now };
      this.members.set(m.ola, me);
    } else {
      // A mesma página a voltar depois de perder a rede: fica com o mesmo lugar e os outros nem dão por isso.
      const old = me.line;
      me.line = line;
      old?.close(1000, 'outra ligacao');
    }
    line.send(JSON.stringify({ eu: me.peer, todos: [...this.members.values()].filter(o => o !== me).map(o => [o.peer, Object.fromEntries(o.data)]) }));
    if (plain(m.s)) this.show(me, m.s);
    return me;
  }

  private allowed(me: Member): boolean {
    const now = this.now;
    me.allowance = Math.min(LIMITS.burst, me.allowance + ((now - me.at) / 1000) * LIMITS.rate); me.at = now;
    if (me.allowance >= 1) { me.allowance--; return true; }
    // Cortar em vez de saltar um recado: quem volta a ligar-se manda o estado inteiro, e nada fica a faltar.
    me.line?.close(1008, 'depressa demais');
    return false;
  }

  private show(me: Member, patch: Json) {
    const next = new Map(me.data);
    for (const [k, v] of Object.entries(patch)) { if (v === null) next.delete(k); else next.set(k, v); }
    if (JSON.stringify([...next]).length > LIMITS.state) return;
    me.data = next;
    this.tell(me, { p: me.peer, s: patch });
  }

  private remove(me: Member) { this.members.delete(me.token); this.tell(me, { f: me.peer }); }
  private tell(from: Member, m: Json) { const text = JSON.stringify(m); for (const o of this.members.values()) if (o !== from) o.line?.send(text); }
}
