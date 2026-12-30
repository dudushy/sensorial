import type { Random } from '../show/random';
import type { BassNote, Drum, Genre } from './genres';

/** Batida e baixo de uma música: os do gênero, mexidos de um jeito que só ela tem. */
export interface Groove {
  drums: Drum[];
  /** O que muda no último compasso de cada quatro. */
  turn: Drum[];
  /** Dois compassos de baixo que se alternam. */
  bass: [BassNote[], BassNote[]];
}

const DROPPED = 0.18;
const ADDED = 0.35;
const TURNED = 0.4;
/** Voz do acorde que entra no lugar de outra, com a tônica e a quinta na frente. */
const BASS_VOICES = [0, 0, 1, 2, 2];

/**
 * Só usa posições que o gênero já toca: assim a música muda sem perder o balanço dele, e o que
 * se divide em três continua em três.
 */
export function createGroove({ drums, bass }: Genre, random: Random): Groove {
  const places = [...new Set(drums.flatMap(([, beats]) => beats))].filter((beat) => beat % 1);
  const vary = ([instrument, beats, midi, volume, from]: Drum, added: number): Drum => {
    // O que cai no tempo sustenta a dança e nunca sai.
    const kept = beats.filter((beat) => beat % 1 === 0 || !random.chance(DROPPED));
    const free = places.filter((beat) => !beats.includes(beat));
    if (free.length && beats.length < 8 && random.chance(added)) kept.push(random.pick(free));
    const steady = kept.length ? kept : beats;
    return [instrument, [...steady].sort((a, b) => a - b), midi, volume, from];
  };
  const base = drums.map((drum) => vary(drum, ADDED));
  const revoice = (notes: BassNote[], chance: number) =>
    notes.map(([beat, beats, voice, from]): BassNote => [
      beat,
      beats,
      beat && random.chance(chance) ? random.pick(BASS_VOICES) : voice,
      from,
    ]);
  const first = revoice(bass, 0.25);
  return {
    drums: base,
    turn: base.map((drum) => vary(drum, TURNED)),
    bass: [first, revoice(first, 0.4)],
  };
}
