import { BufferGeometry, Color, Path, Shape, Vector2, Vector3 } from 'three';
import { heartShape, starShape } from './accessories';
import { Point, ball, join, leaf, mix, slab, tube } from './geometry';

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
  /** Sem `look`, é um sólido iluminado; `glow` é um ponto de luz e não tem malha. */
  look?: 'bubble' | 'glow';
  build?(): BufferGeometry;
}

const { PI, cos, sin } = Math;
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

const snowflake = (): BufferGeometry =>
  join(
    ...around(6, (angle) => {
      const at = (radius: number, turn = 0): Point => [
        cos(angle + turn) * radius,
        sin(angle + turn) * radius,
        0,
      ];
      return join(
        tube([[0, 0, 0], at(0.5), at(1)], 0.07, '#ffffff', 3),
        tube([at(0.55), at(0.72, 0.2), at(0.85, 0.36)], 0.05, '#ffffff', 3),
        tube([at(0.55), at(0.72, -0.2), at(0.85, -0.36)], 0.05, '#ffffff', 3),
      );
    }),
  );

const flower = (): BufferGeometry =>
  join(
    ...around(6, (angle) =>
      ball([0, 0, 0], [0.42, 0.27, 0.13], ({ x }) => mix('#ffffff', '#c8c8c8', x + 0.4))
        .translate(0.55, 0, 0)
        .rotateZ(angle),
    ),
    ball([0, 0, 0.05], [0.28, 0.28, 0.2], bright),
  );

const butterfly = (): BufferGeometry => {
  const wing = (side: number) => {
    const paint = ({ x, y }: Vector3) => mix('#ffffff', '#8c8c8c', Math.hypot(x, y) - 0.35);
    return [
      ball([side * 0.52, 0.35, 0], [0.5, 0.42, 0.06], paint),
      ball([side * 0.4, -0.38, 0], [0.36, 0.34, 0.06], paint),
      ball([side * 0.6, 0.42, 0.04], [0.15, 0.14, 0.06], bright),
      tube(
        [
          [0, 0.45, 0],
          [side * 0.1, 0.7, 0],
          [side * 0.24, 0.85, 0],
        ],
        0.025,
        '#d8d8d8',
      ),
    ];
  };
  return join(...wing(1), ...wing(-1), ball([0, 0, 0.03], [0.09, 0.52, 0.1], '#55505c'));
};

const balloon = (): BufferGeometry =>
  join(
    ball([0, 0.35, 0], [0.72, 0.85, 0.72], ({ y }) => mix('#c9c9c9', '#ffffff', y + 0.4)),
    ball([0, -0.53, 0], [0.12, 0.09, 0.12], '#dddddd'),
    tube(
      [
        [0, -0.55, 0],
        [0.1, -0.95, 0],
        [-0.08, -1.35, 0],
        [0.05, -1.7, 0],
      ],
      0.025,
      bright,
    ),
  );

const note = (): BufferGeometry =>
  join(
    ball([-0.45, -0.62, 0], [0.3, 0.23, 0.16], '#ffffff'),
    ball([0.5, -0.45, 0], [0.3, 0.23, 0.16], '#ffffff'),
    tube(
      [
        [-0.2, -0.6, 0],
        [-0.2, 0.1, 0],
        [-0.2, 0.65, 0],
      ],
      0.07,
      '#ffffff',
    ),
    tube(
      [
        [0.75, -0.43, 0],
        [0.75, 0.2, 0],
        [0.75, 0.82, 0],
      ],
      0.07,
      '#ffffff',
    ),
    tube(
      [
        [-0.2, 0.62, 0],
        [0.28, 0.71, 0],
        [0.75, 0.8, 0],
      ],
      0.13,
      '#ffffff',
    ),
  );

const cloud = (): BufferGeometry => {
  const paint = ({ y }: Vector3) => mix('#b9b9c9', '#ffffff', y + 0.5);
  return join(
    ball([0, 0.1, 0], [0.55, 0.5, 0.4], paint),
    ball([-0.55, -0.08, 0], [0.42, 0.34, 0.34], paint),
    ball([0.55, -0.05, 0], [0.45, 0.38, 0.34], paint),
    ball([0, -0.2, 0.05], [0.8, 0.24, 0.32], paint),
  );
};

const candy = (): BufferGeometry => {
  const wrapper = (side: number) =>
    ball([side * 0.8, 0, 0], [0.24, 0.36, 0.1], ({ x }) =>
      mix('#ffffff', '#bdbdbd', 1 - Math.abs(x)),
    );
  return join(
    ball([0, 0, 0], [0.58, 0.46, 0.46], ({ x, y }) =>
      sin((x + y * 0.5) * 11) > 0 ? bright() : new Color('#ffffff'),
    ),
    wrapper(1),
    wrapper(-1),
  );
};

