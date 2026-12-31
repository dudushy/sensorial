import { Curve, Shape, framesOf } from './curves';
import { BufferGeometry, Float32BufferAttribute } from './geometry';
import { Vector2, Vector3 } from './math';
import { signedArea, triangulate } from './triangulate';

const TURN = Math.PI * 2;

function build(
  positions: number[],
  normals: number[] | null,
  uvs: number[] | null,
  indices: number[] | null,
): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  if (normals) geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  if (uvs) geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  if (indices) geometry.setIndex(indices);
  return geometry;
}

/** Empresta os dados de uma malha recém-montada. */
function adopt(target: BufferGeometry, source: BufferGeometry): void {
  Object.assign(target.attributes, source.attributes);
  target.index = source.index;
}

/** Retângulo de frente para a tela, centrado na origem. */
export class PlaneGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, columns = 1, rows = 1) {
    super();
    const [positions, normals, uvs, indices]: number[][] = [[], [], [], []];
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        positions.push((column / columns - 0.5) * width, (0.5 - row / rows) * height, 0);
        normals.push(0, 0, 1);
        uvs.push(column / columns, 1 - row / rows);
      }
    }
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const a = column + (columns + 1) * row;
        const b = column + (columns + 1) * (row + 1);
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    adopt(this, build(positions, normals, uvs, indices));
  }
}

/** Esfera de paralelos e meridianos, com os polos no eixo vertical. */
export class SphereGeometry extends BufferGeometry {
  constructor(radius = 1, around = 32, down = 16) {
    super();
    const [positions, normals, uvs, indices]: number[][] = [[], [], [], []];
    for (let row = 0; row <= down; row++) {
      const v = row / down;
      for (let column = 0; column <= around; column++) {
        const u = column / around;
        const x = -Math.cos(u * TURN) * Math.sin(v * Math.PI);
        const y = Math.cos(v * Math.PI);
        const z = Math.sin(u * TURN) * Math.sin(v * Math.PI);
        positions.push(x * radius, y * radius, z * radius);
        normals.push(x, y, z);
        uvs.push(u, 1 - v);
      }
    }
    for (let row = 0; row < down; row++) {
      for (let column = 0; column < around; column++) {
        const a = row * (around + 1) + column + 1;
        const b = row * (around + 1) + column;
        const c = (row + 1) * (around + 1) + column;
        const d = (row + 1) * (around + 1) + column + 1;
        // Nos polos, o quadrado vira um triângulo só.
        if (row !== 0) indices.push(a, b, d);
        if (row !== down - 1) indices.push(b, c, d);
      }
    }
    adopt(this, build(positions, normals, uvs, indices));
  }
}

const GOLDEN = (1 + Math.sqrt(5)) / 2;
const ICOSAHEDRON = {
  // prettier-ignore
  vertices: [
    -1, GOLDEN, 0, 1, GOLDEN, 0, -1, -GOLDEN, 0, 1, -GOLDEN, 0,
    0, -1, GOLDEN, 0, 1, GOLDEN, 0, -1, -GOLDEN, 0, 1, -GOLDEN,
    GOLDEN, 0, -1, GOLDEN, 0, 1, -GOLDEN, 0, -1, -GOLDEN, 0, 1,
  ],
  // prettier-ignore
  faces: [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
    1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
    4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ],
};

