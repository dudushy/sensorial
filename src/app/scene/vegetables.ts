import { Vector3 } from '../engine';
import { Character, STEM, around, calyx, halved, shaded, sideLeaves } from './character';
import { ball, blob, join, lathe, leaf, mix, spread, step, tube } from './geometry';
import { pressed } from './limbs';

const { PI, abs, atan2, cos, exp, hypot, max, min, sin } = Math;
const GREEN = '#5fae3a';

/** Legumes e verduras, inteiros e cortados. */
export const VEGETABLES: Character[] = [
  {
    name: 'cenoura',
    hues: [0, -12],
    faces: [{ x: 0, y: 20, scale: 0.68 }],
    clip: [24, 50],
    skin: { surface: 'rough', roughness: 0.45, mottle: { scale: 9, strength: 0.14 } },
    body: () =>
      lathe(
        [
          [0, -99],
          [9, -88],
          [26, -46],
          [42, 6],
          [47, 38],
          [34, 58],
          [0, 63],
        ],
        ({ y }) => mix('#ff8a1e', '#d9620c', step(0.86, 1, sin(y * 0.42 + sin(y * 0.17) * 2))),
      ),
    detail: () => join(...calyx(56, 7, 50, 0.95), ...calyx(56, 4, 44, 1.35)),
  },
  {
    name: 'tomate',
    hues: [0, 28],
    faces: [{ x: 0, y: -10, scale: 1 }],
    clip: [46, 40],
    skin: { surface: 'wax', roughness: 0.16, mottle: { scale: 30, strength: 0.1 } },
    body: () =>
      blob(
        (direction) => {
          const { x, y, z } = direction;
          const rib = 1 + 0.035 * cos(atan2(x, z) * 6);
          const dimple = y > 0 ? 12 * exp(-(x * x + z * z) / 0.08) : 0;
          return [x * 90 * rib, y * 74 - 6 - dimple, z * 86 * rib];
        },
        shaded('#c9161f', '#f2382f', '#ff6a50'),
      ),
    detail: () =>
      join(
        ...calyx(56, 6, 46, 0.1),
        tube(
          [
            [0, 54, 0],
            [2, 80, 0],
          ],
          5,
          GREEN,
        ),
      ),
  },
  {
    name: 'tomate cortado',
    family: 'tomate',
    hues: [0, 28],
    faces: [{ x: 0, y: -2, scale: 0.8 }],
    clip: [52, 46],
    skin: { surface: 'flesh', roughness: 0.22, mottle: { scale: 9, strength: 0.12 } },
    body: () =>
      halved({
        size: [90, 80, 74],
        peel: ['#b8121c', '#ee342c'],
        rim: 0.95,
        // Bolsas de sementes entre as paredes de polpa.
        flesh: (ratio, x, y) =>
          mix(
            '#ff6a55',
            '#d8402c',
            step(0.62, 0.68, ratio) *
              (1 - step(0.84, 0.88, ratio)) *
              step(-0.2, 0.1, cos(atan2(y, x) * 6)),
          ),
      }),
    detail: () =>
      join(
        ...around(24, (angle, index) => {
          const reach = 0.7 + (index % 2) * 0.07;
          return ball(
            [cos(angle) * 88 * reach, sin(angle) * 78 * reach, 22],
            [3, 4, 2],
            '#ffe08a',
            8,
          );
        }).filter((_, index) => cos((index / 24) * PI * 12) > -0.1),
      ),
  },
  {
    name: 'brócolis',
    hues: [0, 14],
    faces: [{ x: 0, y: 20, scale: 0.84 }],
    clip: [44, 54],
    skin: { surface: 'leaf', roughness: 0.7, mottle: { scale: 5, strength: 0.4 }, fuzz: 0.15 },
    body: () => {
      const paint = ({ y }: Vector3) => mix('#1f7a34', '#58b947', (y + 20) / 110);
      return join(
        ...spread(46)
          .filter(({ y }) => y > -0.45)
          .map(({ x, y, z }) => ball([x * 66, y * 46 + 34, z * 54], 20, paint, 14)),
        ball([0, 24, 24], [54, 45, 46], paint),
      );
    },
    detail: () =>
      join(
        lathe(
          [
            [0, -96],
            [26, -94],
            [28, -60],
            [38, -20],
            [52, 6],
          ],
          ({ y }) => mix('#cfe88f', '#8fcf5c', (y + 90) / 90),
        ),
      ),
  },
  {
    name: 'berinjela',
    hues: [0, 18],
    faces: [{ x: 0, y: -30, scale: 0.92 }],
    clip: [22, 48],
    skin: { surface: 'wax', roughness: 0.14, mottle: { scale: 34, strength: 0.14 } },
    body: () =>
      blob(
        ({ x, y, z }) => {
          const neck = 1 - 0.42 * step(-0.2, 0.8, y);
          return [x * 72 * neck, y * 88 - 8, z * 68 * neck];
        },
        shaded('#3b1466', '#5f2a9c', '#8a4fc7'),
      ),
    detail: () =>
      join(
        ...calyx(74, 6, 44, -0.35),
        tube(
          [
            [0, 72, 0],
            [2, 88, 0],
            [12, 98, 0],
          ],
          6.5,
          GREEN,
        ),
      ),
  },
  {
    name: 'pimentão',
    hues: [0, 0, 48, 112],
    faces: [{ x: 0, y: -8, scale: 0.94 }],
    clip: [42, 44],
    skin: { surface: 'wax', roughness: 0.14, mottle: { scale: 32, strength: 0.1 } },
    body: () =>
      blob(
        ({ x, y, z }) => {
          const lobe = 1 + 0.07 * cos(atan2(x, z) * 4);
          const taper = 1 - 0.18 * max(0, -y);
          const dimple = y > 0 ? 22 * exp(-(x * x + z * z) / 0.12) : 0;
          return [x * 78 * lobe * taper, y * 80 - 8 - dimple, z * 76 * lobe * taper];
        },
        shaded('#c3141c', '#ee2f2a', '#ff5b45'),
        24,
      ),
    detail: () =>
      join(
        ball([0, 50, 0], [22, 7, 22], GREEN),
        tube(
          [
            [0, 50, 0],
            [1, 74, 0],
            [12, 94, 0],
          ],
          8,
          GREEN,
        ),
      ),
  },
  {
    name: 'pimentão cortado',
    family: 'pimentão',
    hues: [0, 48, 112],
    faces: [{ x: 0, y: -14, scale: 0.8 }],
    clip: [50, 40],
    skin: { surface: 'flesh', roughness: 0.24, mottle: { scale: 20, strength: 0.1 } },
    body: () =>
      halved({
        size: [84, 80, 70],
        peel: ['#c3141c', '#ee2f2a'],
        flesh: (ratio) => mix('#ff9b84', '#ff6b58', step(0.6, 1, ratio)),
        rim: 0.88,
        neck: (y) => 1 - 0.14 * max(0, -y),
      }),
    detail: () =>
      join(
        ball([0, 42, 22], [20, 14, 9], '#fff0c9'),
        ...spread(26)
          .filter(({ z }) => z > 0.1)
          .map(({ x, y, z }) =>
            ball([x * 19, 42 + y * 13, 22 + z * 8.6], [3, 3.6, 2.4], '#ffe08a', 8),
          ),
        tube(
          [
            [0, 74, 0],
            [2, 86, 0],
            [12, 97, 0],
          ],
          7,
          GREEN,
        ),
      ),
  },
  {
    name: 'milho',
    hues: [0, -14],
    faces: [{ x: 0, y: 12, scale: 0.74 }],
    clip: [22, 60],
    skin: { surface: 'wax', roughness: 0.28, mottle: { scale: 8, strength: 0.12 } },
    body: () => {
      const kernel = ({ x, y, z }: Vector3) => abs(sin(atan2(x, z) * 8) * sin(y * 22));
      return blob(
        (direction) => {
          const radius = 48 + kernel(direction) * 5;
          return [direction.x * radius, direction.y * 96, direction.z * radius];
        },
        (_, direction) => mix('#f2a91a', '#ffe04d', kernel(direction) * 1.6),
        36,
      );
    },
    detail: () =>
      join(
        // Mais abertas que o sabugo: deitadas nele, os grãos as atravessariam.
        ...sideLeaves(-84, 118, 0.85),
        ...sideLeaves(-84, 84, 0.7),
        ball([0, -88, 0], [16, 12, 16], '#8fcf5c'),
      ),
  },
  {
    name: 'cebola',
    hues: [0, -70],
    faces: [{ x: 0, y: -20, scale: 0.98 }],
    clip: [42, 28],
    skin: {
      surface: 'apple',
      roughness: 0.3,
      streaks: { frequency: 16, strength: 0.6, color: '#a8561c' },
    },
    body: () =>
      lathe(
        [
          [0, -84],
          [34, -80],
          [78, -44],
          [82, -6],
          [54, 34],
          [18, 60],
          [9, 84],
          [13, 98],
          [0, 98],
        ],
        ({ y }) => mix('#e08c34', '#f6c777', (y + 70) / 160),
      ),
    detail: () =>
      join(
        ...around(9, (angle) =>
          tube(
            [
              [cos(angle) * 5, -80, sin(angle) * 5],
              [cos(angle) * 12, -90, sin(angle) * 12],
              [cos(angle) * 22, -95, sin(angle) * 22],
            ],
            1.8,
            '#e9d5a8',
          ),
        ),
      ),
  },
  {
    name: 'cebola cortada',
    family: 'cebola',
    hues: [0, 60],
    faces: [{ x: 0, y: -4, scale: 0.84 }],
    clip: [52, 48],
    skin: { surface: 'flesh', roughness: 0.28, mottle: { scale: 22, strength: 0.06 } },
    body: () =>
      halved({
        rind: 'apple',
        size: [86, 82, 72],
        peel: ['#7a2566', '#b04a94'],
        flesh: (ratio) => mix('#fbf2fb', '#cf86c0', step(0.55, 0.95, sin(ratio * 25))),
      }),
    detail: () =>
      tube(
        [
          [0, 78, 0],
          [3, 97, 0],
        ],
        7,
        '#a8478c',
      ),
  },
  {
    name: 'abóbora',
    hues: [0, 14],
    faces: [{ x: 0, y: -10, scale: 1 }],
    clip: [50, 36],
    skin: { surface: 'rind', roughness: 0.38, mottle: { scale: 18, strength: 0.12 } },
    body: () => {
      const rib = ({ x, z }: Vector3) => abs(cos(atan2(x, z) * 5));
      return blob(
        (direction) => {
          const { x, y, z } = direction;
          const reach = 0.88 + 0.12 * rib(direction) ** 0.6;
          const dimple = y > 0 ? 16 * exp(-(x * x + z * z) / 0.1) : 0;
          return [x * 96 * reach, y * 74 - 10 - dimple, z * 86 * reach];
        },
        (_, direction) => mix('#d9610a', '#ff9524', rib(direction) * 1.2),
        30,
      );
    },
    detail: () =>
      join(
        tube(
          [
            [0, 44, 0],
            [-2, 66, 0],
            [8, 84, 0],
            [20, 88, 0],
          ],
          9,
          '#4f8a34',
        ),
        leaf([0, 52, 0], PI - 0.4, 0.35, 56),
        tube(
          [
            [4, 54, 6],
            [34, 72, 10],
            [46, 58, 14],
            [58, 72, 10],
          ],
          2.6,
          GREEN,
        ),
      ),
  },
  {
    name: 'cogumelo vermelho',
    family: 'cogumelo',
    hues: [0, 220, -60],
    faces: [{ x: 0, y: -50, scale: 0.74 }],
    clip: [30, 34],
    skin: { surface: 'wax', roughness: 0.3, mottle: { scale: 24, strength: 0.08 } },
    body: () =>
      join(
        lathe(
          [
            [0, -97],
            [46, -92],
            [56, -56],
            [44, -8],
            [38, 14],
          ],
          ({ y }) => mix('#f3e3cf', '#fffaf0', (y + 95) / 70),
        ),
        blob(
          ({ x, y, z }) => [x * 98, y > 0 ? y * 78 + 6 : y * 14 + 6, z * 90],
          ({ y }) => mix('#ffd9c4', '#ef2f35', step(-4, 8, y)),
          24,
        ),
      ),
    detail: () =>
      join(
        ...spread(38)
          .filter(({ y }) => y > 0.22)
          .map(({ x, y, z }, index) =>
            ball([x * 95, y * 76 + 6, z * 87], 7 + (index % 3) * 3, '#fffaf0', 12),
          ),
      ),
  },
  {
    name: 'champignon',
    family: 'cogumelo',
    hues: [0, -8],
    faces: [{ x: 0, y: -52, scale: 0.68 }],
    clip: [30, 30],
    skin: { surface: 'velvet', roughness: 0.6, mottle: { scale: 13, strength: 0.18 } },
    body: () =>
      join(
        lathe(
          [
            [0, -96],
            [40, -92],
            [50, -60],
            [40, -10],
          ],
          '#f6ead6',
        ),
        blob(
          ({ x, y, z }) => [x * 84, y > 0 ? y * 58 + 2 : y * 24 + 2, z * 78],
          ({ y }) => mix('#e2c6a0', '#c08a58', step(-12, 20, y)),
          22,
        ),
      ),
    detail: () => null,
  },
  {
    name: 'cogumelo cortado',
    family: 'cogumelo',
    hues: [0],
    faces: [{ x: 0, y: 18, scale: 0.72 }],
    clip: [54, 40],
    skin: { surface: 'flesh', roughness: 0.55, mottle: { scale: 16, strength: 0.08 } },
    body: () =>
      join(
        lathe(
          [
            [0, -94],
            [30, -90],
            [36, -50],
            [28, -10],
          ],
          '#fbf3e4',
        ).scale(1, 1, 0.6),
        blob(
          ({ x, y, z }) => [x * 90, y > 0 ? y * 66 + 6 : y * 30 + 6, min(z * 70, 24)],
          ({ x, y, z }) =>
            z < 23.4 || hypot(x / 90, max(0, y - 6) / 66) > 0.9
              ? mix('#c08a58', '#a97244', 0.4)
              : mix('#d9b894', '#fffaf0', step(-16, -6, y)),
          36,
        ),
      ),
    detail: () => null,
  },
  {
    name: 'ervilhas',
    hues: [0, 16],
    faces: [
      { x: -52, y: 2, scale: 0.46 },
      { x: 0, y: -4, scale: 0.5 },
      { x: 52, y: 2, scale: 0.46 },
    ],
    clip: [76, 14],
    skin: { surface: 'wax', roughness: 0.26, mottle: { scale: 18, strength: 0.12 } },
    body: () => {
      const pea = ({ y }: Vector3) => mix('#74c23c', '#b9ee6a', (y + 34) / 64);
      return join(
        blob(
          ({ x, y, z }) => [x * 102, y * 46 * (1 - 0.25 * x * x) + x * x * 14, min(z * 40, 4)],
          ({ z }) => mix('#2f8f35', '#58b947', (z + 40) / 44),
          26,
        ),
        // Pulam uma de cada vez, com o rosto junto.
        pressed(ball([-52, 2, 14], 29, pea), [0, 22, 6], 0),
        pressed(ball([0, -4, 16], 32, pea), [0, 24, 6], 0.33),
        pressed(ball([52, 2, 14], 29, pea), [0, 22, 6], 0.66),
      );
    },
    detail: () =>
      join(
        tube(
          [
            [-94, 14, 0],
            [-100, 24, 0],
            [-94, 36, 0],
          ],
          5,
          GREEN,
        ),
        leaf([-92, 24, 0], 0.4, 0.7, 40),
      ),
  },
  {
    name: 'rabanete',
    hues: [0, -40],
    faces: [{ x: 0, y: -14, scale: 0.9 }],
    clip: [40, 26],
    skin: { surface: 'rind', roughness: 0.26, mottle: { scale: 26, strength: 0.1 } },
    body: () =>
      lathe(
        [
          [0, -99],
          [4, -86],
          [22, -68],
          [70, -34],
          [74, 2],
          [48, 40],
          [0, 50],
        ],
        ({ y }) => mix('#fff4f6', '#ef3a78', step(-66, -34, y)),
      ),
    detail: () => join(...calyx(44, 6, 62, 0.7), ...calyx(44, 4, 58, 1.2)),
  },
  {
    name: 'batata',
    hues: [0, -12, 8],
    faces: [{ x: 0, y: -4, scale: 0.94 }],
    clip: [40, 52],
    skin: {
      surface: 'rough',
      roughness: 0.75,
      mottle: { scale: 14, strength: 0.16 },
      spots: { cell: 19, radius: 3.2, strength: 0.6, color: '#7d5426' },
    },
    body: () =>
      blob(
        ({ x, y, z }) => {
          const lump = 1 + 0.05 * sin(x * 4 + 1) * sin(y * 5) + 0.04 * cos(z * 5 + y * 3);
          return [x * 76 * lump, y * 90 * lump, z * 72 * lump];
        },
        shaded('#b98545', '#d9a962', '#ecc98a'),
      ),
    detail: () => join(leaf([0, 80, 0], 0.4, 0.5, 28), leaf([0, 80, 0], PI + 0.2, 0.7, 24)),
  },
  {
    name: 'repolho',
    hues: [0, 170],
    faces: [{ x: 0, y: 2, scale: 0.92 }],
    clip: [38, 52],
    skin: {
      surface: 'leaf',
      roughness: 0.45,
      streaks: { frequency: 7, strength: 0.4, color: '#e9ffc9' },
    },
    body: () =>
      blob(({ x, y, z }) => [x * 74, y * 74 + 4, z * 74], shaded('#7fc04a', '#a5dc6a', '#d2f59c')),
    detail: () =>
      join(
        ...[1.25, 2, 2.75, 3.5, 4.25, 5.03].map((angle) =>
          ball([0, -14, 0], [52, 66, 9], ({ y }) => mix('#3f9a3c', '#8ed45a', (y + 70) / 120))
            .rotateX(0.3)
            .translate(0, 0, 66)
            .rotateY(angle),
        ),
        ball([0, -64, 0], [58, 30, 62], '#5aae42'),
      ),
  },
  {
    name: 'pepino',
    hues: [0, 14],
    faces: [{ x: 0, y: 12, scale: 0.7 }],
    clip: [20, 58],
    skin: {
      surface: 'rind',
      roughness: 0.34,
      streaks: { frequency: 8, strength: 0.45, color: '#9fdc62' },
      pores: { cell: 12, radius: 3.4, depth: -0.7 },
    },
    body: () =>
      blob(
        ({ x, y, z }) => {
          const wide = 46 * (1 - y * y) ** -0.18;
          return [x * min(wide, 64) + y * y * 8, y * 96, z * min(wide, 64)];
        },
        shaded('#1f6f33', '#378f3f', '#5fae4a'),
      ),
    detail: () =>
      join(
        ball([10, 94, 0], [9, 6, 9], '#ffd23f'),
        ...around(5, (angle) => leaf([10, 95, 0], angle, 0.4, 16, '#ffd84d')),
      ),
  },
  {
    name: 'rodela de pepino',
    family: 'pepino',
    hues: [0, 14],
    faces: [{ x: 0, y: 0, scale: 0.84 }],
    clip: [56, 56],
    skin: { surface: 'flesh', roughness: 0.3, mottle: { scale: 10, strength: 0.08 } },
    body: () =>
      blob(
        ({ x, y, z }) => [x * 90, y * 90, max(-20, min(20, z * 60))],
        ({ x, y, z }) => {
          const reach = hypot(x, y);
          if (abs(z) < 19.5 || reach > 82) return mix('#256f33', '#3f9a42', 0.5);
          return mix('#e9fbc4', '#b7e58a', step(44, 80, reach));
        },
        40,
      ),
    detail: () =>
      join(
        ...around(18, (angle, index) =>
          ball([0, 0, 0], [3, 8, 2.2], '#fffbe0', 10)
            .rotateZ(angle + PI / 2)
            .translate(
              cos(angle) * (64 - (index % 2) * 6),
              sin(angle) * (64 - (index % 2) * 6),
              20,
            ),
        ),
      ),
  },
  {
    name: 'beterraba',
    hues: [0, -20],
    faces: [{ x: 0, y: -12, scale: 0.94 }],
    clip: [42, 28],
    skin: { surface: 'rind', roughness: 0.36, mottle: { scale: 15, strength: 0.18 } },
    body: () =>
      lathe(
        [
          [0, -99],
          [5, -84],
          [24, -66],
          [74, -30],
          [78, 6],
          [46, 44],
          [0, 54],
        ],
        ({ y }) => mix('#6b123f', '#a8245f', (y + 90) / 120),
      ),
    detail: () =>
      join(
        ...around(5, (angle) =>
          join(
            tube(
              [
                [0, 48, 0],
                [cos(angle) * 12, 66, sin(angle) * 12],
                [cos(angle) * 20, 78, sin(angle) * 20],
              ],
              3.4,
              '#d83a78',
            ),
            leaf([cos(angle) * 14, 68, sin(angle) * 14], -angle, 0.7, 42),
          ),
        ),
      ),
  },
  {
    name: 'beterraba cortada',
    family: 'beterraba',
    hues: [0, 40],
    faces: [{ x: 0, y: 0, scale: 0.84 }],
    clip: [54, 50],
    skin: { surface: 'flesh', roughness: 0.3, mottle: { scale: 18, strength: 0.08 } },
    body: () =>
      halved({
        rind: 'rind',
        size: [84, 84, 74],
        peel: ['#4f0d30', '#8a1b4e'],
        flesh: (ratio) => mix('#c42f70', '#f07aa8', step(0.2, 0.9, sin(ratio * 20))),
      }),
    detail: () => join(...calyx(80, 5, 34, 0.9)),
  },
  {
    name: 'alho',
    hues: [0, -40],
    faces: [{ x: 0, y: -26, scale: 0.92 }],
    clip: [36, 24],
    skin: {
      surface: 'apple',
      roughness: 0.5,
      streaks: { frequency: 9, strength: 0.4, color: '#d9b8e0' },
    },
    body: () =>
      blob(
        ({ x, y, z }) => {
          const clove = 1 + 0.07 * abs(cos(atan2(x, z) * 3.5));
          const neck = 1 - 0.8 * step(0.1, 0.75, y);
          return [x * 82 * clove * neck, y > 0 ? y * 98 : y * 84, z * 78 * clove * neck];
        },
        shaded('#e8d9cf', '#fbf4ea', '#fffdf5'),
        26,
      ),
    detail: () =>
      join(
        ball([0, -80, 0], [20, 8, 20], '#cdb38c'),
        tube(
          [
            [0, 90, 0],
            [4, 99, 0],
          ],
          5,
          STEM,
        ),
      ),
  },
];
