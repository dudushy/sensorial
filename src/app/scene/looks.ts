import { Random } from '../show/random';
import { Outfit, createOutfit } from './accessories';
import { FaceStyle, MOUTHS } from './faces';
import { CHARACTERS } from './cast';
import { Markings, createMarkings } from './markings';

/** Aparência única de um personagem: espécie, cor, rosto e acessórios. */
export interface Look {
  species: number;
  hueShift: number;
  brightness: number;
  /** Gotinhas de orvalho na casca, de 0 a 1. */
  dew: number;
  scale: number;
  markings: Markings;
  face: FaceStyle;
  outfit: Outfit;
  /** Defasagem das piscadas e do balanço, em segundos. */
  timeOffset: number;
}

export function createLook(random: Random, species: number): Look {
  const { hues, clean } = CHARACTERS[species];
  return {
    species,
    hueShift: random.pick(hues) + random.range(-10, 10),
    brightness: random.range(0.92, 1),
    dew: !clean && random.chance(0.28) ? 1 : 0,
    scale: random.range(0.84, 1),
    markings: createMarkings(random, clean),
    face: {
      iris: `hsl(${random.range(0, 360)}, 75%, 42%)`,
      eyeScale: random.range(0.88, 1.15),
      eyeGap: random.range(-3, 3),
      mouth: random.pick(MOUTHS),
      mouthScale: random.range(0.85, 1.15),
      lashes: random.int(0, 2),
      freckles: random.chance(0.2),
    },
    outfit: createOutfit(random),
    timeOffset: random.range(0, 20),
  };
}
