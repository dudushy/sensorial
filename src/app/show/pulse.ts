import type { Drum, Genre } from '../music/genres';
import type { Groove } from '../music/variation';
import type { Act, Scene } from './score';

/** Batidas do compasso em que um tempo forte soa, para cada momento da música. */
export interface Hits {
  usual: number[];
  /** Último compasso de cada quatro. */
  turn: number[];
  drop: number[];
}

/** Os graves e as caixas: é com eles que o pé bate. */
const STRONG = ['kick', 'drum', 'snare', 'clap'];
const LEAST_VOLUME = 0.07;
/** Sem percussão, o compasso ainda tem um tempo forte e um meio forte. */
const PLAIN = [0, 2];
/** Menos de três pulsos por segundo, o limite seguro para luz que varia, com qualquer velocidade. */
const LEAST_SECONDS = 0.42;
const BAR = 4;

function strongest(drums: Drum[], gap: number): number[] {
  const loudness = new Map<number, number>();
  for (const [instrument, beats, , volume] of drums) {
    if (!STRONG.includes(instrument) || volume < LEAST_VOLUME) continue;
    for (const beat of beats) loudness.set(beat, (loudness.get(beat) ?? 0) + volume);
  }
  const chosen: number[] = [];
  const far = (beat: number) =>
    chosen.every((other) => {
      const distance = Math.abs(beat - other);
      return Math.min(distance, BAR - distance) >= gap;
    });
  // O um do compasso sempre conta; depois, os mais fortes primeiro.
  for (const [beat] of [[0, 1], ...[...loudness].sort((a, b) => b[1] - a[1])]) {
    if (far(beat)) chosen.push(beat);
  }
  return chosen.length > 1 ? chosen.sort((a, b) => a - b) : PLAIN;
}

export function hitsOf({ club, tempo }: Genre, { drums, turn }: Groove): Hits {
  const gap = (LEAST_SECONDS * tempo[1]) / 60;
  return {
    usual: strongest(drums, gap),
    turn: strongest(turn, gap),
    drop: strongest(club?.drums ?? [], gap),
  };
}

/** Quanto do tempo forte ainda soa, de 0 a 1: sobe junto com a batida e se desfaz depois dela. */
export function accentAt(scene: Scene, act: Act, beat: number) {
  const { hits, pulse } = scene;
  const { role, level } = act;
  const into = beat - act.startBeat;
  const bar = Math.floor(into / BAR);
  const list = role === 'drop' ? hits.drop : bar % 4 === 3 ? hits.turn : hits.usual;
  const place = into - bar * BAR;
  // Antes do primeiro do compasso, ainda soa o último do anterior.
  let since = place + BAR - list[list.length - 1];
  for (let index = 0; index < list.length; index++) {
    if (list[index] <= place) since = place - list[index];
  }
  return Math.min(1, since / 0.08) * Math.exp(-3 * pulse * since) * level;
}
