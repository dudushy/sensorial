import { BufferGeometry, Vector3 } from '../engine';
import { detailOf, spread } from './geometry';

/** Células do mapa de alturas usado em cada direção. */
const GRID = 44;
/** Quanto a oclusão escurece a cor, no máximo; 0 desliga. */
let strength = 0.72;

export function setOcclusion(level: number): void {
  strength = level;
}

/** Com o que uma malha é feita: se mudar, ela precisa ser refeita. */
export const finishOf = (): string => `${detailOf()} ${strength}`;

/** Malha leve pede menos direções: a conta é feita com o show no ar. */
export const occlusionDirections = (): number => Math.round(48 * detailOf());

/**
 * Oclusão de ambiente gravada na cor dos vértices: frestas e encontros entre peças ficam
 * mais escuros. É calculada uma vez por malha, então não custa nada por quadro.
 *
 * Para cada direção do céu, um mapa de alturas guarda o ponto mais alto de cada célula;
 * quem fica abaixo dele não enxerga o céu naquela direção.
 */
export function bakeOcclusion(geometries: BufferGeometry[], directions = 48): void {
  for (const _ of occlusionSteps(geometries, directions));
}

/** O mesmo cálculo com pausas, para ser dividido entre vários quadros. */
export function* occlusionSteps(
  geometries: BufferGeometry[],
  directions = 48,
): Generator<void, void> {
  if (!strength) return;
  const parts = geometries.map((geometry) => ({
    points: geometry.getAttribute('position').array,
    normals: geometry.getAttribute('normal').array,
    colors: geometry.getAttribute('color'),
    count: geometry.getAttribute('position').count,
  }));
  let radius = 0;
  for (const { points } of parts) {
    for (let index = 0; index < points.length; index += 3) {
      radius = Math.max(radius, Math.hypot(points[index], points[index + 1], points[index + 2]));
    }
  }
  const cell = (radius * 2.02) / GRID;
  const reach = radius * 0.55;
  const open = parts.map(({ count }) => new Float32Array(count));
  const total = parts.map(({ count }) => new Float32Array(count));
  const heights = new Float32Array(GRID * GRID);
  const right = new Vector3();
  const up = new Vector3();

  let done = 0;
  for (const sky of spread(directions)) {
    if (++done % 4 === 0) yield;
    right.set(Math.abs(sky.y) < 0.9 ? 0 : 1, Math.abs(sky.y) < 0.9 ? 1 : 0, 0);
    right.cross(sky).normalize();
    up.crossVectors(sky, right);
    const cellOf = (x: number, y: number, z: number) => {
      const column = Math.floor((x * right.x + y * right.y + z * right.z) / cell + GRID / 2);
      const row = Math.floor((x * up.x + y * up.y + z * up.z) / cell + GRID / 2);
      return row * GRID + column;
    };

    heights.fill(-Infinity);
    for (const { points } of parts) {
      for (let index = 0; index < points.length; index += 3) {
        const x = points[index],
          y = points[index + 1],
          z = points[index + 2];
        const at = cellOf(x, y, z);
        heights[at] = Math.max(heights[at], x * sky.x + y * sky.y + z * sky.z);
      }
    }
    parts.forEach(({ points, normals }, part) => {
      for (let index = 0; index < points.length; index += 3) {
        const facing =
          normals[index] * sky.x + normals[index + 1] * sky.y + normals[index + 2] * sky.z;
        if (facing <= 0.05) continue;
        const x = points[index],
          y = points[index + 1],
          z = points[index + 2];
        const height = x * sky.x + y * sky.y + z * sky.z;
        // A própria inclinação da superfície dentro da célula não conta como obstáculo.
        const above = heights[cellOf(x, y, z)] - height - (cell * 1.5) / Math.max(facing, 0.25);
        const blocked = above > 0 ? 1 / (1 + (above / reach) ** 2) : 0;
        open[part][index / 3] += facing * (1 - blocked);
        total[part][index / 3] += facing;
      }
    });
  }

  parts.forEach(({ colors, count }, part) => {
    for (let index = 0; index < count; index++) {
      const visible = total[part][index] ? open[part][index] / total[part][index] : 1;
      const light = 1 - strength * (1 - visible);
      colors.setXYZ(
        index,
        colors.getX(index) * light,
        colors.getY(index) * light,
        colors.getZ(index) * light,
      );
    }
    colors.needsUpdate = true;
  });
}
