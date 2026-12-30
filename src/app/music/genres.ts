import type { Backing, Instrument, Lead } from './composer';

/** Nota do acompanhamento: [batida, voz do acorde, movimento mínimo para entrar]. */
type Strum = [beat: number, voice: number, from?: number];
/** Baixo: [batida, duração, nota do acorde (0 tônica, 2 quinta), movimento mínimo]. */
type BassNote = [beat: number, beats: number, voice: number, from?: number];
/** Batida: [instrumento, batidas do compasso, nota, volume, movimento mínimo]. */
type Drum = [instrument: Instrument, beats: number[], midi: number, volume: number, from: number];

/** Jeito de tocar uma música, do mais calmo ao mais animado. */
export interface Genre {
  name: string;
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

export const GENRES: Genre[] = [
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
    drums: [['shaker', OFFBEATS, 69, 0.016, 0.3]],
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
    energy: 0.72,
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
      ['drum', [0, 2], 43, 0.16, 0.4],
      ['clap', [1, 3], 69, 0.045, 0.55],
      ['shaker', [...EIGHTHS, 3.75], 69, 0.022, 0.6],
    ],
    pad: 0.012,
  },
  {
    name: 'baiao',
    energy: 0.8,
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
      ['drum', [0, 0.75, 2, 2.75], 43, 0.16, 0.35],
      ['triangle', EIGHTHS, 100, 0.012, 0.45],
      ['shaker', SIXTEENTHS, 69, 0.016, 0.65],
      ['clap', [1, 3], 69, 0.04, 0.8],
    ],
    pad: 0.012,
  },
  {
    name: 'samba',
    energy: 0.9,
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
      ['drum', [1, 3], 43, 0.18, 0.35],
      ['shaker', SIXTEENTHS, 69, 0.02, 0.45],
      ['woodblock', [0, 0.75, 1.25, 1.75, 2.5, 3, 3.5], 81, 0.035, 0.6],
      ['triangle', [0.5, 1.5, 2.5, 3.5], 100, 0.01, 0.8],
    ],
    pad: 0.01,
  },
  {
    name: 'party',
    energy: 1,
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
      ['drum', [0, 1, 2, 3], 43, 0.17, 0.35],
      ['shaker', OFFBEATS, 69, 0.03, 0.45],
      ['clap', [1, 3], 69, 0.055, 0.6],
      ['triangle', OFFBEATS, 100, 0.01, 0.85],
    ],
    pad: 0.015,
  },
];