/** Serpentina: uma mola de papel. */
const streamer = (): BufferGeometry =>
  tube(
    Array.from({ length: 26 }, (_, index): Point => {
      const angle = (index / 25) * PI * 6;
      return [cos(angle) * 0.32, (index / 25 - 0.5) * 2, sin(angle) * 0.32];
    }),
    0.07,
    '#ffffff',
    120,
  );

const planet = (): BufferGeometry => {
  const ring = new Shape();
  ring.absellipse(0, 0, 1.15, 1.15, 0, PI * 2, false, 0);
  ring.holes.push(new Path().absellipse(0, 0, 0.82, 0.82, 0, PI * 2, true, 0));
  return join(
    ball([0, 0, 0], 0.62, ({ y }) => mix('#ffffff', '#a8a8a8', 0.5 + 0.5 * sin(y * 13))),
    slab(ring, 0.1, '#fff0c8', 0.03).rotateX(1.25),
  ).rotateZ(0.35);
};

const mushroom = (): BufferGeometry =>
  join(
    ball([0, 0.2, 0], [0.8, 0.55, 0.8], ({ y }) => mix('#9a9a9a', '#ffffff', y * 2 + 0.6)),
    ball([0, -0.42, 0], [0.3, 0.5, 0.3], bright),
    ...[
      [-0.3, 0.5, 0.52, 0.13],
      [0.32, 0.38, 0.62, 0.11],
      [0.02, 0.22, 0.8, 0.12],
    ].map(([x, y, z, radius]) => ball([x, y, z], [radius, radius, 0.05], bright)),
  );

/** Catavento de quatro pás. */
const windmill = (): BufferGeometry =>
  join(
    ...around(4, (angle) => {
      const blade = new Shape();
      blade.moveTo(0, 0);
      blade.lineTo(0.95, 0.05);
      blade.quadraticCurveTo(0.7, 0.62, 0.1, 0.55);
      blade.closePath();
      return slab(blade, 0.12, angle % PI < 1 ? '#ffffff' : '#a9a9a9', 0.03).rotateZ(angle);
    }),
    ball([0, 0, 0.08], 0.13, bright),
  );

const TOY_CATALOG = {
  leaf: {
    motion: 'fall',
    size: 0.022,
    build: () =>
      leaf([0, 0, 0], 0, 0, 2.2, ({ x }) => mix('#bdbdbd', '#ffffff', x / 2)).translate(-1.1, 0, 0),
  },
  petal: {
    motion: 'fall',
    size: 0.015,
    slow: 1.2,
    build: () =>
      ball([0, 0, 0], [0.58, 1, 0.13], ({ y }) => mix('#ffffff', '#c2c2c2', 0.4 - y * 0.6)),
  },
  confetti: {
    motion: 'fall',
    size: 0.009,
    build: () =>
      thin(
        new Shape([
          new Vector2(-1, -0.6),
          new Vector2(1, -0.6),
          new Vector2(1, 0.6),
          new Vector2(-1, 0.6),
        ]),
      ),
  },
  streamer: { motion: 'fall', size: 0.026, build: streamer },
  snowflake: {
    motion: 'fall',
    size: 0.02,
    flat: true,
    slow: 1.3,
    lightness: 0.8,
    build: snowflake,
  },
  flower: { motion: 'fall', size: 0.021, slow: 1.1, build: flower },
  candy: { motion: 'fall', size: 0.021, build: candy },
  star: { motion: 'twinkle', size: 0.017, flat: true, build: () => thin(starShape(1), 0.4) },
  bubble: {
    motion: 'rise',
    size: 0.03,
    look: 'bubble',
    lightness: 0.7,
    build: () => ball([0, 0, 0], 1, '#ffffff'),
  },
  heart: { motion: 'rise', size: 0.018, upright: true, build: () => thin(heartShape(0.85), 0.5) },
  balloon: { motion: 'rise', size: 0.034, upright: true, build: balloon },
  note: { motion: 'rise', size: 0.02, upright: true, build: note },
  light: { motion: 'hover', size: 0.045, look: 'glow', flat: true },
  sparkle: {
    motion: 'twinkle',
    size: 0.016,
    flat: true,
    lightness: 0.78,
    build: () =>
      thin(
        polar((angle) => 0.28 + 0.72 * Math.abs(cos(angle * 2)) ** 5),
        0.22,
      ),
  },
  butterfly: { motion: 'hover', size: 0.03, upright: true, flap: 3.4, build: butterfly },
  cloud: { motion: 'cross', size: 0.05, upright: true, slow: 1.6, lightness: 0.8, build: cloud },
  planet: { motion: 'hover', size: 0.026, upright: true, build: planet },
  mushroom: { motion: 'fall', size: 0.022, upright: true, slow: 1.2, build: mushroom },
  windmill: { motion: 'cross', size: 0.026, flat: true, build: windmill },
} satisfies Record<string, Toy>;

export type ToyKind = keyof typeof TOY_CATALOG;
export const TOYS: Record<ToyKind, Toy> = TOY_CATALOG;
export const TOY_KINDS = Object.keys(TOY_CATALOG) as ToyKind[];
