import { Color } from '../engine';
import { Random } from '../show/random';

/** Marcas naturais da casca, diferentes em cada um. A forma nunca muda. */
export interface Markings {
  /** Muda o desenho da textura de lugar e de força. */
  patternOffset: number;
  patternStrength: number;
  /** Marquinhas de casca, de 0 a 1. */
  blemishes: number;
  /** Lado mais maduro (ou mais verde): direção, força e cor. */
  blush: [number, number, number];
  blushStrength: number;
  blushColor: string;
}

/** Com `clean`, só a textura muda: brinquedo e instrumento não amadurecem. */
export function createMarkings(random: Random, clean = false): Markings {
  const angle = random.range(0, Math.PI * 2);
  return {
    patternOffset: random.range(0, 400),
    patternStrength: random.range(0.65, 1.35),
    blemishes: !clean && random.chance(0.4) ? random.range(0.2, 0.5) : 0,
    blush: [Math.cos(angle), random.range(-0.5, 0.9), Math.sin(angle)],
    blushStrength: clean ? 0 : random.range(0, 0.3),
    blushColor: random.pick(['#ffe27a', '#c9e265', '#ff8d5c', '#ff6f7d', '#fff3c4']),
  };
}

export const blushColor = (markings?: Markings): Color => new Color(markings?.blushColor);
