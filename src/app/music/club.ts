import type { Random } from '../show/random';
import type { Instrument, Lead } from './composer';
import type { Drum } from './genres';

/** Baixo eletrônico: [batida, duração, nota do acorde, oscilações do filtro por batida]. */
type RiffNote = [beat: number, beats: number, voice: number, wobble?: number];
/** Acorde cheio: [batida, duração]. */
type Stab = [beat: number, beats: number];

/** O que a pista de dança tem a mais: a música cresce, respira e explode no refrão. */
export interface Club {
  /** Partes em ordem: `v` estrofe, `b` subida, `d` refrão, `k` respiro. */
  forms: string[];
  /** Batida do refrão. A da estrofe é a do próprio estilo. */
  drums: Drum[];
  basses: Instrument[];
  /** Compassos de baixo do refrão; cada refrão sorteia dois e alterna. */
  riffs: RiffNote[][];
  stabs: Stab[][];
  /** Volume de cada nota dos acordes cheios. */
  chords: number;
  hooks: Lead[];
  /** O solo só responde ao baixo, nos compassos pares. */
  answers?: boolean;
}

export type Role = 'verse' | 'build' | 'drop' | 'break';

/** Sorteios que valem para o refrão inteiro: é a repetição que o faz grudar. */
export interface Drop {
  bass: Instrument;
  riffs: RiffNote[][];
  stabs: Stab[];
}

export interface ClubBar {
  club: Club;
  role: Role;
  drop: Drop;
  bar: number;
  bars: number;
  /** Notas do acorde na região do baixo e do acompanhamento. */
  low: number[];
  voices: number[];
  random: Random;
  add: (
    instrument: Instrument,
    beat: number,
    beats: number,
    midi: number,
    volume: number,
    wobble?: number,
  ) => void;
}

/** Notas de referência das percussões; quem define o timbre é o sintetizador. */
const KICK = 45;
const SNARE = 57;
const NOISE = 96;

const every = (step: number, from = 0, to = 4): number[] =>
  Array.from({ length: Math.round((to - from) / step) }, (_, index) => from + index * step);

export function createDrop(club: Club, random: Random): Drop {
  return {
    bass: random.pick(club.basses),
    riffs: random.shuffle(club.riffs).slice(0, 2),
    stabs: random.pick(club.stabs),
  };
}

/** Camadas de pista de um compasso. Melodia e acompanhamento ficam com o compositor. */
export function playClubBar(context: ClubBar): void {
  const { role, bar, bars, add } = context;
  if (role === 'build') build(context);
  if (role === 'drop') drop(context);
  if (role === 'break' && !bar) add('crash', 0, 3, NOISE, 0.03);
  // Virada antes da próxima parte.
  if ((role === 'verse' || role === 'drop') && bar === bars - 1) {
    every(0.25, 3).forEach((beat, index) => add('snare', beat, 0.2, SNARE, 0.05 + index * 0.018));
  }
}

/** A subida: a caixa acelera, o chiado sobe e tudo para um instante antes do refrão. */
function build({ bar, bars, voices, add }: ClubBar): void {
  const last = bar === bars - 1;
  const progress = bar / bars;
  if (!bar) add('riser', 0, bars * 4 - 0.75, NOISE, 0.07);
  const step = [1, 0.5, 0.5, 0.25][Math.floor(progress * 4)];
  for (const beat of every(step, 0, last ? 3.25 : 4)) {
    add('snare', beat, 0.2, SNARE, 0.035 + 0.06 * (progress + beat / 4 / bars));
  }
  for (const beat of every(last ? 0.5 : 1, 0, last ? 3 : 4)) {
    add('kick', beat, 0.3, KICK, 0.12 + 0.08 * progress);
  }
  for (const voice of voices) add('supersaw', 0, last ? 3 : 4, voice, 0.012 + 0.016 * progress);
}

function drop({
  club,
  drop: { bass, riffs, stabs },
  bar,
  low,
  voices,
  random,
  add,
}: ClubBar): void {
  if (bar % 4 === 0) {
    add('crash', 0, 4, NOISE, bar ? 0.03 : 0.05);
    if (!bar) add('impact', 0, 2, KICK, 0.2);
  }
  for (const [instrument, beats, midi, volume] of club.drums) {
    for (const beat of beats) {
      const accent = beat % 0.5 ? 0.7 : 1;
      add(instrument, beat, 0.2, midi, volume * 0.8 * accent * random.range(0.9, 1));
    }
  }
  // Pergunta e resposta: a cada quatro compassos, o último varia.
  const riff = riffs[bar % 4 === 3 ? riffs.length - 1 : 0];
  for (const [beat, beats, voice, wobble] of riff) {
    add(bass, beat, beats, low[voice], bass === 'synthBass' ? 0.12 : 0.1, wobble);
    add('sub', beat, beats, low[voice], 0.11);
  }
  for (const [beat, beats] of stabs) {
    for (const voice of voices) add('supersaw', beat, beats, voice, club.chords);
    add('supersaw', beat, beats, voices[0] + 12, club.chords * 0.7);
  }
}
