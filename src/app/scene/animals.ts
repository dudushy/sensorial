import { BufferGeometry, Color, Vector3 } from 'three';
import { Character, around, polygon, shaded } from './character';
import {
  Paint,
  Point,
  ball,
  blob,
  disc,
  join,
  lathe,
  leaf,
  made,
  mix,
  slab,
  spike,
  spread,
  step,
  torus,
  tube,
} from './geometry';
import type { Skin } from './skin';

const { PI, abs, atan2, cos, exp, floor, hypot, max, min, sin } = Math;

const FUR: Skin = {
  surface: 'fur',
  roughness: 0.85,
  mottle: { scale: 9, strength: 0.1 },
  fuzz: 0.35,
};
const HIDE: Skin = { surface: 'leather', roughness: 0.6, mottle: { scale: 16, strength: 0.1 } };
const SCALES: Skin = { surface: 'scales', roughness: 0.42, mottle: { scale: 12, strength: 0.12 } };
const FEATHERS: Skin = { surface: 'feather', roughness: 0.75, fuzz: 0.25 };
/** Pele molhada de quem vive no mar. */
const WET: Skin = { surface: 'wax', roughness: 0.16, mottle: { scale: 34, strength: 0.08 } };

const DARK = '#2b2430';
const CLAW = '#fff6df';

const both = <T>(make: (side: number) => T): T[] => [make(-1), make(1)];
const plain = (color: string) => (): Color => new Color(color);

const random = (x: number, y: number, z: number): number => {
  const value = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return value - floor(value);
};

/** Manchas de formato irregular, como as da girafa: `edge` é zero na divisa entre duas. */
function blotch({ x, y, z }: Vector3, size: number): { edge: number; pick: number } {
  const [px, py, pz] = [x / size, y / size, z / size];
  const [cx, cy, cz] = [floor(px), floor(py), floor(pz)];
  let [first, second, pick] = [9, 9, 0];
  for (let i = cx - 1; i <= cx + 1; i++) {
    for (let j = cy - 1; j <= cy + 1; j++) {
      for (let k = cz - 1; k <= cz + 1; k++) {
        const distance = hypot(
          i + random(i, j, k) - px,
          j + random(j, k, i) - py,
          k + random(k, i, j) - pz,
        );
        if (distance < first) [first, second, pick] = [distance, first, random(i + 7, j, k)];
        else if (distance < second) second = distance;
      }
    }
  }
  return { edge: second - first, pick };
}

/** Pelo malhado: algumas manchas escuras, com o contorno macio. */
const spotted =
  (coat: string, spot: string, size: number, share: number) =>
  (point: Vector3): Color => {
    const { edge, pick } = blotch(point, size);
    return pick < share ? mix(coat, spot, step(0.04, 0.12, edge)) : new Color(coat);
  };

/** Listras que saem das costas e somem na frente do rosto. */
const striped =
  (coat: string, stripe: string, width: number) =>
  ({ x, y, z }: Vector3): Color => {
    const wave = sin((y + abs(x) * 0.35 + 5 * sin(x * 0.09)) / width);
    return mix(coat, stripe, step(0.25, 0.5, wave) * step(26, 44, abs(x) + max(0, 14 - z)));
  };

/** Focinho e bochechas claros, pintados na própria cabeça. */
const masked =
  (coat: Paint, light: string, [cx, cy]: [number, number], [rx, ry]: [number, number]): Paint =>
  (point, direction) => {
    const base = typeof coat === 'string' ? new Color(coat) : coat(point, direction);
    const reach = hypot((point.x - cx) / rx, (point.y - cy) / ry);
    return point.z > 0 ? base.lerp(new Color(light), step(1.08, 0.88, reach)) : base;
  };

/** Cabeça redonda com focinho macio, sem degrau, para o rosto assentar por cima. */
const headOf = (
  [cx, cy, cz]: Point,
  [rx, ry, rz]: Point,
  paint: Paint,
  { muzzle = 12, wide = 0.42 } = {},
): BufferGeometry =>
  blob(
    ({ x, y, z }) => {
      const bump = z > 0 ? muzzle * exp(-((x / wide) ** 2) - ((y + 0.36) / 0.3) ** 2) : 0;
      return [cx + x * rx, cy + y * ry, cz + z * rz + bump];
    },
    paint,
    30,
  );

interface Critter {
  name: string;
  family?: string;
  hues?: number[];
  skin?: Skin;
  coat: Paint;
  /** Pintura da cabeça, quando muda. */
  head?: Paint;
  belly: string;
  nose?: string;
  noseSize?: Point;
  muzzle?: number;
  size?: Point;
  /** Partes da cor do pelo: orelhas e rabo. */
  parts?: () => BufferGeometry[];
  /** Partes de cor fixa. */
  extras?: () => BufferGeometry[];
}

/** Bicho sentado, de pelúcia: cabeça grande, corpo redondo e patinhas. */
const critter = ({
  name,
  family,
  hues = [0],
  skin = FUR,
  coat,
  head = coat,
  belly,
  nose = DARK,
  noseSize = [7, 5, 5],
  muzzle = 12,
  size = [70, 57, 56],
  parts = () => [],
  extras = () => [],
}: Critter): Character => ({
  name,
  family,
  hues,
  faces: [{ x: 0, y: 24, scale: 0.86 }],
  clip: [42, 62],
  skin,
  trim: skin.surface,
  clean: true,
  body: () =>
    join(
      headOf([0, 24, 0], size, head, { muzzle }),
      ball([0, -54, 0], [50, 44, 44], coat, 30),
      ...both((side) => ball([side * 27, -87, 20], [17, 11, 19], coat, 16)),
      ...parts(),
    ),
  detail: () =>
    join(
      ball([0, -54, 12], [34, 33, 36], belly, 24),
      made('wax', ball([0, 17, size[2] + muzzle * 0.8 - 1], noseSize, nose, 14)),
      ...extras(),
    ),
});

const roundEar = (x: number, y: number, radius: number, paint: Paint, z = -4) =>
  both((side) => ball([side * x, y, z], [radius, radius, radius * 0.55], paint, 20));
const pointyEar = (paint: (along: number) => Color, size: Point = [38, 23, 14], y = 58, z = 0) =>
  both((side) => spike([side * 40, y, z], [side * 0.3, 1, 0], ...size, paint));
/** Bigodes. */
const whiskers = (color = '#ffffff') =>
  both((side) =>
    join(
      ...[-1, 0, 1].map((row) =>
        tube(
          [
            [side * 44, 12 + row * 5, 46],
            [side * 84, 14 + row * 12, 40],
          ],
          0.9,
          color,
          3,
        ),
      ),
    ),
  );
const tail = (paint: Paint, radius = 9): BufferGeometry =>
  tube(
    [
      [30, -80, -30],
      [70, -70, -34],
      [84, -38, -30],
      [74, -12, -28],
    ],
    radius,
    paint,
    20,
  );