/** Esfera de triângulos quase iguais, sem polos. Sem índices: cada face tem os próprios vértices. */
export class IcosahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) {
    super();
    const { vertices, faces } = ICOSAHEDRON;
    const corner = (index: number) => new Vector3().fromArray(vertices, index * 3);
    const positions: number[] = [];
    const columns = detail + 1;
    for (let face = 0; face < faces.length; face += 3) {
      const a = corner(faces[face]),
        b = corner(faces[face + 1]),
        c = corner(faces[face + 2]);
      const grid: Vector3[][] = [];
      for (let column = 0; column <= columns; column++) {
        const left = a.clone().lerp(c, column / columns);
        const right = b.clone().lerp(c, column / columns);
        const rows = columns - column;
        grid.push(
          Array.from({ length: rows + 1 }, (_, row) =>
            row === 0 && column === columns ? left : left.clone().lerp(right, row / rows),
          ),
        );
      }
      for (let column = 0; column < columns; column++) {
        for (let row = 0; row < 2 * (columns - column) - 1; row++) {
          const k = Math.floor(row / 2);
          const triangle =
            row % 2 === 0
              ? [grid[column][k + 1], grid[column + 1][k], grid[column][k]]
              : [grid[column][k + 1], grid[column + 1][k + 1], grid[column + 1][k]];
          for (const point of triangle) {
            const { x, y, z } = point.clone().normalize().multiplyScalar(radius);
            positions.push(x, y, z);
          }
        }
      }
    }
    const normals = positions.map((value) => value / radius);
    adopt(this, build(positions, normals, null, null));
  }
}

/** Argola em volta do eixo z. */
export class TorusGeometry extends BufferGeometry {
  constructor(radius = 1, tube = 0.4, radial = 12, tubular = 48) {
    super();
    const [positions, normals, uvs, indices]: number[][] = [[], [], [], []];
    for (let j = 0; j <= radial; j++) {
      for (let i = 0; i <= tubular; i++) {
        const u = (i / tubular) * TURN;
        const v = (j / radial) * TURN;
        const reach = radius + tube * Math.cos(v);
        positions.push(reach * Math.cos(u), reach * Math.sin(u), tube * Math.sin(v));
        normals.push(Math.cos(v) * Math.cos(u), Math.cos(v) * Math.sin(u), Math.sin(v));
        // Voltas em torno do eixo e em torno do tubo, de 0 a 1.
        uvs.push(i / tubular, j / radial);
      }
    }
    for (let j = 1; j <= radial; j++) {
      for (let i = 1; i <= tubular; i++) {
        const a = (tubular + 1) * j + i - 1;
        const b = (tubular + 1) * (j - 1) + i - 1;
        const c = (tubular + 1) * (j - 1) + i;
        const d = (tubular + 1) * j + i;
        indices.push(a, b, d, b, c, d);
      }
    }
    adopt(this, build(positions, normals, uvs, indices));
  }
}

/** Cone de pé, com a ponta para cima e a base fechada. */
export class ConeGeometry extends BufferGeometry {
  constructor(radius = 1, height = 1, around = 32, rows = 1) {
    super();
    const [positions, normals, indices]: number[][] = [[], [], []];
    const slope = radius / height;
    const lean = Math.hypot(1, slope);
    for (let row = 0; row <= rows; row++) {
      const v = row / rows;
      for (let column = 0; column <= around; column++) {
        const angle = (column / around) * TURN;
        const sin = Math.sin(angle),
          cos = Math.cos(angle);
        positions.push(v * radius * sin, height / 2 - v * height, v * radius * cos);
        normals.push(sin / lean, slope / lean, cos / lean);
      }
    }
    for (let column = 0; column < around; column++) {
      for (let row = 0; row < rows; row++) {
        const a = row * (around + 1) + column;
        const b = (row + 1) * (around + 1) + column;
        // Na ponta, o quadrado vira um triângulo só.
        if (row !== 0) indices.push(a, b, a + 1);
        indices.push(b, b + 1, a + 1);
      }
    }
    const center = positions.length / 3;
    for (let column = 0; column < around; column++) {
      positions.push(0, -height / 2, 0);
      normals.push(0, -1, 0);
    }
    for (let column = 0; column <= around; column++) {
      const angle = (column / around) * TURN;
      positions.push(radius * Math.sin(angle), -height / 2, radius * Math.cos(angle));
      normals.push(0, -1, 0);
    }
    for (let column = 0; column < around; column++) {
      const edge = center + around + column;
      indices.push(edge + 1, edge, center + column);
    }
    adopt(this, build(positions, normals, null, indices));
  }
}

