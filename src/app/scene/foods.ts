import type { Skin } from './skin';
import { Vector3 } from '../engine';
import { Character, around, curved, halved, mirrored, polygon, shaded } from './character';
import {
  Point,
  ball,
  blob,
  box,
  join,
  lathe,
  blade,
  made,
  mix,
  slab,
  spread,
  step,
  torus,
  tube,
} from './geometry';
import { lifted, pressed } from './limbs';

const { PI, abs, atan2, cos, hypot, max, min, sin } = Math;

const BREAD: Skin = { surface: 'crust', roughness: 0.6, mottle: { scale: 16, strength: 0.12 } };
const SOFT: Skin = { surface: 'cream', roughness: 0.5, mottle: { scale: 10, strength: 0.08 } };
const golden = shaded('#b8702a', '#e0a04c', '#f2c47c');

const basil = (x: number, y: number, z: number, turn: number) =>
  blade([0, 0, 0], turn, 0, 24)
    .rotateX(PI / 2)
    .translate(x, y, z);
const pepperoni = (x: number, y: number, z: number, radius = 13) =>
  ball([x, y, z], [radius, radius, 4], '#c8322b', 16);

/** Alga em volta do arroz. */
const NORI = '#1d3b2f';

export const FOODS: Character[] = [
  {
    name: 'fatia de pizza',
    family: 'pizza',
    hues: [0, -8],
    faces: [{ x: 0, y: 14, scale: 0.8 }],
    clip: [54, 40],
    skin: { surface: 'cream', roughness: 0.28, mottle: { scale: 13, strength: 0.2 } },
    clean: true,
    trim: 'cream',
    body: () =>
      slab(
        mirrored([
          [3, -97],
          [12, -88],
          [46, -14],
          [76, 54],
          [40, 62],
        ]),
        34,
        ({ y }) => mix('#ffc13d', '#ffd766', (y + 98) / 150),
        8,
      ),
    detail: () =>
      join(
        tube(
          [
            [-84, 58, 0],
            [-44, 72, 0],
            [0, 77, 0],
            [44, 72, 0],
            [84, 58, 0],
          ],
          17,
          '#d99243',
          30,
        ),
        pepperoni(-2, -46, 17),
        pepperoni(-50, 38, 17, 10),
        pepperoni(56, 30, 17, 9),
        basil(-12, -70, 19, 0.5),
        // Queijo derretido pingando.
        ball([-20, -62, 8], [6, 16, 7], '#ffd766'),
        ball([34, -34, 6], [6, 19, 7], '#ffd766'),
      ),
  },
  {
    name: 'pizza inteira',
    family: 'pizza',
    hues: [0, -8],
    faces: [{ x: 0, y: -2, scale: 0.86 }],
    clip: [54, 54],
    skin: { surface: 'cream', roughness: 0.3, mottle: { scale: 13, strength: 0.2 } },
    clean: true,
    body: () => ball([0, 0, 0], [84, 84, 20], '#ffcb4f', 40),
    detail: () =>
      join(
        torus(84, 14, '#d99243', 0.9),
        ...around(8, (angle, index) =>
          index === 2 || index === 6
            ? basil(cos(angle) * 62, sin(angle) * 62, 16, angle)
            : pepperoni(cos(angle) * 64, sin(angle) * 64, 13, 11),
        ),
      ),
  },
  {
    name: 'hambúrguer',
    hues: [0, -6],
    faces: [{ x: 0, y: 34, scale: 0.8 }],
    clip: [46, 60],
    skin: BREAD,
    clean: true,
    body: () =>
      join(
        // As camadas sobem uma a uma e voltam a se empilhar.
        lifted(
          blob(({ x, y, z }) => [x * 88, y > 0 ? y * 72 + 18 : y * 10 + 18, z * 84], golden, 22),
          [0, 34, 0],
        ),
        blob(({ x, y, z }) => [x * 84, y > 0 ? y * 8 - 52 : y * 32 - 52, z * 80], golden, 18),
      ),
    detail: () =>
      join(
        // Miolo, para não haver vão entre as camadas.
        lathe(
          [
            [0, -56],
            [76, -56],
            [76, 14],
            [0, 14],
          ],
          '#6b3a1f',
          { smooth: false },
        ),
        lathe(
          [
            [0, -48],
            [84, -46],
            [90, -34],
            [84, -22],
            [0, -20],
          ],
          '#6b3a1f',
        ),
        lifted(
          made(
            'leaf',
            blob(
              ({ x, y, z }) => {
                const wave = sin(atan2(x, z) * 11) * 6 * hypot(x, z);
                return [x * 97, y * 5 + 4 + wave, z * 93];
              },
              () => mix('#6cc644', '#6cc644', 0),
              22,
            ),
          ),
          [0, 23, 0],
          0.25,
        ),
        lifted(
          box([128, 7, 128], '#ffc42e', 3)
            .rotateY(PI / 4)
            .translate(0, -14, 0),
          [0, 6, 0],
          0.75,
        ),
        lifted(
          lathe(
            [
              [0, -14],
              [82, -12],
              [84, -6],
              [82, 0],
              [0, 2],
            ],
            '#e8412f',
          ),
          [0, 14, 0],
          0.5,
        ),
        lifted(
          join(
            ...spread(70)
              .filter(({ x, y, z }) => y > 0.3 && !(z > 0.2 && abs(x) < 0.6 && y < 0.82))
              .map(({ x, y, z }) => ball([x * 88, y * 72 + 18, z * 84], [3, 4.6, 3], '#fff1c9', 8)),
          ),
          [0, 34, 0],
        ),
      ),
  },
  {
    name: 'cachorro-quente',
    hues: [0, -6],
    faces: [{ x: 0, y: -18, scale: 0.76 }],
    clip: [62, -6],
    skin: BREAD,
    clean: true,
    body: () =>
      join(
        blob(({ x, y, z }) => [x * 96, y * 44 - 20, z * 34 + 24], golden, 20),
        blob(({ x, y, z }) => [x * 96, y * 48 - 14, z * 32 - 28], golden, 18),
      ),
    detail: () =>
      // A salsicha pula do pão.
      pressed(
        join(
          tube(
            [
              [-84, 20, 0],
              [0, 24, 0],
              [84, 20, 0],
            ],
            24,
            '#c8472f',
            24,
          ),
          tube(
            Array.from({ length: 13 }, (_, index): Point => [
              index * 13 - 78,
              46,
              sin(index * 1.57) * 11,
            ]),
            5,
            '#ffd23f',
            60,
          ),
        ),
        [0, 24, 0],
      ),
  },
  {
    name: 'ovo cozido',
    family: 'ovo',
    hues: [0, -12],
    faces: [{ x: 0, y: -18, scale: 0.7 }],
    clip: [36, 46],
    skin: { surface: 'cream', roughness: 0.3 },
    clean: true,
    body: () =>
      join(
        halved({
          rind: 'cream',
          size: [78, 94, 66],
          front: 14,
          peel: ['#e6e4ef', '#ffffff'],
          flesh: () => mix('#ffffff', '#ffffff', 0),
          neck: (y) => 1 - 0.2 * step(-0.1, 1, y),
        }),
        ball(
          [0, -18, 12],
          [47, 47, 18],
          ({ x, y }) => mix('#ffb11f', '#ffd552', hypot(x, y + 18) / 50),
          34,
        ),
      ),
    detail: () => null,
  },
  {
    name: 'ovo frito',
    family: 'ovo',
    hues: [0, -12],
    faces: [{ x: 0, y: 0, scale: 0.78 }],
    clip: [60, 40],
    skin: { surface: 'cream', roughness: 0.18 },
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => {
            const angle = atan2(y, x);
            const edge = 1 + 0.09 * sin(angle * 3 + 1) + 0.06 * sin(angle * 5);
            return [x * 90 * edge, y * 82 * edge, z * 16];
          },
          ({ x, y }) => mix('#ffffff', '#f3d9ae', step(82, 98, hypot(x, y))),
          28,
        ),
        ball([0, 0, 8], [52, 50, 32], ({ z }) => mix('#ff9f12', '#ffcf3a', z / 40), 30),
      ),
    detail: () => null,
  },
  {
    name: 'ovo inteiro',
    family: 'ovo',
    hues: [0, 160, 220, 300],
    faces: [{ x: 0, y: -14, scale: 0.94 }],
    clip: [34, 52],
    skin: {
      surface: 'wax',
      roughness: 0.4,
      spots: { cell: 13, radius: 2, strength: 0.5, color: '#9a6238' },
    },
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => {
          const neck = 1 - 0.2 * step(-0.1, 1, y);
          return [x * 76 * neck, y * 94, z * 74 * neck];
        },
        shaded('#dfa878', '#f5cba2', '#ffe6cc'),
      ),
    detail: () => null,
  },
  {
    name: 'pão de forma',
    family: 'pão',
    hues: [0, -4],
    faces: [{ x: 0, y: -16, scale: 0.92 }],
    clip: [56, 48],
    skin: {
      surface: 'crumb',
      roughness: 0.75,
      mottle: { scale: 8, strength: 0.07 },
      pores: { cell: 10, radius: 2.2, depth: 0.45 },
    },
    clean: true,
    body: () =>
      slab(
        mirrored([
          [60, -78],
          [68, -70],
          [67, 0],
          [78, 34],
          [60, 72],
          [22, 78],
        ]),
        50,
        '#ffe3a8',
        6,
      ),
    detail: () =>
      join(
        slab(
          mirrored([
            [66, -87],
            [77, -77],
            [76, 0],
            [87, 36],
            [66, 82],
            [22, 88],
          ]),
          40,
          '#c47d35',
          7,
        ),
      ),
  },
  {
    name: 'croissant',
    family: 'pão',
    hues: [0, -6],
    faces: [{ x: 0, y: 14, scale: 0.72 }],
    clip: [36, 44],
    skin: { surface: 'crust', roughness: 0.4, mottle: { scale: 9, strength: 0.2 } },
    clean: true,
    body: () =>
      join(
        ...[-3, -2, -1, 0, 1, 2, 3].map((index) => {
          const angle = index * 0.42;
          const size = 1 - abs(index) * 0.19;
          return ball(
            [0, 0, 0],
            [30 * size + 8, 50 * size + 5, 46 * size],
            ({ x }) => mix('#c97b2c', '#f0b45c', 1 - abs(x) / 34),
            26,
          )
            .rotateZ(-angle)
            .translate(sin(angle) * 84, cos(angle) * 72 - 58, 0);
        }),
      ),
    detail: () => null,
  },
  {
    name: 'baguete',
    family: 'pão',
    hues: [0, -6],
    faces: [{ x: 0, y: -2, scale: 0.66 }],
    clip: [16, 60],
    skin: BREAD,
    clean: true,
    body: () => blob(({ x, y, z }) => [x * 48, y * 99, z * 44], golden, 24),
    detail: () =>
      join(
        ...[-66, 48, 74].map((y) =>
          ball([0, 0, 0], [24, 6, 8], '#fff0cf', 16)
            .rotateZ(0.5)
            .translate(0, y, 44 * Math.sqrt(1 - (y / 99) ** 2) - 3),
        ),
      ),
  },
  {
    name: 'queijo',
    hues: [0, -10],
    faces: [{ x: 0, y: -16, scale: 0.82 }],
    clip: [-40, 30],
    skin: { surface: 'cream', roughness: 0.34, mottle: { scale: 28, strength: 0.05 } },
    clean: true,
    body: () =>
      slab(
        polygon([
          [-92, -66],
          [92, -66],
          [92, 12],
          [84, 20],
          [-72, 70],
          [-92, 62],
        ]),
        76,
        '#ffca3a',
        6,
      ),
    detail: () => {
      const hole = (x: number, y: number, radius: number) =>
        ball([x, y, 36], [radius, radius, 4], '#e09a1c', 20);
      return join(
        hole(-68, 38, 13),
        hole(72, -4, 11),
        hole(-74, -48, 9),
        hole(66, -50, 13),
        hole(-28, 40, 8),
        ball([91, -30, 0], [4, 13, 13], '#e09a1c', 18),
        ball([10, 45, 6], [16, 4, 14], '#e09a1c', 18).rotateZ(-0.05),
      );
    },
  },
  {
    name: 'sushi de salmão',
    family: 'sushi',
    hues: [0, -14],
    faces: [{ x: 0, y: -22, scale: 0.84 }],
    clip: [70, 26],
    skin: { surface: 'flesh', roughness: 0.36, mottle: { scale: 6, strength: 0.06 } },
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => {
            const a = Math.sign(x) * abs(x) ** 0.6,
              b = Math.sign(y) * abs(y) ** 0.6;
            return [a * 86, b * 44 - 24, z * 52];
          },
          () => mix('#fffdf6', '#fffdf6', 0),
          26,
        ),
        pressed(
          blob(
            ({ x, y, z }) => [x * 98, y * 24 + 34 - x * x * 20, z * 62],
            ({ x, y, z }) =>
              mix('#ff7a4a', '#ffd0b0', step(0.75, 0.95, sin((x + z * 0.4 + y * 0.4) * 0.22))),
            34,
          ),
          [0, 22, 0],
        ),
      ),
    detail: () => null,
  },
  {
    name: 'enroladinho de sushi',
    family: 'sushi',
    hues: [0, 40, 90],
    faces: [{ x: 0, y: 0, scale: 0.66 }],
    clip: [56, 54],
    skin: { surface: 'plush', roughness: 0.4, mottle: { scale: 6, strength: 0.08 } },
    clean: true,
    body: () => ball([0, 0, 22], [46, 45, 20], '#ff8f5c', 30),
    detail: () =>
      join(
        lathe(
          [
            [0, -36],
            [88, -36],
            [92, -30],
            [92, 26],
            [86, 30],
            [78, 26],
            [0, 26],
          ],
          NORI,
          { smooth: false },
        ).rotateX(PI / 2),
        // Grãos de arroz em volta do recheio.
        ...spread(150)
          .filter(({ z }) => z > 0)
          .map(({ x, y }, index) => ({ angle: atan2(y, x), reach: 48 + ((index * 13) % 34) }))
          .map(({ angle, reach }, index) =>
            ball([0, 0, 0], [6, 9.5, 6], '#fffdf6', 10)
              .rotateZ(index * 1.7)
              .translate(cos(angle) * reach, sin(angle) * reach, 27),
          ),
      ),
  },
  {
    name: 'bolinho de arroz',
    family: 'sushi',
    hues: [0],
    faces: [{ x: 0, y: 2, scale: 0.8 }],
    clip: [34, 54],
    skin: { surface: 'plush', roughness: 0.6, pores: { cell: 9, radius: 3.4, depth: -0.4 } },
    clean: true,
    body: () =>
      slab(
        mirrored([
          [60, -78],
          [86, -66],
          [84, -40],
          [34, 62],
          [14, 82],
        ]),
        64,
        '#fffdf6',
        18,
      ),
    detail: () => box([66, 44, 70], NORI, 5).translate(0, -64, 0),
  },
  {
    name: 'taco',
    hues: [0, -8],
    faces: [{ x: 0, y: -18, scale: 0.82 }],
    clip: [58, 8],
    skin: {
      surface: 'crust',
      roughness: 0.5,
      spots: { cell: 16, radius: 3.6, strength: 0.4, color: '#b8702a' },
      mottle: { scale: 14, strength: 0.12 },
    },
    clean: true,
    body: () => {
      const shell = curved([
        [-96, -58],
        [96, -58],
        [90, -10],
        [58, 40],
        [0, 60],
        [-58, 40],
        [-90, -10],
      ]);
      return join(slab(shell, 14, '#ffc557', 5).rotateX(0.12).translate(0, 0, 24));
    },
    detail: () =>
      join(
        slab(
          curved([
            [-96, -58],
            [96, -58],
            [90, -4],
            [58, 48],
            [0, 68],
            [-58, 48],
            [-90, -4],
          ]),
          14,
          '#e8a838',
          5,
        )
          .rotateX(-0.12)
          .translate(0, 0, -22),
        ...around(15, (_, index) => {
          const angle = PI * (0.06 + (index / 14) * 0.88);
          const paint = ['#6cc644', '#e8412f', '#8a4a26'][index % 3];
          return pressed(
            ball(
              [cos(angle) * 78, sin(angle) * 92 - 32, (index % 2) * 10 - 5],
              [17, 13, 15],
              paint,
              14,
            ),
            [0, 13, 0],
            index * 0.37,
          );
        }),
      ),
  },
  {
    name: 'batata frita',
    hues: [0, 45, 200, 270],
    faces: [{ x: 0, y: -40, scale: 0.86 }],
    clip: [50, 0],
    skin: { surface: 'paper', roughness: 0.34 },
    clean: true,
    body: () =>
      slab(
        polygon([
          [-52, -97],
          [52, -97],
          [74, 14],
          [40, 2],
          [0, -3],
          [-40, 2],
          [-74, 14],
        ]),
        62,
        '#e8323f',
        5,
      ),
    detail: () =>
      join(
        ...Array.from({ length: 17 }, (_, index) => {
          const column = index % 6;
          // Todas saem de dentro da caixa: só a ponta de cima fica em alturas diferentes.
          const height = 96 + ((index * 23) % 32);
          const fry = made('crust', box([15, height, 14], index % 3 ? '#ffd257' : '#f5b93a', 3))
            .translate(0, height / 2, 0)
            .rotateZ((column - 2.5) * -0.075)
            .translate((column - 2.5) * 18.5, -28, Math.floor(index / 6) * 16 - 16);
          return pressed(fry, [(column - 2.5) * 1.2, 15, 0], index * 0.29);
        }),
      ),
  },
  {
    name: 'pipoca',
    hues: [0, 200, 130],
    faces: [{ x: 0, y: -36, scale: 0.86 }],
    clip: [48, 4],
    skin: { surface: 'paper', roughness: 0.4 },
    clean: true,
    body: () =>
      lathe(
        [
          [0, -96],
          [54, -96],
          [78, 16],
        ],
        ({ x, z }) => mix('#fff8ee', '#e8323f', step(-0.1, 0.1, sin(atan2(x, z) * 9 + 1.57))),
        { smooth: false, sides: 144 },
      ),
    detail: () => {
      const kernel = ({ x, y, z }: Vector3, index: number) =>
        pressed(
          join(
            ball([x * 64, 24 + y * 46, z * 62], 14, '#fff6d9', 10),
            ball([x * 64 + 9, 30 + y * 46, z * 62], 10, '#fffdf2', 8),
            ball([x * 64 - 6, 33 + y * 46, z * 62 + 7], 9, index % 2 ? '#ffe08a' : '#fff6d9', 8),
          ),
          // Só as de cima saltam alto.
          [x * 8, 6 + max(0, y) * 24, z * 6],
          index * 0.37,
        );
      return join(
        // Balde cheio até a boca, com um monte em cima: nada de casca oca.
        ball([0, 14, 0], [66, 50, 64], '#f7e6b4', 20),
        ...spread(84)
          .filter(({ y }) => y > -0.1)
          .map(kernel),
      );
    },
  },
  {
    name: 'panquecas',
    hues: [0, -6],
    faces: [{ x: 0, y: -26, scale: 0.82 }],
    clip: [56, 4],
    skin: BREAD,
    clean: true,
    body: () =>
      join(
        // Miolo, para o rosto não cair nos vãos.
        lathe(
          [
            [0, -72],
            [82, -72],
            [80, 18],
            [0, 18],
          ],
          '#eebc74',
          { smooth: false },
        ),
        ...[-62, -38, -14, 10].map((y, index) =>
          blob(
            ({ x, y: up, z }) => [
              x * (88 - index * 2),
              y + Math.sign(up) * abs(up) ** 0.6 * 14,
              z * (84 - index * 2),
            ],
            (_, { y: up }) => mix('#f7d693', '#cf8a3e', abs(up) * 1.6),
            20,
          ),
        ),
      ),
    detail: () =>
      join(
        lathe(
          [
            [0, -88],
            [92, -86],
            [102, -78],
            [0, -76],
          ],
          '#dff1ff',
          { smooth: false },
        ),
        ball([0, 25, 0], [62, 6, 60], '#b8560f'),
        ...[0.2, 1.2, 2.4, 3.3, 4.2, 5.3].map((angle, index) =>
          ball([cos(angle) * 78, 8 - (index % 3) * 9, sin(angle) * 74], [10, 24, 9], '#b8560f', 14),
        ),
        pressed(box([36, 15, 36], '#fff0a0', 4).rotateY(0.4).translate(0, 36, 0), [0, 18, 0]),
        pressed(ball([42, 34, 10], 12, '#4a78f2'), [0, 20, 0], 0.33),
        pressed(ball([-40, 34, 14], 12, '#e8304c'), [0, 20, 0], 0.66),
      ),
  },
  {
    name: 'coxinha',
    family: 'salgadinho',
    hues: [0, -6],
    faces: [{ x: 0, y: -28, scale: 0.94 }],
    clip: [30, 34],
    skin: {
      surface: 'crust',
      roughness: 0.8,
      mottle: { scale: 5, strength: 0.24 },
      pores: { cell: 6, radius: 2.6, depth: -0.6 },
    },
    clean: true,
    body: () =>
      lathe(
        [
          [0, -86],
          [46, -82],
          [80, -46],
          [76, -8],
          [44, 38],
          [15, 78],
          [0, 98],
        ],
        ({ y }) => mix('#c97a2a', '#f0ae55', (y + 86) / 150),
      ),
    detail: () => null,
  },
  {
    name: 'pão de queijo',
    family: 'salgadinho',
    hues: [0, -8],
    faces: [{ x: 0, y: -4, scale: 0.96 }],
    clip: [44, 44],
    skin: {
      surface: 'crust',
      roughness: 0.66,
      mottle: { scale: 13, strength: 0.2 },
      spots: { cell: 17, radius: 4, strength: 0.45, color: '#c98a35' },
    },
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => {
          const lump = 1 + 0.035 * sin(x * 6) * sin(y * 7 + 1) + 0.03 * sin(z * 6);
          return [x * 88 * lump, max(-0.8, y) * 82 * lump, z * 84 * lump];
        },
        shaded('#d99a3c', '#ffd47a', '#ffe7a8'),
        26,
      ),
    detail: () => null,
  },
  {
    name: 'pastel',
    family: 'salgadinho',
    hues: [0, -6],
    faces: [{ x: 0, y: -4, scale: 0.86 }],
    clip: [60, 38],
    skin: {
      surface: 'crust',
      roughness: 0.5,
      mottle: { scale: 12, strength: 0.18 },
      pores: { cell: 14, radius: 4, depth: -0.7 },
    },
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => {
          // Quase retangular, fofo no meio e fino na borda.
          const a = Math.sign(x) * abs(x) ** 0.45,
            b = Math.sign(y) * abs(y) ** 0.45;
          return [min(1, max(-1, a * 1.08)) * 92, min(1, max(-1, b * 1.08)) * 64, z * 40];
        },
        golden,
        32,
      ),
    detail: () =>
      join(
        ...[-1, 1].flatMap((side) =>
          Array.from({ length: 11 }, (_, index) =>
            ball([index * 17 - 85, side * 66, 0], [7, 8, 5], '#c98237', 10),
          ),
        ),
      ),
  },
];
