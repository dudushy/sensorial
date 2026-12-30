import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Shape,
  SphereGeometry,
  SplineCurve,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Peças para montar os personagens. Todas as malhas são indexadas, sem textura e com a cor
 * nos vértices, para poderem ser unidas em uma só (uma chamada de desenho por parte).
 */
export type Point = [number, number, number];
export type Paint = string | ((position: Vector3, direction: Vector3) => Color);

let detailLevel = 1;

/** Fração do detalhe das próximas malhas: aparelho fraco desenha com menos triângulos. */
export function setDetail(level: number): void {
  detailLevel = level;
}

export const detailOf = (): number => detailLevel;

const lod = (count: number, least: number): number =>
  Math.min(
    Math.ceil(count * Math.max(1, detailLevel)),
    Math.max(least, Math.round(count * detailLevel)),
  );

/** Passagem suave de 0 a 1 entre dois limites. */
export const step = (from: number, to: number, value: number): number => {
  const ratio = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return ratio * ratio * (3 - 2 * ratio);
};

export const mix = (from: string, to: string, ratio: number): Color =>
  new Color(from).lerp(new Color(to), Math.min(1, Math.max(0, ratio)));

export function finish(
  geometry: BufferGeometry,
  paint: Paint,
  directions?: Vector3[],
): BufferGeometry {
  geometry.deleteAttribute('uv');
  const result = geometry.index ? geometry : mergeVertices(geometry);
  const position = result.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const point = new Vector3();
  const flat = typeof paint === 'string' ? new Color(paint) : null;
  for (let index = 0; index < position.count; index++) {
    point.fromBufferAttribute(position, index);
    const color =
      flat ?? (paint as Exclude<Paint, string>)(point, directions?.[index] ?? point.clone());
    color.toArray(colors, index * 3);
  }
  result.setAttribute('color', new BufferAttribute(colors, 3));
  return result;
}

/** Esferas de base por nível de detalhe, com vértices sem emenda visível. */
const spheres = new Map<number, BufferGeometry>();

function unitSphere(detail: number): BufferGeometry {
  let sphere = spheres.get(detail);
  if (!sphere) {
    const source = new IcosahedronGeometry(1, detail);
    source.deleteAttribute('uv');
    source.deleteAttribute('normal');
    sphere = mergeVertices(source);
    spheres.set(detail, sphere);
  }
  return sphere;
}

/** Esfera modelada como argila: `shape` leva cada direção até a superfície. */
export function blob(
  shape: (direction: Vector3) => Point,
  paint: Paint,
  detail = 18,
): BufferGeometry {
  const geometry = unitSphere(lod(detail, 7)).clone();
  const position = geometry.getAttribute('position');
  const directions: Vector3[] = [];
  for (let index = 0; index < position.count; index++) {
    const direction = new Vector3().fromBufferAttribute(position, index);
    directions.push(direction);
    position.setXYZ(index, ...shape(direction));
  }
  geometry.computeVertexNormals();
  return finish(geometry, paint, directions);
}

export function ball(
  center: Point,
  radius: number | Point,
  paint: Paint,
  segments = 22,
): BufferGeometry {
  const scale: Point = typeof radius === 'number' ? [radius, radius, radius] : radius;
  const geometry = new SphereGeometry(1, lod(segments, 6), lod(Math.round(segments * 0.72), 4));
  geometry.scale(...scale);
  geometry.translate(...center);
  return finish(geometry, paint);
}

export function tube(points: Point[], radius: number, paint: Paint, segments = 14): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
  const geometry = new TubeGeometry(curve, lod(segments, 3), radius, lod(10, 5), false);
  // Na malha mais leve, as pontas ficam abertas: são finas demais para notar.
  if (detailLevel < 0.5) return finish(geometry, paint);
  // Pontas arredondadas.
  return join(
    finish(geometry, paint),
    ball(points[0], radius, paint, 10),
    ball(points[points.length - 1], radius, paint, 10),
  );
}