/** Perfil girado em volta do eixo vertical. */
export class LatheGeometry extends BufferGeometry {
  constructor(profile: Vector2[], segments = 12) {
    super();
    const [positions, normals, indices]: number[][] = [[], [], []];
    const count = profile.length;
    // Normal de cada ponto do perfil: a média dos dois trechos que se encontram nele.
    const slopes: Vector2[] = [];
    const previous = new Vector2();
    for (let index = 0; index < count; index++) {
      if (index === count - 1) {
        slopes.push(previous.clone().normalize());
        break;
      }
      const edge = new Vector2(
        profile[index + 1].y - profile[index].y,
        -(profile[index + 1].x - profile[index].x),
      );
      slopes.push(index ? edge.clone().add(previous).normalize() : edge.clone().normalize());
      previous.copy(edge);
    }
    for (let step = 0; step <= segments; step++) {
      const angle = (step / segments) * TURN;
      const sin = Math.sin(angle),
        cos = Math.cos(angle);
      for (let index = 0; index < count; index++) {
        positions.push(profile[index].x * sin, profile[index].y, profile[index].x * cos);
        normals.push(slopes[index].x * sin, slopes[index].y, slopes[index].x * cos);
      }
    }
    for (let step = 0; step < segments; step++) {
      for (let index = 0; index < count - 1; index++) {
        const a = index + step * count;
        const b = a + count;
        indices.push(a, b, a + 1, b + 1, a + 1, b);
      }
    }
    adopt(this, build(positions, normals, null, indices));
  }
}

/** Tubo aberto em volta de uma curva: `along + 1` anéis de `sides + 1` vértices. */
export class TubeGeometry extends BufferGeometry {
  constructor(path: Curve<Vector3>, along = 64, radius = 1, sides = 8, _closed = false) {
    super();
    const [positions, normals, indices]: number[][] = [[], [], []];
    const frames = framesOf(path, along);
    const normal = new Vector3();
    for (let step = 0; step <= along; step++) {
      const center = path.getPointAt(step / along);
      for (let side = 0; side <= sides; side++) {
        const angle = (side / sides) * TURN;
        normal
          .set(0, 0, 0)
          .addScaledVector(frames.normals[step], -Math.cos(angle))
          .addScaledVector(frames.binormals[step], Math.sin(angle))
          .normalize();
        normals.push(normal.x, normal.y, normal.z);
        positions.push(
          center.x + radius * normal.x,
          center.y + radius * normal.y,
          center.z + radius * normal.z,
        );
      }
    }
    for (let step = 1; step <= along; step++) {
      for (let side = 1; side <= sides; side++) {
        const a = (sides + 1) * (step - 1) + (side - 1);
        const b = (sides + 1) * step + (side - 1);
        const c = (sides + 1) * step + side;
        const d = (sides + 1) * (step - 1) + side;
        indices.push(a, b, d, b, c, d);
      }
    }
    adopt(this, build(positions, normals, null, indices));
  }
}

export interface ExtrudeOptions {
  depth?: number;
  bevelThickness?: number;
  bevelSize?: number;
  bevelOffset?: number;
  bevelSegments?: number;
  curveSegments?: number;
}

/** Tira o ponto final repetido e deixa o anel no sentido pedido. */
function ring(points: Vector2[], counterClockwise: boolean): Vector2[] {
  const clean = points.filter((point, index) => !index || !point.equals(points[index - 1]));
  if (clean.length > 2 && clean[clean.length - 1].equals(clean[0])) clean.pop();
  return signedArea(clean) > 0 === counterClockwise ? clean : clean.reverse();
}

