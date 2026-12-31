import type { Skin } from './skin';
import { BufferGeometry, Shape } from '../engine';
import { Character, around, curved, mirrored } from './character';
import {
  Point,
  ball,
  blob,
  box,
  disc,
  join,
  lathe,
  mix,
  slab,
  step,
  torus,
  tube,
} from './geometry';
import { beaten, pressed, rig } from './limbs';

const { PI, abs, atan2, cos, sin } = Math;

const WOOD: Skin = {
  surface: 'wood',
  roughness: 0.3,
  streaks: { frequency: 5, strength: 0.4, color: '#8a4a1c' },
};
const LACQUER: Skin = { surface: 'plastic', roughness: 0.14 };
const GOLD = '#ffc63d';
const STEEL = '#dfe6f2';

/** Aro deitado, em volta do eixo vertical. */
const hoop = (radius: number, thickness: number, y: number, paint: string): BufferGeometry =>
  torus(radius, thickness, paint)
    .rotateX(PI / 2)
    .translate(0, y, 0);

/** Baqueta que toca sozinha, no tempo da música: `swing` é o giro da batida. */
const stick = (from: Point, to: Point, tip: string, swing: Point, phase = 0): BufferGeometry =>
  rig(join(tube([from, to], 4, '#e6bd80'), ball(to, 9, tip, 14)), 'strike', {
    at: from,
    axis: swing,
    phase,
  });

const strings = (xs: number[], bottom: number, top: number, z: number): BufferGeometry[] =>
  xs.map((x) =>
    tube(
      [
        [x * 1.3, bottom, z],
        [x, top, z],
      ],
      0.9,
      STEEL,
      4,
    ),
  );

/** Braço e mão do instrumento de corda, com as tarraxas. */
const neck = (from: number, to: number, width: number, z: number): BufferGeometry =>
  join(
    box([width, to - from, 12], '#5c3018', 4).translate(0, (from + to) / 2, z),
    ...[0.15, 0.35, 0.55, 0.75, 0.95].map((along) =>
      box([width, 2, 14], STEEL, 0.8).translate(0, from + (to - from) * along, z),
    ),
    box([width * 1.5, 22, 12], '#7a4222', 5).translate(0, to + 6, z - 2),
    ...[-1, 1].flatMap((side) =>
      [0, 12].map((y) => ball([side * width * 0.95, to + y, z - 2], [5, 4, 4], GOLD, 10)),
    ),
  );

