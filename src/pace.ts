/** Mais píxeis do que isto (um ecrã de 2300 por 1300) não se notam a esta distância, e pesam muito numa placa de portátil. */
export const PIXELS = 3_000_000;

/**
 * Ajuste automático da imagem: de poucos em poucos segundos recebe as imagens por segundo e escolhe a nitidez.
 * Só decide (sem Babylon), para se poder testar; quem aplica é o main.ts.
 */
export class Pacer {
  /** 0 = nitidez toda; cada degrau acima desenha menos píxeis. */
  level = 0;
  /** Medições seguidas abaixo de 24 imagens por segundo sem nada que tirar: só o modo leve ajuda. */
  slow = 0;
  /** Tirar píxeis não resolve: o travão é outro. */
  stuck = false;
  private bad = 0; private good = 0; private wait = 0;
  /** Imagens por segundo antes do último degrau, para ver se valeu a pena. */
  private before = 0;
  /** Degraus de onde já se tentou voltar a subir: só se tenta uma vez de cada. */
  private tried = new Set<number>();

  constructor(private levels: number) {}

  /** Uma medição. Devolve true se o degrau mudou. */
  feed(fps: number): boolean {
    if (this.wait > 0) { this.wait--; return false; }
    if (this.before) {
      const gain = fps / this.before;
      this.before = 0;
      // Não ajudou (processador lento, ou poupança de bateria a 30 imagens): volta à imagem nítida e deixa estar.
      if (gain < 1.08) { this.stuck = true; return this.set(0); }
    }
    this.bad = fps < 40 ? this.bad + 1 : 0;
    this.good = fps > 56 ? this.good + 1 : 0;
    const least = this.level === this.levels - 1;
    this.slow = fps < 24 && (this.stuck || least) ? this.slow + 1 : 0;
    if (this.bad >= 2 && !least && !this.stuck) { this.before = fps; return this.set(this.level + 1); }
    if (this.good >= 8 && this.level > 0 && !this.tried.has(this.level)) { this.tried.add(this.level); return this.set(this.level - 1); }
    return false;
  }

  /** A medição seguinte apanha a mudança a meio: não conta. */
  private set(level: number): boolean { const changed = level !== this.level; this.level = level; this.bad = this.good = 0; this.wait = 1; return changed; }
}
