import { Random } from '../show/random';
import { ACCESSORIES, Accessory } from './accessories';
import { FaceStyle, MOUTHS } from './faces';
import { FRUITS } from './fruits';

/** Aparência única de uma fruta: espécie, cor, rosto, proporção e enfeite. */
export interface FruitLook {
  species: number;
  hueShift: number;
  brightness: number;
  /** Gotinhas de orvalho na casca, de 0 a 1. */
  dew: number;
  scale: number;
  stretch: number;
  face: FaceStyle;
  accessory: Accessory | null;
  accessoryHue: number;
  /** Defasagem das piscadas e do balanço, em segundos. */
  timeOffset: number;
}

export function createLook(random: Random, species: number): FruitLook {
  return {
    species,
    hueShift: random.pick(FRUITS[species].hues) + random.range(-7, 7),
    brightness: random.range(0.92, 1),
    dew: random.chance(0.28) ? 1 : 0,
    scale: random.range(0.88, 1),
    stretch: random.range(-0.06, 0.06),
    face: {
      iris: `hsl(${random.range(0, 360)}, 75%, 42%)`,
      eyeScale: random.range(0.88, 1.15),
      eyeGap: random.range(-3, 3),
      mouth: random.pick(MOUTHS),
      mouthScale: random.range(0.85, 1.15),
      lashes: random.int(0, 2),
      freckles: random.chance(0.2),
    },
    accessory: random.chance(0.45) ? random.pick(ACCESSORIES) : null,
    accessoryHue: random.range(0, 360),
    timeOffset: random.range(0, 20),
  };
}
