import type { Character } from './character';
import { plateau, smooth } from './easing';
import type { ArmPose } from './motion';

/**
 * O número de cada um: o caranguejo anda de lado, o baiacu incha, a bola rola. As partes que se
 * abrem, saltam e giram moram na malha (`limbs.ts`); aqui fica o que o corpo inteiro faz.
 */
export interface Trick {
  /** Duração, em batidas. */
  beats?: number;
  /** Quantas vezes repete durante o número. */
  times?: number;
  /** Pulinhos, em unidades do personagem. */
  hop?: number;
  /** Vai e volta para os lados. */
  walk?: number;
  /** Incha, segura e murcha. */
  puff?: number;
  /** Estica para cima e afina; negativo, achata. */
  stretch?: number;
  /** Abre e fecha para os lados, como um fole. */
  widen?: number;
  /** Voltas para o lado, em torno de si e de cambalhota. */
  roll?: number;
  spin?: number;
  flip?: number;
  /** Balanço para os lados e para a frente, em radianos. */
  rock?: number;
  nod?: number;
  /** Quanto a mais as asas, patas, orelhas e rabos se mexem. */
  lively?: number;
  /** Braços: no lugar do gesto da dança. */
  arms?: (wave: number) => [left: Partial<ArmPose>, right: Partial<ArmPose>];
}

export interface BodyMove {
  x: number;
  y: number;
  wide: number;
  tall: number;
  tiltX: number;
  tiltY: number;
  tiltZ: number;
  lively: number;
}

const { PI, sin, cos } = Math;

/** De quantas em quantas batidas cada um repete o seu número. */
const CYCLE = 16;
const BEATS = 6;

const shake = (wave: number) => ({ raise: 1.9 + 0.35 * wave, bend: 0.5, curl: 0.5 * wave });
const flutter = (amount: number): Trick => ({ hop: amount, lively: 1.1, times: 3 });

