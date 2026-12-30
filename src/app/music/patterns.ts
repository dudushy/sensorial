import type { Strum } from './genres';

/** Desenhos rítmicos que vários gêneros usam, em batidas de um compasso de quatro. */
export const WHOLE = [0, 1, 2, 3];
export const EIGHTHS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
export const OFFBEATS = [0.5, 1.5, 2.5, 3.5];
export const SIXTEENTHS = Array.from({ length: 16 }, (_, index) => index / 4);
/** Contratempo da pista, que é escrita na metade do andamento que se ouve. */
export const CLUB_OFFBEATS = [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75];

/** Tercinas: cada batida se divide em três, como na valsa e na jiga. */
export const THIRD = 1 / 3;
export const threes = (...beats: number[]) =>
  beats.flatMap((beat) => [beat + THIRD, beat + 2 * THIRD]);
export const TRIPLETS = WHOLE.flatMap((beat) => [beat, beat + THIRD, beat + 2 * THIRD]);

/** Os três sons do acorde juntos, nestas batidas. */
export const chords = (beats: number[], from = 0): Strum[] =>
  beats.flatMap((beat) => [0, 1, 2].map((voice): Strum => [beat, voice, from]));

/** Uma nota do acorde por vez, repetindo a sequência de vozes. */
export const broken = (beats: number[], voices: number[]): Strum[] =>
  beats.map((beat, index): Strum => [beat, voices[index % voices.length]]);

const ARPEGGIO = [0, 1, 2, 1, 0, 2, 1, 2];
export const arpeggio = (step: number, from = 0): Strum[] =>
  Array.from({ length: 4 / step }, (_, index): Strum => [
    index * step,
    ARPEGGIO[index % ARPEGGIO.length],
    index % 2 ? from : 0,
  ]);

/** Baixo com a mesma duração em todas as notas. */
export const line = (
  beats: number[],
  length: number,
  voices: number[],
): [beat: number, beats: number, voice: number][] =>
  beats.map((beat, index) => [beat, length, voices[index % voices.length]]);

export const SLOW = [
  [2, 2],
  [3, 1],
  [2, 1, 1],
  [1, 1, 2],
  [1.5, 0.5, 2],
  [1, 2, 1],
];
export const WALKING = [
  [1, 1, 1, 1],
  [1, 1, 0.5, 0.5, 1],
  [1.5, 0.5, 1, 1],
  [2, 1, 1],
  [0.5, 0.5, 1, 0.5, 0.5, 1],
  [1, 0.5, 0.5, 1, 1],
  [0.5, 0.5, 1, 2],
];
export const SKIPPING = [
  [0.5, 0.5, 0.5, 0.5, 1, 1],
  [0.75, 0.25, 0.5, 0.5, 1, 1],
  [0.5, 0.5, 1, 0.5, 0.5, 0.5, 0.5],
  [1, 0.5, 0.5, 0.5, 0.5, 1],
  [0.5, 0.25, 0.25, 0.5, 0.5, 0.5, 0.5, 1],
];
export const SYNCOPATED = [
  [0.75, 0.75, 0.5, 0.75, 0.75, 0.5],
  [0.25, 0.5, 0.25, 0.5, 0.5, 1, 1],
  [0.75, 0.75, 0.5, 1, 1],
  [0.5, 0.75, 0.75, 0.5, 0.5, 1],
  [0.25, 0.5, 0.25, 1, 0.25, 0.5, 0.25, 1],
];
/** Refrão chiclete: notas curtas, com pausas nas mesmas posições. */
export const HOOKS = [
  [0.75, 0.75, 0.5, 0.5, 0.5, 1],
  [0.5, 0.25, 0.25, 0.5, 0.5, 0.75, 0.75, 0.5],
  [0.75, 0.75, 1, 0.75, 0.75],
  [0.25, 0.25, 0.5, 0.75, 0.25, 0.5, 0.5, 1],
  [0.5, 0.5, 0.75, 0.75, 0.5, 1],
];
/** Corridas de notas curtas, com um apoio no fim: rabeca, banjo e cravo. */
export const RUNNING = [
  [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1],
  [0.25, 0.25, 0.5, 0.25, 0.25, 0.5, 0.5, 0.5, 1],
  [0.5, 0.25, 0.25, 0.5, 0.25, 0.25, 0.5, 0.5, 1],
  [0.25, 0.25, 0.25, 0.25, 0.5, 0.5, 0.5, 0.5, 1],
  [0.5, 0.5, 0.25, 0.25, 0.5, 0.5, 0.5, 1],
];
export const TRIPLE_RUNS = [
  [THIRD, THIRD, THIRD, THIRD, THIRD, THIRD, 2 * THIRD, THIRD, 1],
  [2 * THIRD, THIRD, THIRD, THIRD, THIRD, 2 * THIRD, THIRD, 1],
  [THIRD, THIRD, THIRD, 1, THIRD, THIRD, THIRD, 1],
  [2 * THIRD, THIRD, 2 * THIRD, THIRD, THIRD, THIRD, THIRD, 1],
];