const MAMMALS: Character[] = [
  critter({
    name: 'macaco',
    coat: '#8a5230',
    head: ({ x, y, z }) => {
      // Máscara clara em forma de coração, em volta dos olhos e da boca.
      const eyes = hypot((abs(x) - 22) / 29, (y - 32) / 25);
      const mouth = hypot(x / 44, (y - 4) / 25);
      return mix('#ffd9ae', '#8a5230', z > 0 ? step(0.92, 1.05, min(eyes, mouth)) : 1);
    },
    belly: '#ffd9ae',
    nose: '#5f3520',
    parts: () => [...roundEar(72, 26, 22, '#8a5230'), tail('#8a5230', 7)],
    extras: () => [
      ...roundEar(73, 26, 14, '#ffc79a', 5),
      // A banana de lanche.
      made(
        'wax',
        tube(
          [
            [-58, -34, 36],
            [-48, -58, 48],
            [-26, -68, 54],
          ],
          9,
          '#ffd92e',
        ),
      ),
    ],
  }),
  critter({
    name: 'leão',
    hues: [0, -8],
    coat: '#f2b04a',
    head: masked('#f2b04a', '#ffe6b8', [0, 6], [32, 20]),
    belly: '#ffe6b8',
    nose: '#7a3a24',
    noseSize: [10, 6, 6],
    size: [62, 54, 54],
    parts: () => [tail('#f2b04a', 6)],
    extras: () => [
      // Juba em duas voltas, atrás do rosto.
      ...around(17, (angle) =>
        ball(
          [cos(angle) * 62, 24 + sin(angle) * 56, -6],
          [21, 21, 20],
          ({ y }) => mix('#a8501c', '#d97a2a', (y + 40) / 130),
          14,
        ),
      ),
      ball([0, 24, -24], [70, 64, 34], '#a8501c', 24),
      ball([72, -8, -28], [14, 18, 13], '#a8501c', 14),
      ...roundEar(44, 74, 14, '#f2b04a', 12),
    ],
  }),
  critter({
    name: 'gato',
    hues: [0, 190, -20],
    skin: { ...FUR, streaks: { frequency: 7, strength: 0.4, color: '#7d6a62' } },
    coat: '#b8a398',
    head: masked('#b8a398', '#fff3e6', [0, 6], [30, 19]),
    belly: '#fff3e6',
    nose: '#ff8fa3',
    parts: () => [...pointyEar(plain('#b8a398')), tail('#b8a398')],
    extras: () => [
      ...pointyEar(plain('#ffc4d0'), [25, 13, 8], 60, 7),
      ...whiskers(),
      made(
        'fabric',
        torus(41, 5, '#e8323f')
          .rotateX(PI / 2)
          .translate(0, -24, 2),
      ),
      ball([0, -29, 45], 7, '#ffc93c', 14),
    ],
  }),
  critter({
    name: 'gato preto',
    family: 'gato',
    coat: '#3a3442',
    belly: '#4d4658',
    nose: '#ff8fa3',
    parts: () => [...pointyEar(plain('#3a3442')), tail('#3a3442')],
    extras: () => [
      ...pointyEar(plain('#a8647c'), [25, 13, 8], 60, 7),
      ...whiskers(),
      ball([0, -26, 44], [7, 7, 6], '#ffc93c', 14),
    ],
  }),
  critter({
    name: 'cachorro',
    hues: [0, -12, 14],
    coat: '#d99a5b',
    head: masked('#d99a5b', '#fff1dd', [0, 14], [21, 46]),
    belly: '#fff1dd',
    noseSize: [10, 7, 6],
    muzzle: 17,
    parts: () => [tail('#d99a5b', 8)],
    extras: () => [
      // Orelhas caídas.
      ...both((side) =>
        ball([0, 0, 0], [17, 42, 11], '#8a5230', 20)
          .rotateZ(side * 0.32)
          .translate(side * 70, 26, 4),
      ),
      made(
        'leather',
        torus(41, 5, '#3f7fe0')
          .rotateX(PI / 2)
          .translate(0, -24, 2),
      ),
      ball([0, -31, 45], [8, 8, 3], '#ffc93c', 14),
    ],
  }),
  critter({
    name: 'dálmata',
    family: 'cachorro',
    coat: spotted('#fbf9f6', DARK, 26, 0.42),
    head: (point) =>
      hypot(point.x, point.y - 20) < 46 && point.z > 0
        ? new Color('#fbf9f6')
        : spotted('#fbf9f6', DARK, 26, 0.42)(point),
    belly: '#ffffff',
    noseSize: [10, 7, 6],
    muzzle: 17,
    parts: () => [tail('#fbf9f6', 6)],
    extras: () => [
      ...both((side) =>
        ball([0, 0, 0], [16, 36, 11], DARK, 20)
          .rotateZ(side * 0.42)
          .translate(side * 70, 34, 2),
      ),
      made(
        'leather',
        torus(41, 5, '#e8323f')
          .rotateX(PI / 2)
          .translate(0, -24, 2),
      ),
      ball([0, -31, 45], [8, 8, 3], '#ffc93c', 14),
    ],
  }),
  critter({
    name: 'tigre',
    hues: [0, -6],
    coat: striped('#ff9a3a', '#3a2420', 4.4),
    head: masked(striped('#ff9a3a', '#3a2420', 4.4), '#fff6ea', [0, 4], [32, 18]),
    belly: '#fff6ea',
    nose: '#e87a7f',
    parts: () => [
      ...roundEar(48, 72, 20, '#ff9a3a'),
      tail(({ x, y }) => mix('#ff9a3a', '#3a2420', step(0.2, 0.4, sin((x - y) * 0.17)))),
    ],
    extras: () => [...roundEar(48, 71, 12, '#fff6ea', 4), ...whiskers()],
  }),
  critter({
    name: 'elefante',
    hues: [0, 120],
    skin: HIDE,
    coat: '#9fb0c8',
    belly: '#c3cfe0',
    muzzle: 6,
    noseSize: [4, 4, 4],
    nose: '#9fb0c8',
    parts: () => both((side) => ball([side * 74, 34, -10], [32, 40, 8], '#9fb0c8', 26)),
    extras: () => [
      ...both((side) => ball([side * 75, 33, -4], [22, 30, 6], '#ffb9c8', 22)),
      // Tromba que desce e se enrola na ponta.
      tube(
        [
          [0, 14, 52],
          [0, -6, 70],
          [2, -30, 74],
          [14, -48, 74],
          [30, -44, 74],
        ],
        12,
        ({ y }) => mix('#8797b0', '#a9b9d0', step(-0.4, 0.4, sin(y * 0.8))),
        36,
      ),
      ...both((side) => spike([side * 24, -4, 50], [side * 0.2, -0.7, 0.8], 24, 6, 6, plain(CLAW))),
    ],
  }),
  critter({
    name: 'panda',
    coat: '#2f2b36',
    head: ({ x, y, z }) =>
      mix(
        '#2f2b36',
        '#fdfcfa',
        z > 0 ? step(0.9, 1.06, hypot((abs(x) - 25 - (y - 26) * -0.2) / 17, (y - 25) / 21)) : 1,
      ),
    belly: '#fdfcfa',
    parts: () => roundEar(50, 74, 21, '#2f2b36'),
    extras: () => [
      // Broto de bambu.
      made(
        'leaf',
        tube(
          [
            [-52, -72, 40],
            [-40, -36, 52],
            [-30, -6, 60],
          ],
          4.5,
          ({ y }) => mix('#4fae3a', '#a7dd6a', step(0.7, 0.9, sin(y * 0.3))),
          20,
        ),
      ),
      leaf([-34, -18, 58], 2.6, 0.5, 30),
      leaf([-38, -30, 54], 3.4, 0.2, 28),
    ],
  }),
  critter({
    name: 'raposa',
    hues: [0, -10],
    coat: '#f27a2e',
    head: (point) => {
      const { x, y, z } = point;
      return mix('#f27a2e', '#fff6ea', z > -10 ? step(6, -6, y - 12 - abs(x) * 0.28) : 0);
    },
    belly: '#fff6ea',
    muzzle: 18,
    parts: () =>
      pointyEar((along) => mix('#f27a2e', '#3a2420', step(0.45, 0.6, along)), [46, 23, 14]),
    extras: () => [
      ...pointyEar(plain('#fff0e0'), [26, 12, 8], 60, 7),
      // Rabo peludo de ponta branca.
      ball([0, 0, 0], [20, 44, 20], ({ y }) => mix('#f27a2e', '#fff6ea', step(16, 24, y)), 24)
        .rotateZ(-0.5)
        .translate(66, -44, -26),
    ],
  }),
  critter({
    name: 'porquinho',
    hues: [0, -14],
    skin: { ...HIDE, fuzz: 0.2 },
    coat: '#ffa9bc',
    belly: '#ffc9d5',
    nose: '#ff829c',
    noseSize: [15, 10, 8],
    parts: () => pointyEar(plain('#ff96ad'), [30, 20, 10], 60, 8),
    extras: () => [
      ...both((side) => ball([side * 5, 17, 72], [2.4, 4, 2], '#b84a66', 10)),
      tube(
        Array.from({ length: 16 }, (_, index): Point => {
          const turn = index * 0.75;
          return [50 + index * 1.7, -56 + sin(turn) * 9, -30 + cos(turn) * 9];
        }),
        3.4,
        '#ff829c',
        44,
      ),
    ],
  }),
  critter({
    name: 'coala',
    coat: '#a7adba',
    belly: '#f1f2f6',
    noseSize: [10, 15, 8],
    muzzle: 6,
    parts: () => roundEar(66, 56, 29, '#a7adba'),
    extras: () => [
      ...roundEar(66, 55, 19, '#ffdbe4', 6),
      leaf([26, -40, 44], -0.6, 0.9, 40),
      leaf([28, -42, 44], -0.1, 0.4, 36),
    ],
  }),
  critter({
    name: 'vaquinha',
    coat: spotted('#fdfbf7', '#3a3138', 44, 0.45),
    head: masked(spotted('#fdfbf7', '#3a3138', 44, 0.45), '#ffc2c8', [0, 2], [40, 20]),
    belly: '#fdfbf7',
    nose: '#ffc2c8',
    noseSize: [4, 3, 3],
    muzzle: 15,
    parts: () => both((side) => ball([side * 74, 44, 0], [22, 12, 9], '#fdfbf7', 18)),
    extras: () => [
      ...both((side) => spike([side * 30, 70, 0], [side * 0.45, 1, 0], 27, 9, 9, plain(CLAW))),
      ...both((side) => ball([side * 10, 6, 71], [3, 4, 2], '#b86a78', 10)),
      made(
        'leather',
        torus(41, 4, '#8a5230')
          .rotateX(PI / 2)
          .translate(0, -24, 2),
      ),
      lathe(
        [
          [0, -46],
          [12, -46],
          [8, -30],
          [0, -28],
        ],
        '#f0b429',
        { smooth: false, sides: 20 },
      ).translate(0, 0, 46),
    ],
  }),
  critter({
    name: 'hipopótamo',
    hues: [0, 60],
    skin: HIDE,
    coat: '#a58cc0',
    head: ({ y }) => mix('#c9a6cf', '#a58cc0', step(-10, 22, y)),
    belly: '#d9c2e0',
    nose: '#a58cc0',
    noseSize: [3, 2, 2],
    muzzle: 22,
    size: [70, 56, 54],
    parts: () => roundEar(44, 76, 13, '#a58cc0'),
    extras: () => [
      ...both((side) => ball([side * 14, 14, 72], [4, 3, 3], '#6f5a88', 10)),
      ...both((side) => ball([side * 17, -9, 70], [5, 7, 4], CLAW, 12)),
    ],
  }),
  critter({
    name: 'capivara',
    hues: [0, -6],
    coat: ({ y }) => mix('#8a5a34', '#b8804c', (y + 90) / 170),
    belly: '#c99a68',
    noseSize: [15, 8, 6],
    nose: '#5a3822',
    muzzle: 24,
    size: [62, 52, 56],
    parts: () => roundEar(44, 66, 12, '#8a5a34'),
    // Toda capivara equilibra uma laranja na cabeça.
    extras: () => [
      made('peel', ball([0, 87, 0], [15, 14, 15], '#ff9417', 18)),
      leaf([2, 98, 0], -0.4, 0.1, 18),
    ],
  }),
  critter({
    name: 'zebra',
    coat: striped('#fdfbf7', '#2f2b36', 3.6),
    head: masked(striped('#fdfbf7', '#2f2b36', 3.6), '#8f8792', [0, 0], [34, 17]),
    belly: '#fdfbf7',
    nose: '#6d6670',
    noseSize: [3, 2, 2],
    muzzle: 17,
    parts: () =>
      both((side) =>
        ball([0, 0, 0], [11, 24, 8], '#fdfbf7', 18)
          .rotateZ(side * -0.3)
          .translate(side * 48, 78, -4),
      ),
    extras: () => [
      ...both((side) => ball([side * 10, 8, 70], [3, 4, 2], '#3a3540', 10)),
      // Crina.
      ...[-3, -2, -1, 0, 1, 2, 3].map((index) =>
        ball(
          [0, 82 - abs(index) * 2, index * 9 - 8],
          [7, 15, 8],
          index % 2 ? '#fdfbf7' : '#2f2b36',
          12,
        ),
      ),
    ],
  }),
  critter({
    name: 'unicórnio',
    hues: [0],
    coat: '#fff6fb',
    head: masked('#fff6fb', '#ffd3e4', [0, 0], [34, 17]),
    belly: '#ffffff',
    nose: '#ffd3e4',
    noseSize: [3, 2, 2],
    muzzle: 15,
    parts: () => pointyEar(plain('#fff6fb'), [28, 13, 9], 62),
    extras: () => [
      spike([0, 72, 14], [0, 1, 0.12], 38, 10, 10, (along) =>
        mix('#ffc93c', '#fff3bf', step(-0.2, 0.2, sin(along * 34))),
      ),
      // Crina de arco-íris, caída para o lado.
      ...['#ff7a9c', '#ffb35c', '#ffe066', '#7fe0a0', '#7cc4ff', '#c79bff'].map((color, index) =>
        ball(
          [-34 - index * 7, 74 - index * index * 2.2 - index * 6, -14 + (index % 2) * 6],
          [17, 15, 16],
          color,
          16,
        ),
      ),
      ...['#7cc4ff', '#ff7a9c', '#ffe066'].map((color, index) =>
        ball([56 + index * 9, -66 + index * 17, -28], [15, 14, 12], color, 14),
      ),
    ],
  }),
  {
    name: 'ovelha',
    hues: [0],
    faces: [{ x: 0, y: 20, scale: 0.76 }],
    clip: [40, 66],
    skin: { ...FUR, surface: 'velvet' },
    trim: 'plush',
    clean: true,
    body: () =>
      join(
        headOf([0, 18, 14], [54, 48, 48], '#ffe3cf', { muzzle: 9 }),
        ...both((side) =>
          ball([0, 0, 0], [24, 10, 8], '#ffe3cf', 18)
            .rotateZ(side * -0.3)
            .translate(side * 66, 26, 4),
        ),
        ...both((side) => ball([side * 24, -88, 18], [15, 11, 16], '#ffe3cf', 14)),
      ),
    detail: () =>
      join(
        // Lã em volta do rosto e no corpo inteiro.
        ...spread(46)
          .filter(({ x, y, z }) => !(z > 0.1 && hypot(x, y - 0.1) < 0.86))
          .map(({ x, y, z }) => ball([x * 54, 24 + y * 50, z * 44 - 6], 20, '#fbfaf8', 12)),
        ball([0, 22, -8], [56, 52, 44], '#fbfaf8', 20),
        ...spread(34).map(({ x, y, z }) => ball([x * 44, -52 + y * 30, z * 36], 19, '#fbfaf8', 12)),
        ball([0, -52, 0], [48, 34, 40], '#fbfaf8', 20),
      ),
  },
  {
    name: 'girafa',
    hues: [0, -8],
    faces: [{ x: 0, y: 42, scale: 0.64 }],
    clip: [30, 66],
    skin: FUR,
    trim: 'fur',
    clean: true,
    ...(() => {
      const coat = (point: Vector3): Color =>
        mix('#ffe9b8', '#c9772c', step(0.06, 0.13, blotch(point, 21).edge));
      return {
        body: () =>
          join(
            headOf([0, 42, 6], [46, 38, 40], masked('#ffc765', '#fff0d2', [0, 28], [28, 17]), {
              muzzle: 15,
            }),
            lathe(
              [
                [0, -98],
                [40, -96],
                [54, -74],
                [44, -52],
                [25, -34],
                [20, -8],
                [21, 24],
                [0, 34],
              ],
              coat,
              { sides: 72 },
            ),
            ...both((side) =>
              ball([0, 0, 0], [19, 9, 7], '#ffc765', 16)
                .rotateZ(side * 0.35)
                .translate(side * 52, 60, 0),
            ),
          ),
        detail: () =>
          join(
            ...both((side) =>
              join(
                tube(
                  [
                    [side * 15, 72, 0],
                    [side * 18, 91, 0],
                  ],
                  4,
                  '#ffc765',
                  4,
                ),
                ball([side * 18, 94, 0], 7, '#7a4222', 12),
              ),
            ),
            ...both((side) => ball([side * 7, 34, 59], [2.4, 3, 2], '#a8642c', 8)),
            ...both((side) => ball([side * 25, -89, 26], [15, 10, 17], '#e0a04c', 14)),
          ),
      };
    })(),
  },
];

