/** Escala, harmonia e região da melodia de uma música. */
export interface Mode {
  /** As sete notas de onde saem os acordes. */
  chords: readonly number[];
  /** As notas da melodia; os degraus são contados nela. */
  scale: readonly number[];
  /** Faixa da melodia, em degraus acima da tônica. */
  range: readonly [low: number, high: number];
  minor: boolean;
  /** Acordes por grau (0 = tônica), um por compasso. Todas pedem para continuar. */
  progressions: number[][];
  /** Quatro compassos que voltam para casa. */
  endings: number[][];
  /** Tensão da subida, que só o refrão resolve. */
  rising: number[][];
  /** Do último passo ao último acorde, que soa enquanto o elenco sai. */
  farewells: number[][];
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
/** Escala de cinco notas: qualquer combinação soa bem, e é a base de muita cantiga. */
const PENTATONIC = [0, 2, 4, 7, 9];
const MINOR_PENTATONIC = [0, 3, 5, 7, 10];
/** No tom menor, o acorde que chama a tônica usa a sensível no lugar da sétima. */
const DOMINANT = 4;
const SEVENTH = 10;

const BRIGHT = {
  chords: MAJOR,
  minor: false,
  progressions: [
    [0, 5, 3, 4],
    [0, 3, 0, 4],
    [0, 2, 3, 4],
    [0, 4, 5, 3],
    [0, 5, 1, 4],
    [5, 3, 0, 4],
    [3, 0, 1, 4],
    [0, 3, 1, 4],
    [0, 3, 5, 4],
    [3, 4, 0, 5],
    [0, 4, 3, 4],
    [0, 2, 5, 4],
    [3, 4, 2, 5],
    [1, 4, 0, 5],
  ],
  endings: [
    [0, 3, 4, 0],
    [5, 3, 4, 0],
    [3, 4, 0, 0],
    [1, 4, 0, 0],
    [3, 0, 4, 0],
  ],
  rising: [
    [3, 3, 4, 4],
    [5, 3, 1, 4],
    [1, 3, 4, 4],
  ],
  farewells: [
    [0, 3, 1, 3, 4, 0],
    [0, 5, 3, 1, 4, 0],
    [3, 0, 1, 4, 4, 0],
  ],
};
const DARK = {
  chords: MINOR,
  minor: true,
  progressions: [
    [0, 5, 2, 6],
    [0, 5, 3, 4],
    [0, 6, 5, 4],
    [0, 3, 6, 2],
    [0, 3, 0, 4],
    [5, 6, 0, 4],
    [0, 2, 5, 4],
    [0, 6, 3, 4],
    [3, 0, 5, 4],
  ],
  endings: [
    [0, 3, 4, 0],
    [5, 3, 4, 0],
    [5, 6, 0, 0],
    [3, 4, 0, 0],
  ],
  rising: [
    [3, 3, 4, 4],
    [5, 6, 4, 4],
    [5, 3, 4, 4],
  ],
  farewells: [
    [0, 3, 5, 3, 4, 0],
    [0, 5, 3, 6, 4, 0],
    [3, 0, 5, 4, 4, 0],
  ],
};

export function modeOf(minor: boolean, diatonic = false): Mode {
  const base = minor ? DARK : BRIGHT;
  if (diatonic) return { ...base, scale: base.chords, range: [4, 12] };
  return { ...base, scale: minor ? MINOR_PENTATONIC : PENTATONIC, range: [3, 9] };
}

/** Semitons de um degrau da melodia acima da tônica, sobre o acorde que está soando. */
export function semitonesOf({ scale, minor }: Mode, step: number, degree: number): number {
  const { length } = scale;
  const note = scale[((step % length) + length) % length];
  const raised = minor && degree === DOMINANT && note === SEVENTH ? 1 : 0;
  return 12 * Math.floor(step / length) + note + raised;
}

/** As três notas do acorde; com `rich`, a terça, a quinta e a sétima. */
export function chordOf({ chords, minor }: Mode, degree: number, rich = false): number[] {
  return (rich ? [2, 4, 6] : [0, 2, 4]).map((third) => {
    const note = chords[(degree + third) % 7];
    return minor && degree === DOMINANT && note === SEVENTH ? note + 1 : note;
  });
}
