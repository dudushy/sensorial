import { BufferGeometry, Shape, Vector3 } from 'three';
import { Point, ball, blob, join, leaf, mix, slab, spike, spread, step, tube } from './geometry';
import { Skin } from './skin';

/** Onde fica o rosto, visto de frente. `y` cresce para cima. */
export interface Face {
  x: number;
  y: number;
  scale: number;
}

/**
 * Uma espécie de fruta. A malha cabe em uma esfera de raio 100 centrada na origem,
 * que é o eixo dos giros, e olha para +z.
 */
export interface Fruit {
  name: string;
  /** Variações de cor da espécie, em graus de matiz (maçã vermelha, verde, amarela). */
  hues: number[];
  faces: Face[];
  /** Onde prender o enfeite. */
  clip: [number, number];
  /** Textura da parte que muda de cor. */
  skin: Skin;
  /** Parte que muda de cor com `hues`. */
  body(): BufferGeometry;
  /** Folhas, cabinhos e sementes, de cor fixa. */
  detail(): BufferGeometry | null;
}

const STEM = '#9a6238';
const { PI, abs, cos, exp, hypot, max, min, sin } = Math;

/** Degradê vertical: a base da fruta é mais escura. */
const shaded = (shade: string, base: string, light: string) => (_: Vector3, direction: Vector3) =>
  direction.y < 0
    ? mix(base, shade, -direction.y)
    : mix(base, light, direction.y * direction.y * 0.7);