/** Quem tem um número só seu. */
const TRICKS: Record<string, Trick> = {
  // Frutas e legumes: os redondos rolam, os outros balançam, e alguns se abrem.
  morango: { rock: 0.32, times: 3 },
  laranja: { roll: 1 },
  banana: { rock: 0.5, times: 2 },
  'banana descascada': { rock: 0.14, times: 2, beats: 8 },
  'laranja descascada': { rock: 0.1, times: 2, beats: 8 },
  melancia: { rock: 0.42, times: 2 },
  'melancia inteira': { roll: 1 },
  uva: { stretch: -0.1, times: 4 },
  abacaxi: { stretch: 0.12, times: 3, beats: 8 },
  maçã: { spin: 1 },
  pera: { rock: 0.36, times: 2 },
  mirtilo: { hop: 26, times: 3 },
  cereja: { rock: 0.4, times: 3 },
  limão: { roll: -1 },
  kiwi: { roll: 1 },
  'kiwi inteiro': { roll: -1 },
  coco: { roll: 1 },
  melão: { roll: -1 },
  abacate: { rock: 0.16, times: 2 },
  'uva verde': { hop: 24, times: 4 },
  cenoura: { spin: 2 },
  tomate: { puff: 0.16 },
  brócolis: { rock: 0.24, times: 4 },
  berinjela: { stretch: 0.2, times: 2 },
  pimentão: { stretch: -0.16, times: 3 },
  milho: { spin: 2 },
  cebola: { spin: 1 },
  abóbora: { puff: 0.15 },
  'cogumelo vermelho': { stretch: -0.24, times: 3 },
  champignon: { stretch: 0.2, times: 3 },
  ervilhas: { rock: 0.12, times: 2 },
  batata: { roll: 1 },
  pepino: { flip: 1 },
  repolho: { spin: -1 },
  // Doces.
  rosquinha: { roll: 1 },
  'rosquinha de chocolate': { roll: -1 },
  cupcake: { stretch: -0.12, times: 4 },
  pirulito: { spin: 2 },
  'pirulito de coração': { spin: -2 },
  picolé: { rock: 0.3, times: 3 },
  biscoito: { roll: 1 },
  macaron: { rock: 0.1, times: 2 },
  bala: { rock: 0.16, times: 3 },
  pudim: { stretch: -0.22, times: 4 },
  gelatina: { rock: 0.3, stretch: 0.18, times: 4 },
  brigadeiro: { roll: 1 },
  'algodão-doce': { puff: 0.2 },
  // Comidas.
  hambúrguer: { beats: 8, stretch: -0.06, times: 2 },
  'cachorro-quente': { rock: 0.12, times: 2 },
  'pizza inteira': { roll: 1 },
  'ovo inteiro': { rock: 0.55, times: 2 },
  'ovo frito': { stretch: -0.16, times: 3 },
  croissant: { rock: 0.4, times: 2 },
  baguete: { spin: 1 },
  'pão de queijo': { puff: 0.18 },
  coxinha: { rock: 0.34, times: 3 },
  pastel: { puff: 0.14 },
  pipoca: { stretch: -0.08, times: 4 },
  'batata frita': { stretch: -0.06, times: 4 },
  // Instrumentos.
  sino: { rock: 0.38, times: 3 },
  sanfona: { widen: 0.22, times: 3 },
  maraca: { rock: 0.4, times: 6 },
  pandeiro: { rock: 0.3, times: 6 },
  violão: { rock: 0.22, times: 3 },
  guitarra: { rock: 0.42, times: 3 },
  trompete: { nod: -0.24, times: 2 },
  // Brinquedos.
  'bola de praia': { roll: 1, hop: 22, times: 2 },
  'bola de futebol': { roll: -2, hop: 14, times: 2 },
  'bola de basquete': { hop: 46, times: 4 },
  dado: { flip: 1, hop: 30, times: 1 },
  'bloco de montar': { hop: 24, times: 3 },
  'torre de argolas': { beats: 8, rock: 0.06, times: 2 },
  pião: { spin: 5, rock: 0.16, times: 2 },
  foguete: { hop: 62, times: 1 },
  trenzinho: { walk: 26, beats: 8 },
  carrinho: { walk: 34, nod: 0.05, times: 4 },
  robô: { spin: 1, lively: 1 },
  pipa: { hop: 24, rock: 0.2, times: 2 },
  'boneca russa': { beats: 8 },
  barquinho: { rock: 0.3, times: 3 },
  'estrela de pelúcia': { roll: 1 },
  // Bichos da terra.
  macaco: { lively: 1.4, rock: 0.1, times: 3, arms: (wave) => [shake(wave), shake(-wave)] },
  leão: { puff: 0.1, nod: -0.16, times: 1, lively: 0.8 },
  gato: { stretch: 0.13, times: 2, lively: 0.9 },
  'gato preto': { nod: 0.2, times: 3, lively: 0.9 },
  cachorro: { spin: 1, lively: 1.6 },
  dálmata: { hop: 22, times: 4, lively: 1.4 },
  tigre: { hop: 34, times: 2, lively: 0.8 },
  elefante: { rock: 0.1, times: 2, lively: 0.6, beats: 8 },
  panda: { roll: 1 },
  raposa: { spin: -1, lively: 1.4 },
  porquinho: { rock: 0.2, times: 4, lively: 1.6 },
  coala: { rock: 0.26, times: 2 },
  vaquinha: { rock: 0.16, times: 4, lively: 1.2 },
  hipopótamo: { puff: 0.12, lively: 1 },
  capivara: { stretch: -0.14, times: 2 },
  zebra: { hop: 24, times: 4, lively: 1 },
  unicórnio: { hop: 30, times: 3, lively: 1.2 },
  ovelha: { puff: 0.14, hop: 14, times: 2 },
  girafa: { stretch: 0.14, times: 2, lively: 1 },
  // Bichos do mar.
  baleia: { nod: 0.1, rock: 0.16, hop: 16, times: 2, lively: 1.2 },
  orca: { flip: 0, roll: 1, hop: 34, times: 1, lively: 1.2 },
  tubarão: { walk: 30, rock: 0.1, times: 3, lively: 1.6 },
  golfinho: { hop: 46, rock: 0.3, times: 2, lively: 1.3 },
  polvo: { hop: 24, stretch: 0.12, times: 6 },
  lula: { hop: 40, stretch: 0.16, times: 4 },
  'água-viva': { hop: 26, puff: 0.1, times: 4 },
  'peixe-palhaço': { walk: 26, rock: 0.12, times: 4, lively: 1.6 },
  baiacu: { puff: 0.3, beats: 8, lively: 1.6 },
  caranguejo: { walk: 46, rock: 0.07, times: 6, beats: 8, lively: 1.3 },
  // Répteis.
  crocodilo: { walk: 22, lively: 1.4 },
  jacaré: { nod: 0.14, times: 3, lively: 1.4 },
  tartaruga: { beats: 8, lively: 0.4 },
  'tartaruga marinha': { hop: 20, rock: 0.14, times: 2, lively: 1 },
  sapo: { hop: 48, stretch: 0.1, times: 3 },
  dinossauro: { rock: 0.16, times: 4, lively: 1.3 },
  cobra: { stretch: 0.2, times: 3, lively: 1.2 },
  // Aves e miudezas.
  pinguim: { rock: 0.24, times: 6, walk: 16, lively: 0.8 },
  coruja: { spin: 1, lively: 0.7 },
  pintinho: { hop: 20, times: 6, lively: 1.2 },
  tucano: { ...flutter(26), nod: 0.12 },
  arara: { ...flutter(32), rock: 0.12 },
  abelha: { hop: 24, walk: 28, times: 2, lively: 0.8 },
  joaninha: { hop: 18, lively: 1.4, times: 4 },
  caracol: { walk: 14, stretch: -0.1, times: 2, beats: 8 },
};

