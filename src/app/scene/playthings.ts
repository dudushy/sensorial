import type { Skin } from './skin';
import { BufferGeometry, Vector3 } from '../engine';
import { starShape } from './accessories';
import { Character, around, polygon, shaded } from './character';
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
  spike,
  step,
  torus,
  tube,
} from './geometry';
import { arms } from './arms';
import { lifted, rig, whirled } from './limbs';

const { PI, abs, atan2, cos, floor, hypot, max, sin, min } = Math;

const PLASTIC: Skin = { surface: 'plastic', roughness: 0.14 };
const PLUSH: Skin = {
  surface: 'plush',
  roughness: 0.9,
  mottle: { scale: 6, strength: 0.12 },
  fuzz: 0.5,
};
/** Orelha de pelúcia: balança com o corpo, com a parte clara junto. */
const flop = (geometry: BufferGeometry, at: Point, side: number, length = 46) =>
  rig(geometry, 'ear', { at, axis: [0.12, 0, side * 0.16], phase: side * 0.13, length });
const RAINBOW = [0, 45, 100, 160, 210, 280];

const wheel = (x: number, y: number, z: number, radius: number) =>
  whirled(
    join(
      ball([x, y, z], [9, radius, radius], '#2f3340', 24),
      ball([x + Math.sign(x) * 6, y, z], [5, radius * 0.5, radius * 0.5], '#ffd23f', 16),
      // Raios, para dar para ver que ela gira.
      ...[0, 1, 2].map((spoke) =>
        box([5, radius * 1.5, radius * 0.2], '#ffd23f', 1)
          .rotateX((spoke * PI) / 3)
          .translate(x + Math.sign(x) * 5, y, z),
      ),
    ),
    [x, y, z],
    [2, 0, 0],
  );

/** Direções dos doze vértices de um icosaedro: os gomos pretos da bola de futebol. */
const PENTAGONS = (() => {
  const golden = (1 + Math.sqrt(5)) / 2;
  return [-1, 1].flatMap((a) =>
    [-golden, golden].flatMap((b) => [
      new Vector3(0, a, b).normalize(),
      new Vector3(a, b, 0).normalize(),
      new Vector3(b, 0, a).normalize(),
    ]),
  );
})();

