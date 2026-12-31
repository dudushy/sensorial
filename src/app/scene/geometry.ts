import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  LatheGeometry,
  Shape,
  SphereGeometry,
  SplineCurve,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from '../engine';
import { mergeGeometries, mergeVertices } from '../engine';
import { matchLimbs, rig } from './limbs';
import { SURFACES, Surface } from './surfaces';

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

export const lod = (count: number, least: number): number =>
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

/** Peça sem material próprio: usa o do personagem. */
const NO_MATTER = -1;

const paints = (surface: Surface, ...colors: string[]): [string, Surface][] =>
  colors.map((color) => [color, surface]);

/** Tintas de uso único, que já dizem do que a peça é feita. As outras usam `made`. */
const PAINT_MATTER = new Map<string, Surface>([
  ...paints('stem', '#9a6238', '#5a3517'),
  ...paints('husk', '#38200f'),
  // Sementes, gergelim e cereja.
  ...paints('wax', '#3d0d1e', '#2b1d33', '#2a2220', '#1f2b0c', '#6b3a1c', '#5a3418'),
  ...paints('wax', '#ffd95a', '#fff1c9', '#e01f3d'),
  // Aço, ouro, latão e alumínio.
  ...paints('metal', '#dfe6f2', '#d9dde6', '#8a94a8', '#5a6275'),
  ...paints('metal', '#ffc63d', '#ffc93c', '#f0b429', '#ffe58a', '#b8740f', '#d98f12'),
  // Massas assadas e fritas.
  ...paints('crust', '#d99243', '#c47d35', '#d9964c', '#ffd257', '#f5b93a', '#e8a838', '#c98237'),
  ...paints('crumb', '#fff6d9', '#fffdf2', '#ffe08a', '#fff0cf'),
  ...paints('meat', '#c8322b', '#6b3a1f', '#c8472f', '#8a4a26'),
  ...paints('leaf', '#6cc644', '#5fae3a', '#4fae3a', '#1d3b2f'),
  ...paints('flesh', '#e8412f'),
  ...paints('chocolate', '#3a1d10', '#4a2512', '#5c2f18', '#7a4224', '#3a1a0c'),
  ...paints('wood', '#e6bd80', '#5c3018', '#7a4222', '#7a3f1a', '#a8622a'),
  // Queijo, manteiga, cobertura e arroz.
  ...paints('cream', '#ffd766', '#ffc42e', '#e09a1c', '#ff8fb8', '#fff6e8', '#fff0a0', '#fffdf6'),
  // Borracha, gomos de bola e pele de tambor.
  ...paints('leather', '#2f3340', '#2a2d3a', '#3a2016', '#fff6e0', '#fff0d0'),
]);

/** Diz do que a peça é feita. Só aparece no nível que usa mapas de textura. */
export function made(
  surface: Surface,
  geometry: BufferGeometry,
  /** Sem isto, a peça toda. */
  where: (position: Vector3) => boolean = () => true,
): BufferGeometry {
  const position = geometry.getAttribute('position');
  const matter = geometry.getAttribute('matter');
  const point = new Vector3();
  for (let index = 0; index < position.count; index++) {
    if (where(point.fromBufferAttribute(position, index))) {
      matter.setX(index, SURFACES.indexOf(surface));
    }
  }
  return geometry;
}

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
  const surface = typeof paint === 'string' ? PAINT_MATTER.get(paint) : undefined;
  const matter = surface ? SURFACES.indexOf(surface) : NO_MATTER;
  result.setAttribute(
    'matter',
    new BufferAttribute(new Float32Array(position.count).fill(matter), 1),
  );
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
  const geometry = unitSphere(lod(detail, detail < 18 ? 4 : 7)).clone();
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

/** Tubo que segue os pontos, sempre fechado: as pontas são meias esferas emendadas nele. */
export function tube(points: Point[], radius: number, paint: Paint, segments = 14): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
  const along = lod(segments, 3),
    sides = lod(10, 5);
  const geometry = new TubeGeometry(curve, along, radius, sides, false);
  const position = geometry.getAttribute('position');
  const positions = Array.from(position.array);
  const normals = Array.from(geometry.getAttribute('normal').array);
  const indices = Array.from(geometry.index?.array ?? []);
  const rings = detailLevel < 0.5 ? 1 : 3;
  const spoke = new Vector3(),
    tip = new Vector3();

  for (const end of [0, 1]) {
    const center = curve.getPointAt(end);
    const outward = curve.getTangentAt(end).multiplyScalar(end ? 1 : -1);
    const edge = end * along * (sides + 1);
    let previous = edge;
    for (let ring = 1; ring <= rings; ring++) {
      const angle = (ring / rings) * (Math.PI / 2);
      const start = positions.length / 3;
      for (let side = 0; side <= sides; side++) {
        spoke
          .fromBufferAttribute(position, edge + side)
          .sub(center)
          .divideScalar(radius);
        tip.copy(spoke).multiplyScalar(Math.cos(angle)).addScaledVector(outward, Math.sin(angle));
        normals.push(tip.x, tip.y, tip.z);
        tip.multiplyScalar(radius).add(center);
        positions.push(tip.x, tip.y, tip.z);
      }
      for (let side = 0; side < sides; side++) {
        const a = previous + side,
          b = previous + side + 1,
          c = start + side,
          d = start + side + 1;
        // Na última volta, todos os pontos são a ponta: um triângulo por lado basta.
        const faces = ring < rings ? [a, c, b, b, c, d] : [a, c, b];
        indices.push(...(end ? faces : faces.reverse()));
      }
      previous = start;
    }
  }
  const closed = new BufferGeometry();
  closed.setAttribute('position', new Float32BufferAttribute(positions, 3));
  closed.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  closed.setIndex(indices);
  return finish(closed, paint);
}