/** Corpo de quem nada, visto de lado: cabeça à esquerda e rabo que sobe à direita. */
const swimmer = (
  [length, height, depth]: Point,
  lift: number,
  paint: Paint,
  thinnest = 0.14,
): BufferGeometry =>
  blob(
    ({ x, y, z }) => {
      const along = (x + 1) / 2;
      const slim = 1 - (1 - thinnest) * step(0.4, 1, along);
      return [x * length, y * height * slim + lift * step(0.45, 1.05, along) - 8, z * depth * slim];
    },
    paint,
    34,
  );
/** Nadadeira ou lóbulo do rabo: uma gota deitada que sai de `from`. */
const fin = (
  [x, y, z]: Point,
  turn: number,
  [length, width]: [number, number],
  paint: Paint,
  lean = 0,
) =>
  blob(
    (direction) => [
      (direction.x + 1) * length * 0.5,
      direction.y * width * 0.5 * (1.15 - direction.x * 0.5) + (direction.x + 1) ** 2 * width * 0.1,
      direction.z * 6,
    ],
    paint,
    12,
  )
    .rotateX(lean)
    .rotateZ(turn)
    .translate(x, y, z);

const twoTone =
  (back: string, belly: string, line = -0.3) =>
  (_: Vector3, { x, y }: Vector3): Color =>
    mix(belly, back, step(line - 0.05, line + 0.05, y + 0.12 * x));