/** De quem não está na tabela. */
const COMMON: Trick[] = [
  { rock: 0.3, times: 3 },
  { hop: 26, times: 3 },
  { spin: 1 },
  { stretch: 0.15, times: 3 },
  { nod: 0.24, times: 3 },
  { puff: 0.13 },
  { rock: 0.2, hop: 14, times: 4 },
  { stretch: -0.16, times: 4 },
];

export const trickOf = ({ name }: Character): Trick => {
  let seed = 0;
  for (const letter of name) seed = (seed * 31 + letter.charCodeAt(0)) % 9973;
  return TRICKS[name] ?? COMMON[seed % COMMON.length];
};

/** Quanto do número já passou, de 0 a 1. Zero é fora dele. `turn` separa um do outro. */
export function trickProgress({ beats = BEATS }: Trick, beat: number, turn: number): number {
  const at = (((beat - turn * 4) % CYCLE) + CYCLE) % CYCLE;
  return at < beats ? at / beats : 0;
}

/** Fôlego do número: entra e sai macio, para emendar na dança. */
const presence = (progress: number) => plateau(progress, 0.2);

const REST: BodyMove = {
  x: 0,
  y: 0,
  wide: 1,
  tall: 1,
  tiltX: 0,
  tiltY: 0,
  tiltZ: 0,
  lively: 0,
};

/** O que o corpo faz em cada ponto do número. */
export function bodyMove(trick: Trick, progress: number, out?: BodyMove): BodyMove {
  if (progress <= 0) return REST;
  const { times = 2, hop = 0, walk = 0, puff = 0, stretch = 0, widen = 0 } = trick;
  const { roll = 0, spin = 0, flip = 0, rock = 0, nod = 0, lively = 0 } = trick;
  const here = presence(progress);
  const wave = sin(2 * PI * times * progress) * here;
  // De 0 a 1 e de volta, uma vez por repetição.
  const pulse = (0.5 - 0.5 * cos(2 * PI * times * progress)) * here;
  const turn = 2 * PI * smooth(progress);
  // Incha devagar, em dois sopros, e murcha de uma vez.
  const blow = 0.55 * smooth(progress / 0.18) + 0.45 * smooth((progress - 0.26) / 0.18);
  const air = puff * blow * (1 - smooth((progress - 0.76) / 0.2));
  // Quem chama a cada quadro passa onde escrever, para não criar um objeto novo.
  const move = out ?? { ...REST };
  move.x = walk * sin(2 * PI * progress);
  move.y = hop * pulse;
  move.wide = (1 + air) * (1 - stretch * 0.45 * pulse) * (1 + widen * pulse);
  move.tall = (1 + air) * (1 + stretch * pulse) * (1 - widen * 0.12 * pulse);
  move.tiltX = nod * wave + flip * turn;
  move.tiltY = spin * turn;
  move.tiltZ = rock * wave - roll * turn;
  move.lively = lively * here;
  return move;
}

/** Braços durante o número: saem do gesto da dança e voltam para ele. */
export function trickArms(
  { arms, times = 2 }: Trick,
  progress: number,
  dance: readonly ArmPose[],
): readonly ArmPose[] {
  if (!arms || progress <= 0) return dance;
  const here = presence(progress);
  const own = arms(sin(2 * PI * times * 2 * progress));
  return dance.map((pose, side) => {
    const to = own[side];
    const blend = (key: keyof ArmPose) => pose[key] + ((to[key] ?? 0) - pose[key]) * here;
    return {
      raise: blend('raise'),
      reach: blend('reach'),
      bend: blend('bend'),
      curl: blend('curl'),
    };
  });
}