const { exp } = Math;
const VEIN = new Color('#f2ffc9');

/** Folha gordinha saindo de um ponto: `around` gira em volta do eixo vertical, `up` levanta. */
export function leaf(
  base: Point,
  around: number,
  up: number,
  length: number,
  tint?: Paint,
): BufferGeometry {
  return rig(blade(base, around, up, length, tint), 'leaf', {
    at: base,
    axis: [Math.sin(around) * 0.1, 0, Math.cos(around) * 0.1],
    phase: around * 0.3,
    length,
  });
}

/** Folha que não se mexe: a que ainda vai ser posicionada ou que está deitada em outra peça. */
export function blade(
  base: Point,
  around: number,
  up: number,
  length: number,
  tint?: Paint,
): BufferGeometry {
  const paint: Paint =
    tint ?? ((position) => mix('#1f9a3c', '#8be04e', (position.y - base[1]) / length + 0.45));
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
  const blade = finish(geometry, (point, direction) => {
    const color = typeof paint === 'string' ? new Color(paint) : paint(point, direction);
    return color.lerp(VEIN, veins[vertex++] * 0.45);
  });
  return tint ? blade : made('leaf', blade);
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

/** Seis vezes o volume da malha: negativo quando ela está do avesso. */
function signedVolume(geometry: BufferGeometry): number {
  const { array } = geometry.getAttribute('position');
  const faces = geometry.index?.array ?? [];
  let volume = 0;
  for (let face = 0; face < faces.length; face += 3) {
    const a = faces[face] * 3,
      b = faces[face + 1] * 3,
      c = faces[face + 2] * 3;
    volume +=
      array[a] * (array[b + 1] * array[c + 2] - array[b + 2] * array[c + 1]) +
      array[a + 1] * (array[b + 2] * array[c] - array[b] * array[c + 2]) +
      array[a + 2] * (array[b] * array[c + 1] - array[b + 1] * array[c]);
  }
  return volume;
}

/** Vira a malha para fora. */
function flip(geometry: BufferGeometry): void {
  const faces = geometry.index?.array ?? [];
  for (let face = 0; face < faces.length; face += 3) {
    [faces[face], faces[face + 1]] = [faces[face + 1], faces[face]];
  }
  const normals = geometry.getAttribute('normal').array;
  for (let index = 0; index < normals.length; index++) normals[index] *= -1;
}

/**
 * Peça torneada em volta do eixo vertical. `profile` tem raio e altura, em qualquer sentido.
 * Boca e fundo abertos ganham tampa plana: nenhuma peça mostra o lado de dentro.
 */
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
  const around = lod(sides, 14);
  const parts = [new LatheGeometry(outline, around)];
  const first = outline[0],
    last = outline[outline.length - 1];
  // Perfil que volta ao começo é uma argola, já fechada.
  if (first.distanceTo(last) > 0.01) {
    for (const [rim, lid] of [
      [first, [new Vector2(0, first.y), first]],
      [last, [last, new Vector2(0, last.y)]],
    ] as const) {
      if (rim.x > 0.01) parts.push(new LatheGeometry([...lid], around));
    }
  }
  const solid = parts.length > 1 ? join(...parts) : parts[0];
  if (signedVolume(solid) < 0) flip(solid);
  return finish(solid, paint);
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
  const x = width / 2 - round,
    y = height / 2 - round;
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
  matchLimbs(parts);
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

  // Roda para cada apoio de enfeite, na malha inteira: lê os números direto, sem criar nada, e
  // larga cedo o triângulo que passa fora da região.
  const points = position.array;
  const order = index.array;
  const step = position.itemSize;
  const { x: middleX, y: middleY, halfWidth, halfHeight } = region;
  for (let face = 0; face < order.length; face += 3) {
    const a = order[face] * step,
      b = order[face + 1] * step,
      c = order[face + 2] * step;
    const ax = ((points[a] - middleX) / halfWidth + 1) * 0.5 * cells,
      bx = ((points[b] - middleX) / halfWidth + 1) * 0.5 * cells,
      cx = ((points[c] - middleX) / halfWidth + 1) * 0.5 * cells;
    const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
    const right = Math.min(cells, Math.floor(Math.max(ax, bx, cx)));
    if (left > right) continue;
    const ay = ((points[a + 1] - middleY) / halfHeight + 1) * 0.5 * cells,
      by = ((points[b + 1] - middleY) / halfHeight + 1) * 0.5 * cells,
      cy = ((points[c + 1] - middleY) / halfHeight + 1) * 0.5 * cells;
    const bottom = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
    const top = Math.min(cells, Math.floor(Math.max(ay, by, cy)));
    if (bottom > top) continue;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    // Só triângulos virados para a frente.
    if (area <= 1e-9) continue;
    const az = points[a + 2],
      bz = points[b + 2],
      cz = points[c + 2];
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
