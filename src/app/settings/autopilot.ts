import type { Effects, Quality } from './graphics';

/** Um ponto de equilíbrio entre beleza e leveza. */
export interface Rung {
  quality: Quality;
  density: number;
  /** Fração da resolução da tela. */
  scale: number;
  /** Efeitos que o nível teria e este degrau dispensa. */
  effects?: Effects;
}

const NO_CINEMA = { cinema: false };
const NO_MIRROR = { reflections: false };
const FLAT_LIGHT = { reflections: false, shadows: false };

/**
 * O que o automático cede, do primeiro ao último: quantidade de objetos, que já começa baixa
 * para sobrar placa de vídeo para a beleza, depois um efeito de cada vez, do que menos se nota
 * ao que mais se nota, e só no fim a nitidez. A música nunca entra na conta.
 */
export const LADDER: readonly Rung[] = [
  { quality: 'ultra', density: 0.7, scale: 1 },
  { quality: 'ultra', density: 0.5, scale: 1 },
  { quality: 'ultra', density: 0.5, scale: 1, effects: NO_CINEMA },
  { quality: 'high', density: 0.5, scale: 1 },
  { quality: 'high', density: 0.5, scale: 1, effects: NO_MIRROR },
  { quality: 'medium', density: 0.5, scale: 1 },
  { quality: 'medium', density: 0.5, scale: 1, effects: FLAT_LIGHT },
  { quality: 'low', density: 0.5, scale: 1 },
  { quality: 'minimal', density: 0.5, scale: 1 },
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
