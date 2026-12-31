import type { Skin } from './skin';
import { Vector3 } from '../engine';
import { heartShape } from './accessories';
import { Character, around, mirrored, shaded, sprinkles } from './character';
import {
  Point,
  ball,
  blob,
  box,
  disc,
  join,
  lathe,
  made,
  mix,
  slab,
  spread,
  step,
  torus,
  tube,
} from './geometry';
import { opened, pressed, whirled } from './limbs';

const { PI, abs, atan2, cos, hypot, max, min, sin } = Math;

const BAKED: Skin = { surface: 'crust', roughness: 0.62, mottle: { scale: 11, strength: 0.16 } };
const CREAMY: Skin = { surface: 'cream', roughness: 0.34, mottle: { scale: 26, strength: 0.06 } };
const CANDY: Skin = { surface: 'plastic', roughness: 0.12 };
const PASTEL = [0, 45, 120, 190, 250];

const cherry = (x: number, y: number, z: number) =>
  pressed(
    join(
      ball([x, y, z], 13, '#e01f3d'),
      tube(
        [
          [x, y + 10, z],
          [x + 4, y + 20, z],
          [x + 12, y + 26, z],
        ],
        2.2,
        '#5fae3a',
      ),
    ),
    [0, 18, 0],
  );

/** Copinho de papel plissado. */
const paperCup = (bottom: number, top: number, wide: number, paint: [string, string]) =>
  made(
    'paper',
    blob(
      ({ x, y, z }) => {
        const angle = atan2(x, z);
        const height = min(1, max(-1, y * 1.7));
        const fold = 1 + 0.035 * cos(angle * 18);
        const radius = (wide * (0.78 + 0.22 * (height * 0.5 + 0.5)) * fold) / (hypot(x, z) || 1);
        const inside = min(1, hypot(x, z) / 0.8);
        return [
          x * radius * inside,
          bottom + ((height + 1) / 2) * (top - bottom),
          z * radius * inside,
        ];
      },
      (_, { x, z }) => mix(paint[0], paint[1], cos(atan2(x, z) * 18) * 0.5 + 0.5),
      30,
    ),
  );