const { exp } = Math;
const VEIN = new Color('#f2ffc9');

/** Folha gordinha saindo de um ponto: `around` gira em volta do eixo vertical, `up` levanta. */
export function leaf(
  base: Point,
  around: number,
  up: number,
  length: number,
  paint: Paint = (position) => mix('#1f9a3c', '#8be04e', (position.y - base[1]) / length + 0.45),
): BufferGeometry {
  const geometry = new SphereGeometry(1, lod(24, 10), lod(12, 6));
  geometry.scale(length / 2, length * 0.07, length * 0.21);
  geometry.translate(length / 2, 0, 0);
  const position = geometry.getAttribute('position');
  const veins: number[] = [];
  for (let index = 0; index < position.count; index++) {
    const along = position.getX(index) / length;
    // Nervura clara no meio da folha.
    veins.push(exp(-((position.getZ(index) / (length * 0.035)) ** 2)));
    // Curva para baixo na ponta e vinco no meio.
    const fold = Math.abs(position.getZ(index)) * 0.35;
    position.setY(index, position.getY(index) + fold - along * along * length * 0.18);
  }
  geometry.computeVertexNormals();
  geometry.rotateZ(up);
  geometry.rotateY(around);
  geometry.translate(...base);
  let vertex = 0;
  return finish(geometry, (point, direction) => {
    const color = typeof paint === 'string' ? new Color(paint) : paint(point, direction);
    return color.lerp(VEIN, veins[vertex++] * 0.45);
  });
}

/** Cone achatado apontando para `direction`: escamas, coroas e chapéus. */
export function spike(
  base: Point,
  direction: Point,
  length: number,
  width: number,
  thickness: number,
  paint: (along: number) => Color,
): BufferGeometry {
  const geometry = new ConeGeometry(1, 1, lod(14, 6), lod(6, 2));
  geometry.translate(0, 0.5, 0);
  const along = new Float32Array(geometry.getAttribute('position').count);
  along.forEach((_, index) => (along[index] = geometry.getAttribute('position').getY(index)));
  geometry.scale(width, length, thickness);
  const axis = new Vector3(...direction).normalize();
  const target = new Vector3(...base).add(axis);
  geometry.rotateX(Math.PI / 2);
  geometry.lookAt(axis);
  geometry.translate(target.x - axis.x, target.y - axis.y, target.z - axis.z);
  let index = 0;
  return finish(geometry, () => paint(along[index++]));
}

/** Forma plana com volume e bordas arredondadas, centrada em z = 0. */
export function slab(
  shape: Shape,
  depth: number,
  paint: Paint,
  bevel = 3,
  curve = lod(28, 8),
): BufferGeometry {
  const geometry = new ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: lod(4, 1),
    curveSegments: curve,
  });
  geometry.translate(0, 0, bevel - depth / 2);
  return finish(geometry, paint);
}

/** Peça torneada em volta do eixo vertical. `profile` tem raio e altura, de baixo para cima. */
export function lathe(
  profile: [radius: number, y: number][],
  paint: Paint,
  { smooth = true, sides = 40 } = {},
): BufferGeometry {
  const points = profile.map(([radius, y]) => new Vector2(radius, y));
  const outline = smooth
    ? new SplineCurve(points)
        .getPoints(lod(points.length * 5, points.length * 2))
        .map(({ x, y }) => new Vector2(Math.max(0, x), y))
    : points;
  return finish(new LatheGeometry(outline, lod(sides, 14)), paint);
}

/** Argola de frente para a tela. */
export const torus = (radius: number, thickness: number, paint: Paint, flat = 1): BufferGeometry =>
  finish(new TorusGeometry(radius, thickness, lod(16, 6), lod(44, 16)).scale(1, 1, flat), paint);

/** Disco grosso de frente para a tela. */
export function disc(radius: number, depth: number, paint: Paint, bevel = 4): BufferGeometry {
  const shape = new Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  return slab(shape, depth, paint, bevel);
}