const SEA: Character[] = [
  {
    name: 'baleia',
    hues: [0, 30, -20],
    faces: [{ x: -26, y: -2, scale: 0.88 }],
    clip: [-62, 34],
    skin: WET,
    trim: 'wax',
    clean: true,
    body: () =>
      join(
        swimmer([84, 60, 58], 46, (_, { x, y }) => {
          const back = mix('#2f7fd6', '#5fb0f5', y * 0.5 + 0.5);
          // Pregas da barriga.
          const belly = mix('#c9e2f5', '#ffffff', 0.5 + 0.5 * sin(y * 46));
          return back.lerp(belly, step(-0.24, -0.34, y + 0.1 * x));
        }),
        fin([76, 34, 0], 1.15, [46, 26], '#3f90e0'),
        fin([76, 34, 0], 0.05, [32, 24], '#3f90e0'),
        fin([4, -38, 44], -0.9, [40, 24], '#2f7fd6', 0.4),
      ),
    detail: () =>
      join(
        // Esguicho.
        ...both((side) =>
          tube(
            [
              [-26, 48, 0],
              [-26 + side * 4, 72, 0],
              [-26 + side * 18, 84, 0],
              [-26 + side * 28, 72, 0],
            ],
            5,
            '#bfeaff',
            18,
          ),
        ),
        ball([-26, 90, 0], [7, 9, 7], '#dff6ff', 12),
      ),
  },
  {
    name: 'orca',
    family: 'baleia',
    hues: [0],
    faces: [{ x: -28, y: -8, scale: 0.78 }],
    clip: [-60, 28],
    skin: WET,
    trim: 'wax',
    clean: true,
    body: () =>
      join(
        swimmer([88, 52, 48], 44, ({ x, y, z }, direction) => {
          const patch = hypot((x + 20) / 21, (y - 25) / 9);
          const white = max(step(-0.32, -0.42, direction.y), z > 0 ? step(1.1, 0.9, patch) : 0);
          return mix('#2a2f3f', '#fbfcff', white);
        }),
        fin([80, 32, 0], 1.15, [44, 24], '#2a2f3f'),
        fin([80, 32, 0], 0, [28, 22], '#2a2f3f'),
        spike([14, 34, 0], [0.35, 1, 0], 56, 17, 7, plain('#2a2f3f')),
        fin([2, -36, 38], -0.9, [38, 24], '#2a2f3f', 0.4),
      ),
    detail: () => null,
  },
  {
    name: 'tubarão',
    hues: [0, -30, 30],
    faces: [{ x: -34, y: -4, scale: 0.76 }],
    clip: [-58, 30],
    skin: { ...WET, surface: 'velvet', roughness: 0.4 },
    trim: 'wax',
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => {
            const along = (x + 1) / 2;
            const slim = 1 - 0.86 * step(0.42, 1, along);
            // Focinho pontudo.
            const nose = 1 - 0.35 * step(0.2, 0, along);
            return [
              x * 90 - 4,
              y * 48 * slim * nose + 22 * step(0.5, 1.05, along) - 6 + 10 * step(0.2, 0, along),
              z * 46 * slim * nose,
            ];
          },
          twoTone('#6f8fb0', '#f4f8fc', -0.26),
          34,
        ),
        fin([76, 14, 0], 1.0, [58, 26], '#6f8fb0'),
        fin([76, 14, 0], -0.8, [36, 22], '#6f8fb0'),
        spike([6, 28, 0], [0.4, 1, 0], 54, 23, 7, plain('#5f7fa0')),
        fin([4, -34, 34], -0.75, [46, 24], '#5f7fa0', 0.4),
      ),
    detail: () =>
      join(
        // Guelras.
        ...[0, 1, 2].map((index) =>
          tube(
            [
              [10 + index * 9, 16 - index * 2, 39 - index * 3.6],
              [7 + index * 9, 2, 42 - index * 3.8],
              [10 + index * 9, -12 + index * 2, 38 - index * 3.6],
            ],
            1.5,
            '#46617f',
            6,
          ),
        ),
        // Dentinhos.
        ...[-2, -1, 0, 1, 2].map((index) =>
          spike(
            [-34 + index * 9, -29 + abs(index) * 2.4, 37 - abs(index) * 1.4],
            [0, -1, 0.1],
            8,
            4,
            3,
            plain('#ffffff'),
          ),
        ),
      ),
  },
  {
    name: 'golfinho',
    hues: [0, 25, 60],
    faces: [{ x: -28, y: 0, scale: 0.72 }],
    clip: [-44, 32],
    skin: WET,
    trim: 'wax',
    clean: true,
    body: () => {
      const back = '#5fa8d9';
      return join(
        swimmer([76, 46, 44], 34, twoTone(back, '#eef8ff', -0.3)).translate(6, 0, 0),
        // Bico.
        blob(
          ({ x, y, z }) => [x * 26 - 74, y * 10 - 16, z * 13],
          (_, { y }) => mix('#eef8ff', back, step(-0.2, 0, y)),
          14,
        ),
        fin([74, 18, 0], 1.1, [42, 22], back),
        fin([74, 18, 0], -0.25, [30, 20], back),
        spike([10, 26, 0], [0.7, 1, 0], 42, 18, 7, plain('#4a94c8')),
        fin([-2, -30, 32], -0.8, [38, 20], '#4a94c8', 0.4),
      );
    },
    detail: () =>
      join(
        // Bola de praia equilibrada no bico.
        ball(
          [-78, 16, 0],
          20,
          ({ x, z }) =>
            new Color(
              ['#ff4d5e', '#ffffff', '#ffd23f', '#ffffff'][
                floor((atan2(x + 78, z) / PI + 1) * 3.99) % 4
              ],
            ),
          26,
        ),
      ),
  },
  {
    name: 'polvo',
    hues: [0, 60, 130, -60],
    faces: [{ x: 0, y: 18, scale: 0.94 }],
    clip: [38, 62],
    skin: {
      ...WET,
      roughness: 0.3,
      spots: { cell: 22, radius: 5, strength: 0.45, color: '#ffc2dc' },
    },
    trim: 'wax',
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => {
            const neck = 1 - 0.22 * step(-0.2, -0.9, y);
            return [x * 70 * neck, y * 62 + 34, z * 62 * neck];
          },
          shaded('#c2387a', '#f25a9c', '#ff8fbd'),
          30,
        ),
        // Oito tentáculos de ponta enrolada.
        ...around(8, (angle) => {
          const [x, z] = [cos(angle + 0.4), sin(angle + 0.4)];
          return tube(
            [
              [x * 34, -8, z * 34],
              [x * 50, -48, z * 48],
              [x * 74, -76, z * 66],
              [x * 92, -70, z * 80],
              [x * 88, -52, z * 78],
            ],
            13,
            '#e64a8e',
            22,
          );
        }),
      ),
    detail: () =>
      join(
        ...around(8, (angle) => {
          const [x, z] = [cos(angle + 0.4), sin(angle + 0.4)];
          return join(
            ...[0, 1, 2].map((index) =>
              ball(
                [x * (46 + index * 10), -44 - index * 14, z * (46 + index * 9) + 11],
                [4, 4, 3],
                '#ffd3e4',
                8,
              ),
            ),
          );
        }),
      ),
  },
  {
    name: 'peixe-palhaço',
    hues: [0, 180, 40],
    faces: [{ x: -26, y: 0, scale: 0.72 }],
    clip: [-24, 44],
    skin: { ...SCALES, roughness: 0.24 },
    trim: 'velvet',
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => {
            const slim = 1 - 0.6 * step(0.1, 1, x);
            return [x * 78 - 8, y * 58 * slim, z * 40 * slim];
          },
          ({ x, y }) => {
            const bend = x + (y * y) / 260;
            const band = min(abs(bend - 16) / 11, abs(bend - 54) / 6);
            const dark = step(1.5, 1.35, band) * step(0.9, 1.05, band);
            return mix('#ffffff', '#ff7a1f', step(0.9, 1.05, band)).lerp(new Color(DARK), dark);
          },
          40,
        ),
        ...both((side) => fin([62, 0, 0], side * 0.55, [44, 34], '#ff8f2e')),
      ),
    detail: () =>
      join(
        ...[-18, 2, 22].map((x, index) =>
          ball([x, 54 - index * 5, 0], [15, 20 - index * 3, 5], '#ff8f2e', 14),
        ),
        ball([4, -50, 0], [22, 14, 5], '#ff8f2e', 14),
        fin([14, -12, 34], -0.35, [32, 26], '#ffa64d', 0.2),
      ),
  },
  {
    name: 'baiacu',
    hues: [0, 120, 40],
    faces: [{ x: 0, y: -2, scale: 0.94 }],
    clip: [40, 50],
    skin: { ...SCALES, spots: { cell: 17, radius: 4, strength: 0.5, color: '#a8701c' } },
    trim: 'velvet',
    clean: true,
    body: () =>
      ball(
        [0, 0, 0],
        [76, 72, 68],
        (point) => mix('#fff8e6', '#ffc94d', step(-34, -6, point.y)),
        38,
      ),
    detail: () =>
      join(
        ...spread(76)
          .filter(({ x, y, z }) => !(z > 0.25 && abs(x) < 0.74 && abs(y) < 0.52))
          .map(({ x, y, z }) =>
            spike([x * 74, y * 70, z * 66], [x, y, z], 17, 5, 5, (along) =>
              mix('#ffdb80', '#fff8e6', along),
            ),
          ),
        ...both((side) => ball([side * 84, -4, 4], [18, 15, 5], '#ffab3d', 16)),
        ball([0, 82, -14], [17, 13, 5], '#ffab3d', 14),
      ),
  },
  {
    name: 'caranguejo',
    hues: [0, 24, 200],
    faces: [{ x: 0, y: -10, scale: 0.84 }],
    clip: [44, 26],
    skin: {
      surface: 'rind',
      roughness: 0.3,
      spots: { cell: 15, radius: 2.4, strength: 0.5, color: '#ffc0a0' },
    },
    trim: 'rind',
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => [x * 74, y * 46 - 14, z * 48],
          shaded('#ffb08c', '#f2452f', '#ff7a55'),
          30,
        ),
        // Pinças.
        ...both((side) =>
          join(
            tube(
              [
                [side * 62, -4, 0],
                [side * 82, 14, 4],
                [side * 74, 38, 8],
              ],
              9,
              '#e63f2a',
              12,
            ),
            ball([side * 68, 52, 10], [21, 19, 13], '#f2452f', 20),
            spike([side * 54, 58, 10], [side * -0.1, 1, 0], 36, 9, 9, plain('#f2452f')),
            spike([side * 80, 58, 10], [side * -0.25, 1, 0], 32, 11, 10, plain('#f2452f')),
          ),
        ),
        ...both((side) =>
          join(
            ...[0, 1, 2].map((index) =>
              tube(
                [
                  [side * (44 + index * 5), -34, 14 - index * 16],
                  [side * (68 + index * 7), -46, 16 - index * 18],
                  [side * (72 + index * 7), -76 + index * 6, 18 - index * 18],
                ],
                6,
                '#e63f2a',
                10,
              ),
            ),
          ),
        ),
      ),
    detail: () => null,
  },
];

