import type { Genre } from './genres';

/** Tercinas: na valsa, cada batida da partitura é um compasso inteiro de três tempos. */
const THIRD = 1 / 3;
const threes = (...beats: number[]) => beats.flatMap((beat) => [beat + THIRD, beat + 2 * THIRD]);
const WHOLE = [0, 1, 2, 3];
const EIGHTHS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
const OFFBEATS = [0.5, 1.5, 2.5, 3.5];
const SIXTEENTHS = Array.from({ length: 16 }, (_, index) => index / 4);

/** Os três sons do acorde juntos, nestas batidas. */
const chords = (beats: number[], from = 0): [number, number, number][] =>
  beats.flatMap((beat) => [0, 1, 2].map((voice): [number, number, number] => [beat, voice, from]));

/** Estilos com bateria cheia, para as danças de grupo mais agitadas. */
export const LIVELY: Genre[] = [
  {
    name: 'funk',
    energy: 0.7,
    swing: [0.5, 0.58],
    rhythms: [
      [0.25, 0.5, 0.25, 0.5, 0.5, 0.25, 0.75, 1],
      [0.75, 0.25, 0.5, 0.5, 0.75, 0.25, 1],
      [0.5, 0.25, 0.25, 1, 0.5, 0.25, 0.25, 1],
    ],
    leads: ['brass', 'whistle', 'squareLead', 'vox'],
    backings: ['guitar', 'ukulele'],
    patterns: [chords([0.5, 0.75, 1.5, 2.25, 2.75, 3.5]), chords([0, 0.75, 1.25, 2, 2.75, 3.25])],
    bass: [
      [0, 0.4, 0],
      [0.75, 0.2, 0],
      [1.25, 0.2, 2],
      [1.5, 0.4, 0],
      [2, 0.4, 0],
      [2.75, 0.2, 1],
      [3.25, 0.2, 2],
      [3.5, 0.4, 2],
    ],
    drums: [
      ['kick', [0, 0.75, 2, 2.5], 45, 0.2, 0.2],
      ['snare', [1, 3], 57, 0.1, 0.3],
      ['hat', SIXTEENTHS, 96, 0.02, 0.35],
      ['clap', [1, 3], 69, 0.05, 0.6],
    ],
    pad: 0.01,
  },
  {
    name: 'salsa',
    energy: 0.78,
    swing: [0.5],
    rhythms: [
      [0.75, 0.75, 1, 0.5, 0.5, 0.5],
      [0.5, 0.75, 0.75, 0.5, 0.5, 1],
      [0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5],
    ],
    leads: ['brass', 'flute', 'whistle', 'xylophone'],
    backings: ['softPiano'],
    // Piano em montuno, todo no contratempo.
    patterns: [
      [
        [0, 0],
        [0, 2],
        [0.5, 1],
        [1, 2],
        [1.5, 0],
        [1.5, 1],
        [2.5, 2],
        [3, 1],
        [3.5, 0],
        [3.5, 2],
      ],
      [
        [0.5, 0],
        [0.5, 2],
        [1, 1],
        [1.5, 0],
        [1.5, 2],
        [2, 1],
        [2.5, 0],
        [2.5, 2],
        [3.5, 1],
        [3.5, 2],
      ],
    ],
    bass: [
      [0, 1.2, 0],
      [1.5, 1.2, 2],
      [3, 0.9, 0],
    ],
    drums: [
      ['kick', [0, 2], 45, 0.16, 0.25],
      // Clave de son e congas.
      ['woodblock', [0, 0.75, 1.5, 2.5, 3], 82, 0.06, 0.3],
      ['drum', [1, 1.5, 3, 3.5], 55, 0.14, 0.35],
      ['drum', [1.75, 3.75], 50, 0.12, 0.5],
      ['shaker', EIGHTHS, 69, 0.03, 0.4],
      ['openHat', WHOLE, 96, 0.018, 0.7],
    ],
    pad: 0.008,
  },
  {
    name: 'rock',
    energy: 0.86,
    swing: [0.5],
    rhythms: [
      [0.5, 0.5, 0.5, 0.5, 1, 1],
      [1, 0.5, 0.5, 0.5, 0.5, 1],
      [0.75, 0.75, 0.5, 0.5, 0.5, 1],
      [0.5, 0.5, 1, 0.5, 0.5, 1],
    ],
    leads: ['squareLead', 'brass', 'whistle', 'accordion'],
    backings: ['guitar'],
    patterns: [chords(EIGHTHS), chords([0, 0.5, 1.5, 2, 2.5, 3, 3.5])],
    bass: EIGHTHS.map((beat): [number, number, number] => [beat, 0.42, beat === 3.5 ? 2 : 0]),
    drums: [
      ['kick', [0, 1.5, 2, 2.5], 45, 0.23, 0.15],
      ['snare', [1, 3], 57, 0.15, 0.2],
      ['hat', EIGHTHS, 96, 0.03, 0.2],
      ['openHat', [3.5], 96, 0.03, 0.55],
      ['clap', [1, 3], 69, 0.05, 0.7],
    ],
    pad: 0.008,
  },
  {
    name: 'frevo',
    energy: 0.95,
    swing: [0.5],
    rhythms: [
      [0.25, 0.25, 0.5, 0.25, 0.25, 0.5, 0.5, 0.5, 1],
      [0.5, 0.25, 0.25, 0.5, 0.5, 0.25, 0.25, 0.5, 1],
      [0.75, 0.25, 0.5, 0.5, 0.25, 0.25, 0.5, 1],
    ],
    leads: ['brass', 'whistle', 'flute', 'xylophone'],
    backings: ['accordion', 'ukulele'],
    patterns: [chords(OFFBEATS), chords([0.5, 1.5, 2.5, 3.25, 3.5])],
    bass: [
      [0, 0.45, 0],
      [0.5, 0.4, 2],
      [1, 0.45, 0],
      [1.5, 0.4, 2],
      [2, 0.45, 0],
      [2.5, 0.4, 2],
      [3, 0.45, 2],
      [3.5, 0.4, 1],
    ],
    drums: [
      ['kick', WHOLE, 45, 0.2, 0.15],
      // Caixa de marcha rufada, com o surdo no contratempo.
      ['snare', SIXTEENTHS, 57, 0.035, 0.3],
      ['snare', [0.5, 1.25, 1.75, 2.5, 3.5], 57, 0.09, 0.35],
      ['drum', OFFBEATS, 43, 0.14, 0.4],
      ['openHat', OFFBEATS, 96, 0.025, 0.55],
    ],
    pad: 0.008,
  },
];