const around = <T>(count: number, make: (angle: number, index: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => make((index / count) * PI * 2, index));

const calyx = (y: number, count: number, length: number, up: number) =>
  around(count, (angle) => leaf([0, y, 0], angle + 0.3, up, length));

/** Distância do eixo vertical, de 0 a 1. */
const radial = ({ x, z }: Vector3) => hypot(x, z);

/** Sulco vertical nas costas, como o do pêssego. */
const cleft = ({ x, z }: Vector3) => (z < 0.2 ? 1 - 0.09 * exp((-x * x) / 0.012) : 1);

const pearShape = (width: number, depth: number, direction: Vector3): Point => {
  const neck = 1 - 0.5 * step(-0.15, 0.7, direction.y);
  return [direction.x * width * neck, direction.y * 92, direction.z * depth * neck];
};

const halfRing = (outer: number, inner: number): Shape => {
  const shape = new Shape();
  shape.absarc(0, 0, outer, PI, PI * 2, false);
  if (inner) {
    shape.lineTo(inner, 0);
    shape.absarc(0, 0, inner, PI * 2, PI, true);
  }
  shape.closePath();
  return shape;
};

export const FRUITS: Fruit[] = [
  {
    name: 'morango',
    hues: [0],
    faces: [{ x: 0, y: 6, scale: 0.92 }],
    clip: [36, 50],
    skin: {
      roughness: 0.28,
      mottle: { scale: 24, strength: 0.12 },
      pores: { cell: 9, radius: 2.6, depth: 0.25 },
    },
    ...(() => {
      const seeds = spread(84)
        // Sem sementes em cima do rosto.
        .filter(({ x, y, z }) => y < 0.62 && !(z > 0.2 && abs(x) < 0.76 && abs(y) < 0.52));
      const surface = (direction: Vector3): Point => {
        const taper = 1 - 0.42 * max(0, -direction.y) ** 1.3;
        // Cada semente afunda um pouco a polpa em volta.
        const dent = seeds.reduce(
          (depth, seed) => max(depth, exp(-direction.distanceToSquared(seed) / 0.009)),
          0,
        );
        const reach = 1 - dent * 0.055;
        return [
          direction.x * 82 * taper * reach,
          direction.y * 88 * reach - 6,
          direction.z * 74 * taper * reach,
        ];
      };
      return {
        body: () => blob(surface, shaded('#d3123f', '#f8304c', '#ff5a62'), 32),
        detail: () =>
          join(
            ...seeds.map((seed) => ball(surface(seed), [3.8, 6.2, 3.8], '#ffd95a', 10)),
            ...calyx(72, 7, 46, 0.12),
            tube(
              [
                [0, 74, 0],
                [2, 86, 0],
                [6, 95, 0],
              ],
              5,
              '#4fae3a',
            ),
          ),
      };
    })(),
  },
  {
    name: 'laranja',
    hues: [0, -8],
    faces: [{ x: 0, y: -8, scale: 1.05 }],
    clip: [40, 50],
    skin: {
      roughness: 0.36,
      mottle: { scale: 34, strength: 0.1 },
      pores: { cell: 6.5, radius: 2.9, depth: 0.6 },
    },
    body: () =>
      blob(
        (direction) => {
          const radius = 84;
          const dimple = direction.y > 0 ? 10 * exp(-(radial(direction) ** 2) / 0.03) : 0;
          return [
            direction.x * radius,
            direction.y * (radius - 3) - 6 - dimple,
            direction.z * radius,
          ];
        },
        shaded('#f0690a', '#ff9417', '#ffb03d'),
      ),
    detail: () =>
      join(
        tube(
          [
            [0, 60, 0],
            [0, 74, 0],
            [4, 86, 0],
          ],
          5.5,
          STEM,
        ),
        leaf([3, 78, 0], -0.3, 0.3, 54),
      ),
  },
  {
    name: 'banana',
    hues: [0],
    faces: [{ x: -26, y: -2, scale: 0.66 }],
    clip: [2, 60],
    skin: {
      roughness: 0.4,
      mottle: { scale: 20, strength: 0.07 },
      spots: { cell: 17, radius: 4.2, strength: 0.7, color: '#7a4a12' },
    },
    body: () =>
      blob(
        ({ x, y, z }) => {
          // Um charuto dobrado em arco.
          const angle = y * 1.08;
          const ridge = 1 + 0.045 * cos(Math.atan2(z, x) * 5) * (1 - y * y);
          const radius = 105 - x * 41 * ridge;
          return [80 - radius * cos(angle), radius * sin(angle), z * 38 * ridge];
        },
        (_, { y }) =>
          abs(y) > 0.955 ? mix('#7a5a1c', '#7a5a1c', 0) : mix('#ffd92e', '#f7bd12', abs(y) ** 3),
        22,
      ),
    detail: () =>
      tube(
        [
          [28, 86, 0],
          [36, 92, 0],
          [44, 96, 0],
        ],
        7,
        '#8a6a1f',
      ),
  },
  {
    name: 'melancia',
    hues: [0, 12],
    faces: [{ x: 0, y: 8, scale: 0.84 }],
    clip: [58, 36],
    skin: {
      roughness: 0.34,
      mottle: { scale: 6, strength: 0.17 },
      spots: { cell: 13, radius: 2.4, strength: 0.4, color: '#ffb3b3' },
    },
    ...(() => {
      const lifted = (geometry: BufferGeometry) => geometry.translate(0, 42, 0);
      return {
        body: () => lifted(slab(halfRing(76, 0), 52, '#ff4a5f', 4)),
        detail: () =>
          join(
            // Um pouco abaixo da polpa e da casca: no mesmo plano, as três piscariam.
            lifted(slab(halfRing(84, 74), 54, '#f2ffd9')).translate(0, -1.6, 0),
            lifted(
              slab(
                halfRing(97, 82),
                58,
                ({ x, y }) => mix('#0f7a34', '#5fd45c', 0.5 + 0.8 * sin(Math.atan2(y, x) * 15)),
                5,
              ),
            ),
            ...[-1, 1].flatMap((side) =>
              [
                [-58, 32],
                [58, 32],
                [-24, 34],
                [24, 34],
                [-34, -8],
                [34, -8],
                [0, -26],
              ].map(([x, y]) => ball([x, y, side * 25.5], [3.4, 5.4, 2.4], '#3d0d1e')),
            ),
          ),
      };
    })(),
  },
  {
    name: 'uva',
    hues: [0, 0, -165],
    faces: [{ x: 0, y: 2, scale: 0.86 }],
    clip: [40, 40],
    skin: { roughness: 0.24, mottle: { scale: 19, strength: 0.24 }, fuzz: 0.3 },
    body: () => {
      const paint = (position: Vector3) => mix('#6f2bc9', '#a85cf2', (position.y + 80) / 130);
      const ring = (y: number, radius: number, count: number, turn: number) =>
        around(count, (angle) =>
          ball([cos(angle + turn) * radius, y, sin(angle + turn) * radius], 27, paint),
        );
      return join(
        ...ring(42, 42, 6, 0),
        ...ring(4, 52, 7, 0.4),
        ...ring(-34, 34, 5, 0.2),
        ball([0, -68, 0], 27, paint),
        // Bago da frente, maior, para o rosto.
        ball([0, 2, 28], [54, 46, 48], paint),
      );
    },
    detail: () =>
      join(
        tube(
          [
            [0, 58, 0],
            [0, 80, 0],
            [8, 95, 0],
          ],
          5,
          STEM,
        ),
        leaf([2, 72, 0], -0.5, 0.1, 52),
        leaf([-2, 72, 0], PI + 0.5, 0.15, 48),
      ),
  },
  {
    name: 'abacaxi',
    hues: [0],
    faces: [{ x: 0, y: -28, scale: 0.88 }],
    clip: [40, 18],
    skin: {
      roughness: 0.42,
      mottle: { scale: 9, strength: 0.16 },
      spots: { cell: 12, radius: 3, strength: 0.6, color: '#8f4a10' },
      pores: { cell: 7, radius: 2.8, depth: 0.45 },
    },
    body: () => {
      const bumps = ({ x, y, z }: Vector3) => {
        const angle = Math.atan2(x, z) * 5;
        return abs(sin(angle + y * 6.5) * sin(angle - y * 6.5));
      };
      return blob(
        (direction) => {
          const radius = 59 + bumps(direction) * 9;
          return [direction.x * radius, direction.y * 68 - 30, direction.z * radius];
        },
        (_, direction) => mix('#d9820e', '#ffcf3a', bumps(direction) * 1.5),
        30,
      );
    },
    detail: () =>
      join(
        ...[
          { count: 8, up: 0.55, length: 46 },
          { count: 7, up: 0.95, length: 56 },
          { count: 5, up: 1.3, length: 64 },
        ].flatMap(({ count, up, length }, row) =>
          around(count, (angle) => leaf([0, 32, 0], angle + row * 0.4, up, length)),
        ),
      ),
  },
  {
    name: 'maçã',
    hues: [0, 0, 92, 45],
    faces: [{ x: 0, y: -8, scale: 1.05 }],
    clip: [42, 48],
    skin: {
      roughness: 0.22,
      streaks: { frequency: 9, strength: 0.5, color: '#ffc04d' },
      spots: { cell: 13, radius: 1.9, strength: 0.7, color: '#ffe9b8' },
    },
    body: () =>
      blob(
        (direction) => {
          const middle = radial(direction) ** 2;
          const dimple = direction.y > 0 ? -30 * exp(-middle / 0.07) : 14 * exp(-middle / 0.05);
          const taper = 1 - 0.13 * max(0, -direction.y);
          return [
            direction.x * 88 * taper,
            direction.y * 82 - 4 + dimple,
            direction.z * 84 * taper,
          ];
        },
        shaded('#c40f34', '#f42a38', '#ff5148'),
      ),
    detail: () =>
      join(
        tube(
          [
            [0, 44, 0],
            [1, 70, 0],
            [10, 92, 0],
          ],
          5.5,
          STEM,
        ),
        leaf([4, 72, 0], -0.4, 0.35, 54),
      ),
  },
  {
    name: 'pera',
    hues: [0, -28],
    faces: [{ x: 0, y: -34, scale: 0.98 }],
    clip: [20, 54],
    skin: {
      roughness: 0.38,
      mottle: { scale: 30, strength: 0.1 },
      spots: { cell: 9, radius: 1.8, strength: 0.6, color: '#6f7d1c' },
    },
    body: () =>
      blob((direction) => pearShape(80, 76, direction), shaded('#8cc626', '#b9e334', '#d6f268')),
    detail: () =>
      join(
        tube(
          [
            [0, 86, 0],
            [1, 93, 0],
            [7, 99, 0],
          ],
          5,
          STEM,
        ),
        leaf([2, 90, 0], -0.4, 0.05, 48),
      ),
  },
  {
    name: 'mirtilo',
    hues: [0, 18],
    faces: [{ x: 0, y: -12, scale: 1.05 }],
    clip: [46, 40],
    skin: { roughness: 0.6, mottle: { scale: 26, strength: 0.3 }, fuzz: 0.4 },
    body: () =>
      join(
        blob(
          (direction) => [direction.x * 84, direction.y * 80 - 8, direction.z * 84],
          shaded('#2b4dcc', '#4a78f2', '#7ea2ff'),
        ),
        ...around(6, (angle) =>
          spike(
            [cos(angle) * 20, 64, sin(angle) * 20],
            [cos(angle) * 0.6, 1, sin(angle) * 0.6],
            26,
            13,
            13,
            (along) => mix('#2f49b8', '#5577e6', along),
          ),
        ),
      ),
    detail: () => null,
  },
  {
    name: 'pêssego',
    hues: [0],
    faces: [{ x: 0, y: -10, scale: 1.02 }],
    clip: [42, 46],
    skin: {
      roughness: 0.8,
      mottle: { scale: 26, strength: 0.14 },
      streaks: { frequency: 5, strength: 0.35, color: '#ff5f63' },
      fuzz: 0.6,
    },
    body: () =>
      blob(
        (direction) => {
          const groove = cleft(direction);
          const dimple = direction.y > 0 ? 18 * exp(-(radial(direction) ** 2) / 0.05) : 0;
          return [
            direction.x * 86 * groove,
            direction.y * 82 - 6 - dimple,
            direction.z * 82 * groove,
          ];
        },
        (_, { x, y }) => mix('#ffb887', '#ff7772', step(-0.5, 1.1, x * 0.6 - y * 0.7)),
      ),
    detail: () =>
      join(
        tube(
          [
            [0, 52, 0],
            [0, 70, 0],
          ],
          5,
          STEM,
        ),
        leaf([2, 66, 0], -0.4, 0.45, 52),
        leaf([-2, 66, 0], PI + 0.4, 0.35, 46),
      ),
  },
  {
    name: 'cereja',
    hues: [0, 14],
    faces: [
      { x: -47, y: -38, scale: 0.58 },
      { x: 47, y: -30, scale: 0.58 },
    ],
    clip: [64, 0],
    skin: {
      roughness: 0.12,
      mottle: { scale: 26, strength: 0.16 },
      spots: { cell: 13, radius: 1.5, strength: 0.4, color: '#ff9fb0' },
    },
    body: () => {
      const paint = (position: Vector3) => mix('#a90a3a', '#f22456', (position.y + 84) / 90);
      return join(ball([-47, -40, 0], 45, paint), ball([47, -32, 0], 45, paint));
    },
    detail: () =>
      join(
        tube(
          [
            [-45, -2, 0],
            [-32, 46, 0],
            [8, 86, 0],
          ],
          4,
          '#5fae3a',
        ),
        tube(
          [
            [46, 6, 0],
            [38, 50, 0],
            [8, 86, 0],
          ],
          4,
          '#5fae3a',
        ),
        leaf([8, 84, 0], -0.3, -0.1, 56),
      ),
  },
  {
    name: 'kiwi',
    hues: [0],
    faces: [{ x: 0, y: -2, scale: 0.84 }],
    clip: [50, 58],
    skin: {
      roughness: 0.55,
      mottle: { scale: 11, strength: 0.1 },
      spots: { cell: 5.5, radius: 1.7, strength: 0.6, color: '#4f2d10' },
      fuzz: 0.3,
      flesh: { front: 23.4, frequency: 13, strength: 0.32 },
    },
    body: () =>
      blob(
        ({ x, y, z }) => [x * 88, y * 86, min(z * 78, 24)],
        ({ x, y, z }) => {
          const distance = hypot(x, y);
          if (z < 23.5 || distance > 79) return mix('#7a4a20', '#a97a42', (z + 78) / 110);
          return distance < 34
            ? mix('#fbffd6', '#d6f27a', step(20, 34, distance))
            : mix('#b4e650', '#6dbf26', step(34, 78, distance));
        },
        40,
      ),
    detail: () =>
      join(
        ...around(20, (angle) => {
          const seed = ball([0, 0, 0], [2.6, 5, 2], '#1f2b0c');
          return seed.rotateZ(angle + PI / 2).translate(cos(angle) * 63, sin(angle) * 61, 24.5);
        }),
      ),
  },
  {
    name: 'limão',
    hues: [0, 38],
    faces: [{ x: 0, y: -4, scale: 0.96 }],
    clip: [36, 46],
    skin: {
      roughness: 0.34,
      mottle: { scale: 30, strength: 0.08 },
      pores: { cell: 7, radius: 3.1, depth: 0.6 },
    },
    body: () =>
      blob(
        ({ x, y, z }) => {
          const tip = 20 * step(0.84, 1, abs(x)) * Math.sign(x);
          return [x * 78 + tip, y * 66 - 2, z * 66];
        },
        shaded('#f0bd00', '#ffe12e', '#fff27a'),
      ),
    detail: () =>
      join(
        tube(
          [
            [0, 60, 0],
            [0, 72, 0],
          ],
          5,
          STEM,
        ),
        leaf([0, 66, 0], -0.4, 0.4, 52),
      ),
  },
  {
    name: 'manga',
    hues: [0, -14],
    faces: [{ x: 0, y: -10, scale: 1 }],
    clip: [50, 44],
    skin: {
      roughness: 0.32,
      mottle: { scale: 38, strength: 0.16 },
      spots: { cell: 11, radius: 1.8, strength: 0.65, color: '#fff0a8' },
    },
    body: () =>
      blob(
        ({ x, y, z }) => [x * 80 + y * 16, y * 80 - 4 + x * 10, z * 70],
        (_, { x, y }) => mix('#ffb52e', '#f4503c', step(-0.5, 1.2, x * 0.7 + y * 0.6)),
      ),
    detail: () =>
      join(
        tube(
          [
            [17, 72, 0],
            [19, 84, 0],
            [26, 93, 0],
          ],
          5,
          STEM,
        ),
        leaf([19, 80, 0], -0.3, 0.2, 50),
      ),
  },
  {
    name: 'ameixa',
    hues: [0, 40],
    faces: [{ x: 0, y: -8, scale: 1.02 }],
    clip: [40, 50],
    skin: {
      roughness: 0.4,
      mottle: { scale: 30, strength: 0.28 },
      spots: { cell: 14, radius: 1.6, strength: 0.45, color: '#e7b8f5' },
      fuzz: 0.35,
    },
    body: () =>
      blob(
        (direction) => {
          const groove = cleft(direction);
          const dimple = direction.y > 0 ? 12 * exp(-(radial(direction) ** 2) / 0.04) : 0;
          return [
            direction.x * 80 * groove,
            direction.y * 84 - 4 - dimple,
            direction.z * 78 * groove,
          ];
        },
        shaded('#5f1f94', '#9438c2', '#bb68de'),
      ),
    detail: () =>
      join(
        tube(
          [
            [0, 62, 0],
            [1, 80, 0],
            [8, 92, 0],
          ],
          4.5,
          STEM,
        ),
        leaf([2, 78, 0], -0.4, 0.2, 48),
      ),
  },
  {
    name: 'abacate',
    hues: [0],
    faces: [{ x: 0, y: -32, scale: 0.72 }],
    clip: [24, 52],
    skin: {
      roughness: 0.42,
      mottle: { scale: 20, strength: 0.09 },
      pores: { cell: 7.5, radius: 3.4, depth: 0.8 },
      flesh: { front: 19.4, frequency: 7, strength: 0.08 },
    },
    body: () =>
      join(
        blob(
          (direction) => {
            const [x, y, z] = pearShape(80, 74, direction);
            return [x, y, min(z, 20)];
          },
          ({ x, y, z }, direction) => {
            const neck = 1 - 0.5 * step(-0.15, 0.7, direction.y);
            const rim = hypot(x / (80 * neck), y / 92);
            if (z < 19.5 || rim > 0.9) return mix('#23622a', '#4c9a3c', (z + 74) / 94);
            return mix('#fbffc4', '#a5d44c', step(0.45, 0.9, rim));
          },
          40,
        ),
        ball([0, -34, 16], [46, 44, 34], ({ y }) => mix('#7c4522', '#b87545', (y + 78) / 88)),
      ),
    detail: () => null,
  },
  {
    name: 'pitaia',
    hues: [0, 65],
    faces: [{ x: 0, y: -8, scale: 0.94 }],
    clip: [44, 46],
    skin: {
      roughness: 0.36,
      mottle: { scale: 22, strength: 0.16 },
      streaks: { frequency: 8, strength: 0.4, color: '#ff9fd0' },
    },
    body: () =>
      blob(({ x, y, z }) => [x * 72, y * 80 - 6, z * 70], shaded('#d81b7a', '#fb4aa0', '#ff7cbc')),
    detail: () =>
      join(
        ...spread(34)
          .filter(({ x, y, z }) => !(z > 0.25 && abs(x) < 0.78 && y > -0.62 && y < 0.5))
          .map(({ x, y, z }) =>
            spike([x * 68, y * 76 - 6, z * 66], [x, y + 0.9, z], 21, 15, 9, (along) =>
              mix('#f7479b', '#86d644', step(0.25, 0.8, along)),
            ),
          ),
      ),
  },
  {
    name: 'framboesa',
    hues: [0, -60, -95],
    faces: [{ x: 0, y: -2, scale: 0.88 }],
    clip: [40, 40],
    skin: { roughness: 0.34, mottle: { scale: 11, strength: 0.16 }, fuzz: 0.4 },
    body: () => {
      const paint = ({ y }: Vector3) => mix('#c0144d', '#ff5583', (y + 80) / 150);
      return join(
        ...spread(64).map(({ x, y, z }) => {
          const taper = 1 - 0.2 * max(0, -y);
          return ball([x * 58 * taper, y * 68 - 8, z * 56 * taper], 17, paint);
        }),
        ball([0, -4, 30], [54, 44, 48], paint),
      );
    },
    detail: () => join(...calyx(70, 6, 44, 0.15), ball([0, 72, 0], 9, '#4fae3a')),
  },
  {
    name: 'melão',
    hues: [0, 45],
    faces: [{ x: 0, y: -10, scale: 1.05 }],
    clip: [46, 46],
    skin: {
      roughness: 0.6,
      mottle: { scale: 30, strength: 0.08 },
      net: { scale: 17, strength: 0.75, color: '#fffbe6' },
    },
    body: () => {
      const rib = ({ x, z }: Vector3) => cos(Math.atan2(x, z) * 10);
      return blob(
        (direction) => {
          const radius = 87 + rib(direction) * 3 * radial(direction);
          return [direction.x * radius, direction.y * 80 - 8, direction.z * radius];
        },
        (_, direction) => mix('#fff3c9', '#ffbe5c', step(-1, -0.3, rib(direction))),
        30,
      );
    },
    detail: () =>
      tube(
        [
          [0, 68, 0],
          [-1, 82, 0],
          [6, 90, 0],
          [16, 90, 0],
        ],
        5.5,
        '#5fae3a',
      ),
  },
  {
    name: 'rodela de laranja',
    hues: [0, 70, 25, -18],
    faces: [{ x: 0, y: -2, scale: 0.86 }],
    clip: [56, 56],
    skin: {
      roughness: 0.3,
      mottle: { scale: 7, strength: 0.13 },
      pores: { cell: 6.5, radius: 2.9, depth: 0.6 },
      flesh: { front: 21, frequency: 24, strength: 0.24 },
    },
    body: () => {
      const wedge = new Shape();
      wedge.moveTo(8, 0);
      wedge.lineTo(62, -21);
      wedge.quadraticCurveTo(76, 0, 62, 21);
      wedge.closePath();
      return join(
        blob(
          ({ x, y, z }) => [x * 92, y * 92, max(-22, min(22, z * 60))],
          ({ x, y, z }) =>
            abs(z) > 21.5 && hypot(x, y) < 81
              ? mix('#fff6dc', '#fff6dc', 0)
              : mix('#ff8a12', '#ff8a12', 0),
          40,
        ),
        ...around(8, (angle) => slab(wedge, 50, '#ffa02b').rotateZ(angle)),
        // Miolo claro, para o rosto ficar legível.
        ball([0, -4, 20], [54, 42, 12], '#ffc970'),
      );
    },
    detail: () => null,
  },
];