/** Altura em cada ponto do comprimento, por uma curva macia que passa pelos valores dados. */
const profile =
  (points: [at: number, height: number][]) =>
  (at: number): number => {
    const next = max(
      1,
      points.findIndex(([place]) => place >= at),
    );
    const [[from, low], [to, high]] = [points[next - 1], points[next]];
    return low + (high - low) * step(from, to, at);
  };

/** Placas de casco, com sulcos escuros entre elas. */
const plates =
  (dark: string, light: string, size = 34) =>
  (point: Vector3): Color => {
    const { edge, pick } = blotch(point, size);
    return mix(dark, light, step(0.03, 0.16, edge) * (0.75 + pick * 0.25));
  };

const REPTILES: Character[] = [
  {
    name: 'crocodilo',
    hues: [0, -14, 20],
    faces: [{ x: -6, y: 0, scale: 0.64 }],
    clip: [14, 34],
    skin: SCALES,
    trim: 'scales',
    clean: true,
    ...(() => {
      const thick = profile([
        [0, 10],
        [0.06, 13],
        [0.24, 15],
        [0.4, 42],
        [0.6, 42],
        [0.82, 17],
        [1, 4],
      ]);
      const rise = profile([
        [0, -12],
        [0.3, -12],
        [0.45, 0],
        [0.7, -6],
        [1, 34],
      ]);
      return {
        body: () =>
          join(
            blob(
              ({ x, y, z }) => {
                // De um a outro lado sem afinar nas pontas da esfera.
                const along = (x + 1) / 2;
                const round = Math.sqrt(max(1e-6, 1 - x * x));
                const reach = min(1, round / 0.5) / round;
                return [
                  x * 98,
                  y * reach * thick(along) + rise(along),
                  z * reach * thick(along) * 0.98,
                ];
              },
              (_, { x, y }) => {
                const round = Math.sqrt(max(1e-6, 1 - x * x));
                return mix('#f1f0b0', '#7fa83a', step(-0.6, -0.35, y / round));
              },
              40,
            ),
            // Olhos saltados e narinas.
            ...both((side) => ball([-18, 38, side * 18], [12, 12, 10], '#7fa83a', 16)),
            ...both((side) => ball([-90, 0, side * 6], [6, 5, 5], '#7fa83a', 12)),
          ),
        detail: () =>
          join(
            // Dentes para fora da boca.
            ...both((side) =>
              join(
                ...[0, 1, 2, 3, 4].map((index) =>
                  spike(
                    [-90 + index * 10, -13, side * 13],
                    [0, index % 2 ? 1 : -1, side * 0.25],
                    10,
                    4,
                    3,
                    plain('#ffffff'),
                  ),
                ),
              ),
            ),
            // Crista das costas até o rabo.
            ...Array.from({ length: 9 }, (_, index) => {
              const along = 0.55 + index * 0.05;
              const top = rise(along) + thick(along) - 5;
              return spike(
                [along * 196 - 98, top, 0],
                [0.2, 1, 0],
                16 - index * 0.7,
                9,
                5,
                plain('#5a7d26'),
              );
            }),
            ...both((side) => ball([-2, -42, side * 28], [15, 12, 14], '#6b9130', 16)),
            ...both((side) => ball([40, -36, side * 22], [15, 13, 13], '#6b9130', 16)),
          ),
      };
    })(),
  },
  {
    name: 'jacaré',
    family: 'crocodilo',
    hues: [0, 16],
    faces: [{ x: 0, y: 30, scale: 0.8 }],
    clip: [36, 62],
    skin: SCALES,
    trim: 'scales',
    clean: true,
    body: () =>
      join(
        // Focinho largo e curto, de papo amarelo.
        headOf([0, 26, 0], [62, 48, 50], ({ y }) => mix('#f2e08a', '#3f7a48', step(-14, -4, y)), {
          muzzle: 32,
          wide: 0.6,
        }),
        ball([0, -50, 0], [52, 46, 44], '#3f7a48', 30),
        ...both((side) => ball([side * 30, 72, 6], [16, 15, 14], '#3f7a48', 18)),
        ...both((side) => ball([side * 28, -88, 20], [18, 11, 19], '#3f7a48', 16)),
        tube(
          [
            [24, -76, -28],
            [62, -84, -26],
            [88, -66, -18],
            [94, -42, -14],
          ],
          13,
          '#3f7a48',
          20,
        ),
      ),
    detail: () =>
      join(
        ball(
          [0, -50, 12],
          [35, 36, 36],
          ({ y }) => mix('#d9c25e', '#f7ecaa', step(-0.2, 0.2, sin(y * 0.5))),
          28,
        ),
        ...[-3, -2, -1, 1, 2, 3].map((index) =>
          spike(
            [index * 11, -4 + abs(index) * 1.5, 70 - index * index * 3.4],
            [0, -1, 0.2],
            10,
            4.5,
            3.5,
            plain('#ffffff'),
          ),
        ),
        ...[0, 1, 2].map((index) =>
          spike(
            [0, 70 - index * 26, -26 - index * 12],
            [0, 0.8, -0.6],
            20,
            11,
            7,
            plain('#2c5a36'),
          ),
        ),
      ),
  },
  {
    name: 'tartaruga',
    hues: [0, 40, -40],
    faces: [{ x: 0, y: 14, scale: 0.78 }],
    clip: [30, 46],
    skin: SCALES,
    trim: 'leather',
    clean: true,
    body: () =>
      join(
        ball([0, 12, 34], [54, 48, 44], shaded('#6fae3f', '#94d15a', '#b9ea84'), 32),
        ...both((side) => ball([side * 62, -62, 14], [21, 20, 20], '#86c24e', 18)),
        ...both((side) => ball([side * 78, 18, 4], [17, 16, 16], '#86c24e', 16)),
      ),
    detail: () =>
      join(
        blob(({ x, y, z }) => [x * 86, y * 82 - 6, z * 50 - 18], plates('#5a3a1c', '#b8803f'), 34),
        torus(82, 9, '#d9a962').scale(1, 0.95, 1).translate(0, -6, -10),
      ),
  },
  {
    name: 'tartaruga marinha',
    family: 'tartaruga',
    hues: [0, -30],
    faces: [{ x: 0, y: 30, scale: 0.7 }],
    clip: [26, 58],
    skin: SCALES,
    trim: 'rind',
    clean: true,
    body: () =>
      join(
        ball([0, 30, 34], [48, 42, 40], plates('#d9f0c4', '#4fae9a', 17), 34),
        // Nadadeiras compridas, abertas como asas.
        ...both((side) =>
          ball([0, 0, 0], [46, 16, 7], plates('#d9f0c4', '#4fae9a', 15), 26)
            .rotateZ(side * -0.5)
            .translate(side * 62, -4, 10),
        ),
        ...both((side) =>
          ball([0, 0, 0], [24, 13, 7], '#4fae9a', 18)
            .rotateZ(side * 0.8)
            .translate(side * 40, -82, 0),
        ),
      ),
    detail: () =>
      join(
        blob(
          ({ x, y, z }) => [x * 64 * (1 - 0.22 * step(0, -1, y)), y * 70 - 22, z * 34 - 6],
          plates('#2b5a58', '#8fc27a', 30),
          32,
        ),
      ),
  },
  {
    name: 'sapo',
    hues: [0, 60, 150, -70],
    faces: [{ x: 0, y: 10, scale: 0.98 }],
    clip: [54, 30],
    skin: {
      ...WET,
      roughness: 0.22,
      spots: { cell: 25, radius: 6.5, strength: 0.55, color: '#2f8a3a' },
    },
    trim: 'leaf',
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => [x * 80, y * 52 + 6, z * 60],
          (_, { y, z }) => mix('#eaf7b0', '#66c94a', max(step(-0.45, -0.2, y), step(0.2, -0.1, z))),
          32,
        ),
        ball([0, -50, 0], [60, 34, 48], '#66c94a', 28),
        ...both((side) => ball([side * 40, 50, 14], [23, 22, 20], '#66c94a', 22)),
        ...both((side) => ball([side * 62, -66, 14], [24, 20, 26], '#5abf40', 18)),
      ),
    detail: () =>
      join(
        ball([0, -48, 12], [42, 28, 40], '#eaf7b0', 24),
        // Vitória-régia.
        lathe(
          [
            [0, -94],
            [88, -94],
            [96, -84],
            [92, -82],
            [86, -88],
            [0, -88],
          ],
          ({ x, z }) => mix('#2f8a4a', '#5fbf6a', step(-0.2, 0.6, cos(atan2(x, z) * 14))),
          { smooth: false, sides: 84 },
        ),
        ...around(6, (angle) =>
          made(
            'velvet',
            ball([0, 0, 0], [13, 6, 4], '#ffb3d0', 12)
              .rotateZ(0.6)
              .translate(11, 4, 0)
              .rotateY(angle)
              .translate(68, -80, 44),
          ),
        ),
      ),
  },
  {
    name: 'dinossauro',
    hues: [0, 70, 150, -50],
    faces: [{ x: 0, y: 32, scale: 0.86 }],
    clip: [40, 62],
    skin: SCALES,
    trim: 'scales',
    clean: true,
    body: () =>
      join(
        headOf([0, 30, 0], [62, 52, 54], shaded('#3f9f78', '#5fc796', '#8fe6bb'), {
          muzzle: 18,
          wide: 0.55,
        }),
        ball([0, -48, 0], [56, 48, 46], shaded('#3f9f78', '#5fc796', '#5fc796'), 30),
        ...both((side) => ball([side * 30, -87, 20], [19, 12, 20], '#4fb588', 16)),
        tube(
          [
            [26, -72, -26],
            [62, -82, -22],
            [90, -74, -10],
            [98, -58, -4],
          ],
          14,
          '#4fb588',
          20,
        ),
      ),
    detail: () =>
      join(
        ball(
          [0, -48, 13],
          [38, 37, 37],
          ({ y }) => mix('#ffe39a', '#fff5cf', step(-0.2, 0.2, sin(y * 0.45))),
          28,
        ),
        // Placas das costas, à vista em volta da cabeça.
        ...[-2, -1, 0, 1, 2].map((index) =>
          spike(
            [index * 23, 70 - index * index * 6, -8],
            [index * 0.32, 1, -0.1],
            28 - abs(index) * 3,
            14,
            6,
            (along) => mix('#ff8f3d', '#ffd05c', along),
          ),
        ),
        ...both((side) => ball([side * 9, 26, 66], [2.6, 3.4, 2], '#2c7a5a', 8)),
      ),
  },
  {
    name: 'cobra',
    hues: [0, 60, 150, -70],
    faces: [{ x: 0, y: 34, scale: 0.78 }],
    clip: [34, 60],
    skin: SCALES,
    trim: 'scales',
    clean: true,
    body: () => {
      const coat = ({ x, y, z }: Vector3): Color => {
        const turn = atan2(x, z) * 6 + y * 0.05;
        return mix('#ffd24d', '#e8562e', step(-0.1, 0.25, sin(turn)));
      };
      const coil = (radius: number, thickness: number, y: number) =>
        torus(radius, thickness, '#ffffff')
          .rotateX(PI / 2)
          .translate(0, y, 0);
      const painted = join(coil(62, 23, -74), coil(48, 21, -40), coil(30, 19, -10));
      const [position, color, point] = [
        painted.getAttribute('position'),
        painted.getAttribute('color'),
        new Vector3(),
      ];
      for (let index = 0; index < position.count; index++) {
        coat(point.fromBufferAttribute(position, index)).toArray(color.array, index * 3);
      }
      return join(
        painted,
        headOf([0, 36, 10], [56, 42, 46], shaded('#e08a1c', '#ffd24d', '#ffe48a'), { muzzle: 10 }),
      );
    },
    detail: () =>
      join(
        // Miolo da rosca e ponta do rabo.
        ball([0, -46, 0], [44, 44, 44], '#c9502a', 20),
        tube(
          [
            [58, -66, 34],
            [82, -60, 40],
            [92, -44, 34],
          ],
          8,
          '#e8562e',
        ),
        // Chocalho.
        ...[0, 1, 2].map((index) =>
          ball([93 - index, -38 + index * 9, 33 - index], [8 - index, 5, 8 - index], '#d9b06a', 12),
        ),
        ...both((side) => ball([side * 8, 30, 64], [2.2, 2.8, 2], '#a8501c', 8)),
      ),
  },
];