/** Um estilo para cada dança de par e de teatro: os passos contam com o compasso delas. */
export const STAGE_DANCES: Genre[] = [
  {
    name: 'tango',
    dance: 'tango',
    energy: 0.72,
    swing: [0.5],
    rhythms: [
      [0.5, 0.5, 0.5, 0.5, 1, 1],
      [0.75, 0.25, 1, 0.5, 0.5, 1],
      [1, 0.25, 0.25, 0.5, 1, 1],
      [0.25, 0.25, 0.5, 1, 0.5, 0.5, 1],
    ],
    leads: ['accordion', 'strings'],
    backings: ['softPiano', 'accordion'],
    // Marcato: os quatro tempos secos, com o arrasto antes do um.
    patterns: [chords([0, 1, 2, 3]), chords([0, 1, 1.5, 2, 3, 3.5])],
    bass: [
      [0, 0.5, 0],
      [1, 0.5, 2],
      [2, 0.5, 0],
      [3, 0.5, 2],
      [3.75, 0.25, 0, 0.45],
    ],
    drums: [
      ['drum', [0, 2], 43, 0.18, 0.2],
      ['snare', [1.5, 3.5, 3.75], 57, 0.05, 0.4],
      ['woodblock', WHOLE, 76, 0.05, 0.3],
      ['kick', WHOLE, 45, 0.14, 0.55],
    ],
    pad: 0.02,
  },
  {
    name: 'milonga',
    dance: 'tango',
    energy: 0.8,
    swing: [0.5],
    rhythms: [
      [0.75, 0.75, 0.5, 0.75, 0.75, 0.5],
      [0.25, 0.5, 0.25, 0.5, 0.5, 1, 1],
      [0.5, 0.25, 0.25, 0.5, 0.5, 1, 1],
    ],
    leads: ['strings', 'accordion', 'flute'],
    backings: ['accordion', 'softPiano'],
    patterns: [chords([0, 0.75, 1.5, 2, 2.75, 3.5])],
    bass: [
      [0, 0.6, 0],
      [0.75, 0.4, 2],
      [1, 0.4, 0],
      [1.5, 0.4, 2],
      [2, 0.6, 0],
      [2.75, 0.4, 2],
      [3, 0.4, 0],
      [3.5, 0.4, 2],
    ],
    drums: [
      ['kick', [0, 0.75, 1.5, 2, 2.75, 3.5], 45, 0.15, 0.25],
      ['clap', [1, 3], 69, 0.05, 0.4],
      ['shaker', SIXTEENTHS, 69, 0.02, 0.5],
    ],
    pad: 0.015,
  },
  {
    name: 'waltz',
    dance: 'waltz',
    energy: 0.46,
    swing: [0.5],
    rhythms: [
      [2 * THIRD, THIRD, 2 * THIRD, THIRD, 1, 1],
      [1, THIRD, THIRD, THIRD, 1, 1],
      [2 * THIRD, THIRD, 1, 2 * THIRD, THIRD, 1],
      [THIRD, THIRD, THIRD, 1, THIRD, THIRD, THIRD, 1],
    ],
    leads: ['strings', 'flute', 'accordion', 'musicBox'],
    backings: ['harp', 'softPiano'],
    // Um, dois, três: o baixo no um e o acorde nos outros dois.
    patterns: [chords(threes(0, 1, 2, 3))],
    bass: [
      [0, 0.6, 0],
      [1, 0.6, 2],
      [2, 0.6, 0],
      [3, 0.6, 2],
    ],
    drums: [
      ['drum', WHOLE, 43, 0.14, 0.2],
      ['shaker', threes(0, 1, 2, 3), 69, 0.022, 0.3],
      ['triangle', [0, 2], 100, 0.014, 0.4],
      ['snap', threes(0, 1, 2, 3), 69, 0.02, 0.5],
    ],
    pad: 0.028,
  },
  {
    name: 'ballet',
    dance: 'ballet',
    energy: 0.5,
    swing: [0.5],
    rhythms: [
      [0.5, 0.5, 0.5, 0.5, 1, 1],
      [0.25, 0.25, 0.5, 0.25, 0.25, 0.5, 1, 1],
      [1.5, 0.5, 0.5, 0.5, 1],
      [0.5, 0.5, 1, 0.5, 0.5, 1],
    ],
    leads: ['bells', 'strings', 'flute', 'musicBox'],
    backings: ['harp', 'strings'],
    // Cordas em pizzicato, na ponta do pé.
    patterns: [
      [
        [0, 0],
        [0.5, 1],
        [1, 2],
        [1.5, 1],
        [2, 0],
        [2.5, 1],
        [3, 2],
        [3.5, 1],
      ],
      chords(OFFBEATS),
    ],
    bass: [
      [0, 0.4, 0],
      [1, 0.4, 2],
      [2, 0.4, 0],
      [3, 0.4, 2],
    ],
    drums: [
      ['triangle', [0, 2], 100, 0.014, 0.25],
      ['drum', [0, 2], 43, 0.13, 0.35],
      ['woodblock', OFFBEATS, 79, 0.03, 0.4],
      ['shaker', EIGHTHS, 69, 0.018, 0.5],
    ],
    pad: 0.028,
  },
];