export const INSTRUMENTS: Character[] = [
  {
    name: 'tambor',
    hues: [0, 45, 130, 210, 280],
    faces: [{ x: 0, y: -18, scale: 0.94 }],
    clip: [54, 14],
    skin: LACQUER,
    clean: true,
    body: () =>
      lathe(
        [
          [0, -78],
          [82, -78],
          [82, 40],
          [0, 40],
        ],
        ({ y }) => mix('#c9182f', '#ff4a55', (y + 78) / 118),
        { smooth: false, sides: 56 },
      ),
    detail: () =>
      join(
        hoop(83, 7, -74, GOLD),
        hoop(83, 7, 36, GOLD),
        ball([0, 38, 0], [80, 6, 80], '#fff6e0', 30),
        // Cordas em zigue-zague, fora do rosto.
        ...around(9, (angle, index) => {
          const a = 0.9 + angle * 0.72,
            b = 0.9 + ((index + 1) / 9) * PI * 2 * 0.72;
          const at = (turn: number, y: number): Point => [sin(turn) * 85, y, cos(turn) * 85];
          return tube(
            [at(a, index % 2 ? 30 : -68), at(b, index % 2 ? -68 : 30)],
            2.6,
            '#fff6e0',
            4,
          );
        }),
        stick([-64, 43, 20], [40, 70, -6], '#ff9f1c', [0, 0, 0.3]),
        stick([64, 43, 20], [-40, 77, 6], '#4cc9f0', [0, 0, -0.3], 0.5),
      ),
  },
  {
    name: 'atabaque',
    family: 'tambor',
    hues: [0, -10, 12],
    faces: [{ x: 0, y: 16, scale: 0.84 }],
    clip: [40, 42],
    skin: WOOD,
    clean: true,
    body: () =>
      lathe(
        [
          [40, -97],
          [42, -92],
          [34, -56],
          [44, -22],
          [66, 18],
          [68, 50],
          [60, 72],
          [0, 74],
        ],
        ({ y }) => mix('#a8561f', '#d98a3f', (y + 97) / 160),
      ),
    detail: () =>
      join(
        ball([0, 74, 0], [60, 9, 60], '#fff0d0', 28),
        hoop(63, 5, 66, STEEL),
        hoop(43, 5, -90, STEEL),
        ...around(6, (angle) =>
          tube(
            [
              [sin(angle + 0.5) * 68, 66, cos(angle + 0.5) * 68],
              [sin(angle + 0.5) * 74, 34, cos(angle + 0.5) * 74],
            ],
            3,
            STEEL,
            4,
          ),
        ),
      ),
  },
  {
    name: 'violão',
    hues: [0, -12, 10],
    faces: [{ x: 0, y: -52, scale: 0.8 }],
    clip: [34, 2],
    skin: WOOD,
    clean: true,
    body: () =>
      slab(
        mirrored([
          [18, -98],
          [52, -86],
          [64, -54],
          [50, -22],
          [38, -6],
          [44, 14],
          [38, 32],
          [16, 38],
        ]),
        50,
        '#e39a45',
        5,
      ),
    detail: () =>
      join(
        slab(
          mirrored([
            [18, -100],
            [54, -88],
            [67, -54],
            [53, -22],
            [41, -6],
            [47, 15],
            [40, 34],
            [16, 40],
          ]),
          42,
          '#7a3f1a',
          4,
        ),
        disc(13, 4, '#3a1c0c', 1).translate(0, 8, 25),
        torus(15, 2, '#fff0d0').translate(0, 8, 26),
        neck(24, 82, 15, 26),
        ...strings([-4, -1.4, 1.4, 4], 2, 88, 34),
      ),
  },
  {
    name: 'guitarra',
    family: 'violão',
    hues: [0, 45, 150, 210, 280],
    faces: [{ x: -2, y: -48, scale: 0.78 }],
    clip: [-34, -2],
    skin: { roughness: 0.08 },
    clean: true,
    body: () =>
      slab(
        curved([
          [0, -97],
          [48, -86],
          [62, -52],
          [44, -18],
          [54, 10],
          [40, 20],
          [22, 0],
          [-20, 2],
          [-36, 34],
          [-52, 26],
          [-48, -14],
          [-62, -50],
          [-46, -86],
        ]),
        36,
        ({ y }) => mix('#c9142e', '#ff4f4a', (y + 97) / 110),
        8,
      ),
    detail: () =>
      join(
        neck(-6, 82, 14, 18),
        ...strings([-4, -1.4, 1.4, 4], -12, 88, 26),
        box([30, 7, 8], '#22242c', 2).translate(0, -10, 19),
        ...[-34, -46, -20].map((y, index) =>
          ball([50 - index * 3, y - 24, 17], [5, 5, 4], GOLD, 12),
        ),
      ),
  },
  {
    name: 'violino',
    family: 'violão',
    hues: [0, -10],
    faces: [{ x: 0, y: -50, scale: 0.7 }],
    clip: [30, 4],
    skin: {
      surface: 'wood',
      roughness: 0.16,
      streaks: { frequency: 6, strength: 0.4, color: '#7a2f10' },
    },
    clean: true,
    body: () =>
      slab(
        mirrored([
          [16, -94],
          [46, -84],
          [55, -54],
          [44, -30],
          [30, -14],
          [40, 6],
          [36, 28],
          [14, 36],
        ]),
        40,
        '#c4622a',
        9,
      ),
    detail: () =>
      join(
        neck(18, 84, 12, 22),
        ...strings([-3, -1, 1, 3], -10, 90, 30),
        box([26, 5, 10], '#f0d0a0', 2).translate(0, -10, 22),
        ...[-1, 1].map((side) =>
          tube(
            [
              [side * 22, 14, 21],
              [side * 18, 6, 21],
              [side * 23, -4, 21],
              [side * 19, -12, 21],
            ],
            1.8,
            '#3a1408',
          ),
        ),
        // O arco toca as cordas, para lá e para cá.
        rig(
          join(
            tube(
              [
                [-66, 10, 33],
                [8, 5, 40],
                [82, -3, 33],
              ],
              2.6,
              '#7a3f1a',
            ),
            tube(
              [
                [-65, 9, 33],
                [81, -3, 33],
              ],
              1.6,
              '#fff6e0',
              3,
            ),
          ),
          'glide',
          { at: [0, 0, 0], axis: [23, -2, 0] },
        ),
      ),
  },
  {
    name: 'maraca',
    hues: [0, 60, 130, 200, 280],
    faces: [{ x: 0, y: 34, scale: 0.88 }],
    clip: [38, 66],
    skin: { roughness: 0.2 },
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => [x * 62, y * 64 + 34, z * 62],
        (_, { x, y, z }) => {
          if (abs(y) < 0.6) return mix('#ff7a2f', '#ff9a4a', y + 0.5);
          const zigzag = abs(y) - 0.76 + 0.06 * sin(atan2(x, z) * 12);
          return mix('#ffe04d', '#2fb8a8', step(-0.03, 0.03, zigzag));
        },
        32,
      ),
    detail: () =>
      join(
        lathe(
          [
            [0, -100],
            [13, -96],
            [9, -84],
            [8, -44],
            [15, -24],
          ],
          ({ y }) => mix('#8a4a1c', '#d99a52', (y + 100) / 70),
          { sides: 20 },
        ),
        hoop(12, 3.5, -34, '#e8323f'),
      ),
  },
  {
    name: 'pandeiro',
    hues: [0, 130, 210, 280],
    faces: [{ x: 0, y: 0, scale: 0.92 }],
    clip: [54, 54],
    skin: { surface: 'leather', roughness: 0.3 },
    clean: true,
    body: () =>
      join(
        disc(80, 36, '#fff4dc', 4),
        torus(82, 11, ({ z }) => mix('#c9182f', '#ff5a4a', (z + 11) / 22), 1.7),
      ),
    detail: () =>
      join(
        ...around(7, (angle) => {
          const turn = angle + PI / 2;
          const at = (z: number): Point => [cos(turn) * 91, sin(turn) * 91, z];
          // As platinelas chacoalham.
          return pressed(
            join(...[-6, 5].map((z) => ball(at(z), [13, 13, 3], GOLD, 18))),
            [cos(turn) * 4, sin(turn) * 4, 0],
            angle,
          );
        }),
        ...[0, 1].map((side) =>
          tube(
            [
              [60, -57, 0],
              [84 + side * 12, -86 + side * 10, 6],
              [90 + side * 8, -100 + side * 14, 0],
            ],
            2.6,
            side ? '#4cc9f0' : '#ffd23f',
          ),
        ),
      ),
  },
  {
    name: 'sino',
    hues: [0, -12, 160],
    faces: [{ x: 0, y: -16, scale: 0.84 }],
    clip: [32, 34],
    // Já tem laço.
    neck: null,
    skin: { surface: 'metal', roughness: 0.1 },
    clean: true,
    body: () =>
      lathe(
        [
          [0, -58],
          [86, -62],
          [88, -54],
          [70, -30],
          [60, 14],
          [46, 48],
          [16, 62],
          [0, 63],
        ],
        ({ y }) => mix('#d98f12', '#ffdc5c', (y + 62) / 100),
        { sides: 48 },
      ),
    detail: () =>
      join(
        beaten(ball([0, -70, 0], 17, '#b8740f'), [0, 0, 0], [0, 0, 0.3]),
        torus(11, 4, '#d98f12').translate(0, 72, 0),
        ...[-1, 1].map((side) => ball([side * 26, 74, 6], [22, 15, 9], '#e8323f')),
        ball([0, 72, 12], 9, '#ff7a80', 14),
        ...[-1, 1].map((side) =>
          tube(
            [
              [side * 6, 66, 14],
              [side * 18, 50, 40],
              [side * 28, 40, 48],
            ],
            4,
            '#e8323f',
          ),
        ),
      ),
  },
  {
    name: 'triângulo',
    hues: [0, 40, 190],
    faces: [{ x: 0, y: -54, scale: 0.6 }],
    clip: [60, -40],
    skin: { surface: 'metal', roughness: 0.08 },
    clean: true,
    body: () =>
      join(
        tube(
          [
            [-86, -56, 0],
            [86, -56, 0],
          ],
          14,
          '#c9d6ea',
          20,
        ),
        tube(
          [
            [-86, -56, 0],
            [0, 84, 0],
          ],
          13,
          '#e6eefb',
          20,
        ),
        tube(
          [
            [86, -40, 0],
            [8, 78, 0],
          ],
          13,
          '#e6eefb',
          20,
        ),
        // Plaquinha para o rosto.
        ball([0, -54, 4], [48, 34, 22], '#dfe9f8', 28),
      ),
    detail: () =>
      join(
        torus(9, 2.6, '#e8323f').translate(0, 98, 0),
        // A vareta bate no triângulo.
        rig(
          join(
            tube(
              [
                [-24, 30, 19],
                [54, 6, 16],
              ],
              5,
              STEEL,
            ),
            ball([-26, 31, 19], 9, '#e8323f', 14),
          ),
          'strike',
          { at: [54, 6, 16], axis: [0, 0.32, 0] },
        ),
      ),
  },
  {
    name: 'xilofone',
    hues: [0, 170, 250],
    faces: [{ x: 0, y: -50, scale: 0.78 }],
    clip: [70, -26],
    skin: WOOD,
    clean: true,
    body: () => box([172, 78, 50], '#e8a552', 14).translate(0, -52, 0),
    detail: () =>
      join(
        ...['#f94144', '#f8961e', '#f9c74f', '#90be6d', '#43aa8b', '#4d96ff', '#b56cff'].map(
          (color, index) =>
            join(
              box([20, 104 - index * 8, 18], color, 6).translate(
                index * 25 - 75,
                38 - index * 4,
                10,
              ),
              ball([index * 25 - 75, 78 - index * 8, 20], 3.6, '#ffffff', 8),
              ball([index * 25 - 75, 0, 20], 3.6, '#ffffff', 8),
            ),
        ),
        box([166, 9, 14], '#a8622a', 4).translate(0, 62, -4).rotateZ(-0.16),
        stick([84, -78, 27], [70, 8, 26], '#ff5d8f', [0.4, 0, 0]),
      ),
  },
  {
    name: 'piano',
    hues: [0, 40, 130, 210, 290],
    faces: [{ x: 0, y: 34, scale: 0.84 }],
    clip: [58, 64],
    // Cairia nas teclas.
    neck: null,
    skin: { roughness: 0.08 },
    clean: true,
    body: () =>
      join(
        box([158, 116, 54], '#d9304a', 8).translate(0, 28, -10),
        box([158, 60, 50], '#b81f38', 8).translate(0, -64, -12),
        box([166, 16, 92], '#e8465c', 6).translate(0, -40, 10),
      ),
    detail: () =>
      join(
        ...Array.from({ length: 9 }, (_, index) =>
          pressed(
            box([15.4, 9, 36], '#fffdf7', 2.5).translate(index * 16.4 - 65.6, -30, 34),
            [0, -4.5, 0],
            index * 0.38,
          ),
        ),
        ...[0, 1, 3, 4, 5, 7].map((index) =>
          pressed(
            box([9, 9, 21], '#22242c', 2.5).translate(index * 16.4 - 57.4, -24, 26),
            [0, -4, 0],
            index * 0.38 + 0.5,
          ),
        ),
        ...[-1, 1].map((side) => box([13, 52, 13], '#8f1429', 4).translate(side * 72, -70, 40)),
        box([168, 10, 62], '#8f1429', 4).translate(0, 90, -10),
      ),
  },
  {
    name: 'sanfona',
    hues: [0, 45, 130, 210, 280],
    faces: [{ x: 0, y: -4, scale: 0.8 }],
    clip: [30, 46],
    skin: { surface: 'leather', roughness: 0.3 },
    clean: true,
    body: () =>
      join(
        box([84, 112, 58], '#ff5a55', 8),
        ...[-46, -36, 36, 46].map((x) => box([6, 122, 66], '#c9182f', 2.5).translate(x, 0, 0)),
      ),
    detail: () => {
      const side = (at: number) => box([50, 134, 70], '#fff0d6', 9).translate(at * 70, 0, 0);
      return join(
        side(1),
        side(-1),
        ...[-46, -28, -10, 8, 26, 44].map((y) =>
          box([22, 13, 8], '#ffffff', 3).translate(78, y, 37),
        ),
        ...[-37, -1, 35].map((y) => box([12, 7, 9], '#22242c', 2).translate(72, y, 40)),
        ...[-44, -26, -8, 10, 28, 46].flatMap((y) =>
          [-82, -66].map((x) => ball([x, y, 35], [5, 5, 4], '#4cc9f0', 10)),
        ),
        ...[-20, 0, 20].map((y) =>
          box([84, 2, 60], '#c9182f', 0.8).translate(0, y + 52 - abs(y), 0),
        ),
      );
    },
  },
  {
    name: 'trompete',
    hues: [0, -14, 160],
    faces: [{ x: 0, y: -10, scale: 0.72 }],
    clip: [54, 34],
    skin: { surface: 'metal', roughness: 0.08 },
    clean: true,
    body: () => {
      const bell = new Shape();
      bell.absarc(0, 0, 58, 0, PI * 2, false);
      return join(
        slab(bell, 22, '#ffd24d', 8).translate(0, -10, 16),
        torus(60, 8, '#ffe58a').translate(0, -10, 22),
        lathe(
          [
            [56, 0],
            [34, 18],
            [18, 44],
            [12, 80],
          ],
          '#f0b429',
        )
          .rotateX(-PI / 2)
          .translate(0, -10, 14),
      );
    },
    detail: () =>
      join(
        ...[-24, 0, 24].map((x) =>
          join(
            lathe(
              [
                [0, 2],
                [9, 2],
                [9, 84],
                [0, 84],
              ],
              '#f0b429',
              { smooth: false, sides: 18 },
            ).translate(x, 0, -12),
            pressed(ball([x, 86, -12], [10, 6, 10], '#ffffff', 14), [0, 9, 0], x / 72 + 0.4),
          ),
        ),
        tube(
          [
            [-74, 30, -20],
            [-88, 0, -20],
            [-74, -34, -20],
            [70, -40, -30],
          ],
          6,
          '#f0b429',
          24,
        ),
        tube(
          [
            [-74, 30, -20],
            [84, 34, -24],
          ],
          6,
          '#f0b429',
        ),
        ball([92, 34, -24], [9, 13, 13], '#ffe58a', 16),
      ),
  },
];