/** Brinquedos que dançam. */
export const PLAYTHINGS: Character[] = [
  {
    name: 'bola de praia',
    family: 'bola',
    hues: [0, 60, 180],
    faces: [{ x: 0, y: -4, scale: 1 }],
    clip: [44, 52],
    skin: PLASTIC,
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => [x * 86, y * 86, z * 86],
        (_, { x, y, z }) => {
          if (y > 0.95) return mix('#ffffff', '#ffffff', 0);
          const slice = floor((atan2(x, z) / (PI * 2) + 0.5 + 1 / 12) * 6) % 6;
          return mix(
            ['#ff4d5e', '#ffffff', '#ffd23f', '#ffffff', '#3fa7ff', '#ffffff'][slice],
            '#ffffff',
            0,
          );
        },
        40,
      ),
    detail: () => null,
  },
  {
    name: 'bola de futebol',
    family: 'bola',
    hues: [0],
    faces: [{ x: 0, y: -2, scale: 0.94 }],
    clip: [46, 50],
    skin: { surface: 'leather', roughness: 0.3 },
    clean: true,
    body: () => ball([0, 0, 0], 86, '#fbfbff', 40),
    detail: () =>
      join(
        ...PENTAGONS.filter(({ z }) => z < 0.8).map(({ x, y, z }) =>
          disc(24, 7, '#2a2d3a', 2)
            .translate(0, 0, 82.5)
            .rotateX(-Math.asin(y))
            .rotateY(atan2(x, z)),
        ),
      ),
  },
  {
    name: 'bola de basquete',
    family: 'bola',
    hues: [0, 200],
    faces: [{ x: 0, y: -20, scale: 0.84 }],
    clip: [48, 48],
    skin: { surface: 'leather', roughness: 0.6, pores: { cell: 6, radius: 2.4, depth: -0.6 } },
    clean: true,
    body: () => ball([0, 0, 0], 86, ({ y }) => mix('#d9601a', '#ff8f3a', (y + 86) / 172), 36),
    detail: () =>
      join(
        torus(85.5, 2.4, '#3a2016'),
        torus(85.5, 2.4, '#3a2016')
          .rotateX(PI / 2)
          .translate(0, 0.01, 0)
          .rotateX(-0.45),
        ...[-1, 1].map((side) =>
          torus(70, 2.4, '#3a2016')
            .rotateY(PI / 2)
            .translate(side * 50, 0, 0),
        ),
      ),
  },
  {
    name: 'bloco de montar',
    family: 'bloco',
    hues: RAINBOW,
    faces: [{ x: 0, y: -18, scale: 0.94 }],
    clip: [60, 22],
    skin: PLASTIC,
    clean: true,
    body: () =>
      join(
        box([160, 108, 96], '#ff3b45', 7).translate(0, -18, 0),
        ...[-46, 0, 46].flatMap((x) =>
          [-22, 24].map((z) =>
            lathe(
              [
                [0, 30],
                [17, 30],
                [17, 50],
                [15, 53],
                [0, 53],
              ],
              '#ff5a5e',
              { smooth: false, sides: 24 },
            ).translate(x, 0, z),
          ),
        ),
      ),
    detail: () => null,
  },
  {
    name: 'dado',
    family: 'bloco',
    hues: RAINBOW,
    faces: [{ x: 0, y: 0, scale: 0.92 }],
    clip: [46, 48],
    skin: PLASTIC,
    clean: true,
    body: () => box([134, 134, 124], '#ff8a3d', 20),
    detail: () => {
      const dot = (x: number, y: number, z: number, size: Point) =>
        ball([x, y, z], size, '#ffffff', 16);
      return join(
        ...[-32, 0, 32].map((at) => dot(at, 66, at, [12, 3, 12])),
        ...[-1, 1].flatMap((side) =>
          [-30, 30].flatMap((y) => [-28, 28].map((z) => dot(side * 66, y, z, [3, 12, 12]))),
        ),
        dot(0, 0, -61, [16, 16, 3]),
        dot(0, -66, 0, [14, 3, 14]),
      );
    },
  },
  {
    name: 'torre de argolas',
    hues: [0, 120, 240],
    faces: [{ x: 0, y: -48, scale: 0.72 }],
    clip: [54, -22],
    skin: PLASTIC,
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => [x * 90, Math.sign(y) * abs(y) ** 0.7 * 34 - 50, z * 84],
        () => mix('#ff4d5e', '#ff4d5e', 0),
        24,
      ),
    detail: () =>
      join(
        ...[
          { y: -2, radius: 50, color: '#ff9f1c' },
          { y: 24, radius: 40, color: '#ffd23f' },
          { y: 47, radius: 30, color: '#43c97f' },
          { y: 67, radius: 20, color: '#3fa7ff' },
        ].map(({ y, radius, color }, index) =>
          // A de cima sai primeiro, e cada uma sobe mais que a de baixo.
          lifted(
            torus(radius, 15, color)
              .rotateX(PI / 2)
              .translate(0, y, 0),
            [index % 2 ? 7 : -7, 9 + index * 10, 0],
            0.8 - index * 0.2,
          ),
        ),
        lifted(ball([0, 88, 0], 13, '#b56cff', 20), [0, 50, 0]),
        lathe(
          [
            [9, -20],
            [9, 84],
          ],
          '#fff0d6',
          { smooth: false, sides: 16 },
        ),
      ),
  },
  {
    name: 'ursinho',
    family: 'pelúcia',
    hues: [0, -14, 180],
    faces: [{ x: 0, y: 28, scale: 0.88 }],
    clip: [42, 74],
    // Já tem laço.
    neck: null,
    skin: PLUSH,
    clean: true,
    trim: 'plush',
    body: () => {
      const fur = '#b9783f';
      return join(
        ball([0, 32, 0], [70, 60, 58], fur, 34),
        ball([0, -52, 0], [56, 46, 48], fur, 28),
        ...arms(fur, {
          shoulder: [44, -34, 16],
          elbow: [58, -44, 28],
          wrist: [62, -55, 39],
          thick: 13,
        }),
        ...[-1, 1].map((side) =>
          flop(ball([side * 52, 76, -4], [24, 24, 14], fur, 20), [side * 40, 62, -4], side),
        ),
      );
    },
    detail: () =>
      join(
        ...[-1, 1].map((side) =>
          flop(ball([side * 52, 76, 8], [14, 14, 5], '#f5c9a0', 16), [side * 40, 62, -4], side),
        ),
        ball([0, -52, 18], [36, 32, 34], '#f0cda0', 24),
        ...[-1, 1].map((side) => ball([side * 17, -18, 46], [17, 11, 8], '#e8323f', 16)),
        ball([0, -18, 51], 7, '#ff7a80', 12),
      ),
  },
  {
    name: 'coelhinho',
    family: 'pelúcia',
    hues: [0, 200, 60],
    faces: [{ x: 0, y: 4, scale: 0.86 }],
    clip: [42, 42],
    neck: [0, -44, 0.8],
    skin: PLUSH,
    clean: true,
    trim: 'plush',
    body: () => {
      const fur = '#ffe3ea';
      return join(
        ball([0, 6, 0], [64, 52, 54], fur, 32),
        ball([0, -62, 0], [50, 38, 44], fur, 26),
        ...arms(fur, { shoulder: [37, -44, 16], elbow: [50, -54, 29], wrist: [54, -65, 40] }),
        flop(
          ball([0, 0, 0], [14, 40, 10], fur, 22).rotateZ(-0.16).translate(28, 66, -6),
          [22, 38, -6],
          1,
          64,
        ),
        flop(
          ball([0, 0, 0], [14, 34, 10], fur, 22).rotateZ(0.42).translate(-32, 60, -6),
          [-22, 38, -6],
          -1,
          60,
        ),
      );
    },
    detail: () =>
      join(
        flop(
          ball([0, 0, 0], [7, 30, 4], '#ff9ab8', 16).rotateZ(-0.16).translate(28, 66, 2),
          [22, 38, -6],
          1,
          64,
        ),
        flop(
          ball([0, 0, 0], [7, 25, 4], '#ff9ab8', 16).rotateZ(0.42).translate(-32, 60, 2),
          [-22, 38, -6],
          -1,
          60,
        ),
        ball([0, -62, 16], [30, 26, 32], '#fffaf6', 20),
        ball([0, -62, -46], 15, '#ffffff', 16),
      ),
  },
  {
    name: 'gatinho',
    family: 'pelúcia',
    hues: [0, 170, 240],
    faces: [{ x: 0, y: 20, scale: 0.88 }],
    clip: [30, 66],
    neck: [0, -40, 0.8],
    skin: { ...PLUSH, streaks: { frequency: 6, strength: 0.4, color: '#d9701c' } },
    clean: true,
    trim: 'plush',
    body: () => {
      const fur = '#ffa94d';
      return join(
        ball([0, 24, 0], [72, 58, 56], fur, 34),
        ball([0, -58, 0], [50, 42, 44], fur, 26),
        ...arms(fur, { shoulder: [38, -40, 16], elbow: [51, -50, 28], wrist: [55, -61, 39] }),
        ...[-1, 1].map((side) =>
          flop(
            spike([side * 40, 58, 0], [side * 0.3, 1, 0], 38, 23, 14, () => mix(fur, fur, 0)),
            [side * 38, 54, 0],
            side,
          ),
        ),
      );
    },
    detail: () =>
      join(
        ...[-1, 1].map((side) =>
          flop(
            spike([side * 41, 60, 7], [side * 0.3, 1, 0], 25, 13, 8, () =>
              mix('#ffc4d0', '#ffc4d0', 0),
            ),
            [side * 38, 54, 0],
            side,
          ),
        ),
        ball([0, -58, 16], [30, 28, 32], '#fff5e9', 20),
        rig(
          tube(
            [
              [30, -80, -34],
              [70, -66, -40],
              [84, -30, -36],
              [74, -6, -34],
            ],
            9,
            '#ffa94d',
          ),
          'tail',
          { at: [34, -78, -34], axis: [0.1, 0.34, 0.34], length: 90 },
        ),
      ),
  },
  {
    name: 'pião',
    hues: RAINBOW,
    faces: [{ x: 0, y: 4, scale: 0.72 }],
    clip: [54, 28],
    skin: PLASTIC,
    clean: true,
    body: () =>
      lathe(
        [
          [0, -92],
          [18, -74],
          [62, -40],
          [82, -6],
          [80, 20],
          [56, 44],
          [16, 54],
          [0, 54],
        ],
        ({ y }) =>
          y > 38 || y < -34
            ? mix('#ffd23f', '#ffd23f', 0)
            : mix('#ff4d8d', '#ff6fa3', (y + 30) / 60),
        { sides: 48 },
      ),
    detail: () =>
      join(
        spike([0, -80, 0], [0, -1, 0], 20, 8, 8, () => mix('#dfe6f2', '#dfe6f2', 0)),
        lathe(
          [
            [9, 50],
            [7, 78],
            [0, 78],
          ],
          '#dfe6f2',
          { smooth: false, sides: 16 },
        ),
        ball([0, 86, 0], [15, 12, 15], '#ff9f1c', 18),
        torus(82, 5, '#ffffff')
          .rotateX(PI / 2)
          .translate(0, 34, 0)
          .scale(0.86, 1, 0.86),
      ),
  },
  {
    name: 'foguete',
    hues: [0, 50, 200, 270],
    faces: [{ x: 0, y: -10, scale: 0.78 }],
    clip: [26, 40],
    skin: PLASTIC,
    clean: true,
    body: () =>
      lathe(
        [
          [0, -78],
          [38, -78],
          [54, -40],
          [57, 0],
          [46, 44],
          [22, 80],
          [0, 98],
        ],
        ({ y }) => mix('#f6f8ff', '#ff3b52', step(42, 48, y)),
        { sides: 44 },
      ),
    detail: () => {
      const fin = (angle: number) =>
        slab(
          polygon([
            [44, -10],
            [90, -62],
            [88, -92],
            [34, -72],
          ]),
          11,
          '#ff3b52',
          4,
        ).rotateY(angle);
      return join(
        fin(0),
        fin(PI),
        fin(PI / 2),
        torus(50, 4, '#ffd23f')
          .rotateX(PI / 2)
          .translate(0, 36, 0),
        lathe(
          [
            [30, -92],
            [36, -76],
          ],
          '#5a6275',
          { smooth: false, sides: 24 },
        ),
        // O fogo dorme dentro do casco e sai no salto.
        lifted(
          blob(
            ({ x, y, z }) => [
              x * 22 * (1 + 0.7 * min(0, y)),
              y > 0 ? y * 8 - 62 : y * 27 - 62,
              z * 22 * (1 + 0.7 * min(0, y)),
            ],
            ({ y }) => mix('#ff5a1f', '#ffe066', (y + 90) / 30),
            14,
          ),
          [0, -40, 0],
        ),
      );
    },
  },
  {
    name: 'trenzinho',
    hues: [0, 60, 130, 220],
    faces: [{ x: 0, y: -2, scale: 0.82 }],
    clip: [32, 36],
    neck: null,
    skin: PLASTIC,
    clean: true,
    body: () =>
      join(
        disc(56, 104, '#2f8fff', 7).translate(0, -2, 10),
        box([146, 40, 100], '#1f6fd9', 8).translate(0, -58, -4),
        box([132, 140, 40], '#2f8fff', 8).translate(0, 14, -48),
      ),
    detail: () =>
      join(
        torus(57, 5, '#ffd23f').translate(0, -2, 54),
        lathe(
          [
            [11, 48],
            [12, 76],
            [22, 92],
            [18, 94],
            [0, 92],
          ],
          '#ff4d5e',
          { smooth: false, sides: 24 },
        ).translate(0, 0, 34),
        box([148, 12, 58], '#ff4d5e', 5).translate(0, 88, -48),
        slab(
          polygon([
            [-62, -96],
            [62, -96],
            [38, -70],
            [-38, -70],
          ]),
          16,
          '#ffd23f',
          3,
        ).translate(0, 0, 52),
        ...[-1, 1].flatMap((side) => [
          wheel(side * 74, -74, 26, 23),
          wheel(side * 74, -74, -32, 23),
        ]),
      ),
  },
  {
    name: 'carrinho',
    hues: [0, 45, 130, 210, 280],
    faces: [{ x: 0, y: -16, scale: 0.84 }],
    clip: [56, 14],
    skin: { roughness: 0.08 },
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => {
            const square = (value: number) => Math.sign(value) * abs(value) ** 0.5;
            return [square(x) * 92, square(y) * 44 - 20, square(z) * 56];
          },
          shaded('#c9182f', '#ff3b45', '#ff6a5e'),
          26,
        ),
        blob(
          ({ x, y, z }) => [
            Math.sign(x) * abs(x) ** 0.6 * 66,
            max(0, y) ** 0.6 * 58 + 14,
            Math.sign(z) * abs(z) ** 0.6 * 46,
          ],
          shaded('#c9182f', '#ff3b45', '#ff6a5e'),
          20,
        ),
      ),
    detail: () =>
      join(
        ball([0, 38, 34], [52, 22, 15], '#bfeaff', 24),
        ...[-1, 1].map((side) => ball([side * 68, -18, 46], [15, 15, 13], '#fff6c9', 18)),
        box([176, 13, 18], '#dfe6f2', 5).translate(0, -58, 48),
        ...[-1, 1].flatMap((side) => [
          wheel(side * 78, -62, 30, 25),
          wheel(side * 78, -62, -30, 25),
        ]),
      ),
  },
  {
    name: 'robô',
    hues: [0, 60, 150, 230],
    faces: [{ x: 0, y: 26, scale: 0.9 }],
    clip: [54, 62],
    skin: { surface: 'metal', roughness: 0.18 },
    clean: true,
    body: () =>
      join(
        box([142, 104, 92], '#6ec6ff', 16).translate(0, 26, 0),
        box([104, 62, 74], '#4aa8ee', 12).translate(0, -62, 0),
        // Pescoço sanfonado.
        ...[-22, -29].map((y) =>
          torus(33, 5, '#4aa8ee')
            .rotateX(PI / 2)
            .translate(0, y, 0),
        ),
      ),
    detail: () =>
      join(
        // Botões de sintonia no lugar das orelhas, que giram de um clique ao outro.
        ...[-1, 1].map((side) =>
          rig(
            join(
              lathe(
                [
                  [0, 0],
                  [19, 0],
                  [19, 12],
                  [11, 18],
                  [0, 18],
                ],
                '#ffd23f',
                { smooth: false, sides: 24 },
              )
                .rotateZ((-side * PI) / 2)
                .translate(side * 70, 26, 0),
              box([9, 32, 7], '#ff4d5e', 2.5).translate(side * 90, 26, 0),
            ),
            'servo',
            { at: [side * 70, 26, 0], axis: [side * 0.8, 0, 0], phase: side * 0.25 },
          ),
        ),
        // Antena de mola, com a lâmpada na ponta.
        rig(
          join(
            tube(
              Array.from({ length: 25 }, (_, index): Point => [
                cos(index * 0.79) * 5,
                75 + index * 0.78,
                sin(index * 0.79) * 5,
              ]),
              1.9,
              '#c3ccd9',
              72,
            ),
            ball([0, 99, 0], 9, '#ff4d5e', 16),
          ),
          'antenna',
          { at: [0, 75, 0], axis: [0.1, 0, 0.3], length: 20 },
        ),
        // Parafusos dos cantos.
        ...[-1, 1].flatMap((side) =>
          [-14, 66].map((y) => ball([side * 61, y, 45], [4, 4, 3], '#dfe8f2', 10)),
        ),
        // Chave de corda, que gira sozinha.
        rig(
          join(
            tube(
              [
                [48, -62, 0],
                [70, -62, 0],
              ],
              4,
              '#c3ccd9',
            ),
            ...[-1, 1].map((side) => torus(8, 3.4, '#ffd23f').translate(76, -62 + side * 10, 0)),
          ),
          'servo',
          { at: [60, -62, 0], axis: [1.3, 0, 0] },
        ),
        // Medidor com ponteiro.
        disc(13, 5, '#fff6d8', 1.5).translate(-32, -62, 38),
        torus(13, 2.4, '#c3ccd9').translate(-32, -62, 40),
        rig(box([2.6, 11, 2], '#ff4d5e', 0.6).translate(-32, -60, 42), 'servo', {
          at: [-32, -67, 42],
          axis: [0, 0, 0.7],
          phase: 0.4,
        }),
        ...['#ff4d5e', '#ffd23f', '#43c97f'].map((color, index) =>
          ball([index * 19 - 4, -53, 37], [7, 7, 5], color, 14),
        ),
        ...[0, 1, 2].map((row) => box([46, 3.4, 5], '#22344a', 1).translate(15, -69 - row * 6, 37)),
      ),
  },
  {
    name: 'pipa',
    hues: RAINBOW,
    faces: [{ x: 0, y: 24, scale: 0.72 }],
    clip: [36, 48],
    skin: { surface: 'fabric', roughness: 0.4 },
    clean: true,
    trim: 'fabric',
    body: () =>
      slab(
        polygon([
          [0, -58],
          [70, 26],
          [0, 98],
          [-70, 26],
        ]),
        36,
        ({ x, y }) => mix('#ff5d8f', '#ffb03a', step(-40, 40, x + y - 24)),
        7,
      ),
    detail: () =>
      rig(
        join(
          tube(
            [
              [0, -54, 0],
              [18, -68, 0],
              [-12, -82, 0],
              [14, -97, 0],
            ],
            2.4,
            '#ffffff',
            24,
          ),
          ...(
            [
              [17, -69, '#4cc9f0'],
              [-10, -83, '#ffd23f'],
              [12, -96, '#80ed99'],
            ] as const
          ).flatMap(([x, y, color]) =>
            [-1, 1].map((side) => ball([x + side * 9, y, 2], [9, 6, 4], color, 12)),
          ),
        ),
        'cloth',
        { at: [0, -54, 0], axis: [0.12, 0, 0.4], length: 44 },
      ),
  },
  {
    name: 'boneca russa',
    hues: [0, 50, 140, 220, 280],
    faces: [{ x: 0, y: 42, scale: 0.62 }],
    clip: [26, 76],
    skin: { roughness: 0.1 },
    clean: true,
    body: () =>
      join(
        lathe(
          [
            [0, -96],
            [54, -96],
            [64, -78],
            [70, -62],
            [72.5, -45],
            [72, -28],
            [0, -28],
          ],
          ({ y }) => mix('#d91f4a', '#ff4d6e', (y + 96) / 190),
          { smooth: false, sides: 44 },
        ),
        // A metade de cima se abre e mostra a bonequinha de dentro.
        lifted(
          join(
            lathe(
              [
                [0, -28],
                [72, -28],
                [70, -18],
                [62, -4],
                [55, 10],
                [51, 26],
                [49, 44],
                [46, 60],
                [40, 76],
                [28, 89],
                [14, 96],
                [0, 98],
              ],
              ({ y }) => mix('#d91f4a', '#ff4d6e', (y + 96) / 190),
              { smooth: false, sides: 44 },
            ),
            ball([0, 42, 16], [42, 40, 38], '#ffe0c4', 28),
          ),
          [0, 62, 0],
        ),
      ),
    detail: () =>
      join(
        // A bonequinha.
        blob(
          ({ x, y, z }) => {
            const slim = 1 - 0.3 * max(0, y);
            return [x * 40 * slim, y * 40 - 18, z * 40 * slim];
          },
          ({ y }) => mix('#3fa7ff', '#8fd3ff', (y + 58) / 80),
          20,
        ),
        ball([0, 2, 12], [20, 17, 22], '#ffe0c4', 18),
        ...[-1, 1].map((side) => ball([side * 7, 5, 31.5], [2.4, 3.2, 2.4], '#2b2430', 10)),
        ball([0, -3, 33], [3.6, 1.8, 1.8], '#e8324f', 10),
        // Flor no avental.
        ...around(6, (angle) =>
          ball([cos(angle) * 17, sin(angle) * 17 - 44, 66], [11, 11, 6], '#ffd23f', 14),
        ),
        ball([0, -44, 70], [10, 10, 5], '#ffffff', 14),
        ...[-1, 1].map((side) =>
          ball([side * 34, -58, 56], [9, 17, 6], '#5fcf6a', 14).rotateZ(side * -0.02),
        ),
        torus(70, 4, '#ffd23f')
          .rotateX(PI / 2)
          .translate(0, -80, 0)
          .scale(0.9, 1, 0.9),
      ),
  },
  {
    name: 'barquinho',
    hues: RAINBOW,
    faces: [{ x: 0, y: -44, scale: 0.74 }],
    clip: [68, -20],
    skin: PLASTIC,
    clean: true,
    trim: 'fabric',
    body: () =>
      blob(
        ({ x, y, z }) => {
          const down = max(0, -y);
          return [
            x * 98 * (1 - 0.3 * down * down),
            Math.min(y, 0.1) * 80 - 10,
            z * 58 * (1 - 0.35 * down * down),
          ];
        },
        ({ y }) => mix('#ff4d5e', '#ffffff', step(-14, -10, y)),
        32,
      ),
    detail: () =>
      join(
        tube(
          [
            [0, -10, 0],
            [0, 94, 0],
          ],
          4,
          '#a8622a',
        ),
        rig(
          join(
            slab(
              polygon([
                [2, 0],
                [72, 0],
                [2, 86],
              ]),
              9,
              '#ffd23f',
              3,
            ),
            slab(starShape(12), 6, '#ffffff', 2).translate(28, 24, 6),
          ),
          'cloth',
          { at: [0, 30, 0], axis: [0, 0.26, 0], length: 80 },
        ),
        rig(
          slab(
            polygon([
              [-2, 8],
              [-52, 8],
              [-2, 74],
            ]),
            9,
            '#4cc9f0',
            3,
          ),
          'cloth',
          { at: [0, 30, 0], axis: [0, -0.26, 0], phase: 0.3, length: 80 },
        ),
        rig(ball([10, 94, 0], [12, 7, 3], '#ff5d8f', 14), 'cloth', {
          at: [0, 94, 0],
          axis: [0, 0.5, 0.1],
          length: 22,
        }),
      ),
  },
  {
    name: 'estrela de pelúcia',
    family: 'pelúcia',
    hues: [0, 150, 220, 290],
    faces: [{ x: 0, y: -6, scale: 0.76 }],
    clip: [28, 38],
    skin: PLUSH,
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => {
          const angle = atan2(x, y);
          const reach = 74 + 26 * cos(angle * 5) * hypot(x, y);
          return [x * reach, y * reach, z * 44];
        },
        shaded('#f5a91c', '#ffcf3a', '#ffe680'),
        30,
      ),
    detail: () => null,
  },
];
