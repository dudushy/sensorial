import { BufferGeometry, Color, Path, PlaneGeometry, Shape, Vector2, Vector3 } from '../engine';
import { heartShape, starShape } from './accessories';
import { mirrored, polygon } from './character';
import {
  Point,
  ball,
  blob,
  box,
  join,
  lathe,
  blade,
  mix,
  slab,
  spike,
  torus,
  tube,
} from './geometry';
import type { Surface } from './surfaces';

/** Como o objeto se move: atravessa a tela ou aparece e some no lugar. */
type Motion = 'fall' | 'rise' | 'cross' | 'twinkle' | 'hover';

/** Um tipo de objeto do ambiente, com raio perto de 1 e em tons de cinza: a cor é sorteada. */
export interface Toy {
  motion: Motion;
  /** Raio, em fração do menor lado da tela. */
  size: number;
  /** Fica sempre em pé, só balançando. */
  upright?: boolean;
  /** Peça fina: só gira de frente para a tela. */
  flat?: boolean;
  /** Velocidade das asas. */
  flap?: number;
  /** Multiplica o tempo de travessia. */
  slow?: number;
  lightness?: number;
  /** Do que é feito, para os mapas de textura. Sem isto, plástico. */
  surface?: Surface;
  /** Sem `look`, é um sólido iluminado; `glow` é um ponto de luz. */
  look?: 'bubble' | 'glow';
  /** Modelos diferentes do mesmo tipo; cada objeto sorteia um. */
  models: (() => BufferGeometry)[];
}

const { PI, abs, cos, max, sin } = Math;
/** Mais claro que branco: continua claro depois de multiplicado pela cor sorteada. */
const bright = () => new Color(2.6, 2.6, 2.6);