/** Bico em gota, saindo do rosto. */
const beak = (at: Point, [width, height, length]: Point, paint: string) =>
  made(
    'wax',
    blob(
      ({ x, y, z }) => {
        const taper = 1 - 0.75 * max(0, z);
        return [
          at[0] + x * width * taper,
          at[1] + y * height * taper,
          at[2] + max(-0.4, z) * length,
        ];
      },
      paint,
      10,
    ),
  );
const birdFeet = (y: number, x = 22) =>
  both((side) =>
    made(
      'leather',
      join(
        ...[-1, 0, 1].map((toe) =>
          ball([side * x + toe * 8, y, 30 - abs(toe) * 4], [6, 5, 13], '#ff9a2e', 10),
        ),
      ),
    ),
  );

const BIRDS: Character[] = [
  {
    name: 'pinguim',
    hues: [0, 200, -30],
    faces: [{ x: 0, y: 26, scale: 0.86 }],
    clip: [40, 60],
    skin: FEATHERS,
    trim: 'feather',
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => {
            const neck = 1 - 0.12 * step(-0.1, 0.8, y);
            return [x * 70 * neck, y * 92, z * 60 * neck];
          },
          ({ x, y, z }) => {
            // Máscara de coração no rosto e barriga branca.
            const face = hypot((abs(x) - 22) / 28, (y - 26) / 32);
            const belly = hypot(x / 50, (y + 34) / 56);
            return mix('#ffffff', '#2f3f66', z > 0 ? step(0.92, 1.03, min(face, belly)) : 1);
          },
          40,
        ),
        ...both((side) =>
          ball([0, 0, 0], [11, 42, 20], '#2f3f66', 20)
            .rotateZ(side * 0.34)
            .translate(side * 74, -22, 0),
        ),
      ),
    detail: () =>
      join(
        beak([0, 20, 54], [11, 6, 20], '#ffa62e'),
        ...birdFeet(-90),
        made(
          'fabric',
          torus(66, 9, '#e8323f')
            .rotateX(PI / 2)
            .scale(1, 1, 0.88)
            .translate(0, -8, 0),
        ),
        made('fabric', ball([26, -30, 56], [10, 24, 7], '#e8323f', 14).rotateZ(0.04)),
      ),
  },
  {
    name: 'coruja',
    hues: [0, -14, 180],
    faces: [{ x: 0, y: 22, scale: 0.94 }],
    clip: [34, 60],
    skin: FEATHERS,
    trim: 'feather',
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => [x * 74, y * 86 - 4, z * 62],
          ({ x, y, z }) => {
            const discs = hypot((abs(x) - 25) / 31, (y - 24) / 31);
            const chest = hypot(x / 46, (y + 46) / 40);
            const spots = 0.5 + 0.5 * sin(x * 0.28) * sin(y * 0.28);
            const coat = mix('#8a5f3c', '#a87a4e', spots);
            if (z < 0) return coat;
            const light = mix('#f7e2bd', '#d9b07a', chest < 1 ? step(0.6, 0.9, spots) : 0);
            return light.lerp(coat, step(0.92, 1.04, min(discs, chest)));
          },
          40,
        ),
        ...both((side) =>
          spike([side * 40, 60, 0], [side * 0.5, 1, 0], 38, 17, 13, plain('#8a5f3c')),
        ),
      ),
    detail: () =>
      join(
        beak([0, 14, 56], [8, 10, 17], '#ffb52e'),
        ...both((side) =>
          ball([0, 0, 0], [14, 44, 30], ({ y }) => mix('#5f3f26', '#8a5f3c', (y + 40) / 80), 24)
            .rotateZ(side * 0.16)
            .translate(side * 72, -20, -4),
        ),
        ...birdFeet(-88),
        // Galho.
        tube(
          [
            [-92, -98, 14],
            [0, -95, 18],
            [92, -100, 14],
          ],
          8,
          '#7a4222',
          16,
        ),
      ),
  },
  {
    name: 'pintinho',
    hues: [0, -10],
    faces: [{ x: 0, y: 10, scale: 0.98 }],
    clip: [42, 50],
    skin: { ...FUR, surface: 'plush' },
    trim: 'plush',
    clean: true,
    body: () =>
      join(
        ball([0, 2, 0], [76, 72, 68], shaded('#f5b81c', '#ffe04d', '#fff08a'), 34),
        ...both((side) =>
          ball([0, 0, 0], [15, 28, 22], '#ffd02e', 18)
            .rotateZ(side * 0.5)
            .translate(side * 76, -10, 0),
        ),
        ...[-1, 0, 1].map((index) =>
          ball([0, 0, 0], [6, 17, 6], '#ffe04d', 12)
            .rotateZ(index * -0.55)
            .translate(index * 9, 82, 0),
        ),
      ),
    detail: () =>
      join(
        beak([0, 4, 62], [12, 7, 18], '#ff9a2e'),
        ...birdFeet(-74, 26),
        // Casca do ovo de onde saiu.
        made(
          'velvet',
          blob(
            ({ x, y, z }) => {
              const angle = atan2(x, z);
              const zigzag = 7 * abs((((angle * 9) / PI + 18) % 2) - 1);
              return [x * 74, min(y * 62 - 34, -52 + zigzag), z * 68];
            },
            shaded('#e8dcc8', '#fffaf0', '#fffaf0'),
            40,
          ),
        ),
      ),
  },
  {
    name: 'tucano',
    hues: [0, 40],
    faces: [{ x: -18, y: 32, scale: 0.72 }],
    clip: [-34, 66],
    skin: FEATHERS,
    trim: 'feather',
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => {
            const slim = 1 - 0.2 * step(0, 0.9, y);
            return [x * 56 * slim - 16, y * 86 - 2, z * 52 * slim];
          },
          ({ x, y, z }) => {
            const bib = hypot((x + 18) / 46, (y - 26) / 42);
            return z > 0
              ? mix(y > 4 ? '#ffffff' : '#ffd84d', '#26283a', step(0.92, 1.02, bib))
              : new Color('#26283a');
          },
          40,
        ),
        spike([14, -52, -20], [0.75, -0.6, 0], 62, 17, 9, plain('#26283a')),
      ),
    detail: () =>
      join(
        // Bicão colorido, para o lado.
        made(
          'wax',
          blob(
            ({ x, y, z }) => {
              const along = (x + 1) / 2;
              const slim = 1 - 0.55 * along * along;
              return [22 + along * 76, 32 + y * 21 * slim - along * along * 24, z * 15 * slim];
            },
            ({ x, y }) =>
              x > 80
                ? new Color(DARK)
                : mix('#ff7a1f', '#ffd23f', step(-6, 12, y - 30 + (x - 22) * 0.2)),
            22,
          ),
        ),
        ball([0, 0, 0], [16, 44, 12], '#33364d', 22).rotateZ(-0.25).translate(24, -20, 34),
        ...birdFeet(-88, 18).map((foot) => foot.translate(-16, 0, 0)),
      ),
  },
  {
    name: 'arara',
    hues: [0, 200, 90],
    faces: [{ x: 0, y: 40, scale: 0.78 }],
    clip: [32, 70],
    skin: FEATHERS,
    trim: 'feather',
    clean: true,
    body: () =>
      join(
        blob(
          ({ x, y, z }) => {
            const slim = 1 - 0.34 * step(0.1, -1, y);
            return [x * 62 * slim, y * 80 + 14, z * 56 * slim];
          },
          ({ x, y, z }) => {
            const mask = hypot((abs(x) - 21) / 25, (y - 41) / 24);
            return mix('#fff6ec', '#ee2f3a', z > 0 ? step(0.9, 1.04, mask) : 1);
          },
          40,
        ),
      ),
    detail: () =>
      join(
        beak([0, 32, 50], [13, 14, 24], '#3a3440'),
        // Asas em três cores.
        ...both((side) =>
          ball(
            [0, 0, 0],
            [14, 54, 28],
            ({ y }) =>
              y > 14 ? new Color('#ee2f3a') : mix('#2f7fe0', '#ffd23f', step(-10, -4, y)),
            30,
          )
            .rotateZ(side * 0.2)
            .translate(side * 62, -10, -6),
        ),
        ...['#2f7fe0', '#ee2f3a', '#2f7fe0'].map((color, index) =>
          ball([(index - 1) * 11, -72, -14 - abs(index - 1) * 4], [8, 30, 6], color, 16),
        ),
        ...birdFeet(-62, 18),
      ),
  },
];