export const SWEETS: Character[] = [
  {
    name: 'rosquinha',
    hues: PASTEL,
    faces: [{ x: 0, y: -52, scale: 0.68 }],
    clip: [46, 40],
    skin: { surface: 'cream', roughness: 0.16 },
    clean: true,
    body: () => torus(56, 35, '#ff8fc0').translate(0, 0, 7),
    detail: () =>
      join(
        made(
          'crust',
          torus(56, 38, ({ z }) => mix('#c47a34', '#eab067', (z + 40) / 60)),
        ).translate(0, 0, -5),
        ...sprinkles(
          around(26, (angle, index): Point => {
            const reach = 56 + ((index * 7) % 5) * 7 - 14;
            return [
              cos(angle) * reach,
              sin(angle) * reach,
              7 + Math.sqrt(35 ** 2 - (reach - 56) ** 2),
            ];
          }).filter(([x, y]) => y > -22 || abs(x) > 52),
        ),
      ),
  },
  {
    name: 'rosquinha de chocolate',
    family: 'rosquinha',
    hues: [0],
    faces: [{ x: 0, y: -52, scale: 0.68 }],
    clip: [46, 40],
    skin: { surface: 'chocolate', roughness: 0.14 },
    clean: true,
    trim: 'cream',
    body: () => torus(56, 36, '#6b3a20').translate(0, 0, 6),
    detail: () =>
      join(
        torus(56, 38, '#d9964c').translate(0, 0, -6),
        // Fios de cobertura branca.
        ...[0.1, 0.5, 0.9, 1.3, 1.7, 2.1, 2.5, 2.9].map((angle) =>
          tube(
            [
              [cos(angle) * 26, sin(angle) * 26, 24],
              [cos(angle + 0.1) * 56, sin(angle + 0.1) * 56, 43],
              [cos(angle + 0.2) * 88, sin(angle + 0.2) * 88, 20],
            ],
            2.8,
            '#fff3e0',
          ),
        ),
      ),
  },
  {
    name: 'cupcake',
    hues: PASTEL,
    faces: [{ x: 0, y: -50, scale: 0.76 }],
    clip: [40, 20],
    skin: CREAMY,
    clean: true,
    body: () =>
      join(
        paperCup(-96, -4, 72, ['#38b6d8', '#7fdcf0']),
        // Cobertura em espiral.
        tube(
          Array.from({ length: 40 }, (_, index): Point => {
            const along = index / 39;
            const angle = along * PI * 7;
            const reach = 54 * (1 - along * 0.86);
            return [cos(angle) * reach, 6 + along * 62, sin(angle) * reach];
          }),
          20,
          ({ y }) => mix('#ff9cc8', '#ffd9ec', y / 80),
          110,
        ),
        ball([0, 16, 0], [56, 30, 56], '#ffb3d4'),
      ),
    detail: () =>
      join(
        cherry(0, 82, 0),
        ...sprinkles(
          // Pousado na espiral da cobertura.
          Array.from({ length: 28 }, (_, index): Point => {
            const along = 0.02 + (index / 28) * 0.86;
            const angle = along * PI * 7;
            const reach = 54 * (1 - along * 0.86) + 16;
            return [cos(angle) * reach, 17 + along * 62, sin(angle) * reach];
          }),
        ),
      ),
  },
  {
    name: 'bolinho de chocolate',
    family: 'cupcake',
    hues: [0],
    faces: [{ x: 0, y: 26, scale: 0.82 }],
    clip: [44, 54],
    skin: { ...BAKED, surface: 'crumb' },
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => [x * 86, y > 0 ? y * 70 + 14 : y * 22 + 14, z * 82],
        shaded('#6b3a1c', '#9a5a2e', '#b57440'),
        22,
      ),
    detail: () =>
      join(
        paperCup(-92, 8, 72, ['#f25f5c', '#ff9a8b']),
        ...spread(34)
          .filter(({ x, y, z }) => y > 0.1 && !(z > 0.2 && abs(x) < 0.72 && y < 0.8))
          .map(({ x, y, z }) => ball([x * 85, y * 69 + 14, z * 81], 7, '#3a1d10', 12)),
      ),
  },
  {
    name: 'casquinha',
    family: 'sorvete',
    hues: PASTEL,
    faces: [{ x: 0, y: 26, scale: 0.86 }],
    clip: [38, 60],
    skin: CREAMY,
    clean: true,
    body: () =>
      join(
        ball([0, 30, 0], 62, ({ y }) => mix('#ff8fb8', '#ffc4da', (y + 20) / 110), 34),
        ...around(11, (angle, index) =>
          ball(
            [cos(angle) * 52, -10 - (index % 3) * 5, sin(angle) * 52],
            [17, 15, 17],
            '#ff9cc0',
            14,
          ),
        ),
      ),
    detail: () =>
      join(
        made(
          'crust',
          lathe(
            [
              [0, -100],
              [8, -96],
              [52, -8],
              [44, -4],
            ],
            ({ x, y, z }) => {
              const angle = atan2(x, z) * 6;
              return mix(
                '#c98232',
                '#f0b35e',
                abs(sin(angle + y * 0.09) * sin(angle - y * 0.09)) * 2,
              );
            },
            { smooth: false, sides: 64 },
          ),
        ),
        cherry(0, 82, 0),
      ),
  },
  {
    name: 'taça de sorvete',
    family: 'sorvete',
    hues: PASTEL,
    faces: [{ x: 0, y: 14, scale: 0.74 }],
    clip: [30, 52],
    skin: CREAMY,
    clean: true,
    body: () =>
      join(
        pressed(ball([0, 18, 16], 50, '#ffb0cf', 30), [0, 7, 0], 0.5),
        pressed(ball([-42, 14, -14], 40, '#a8ecc4', 24), [0, 14, 0], 0),
        pressed(ball([42, 14, -14], 40, '#ffe7a3', 24), [0, 14, 0], 0.25),
        pressed(ball([0, 52, -14], 38, '#c9a27e', 24), [0, 10, 0], 0.75),
      ),
    detail: () =>
      join(
        lathe(
          [
            [44, -98],
            [40, -92],
            [9, -84],
            [9, -66],
            [48, -48],
            [78, -8],
            [72, -10],
          ],
          ({ y }) => mix('#6fc3e8', '#d9f3ff', (y + 98) / 90),
        ),
        cherry(0, 83, -10),
        // Canudo de biscoito.
        made(
          'crust',
          tube(
            [
              [46, 30, -20],
              [66, 92, -20],
            ],
            7,
            ({ y }) => mix('#c98232', '#f7d9a0', sin(y * 0.6)),
          ),
        ),
      ),
  },
  {
    name: 'picolé',
    family: 'sorvete',
    hues: [0, 30, 90, 200, 260],
    faces: [{ x: 0, y: 26, scale: 0.8 }],
    clip: [34, 66],
    skin: { surface: 'cream', roughness: 0.2, mottle: { scale: 14, strength: 0.08 } },
    clean: true,
    body: () =>
      slab(
        mirrored([
          [20, -52],
          [48, -50],
          [54, -40],
          [54, 40],
          [46, 78],
          [18, 98],
        ]),
        46,
        ({ y }) => mix('#ffd23f', '#ff4d7e', step(-34, 34, y)),
        12,
      ),
    detail: () => box([22, 60, 10], '#e6bd80', 9).translate(0, -70, 0),
  },
  {
    name: 'pirulito',
    hues: [0, 60, 130, 200, 280],
    faces: [{ x: 0, y: 32, scale: 0.8 }],
    clip: [44, 74],
    skin: CANDY,
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => [x * 66, y * 66 + 32, max(-20, min(20, z * 50))],
        ({ x, y }) => {
          const dx = x,
            dy = y - 32;
          const swirl = sin(atan2(dy, dx) * 5 + hypot(dx, dy) * 0.075);
          return mix('#fff4f8', '#ff3d7f', step(-0.12, 0.12, swirl));
        },
        44,
      ),
    detail: () =>
      join(
        tube(
          [
            [0, -30, 0],
            [0, -98, 0],
          ],
          5.5,
          '#ffffff',
        ),
        ball([-12, -40, 4], [13, 9, 5], '#4cc9f0'),
        ball([12, -40, 4], [13, 9, 5], '#4cc9f0'),
        ball([0, -40, 7], 6, '#ffffff', 12),
      ),
  },
  {
    name: 'pirulito de coração',
    family: 'pirulito',
    hues: [0, -40, 200, 270],
    faces: [{ x: 0, y: 34, scale: 0.72 }],
    clip: [48, 62],
    skin: CANDY,
    clean: true,
    body: () => slab(heartShape(66), 42, '#ff3d6e', 14).translate(0, 34, 0),
    detail: () =>
      join(
        tube(
          [
            [0, -26, 0],
            [0, -98, 0],
          ],
          5.5,
          '#ffffff',
        ),
        ball([-44, 62, 17], [9, 14, 5], '#ffc4d4').rotateZ(0.1),
      ),
  },
  {
    name: 'biscoito',
    hues: [0, -8],
    faces: [{ x: 0, y: -2, scale: 0.92 }],
    clip: [56, 56],
    skin: BAKED,
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => {
          const edge = 1 + 0.03 * sin(atan2(y, x) * 7);
          return [x * 92 * edge, y * 90 * edge, z * 26];
        },
        shaded('#b8752f', '#dca054', '#f0bf78'),
        24,
      ),
    detail: () =>
      join(
        ...spread(60)
          .filter(({ x, y, z }) => abs(z) > 0.3 && !(z > 0 && abs(x) < 0.68 && abs(y) < 0.56))
          .map(({ x, y, z }) => ball([x * 88, y * 86, z * 25], [9, 8, 6], '#4a2512', 12)),
      ),
  },
  {
    name: 'biscoito mordido',
    family: 'biscoito',
    hues: [0, 200, 90],
    faces: [{ x: -6, y: -12, scale: 0.86 }],
    clip: [-52, 58],
    skin: { surface: 'cream', roughness: 0.3 },
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => {
          // Três dentadas no alto, à direita.
          const angle = atan2(y, x);
          const bite =
            step(0.36, 0.22, abs(angle - 0.85)) * (0.26 - 0.05 * abs(cos((angle - 0.85) * 13)));
          const reach = 1 - bite;
          return [x * 88 * reach, y * 88 * reach, z * 22 + 5];
        },
        () => mix('#ffb3d9', '#ffb3d9', 0),
        40,
      ),
    detail: () =>
      join(
        made(
          'crust',
          blob(
            ({ x, y, z }) => {
              const angle = atan2(y, x);
              const bite = step(0.36, 0.22, abs(angle - 0.85)) * 0.25;
              return [x * 95 * (1 - bite), y * 95 * (1 - bite), z * 22 - 5];
            },
            shaded('#c98a42', '#e2ad66', '#e2ad66'),
            32,
          ),
        ),
        ...sprinkles([
          [-60, 34, 20],
          [-44, 58, 19],
          [-14, 66, 19],
          [16, 64, 19],
          [-66, -34, 18],
          [62, -30, 18],
          [44, -58, 18],
          [-40, -62, 18],
          [2, -72, 18],
          [68, 2, 18],
        ]),
      ),
  },
  {
    name: 'macaron',
    hues: PASTEL,
    faces: [{ x: 0, y: 0, scale: 0.92 }],
    clip: [54, 54],
    skin: { surface: 'cream', roughness: 0.5, mottle: { scale: 9, strength: 0.05 } },
    clean: true,
    trim: 'cream',
    body: () => {
      const shell = (side: number) =>
        join(
          blob(
            ({ x, y, z }) => [x * 88, y * 88, side * (max(0, z) * 34 + 14)],
            () => mix('#ff9ab8', '#ff9ab8', 0),
            20,
          ),
          ...around(34, (angle) =>
            ball([cos(angle) * 85, sin(angle) * 85, side * 14], 7, '#ff86a9', 10),
          ),
        );
      // As duas metades se abrem por cima, como uma concha.
      return join(
        opened(shell(1), [0, -86, 0], [0.2, 0, 0]),
        opened(shell(1).rotateY(PI), [0, -86, 0], [-0.2, 0, 0]),
      );
    },
    detail: () => disc(80, 26, '#fff3e0', 8),
  },
  {
    name: 'bala',
    hues: [0, 50, 120, 200, 270],
    faces: [{ x: 0, y: 0, scale: 0.8 }],
    clip: [30, 40],
    skin: CANDY,
    clean: true,
    body: () => {
      const wrapper = (side: number) =>
        blob(
          ({ x, y, z }) => {
            const out = (x + 1) / 2;
            const fold = sin(atan2(y, z) * 7) * 0.12 + 1;
            return [
              side * (50 + out * 52),
              y * (12 + out * 36) * fold,
              side * z * (10 + out * 14) * fold,
            ];
          },
          (_, { y, z }) => mix('#ff5d8f', '#ffc4d8', sin(atan2(y, z) * 7) * 0.5 + 0.5),
          16,
        );
      return join(
        ball(
          [0, 0, 0],
          [62, 54, 50],
          ({ x, y }) => mix('#ffffff', '#ff3d7f', step(-0.1, 0.1, sin((x + y * 0.6) * 0.16))),
          48,
        ),
        whirled(wrapper(1), [0, 0, 0], [2, 0, 0]),
        whirled(wrapper(-1), [0, 0, 0], [-2, 0, 0]),
      );
    },
    detail: () => null,
  },
  {
    name: 'barra de chocolate',
    hues: [0, 50, 130, 210, 280],
    faces: [{ x: 0, y: -34, scale: 0.84 }],
    clip: [44, 6],
    skin: { surface: 'paper', roughness: 0.3 },
    clean: true,
    body: () => box([126, 118, 40], '#e8344e', 7).translate(0, -38, 0),
    detail: () =>
      join(
        made('chocolate', box([112, 100, 24], '#5c2f18', 5)).translate(0, 42, 0),
        ...[-36, 0, 36].flatMap((x) =>
          [38, 72].map((y) =>
            made('chocolate', box([31, 29, 14], '#7a4224', 5)).translate(x, y, 12),
          ),
        ),
        // Papel-alumínio rasgado.
        ...[-52, -31, -10, 11, 32, 53].map((x, index) =>
          ball([x, 21, 0], [13, 9 + (index % 2) * 6, 20], '#d9dde6', 10),
        ),
      ),
  },
  {
    name: 'fatia de bolo',
    hues: [0, -20],
    faces: [{ x: 0, y: -22, scale: 0.86 }],
    clip: [54, 24],
    skin: {
      surface: 'crumb',
      roughness: 0.7,
      pores: { cell: 9, radius: 2.4, depth: 0.5 },
      mottle: { scale: 10, strength: 0.1 },
    },
    clean: true,
    trim: 'cream',
    body: () => box([150, 100, 84], '#ffd98a', 8).translate(0, -30, 0),
    detail: () =>
      join(
        box([158, 26, 92], '#ff8fb8', 11).translate(0, 30, 0),
        ...[-66, -40, -8, 24, 56].map((x, index) =>
          ball([x, 16 - (index % 2) * 8, 38], [12, 16, 9], '#ff8fb8', 14),
        ),
        box([156, 12, 88], '#fff6e8', 5).translate(0, -76, 0),
        ...[-46, 46].map((x) => ball([x, 48, 6], [20, 13, 20], '#fff6e8')),
        pressed(
          blob(
            ({ x, y, z }) => [x * 24 * (1 - 0.35 * y), y * 27 + 68, z * 24 * (1 - 0.35 * y)],
            shaded('#d3123f', '#f8304c', '#ff5a62'),
            12,
          ),
          [0, 20, 0],
        ),
      ),
  },
  {
    name: 'pudim',
    hues: [0, -8],
    faces: [{ x: 0, y: -16, scale: 0.86 }],
    clip: [44, 14],
    skin: { surface: 'cream', roughness: 0.16, mottle: { scale: 30, strength: 0.06 } },
    clean: true,
    body: () =>
      lathe(
        [
          [84, -66],
          [86, -60],
          [74, -10],
          [62, 34],
          [54, 40],
          [0, 40],
        ],
        ({ y }) => mix('#f5b73c', '#ffdc7a', (y + 66) / 100),
      ),
    detail: () =>
      join(
        lathe(
          [
            [0, -78],
            [96, -78],
            [102, -70],
            [90, -66],
            [0, -66],
          ],
          '#e6f3ff',
          { smooth: false },
        ),
        ball([0, 40, 0], [60, 9, 60], '#a8480f'),
        ...[0.1, 0.9, 2.2, 3, 3.9, 5.5].map((angle, index) =>
          ball(
            [cos(angle) * 60, 28 - (index % 3) * 6, sin(angle) * 60],
            [10, 18, 10],
            '#a8480f',
            14,
          ),
        ),
        cherry(0, 58, 0),
      ),
  },
  {
    name: 'brigadeiro',
    hues: [0, -6],
    faces: [{ x: 0, y: 14, scale: 0.92 }],
    clip: [44, 58],
    skin: { surface: 'chocolate', roughness: 0.34, mottle: { scale: 12, strength: 0.16 } },
    clean: true,
    body: () => ball([0, 12, 0], 80, ({ y }) => mix('#4a2412', '#7d4426', (y + 68) / 150), 34),
    detail: () =>
      join(
        paperCup(-92, -26, 74, ['#ffcf3f', '#fff0a8']),
        ...spread(130)
          .filter(({ x, y, z }) => y > -0.35 && !(z > 0.1 && abs(x) < 0.76 && abs(y) < 0.62))
          .map(({ x, y, z }, index) =>
            ball([0, 0, 0], [2.6, 7, 2.6], index % 5 ? '#3a1a0c' : '#ffe9c9', 8)
              .rotateZ(index * 2.4)
              .rotateX(index)
              .translate(x * 81, 12 + y * 81, z * 81),
          ),
      ),
  },
  {
    name: 'algodão-doce',
    hues: [0, -130, -60, 60],
    faces: [{ x: 0, y: 26, scale: 0.88 }],
    clip: [44, 62],
    skin: { surface: 'plush', roughness: 0.9, mottle: { scale: 7, strength: 0.14 }, fuzz: 0.7 },
    clean: true,
    trim: 'paper',
    body: () => {
      const paint = ({ y }: Vector3) => mix('#ff8cc6', '#ffc9e6', (y + 30) / 120);
      return join(
        ...spread(26).map(({ x, y, z }, index) =>
          ball([x * 50, y * 44 + 32, z * 44], 25 + (index % 3) * 4, paint, 16),
        ),
        ball([0, 28, 26], [54, 46, 44], paint),
      );
    },
    detail: () =>
      lathe(
        [
          [0, -100],
          [5, -98],
          [24, 0],
        ],
        ({ y }) => mix('#ffffff', '#7fd6f5', step(-0.1, 0.1, sin(y * 0.4))),
        { sides: 24 },
      ),
  },
  {
    name: 'gelatina',
    hues: [0, 50, 110, 200, 280],
    faces: [{ x: 0, y: -16, scale: 0.84 }],
    clip: [42, 28],
    skin: { surface: 'cream', roughness: 0.06, fuzz: 0.35 },
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => {
          const angle = atan2(x, z);
          const height = min(1, max(-1, y * 1.5));
          const wide = (76 - height * 20) * (1 + 0.06 * cos(angle * 9));
          const flat = min(1, hypot(x, z) / 0.74) / (hypot(x, z) || 1);
          return [x * wide * flat, height * 58 - 10 + max(0, y - 0.66) * 26, z * wide * flat];
        },
        ({ y }) => mix('#e01b4b', '#ff7a94', (y + 68) / 120),
        34,
      ),
    detail: () =>
      join(
        lathe(
          [
            [0, -80],
            [90, -80],
            [98, -72],
            [0, -68],
          ],
          '#fff6e8',
          { smooth: false },
        ),
        ball([0, 62, 0], [28, 14, 28], '#fffaf0'),
        cherry(0, 80, 0),
      ),
  },
];
