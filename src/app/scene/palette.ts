import { BufferAttribute, BufferGeometry, Color, SRGBColorSpace } from '../engine';
import { hueDistance } from './colors';
import { SURFACES, Surface } from './surfaces';

/** O que tem cor própria na natureza e não acompanha o personagem: língua, folha, ouro, madeira. */
const NATURAL: readonly Surface[] = [
  'wax',
  'leaf',
  'peel',
  'wood',
  'metal',
  'stem',
  'husk',
  'crust',
  'crumb',
  'meat',
  'chocolate',
];

/** O mesmo, em coisa de comer: casca e gomo têm a cor da fruta, e mudam com ela. */
const COOKED: readonly Surface[] = [
  'leaf',
  'stem',
  'wood',
  'metal',
  'husk',
  'crust',
  'meat',
  'chocolate',
];

/** Fruta e comida: até esta distância do tom da casca, a peça é da mesma cor que ela. */
const SAME_TONE = 28;
const OTHER_TONE = 50;

/**
 * Marca no atributo `steady` quanto cada vértice das peças soltas conserva a própria cor, de 0
 * a 1. O resto gira junto com o corpo: no elefante rosa, a tromba e a barriga também mudam.
 *
 * Com `tone`, é coisa de comer: só gira o que já tinha a cor da casca, e a folha continua verde.
 */
export function settlePalette(detail: BufferGeometry, tone?: number | null): void {
  const matter = detail.getAttribute('matter');
  const colors = detail.getAttribute('color');
  const steady = new Float32Array(matter.count);
  const color = new Color();
  const hsl = { h: 0, s: 0, l: 0 };
  for (let index = 0; index < matter.count; index++) {
    const surface = SURFACES[matter.getX(index)];
    if (tone === undefined) {
      steady[index] = NATURAL.includes(surface) ? 1 : 0;
      continue;
    }
    if (tone === null || COOKED.includes(surface)) {
      steady[index] = 1;
      continue;
    }
    const { h } = color.fromBufferAttribute(colors, index).getHSL(hsl, SRGBColorSpace);
    const away = hueDistance(h * 360, tone);
    steady[index] = Math.min(1, Math.max(0, (away - SAME_TONE) / (OTHER_TONE - SAME_TONE)));
  }
  detail.setAttribute('steady', new BufferAttribute(steady, 1));
}
