/** Mais píxeis do que isto (um ecrã de 2300 por 1300) não se notam a esta distância, e pesam muito numa placa de portátil. */
export const PIXELS = 3_000_000;

/** Píxeis do ecrã (dos de CSS) por cada ponto desenhado em qualidade baixa, do mais nítido ao mais leve. */
const LIGHT = [0.6, 0.75, 1, 1.25, 1.6, 2];
/**
 * As nitidezes da qualidade baixa num ecrã destes, e por onde começar. Antes era uma só, e num telemóvel, que tem os
 * píxeis muito pequenos, cada ponto desenhado ocupava três: agora começa mais nítido e vai até onde o aparelho aguentar.
 */
export function lightSteps(density: number, phone: boolean): { steps: number[]; start: number } {
  const steps = LIGHT.filter(s => s * density > 0.95), start = steps.indexOf(phone && density >= 1.5 ? 1 : 1.25);
  return { steps, start: Math.max(0, start) };
}

/**
 * Ajuste automático da imagem: de poucos em poucos segundos recebe as imagens por segundo e escolhe a nitidez.
 * Só decide (sem Babylon), para se poder testar; quem aplica é o main.ts.
 */
export class Pacer {
  /** 0 = nitidez toda; cada degrau acima desenha menos píxeis. */
  level: number;
  /** Medições seguidas abaixo de 24 imagens por segundo sem nada que tirar: só o modo leve ajuda. */
  slow = 0;
  /** Tirar píxeis não resolve: o travão é outro. */
  stuck = false;
  private bad = 0; private good = 0; private wait = 0;
  /** Imagens por segundo antes do último degrau, para ver se valeu a pena. */
  private before = 0;
  /** Degraus de onde já se tentou voltar a subir: só se tenta uma vez de cada. */
  private tried = new Set<number>();
  /** O mais nítido que ainda se pode experimentar, e se se acabou de experimentar um. */
  private best = 0; private trial = false;

  /** `start`: o degrau certo para quase todos; os mais nítidos do que ele só se experimentam se sobrar folga. `first`: onde este aparelho ficou da última vez. */
  constructor(private levels: number, private start = 0, first = start) { this.level = Math.max(0, Math.min(levels - 1, first)); }

  /** Uma medição. Devolve true se o degrau mudou. */
  feed(fps: number): boolean {
    if (this.wait > 0) { this.wait--; return false; }
    if (this.trial) {
      this.trial = false;
      // Mais nítido do que isto já se sente: volta atrás e não se experimenta mais.
      if (fps < 52) { this.best = this.level + 1; return this.set(this.level + 1); }
    }
    if (this.before) {
      const gain = fps / this.before;
      this.before = 0;
      // Não ajudou (processador lento, ou poupança de bateria a 30 imagens): volta à imagem nítida e deixa estar.
      if (gain < 1.08) { this.stuck = true; return this.set(this.start); }
    }
    this.bad = fps < 40 ? this.bad + 1 : 0;
    this.good = fps > 56 ? this.good + 1 : 0;
    const least = this.level === this.levels - 1;
    this.slow = fps < 24 && (this.stuck || least) ? this.slow + 1 : 0;
    if (this.bad >= 2 && !least && !this.stuck) { this.before = fps; if (this.level < this.start) this.best = this.level + 1; return this.set(this.level + 1); }
    if (this.good >= 2 && this.level <= this.start && this.level > this.best && !this.stuck) { this.trial = true; return this.set(this.level - 1); }
    if (this.good >= 8 && this.level > this.start && !this.tried.has(this.level)) { this.tried.add(this.level); return this.set(this.level - 1); }
    return false;
  }

  /** A medição seguinte apanha a mudança a meio: não conta. */
  private set(level: number): boolean { const changed = level !== this.level; this.level = level; this.bad = this.good = 0; this.wait = 1; return changed; }
}
