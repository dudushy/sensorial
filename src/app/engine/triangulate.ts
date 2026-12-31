import type { Vector2 } from './math';

const cross = (a: Vector2, b: Vector2, c: Vector2): number =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** Duas vezes a área: positiva quando os pontos giram no sentido anti-horário. */
export const signedArea = (points: Vector2[]): number =>
  points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0);

/** Se os segmentos se cruzam de verdade: encostar a ponta não conta. */
function crosses(a: Vector2, b: Vector2, c: Vector2, d: Vector2): boolean {
  const [d1, d2] = [cross(a, b, c), cross(a, b, d)];
  const [d3, d4] = [cross(c, d, a), cross(c, d, b)];
  return d1 * d2 < 0 && d3 * d4 < 0;
}

const inside = (point: Vector2, a: Vector2, b: Vector2, c: Vector2): boolean =>
  cross(a, b, point) >= 0 && cross(b, c, point) >= 0 && cross(c, a, point) >= 0;

const same = (a: Vector2, b: Vector2): boolean => a.x === b.x && a.y === b.y;

/**
 * Corta um contorno com buracos em triângulos. `points` tem o contorno, anti-horário, seguido
 * dos buracos, horários; `rings` diz onde cada um começa. Devolve trios de posições em `points`,
 * todos no sentido anti-horário.
 */
export function triangulate(points: Vector2[], rings: number[]): number[] {
  const bounds = [...rings, points.length];
  let ring = Array.from({ length: bounds[1] }, (_, index) => index);
  const holes = rings.slice(1).map((start, index) => {
    const indices = Array.from({ length: bounds[index + 2] - start }, (_, at) => start + at);
    const right = indices.reduce((best, at) => (points[at].x > points[best].x ? at : best));
    return { indices, right };
  });
  // Os buracos mais à direita primeiro: a ponte de um não atravessa o outro.
  holes.sort((one, other) => points[other.right].x - points[one.right].x);
  const edges: [number, number][] = [];
  bounds.slice(0, -1).forEach((start, index) => {
    const end = bounds[index + 1];
    for (let at = start; at < end; at++) edges.push([at, at + 1 < end ? at + 1 : start]);
  });

  for (const { indices, right } of holes) {
    const from = points[right];
    // Liga o buraco ao ponto do contorno mais perto que ele enxerga.
    let [best, distance] = [-1, Infinity];
    ring.forEach((vertex, place) => {
      const to = points[vertex];
      const away = (to.x - from.x) ** 2 + (to.y - from.y) ** 2;
      if (away >= distance) return;
      if (edges.some(([a, b]) => crosses(from, to, points[a], points[b]))) return;
      [best, distance] = [place, away];
    });
    if (best < 0) best = 0;
    const start = indices.indexOf(right);
    const around = [...indices.slice(start), ...indices.slice(0, start), right];
    ring = [...ring.slice(0, best + 1), ...around, ...ring.slice(best)];
  }

  const triangles: number[] = [];
  while (ring.length > 3) {
    let ear = -1;
    let flattest = Infinity;
    let fallback = 0;
    for (let place = 0; place < ring.length; place++) {
      const before = points[ring[(place + ring.length - 1) % ring.length]];
      const tip = points[ring[place]];
      const after = points[ring[(place + 1) % ring.length]];
      const area = cross(before, tip, after);
      if (Math.abs(area) < flattest) [flattest, fallback] = [Math.abs(area), place];
      if (area <= 0) continue;
      const blocked = ring.some((vertex) => {
        const point = points[vertex];
        if (same(point, before) || same(point, tip) || same(point, after)) return false;
        return inside(point, before, tip, after);
      });
      if (!blocked) {
        ear = place;
        break;
      }
    }
    // Sem orelha, por erro de arredondamento: tira o canto mais achatado e segue.
    const place = ear < 0 ? fallback : ear;
    const [a, b, c] = [
      ring[(place + ring.length - 1) % ring.length],
      ring[place],
      ring[(place + 1) % ring.length],
    ];
    if (ear >= 0 || cross(points[a], points[b], points[c]) > 0) triangles.push(a, b, c);
    ring.splice(place, 1);
  }
  if (ring.length === 3 && cross(points[ring[0]], points[ring[1]], points[ring[2]]) > 0) {
    triangles.push(ring[0], ring[1], ring[2]);
  }
  return triangles;
}
