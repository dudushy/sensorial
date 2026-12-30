import type { Club } from './club';
import type { DanceStyle } from '../show/score';
import type { Backing, Instrument, Lead } from './composer';
import { LIVELY, STAGE_DANCES } from './dances';

/** Nota do acompanhamento: [batida, voz do acorde, movimento mínimo para entrar]. */
type Strum = [beat: number, voice: number, from?: number];
/** Baixo: [batida, duração, nota do acorde (0 tônica, 2 quinta), movimento mínimo]. */
type BassNote = [beat: number, beats: number, voice: number, from?: number];
/** Batida: [instrumento, batidas do compasso, nota, volume, movimento mínimo]. */
export type Drum = [
  instrument: Instrument,
  beats: number[],
  midi: number,
  volume: number,
  from: number,
];

/** Jeito de tocar uma música, do mais calmo ao mais animado. */
export interface Genre {
  name: string;
  /** Dança para a qual foi escrito; sem isto, serve para a festa. */
  dance?: DanceStyle;
  /** Movimento da tela que combina com ele, de 0 a 1. */
  energy: number;
  /** Onde cai a segunda metade da batida: 0,5 é reto, 0,67 balança. */
  swing: number[];
  rhythms: number[][];
  leads: Lead[];
  backings: Backing[];
  patterns: Strum[][];
  bass: BassNote[];
  drums: Drum[];
  pad: number;
  /** Só nos estilos eletrônicos. */
  club?: Club;
}

const EIGHTHS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
const OFFBEATS = [0.5, 1.5, 2.5, 3.5];
const SIXTEENTHS = Array.from({ length: 16 }, (_, index) => index / 4);

const SLOW = [
  [2, 2],
  [3, 1],
  [2, 1, 1],
  [1, 1, 2],
  [1.5, 0.5, 2],
  [1, 2, 1],
];
const WALKING = [
  [1, 1, 1, 1],
  [1, 1, 0.5, 0.5, 1],
  [1.5, 0.5, 1, 1],
  [2, 1, 1],
  [0.5, 0.5, 1, 0.5, 0.5, 1],
  [1, 0.5, 0.5, 1, 1],
  [0.5, 0.5, 1, 2],
];
const SKIPPING = [
  [0.5, 0.5, 0.5, 0.5, 1, 1],
  [0.75, 0.25, 0.5, 0.5, 1, 1],
  [0.5, 0.5, 1, 0.5, 0.5, 0.5, 0.5],
  [1, 0.5, 0.5, 0.5, 0.5, 1],
  [0.5, 0.25, 0.25, 0.5, 0.5, 0.5, 0.5, 1],
];
const SYNCOPATED = [
  [0.75, 0.75, 0.5, 0.75, 0.75, 0.5],
  [0.25, 0.5, 0.25, 0.5, 0.5, 1, 1],
  [0.75, 0.75, 0.5, 1, 1],
  [0.5, 0.75, 0.75, 0.5, 0.5, 1],
  [0.25, 0.5, 0.25, 1, 0.25, 0.5, 0.25, 1],
];

/** Refrão chiclete: notas curtas, com pausas nas mesmas posições. */
const HOOKS = [
  [0.75, 0.75, 0.5, 0.5, 0.5, 1],
  [0.5, 0.25, 0.25, 0.5, 0.5, 0.75, 0.75, 0.5],
  [0.75, 0.75, 1, 0.75, 0.75],
  [0.25, 0.25, 0.5, 0.75, 0.25, 0.5, 0.5, 1],
  [0.5, 0.5, 0.75, 0.75, 0.5, 1],
];
const ARPEGGIO = [0, 1, 2, 1, 0, 2, 1, 2];
const arpeggio = (step: number, from = 0): Strum[] =>
  Array.from({ length: 4 / step }, (_, index): Strum => [
    index * step,
    ARPEGGIO[index % ARPEGGIO.length],
    index % 2 ? from : 0,
  ]);

