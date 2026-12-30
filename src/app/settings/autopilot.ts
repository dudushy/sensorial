import type { Quality } from './graphics';

/** Um ponto de equilíbrio entre beleza e leveza. */
export interface Rung {
  quality: Quality;
  density: number;
  /** Fração da resolução da tela. */
  scale: number;
}

/**
 * O que o automático cede, do primeiro ao último: efeitos, depois quantidade de objetos e só
 * no fim a nitidez. A música nunca entra na conta.
 */
export const LADDER: readonly Rung[] = [
  { quality: 'ultra', density: 1.5, scale: 1 },
  { quality: 'high', density: 1.3, scale: 1 },
  { quality: 'medium', density: 1.1, scale: 1 },
  { quality: 'low', density: 1, scale: 1 },
  { quality: 'minimal', density: 1, scale: 1 },
  { quality: 'minimal', density: 0.7, scale: 1 },
  { quality: 'minimal', density: 0.45, scale: 1 },
  { quality: 'minimal', density: 0.3, scale: 1 },
  { quality: 'minimal', density: 0.3, scale: 0.8 },
  { quality: 'minimal', density: 0.3, scale: 0.65 },
  { quality: 'minimal', density: 0.3, scale: 0.5 },
];

/** Só acima deste tempo por quadro (menos de 28 por segundo) vale perder nitidez. */
const UNWATCHABLE_MILLISECONDS = 36;

/** Último degrau com a resolução cheia. */
const SHARPEST = LADDER.findIndex(({ scale }) => scale < 1) - 1;
/** Se perder nitidez não encurtar o quadro pelo menos até esta fração, não valeu a pena. */
const WORTHWHILE = 0.85;

/** Diz se um degrau mudaria algo: o que a pessoa escolheu não muda. */
type Matters = (rung: Rung) => boolean;

/** Anda pela escada conforme o aparelho dá conta ou não. */
export class Autopilot {
  /** Uma segunda chance por degrau, para não ficar trocando sem parar. */
  private readonly retried = new Set<number>();
  private highest = 0;
  private lowest = LADDER.length - 1;
  /** Tempo por quadro de antes de perder nitidez. */
  private sharpMilliseconds = 0;

  constructor(private position: number) {}

  static startingAt(quality: Quality): Autopilot {
    return new Autopilot(LADDER.findIndex((rung) => rung.quality === quality));
  }

  get rung(): Rung {
    return LADDER[this.position];
  }

  /** Cede alguma coisa. Devolve se mudou. */
  lower(milliseconds: number, matters: Matters): boolean {
    if (this.rung.scale < 1 && milliseconds > this.sharpMilliseconds * WORTHWHILE) {
      // O gargalo não são os pixels: devolve a nitidez e não mexe mais nela.
      this.position = this.lowest = SHARPEST;
      return true;
    }
    for (let next = this.position + 1; next <= this.lowest; next++) {
      if (LADDER[next].scale < 1 && milliseconds <= UNWATCHABLE_MILLISECONDS) return false;
      if (!matters(LADDER[next])) continue;
      if (this.rung.scale === 1) this.sharpMilliseconds = milliseconds;
      this.position = next;
      return true;
    }
    return false;
  }

  /** Recupera alguma coisa. Devolve se mudou. */
  raise(matters: Matters): boolean {
    for (let next = this.position - 1; next >= this.highest; next--) {
      if (!matters(LADDER[next])) continue;
      if (this.retried.has(next)) return false;
      this.retried.add(next);
      this.position = next;
      return true;
    }
    return false;
  }

  /**
   * Acabou o teste da abertura: durante o show, não passa do que ele aprovou. A nitidez é
   * exceção: com folga, sempre tenta voltar.
   */
  settle(): void {
    this.highest = Math.min(this.position, SHARPEST);
    this.retried.clear();
  }
}
