import type { Character } from './character';
import { ANIME, Visage } from './faces';
import { FEELS, Feel, FeelName } from './motion';
import type { Surface } from './surfaces';

/** Consistência de cada material, para quem não tem a própria. */
const BY_SURFACE: Record<Surface, FeelName> = {
  peel: 'firm',
  wax: 'firm',
  flesh: 'juicy',
  rough: 'firm',
  crumb: 'soft',
  crust: 'soft',
  wood: 'rigid',
  metal: 'rigid',
  plastic: 'rigid',
  plush: 'plush',
  cream: 'creamy',
  leather: 'plush',
  leaf: 'floppy',
  fabric: 'floppy',
  apple: 'firm',
  husk: 'rigid',
  rind: 'firm',
  stem: 'firm',
  chocolate: 'creamy',
  paper: 'soft',
  meat: 'soft',
  velvet: 'plush',
  fur: 'plush',
  scales: 'plush',
  feather: 'plush',
};

/** Quem é feito de um material, mas se comporta de outro jeito. */
const BY_NAME: Record<string, FeelName> = {
  pudim: 'jelly',
  gelatina: 'jelly',
  brigadeiro: 'creamy',
  biscoito: 'firm',
  'biscoito mordido': 'firm',
  casquinha: 'creamy',
  'taça de sorvete': 'creamy',
  picolé: 'firm',
  macaron: 'soft',
  'barra de chocolate': 'firm',
  bala: 'rigid',
  'ovo inteiro': 'rigid',
  'ovo cozido': 'jelly',
  'ovo frito': 'jelly',
  queijo: 'soft',
  'fatia de pizza': 'floppy',
  'pizza inteira': 'soft',
  taco: 'firm',
  baguete: 'firm',
  'batata frita': 'firm',
  pipoca: 'firm',
  'sushi de salmão': 'soft',
  'banana descascada': 'soft',
  banana: 'soft',
  pêssego: 'juicy',
  tomate: 'juicy',
  uva: 'juicy',
  'uva verde': 'juicy',
  framboesa: 'juicy',
  morango: 'juicy',
  mamão: 'juicy',
  'coco cortado': 'firm',
  pandeiro: 'rigid',
  sanfona: 'soft',
  'bola de praia': 'rubbery',
  'bola de futebol': 'rubbery',
  'bola de basquete': 'rubbery',
  caranguejo: 'rigid',
  joaninha: 'rigid',
  caracol: 'rubbery',
  baleia: 'rubbery',
  orca: 'rubbery',
  golfinho: 'rubbery',
  tubarão: 'rubbery',
  polvo: 'jelly',
  lula: 'jelly',
  'água-viva': 'jelly',
  sapo: 'rubbery',
  baiacu: 'rubbery',
  porquinho: 'rubbery',
  hipopótamo: 'rubbery',
};

export const feelOf = ({ name, skin }: Character): Feel =>
  FEELS[BY_NAME[name] ?? BY_SURFACE[skin.surface ?? 'plastic']];

/** Desenho animado antigo. */
const PIE: Visage = { eyes: 'pie', gap: 21, rise: 6 };
const BUTTON: Visage = { eyes: 'button', gap: 27, blush: true };
const DOTS: Visage = { eyes: 'beady', gap: 27, rise: 0, blush: true };

const VISAGES: Record<string, Visage> = {
  robô: { eyes: 'screen', colors: ['#7dffa0', '#ffc25c', '#7deaff', '#ff9ad5'] },
  ursinho: BUTTON,
  coelhinho: BUTTON,
  gatinho: BUTTON,
  'estrela de pelúcia': BUTTON,
  carrinho: PIE,
  trenzinho: PIE,
  foguete: PIE,
  barquinho: PIE,
  pião: PIE,
  hambúrguer: PIE,
  'cachorro-quente': PIE,
  'fatia de pizza': PIE,
  'batata frita': PIE,
  pipoca: PIE,
  taco: PIE,
  rosquinha: PIE,
  'sushi de salmão': DOTS,
  'enroladinho de sushi': DOTS,
  'bolinho de arroz': DOTS,
  dado: DOTS,
  'bloco de montar': DOTS,
  champignon: DOTS,
  'ovo inteiro': DOTS,
};

/** Rosto fiel ao personagem: o do próprio bicho, o da tabela ou o de anime. */
export const visageOf = ({ name, visage, skin }: Character, instrument = false): Visage =>
  visage ?? VISAGES[name] ?? (instrument || skin.surface === 'wood' ? PIE : ANIME);