/** Asa transparente não combina com malha opaca: clarinha e fina resolve. */
const wing = (side: number, y: number, size: Point, turn: number) =>
  ball([0, 0, 0], size, '#e6f6ff', 18)
    .rotateZ(side * turn)
    .translate(side * 44, y, -26);
const antennae = (x: number, y: number, z: number) =>
  both((side) =>
    join(
      tube(
        [
          [side * x, y, z],
          [side * (x + 6), y + 18, z],
          [side * (x + 16), y + 26, z],
        ],
        2.4,
        DARK,
        8,
      ),
      ball([side * (x + 17), y + 27, z], 6, DARK, 12),
    ),
  );

const TINY: Character[] = [
  {
    name: 'abelha',
    hues: [0, -12],
    faces: [{ x: 0, y: 12, scale: 0.9 }],
    clip: [40, 44],
    skin: { ...FUR, surface: 'plush' },
    trim: 'wax',
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => [x * 74, y * 72 - 4, z * 66],
        ({ y }) =>
          y > -26 && y < 46
            ? new Color('#ffd02e')
            : mix('#ffd02e', '#3a2a24', step(-0.1, 0.1, sin((y + 26) * 0.2 + PI))),
        36,
      ),
    detail: () =>
      join(
        ...both((side) => wing(side, 58, [36, 24, 5], 0.6)),
        ...both((side) => wing(side, 26, [40, 15, 5], 0.1)),
        ...antennae(20, 62, 10),
        spike([0, -70, 0], [0, -1, 0], 22, 9, 9, plain('#3a2a24')),
      ),
  },
  {
    name: 'joaninha',
    hues: [0, 40, 200],
    faces: [{ x: 0, y: 34, scale: 0.72 }],
    clip: [34, 56],
    skin: { surface: 'plastic', roughness: 0.12 },
    trim: 'wax',
    clean: true,
    body: () =>
      join(
        ball([0, 34, 14], [50, 40, 42], '#ffd9b0', 28),
        blob(
          ({ x, y, z }) => [x * 82, y * 66 - 24, z * 54 - 6],
          (point) => {
            const { x, y, z } = point;
            if (abs(x) < 2.6 && y < 40) return new Color(DARK);
            const dots = [
              [34, -4, 13],
              [54, -34, 12],
              [26, -52, 13],
              [62, 4, 9],
            ].some(([dx, dy, radius]) => hypot(abs(x) - dx, y - dy) < radius && z > -20);
            return new Color(dots ? DARK : '#f0303a');
          },
          44,
        ),
      ),
    detail: () =>
      join(
        ball([0, 40, -2], [58, 44, 40], DARK, 24),
        ...antennae(18, 74, 4),
        ...both((side) =>
          join(
            ...[0, 1, 2].map((index) =>
              ball([side * (76 - index * 14), -46 - index * 20, 10], [11, 8, 9], DARK, 12),
            ),
          ),
        ),
      ),
  },
  {
    name: 'caracol',
    hues: [0, 60, 150, -60],
    faces: [{ x: -40, y: -8, scale: 0.62 }],
    clip: [-58, 18],
    skin: { ...WET, surface: 'velvet', roughness: 0.3 },
    trim: 'rind',
    clean: true,
    body: () =>
      join(
        ball([-40, -10, 14], [44, 40, 36], '#ffd9a0', 28),
        blob(({ x, y, z }) => [x * 94, y * 20 - 66 + max(0, x - 0.5) * 16, z * 34], '#ffc987', 24),
        ball([-40, -46, 6], [30, 30, 28], '#ffd9a0', 22),
        ...both((side) =>
          tube(
            [
              [-40 + side * 16, 20, 10],
              [-42 + side * 24, 48, 10],
            ],
            4.5,
            '#ffd9a0',
            5,
          ),
        ),
        ...both((side) => ball([-42 + side * 24, 52, 10], 8, '#ffd9a0', 14)),
      ),
    detail: () =>
      join(
        // Concha: a espiral fica pintada nos dois lados.
        blob(
          ({ x, y, z }) => [x * 58 + 34, y * 58 + 6, z * 36 - 6],
          ({ x, y }) => {
            const [dx, dy] = [x - 34, y - 6];
            const spiral = sin(hypot(dx, dy) * 0.34 - atan2(dy, dx));
            return mix('#8a3f5f', '#ff9ac0', step(-0.5, 0.2, spiral));
          },
          40,
        ),
        disc(9, 14, '#ffd0e0', 4).translate(34, 6, 24),
        slab(
          polygon([
            [-8, 0],
            [8, 0],
            [0, 12],
          ]),
          4,
          '#ffd23f',
          1,
        ).translate(34, 64, -6),
      ),
  },
];

/** Bichos da terra, do mar e do ar. */
export const ANIMALS: Character[] = [...MAMMALS, ...SEA, ...REPTILES, ...BIRDS, ...TINY];
