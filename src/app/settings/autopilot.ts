import type { Effects, Quality } from './graphics';

/** Um ponto de equilíbrio entre beleza e leveza. */
export interface Rung {
  quality: Quality;
  density: number;
  /** Fração da resolução da tela. */
  scale: number;
  /** O que este degrau muda no pacote do nível. */
  effects?: Effects;
}

/** Cada etapa soma uma economia às anteriores. */
const stages = (...steps: Effects[]): Effects[] =>
  steps.map((_, index) => Object.assign({}, ...steps.slice(0, index + 1)) as Effects);

const ULTRA = stages(
  { smoothing: 'medium' },
  { reflections: 'low' },
  { shadows: 'medium' },
  { fog: 'off', rays: 'off' },
);
const HIGH = stages({ shadows: 'low' }, { reflections: 'off' }, { detail: 'medium' });
const MEDIUM = stages({ shadows: 'off' }, { bloom: 'low', lights: 'low' });
export const BEST_CARTOON: Effects = { fluidity: 'high' };
const [NO_GLOW, SPARSE_CARTOON, LIGHTEST_CARTOON] = stages(
  { reflections: 'off', bloom: 'off' },
  { detail: 'medium' },
  { detail: 'low', fluidity: 'low' },
);

const FEW = 0.5;
const FEWEST = 0.3;

/**
 * O que o automático cede, do primeiro ao último. A quantidade de objetos já começa baixa, para
 * sobrar placa de vídeo para a beleza; depois vai um ajuste de cada vez, do que menos se nota
 * ao que mais se nota, e só no fim a nitidez. A música nunca entra na conta.
 */
export const LADDER: readonly Rung[] = [
  { quality: 'ultra', density: FEW, scale: 1 },
  { quality: 'ultra', density: 0.4, scale: 1 },
  ...ULTRA.map((effects): Rung => ({ quality: 'ultra', density: 0.4, scale: 1, effects })),
  { quality: 'high', density: 0.4, scale: 1 },
  ...HIGH.map((effects): Rung => ({ quality: 'high', density: 0.4, scale: 1, effects })),
  { quality: 'medium', density: 0.4, scale: 1 },
  ...MEDIUM.map((effects): Rung => ({ quality: 'medium', density: 0.4, scale: 1, effects })),
  { quality: 'low', density: 0.4, scale: 1 },
  { quality: 'minimal', density: 0.4, scale: 1, effects: BEST_CARTOON },
  { quality: 'minimal', density: 0.4, scale: 1 },
  { quality: 'minimal', density: 0.4, scale: 1, effects: NO_GLOW },
  { quality: 'minimal', density: FEWEST, scale: 1, effects: SPARSE_CARTOON },
  ...[1, 0.8, 0.65, 0.5].map((scale): Rung => ({
    quality: 'minimal',
    density: FEWEST,
    scale,
    effects: LIGHTEST_CARTOON,
  })),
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
    return new Autopilot(LADDER.findIndex((rung) => rung.quality === quality && !rung.effects));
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
    // Muito longe de caber, pula um degrau: são muitos, e cada um custa um teste.
    const far = milliseconds > UNWATCHABLE_MILLISECONDS && this.position + 2 <= SHARPEST;
    for (let next = this.position + (far ? 2 : 1); next <= this.lowest; next++) {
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
