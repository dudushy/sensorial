import { BufferGeometry, Color, SRGBColorSpace } from '../engine';
import type { Random } from '../show/random';

const BINS = 36;

/** Distância entre dois matizes, em graus: de 0 a 180. */
export const hueDistance = (a: number, b: number): number => {
  const gap = (((a - b) % 360) + 360) % 360;
  return Math.min(gap, 360 - gap);
};

/** De 0 a 1, quanto dois personagens repetem a mesma cor. `null` é neutro. */
export function colorClash(a: number | null, b: number | null): number {
  if (a === null || b === null) return a === b ? 0.7 : 0;
  return Math.max(0, 1 - hueDistance(a, b) / 45);
}

/** Matiz bem diferente dos que já estão em cena, em graus. */
export function contrastingHue(random: Random, others: number[]): number {
  const offset = random.range(0, 360);
  const nearest = (hue: number) => Math.min(...others.map((other) => hueDistance(hue, other)));
  const choices = Array.from({ length: 6 }, (_, index) => (offset + index * 60) % 360);
  return choices.reduce((best, hue) => (nearest(hue) > nearest(best) ? hue : best));
}

/**
 * Matiz que mais aparece na superfície das malhas, em graus, ou `null` em quem é quase todo
 * branco, cinza ou preto. Pesado demais para o show: o resultado fica em `tones.ts`.
 */
export function dominantHue(parts: (BufferGeometry | null)[]): number | null {
  const bins = new Array<number>(BINS).fill(0);
  const color = new Color();
  const hsl = { h: 0, s: 0, l: 0 };
  let total = 0;
  for (const part of parts) {
    if (!part) continue;
    const { array } = part.getAttribute('position');
    const colors = part.getAttribute('color');
    const faces = part.index?.array ?? [];
    for (let face = 0; face < faces.length; face += 3) {
      const a = faces[face] * 3,
        b = faces[face + 1] * 3,
        c = faces[face + 2] * 3;
      const [ux, uy, uz] = [0, 1, 2].map((axis) => array[b + axis] - array[a + axis]);
      const [vx, vy, vz] = [0, 1, 2].map((axis) => array[c + axis] - array[a + axis]);
      const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      color.fromBufferAttribute(colors, faces[face]).getHSL(hsl, SRGBColorSpace);
      const vivid = hsl.s * (1 - Math.abs(2 * hsl.l - 1));
      // Raiz: um azul-marinho grande pesa mais que um detalhe vermelho vivo.
      if (vivid > 0.08) bins[Math.floor(hsl.h * BINS) % BINS] += area * Math.sqrt(vivid);
      total += area;
    }
  }
  if (bins.reduce((sum, value) => sum + value, 0) < total * 0.2) return null;
  const around = bins.map((_, bin) =>
    [-2, -1, 0, 1, 2].reduce(
      (sum, step) => sum + bins[(bin + step + BINS) % BINS] * (3 - Math.abs(step)),
      0,
    ),
  );
  return (around.indexOf(Math.max(...around)) + 0.5) * (360 / BINS);
}
