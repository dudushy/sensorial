import { Random } from '../show/random';
import { ANIMALS } from './animals';
import { Character } from './character';
import { FOODS } from './foods';
import { FRUITS } from './fruits';
import { INSTRUMENTS } from './instruments';
import { PLAYTHINGS } from './playthings';
import { SWEETS } from './sweets';
import { VEGETABLES } from './vegetables';

const CATEGORIES = [FRUITS, VEGETABLES, SWEETS, FOODS, INSTRUMENTS, PLAYTHINGS, ANIMALS];

/** Todo mundo que pode subir ao palco. */
export const CHARACTERS: Character[] = CATEGORIES.flat();

/** Quase todos pretos: ganham um contorno de luz branca, para não sumirem no fundo preto. */
const DARK = ['gato preto', 'tucano', 'enroladinho de sushi', 'orca'];
export const isDark = (species: number): boolean => DARK.includes(CHARACTERS[species].name);

/** Coisas de comer têm folha e cabinho de verdade; nas outras, a paleta inteira muda junto. */
export const isEdible = (character: Character): boolean =>
  [FRUITS, VEGETABLES, SWEETS, FOODS].some((characters) => characters.includes(character));

/** Versões de um mesmo personagem: melancia inteira, cortada e em fatia. */
export interface Family {
  name: string;
  category: number;
  /** Posições em `CHARACTERS`. */
  members: number[];
}

export const FAMILIES: Family[] = CATEGORIES.flatMap((characters, category) => {
  const families = new Map<string, number[]>();
  for (const character of characters) {
    const name = character.family ?? character.name;
    families.set(name, [...(families.get(name) ?? []), CHARACTERS.indexOf(character)]);
  }
  return [...families].map(([name, members]) => ({ name, category, members }));
});

/** Quantas famílias entram em cada cena: com folga, para ninguém aparecer em dobro. */
const CAST_SIZE = [22, 30] as const;

/**
 * Elenco de uma cena: às vezes tudo misturado, às vezes só dois ou três assuntos. Um só deixaria
 * a tela de uma cor: as comidas, por exemplo, são quase todas douradas.
 */
export function castFor(random: Random): Family[] {
  const themes = random.shuffle(CATEGORIES.map((_, category) => category));
  const count = random.chance(0.5) ? themes.length : random.int(2, 3);
  const chosen = new Set(themes.slice(0, count));
  const families = FAMILIES.filter(({ category }) => chosen.has(category));
  return random.shuffle(families).slice(0, random.int(...CAST_SIZE));
}