/** Para onde cada canto anda quando a borda engorda: a bissetriz, com limite nos cantos vivos. */
function outwards(points: Vector2[]): Vector2[] {
  const normal = (from: Vector2, to: Vector2) =>
    new Vector2(to.y - from.y, -(to.x - from.x)).normalize();
  return points.map((point, index) => {
    const before = points[(index + points.length - 1) % points.length];
    const after = points[(index + 1) % points.length];
    const one = normal(before, point),
      other = normal(point, after);
    const stretch = 1 + one.dot(other);
    // Canto que dobra sobre si mesmo: anda só para o lado.
    if (stretch < 1e-6) return one;
    const miter = one.add(other).divideScalar(stretch);
    const length = miter.length();
    return length > Math.SQRT2 ? miter.multiplyScalar(Math.SQRT2 / length) : miter;
  });
}

/**
 * Forma plana com espessura ao longo de z, de 0 a `depth`, com as bordas chanfradas em arco.
 * Cada face tem os próprios vértices e a própria normal.
 */
export class ExtrudeGeometry extends BufferGeometry {
  constructor(shape: Shape, options: ExtrudeOptions = {}) {
    super();
    const {
      depth = 1,
      bevelThickness = 0.2,
      bevelSize = bevelThickness - 0.1,
      bevelOffset = 0,
      bevelSegments = 3,
      curveSegments = 12,
    } = options;
    const extracted = shape.extractPoints(curveSegments);
    const rings = [
      ring(extracted.shape, true),
      ...extracted.holes.map((hole) => ring(hole, false)),
    ];
    const starts: number[] = [];
    const points: Vector2[] = [];
    const moves: Vector2[] = [];
    for (const one of rings) {
      starts.push(points.length);
      points.push(...one);
      moves.push(...outwards(one));
    }
    const faces = triangulate(points, starts);

    // Fatias de trás para a frente: chanfro, parede reta e chanfro.
    const layers: { z: number; grow: number }[] = [];
    for (let step = 0; step < bevelSegments; step++) {
      const angle = ((step / bevelSegments) * Math.PI) / 2;
      layers.push({
        z: -bevelThickness * Math.cos(angle),
        grow: bevelSize * Math.sin(angle) + bevelOffset,
      });
    }
    layers.push(
      { z: 0, grow: bevelSize + bevelOffset },
      { z: depth, grow: bevelSize + bevelOffset },
    );
    for (let step = bevelSegments - 1; step >= 0; step--) {
      const angle = ((step / bevelSegments) * Math.PI) / 2;
      layers.push({
        z: depth + bevelThickness * Math.cos(angle),
        grow: bevelSize * Math.sin(angle) + bevelOffset,
      });
    }
    const count = points.length;
    const vertices = new Float32Array(layers.length * count * 3);
    layers.forEach(({ z, grow }, layer) => {
      points.forEach((point, index) => {
        const at = (layer * count + index) * 3;
        vertices[at] = point.x + moves[index].x * grow;
        vertices[at + 1] = point.y + moves[index].y * grow;
        vertices[at + 2] = z;
      });
    });

    const positions: number[] = [];
    const face = (a: number, b: number, c: number) => {
      for (const vertex of [a, b, c]) {
        positions.push(vertices[vertex * 3], vertices[vertex * 3 + 1], vertices[vertex * 3 + 2]);
      }
    };
    const top = (layers.length - 1) * count;
    for (let at = 0; at < faces.length; at += 3) {
      face(faces[at + 2], faces[at + 1], faces[at]);
      face(top + faces[at], top + faces[at + 1], top + faces[at + 2]);
    }
    starts.forEach((start, order) => {
      const end = starts[order + 1] ?? count;
      for (let index = start; index < end; index++) {
        const next = index + 1 < end ? index + 1 : start;
        for (let layer = 0; layer < layers.length - 1; layer++) {
          const low = layer * count,
            high = (layer + 1) * count;
          face(low + index, low + next, high + next);
          face(low + index, high + next, high + index);
        }
      }
    });
    adopt(this, build(positions, null, null, null));
    this.computeVertexNormals();
  }
}
