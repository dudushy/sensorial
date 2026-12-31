import { BufferGeometry, Vector3 } from '../engine';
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
        const a = faces[face],
          b = faces[face + 1],
          c = faces[face + 2];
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

/** Distância entre as sondas que atravessam o personagem, e a folga em que duas peças se tocam. */
const PROBE = { step: 1.6, slack: 1.2, shift: 0.37 };

/** Onde estão as peças que não encostam em nada ligado ao corpo: aparecem soltas no ar. */
export function loosePieces(parts: BufferGeometry[], slack = PROBE.slack): string[] {
  const points: number[] = [];
  const corners: number[] = [];
  const welded = new Map<string, number>();
  for (const part of parts) {
    const { array, count } = part.getAttribute('position');
    const ids: number[] = [];
    for (let index = 0; index < count; index++) {
      const point = [0, 1, 2].map((axis) => array[index * 3 + axis]);
      const key = point.map((value) => Math.round(value * 50)).join();
      let id = welded.get(key);
      if (id === undefined) {
        welded.set(key, (id = points.length / 3));
        points.push(...point);
      }
      ids.push(id);
    }
    for (const index of part.index?.array ?? []) corners.push(ids[index]);
  }
  const parent = Array.from({ length: points.length / 3 }, (_, index) => index);
  const find = (index: number): number => {
    while (parent[index] !== index) index = parent[index] = parent[parent[index]];
    return index;
  };
  const unite = (a: number, b: number) => (parent[find(a)] = find(b));
  for (let at = 0; at < corners.length; at += 3) {
    unite(corners[at], corners[at + 1]);
    unite(corners[at], corners[at + 2]);
  }
  const shells = parent.map((_, index) => find(index));

  // Cada sonda anota onde entra e sai de cada casca: cascas com trechos em comum se tocam.
  const { step, shift } = PROBE;
  const cell = (value: number) => value / step - shift;
  for (const [u, v, w] of [
    [0, 1, 2],
    [2, 0, 1],
    [1, 2, 0],
  ]) {
    const probes = new Map<number, Map<number, number[]>>();
    for (let at = 0; at < corners.length; at += 3) {
      const a = corners[at] * 3,
        b = corners[at + 1] * 3,
        c = corners[at + 2] * 3;
      const startU = points[a + u],
        startV = points[a + v];
      const bu = points[b + u] - startU,
        bv = points[b + v] - startV;
      const cu = points[c + u] - startU,
        cv = points[c + v] - startV;
      const area = bu * cv - cu * bv;
      if (Math.abs(area) < 1e-9) continue;
      const lastU = Math.floor(cell(startU + Math.max(0, bu, cu)));
      const lastV = Math.floor(cell(startV + Math.max(0, bv, cv)));
      for (let i = Math.ceil(cell(startU + Math.min(0, bu, cu))); i <= lastU; i++) {
        for (let j = Math.ceil(cell(startV + Math.min(0, bv, cv))); j <= lastV; j++) {
          const pu = (i + shift) * step - startU,
            pv = (j + shift) * step - startV;
          const toB = (pu * cv - cu * pv) / area;
          const toC = (bu * pv - pu * bv) / area;
          if (toB < 0 || toC < 0 || toB + toC > 1) continue;
          const depth = points[a + w] * (1 - toB - toC) + points[b + w] * toB + points[c + w] * toC;
          const key = (i + 500) * 1000 + j + 500;
          const probe = probes.get(key) ?? new Map<number, number[]>();
          probes.set(key, probe);
          const shell = shells[corners[at]];
          probe.set(shell, [...(probe.get(shell) ?? []), depth]);
        }
      }
    }
    for (const probe of probes.values()) {
      const ranges = [...probe].flatMap(([shell, depths]) => {
        depths.sort((x, y) => x - y);
        return depths.flatMap((from, at) =>
          at % 2 ? [] : [{ shell, from, to: depths[at + 1] ?? from }],
        );
      });
      ranges.sort((x, y) => x.from - y.from);
      let farthest = { shell: -1, to: -Infinity };
      for (const range of ranges) {
        if (range.from <= farthest.to + slack) unite(range.shell, farthest.shell);
        if (range.to > farthest.to) farthest = range;
      }
    }
  }

  const groups = new Map<number, number[]>();
  parent.forEach((_, index) => {
    const root = find(index);
    groups.get(root)?.push(index) ?? groups.set(root, [index]);
  });
  return [...groups.values()]
    .sort((x, y) => y.length - x.length)
    .slice(1)
    .map((group) =>
      [0, 1, 2]
        .map((axis) =>
          Math.round(
            group.reduce((sum, index) => sum + points[index * 3 + axis], 0) / group.length,
          ),
        )
        .join(', '),
    );
}