/** Caixa de cantos arredondados, centrada na origem. */
export function box(
  [width, height, depth]: Point,
  paint: Paint,
  round = Math.min(width, height, depth) * 0.2,
): BufferGeometry {
  const [x, y] = [width / 2 - round, height / 2 - round];
  const shape = new Shape();
  shape.absarc(x, -y, round, -Math.PI / 2, 0, false);
  shape.absarc(x, y, round, 0, Math.PI / 2, false);
  shape.absarc(-x, y, round, Math.PI / 2, Math.PI, false);
  shape.absarc(-x, -y, round, Math.PI, Math.PI * 1.5, false);
  shape.closePath();
  // Cada canto é só um quarto de volta: poucos lados bastam.
  return slab(shape, depth, paint, Math.min(round * 0.9, depth * 0.45), lod(round > 5 ? 9 : 5, 2));
}

export function join(...parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('Peças incompatíveis: todas precisam dos mesmos atributos.');
  return merged;
}

/** Pontos espalhados por igual em uma esfera. */
export function spread(count: number): Vector3[] {
  return Array.from({ length: count }, (_, index) => {
    const y = 1 - ((index + 0.5) / count) * 2;
    const radius = Math.sqrt(1 - y * y);
    const angle = index * Math.PI * (3 - Math.sqrt(5));
    return new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
  });
}

export interface Region {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
}

/**
 * Frente do personagem vista como relevo: a maior profundidade `z` em cada ponto da região.
 * Serve para colar o rosto e os enfeites na superfície.
 */
export function frontRelief(
  geometry: BufferGeometry,
  region: Region,
  cells: number,
  /** O que devolver onde não há malha. Sem isto, a menor profundidade da região. */
  miss?: number,
): (column: number, row: number) => number {
  const heights = new Float32Array((cells + 1) ** 2).fill(-Infinity);
  const position = geometry.getAttribute('position');
  const index = geometry.index;
  if (!index) throw new Error('A malha precisa ser indexada.');

  const toColumn = (x: number) => ((x - region.x) / region.halfWidth + 1) * 0.5 * cells;
  const toRow = (y: number) => ((y - region.y) / region.halfHeight + 1) * 0.5 * cells;
  for (let face = 0; face < index.count; face += 3) {
    const [a, b, c] = [index.getX(face), index.getX(face + 1), index.getX(face + 2)];
    const [ax, bx, cx] = [a, b, c].map((vertex) => toColumn(position.getX(vertex)));
    const [ay, by, cy] = [a, b, c].map((vertex) => toRow(position.getY(vertex)));
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    // Só triângulos virados para a frente.
    if (area <= 1e-9) continue;
    const [az, bz, cz] = [position.getZ(a), position.getZ(b), position.getZ(c)];

    const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
    const right = Math.min(cells, Math.floor(Math.max(ax, bx, cx)));
    const bottom = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
    const top = Math.min(cells, Math.floor(Math.max(ay, by, cy)));
    for (let row = bottom; row <= top; row++) {
      for (let column = left; column <= right; column++) {
        const weightB = ((column - ax) * (cy - ay) - (cx - ax) * (row - ay)) / area;
        const weightC = ((bx - ax) * (row - ay) - (column - ax) * (by - ay)) / area;
        if (weightB < -1e-6 || weightC < -1e-6 || weightB + weightC > 1 + 1e-6) continue;
        const z = az + (bz - az) * weightB + (cz - az) * weightC;
        const cell = row * (cells + 1) + column;
        if (z > heights[cell]) heights[cell] = z;
      }
    }
  }
  const lowest = heights.reduce((low, z) => (z > -Infinity ? Math.min(low, z) : low), Infinity);
  return (column, row) => {
    const z = heights[row * (cells + 1) + column];
    return z > -Infinity ? z : miss !== undefined ? miss : Number.isFinite(lowest) ? lowest : 0;
  };
}