const around = <T>(count: number, make: (angle: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => make((index / count) * PI * 2));

/** Contorno fechado a partir do raio em cada ângulo. */
const polar = (radius: (angle: number) => number, points = 48): Shape =>
  new Shape(
    around(points, (angle) => new Vector2(cos(angle), sin(angle)).multiplyScalar(radius(angle))),
  );

const thin = (shape: Shape, depth = 0.24, paint = '#ffffff') => slab(shape, depth, paint, 0.07);

const WHITE = '#ffffff';
type Build = () => BufferGeometry;

const line = (points: Point[], radius: number, paint: string | (() => Color) = WHITE, parts = 4) =>
  tube(points, radius, paint, parts);
const at = (angle: number, radius: number, z = 0): Point => [
  cos(angle) * radius,
  sin(angle) * radius,
  z,
];

const LEAVES: Build[] = [
  // Folha comprida.
  () => blade([0, 0, 0], 0, 0, 2.2, ({ x }) => mix('#bdbdbd', WHITE, x / 2)).translate(-1.1, 0, 0),
  // Folha de bordo, de cinco pontas.
  () =>
    join(
      slab(
        mirrored([
          [0.1, -0.55],
          [0.62, -0.6],
          [0.5, -0.3],
          [1, 0.02],
          [0.62, 0.16],
          [0.68, 0.6],
          [0.3, 0.36],
          [0.04, 1],
        ]),
        0.16,
        WHITE,
        0.03,
      ),
      line(
        [
          [0, -0.5, 0],
          [0.04, -0.8, 0],
          [0.14, -1.05, 0],
        ],
        0.05,
        '#c9c9c9',
      ),
      line(
        [
          [0, -0.5, 0.09],
          [0, 0.7, 0.09],
        ],
        0.035,
        bright,
      ),
    ),
  // Trevo de quatro folhas.
  () =>
    join(
      ...around(4, (angle) =>
        slab(heartShape(0.4), 0.16, WHITE, 0.05)
          .translate(0, 0.42, 0)
          .rotateZ(angle + PI / 4),
      ),
      line(
        [
          [0, 0, 0],
          [0.12, -0.6, 0],
          [0.34, -1, 0],
        ],
        0.05,
        '#c9c9c9',
      ),
    ),
  // Raminho com folhas pequenas.
  () =>
    join(
      line(
        [
          [0, -1, 0],
          [0.06, 0, 0],
          [0, 0.9, 0],
        ],
        0.045,
        '#bdbdbd',
        8,
      ),
      ...[-0.6, -0.2, 0.2, 0.6].flatMap((y) =>
        [-1, 1].map((side) =>
          ball([0.3, 0, 0], [0.32, 0.15, 0.06], WHITE, 12)
            .rotateZ(0.5)
            .rotateY(side > 0 ? 0 : PI)
            .translate(0, y, 0),
        ),
      ),
      ball([0, 0.95, 0], [0.13, 0.26, 0.06], WHITE, 12),
    ),
];

const PETALS: Build[] = [
  () => ball([0, 0, 0], [0.58, 1, 0.13], ({ y }) => mix(WHITE, '#c2c2c2', 0.4 - y * 0.6)),
  // Pétala de cerejeira, com o recorte na ponta.
  () =>
    thin(
      mirrored([
        [0.08, -0.95],
        [0.5, -0.3],
        [0.62, 0.35],
        [0.34, 0.9],
        [0.02, 0.62],
      ]),
      0.16,
    ),
  // Pétala de rosa, em concha.
  () =>
    blob(
      ({ x, y, z }) => [x * 0.86, y * 0.8, z * 0.09 + (x * x + y * y) * 0.36 - 0.15],
      (_, { y }) => mix(WHITE, '#b9b9b9', 0.35 - y * 0.5),
      8,
    ),
];

const CONFETTI: Build[] = [
  () =>
    thin(
      polygon([
        [-1, -0.6],
        [1, -0.6],
        [1, 0.6],
        [-1, 0.6],
      ]),
    ),
  () => thin(polar(() => 0.8, 20)),
  () =>
    thin(
      polygon([
        [-0.9, -0.7],
        [0.9, -0.7],
        [0, 0.95],
      ]),
    ),
  () => torus(0.68, 0.2, WHITE, 0.7),
];

const spring =
  (turns: number, radius: (along: number) => number): Build =>
  () =>
    tube(
      Array.from({ length: 26 }, (_, index): Point => {
        const angle = (index / 25) * PI * 2 * turns;
        const reach = radius(index / 25);
        return [cos(angle) * reach, (index / 25 - 0.5) * 2, sin(angle) * reach];
      }),
      0.07,
      WHITE,
      120,
    );
const STREAMERS: Build[] = [
  spring(3, () => 0.32),
  // Mola que se abre para baixo.
  spring(4, (along) => 0.12 + (1 - along) * 0.45),
  // Fita ondulada.
  () =>
    tube(
      Array.from({ length: 21 }, (_, index): Point => [sin(index * 0.9) * 0.36, index / 10 - 1, 0]),
      0.1,
      WHITE,
      70,
    ).scale(1, 1, 2),
];

const SNOWFLAKES: Build[] = [
  // Galhos em V.
  () =>
    join(
      ...around(6, (angle) =>
        join(
          line([[0, 0, 0], at(angle, 0.5), at(angle, 1)], 0.07, WHITE, 3),
          line([at(angle, 0.55), at(angle + 0.2, 0.72), at(angle + 0.36, 0.85)], 0.05, WHITE, 3),
          line([at(angle, 0.55), at(angle - 0.2, 0.72), at(angle - 0.36, 0.85)], 0.05, WHITE, 3),
        ),
      ),
    ),
  // Estrela de placas com um anel.
  () =>
    join(
      ...around(6, (angle) =>
        join(
          ball([0.62, 0, 0], [0.38, 0.13, 0.07], WHITE, 12).rotateZ(angle),
          line([[0, 0, 0], at(angle, 0.5)], 0.06, WHITE, 2),
        ),
      ),
      torus(0.34, 0.07, WHITE),
    ),
  // Pontas com bolinhas e hexágono no meio.
  () =>
    join(
      thin(
        polar(() => 0.36, 6),
        0.16,
      ),
      ...around(6, (angle) =>
        join(
          line([at(angle, 0.3), at(angle, 0.88)], 0.055, WHITE, 2),
          ball(at(angle, 0.92), 0.13, WHITE, 10),
          line([at(angle + 0.22, 0.6), at(angle - 0.22, 0.6)], 0.05, WHITE, 2),
        ),
      ),
    ),
];

const FLOWERS: Build[] = [
  // Seis pétalas redondas.
  () =>
    join(
      ...around(6, (angle) =>
        ball([0, 0, 0], [0.42, 0.27, 0.13], ({ x }) => mix(WHITE, '#c8c8c8', x + 0.4))
          .translate(0.55, 0, 0)
          .rotateZ(angle),
      ),
      ball([0, 0, 0.05], [0.28, 0.28, 0.2], bright),
    ),
  // Margarida.
  () =>
    join(
      ...around(13, (angle) => ball([0.62, 0, 0], [0.38, 0.12, 0.06], bright, 12).rotateZ(angle)),
      ball([0, 0, 0.05], [0.32, 0.32, 0.17], WHITE),
    ),
  // Tulipa com cabinho e folha.
  () =>
    join(
      ...[-0.7, 0, 0.7].map((turn) =>
        ball([0, 0.42, 0], [0.3, 0.5, 0.2], ({ y }) => mix('#b9b9b9', WHITE, y))
          .rotateZ(-turn * 0.35)
          .translate(turn * 0.3, 0, turn ? 0 : 0.12),
      ),
      line(
        [
          [0, 0, 0],
          [0.03, -0.55, 0],
          [0, -1.05, 0],
        ],
        0.06,
        '#9fd98a',
        6,
      ),
      ball([0, 0, 0], [0.4, 0.12, 0.06], '#9fd98a', 14).rotateZ(0.9).translate(0.26, -0.62, 0),
    ),
  // Flor de cinco pontas, em duas camadas.
  () =>
    join(
      thin(
        polar((angle) => 0.62 + 0.36 * abs(cos(angle * 2.5)), 60),
        0.16,
      ),
      slab(
        polar((angle) => 0.34 + 0.2 * abs(sin(angle * 2.5)), 50),
        0.14,
        '#cfcfcf',
        0.04,
      ).translate(0, 0, 0.12),
      ball([0, 0, 0.2], 0.15, bright, 12),
    ),
];

const twisted = (side: number) =>
  ball([side * 0.8, 0, 0], [0.24, 0.36, 0.1], ({ x }) => mix(WHITE, '#bdbdbd', 1 - abs(x)));
const CANDIES: Build[] = [
  // Embrulhada, com listras.
  () =>
    join(
      ball([0, 0, 0], [0.58, 0.46, 0.46], ({ x, y }) =>
        sin((x + y * 0.5) * 11) > 0 ? bright() : new Color(WHITE),
      ),
      twisted(1),
      twisted(-1),
    ),
  // Pirulito em espiral.
  () =>
    join(
      ball(
        [0, 0.32, 0],
        [0.62, 0.62, 0.2],
        ({ x, y }) =>
          sin(Math.atan2(y - 0.32, x) * 3 + Math.hypot(x, y - 0.32) * 8) > 0
            ? bright()
            : new Color(WHITE),
        30,
      ),
      line(
        [
          [0, -0.25, 0],
          [0, -1.05, 0],
        ],
        0.06,
        bright,
      ),
    ),
  // Bengala de Natal.
  () =>
    tube(
      [
        [-0.1, -1, 0],
        [-0.1, -0.3, 0],
        [-0.1, 0.4, 0],
        [0.06, 0.82, 0],
        [0.42, 0.84, 0],
        [0.58, 0.46, 0],
      ],
      0.15,
      ({ x, y }) => (sin((x + y) * 13) > 0 ? bright() : new Color(WHITE)),
      40,
    ),
  // Jujuba.
  () => ball([0, 0, 0], [0.62, 0.9, 0.55], ({ y }) => mix('#c4c4c4', WHITE, y + 0.5)).rotateZ(0.5),
];

/** Contorno de quatro pontas: quanto menor `sharp`, mais finas. */
const fourPoints = (angle: number, sharp: number): number =>
  (abs(cos(angle)) ** sharp + abs(sin(angle)) ** sharp) ** (-1 / sharp);

const STARS: Build[] = [
  // Gordinha, de cinco pontas.
  () => thin(starShape(1), 0.4),
  // De quatro pontas, com brilho.
  () =>
    thin(
      polar((angle) => fourPoints(angle, 0.6)),
      0.3,
    ),
  // Vazada.
  () => {
    const shape = starShape(1);
    shape.holes.push(new Path([...starShape(0.55).getPoints()].reverse()));
    return slab(shape, 0.3, WHITE, 0.05);
  },
  // Cadente, com três riscos.
  () =>
    join(
      slab(starShape(0.66), 0.3, WHITE, 0.07).translate(0.4, 0.3, 0),
      ...[-0.24, 0, 0.24].map((shift) =>
        line(
          [
            [0.24 + shift, 0.16 - shift, -0.04],
            [-0.75 + shift - abs(shift), -0.6 - shift - abs(shift), -0.04],
          ],
          0.06,
          '#d5d5d5',
          3,
        ),
      ),
    ),
];

const BUBBLES: Build[] = [
  () => ball([0, 0, 0], 1, WHITE),
  // Duas grudadas.
  () => join(ball([-0.3, -0.12, 0], 0.72, WHITE), ball([0.58, 0.34, 0], 0.44, WHITE, 16)),
  // Um cacho de três.
  () =>
    join(
      ball([-0.36, -0.2, 0], 0.58, WHITE, 18),
      ball([0.46, -0.3, 0], 0.42, WHITE, 16),
      ball([0.12, 0.52, 0], 0.36, WHITE, 14),
    ),
];

const HEARTS: Build[] = [
  () => thin(heartShape(0.85), 0.5),
  // Dois corações.
  () =>
    join(
      slab(heartShape(0.6), 0.34, WHITE, 0.09).rotateZ(0.25).translate(-0.34, -0.14, 0),
      slab(heartShape(0.42), 0.3, bright, 0.07).rotateZ(-0.3).translate(0.34, 0.36, 0.14),
    ),
  // Coração com asinhas.
  () =>
    join(
      slab(heartShape(0.58), 0.4, WHITE, 0.1),
      ...[-1, 1].flatMap((side) =>
        [0, 1, 2].map((feather) =>
          ball([0.34, 0, 0], [0.36 - feather * 0.06, 0.12, 0.06], bright, 12)
            .rotateZ(0.6 - feather * 0.42)
            .translate(0.3, 0.12 - feather * 0.14, -0.04)
            .rotateY(side > 0 ? 0 : PI),
        ),
      ),
    ),
];

const string = (from: number, sway = 0.1) =>
  line(
    [
      [0, from, 0],
      [sway, from - 0.4, 0],
      [-sway * 0.8, from - 0.8, 0],
      [0.05, from - 1.15, 0],
    ],
    0.025,
    bright,
    12,
  );
const BALLOONS: Build[] = [
  // Redondo.
  () =>
    join(
      ball([0, 0.35, 0], [0.72, 0.85, 0.72], ({ y }) => mix('#c9c9c9', WHITE, y + 0.4)),
      ball([0, -0.53, 0], [0.12, 0.09, 0.12], '#dddddd', 10),
      string(-0.55),
    ),
  // De coração.
  () =>
    join(
      slab(heartShape(0.72), 0.7, WHITE, 0.22).translate(0, 0.3, 0),
      ball([0, -0.46, 0], [0.1, 0.08, 0.1], '#dddddd', 10),
      string(-0.5),
    ),
  // De passeio, com cesto.
  () =>
    join(
      ball(
        [0, 0.4, 0],
        [0.74, 0.76, 0.74],
        ({ x, z }) => (sin(Math.atan2(x, z) * 5) > 0 ? bright() : new Color(WHITE)),
        28,
      ),
      ...[-1, 1].map((side) =>
        line(
          [
            [side * 0.4, -0.2, 0],
            [side * 0.18, -0.72, 0],
          ],
          0.025,
          bright,
          2,
        ),
      ),
      box([0.44, 0.32, 0.4], '#c89a66', 0.07).translate(0, -0.86, 0),
    ),
  // Três juntos.
  () =>
    join(
      ...(
        [
          [-0.42, 0.24, 0],
          [0.42, 0.3, -0.1],
          [0, 0.7, 0.12],
        ] as Point[]
      ).map(([x, y, z], index) =>
        join(
          ball([x, y, z], [0.38, 0.45, 0.38], ['#ffffff', '#cfcfcf', '#f0f0f0'][index], 16),
          line(
            [
              [x, y - 0.44, z],
              [x * 0.4, -0.7, 0],
              [0, -1.2, 0],
            ],
            0.022,
            bright,
            5,
          ),
        ),
      ),
    ),
];

const head = (x: number, y: number) =>
  ball([0, 0, 0], [0.3, 0.22, 0.16], WHITE, 16).rotateZ(0.25).translate(x, y, 0);
const NOTES: Build[] = [
  // Duas colcheias ligadas.
  () =>
    join(
      head(-0.45, -0.62),
      head(0.5, -0.45),
      line(
        [
          [-0.2, -0.6, 0],
          [-0.2, 0.65, 0],
        ],
        0.07,
      ),
      line(
        [
          [0.75, -0.43, 0],
          [0.75, 0.82, 0],
        ],
        0.07,
      ),
      line(
        [
          [-0.2, 0.62, 0],
          [0.75, 0.8, 0],
        ],
        0.13,
      ),
    ),
  // Colcheia com bandeirinha.
  () =>
    join(
      head(-0.2, -0.7),
      line(
        [
          [0.06, -0.66, 0],
          [0.06, 0.85, 0],
        ],
        0.07,
      ),
      line(
        [
          [0.06, 0.82, 0],
          [0.3, 0.5, 0],
          [0.56, 0.28, 0],
          [0.46, -0.1, 0],
        ],
        0.09,
        WHITE,
        10,
      ),
    ),
  // Semínima.
  () =>
    join(
      head(-0.18, -0.68).scale(1.15, 1.15, 1.15),
      line(
        [
          [0.1, -0.7, 0],
          [0.1, 0.92, 0],
        ],
        0.08,
      ),
    ),
  // Clave de sol.
  () =>
    tube(
      [
        [0.02, -0.1, 0],
        [0.24, -0.28, 0],
        [0.02, -0.5, 0],
        [-0.36, -0.3, 0],
        [-0.3, 0.12, 0.02],
        [0.18, 0.55, 0.06],
        [0.14, 0.98, 0],
        [-0.08, 0.7, -0.06],
        [0.02, 0, -0.06],
        [0.14, -0.75, 0],
        [-0.04, -1, 0],
        [-0.24, -0.84, 0],
      ],
      0.075,
      WHITE,
      70,
    ),
];

const SPARKLES: Build[] = [
  () =>
    slab(
      polar((angle) => fourPoints(angle, 0.48)),
      0.22,
      WHITE,
      0.02,
    ),
  // Oito raios, os longos e os curtos.
  () =>
    slab(
      polar((angle) => max(fourPoints(angle, 0.44), 0.66 * fourPoints(angle + PI / 4, 0.44)), 80),
      0.2,
      WHITE,
      0.015,
    ),
  // Um grande e dois pequenos.
  () =>
    join(
      ...(
        [
          [-0.2, -0.1, 0.72],
          [0.62, 0.55, 0.36],
          [0.55, -0.62, 0.26],
        ] as Point[]
      ).map(([x, y, size]) =>
        slab(
          polar((angle) => size * fourPoints(angle, 0.5), 40),
          0.18,
          WHITE,
          0.02,
        ).translate(x, y, 0),
      ),
    ),
];

const insect = (wings: BufferGeometry[], body: Point = [0.09, 0.52, 0.1]) =>
  join(
    ...wings,
    ...[-1, 1].map((side) =>
      line(
        [
          [0, 0.45, 0],
          [side * 0.1, 0.7, 0],
          [side * 0.24, 0.85, 0],
        ],
        0.025,
        '#d8d8d8',
      ),
    ),
    ball([0, 0, 0.03], body, '#55505c', 14),
  );
const wingPaint = ({ x, y }: Vector3) => mix(WHITE, '#8c8c8c', Math.hypot(x, y) - 0.35);
const BUTTERFLIES: Build[] = [
  // Asas redondas com pintas.
  () =>
    insect(
      [-1, 1].flatMap((side) => [
        ball([side * 0.52, 0.35, 0], [0.5, 0.42, 0.06], wingPaint),
        ball([side * 0.4, -0.38, 0], [0.36, 0.34, 0.06], wingPaint),
        ball([side * 0.6, 0.42, 0.04], [0.15, 0.14, 0.06], bright, 12),
      ]),
    ),
  // Asas pontudas, com cauda.
  () =>
    insect(
      [-1, 1].flatMap((side) => {
        const upper = polygon([
          [0, -0.02],
          [side * 0.5, 0.05],
          [side * 1, 0.8],
          [side * 0.45, 0.72],
          [0, 0.3],
        ]);
        const lower = polygon([
          [0, 0.05],
          [side * 0.62, -0.05],
          [side * 0.6, -0.5],
          [side * 0.42, -0.62],
          [side * 0.36, -1],
          [side * 0.22, -0.6],
        ]);
        return [
          slab(upper, 0.1, WHITE, 0.03),
          slab(lower, 0.1, '#bdbdbd', 0.03),
          ball([side * 0.56, 0.42, 0.04], [0.17, 0.12, 0.05], bright, 12),
        ];
      }),
    ),
  // Libélula: quatro asas finas e corpo comprido.
  () =>
    insect(
      [-1, 1].flatMap((side) =>
        [0.24, -0.14].map((turn) =>
          ball([0.55, 0, 0], [0.5, 0.13, 0.03], bright, 14)
            .rotateZ(turn)
            .translate(0, 0.24, 0)
            .rotateY(side > 0 ? 0 : PI),
        ),
      ),
      [0.08, 0.85, 0.08],
    ),
  // Joaninha.
  () =>
    join(
      ball([0, -0.08, 0], [0.62, 0.7, 0.4], WHITE),
      ball([0, 0.62, 0], [0.34, 0.26, 0.28], '#3a3640', 14),
      line(
        [
          [0, 0.5, 0.3],
          [0, 0, 0.42],
          [0, -0.7, 0.2],
        ],
        0.03,
        '#3a3640',
        8,
      ),
      ...(
        [
          [-0.28, 0.2, 0.32],
          [0.28, 0.2, 0.32],
          [-0.3, -0.3, 0.3],
          [0.3, -0.3, 0.3],
        ] as Point[]
      ).map((point) => ball(point, [0.12, 0.12, 0.06], '#3a3640', 10)),
      ...[-1, 1].map((side) =>
        line(
          [
            [side * 0.12, 0.8, 0],
            [side * 0.3, 1.02, 0],
          ],
          0.03,
          '#8a8494',
        ),
      ),
    ),
];

const cloudPaint = ({ y }: Vector3) => mix('#b9b9c9', WHITE, y + 0.5);
const puffs = (list: [x: number, y: number, radius: number][]) =>
  list.map(([x, y, radius]) =>
    ball([x, y, 0], [radius, radius * 0.88, radius * 0.78], cloudPaint, 18),
  );
const CLOUDS: Build[] = [
  // Baixinha e comprida.
  () =>
    join(
      ...puffs([
        [0, 0.1, 0.55],
        [-0.55, -0.08, 0.42],
        [0.55, -0.05, 0.45],
      ]),
      ball([0, -0.2, 0.05], [0.8, 0.24, 0.32], cloudPaint),
    ),
  // Alta, como couve-flor.
  () =>
    join(
      ...puffs([
        [0, 0.56, 0.42],
        [-0.36, 0.2, 0.42],
        [0.38, 0.22, 0.4],
        [-0.62, -0.24, 0.36],
        [0.62, -0.24, 0.36],
        [0, -0.12, 0.52],
      ]),
      ball([0, -0.42, 0], [0.88, 0.2, 0.32], cloudPaint),
    ),
  // Clássica de desenho: base reta e gomos que sobem até um lado e descem.
  () =>
    join(
      ...puffs([
        [-0.74, -0.18, 0.25],
        [-0.4, 0.04, 0.36],
        [0.12, 0.24, 0.5],
        [0.56, -0.02, 0.34],
        [0.84, -0.2, 0.22],
      ]),
      ball([0.04, -0.26, 0], [0.86, 0.17, 0.3], cloudPaint),
    ),
  // De chuva, com gotinhas.
  () =>
    join(
      ...puffs([
        [0, 0.42, 0.44],
        [-0.44, 0.24, 0.34],
        [0.46, 0.26, 0.36],
      ]),
      ball([0, 0.12, 0], [0.72, 0.18, 0.3], cloudPaint),
      ...[-0.42, 0, 0.42].map((x, index) =>
        ball([x, -0.42 - (index % 2) * 0.3, 0], [0.09, 0.16, 0.09], '#e4f4ff', 10),
      ),
    ),
];

const PLANETS: Build[] = [
  // Com anel.
  () => {
    const ring = new Shape();
    ring.absellipse(0, 0, 1.15, 1.15, 0, PI * 2, false, 0);
    ring.holes.push(new Path().absellipse(0, 0, 0.82, 0.82, 0, PI * 2, true, 0));
    return join(
      ball([0, 0, 0], 0.62, ({ y }) => mix(WHITE, '#a8a8a8', 0.5 + 0.5 * sin(y * 13))),
      slab(ring, 0.1, '#fff0c8', 0.03).rotateX(1.25),
    ).rotateZ(0.35);
  },
  // Lua com crateras.
  () =>
    join(
      ball([0, 0, 0], 0.86, '#e6e6e6'),
      ...[
        [-0.3, 0.3, 0.74, 0.2],
        [0.34, 0.1, 0.78, 0.14],
        [-0.05, -0.38, 0.76, 0.17],
        [0.42, -0.42, 0.62, 0.1],
      ].map(([x, y, z, radius]) => ball([x, y, z], [radius, radius, 0.05], '#a9a9a9', 14)),
    ),
  // Lua crescente, gordinha e de pontas macias.
  () =>
    blob(
      ({ x, y, z }) => {
        const angle = PI - x * 1.95;
        const reach = 0.62 + y * 0.3;
        return [cos(angle) * reach + 0.12, sin(angle) * reach, z * 0.24];
      },
      WHITE,
      16,
    ),
  // Planetinha com duas luas.
  () =>
    join(
      ball(
        [0, 0, 0],
        0.6,
        ({ x, y }) => mix('#9fd6a8', '#cfe6ff', 0.5 + 0.8 * sin(x * 7) * cos(y * 6)),
        26,
      ),
      ball([0.86, 0.36, 0.1], 0.17, bright, 12),
      ball([-0.8, -0.46, 0.1], 0.12, '#d0d0d0', 10),
    ),
];

const MUSHROOMS: Build[] = [
  // De chapéu redondo e pintas.
  () =>
    join(
      ball([0, 0.2, 0], [0.8, 0.55, 0.8], ({ y }) => mix('#9a9a9a', WHITE, y * 2 + 0.6)),
      ball([0, -0.42, 0], [0.3, 0.5, 0.3], bright),
      ...[
        [-0.3, 0.5, 0.52, 0.13],
        [0.32, 0.38, 0.62, 0.11],
        [0.02, 0.22, 0.8, 0.12],
      ].map(([x, y, z, radius]) => ball([x, y, z], [radius, radius, 0.05], bright, 10)),
    ),
  // Alto, de chapéu pontudo.
  () =>
    join(
      lathe(
        [
          [0.72, -0.05],
          [0.5, 0.2],
          [0.22, 0.62],
          [0, 1.05],
        ],
        ({ y }) => mix('#a5a5a5', WHITE, y + 0.2),
        { sides: 24 },
      ),
      ball([0, -0.05, 0], [0.7, 0.07, 0.7], '#d9d9d9'),
      line(
        [
          [0, 0, 0],
          [0.05, -0.5, 0],
          [-0.03, -0.98, 0],
        ],
        0.14,
        bright,
        8,
      ),
    ),
  // Dois irmãos.
  () =>
    join(
      ball([-0.26, 0.3, 0], [0.56, 0.4, 0.56], WHITE),
      ball([-0.26, -0.24, 0], [0.18, 0.56, 0.18], bright, 14),
      ball([0.44, -0.16, 0.1], [0.38, 0.28, 0.38], '#d0d0d0', 16),
      ball([0.44, -0.5, 0.1], [0.12, 0.34, 0.12], bright, 12),
      // Montinho de terra em que os dois crescem.
      ball([0.06, -0.78, 0.04], [0.56, 0.14, 0.34], '#8a8a8a', 14),
    ),
];

const WINDMILLS: Build[] = [
  // De papel, com quatro pás.
  () =>
    join(
      ...around(4, (angle) => {
        const blade = new Shape();
        blade.moveTo(0, 0);
        blade.lineTo(0.95, 0.05);
        blade.quadraticCurveTo(0.7, 0.62, 0.1, 0.55);
        blade.closePath();
        return slab(blade, 0.12, angle % PI < 1 ? WHITE : '#a9a9a9', 0.03).rotateZ(angle);
      }),
      ball([0, 0, 0.08], 0.13, bright, 12),
    ),
  // De oito gomos.
  () =>
    join(
      ...around(8, (angle) =>
        ball(
          [0.56, 0, 0],
          [0.42, 0.17, 0.07],
          Math.round(angle / (PI / 4)) % 2 ? '#a9a9a9' : WHITE,
          12,
        )
          .rotateX(0.5)
          .rotateZ(angle),
      ),
      ball([0, 0, 0.06], 0.18, bright, 12),
    ),
  // Hélice de três pás com aro.
  () =>
    join(
      ...around(3, (angle) =>
        ball([0.48, 0, 0], [0.46, 0.2, 0.08], WHITE, 14).rotateX(0.4).rotateZ(angle),
      ),
      torus(0.98, 0.05, '#c4c4c4'),
      ball([0, 0, 0.06], 0.16, bright, 12),
    ),
];

/** Bichinhos e brinquedos que passam voando. */
const FLYERS: Build[] = [
  // Aviãozinho de papel.
  () =>
    join(
      slab(
        polygon([
          [-0.9, 0.35],
          [1, 0.05],
          [-0.7, -0.05],
        ]),
        0.07,
        WHITE,
        0.02,
      ),
      slab(
        polygon([
          [-0.6, -0.05],
          [1, 0.04],
          [-0.5, -0.5],
        ]),
        0.07,
        '#a9a9a9',
        0.02,
      ).translate(0, 0, 0.03),
    ),
  // Passarinho.
  () =>
    join(
      ball([0, 0, 0], [0.6, 0.44, 0.4], ({ y }) => mix('#ffffff', '#c9c9c9', y + 0.4)),
      ball([0.44, 0.3, 0], 0.3, WHITE, 16),
      spike([0.7, 0.28, 0], [1, -0.1, 0], 0.26, 0.09, 0.09, () => new Color('#ffb54d')),
      ball([0.54, 0.38, 0.24], 0.055, '#2a2733', 8),
      ball([-0.08, 0.1, 0.34], [0.36, 0.2, 0.1], '#bdbdbd', 14).rotateZ(-0.35),
      ball([-0.72, 0.1, 0], [0.34, 0.12, 0.16], '#c9c9c9', 12).rotateZ(-0.3),
    ),
  // Disco voador.
  () =>
    join(
      ball([0, -0.06, 0], [1, 0.22, 1], WHITE),
      ball([0, 0.16, 0], [0.46, 0.4, 0.46], '#bfeaff'),
      ...around(7, (angle) => ball([cos(angle) * 0.8, -0.12, sin(angle) * 0.8], 0.09, bright, 8)),
    ),
  // Peixinho.
  () =>
    join(
      ball([0.1, 0, 0], [0.68, 0.46, 0.26], ({ x }) =>
        mix('#ffffff', '#a9a9a9', 0.5 + 0.5 * sin(x * 9)),
      ),
      ...[-1, 1].map((side) => ball([-0.74, side * 0.2, 0], [0.3, 0.17, 0.08], '#d0d0d0', 12)),
      ball([0.02, 0.44, 0], [0.26, 0.16, 0.06], '#d0d0d0', 12),
      ball([0.46, 0.12, 0.2], 0.09, bright, 10),
      ball([0.5, 0.12, 0.27], 0.045, '#2a2733', 8),
    ),
];

const TOY_CATALOG = {
  leaf: { motion: 'fall', surface: 'leaf', size: 0.022, models: LEAVES },
  petal: { motion: 'fall', surface: 'velvet', size: 0.015, slow: 1.2, models: PETALS },
  confetti: { motion: 'fall', surface: 'paper', size: 0.009, models: CONFETTI },
  streamer: { motion: 'fall', surface: 'paper', size: 0.026, models: STREAMERS },
  snowflake: {
    motion: 'fall',
    size: 0.02,
    flat: true,
    slow: 1.3,
    lightness: 0.72,
    models: SNOWFLAKES,
  },
  flower: { motion: 'fall', surface: 'velvet', size: 0.022, slow: 1.1, models: FLOWERS },
  candy: { motion: 'fall', surface: 'wax', size: 0.022, models: CANDIES },
  star: { motion: 'twinkle', size: 0.018, flat: true, models: STARS },
  bubble: { motion: 'rise', size: 0.03, look: 'bubble', lightness: 0.7, models: BUBBLES },
  heart: { motion: 'rise', size: 0.02, upright: true, models: HEARTS },
  balloon: { motion: 'rise', size: 0.034, upright: true, models: BALLOONS },
  note: { motion: 'rise', size: 0.021, upright: true, models: NOTES },
  light: {
    motion: 'hover',
    size: 0.045,
    look: 'glow',
    flat: true,
    models: [() => new PlaneGeometry(2, 2)],
  },
  sparkle: { motion: 'twinkle', size: 0.016, flat: true, lightness: 0.78, models: SPARKLES },
  butterfly: {
    motion: 'hover',
    surface: 'velvet',
    size: 0.03,
    upright: true,
    flap: 3.4,
    models: BUTTERFLIES,
  },
  cloud: {
    motion: 'cross',
    surface: 'plush',
    size: 0.052,
    upright: true,
    slow: 1.6,
    lightness: 0.72,
    models: CLOUDS,
  },
  planet: { motion: 'hover', surface: 'rough', size: 0.026, upright: true, models: PLANETS },
  mushroom: {
    motion: 'fall',
    surface: 'velvet',
    size: 0.022,
    upright: true,
    slow: 1.2,
    models: MUSHROOMS,
  },
  windmill: { motion: 'cross', surface: 'paper', size: 0.026, flat: true, models: WINDMILLS },
  flyer: { motion: 'cross', surface: 'paper', size: 0.032, upright: true, models: FLYERS },
} satisfies Record<string, Toy>;

export type ToyKind = keyof typeof TOY_CATALOG;
export const TOYS: Record<ToyKind, Toy> = TOY_CATALOG;
export const TOY_KINDS = Object.keys(TOY_CATALOG) as ToyKind[];
