import { BufferGeometry, Vector3 } from 'three';
import { spread } from './geometry';

const GRID = 72;

/**
 * Fração da silhueta em que se vê o lado de dentro da malha, olhando de várias direções. A placa
 * de vídeo não desenha esse lado: ali apareceria um buraco. Zero é uma malha sem vãos.
 */
export function hollowness(parts: BufferGeometry[], views = 26): number {
  let radius = 0;
  for (const part of parts) {
    const { array } = part.getAttribute('position');
    for (let index = 0; index < array.length; index += 3) {
      radius = Math.max(radius, Math.hypot(array[index], array[index + 1], array[index + 2]));
    }
  }
  const scale = GRID / (radius * 2.02);
  const depths = new Float32Array(GRID * GRID);
  const inside = new Uint8Array(GRID * GRID);
  const right = new Vector3();
  const up = new Vector3();
  let worst = 0;
  for (const view of spread(views)) {
    right.set(Math.abs(view.y) < 0.9 ? 0 : 1, Math.abs(view.y) < 0.9 ? 1 : 0, 0);
    right.cross(view).normalize();
    up.crossVectors(view, right);
    depths.fill(-Infinity);
    inside.fill(0);
    for (const part of parts) {
      const { array, count } = part.getAttribute('position');
      const [xs, ys, zs] = [right, up, view].map((axis, which) => {
        const values = new Float32Array(count);
        for (let index = 0; index < count; index++) {
          const at = index * 3;
          const along = array[at] * axis.x + array[at + 1] * axis.y + array[at + 2] * axis.z;
          values[index] = which < 2 ? along * scale + GRID / 2 : along;
        }
        return values;
      });
      const faces = part.index?.array ?? [];
      for (let face = 0; face < faces.length; face += 3) {
        const [a, b, c] = [faces[face], faces[face + 1], faces[face + 2]];
        const area = (xs[b] - xs[a]) * (ys[c] - ys[a]) - (xs[c] - xs[a]) * (ys[b] - ys[a]);
        if (Math.abs(area) < 1e-6) continue;
        const left = Math.max(0, Math.ceil(Math.min(xs[a], xs[b], xs[c])));
        const end = Math.min(GRID - 1, Math.floor(Math.max(xs[a], xs[b], xs[c])));
        const bottom = Math.max(0, Math.ceil(Math.min(ys[a], ys[b], ys[c])));
        const top = Math.min(GRID - 1, Math.floor(Math.max(ys[a], ys[b], ys[c])));
        for (let y = bottom; y <= top; y++) {
          for (let x = left; x <= end; x++) {
            const toB = ((x - xs[a]) * (ys[c] - ys[a]) - (xs[c] - xs[a]) * (y - ys[a])) / area;
            const toC = ((xs[b] - xs[a]) * (y - ys[a]) - (x - xs[a]) * (ys[b] - ys[a])) / area;
            if (toB < 0 || toC < 0 || toB + toC > 1) continue;
            const depth = zs[a] + (zs[b] - zs[a]) * toB + (zs[c] - zs[a]) * toC;
            const cell = y * GRID + x;
            // Na borda, frente e costas se encontram: só conta o que está claramente à frente.
            const nearer = area > 0 ? depth > depths[cell] - 0.3 : depth > depths[cell] + 0.3;
            if (!nearer) continue;
            depths[cell] = Math.max(depth, depths[cell]);
            inside[cell] = area > 0 ? 0 : 1;
          }
        }
      }
    }
    let seen = 0;
    let hollow = 0;
    for (let cell = 0; cell < depths.length; cell++) {
      if (depths[cell] === -Infinity) continue;
      seen++;
      hollow += inside[cell];
    }
    worst = Math.max(worst, hollow / seen);
  }
  return worst;
}