export const GENRES: Genre[] = [
  ...LIVELY,
  ...STAGE_DANCES,
  {
    name: 'lullaby',
    energy: 0.08,
    swing: [0.5],
    rhythms: SLOW,
    leads: ['musicBox', 'flute', 'bells', 'ocarina'],
    backings: ['harp', 'softPiano'],
    patterns: [
      [
        [0, 0],
        [1, 1],
        [2, 2],
        [3, 1],
      ],
      [
        [0, 0],
        [2, 2],
        [3, 1],
      ],
    ],
    bass: [[0, 3, 0]],
    drums: [],
    pad: 0.04,
  },
  {
    name: 'dream',
    energy: 0.24,
    swing: [0.5, 0.6],
    rhythms: [...SLOW, ...WALKING],
    leads: ['kalimba', 'musicBox', 'ocarina', 'bells'],
    backings: ['harp', 'marimba', 'softPiano'],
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
      [
        [0.5, 2],
        [1, 1],
        [1.5, 0],
        [2.5, 2],
        [3, 1],
        [3.5, 0],
      ],
    ],
    bass: [
      [0, 2, 0],
      [2, 1.5, 2, 0.2],
    ],
    drums: [['shaker', OFFBEATS, 69, 0.016, 0.36]],
    pad: 0.035,
  },
  {
    name: 'stroll',
    energy: 0.38,
    swing: [0.6, 0.667],
    rhythms: WALKING,
    leads: ['xylophone', 'flute', 'kalimba', 'whistle'],
    backings: ['marimba', 'softPiano', 'ukulele'],
    patterns: [
      [
        [1, 0],
        [1.5, 1],
        [3, 0],
        [3.5, 1],
      ],
      [
        [1, 1],
        [1, 2],
        [3, 1],
        [3, 2],
        [3.5, 0, 0.5],
      ],
    ],
    bass: [
      [0, 1.5, 0],
      [2, 1.5, 2],
      [3.5, 0.5, 0, 0.5],
    ],
    drums: [
      ['woodblock', [1, 3], 77, 0.05, 0.25],
      ['shaker', OFFBEATS, 69, 0.02, 0.4],
    ],
    pad: 0.025,
  },
  {
    name: 'bossa',
    energy: 0.5,
    swing: [0.5],
    rhythms: [...WALKING, ...SYNCOPATED],
    leads: ['flute', 'whistle', 'kalimba', 'ocarina'],
    backings: ['ukulele', 'softPiano'],
    patterns: [
      [
        [0, 0],
        [0, 2],
        [1.5, 1],
        [1.5, 2],
        [3, 0],
        [3, 1],
      ],
      [
        [0.5, 0],
        [0.5, 1],
        [1.5, 2],
        [2, 1],
        [3, 0],
        [3, 2],
        [3.5, 1, 0.55],
      ],
    ],
    bass: [
      [0, 1.4, 0],
      [1.5, 0.5, 2],
      [2, 1.4, 2],
      [3.5, 0.5, 0],
    ],
    drums: [
      ['shaker', EIGHTHS, 69, 0.018, 0.3],
      ['woodblock', [0, 1.5, 3], 79, 0.04, 0.45],
      ['drum', [0, 2], 43, 0.12, 0.6],
    ],
    pad: 0.025,
  },
  {
    name: 'reggae',
    energy: 0.6,
    swing: [0.5, 0.6],
    rhythms: [...WALKING, ...SKIPPING],
    leads: ['ocarina', 'accordion', 'xylophone', 'whistle'],
    backings: ['ukulele', 'softPiano'],
    patterns: [
      [
        [0.5, 0],
        [0.5, 1],
        [1.5, 0],
        [1.5, 2],
        [2.5, 0],
        [2.5, 1],
        [3.5, 0],
        [3.5, 2],
      ],
    ],
    bass: [
      [0, 0.7, 0],
      [0.75, 0.5, 0],
      [2, 0.7, 2],
      [3, 0.7, 0],
    ],
    drums: [
      ['drum', [2], 43, 0.16, 0.35],
      ['shaker', EIGHTHS, 69, 0.02, 0.4],
      ['clap', [2], 69, 0.05, 0.65],
    ],
    pad: 0.02,
  },
  {
    name: 'march',
    energy: 0.66,
    swing: [0.5, 0.667],
    rhythms: SKIPPING,
    leads: ['whistle', 'xylophone', 'flute', 'bells'],
    backings: ['ukulele', 'marimba', 'accordion'],
    patterns: [
      [
        [0.5, 1],
        [0.5, 2],
        [1.5, 1],
        [1.5, 2],
        [2.5, 1],
        [2.5, 2],
        [3.5, 1],
        [3.5, 2],
      ],
    ],
    bass: [
      [0, 0.6, 0],
      [1, 0.6, 2],
      [2, 0.6, 0],
      [3, 0.6, 2],
    ],
    drums: [
      ['kick', [0, 2], 45, 0.19, 0.25],
      ['snare', [1, 3, 3.5], 57, 0.08, 0.3],
      ['clap', [1, 3], 69, 0.055, 0.55],
      ['shaker', [...EIGHTHS, 3.75], 69, 0.022, 0.6],
    ],
    pad: 0.012,
  },
  {
    name: 'baiao',
    energy: 0.74,
    swing: [0.5],
    rhythms: [...SYNCOPATED, ...SKIPPING],
    leads: ['accordion', 'flute', 'whistle', 'ocarina'],
    backings: ['accordion', 'ukulele'],
    patterns: [
      [
        [0.5, 0],
        [0.5, 1],
        [1, 2],
        [1.75, 1],
        [2.5, 0],
        [2.5, 1],
        [3, 2],
        [3.75, 1],
      ],
    ],
    bass: [
      [0, 0.7, 0],
      [0.75, 0.5, 2],
      [2, 0.7, 0],
      [2.75, 0.5, 2],
    ],
    drums: [
      ['kick', [0, 0.75, 2, 2.75], 45, 0.2, 0.2],
      ['snare', [1.5, 3.5], 57, 0.06, 0.35],
      ['triangle', EIGHTHS, 100, 0.012, 0.45],
      ['shaker', SIXTEENTHS, 69, 0.016, 0.65],
      ['clap', [1, 3], 69, 0.06, 0.6],
    ],
    pad: 0.012,
  },
  {
    name: 'samba',
    energy: 0.82,
    swing: [0.5],
    rhythms: SYNCOPATED,
    leads: ['whistle', 'flute', 'xylophone', 'kalimba'],
    backings: ['ukulele'],
    patterns: [
      [
        [0, 0],
        [0, 1],
        [0.75, 2],
        [1.25, 0],
        [1.25, 1],
        [1.75, 2],
        [2.5, 0],
        [2.5, 1],
        [3, 2],
        [3.5, 1],
      ],
    ],
    bass: [
      [0, 0.6, 0],
      [0.75, 0.25, 0],
      [1, 0.9, 2],
      [2, 0.6, 0],
      [2.75, 0.25, 0],
      [3, 0.9, 2],
    ],
    drums: [
      ['kick', [0, 0.75, 1, 2, 2.75, 3], 45, 0.15, 0.2],
      ['drum', [1, 3], 43, 0.22, 0.25],
      ['snare', [0.5, 1.25, 1.75, 2.5, 3.25, 3.75], 57, 0.05, 0.4],
      ['shaker', SIXTEENTHS, 69, 0.03, 0.35],
      ['woodblock', [0, 0.75, 1.25, 1.75, 2.5, 3, 3.5], 81, 0.035, 0.6],
      ['triangle', [0.5, 1.5, 2.5, 3.5], 100, 0.01, 0.8],
    ],
    pad: 0.01,
  },
  {
    name: 'party',
    energy: 0.9,
    swing: [0.5],
    rhythms: [...SKIPPING, ...SYNCOPATED],
    leads: ['xylophone', 'accordion', 'whistle', 'musicBox'],
    backings: ['marimba', 'ukulele', 'softPiano'],
    patterns: [
      [
        [0, 0],
        [0.5, 1],
        [0.75, 2],
        [1.5, 1],
        [2, 0],
        [2.5, 1],
        [2.75, 2],
        [3.5, 1],
      ],
      [
        [0.5, 0],
        [0.5, 2],
        [1, 1],
        [1.5, 0],
        [1.5, 2],
        [2.5, 0],
        [2.5, 2],
        [3, 1],
        [3.5, 0],
        [3.5, 2],
      ],
    ],
    bass: [
      [0, 0.4, 0],
      [0.5, 0.4, 0],
      [1, 0.4, 2],
      [1.5, 0.4, 0],
      [2, 0.4, 0],
      [2.5, 0.4, 2],
      [3, 0.4, 0],
      [3.5, 0.4, 2],
    ],
    drums: [
      ['kick', [0, 1, 2, 3], 45, 0.21, 0.15],
      ['snare', [1, 3], 57, 0.09, 0.3],
      ['openHat', OFFBEATS, 96, 0.026, 0.4],
      ['clap', [1, 3], 69, 0.06, 0.55],
      ['triangle', OFFBEATS, 100, 0.01, 0.85],
    ],
    pad: 0.015,
  },
  // Daqui para baixo, pista de dança. A 75 batidas por minuto, o dobro é o andamento do pop.
  {
    name: 'synthPop',
    energy: 0.6,
    swing: [0.5],
    rhythms: [...WALKING, ...HOOKS],
    leads: ['squareLead', 'vox', 'synthPluck', 'bells'],
    backings: ['synthPluck', 'softPiano'],
    patterns: [arpeggio(0.5), arpeggio(0.25, 0.55)],
    bass: [
      [0, 0.45, 0],
      [0.5, 0.45, 0],
      [1, 0.45, 0],
      [1.5, 0.45, 2],
      [2, 0.45, 0],
      [2.5, 0.45, 0],
      [3, 0.45, 2],
      [3.5, 0.45, 0],
    ],
    drums: [
      ['kick', [0, 1, 2, 3], 45, 0.18, 0.2],
      ['snap', OFFBEATS, 69, 0.05, 0.3],
      ['hat', SIXTEENTHS, 96, 0.012, 0.5],
    ],
    pad: 0.016,
    club: {
      drums: [
        ['kick', [0, 1, 1.75, 2, 3], 45, 0.22, 0],
        ['snare', OFFBEATS, 57, 0.1, 0],
        ['clap', OFFBEATS, 69, 0.05, 0],
        ['hat', SIXTEENTHS, 96, 0.02, 0],
      ],
      basses: ['synthBass'],
      riffs: [
        [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].flatMap((beat): [number, number, number][] => [
          [beat, 0.2, 0],
          [beat + 2, 0.2, beat < 1 ? 0 : 2],
        ]),
        EIGHTHS.map((beat): [number, number, number] => [beat, 0.4, beat > 2.5 ? 2 : 0]),
      ],
      stabs: [
        [
          [0, 0.7],
          [0.75, 0.7],
          [1.5, 0.45],
          [2, 0.7],
          [2.75, 0.7],
          [3.5, 0.45],
        ],
        [
          [0, 1.9],
          [2, 1.9],
        ],
      ],
      chords: 0.022,
      hooks: ['squareLead', 'vox', 'bells'],
    },
  },
  {
    name: 'disco',
    energy: 0.72,
    swing: [0.5],
    rhythms: [...HOOKS, ...SYNCOPATED],
    leads: ['vox', 'squareLead', 'whistle', 'xylophone'],
    backings: ['synthPluck', 'ukulele'],
    patterns: [
      // Guitarrinha picada.
      [0.25, 0.75, 1.25, 1.5, 2.25, 2.75, 3.25, 3.75].flatMap((beat): Strum[] => [
        [beat, 1],
        [beat, 2],
      ]),
    ],
    bass: [
      [0, 0.2, 0],
      [0.25, 0.2, 0],
      [0.75, 0.2, 2],
      [1, 0.2, 0],
      [1.5, 0.4, 2],
      [2, 0.2, 0],
      [2.25, 0.2, 0],
      [2.75, 0.2, 2],
      [3.25, 0.2, 1],
      [3.5, 0.4, 2],
    ],
    drums: [
      ['kick', EIGHTHS, 45, 0.17, 0.2],
      ['openHat', [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75], 96, 0.016, 0.35],
      ['snap', OFFBEATS, 69, 0.05, 0.45],
    ],
    pad: 0.014,
    club: {
      drums: [
        ['kick', EIGHTHS, 45, 0.2, 0],
        ['clap', OFFBEATS, 69, 0.07, 0],
        ['snare', OFFBEATS, 57, 0.06, 0],
        ['openHat', [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75], 96, 0.025, 0],
        ['hat', SIXTEENTHS, 96, 0.012, 0],
      ],
      basses: ['synthBass'],
      riffs: [
        // Oitavas saltando, marca registrada do estilo.
        [
          [0, 0.2, 0],
          [0.25, 0.2, 3],
          [0.5, 0.2, 0],
          [0.75, 0.2, 3],
          [1, 0.2, 0],
          [1.25, 0.2, 3],
          [1.5, 0.2, 2],
          [1.75, 0.2, 3],
          [2, 0.2, 0],
          [2.25, 0.2, 3],
          [2.5, 0.2, 0],
          [2.75, 0.2, 3],
          [3, 0.2, 2],
          [3.25, 0.2, 1],
          [3.5, 0.2, 2],
          [3.75, 0.2, 3],
        ],
        [
          [0, 0.4, 0],
          [0.75, 0.2, 0],
          [1, 0.2, 3],
          [1.5, 0.4, 2],
          [2, 0.4, 0],
          [2.75, 0.2, 0],
          [3, 0.2, 3],
          [3.25, 0.2, 2],
          [3.5, 0.4, 1],
        ],
      ],
      stabs: [
        [
          [0.25, 0.2],
          [0.75, 0.2],
          [1.5, 0.4],
          [2.25, 0.2],
          [2.75, 0.2],
          [3.5, 0.4],
        ],
      ],
      chords: 0.024,
      hooks: ['vox', 'squareLead', 'synthPluck'],
    },
  },
  {
    name: 'futureBass',
    energy: 0.82,
    swing: [0.5],
    rhythms: [...HOOKS, ...SKIPPING],
    leads: ['vox', 'bells', 'synthPluck', 'kalimba'],
    backings: ['synthPluck', 'harp'],
    patterns: [arpeggio(0.25), arpeggio(0.5)],
    bass: [
      [0, 1.4, 0],
      [1.5, 0.45, 0],
      [2, 1.4, 2],
      [3.5, 0.45, 0],
    ],
    drums: [
      ['kick', [0, 2.5], 45, 0.18, 0.2],
      ['snap', [1, 3], 69, 0.07, 0.3],
      ['hat', EIGHTHS, 96, 0.016, 0.4],
    ],
    pad: 0.018,
    club: {
      drums: [
        ['kick', [0, 0.75, 2, 2.5], 45, 0.24, 0],
        ['snare', [1, 3], 57, 0.13, 0],
        ['clap', [1, 3], 69, 0.06, 0],
        ['hat', [...SIXTEENTHS, 1.625, 1.875, 3.625, 3.875], 96, 0.018, 0],
      ],
      basses: ['sub', 'synthBass'],
      riffs: [
        [
          [0, 0.7, 0],
          [0.75, 0.7, 0],
          [1.5, 0.45, 2],
          [2, 0.7, 0],
          [2.75, 1.2, 0],
        ],
        [
          [0, 0.7, 0],
          [0.75, 1.2, 0],
          [2, 0.45, 2],
          [2.5, 0.45, 0],
          [3, 0.9, 3],
        ],
      ],
      stabs: [
        [
          [0, 0.65],
          [0.75, 0.65],
          [1.5, 0.4],
          [2, 0.2],
          [2.25, 0.2],
          [2.5, 0.2],
          [2.75, 1.1],
        ],
        [
          [0, 0.7],
          [0.75, 0.2],
          [1, 0.45],
          [1.5, 0.45],
          [2.25, 0.2],
          [2.5, 0.45],
          [3, 0.2],
          [3.25, 0.2],
          [3.5, 0.45],
        ],
      ],
      chords: 0.032,
      hooks: ['vox', 'bells', 'squareLead'],
    },
  },
  {
    name: 'drumAndBass',
    energy: 0.92,
    swing: [0.5],
    rhythms: [...WALKING, ...HOOKS],
    leads: ['bells', 'vox', 'flute', 'squareLead'],
    backings: ['synthPluck', 'softPiano', 'harp'],
    patterns: [arpeggio(0.5), arpeggio(0.25, 0.7)],
    bass: [
      [0, 1.9, 0],
      [2, 1.9, 2],
    ],
    drums: [
      ['kick', [0, 1.25, 2, 3.25], 45, 0.17, 0.2],
      ['snare', OFFBEATS, 57, 0.06, 0.35],
      ['hat', EIGHTHS, 96, 0.016, 0.3],
    ],
    pad: 0.02,
    club: {
      drums: [
        ['kick', [0, 1.25, 2, 2.75, 3.25], 45, 0.22, 0],
        ['snare', OFFBEATS, 57, 0.12, 0],
        // Notas fantasmas: é delas que vem o balanço quebrado.
        ['snare', [0.875, 1.125, 2.875, 3.125], 57, 0.035, 0],
        ['hat', SIXTEENTHS, 96, 0.022, 0],
        ['openHat', [1, 3], 96, 0.02, 0],
      ],
      basses: ['growl', 'synthBass', 'wobble'],
      riffs: [
        [
          [0, 0.9, 0, 1],
          [1, 0.4, 2, 2],
          [1.5, 0.45, 0, 2],
          [2, 1.2, 0, 1],
          [3.25, 0.7, 1, 2],
        ],
        [
          [0, 0.4, 0, 2],
          [0.75, 0.7, 0, 1],
          [1.75, 0.2, 2, 4],
          [2, 0.9, 0, 2],
          [3, 0.4, 3, 2],
          [3.5, 0.4, 2, 2],
        ],
      ],
      stabs: [
        [[0, 3.8]],
        [
          [0, 0.4],
          [1.75, 0.4],
          [2.75, 0.9],
        ],
      ],
      chords: 0.018,
      hooks: ['vox', 'squareLead', 'bells'],
    },
  },
  {
    name: 'dubstep',
    energy: 1,
    swing: [0.5],
    rhythms: [...HOOKS, ...SYNCOPATED],
    leads: ['vox', 'bells', 'squareLead', 'musicBox'],
    backings: ['synthPluck', 'harp'],
    patterns: [arpeggio(0.5), arpeggio(0.25)],
    bass: [
      [0, 1.9, 0],
      [2, 1.9, 0],
    ],
    drums: [
      ['kick', [0, 2], 45, 0.19, 0.2],
      ['snap', [1, 3], 69, 0.07, 0.3],
      ['hat', EIGHTHS, 96, 0.016, 0.4],
    ],
    pad: 0.02,
    club: {
      // Metade do andamento: bumbo no um, caixa no meio.
      drums: [
        ['kick', [0, 0.75, 2, 2.25], 45, 0.25, 0],
        ['snare', [1, 3], 57, 0.15, 0],
        ['clap', [1, 3], 69, 0.06, 0],
        ['hat', [...SIXTEENTHS, 1.625, 3.625, 3.875], 96, 0.018, 0],
      ],
      basses: ['wobble', 'growl'],
      riffs: [
        [
          [0, 0.95, 0, 2],
          [1, 0.95, 0, 4],
          [2, 0.45, 0, 2],
          [2.5, 0.45, 2, 4],
          [3, 0.95, 0, 3],
        ],
        [
          [0, 1.45, 0, 1],
          [1.5, 0.45, 3, 4],
          [2, 0.95, 0, 3],
          [3, 0.45, 2, 4],
          [3.5, 0.45, 1, 6],
        ],
        [
          [0, 0.7, 0, 3],
          [0.75, 0.2, 3, 4],
          [1, 0.95, 0, 6],
          [2, 1.95, 0, 2],
        ],
        [
          [0, 0.45, 0, 4],
          [0.5, 0.45, 0, 2],
          [1, 0.95, 2, 3],
          [2, 0.2, 0, 4],
          [2.25, 0.2, 0, 4],
          [2.5, 0.45, 3, 2],
          [3, 0.95, 0, 6],
        ],
      ],
      stabs: [
        [[0, 0.7]],
        [
          [0, 0.45],
          [2.5, 0.45],
        ],
        [
          [0, 0.9],
          [3.5, 0.45],
        ],
      ],
      chords: 0.022,
      hooks: ['vox', 'squareLead', 'bells'],
      answers: true,
    },
  },
];
