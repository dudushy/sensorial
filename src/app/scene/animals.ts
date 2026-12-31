import { BufferGeometry, Color, Vector3 } from '../engine';
import { Character, around, polygon, shaded } from './character';
import type { Visage } from './faces';
import {
  Paint,
  Point,
  ball,
  blade,
  blob,
  box,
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
import { ArmShape, arm, arms, held } from './arms';
import { beaten, lifted, opened, rig, swivel, whirled } from './limbs';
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
  const px = x / size,
    py = y / size,
    pz = z / size;
  const cx = floor(px),
    cy = floor(py),
    cz = floor(pz);
  let first = 81,
    second = 81,
    pick = 0;
  for (let i = cx - 1; i <= cx + 1; i++) {
    for (let j = cy - 1; j <= cy + 1; j++) {
      for (let k = cz - 1; k <= cz + 1; k++) {
        // Roda para cada vértice do casco e do pelo: compara os quadrados e só tira a raiz no fim.
        const dx = i + random(i, j, k) - px,
          dy = j + random(j, k, i) - py,
          dz = k + random(k, i, j) - pz;
        const distance = dx * dx + dy * dy + dz * dz;
        if (distance < first) {
          second = first;
          first = distance;
          pick = random(i + 7, j, k);
        } else if (distance < second) second = distance;
      }
    }
  }
  return { edge: Math.sqrt(second) - Math.sqrt(first), pick };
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

/** Olhos de quem tem o focinho na própria malha. */
const NATURAL: Visage = {
  eyes: 'natural',
  mouth: 'none',
  colors: ['#8a4a1c', '#a8641f', '#6b3a1a'],
  gap: 25,
  rise: 13,
};
const FELINE: Visage = {
  ...NATURAL,
  eyes: 'slit',
  colors: ['#b8d93a', '#ffc233', '#5fc9b8'],
};
const BEADY: Visage = { eyes: 'beady', mouth: 'none', gap: 27, rise: 13, blush: true };

const MOUTH = '#7d1238';
const TONGUE = '#ff6f8f';

/** Língua para fora, com o vinco no meio, que balança com o corpo. */
const tongue = ([x, y, z]: Point, width: number, length: number, paint = TONGUE): BufferGeometry =>
  rig(
    made(
      'wax',
      blob(
        ({ x: a, y: b, z: c }) => [
          x + a * width * (1 - 0.18 * b),
          y + (b - 0.86) * length * 0.54,
          z + c * 3.4 + (1 - b) * 3 - 1.8 * exp(-((a / 0.22) ** 2)) * max(0, c),
        ],
        ({ x: a }) => mix('#d9466b', paint, step(0.6, 2.4, abs(a - x))),
        12,
      ),
    ),
    'tongue',
    { at: [x, y, z], axis: [0.2, 0, 0.3], length },
  );

/** Boca aberta, com a língua dentro. */
const gape = ([x, y, z]: Point, [width, height]: [number, number]): BufferGeometry =>
  join(
    made('wax', ball([x, y, z], [width, height, 6], MOUTH, 16)),
    made(
      'wax',
      ball([x, y - height * 0.45, z + 2.4], [width * 0.62, height * 0.4, 4.6], TONGUE, 12),
    ),
  );

interface Snout {
  coat: Paint;
  nose?: string;
  noseSize?: Point;
  /** Meio do focinho e onde ele sai da cabeça. */
  y?: number;
  z?: number;
  long?: number;
  wide?: number;
  tall?: number;
  jaw?: Paint;
  /** Língua para fora. */
  lick?: boolean;
}

/** Focinho de verdade: bochechas, trufa, boca aberta, queixo que se mexe e língua. */
const snout = ({
  coat,
  nose = DARK,
  noseSize = [9, 6.5, 6],
  y = 4,
  z = 46,
  long = 20,
  wide = 18,
  tall = 13,
  jaw = coat,
  lick = false,
}: Snout): BufferGeometry => {
  const front = z + long;
  return join(
    blob(
      ({ x, y: up, z: out }) => [
        x * wide * (1.2 - 0.25 * out),
        y + 3 + up * tall * (1.1 - 0.15 * out),
        z - 6 + out * long,
      ],
      coat,
      18,
    ),
    ...both((side) =>
      ball([side * wide * 0.5, y - 1, front - 9], [wide * 0.68, tall * 0.82, 13], coat, 18),
    ),
    // Trufa preta ou rosada é igual em todos; a da cor do pelo muda com ele.
    made(
      nose === coat ? 'leather' : 'wax',
      ball(
        [0, y + tall * 0.74, noseSize[2] < 3.5 ? min(front + 1, z - 5 + long * 0.85) : front + 1],
        noseSize,
        nose,
        16,
      ),
    ),
    // Boca e queixo com os cantos para cima: é o que faz o focinho sorrir.
    made(
      'wax',
      blob(
        ({ x, y: up, z: out }) => [
          x * wide * 0.92,
          y - tall * 1.02 + up * tall * 0.5 + x * x * tall * 0.62,
          front - 12 + out * 12 - x * x * 5,
        ],
        MOUTH,
        16,
      ),
    ),
    rig(
      blob(
        ({ x, y: up, z: out }) => [
          x * wide * 0.82,
          y - tall * 1.5 + up * tall * 0.46 + x * x * tall * 0.55,
          front - 17 + out * 15 - x * x * 4,
        ],
        jaw,
        16,
      ),
      'jaw',
      {
        at: [0, y - tall, z - 14],
        axis: [0.09, 0, 0],
      },
    ),
    ...(lick ? [tongue([0, y - tall * 0.9, front - 1], wide * 0.44, 27)] : []),
  );
};

const nostrils = (x: number, y: number, z: number, color: string, size: Point = [3, 4, 2.4]) =>
  both((side) => made('leather', ball([side * x, y, z], size, color, 10)));

const MONKEY_ARM: ArmShape = {
  elbow: [59, -45, 22],
  wrist: [68, -59, 34],
  thick: 9,
  hand: 'fingers',
  glove: '#ffd9ae',
};

interface Critter {
  name: string;
  family?: string;
  hues?: number[];
  skin?: Skin;
  coat: Paint;
  /** Pintura da cabeça, quando muda. */
  head?: Paint;
  belly: string;
  muzzle?: number;
  size?: Point;
  visage?: Visage;
  /** Focinho de outra cor. O da cor do pelo vai em `parts`. */
  snout?: Snout;
  /** Partes da cor do pelo: orelhas e rabo. */
  parts?: () => BufferGeometry[];
  /** Outras partes, de outras cores. */
  extras?: () => BufferGeometry[];
  /** Jeito dos braços e das mãos. */
  arm?: ArmShape;
  /** Já usa coleira, ou tem o peito coberto: sem lugar para gravata. */
  collared?: boolean;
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
  muzzle = 6,
  size = [70, 57, 56],
  visage = NATURAL,
  snout: nose,
  parts = () => [],
  extras = () => [],
  arm: shape,
  collared = false,
}: Critter): Character => ({
  name,
  family,
  hues,
  faces: [{ x: 0, y: 24, scale: 0.86 }],
  visage,
  clip: [42, 62],
  neck: collared ? null : [0, -40],
  skin,
  trim: skin.surface,
  clean: true,
  body: () =>
    join(
      headOf([0, 24, 0], size, head, { muzzle }),
      ball([0, -54, 0], [50, 44, 44], coat, 30),
      ...both((side) => ball([side * 27, -87, 20], [17, 11, 19], coat, 16)),
      ...arms(coat, shape),
      ...parts(),
    ),
  detail: () =>
    join(ball([0, -54, 12], [34, 33, 36], belly, 24), ...(nose ? [snout(nose)] : []), ...extras()),
});

/** Orelha que se mexe, presa pela base. */
const ear = (
  geometry: BufferGeometry,
  at: Point,
  side: number,
  swing = 0.16,
  length = 46,
): BufferGeometry =>
  rig(geometry, 'ear', { at, axis: [swing * 0.7, 0, side * swing], phase: side * 0.13, length });

const roundEar = (x: number, y: number, radius: number, paint: Paint, z = -4) =>
  both((side) =>
    ear(
      ball([side * x, y, z], [radius, radius, radius * 0.55], paint, 20),
      [side * (x - 16), y - 18, 0],
      side,
      0.13,
    ),
  );
const pointyEar = (paint: (along: number) => Color, size: Point = [38, 23, 14], y = 58, z = 0) =>
  both((side) =>
    ear(spike([side * 40, y, z], [side * 0.3, 1, 0], ...size, paint), [side * 38, 54, 0], side),
  );
/** Orelha caída, solta como um pano. */
const floppyEar = (side: number, size: Point, tilt: number, [x, y, z]: Point, paint: Paint) =>
  ear(
    ball([0, -size[1] * 0.8, 0], size, paint, 22)
      .rotateZ(side * tilt)
      .translate(side * x, y, z),
    [side * x, y, z],
    side,
    0.2,
    size[1] * 1.5,
  );
/** Bigodes. */
const whiskers = (color = '#ffffff') =>
  both((side) =>
    rig(
      join(
        ...[-1, 0, 1].map((row) =>
          tube(
            [
              [side * 11, 3 + row * 3, 55],
              [side * 48, 8 + row * 8, 62],
              [side * 80, 6 + row * 13, 52],
            ],
            0.9,
            color,
            6,
          ),
        ),
      ),
      'antenna',
      { at: [side * 20, 5, 60], axis: [0, side * 0.08, 0.05], length: 60 },
    ),
  );
/** Rabo que não para. */
const tail = (paint: Paint, radius = 9, swing = 0.34): BufferGeometry =>
  rig(
    tube(
      [
        [30, -80, -26],
        [66, -76, -28],
        [86, -46, -22],
        [80, -12, -18],
      ],
      radius,
      paint,
      24,
    ),
    'tail',
    { at: [34, -78, -26], axis: [0.1, swing, swing], length: 92 },
  );
const collar = (color: string, thickness = 5) =>
  made(
    'leather',
    torus(41, thickness, color)
      .rotateX(PI / 2)
      .translate(0, -24, 2),
  );
/** Medalha ou guizo, pendurado na coleira. */
const tag = (geometry: BufferGeometry): BufferGeometry =>
  rig(geometry, 'antenna', { at: [0, -22, 44], axis: [0, 0, 0.3], length: 20 });

const MAMMALS: Character[] = [
  critter({
    name: 'macaco',
    coat: '#8a5230',
    head: ({ x, y, z }) => {
      // Máscara clara em forma de coração, em volta dos olhos e da boca.
      const eyes = hypot((abs(x) - 22) / 27, (y - 36) / 24);
      const mouth = hypot(x / 40, (y - 4) / 26);
      return mix('#ffd9ae', '#8a5230', z > 0 ? step(0.92, 1.05, min(eyes, mouth)) : 1);
    },
    belly: '#ffd9ae',
    visage: { ...NATURAL, gap: 22, size: 0.88, brow: '#5f3520' },
    snout: {
      coat: '#ffd9ae',
      nose: '#8a5230',
      noseSize: [7, 3.6, 3],
      long: 14,
      wide: 26,
      tall: 14,
    },
    // O único de braço comprido.
    arm: MONKEY_ARM,
    parts: () => [...roundEar(72, 26, 22, '#8a5230'), tail('#8a5230', 7, 0.5)],
    extras: () => [
      ...roundEar(73, 26, 14, '#ffc79a', 5),
      // A banana de lanche, na mão.
      held(
        -1,
        made(
          'wax',
          tube(
            [
              [-86, -52, 46],
              [-76, -70, 54],
              [-56, -76, 56],
            ],
            8.5,
            '#ffd92e',
          ),
        ),
        MONKEY_ARM,
      ),
    ],
  }),
  critter({
    name: 'leão',
    arm: { hand: 'claws', thick: 11 },
    hues: [0, -8],
    coat: '#f2b04a',
    belly: '#ffe6b8',
    size: [62, 54, 54],
    visage: { ...NATURAL, colors: ['#c98a1c', '#a86a14'], gap: 23 },
    snout: {
      coat: '#ffe6b8',
      nose: '#7a3a24',
      noseSize: [11, 7, 6],
      long: 20,
      wide: 21,
      lick: true,
    },
    parts: () => [tail('#f2b04a', 6)],
    extras: () => [
      // Juba em duas voltas, atrás do rosto.
      ...around(17, (angle, index) =>
        rig(
          ball(
            [cos(angle) * 62, 24 + sin(angle) * 56, -6],
            [21, 21, 20],
            ({ y }) => mix('#a8501c', '#d97a2a', (y + 40) / 130),
            14,
          ),
          'ear',
          {
            at: [cos(angle) * 30, 24 + sin(angle) * 28, -10],
            axis: [0.05, 0, 0.1],
            phase: index / 17,
            length: 44,
          },
        ),
      ),
      ball([0, 24, -24], [70, 64, 34], '#a8501c', 24),
      rig(ball([81, -6, -18], [14, 19, 13], '#a8501c', 14), 'tail', {
        at: [34, -78, -26],
        axis: [0.1, 0.34, 0.34],
        length: 92,
      }),
      ...roundEar(44, 74, 14, '#f2b04a', 12),
      ...whiskers(),
    ],
  }),
  critter({
    name: 'gato',
    collared: true,
    hues: [0, 190, -20],
    skin: { ...FUR, streaks: { frequency: 7, strength: 0.4, color: '#7d6a62' } },
    coat: '#b8a398',
    head: masked('#b8a398', '#fff3e6', [0, 4], [28, 18]),
    belly: '#fff3e6',
    visage: FELINE,
    snout: { coat: '#fff3e6', nose: '#ff8fa3', noseSize: [6, 4, 4], long: 11, wide: 15, tall: 9 },
    parts: () => [...pointyEar(plain('#b8a398')), tail('#b8a398', 9, 0.5)],
    extras: () => [
      ...pointyEar(plain('#ffc4d0'), [25, 13, 8], 60, 7),
      ...whiskers(),
      made(
        'fabric',
        torus(41, 5, '#e8323f')
          .rotateX(PI / 2)
          .translate(0, -24, 2),
      ),
      tag(ball([0, -29, 45], 7, '#ffc93c', 14)),
    ],
  }),
  critter({
    name: 'gato preto',
    family: 'gato',
    collared: true,
    coat: '#3a3442',
    belly: '#4d4658',
    visage: { ...FELINE, colors: ['#ffd23f', '#a8e04a'] },
    snout: { coat: '#4d4658', nose: '#ff8fa3', noseSize: [6, 4, 4], long: 11, wide: 15, tall: 9 },
    parts: () => [...pointyEar(plain('#3a3442')), tail('#3a3442', 9, 0.5)],
    extras: () => [
      ...pointyEar(plain('#a8647c'), [25, 13, 8], 60, 7),
      ...whiskers(),
      collar('#d8344e'),
      tag(ball([0, -31, 45], [7, 7, 6], '#ffc93c', 14)),
    ],
  }),
  critter({
    name: 'cachorro',
    collared: true,
    hues: [0, -12, 14],
    coat: '#d99a5b',
    head: masked('#d99a5b', '#fff1dd', [0, 22], [13, 46]),
    belly: '#fff1dd',
    visage: { ...NATURAL, brow: '#8a5230' },
    snout: { coat: '#fff1dd', noseSize: [11, 8, 7], long: 26, wide: 18, tall: 14, lick: true },
    parts: () => [tail('#d99a5b', 8, 0.6)],
    extras: () => [
      ...both((side) => floppyEar(side, [18, 40, 9], 0.34, [58, 58, 4], '#8a5230')),
      collar('#3f7fe0'),
      tag(ball([0, -33, 46], [8, 8, 3], '#ffc93c', 14)),
    ],
  }),
  critter({
    name: 'dálmata',
    family: 'cachorro',
    collared: true,
    coat: spotted('#fbf9f6', DARK, 26, 0.42),
    head: (point) =>
      hypot(point.x, point.y - 22) < 44 && point.z > 0
        ? new Color('#fbf9f6')
        : spotted('#fbf9f6', DARK, 26, 0.42)(point),
    belly: '#ffffff',
    snout: { coat: '#fbf9f6', noseSize: [11, 8, 7], long: 27, wide: 17, tall: 14, lick: true },
    parts: () => [tail('#fbf9f6', 6, 0.6)],
    extras: () => [
      ...both((side) => floppyEar(side, [17, 36, 9], 0.5, [54, 62, 2], DARK)),
      collar('#e8323f'),
      tag(ball([0, -33, 46], [8, 8, 3], '#ffc93c', 14)),
    ],
  }),
  critter({
    name: 'tigre',
    arm: { hand: 'claws', thick: 11 },
    hues: [0, -6],
    coat: striped('#ff9a3a', '#3a2420', 4.4),
    head: masked(striped('#ff9a3a', '#3a2420', 4.4), '#fff6ea', [0, 4], [32, 18]),
    belly: '#fff6ea',
    visage: { ...NATURAL, colors: ['#d9a81c', '#8fb83a'], brow: '#fff6ea' },
    snout: { coat: '#fff6ea', nose: '#e87a7f', noseSize: [10, 6, 6], long: 18, wide: 21 },
    parts: () => [
      ...roundEar(48, 72, 20, '#ff9a3a'),
      tail(({ x, y }) => mix('#ff9a3a', '#3a2420', step(0.2, 0.4, sin((x - y) * 0.17)))),
    ],
    extras: () => [
      ...roundEar(48, 71, 12, '#fff6ea', 4),
      ...whiskers(),
      // Presas, para dentro da boca.
      ...both((side) => spike([side * 7, -4, 58], [0, -1, 0], 8, 2.8, 2.8, plain('#ffffff'))),
    ],
  }),
  critter({
    name: 'elefante',
    arm: { thick: 13 },
    // A tromba cobre o peito.
    collared: true,
    hues: [0, 120],
    skin: HIDE,
    coat: '#9fb0c8',
    belly: '#c3cfe0',
    visage: { ...NATURAL, size: 0.82, gap: 30, rise: 12 },
    parts: () =>
      both((side) =>
        ear(
          ball([side * 78, 32, -8], [32, 42, 7], '#9fb0c8', 26),
          [side * 52, 36, -4],
          side,
          0,
          56,
        ),
      ),
    extras: () => [
      ...both((side) =>
        rig(ball([side * 79, 31, -2], [22, 31, 5], '#d5e0f0', 22), 'ear', {
          at: [side * 52, 36, -4],
          axis: [0, 0, 0],
          phase: side * 0.13,
          length: 56,
        }),
      ),
      gape([0, -14, 47], [13, 7]),
      // Tromba que desce, se enrola na ponta e não para.
      // No seu número, ela se ergue para barrir.
      opened(
        rig(
          tube(
            [
              [0, 18, 48],
              [0, 2, 70],
              [2, -22, 78],
              [14, -44, 80],
              [32, -42, 80],
              [36, -28, 80],
            ],
            12,
            ({ y }) => mix('#8797b0', '#a9b9d0', step(-0.4, 0.4, sin(y * 0.8))),
            40,
          ),
          'tentacle',
          { at: [0, 14, 52], axis: [0.22, 0, 0.42], length: 74 },
        ),
        [0, 14, 52],
        [-1.25, 0.25, 0],
        74,
      ),
      ...both((side) => spike([side * 23, -5, 41], [side * 0.2, -0.6, 0.8], 26, 6, 6, plain(CLAW))),
    ],
  }),
  critter({
    name: 'panda',
    coat: '#2f2b36',
    head: ({ x, y, z }) =>
      mix(
        '#2f2b36',
        '#fdfcfa',
        z > 0 ? step(0.9, 1.06, hypot((abs(x) - 25 - (y - 32) * -0.25) / 17, (y - 31) / 21)) : 1,
      ),
    belly: '#fdfcfa',
    visage: { ...NATURAL, size: 0.74, gap: 27, rise: 11 },
    snout: { coat: '#fdfcfa', noseSize: [9, 6, 5], long: 12, wide: 19, tall: 12 },
    parts: () => roundEar(50, 74, 21, '#2f2b36'),
    extras: () => [
      // Broto de bambu, na mão.
      held(
        -1,
        join(
          made(
            'leaf',
            tube(
              [
                [-73, -92, 46],
                [-63, -60, 58],
                [-53, -32, 66],
              ],
              4.5,
              ({ y }) => mix('#4fae3a', '#a7dd6a', step(0.7, 0.9, sin(y * 0.3))),
              20,
            ),
          ),
          blade([-55, -42, 64], 2.6, 0.5, 26),
          blade([-59, -52, 60], 0.4, 0.4, 24),
        ),
      ),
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
    visage: { ...FELINE, colors: ['#e89a1c', '#c9801a'] },
    snout: {
      coat: ({ y }) => mix('#fff6ea', '#f27a2e', step(4, 9, y)),
      jaw: '#fff6ea',
      noseSize: [7, 5.5, 5],
      long: 32,
      wide: 13,
      tall: 11,
    },
    parts: () =>
      pointyEar((along) => mix('#f27a2e', '#3a2420', step(0.45, 0.6, along)), [46, 23, 14]),
    extras: () => [
      ...pointyEar(plain('#fff0e0'), [26, 12, 8], 60, 7),
      // Rabo peludo de ponta branca.
      rig(
        ball([0, 0, 0], [20, 44, 20], ({ y }) => mix('#f27a2e', '#fff6ea', step(16, 24, y)), 24)
          .rotateZ(-0.5)
          .translate(66, -44, -26),
        'tail',
        { at: [44, -80, -26], axis: [0.08, 0.3, 0.42], length: 84 },
      ),
    ],
  }),
  critter({
    name: 'porquinho',
    arm: { hand: 'hoof' },
    hues: [0, -14],
    skin: { ...HIDE, fuzz: 0.2 },
    coat: '#ffa9bc',
    belly: '#ffc9d5',
    visage: BEADY,
    parts: () => pointyEar(plain('#ff96ad'), [30, 20, 10], 60, 8),
    extras: () => [
      // Focinho de tomada: um disco com dois furos.
      disc(17, 26, '#ff829c', 5).scale(1, 0.78, 1).translate(0, 12, 56),
      ...nostrils(6, 12, 69, '#b84a66', [2.8, 4.6, 2]),
      gape([0, -9, 50], [12, 7]),
      rig(
        tube(
          Array.from({ length: 16 }, (_, index): Point => {
            const turn = index * 0.75;
            return [42 + index * 2.1, -56 + sin(turn) * 9, -30 + cos(turn) * 9];
          }),
          3.4,
          '#ff829c',
          44,
        ),
        'tail',
        { at: [46, -56, -30], axis: [0, 0.4, 0.5], length: 30 },
      ),
    ],
  }),
  critter({
    name: 'coala',
    arm: { hand: 'claws' },
    coat: '#a7adba',
    belly: '#f1f2f6',
    visage: { ...BEADY, gap: 30 },
    parts: () => roundEar(66, 56, 29, '#a7adba'),
    extras: () => [
      ...roundEar(66, 55, 19, '#ffdbe4', 6),
      made('wax', ball([0, 16, 58], [11, 17, 10], '#3a3440', 20)),
      gape([0, -9, 50], [10, 6]),
      // Raminho de eucalipto, na mão.
      held(1, join(blade([66, -66, 48], -0.6, 1.2, 38), blade([68, -68, 48], 0.2, 0.5, 26))),
    ],
  }),
  critter({
    name: 'vaquinha',
    arm: { hand: 'hoof' },
    collared: true,
    coat: spotted('#fdfbf7', '#3a3138', 44, 0.45),
    belly: '#fdfbf7',
    visage: { ...NATURAL, gap: 27 },
    snout: {
      coat: '#ffc2c8',
      nose: '#ffc2c8',
      noseSize: [10, 5, 3],
      long: 18,
      wide: 27,
      tall: 15,
      lick: true,
    },
    parts: () =>
      both((side) =>
        ear(
          ball([side * 76, 44, 0], [24, 12, 9], '#fdfbf7', 18),
          [side * 56, 46, 0],
          side,
          0.26,
          34,
        ),
      ),
    extras: () => [
      ...both((side) => spike([side * 30, 70, 0], [side * 0.45, 1, 0], 27, 9, 9, plain(CLAW))),
      ...nostrils(11, 9, 67, '#b86a78', [3.4, 4.4, 2.4]),
      collar('#8a5230', 4),
      rig(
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
        'antenna',
        { at: [0, -28, 46], axis: [0, 0, 0.3] },
      ),
    ],
  }),
  critter({
    name: 'hipopótamo',
    arm: { thick: 13 },
    hues: [0, 60],
    skin: HIDE,
    coat: '#a58cc0',
    belly: '#d9c2e0',
    size: [70, 56, 54],
    visage: { ...BEADY, rise: 21, gap: 30 },
    parts: () => roundEar(44, 76, 13, '#a58cc0'),
    snout: {
      coat: '#c9a6cf',
      nose: '#c9a6cf',
      noseSize: [4, 3, 2],
      y: 6,
      long: 22,
      wide: 33,
      tall: 17,
    },
    extras: () => [
      ...nostrils(14, 19, 66, '#6f5a88', [4.4, 3.4, 3]),
      // Dois dentões embaixo, dentro da boca.
      ...both((side) => ball([side * 12, -10, 66], [4.6, 6, 4], CLAW, 12)),
    ],
  }),
  critter({
    name: 'capivara',
    hues: [0, -6],
    coat: ({ y }) => mix('#8a5a34', '#b8804c', (y + 90) / 170),
    belly: '#c99a68',
    size: [62, 52, 56],
    visage: { ...BEADY, rise: 17, gap: 30, blush: false, size: 0.82 },
    snout: {
      coat: '#b8804c',
      nose: '#5a3822',
      noseSize: [15, 7, 6],
      y: 8,
      long: 27,
      wide: 23,
      tall: 17,
    },
    parts: () => roundEar(44, 66, 12, '#8a5a34'),
    // Toda capivara equilibra uma laranja na cabeça.
    extras: () => [
      made('peel', ball([0, 87, 0], [15, 14, 15], '#ff9417', 18)),
      leaf([2, 98, 0], -0.4, 0.1, 18),
    ],
  }),
  critter({
    name: 'zebra',
    arm: { hand: 'hoof' },
    coat: striped('#fdfbf7', '#2f2b36', 3.6),
    belly: '#fdfbf7',
    visage: { ...NATURAL, gap: 28 },
    snout: {
      coat: ({ z }) => mix('#fdfbf7', '#6d6670', step(48, 60, z)),
      jaw: '#6d6670',
      nose: '#6d6670',
      noseSize: [6, 3, 2],
      long: 29,
      wide: 20,
      tall: 15,
    },
    parts: () => [
      ...both((side) =>
        ear(
          ball([0, 0, 0], [11, 24, 8], '#fdfbf7', 18)
            .rotateZ(side * -0.3)
            .translate(side * 48, 78, -4),
          [side * 42, 60, -4],
          side,
          0.2,
        ),
      ),
      tail(({ y }) => mix('#fdfbf7', '#2f2b36', step(-40, -30, y)), 5),
    ],
    extras: () => [
      ...nostrils(9, 10, 74, '#2f2b36', [3, 4, 2.6]),
      // Crina.
      ...[-3, -2, -1, 0, 1, 2, 3].map((index) =>
        rig(
          ball(
            [0, 82 - abs(index) * 2, index * 9 - 8],
            [7, 15, 8],
            index % 2 ? '#fdfbf7' : '#2f2b36',
            12,
          ),
          'ear',
          { at: [0, 66, index * 9 - 8], axis: [0, 0, 0.2], phase: index * 0.08, length: 32 },
        ),
      ),
    ],
  }),
  critter({
    name: 'unicórnio',
    arm: { hand: 'hoof' },
    hues: [0],
    coat: '#fff6fb',
    belly: '#ffffff',
    visage: { ...NATURAL, colors: ['#8a5fe0', '#3f9fe0', '#e05fae'], gap: 28, blush: true },
    snout: {
      coat: ({ z }) => mix('#fff6fb', '#ffd3e4', step(46, 60, z)),
      jaw: '#ffd3e4',
      nose: '#ffd3e4',
      noseSize: [6, 3, 2],
      long: 27,
      wide: 19,
      tall: 15,
    },
    parts: () => pointyEar(plain('#fff6fb'), [28, 13, 9], 62),
    extras: () => [
      ...nostrils(8, 10, 72, '#e89ab8', [2.8, 3.6, 2.4]),
      spike([0, 72, 14], [0, 1, 0.12], 38, 10, 10, (along) =>
        mix('#ffc93c', '#fff3bf', step(-0.2, 0.2, sin(along * 34))),
      ),
      // Crina de arco-íris, caída para o lado.
      ...['#ff7a9c', '#ffb35c', '#ffe066', '#7fe0a0', '#7cc4ff', '#c79bff'].map((color, index) =>
        rig(
          ball(
            [-34 - index * 7, 74 - index * index * 2.2 - index * 6, -14 + (index % 2) * 6],
            [17, 15, 16],
            color,
            16,
          ),
          'cloth',
          { at: [-24, 74, -14], axis: [0.04, 0, 0.16], length: 110 },
        ),
      ),
      ...['#7cc4ff', '#ff7a9c', '#ffe066'].map((color, index) =>
        rig(ball([51 + index * 10, -66 + index * 17, -27], [15, 14, 12], color, 14), 'tail', {
          at: [42, -72, -26],
          axis: [0.05, 0.25, 0.35],
          length: 60,
        }),
      ),
    ],
  }),
  {
    name: 'ovelha',
    hues: [0],
    faces: [{ x: 0, y: 20, scale: 0.76 }],
    visage: { ...NATURAL, size: 0.85, gap: 26, blush: true },
    clip: [40, 66],
    neck: [0, -36],
    skin: { ...FUR, surface: 'velvet' },
    trim: 'plush',
    clean: true,
    body: () =>
      join(
        headOf([0, 18, 14], [54, 48, 48], '#ffe3cf', { muzzle: 6 }),
        snout({
          coat: '#ffe3cf',
          nose: '#e87a8a',
          noseSize: [6, 4, 3],
          y: 2,
          z: 52,
          long: 13,
          wide: 16,
          tall: 11,
        }),
        ...both((side) =>
          ear(
            ball([0, 0, 0], [24, 10, 8], '#ffe3cf', 18)
              .rotateZ(side * -0.3)
              .translate(side * 66, 26, 4),
            [side * 46, 32, 4],
            side,
            0.26,
            36,
          ),
        ),
        ...both((side) => ball([side * 24, -88, 18], [15, 11, 16], '#ffe3cf', 14)),
        ...arms('#ffe3cf', {
          shoulder: [50, -40, 20],
          elbow: [66, -50, 32],
          wrist: [71, -61, 43],
          thick: 9,
          hand: 'hoof',
        }),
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
    faces: [{ x: 0, y: 46, scale: 0.62 }],
    visage: { ...NATURAL, gap: 29, rise: 11 },
    clip: [30, 66],
    neck: [0, -27, 0.7],
    skin: FUR,
    trim: 'fur',
    clean: true,
    ...(() => {
      const coat = (point: Vector3): Color =>
        mix('#ffe9b8', '#c9772c', step(0.06, 0.13, blotch(point, 21).edge));
      return {
        body: () =>
          join(
            headOf([0, 46, 6], [44, 36, 38], plain('#ffc765'), { muzzle: 5 }),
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
            ...arms('#ffc765', {
              shoulder: [38, -50, 18],
              elbow: [52, -59, 30],
              wrist: [58, -70, 42],
              thick: 9,
              hand: 'hoof',
            }),
            ...both((side) =>
              ear(
                ball([0, 0, 0], [19, 9, 7], '#ffc765', 16)
                  .rotateZ(side * 0.35)
                  .translate(side * 52, 62, 0),
                [side * 36, 58, 0],
                side,
                0.3,
                30,
              ),
            ),
          ),
        detail: () =>
          join(
            snout({
              coat: '#fff0d2',
              nose: '#fff0d2',
              noseSize: [5, 3, 2],
              y: 30,
              z: 34,
              long: 26,
              wide: 17,
              tall: 12,
            }),
            // Língua roxa e comprida, como a de verdade.
            tongue([0, 19, 58], 6, 32, '#8f7ab8'),
            ...nostrils(7, 35, 58, '#a8642c', [2.4, 3, 2.4]),
            ...both((side) =>
              join(
                tube(
                  [
                    [side * 15, 74, 0],
                    [side * 18, 91, 0],
                  ],
                  4,
                  '#ffc765',
                  4,
                ),
                ball([side * 18, 94, 0], 7, '#7a4222', 12),
              ),
            ),
            ...both((side) => ball([side * 25, -89, 26], [15, 10, 17], '#e0a04c', 14)),
          ),
      };
    })(),
  },
];

interface Jaws {
  /** Onde as mandíbulas se encontram, no fundo da boca. */
  hinge: Point;
  long: number;
  wide: number;
  /** Grossura da mandíbula de cima e da de baixo. */
  thick: [upper: number, lower: number];
  coat: string;
  belly: string;
  /** Abertura, em radianos. */
  open?: number;
  teeth: number;
  toothSize?: number;
  /** Quanto a ponta estreita. */
  taper?: number;
}

/**
 * Bocarra virada para a frente. Os dentes nascem das gengivas, para dentro da abertura: os de
 * cima descem, os de baixo sobem, e se encaixam. A mandíbula de baixo abre e fecha.
 */
const jaws = ({
  hinge: [hx, hy, hz],
  long,
  wide,
  thick: [upper, lower],
  coat,
  belly,
  open = 0.34,
  teeth,
  toothSize = 8,
  taper = 0.3,
}: Jaws): { skin: BufferGeometry; inside: BufferGeometry } => {
  const outline = (x: number, z: number, inset = 1): [number, number] => [
    x * wide * (1 - taper * max(0, z)) * inset,
    z * long * inset,
  ];
  /** Metade de cima (1) ou de baixo (-1) de um focinho cortado ao meio. */
  const shell = (half: number, thickness: number, paint: string) =>
    blob(
      ({ x, y, z }) => {
        const [px, pz] = outline(x, z);
        return [px, y * half > 0 ? y * thickness : y * 1.5, pz];
      },
      paint,
      16,
    );
  const lining = (y: number) =>
    made(
      'wax',
      blob(
        (point) => {
          const [px, pz] = outline(point.x, point.z, 0.93);
          return [px, y + point.y * 1.8, pz];
        },
        MOUTH,
        10,
      ),
    );
  const row = (half: number, count: number) =>
    Array.from({ length: count }, (_, index) => {
      const angle = ((index + 0.5) / count - 0.5) * PI * 1.06;
      const [x, z] = outline(sin(angle), cos(angle), 0.85);
      return made(
        'plastic',
        spike([x, half * 2, z], [0, -half, 0], toothSize, 3.6, 3.6, plain('#fffdf6')),
      );
    });
  const drop = (geometry: BufferGeometry) =>
    rig(geometry.rotateX(open).translate(hx, hy, hz), 'jaw', {
      at: [hx, hy, hz],
      axis: [open * 0.4, 0, 0],
    });
  return {
    skin: join(shell(1, upper, coat).translate(hx, hy, hz), drop(shell(-1, lower, belly))),
    inside: join(
      join(lining(-1), ...row(1, teeth)).translate(hx, hy, hz),
      drop(
        join(
          lining(1),
          ...row(-1, teeth - 1),
          made('wax', ball([0, 2.6, long * 0.42], [wide * 0.42, 3.4, long * 0.44], TONGUE, 16)),
        ),
      ),
    ),
  };
};

/** Quanto os bichos de perfil se viram para a plateia, para a boca aparecer junto com o olho. */
const THREE_QUARTERS = 0.55;
/** De perfil: o focinho aponta para a esquerda. */
const sideways = (geometry: BufferGeometry): BufferGeometry => swivel(geometry, -PI / 2);
const presented = (geometry: BufferGeometry): BufferGeometry => swivel(geometry, THREE_QUARTERS);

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
    24,
  );

/** Nadadeira em gota: nasce no ponto dado e aponta para `turn`. */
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

/** Cauda que bate: as duas pontas juntas, presas no fim do corpo. */
const fluke = (at: Point, ...parts: BufferGeometry[]): BufferGeometry =>
  rig(join(...parts), 'fin', { at, axis: [0, 0.35, 0.3], length: 42 });
/** Nadadeira do lado, que rema. */
const paddle = (at: Point, geometry: BufferGeometry, phase = 0): BufferGeometry =>
  rig(geometry, 'fin', { at, axis: [0.35, 0, 0.3], length: 36, phase });

/** O par de nadadeiras, uma de cada lado do corpo. */
const oars = (
  [x, y, z]: Point,
  turn: number,
  size: [number, number],
  paint: Paint,
  lean: number,
): BufferGeometry[] =>
  both((side) => {
    const at: Point = [x, y, z * side];
    return paddle(at, fin(at, turn, size, paint, lean * side), side > 0 ? 0 : 0.5);
  });

/** Sorriso em baixo-relevo, que acompanha o corpo. */
const smile = (points: Point[], color = '#2b2430', radius = 1.8) =>
  made('wax', tube(points, radius, color, 16));

const twoTone =
  (back: string, belly: string, line = -0.3) =>
  (_: Vector3, { x, y }: Vector3): Color =>
    mix(belly, back, step(line - 0.05, line + 0.05, y + 0.12 * x));

/** Olho de quem aparece de lado. */
const SIDE_EYE: Visage = { eyes: 'beady', mouth: 'none', single: true, rise: 0, size: 1.1 };

/** Dedo de pinça: grosso na base e curvo, com a ponta voltada para o outro dedo. */
const pincer = ([x, y, z]: Point, [length, width]: [number, number], out: number, paint: string) =>
  blob(
    (point) => {
      const along = (point.y + 1) / 2;
      const slim = width * (1.1 - 0.5 * along);
      return [
        x + out * (3 + 9 * sin(along * PI) - 13 * along * along) + point.x * slim,
        y - 4 + along * length,
        z + point.z * slim,
      ];
    },
    paint,
    11,
  );

/** Pata curta de réptil, de perfil: coxa, pé para a frente e garras. */
const stubbyLeg = ([x, y, z]: Point, paint: string, phase: number): BufferGeometry =>
  rig(
    join(
      ball([x, y, z], [13, 15, 11], paint, 16),
      ball([x - 7, y - 15, z + 2], [16, 7, 11], paint, 16),
      ...[-6, 1, 8].map((row) =>
        made('plastic', ball([x - 21, y - 17, z + row], [5, 3.4, 2.8], CLAW, 8)),
      ),
    ),
    'leg',
    { at: [x, y + 8, z], axis: [0, 0, 0.2], phase },
  );

const SEA: Character[] = [
  {
    name: 'baleia',
    hues: [0, 30, -20],
    faces: [{ x: -22, y: 2, scale: 0.62 }],
    profile: THREE_QUARTERS,
    visage: { ...SIDE_EYE, eyes: 'natural', colors: ['#3a5f9c', '#2f7fb0'], size: 0.9 },
    clip: [-52, 34],
    neck: null,
    skin: WET,
    trim: 'wax',
    clean: true,
    body: () =>
      presented(
        join(
          swimmer([84, 60, 58], 46, (_, { x, y }) => {
            const back = mix('#2f7fd6', '#5fb0f5', y * 0.5 + 0.5);
            // Pregas da barriga.
            const belly = mix('#c9e2f5', '#ffffff', 0.5 + 0.5 * sin(y * 46));
            return back.lerp(belly, step(-0.24, -0.34, y + 0.1 * x));
          }),
          fluke(
            [76, 34, 0],
            fin([76, 34, 0], 1.15, [46, 26], '#3f90e0'),
            fin([76, 34, 0], 0.05, [32, 24], '#3f90e0'),
          ),
          ...oars([4, -38, 44], -0.9, [40, 24], '#2f7fd6', 0.4),
        ),
      ),
    detail: () =>
      presented(
        join(
          // Bocão sorridente, que dá a volta na cabeça.
          smile(
            Array.from({ length: 17 }, (_, index): Point => {
              // Da bochecha de lá à de cá, passando pela ponta: os cantos sobem.
              const angle = (index / 16 - 0.5) * 2.1;
              const y = -23 + 13 * abs(index / 8 - 1) ** 3;
              const reach = Math.sqrt(1 - ((y + 8) / 60) ** 2) * 1.005;
              return [cos(angle) * -84 * reach, y, sin(angle) * 58 * reach];
            }),
            '#1f4f8a',
          ),
          // Esguicho.
          rig(
            join(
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
              ball([-26, 77, 0], [6, 15, 6], '#dff6ff', 12),
            ),
            'fin',
            { at: [-26, 46, 0], axis: [0.1, 0, 0.16], length: 44 },
          ),
        ),
      ),
  },
  {
    name: 'orca',
    family: 'baleia',
    hues: [0],
    faces: [{ x: -40, y: -2, scale: 0.5 }],
    profile: THREE_QUARTERS,
    visage: { ...SIDE_EYE, eyes: 'bird', colors: ['#3a5f9c'], ring: '#e8eefc', size: 0.8 },
    clip: [-50, 28],
    neck: null,
    skin: WET,
    trim: 'wax',
    clean: true,
    ...(() => {
      const mouth = () =>
        jaws({
          hinge: [0, -14, 42],
          long: 55,
          wide: 31,
          thick: [8, 11],
          coat: '#2a2f3f',
          belly: '#fbfcff',
          open: 0.36,
          teeth: 13,
          toothSize: 7,
        });
      return {
        body: () =>
          presented(
            join(
              swimmer([88, 52, 48], 44, ({ x, y, z }, direction) => {
                const patch = hypot((x + 26) / 19, (y - 20) / 8);
                const white = max(
                  step(-0.32, -0.42, direction.y),
                  z > 0 ? step(1.1, 0.9, patch) : 0,
                );
                return mix('#2a2f3f', '#fbfcff', white);
              }),
              sideways(mouth().skin),
              fluke(
                [80, 32, 0],
                fin([80, 32, 0], 1.15, [44, 24], '#2a2f3f'),
                fin([80, 32, 0], 0, [28, 22], '#2a2f3f'),
              ),
              spike([14, 34, 0], [0.35, 1, 0], 56, 17, 7, plain('#2a2f3f')),
              ...oars([2, -36, 38], -0.9, [38, 24], '#2a2f3f', 0.4),
            ),
          ),
        detail: () => presented(sideways(mouth().inside)),
      };
    })(),
  },
  {
    name: 'tubarão',
    hues: [0, -30, 30],
    faces: [{ x: -40, y: 8, scale: 0.52 }],
    profile: THREE_QUARTERS,
    visage: { ...SIDE_EYE, brow: '#46617f' },
    clip: [-50, 30],
    neck: null,
    skin: { ...WET, surface: 'velvet', roughness: 0.4 },
    trim: 'wax',
    clean: true,
    ...(() => {
      const mouth = () =>
        jaws({
          hinge: [0, -14, 34],
          long: 46,
          wide: 30,
          thick: [9, 13],
          coat: '#6f8fb0',
          belly: '#f4f8fc',
          open: 0.42,
          teeth: 13,
          toothSize: 8.5,
        });
      return {
        body: () =>
          presented(
            join(
              blob(
                ({ x, y, z }) => {
                  const along = (x + 1) / 2;
                  const slim = 1 - 0.86 * step(0.42, 1, along);
                  // Focinho pontudo, que passa por cima da boca.
                  const nose = 1 - 0.35 * step(0.2, 0, along);
                  const chin = y < 0 ? 1 - 0.75 * step(0.42, 0.25, along) : 1;
                  return [
                    x * 90 - 4,
                    y * 48 * slim * nose * chin +
                      22 * step(0.5, 1.05, along) -
                      6 +
                      8 * step(0.2, 0, along),
                    z * 46 * slim * nose,
                  ];
                },
                twoTone('#6f8fb0', '#f4f8fc', -0.26),
                28,
              ),
              sideways(mouth().skin),
              fluke(
                [76, 14, 0],
                fin([76, 14, 0], 1.0, [58, 26], '#6f8fb0'),
                fin([76, 14, 0], -0.8, [36, 22], '#6f8fb0'),
              ),
              spike([6, 28, 0], [0.4, 1, 0], 54, 23, 7, plain('#5f7fa0')),
              ...oars([2, -27, 28], -0.75, [50, 24], '#5f7fa0', 0.4),
            ),
          ),
        detail: () =>
          presented(
            join(
              sideways(mouth().inside),
              // Guelras.
              ...[0, 1, 2].map((index) =>
                tube(
                  [
                    [10 + index * 9, 16 - index * 2, 39 - index * 5],
                    [7 + index * 9, 2, 42 - index * 5],
                    [10 + index * 9, -12 + index * 2, 38 - index * 5],
                  ],
                  1.5,
                  '#46617f',
                  6,
                ),
              ),
            ),
          ),
      };
    })(),
  },
  {
    name: 'golfinho',
    hues: [0, 25, 60],
    faces: [{ x: -30, y: 2, scale: 0.5 }],
    profile: THREE_QUARTERS,
    visage: { ...SIDE_EYE, blush: true },
    clip: [-34, 32],
    neck: null,
    skin: WET,
    trim: 'wax',
    clean: true,
    ...(() => {
      const back = '#5fa8d9';
      const mouth = () =>
        jaws({
          hinge: [0, -13, 52],
          long: 44,
          wide: 13,
          thick: [9, 7],
          coat: back,
          belly: '#eef8ff',
          open: 0.24,
          teeth: 12,
          toothSize: 3.4,
          taper: 0.35,
        });
      return {
        body: () =>
          presented(
            join(
              swimmer([72, 46, 44], 34, twoTone(back, '#eef8ff', -0.3)).translate(8, 0, 0),
              sideways(mouth().skin),
              fluke(
                [74, 18, 0],
                fin([74, 18, 0], 1.1, [42, 22], back),
                fin([74, 18, 0], -0.25, [30, 20], back),
              ),
              spike([10, 26, 0], [0.7, 1, 0], 42, 18, 7, plain('#4a94c8')),
              ...oars([-2, -30, 32], -0.8, [38, 20], '#4a94c8', 0.4),
            ),
          ),
        detail: () =>
          presented(
            join(
              sideways(mouth().inside),
              // Bola de praia equilibrada no bico.
              rig(
                ball(
                  [-84, 12, 0],
                  19,
                  ({ x, z }) =>
                    new Color(
                      ['#ff4d5e', '#ffffff', '#ffd23f', '#ffffff'][
                        floor((atan2(x + 84, z) / PI + 1) * 3.99) % 4
                      ],
                    ),
                  26,
                ),
                'fin',
                { at: [-84, -4, 0], axis: [0.14, 0, 0.14] },
              ),
            ),
          ),
      };
    })(),
  },
  {
    name: 'polvo',
    hues: [0, 60, 130, -60],
    faces: [{ x: 0, y: 22, scale: 0.86 }],
    visage: { eyes: 'natural', colors: ['#ffc93c', '#ff9f3c'], gap: 26, blush: true },
    clip: [38, 62],
    neck: null,
    skin: {
      ...WET,
      roughness: 0.3,
      spots: { cell: 22, radius: 5, strength: 0.45, color: '#ffc2dc' },
    },
    trim: 'wax',
    clean: true,
    ...(() => {
      const arm = (geometry: BufferGeometry, angle: number, index: number) => {
        const x = cos(angle + 0.4),
          z = sin(angle + 0.4);
        const at: Point = [x * 34, -8, z * 34];
        rig(geometry, 'tentacle', {
          at,
          // Sobe e desce, e se torce um pouco.
          axis: [z * -0.4, 0.18, x * 0.4],
          phase: index * 0.37,
          length: 96,
        });
        // Nadando, todos se fecham juntos e empurram a água para baixo.
        return beaten(geometry, at, [z * 0.62, 0, x * -0.62], 0, 96);
      };
      return {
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
            ...around(8, (angle, index) => {
              const x = cos(angle + 0.4),
                z = sin(angle + 0.4);
              return arm(
                tube(
                  [
                    [x * 34, -8, z * 34],
                    [x * 50, -48, z * 48],
                    [x * 74, -76, z * 66],
                    [x * 92, -70, z * 80],
                    [x * 88, -52, z * 78],
                  ],
                  13,
                  '#e64a8e',
                  24,
                ),
                angle,
                index,
              );
            }),
          ),
        detail: () =>
          join(
            ...around(8, (angle, index) => {
              const x = cos(angle + 0.4),
                z = sin(angle + 0.4);
              return arm(
                join(
                  ...[0, 1, 2].map((ring) =>
                    ball(
                      [x * (46 + ring * 10), -44 - ring * 14, z * (46 + ring * 9) + 11],
                      [4, 4, 3],
                      '#ffd3e4',
                      8,
                    ),
                  ),
                ),
                angle,
                index,
              );
            }),
          ),
      };
    })(),
  },
  {
    name: 'lula',
    hues: [0, 40, 180, -70],
    faces: [{ x: 0, y: 5, scale: 0.72 }],
    visage: { eyes: 'natural', colors: ['#ffd84f', '#7fe0ff'], gap: 27, blush: true },
    clip: [30, 62],
    neck: null,
    skin: {
      ...WET,
      roughness: 0.26,
      spots: { cell: 17, radius: 3.4, strength: 0.4, color: '#ffd2b8' },
    },
    trim: 'wax',
    clean: true,
    body: () =>
      join(
        // Manto comprido, que afina até a ponta.
        blob(
          ({ x, y, z }) => {
            const slim = 1 - 0.62 * step(-0.1, 1, y);
            return [x * 50 * slim, y * 78 + 32, z * 46 * slim];
          },
          shaded('#d8583a', '#f58058', '#ffab7d'),
          30,
        ),
        // Duas nadadeiras de lado, junto da ponta, que ondulam.
        ...both((side) =>
          rig(
            blob(
              ({ x, y, z }) => [
                x * 27 + side * 28,
                y * 27 * (1 - 0.35 * side * x) + 72 - side * x * 8,
                z * 7 * (1.15 - 0.5 * side * x),
              ],
              shaded('#e86a48', '#f58058', '#ffb48c'),
              20,
            ),
            'fin',
            { at: [side * 12, 72, 0], axis: [0.34, 0.3, 0], phase: side * 0.12, length: 44 },
          ),
        ),
        // Oito braços curtos e dois tentáculos longos, com a ponta larga.
        ...around(10, (angle, index) => {
          const x = cos(angle),
            z = sin(angle);
          const long = index % 5 === 0;
          const at: Point = [x * 24, -30, z * 22];
          const reach = long ? 1.42 : 1;
          const points: Point[] = [
            at,
            [x * 32, -54, z * 28],
            [x * 40 * reach, -54 - 20 * reach, z * 34],
            [x * 50 * reach, -54 - 34 * reach, z * 40],
            [x * 58 * reach, -54 - 32 * reach, z * 46],
          ];
          const parts = [tube(points, long ? 7 : 9, '#ee7049', 20)];
          if (long) parts.push(ball(points[4], [13, 9, 8], '#ff9a70', 14));
          const length = long ? 92 : 62;
          const limb = rig(join(...parts), 'tentacle', {
            at,
            axis: [z * -0.34, 0.16, x * 0.34],
            phase: index * 0.29,
            length,
          });
          return beaten(limb, at, [z * 0.5, 0, x * -0.5], 0, length);
        }),
      ),
    // Gola do manto, de onde saem os braços.
    detail: () =>
      join(
        ...around(12, (angle) =>
          ball([cos(angle) * 30, -31, sin(angle) * 28], [11, 7, 10], '#ffc09c', 12),
        ),
      ),
  },
  {
    name: 'água-viva',
    hues: [0, -80, 60, 130],
    faces: [{ x: 0, y: 35, scale: 0.8 }],
    visage: { eyes: 'natural', colors: ['#7fe0ff', '#ffd1f0'], gap: 27, blush: true },
    clip: [38, 64],
    neck: null,
    skin: { ...WET, roughness: 0.12 },
    trim: 'wax',
    clean: true,
    ...(() => {
      const swim = (geometry: BufferGeometry, at: Point, index: number, length: number) => {
        const x = at[0] / 50,
          z = at[2] / 50;
        const limb = rig(geometry, 'tentacle', {
          at,
          axis: [z * -0.3 + 0.1, 0.12, x * 0.3 + 0.1],
          phase: index * 0.31,
          length,
        });
        return beaten(limb, at, [z * 0.5, 0, x * -0.5], 0, length);
      };
      return {
        body: () =>
          join(
            // Sino cheio, quase plano embaixo, com gomos que vão da ponta à barra.
            blob(
              ({ x, y, z }) => {
                const lobe = 1 + 0.045 * cos(atan2(z, x) * 12) * step(0.5, -0.2, y);
                return [x * 76 * lobe, (y > 0 ? y * 66 : y * 22) + 12, z * 70 * lobe];
              },
              ({ x, y, z }) =>
                mix('#8f5be0', '#c79bff', step(0, 74, y)).lerp(
                  new Color('#ecd6ff'),
                  step(0.72, 0.95, cos(atan2(z, x) * 12)) * step(70, 20, y) * 0.55,
                ),
              36,
            ),
            // Barra de babados.
            ...around(14, (angle) =>
              ball([cos(angle) * 68, 2, sin(angle) * 62], [16, 11, 15], '#e3b8ff', 14),
            ),
            // Fitas onduladas no meio.
            ...around(5, (angle, index) => {
              const x = cos(angle + 0.3),
                z = sin(angle + 0.3);
              const at: Point = [x * 22, -4, z * 20];
              const points: Point[] = [0, 1, 2, 3, 4, 5].map((knot) => [
                x * (22 + knot * 3) + (knot % 2 ? 7 : -7) * (knot ? 1 : 0),
                -4 - knot * 17,
                z * (20 + knot * 3),
              ]);
              return swim(tube(points, 10, '#f3c9ff', 26), at, index, 90);
            }),
            // Tentáculos finos em volta.
            ...around(10, (angle, index) => {
              const x = cos(angle),
                z = sin(angle);
              const at: Point = [x * 54, -2, z * 49];
              const long = 74 + (index % 3) * 12;
              const points: Point[] = [
                at,
                [x * 57, -long * 0.35, z * 52],
                [x * 50, -long * 0.7, z * 46],
                [x * 58, -long, z * 52],
              ];
              return swim(tube(points, 4.6, '#a873f0', 20), at, index, long);
            }),
          ),
        // Pintas claras em volta do topo.
        detail: () =>
          join(
            ...around(9, (angle, index) => {
              const rise = index % 2 ? 0.86 : 0.74;
              const out = Math.sqrt(1 - rise * rise);
              return ball(
                [cos(angle) * out * 76, rise * 66 + 12, sin(angle) * out * 70],
                index % 2 ? [5, 3, 5] : [7, 4, 7],
                '#fbeaff',
                10,
              );
            }),
          ),
      };
    })(),
  },
  {
    name: 'peixe-palhaço',
    hues: [0, 180, 40],
    faces: [{ x: -30, y: 8, scale: 0.56 }],
    profile: THREE_QUARTERS,
    visage: { ...SIDE_EYE, eyes: 'bird', colors: ['#ffb02e'], ring: '#fffaf0' },
    clip: [-20, 44],
    neck: null,
    skin: { ...SCALES, roughness: 0.24 },
    trim: 'velvet',
    clean: true,
    body: () =>
      presented(
        join(
          blob(
            ({ x, y, z }) => {
              const slim = 1 - 0.6 * step(0.1, 1, x);
              return [x * 78 - 8, y * 58 * slim, z * 40 * slim];
            },
            ({ x, y }) => {
              const bend = x + (y * y) / 260;
              const band = min(abs(bend + 4) / 10, abs(bend - 38) / 7);
              const dark = step(1.5, 1.35, band) * step(0.9, 1.05, band);
              return mix('#ffffff', '#ff7a1f', step(0.9, 1.05, band)).lerp(new Color(DARK), dark);
            },
            40,
          ),
          fluke([60, 0, 0], ...both((side) => fin([62, 0, 0], side * 0.55, [44, 34], '#ff8f2e'))),
        ),
      ),
    detail: () =>
      presented(
        join(
          ...[-18, 2, 22].map((x, index) =>
            rig(ball([x, 54 - index * 5, 0], [15, 20 - index * 3, 5], '#ff8f2e', 14), 'fin', {
              at: [x, 42 - index * 5, 0],
              axis: [0.3, 0, 0],
              phase: index * 0.2,
              length: 30,
            }),
          ),
          paddle([4, -44, 0], ball([4, -50, 0], [22, 14, 5], '#ff8f2e', 14), 0.3),
          ...oars([14, -12, 34], -0.35, [32, 26], '#ffa64d', 0.2),
          // Lábios de peixe, na ponta, falando sozinhos.
          rig(
            join(
              made('leather', ball([-84, -4, 0], [7, 11, 13], '#ff9d4a', 18)),
              made('wax', ball([-90, -4, 0], [3, 5, 7], MOUTH, 12)),
            ),
            'jaw',
            { at: [-76, 2, 0], axis: [0, 0, 0.16] },
          ),
        ),
      ),
  },
  {
    name: 'baiacu',
    hues: [0, 120, 40],
    faces: [{ x: 0, y: 4, scale: 0.94 }],
    visage: { eyes: 'bird', mouth: 'none', colors: ['#7fd9c0', '#ffd23f'], gap: 36, rise: 14 },
    clip: [40, 50],
    neck: [0, -34],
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
        // Beicinho com dois dentes dentro.
        made('leather', torus(11, 5, '#ffb04d').scale(1.2, 0.85, 1).translate(0, -8, 67)),
        made('wax', ball([0, -8, 64], [11, 7, 5], MOUTH, 14)),
        ...both((side) => box([7, 7, 4], '#fffdf6', 1.4).translate(side * 3.8, -4.5, 69)),
        ...both((side) =>
          rig(ball([side * 86, -4, 4], [19, 16, 5], '#ffab3d', 16), 'buzz', {
            at: [side * 70, -4, 4],
            axis: [0, side * 0.5, 0.1],
          }),
        ),
        rig(ball([0, 82, -14], [17, 13, 5], '#ffab3d', 14), 'fin', {
          at: [0, 70, -14],
          axis: [0.3, 0, 0.1],
        }),
      ),
  },
  {
    name: 'caranguejo',
    hues: [0, 24, 200],
    faces: [{ x: 0, y: 14, scale: 0.8 }],
    // Olhos nas pontas das hastes; a boca fica no casco.
    visage: {
      eyes: 'beady',
      mouth: 'laugh',
      gap: 26,
      rise: 39,
      mouthDrop: 6,
      mouthSize: 1.4,
      size: 1.05,
    },
    clip: [44, 16],
    neck: null,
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
          ({ x, y, z }) => [x * 70, y * 42 - 16, z * 48],
          shaded('#ffb08c', '#f2452f', '#ff7a55'),
          30,
        ),
        ...both((side) =>
          join(
            tube(
              [
                [side * 18, 14, 22],
                [side * 20, 44, 26],
              ],
              6,
              '#f2452f',
              6,
            ),
            ball([side * 21, 46, 26], [15, 16, 15], '#ffd9c0', 20),
          ),
        ),
        // Pinças: os dois dedos abrem e fecham, e o braço inteiro acena.
        ...both((side) =>
          rig(
            join(
              tube(
                [
                  [side * 58, -8, 6],
                  [side * 82, 6, 14],
                  [side * 82, 28, 18],
                ],
                9,
                '#e63f2a',
                12,
              ),
              ball([side * 80, 42, 20], [21, 18, 14], '#f2452f', 20),
              rig(pincer([side * 67, 50, 20], [44, 10], -side, '#f2452f'), 'claw', {
                at: [side * 68, 46, 20],
                axis: [0, 0, side * 0.2],
                phase: side > 0 ? 0 : 0.5,
              }),
              rig(pincer([side * 92, 48, 20], [40, 10.5], side, '#ff6a4a'), 'claw', {
                at: [side * 91, 46, 20],
                axis: [0, 0, side * -0.26],
                phase: side > 0 ? 0 : 0.5,
              }),
            ),
            'fin',
            {
              at: [side * 56, -8, 4],
              axis: [0.22, 0, side * 0.2],
              phase: side > 0 ? 0.2 : 0.7,
              length: 40,
            },
          ),
        ),
        // Oito patas que andam sem sair do lugar, uma sim, outra não.
        ...both((side) =>
          join(
            ...[0, 1, 2, 3].map((index) =>
              rig(
                tube(
                  [
                    [side * (40 + index * 4), -32, 24 - index * 15],
                    [side * (66 + index * 7), -38, 28 - index * 18],
                    [side * (76 + index * 6), -78 + index * 6, 30 - index * 20],
                  ],
                  5.4,
                  '#e63f2a',
                  12,
                ),
                'leg',
                {
                  at: [side * (40 + index * 4), -32, 24 - index * 15],
                  axis: [0.1, side * 0.16, side * 0.2],
                  phase: (index % 2) * 0.5 + (side > 0 ? 0.25 : 0),
                },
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

/** Rabo grosso de réptil, que varre o chão. */
const heavyTail = (points: Point[], radius: number, paint: Paint): BufferGeometry =>
  rig(tube(points, radius, paint, 24), 'tail', {
    at: points[0],
    axis: [0, 0.34, 0.12],
    length: 84,
  });

const REPTILE_EYE: Visage = {
  eyes: 'slit',
  mouth: 'none',
  colors: ['#ffd23f', '#c9e04a', '#ffae2e'],
};

const REPTILES: Character[] = [
  {
    name: 'crocodilo',
    hues: [0, -14, 20],
    faces: [{ x: -7, y: 30, scale: 0.33 }],
    profile: THREE_QUARTERS,
    visage: { ...REPTILE_EYE, single: true, rise: 0, size: 1.35 },
    clip: [20, 34],
    neck: null,
    skin: SCALES,
    trim: 'scales',
    clean: true,
    ...(() => {
      const thick = profile([
        [0, 30],
        [0.2, 34],
        [0.45, 38],
        [0.75, 16],
        [1, 4],
      ]);
      const rise = profile([
        [0, 0],
        [0.4, -4],
        [0.65, -12],
        [1, 34],
      ]);
      const mouth = () =>
        jaws({
          hinge: [0, 0, 18],
          long: 82,
          wide: 25,
          thick: [15, 12],
          coat: '#7fa83a',
          belly: '#cfd58a',
          open: 0.3,
          teeth: 17,
          toothSize: 9,
          taper: 0.42,
        });
      return {
        body: () =>
          presented(
            join(
              blob(
                ({ x, y, z }) => {
                  // De um a outro lado sem afinar nas pontas da esfera.
                  const along = (x + 1) / 2;
                  const round = Math.sqrt(max(1e-6, 1 - x * x));
                  const reach = min(1, round / 0.6) / round;
                  return [
                    x * 64 + 34,
                    y * reach * thick(along) + rise(along),
                    z * reach * thick(along) * 0.98,
                  ];
                },
                (_, { x, y }) => {
                  const round = Math.sqrt(max(1e-6, 1 - x * x));
                  return mix('#f1f0b0', '#7fa83a', step(-0.6, -0.35, y / round));
                },
                28,
              ),
              sideways(mouth().skin),
              // Olhos saltados e narinas.
              ...both((side) => ball([-20, 30, side * 19], [14, 14, 12], '#7fa83a', 18)),
              ...both((side) => ball([-84, 9, side * 6], [6, 6, 5], '#7fa83a', 12)),
            ),
          ),
        detail: () =>
          presented(
            join(
              sideways(mouth().inside),
              // Crista das costas até o rabo.
              ...Array.from({ length: 9 }, (_, index) => {
                const along = 0.3 + index * 0.075;
                const top = rise(along) + thick(along) - 5;
                return spike(
                  [along * 128 - 30, top, 0],
                  [0.2, 1, 0],
                  17 - index * 0.7,
                  9,
                  5,
                  plain('#5a7d26'),
                );
              }),
              ...both((side) => stubbyLeg([4, -32, side * 27], '#6b9130', side * 0.25)),
              ...both((side) => stubbyLeg([52, -32, side * 21], '#6b9130', side * -0.25)),
            ),
          ),
      };
    })(),
  },
  {
    name: 'jacaré',
    family: 'crocodilo',
    hues: [0, 16],
    faces: [{ x: 0, y: 54, scale: 0.72 }],
    visage: { ...REPTILE_EYE, gap: 39, rise: 16, size: 1.05 },
    clip: [30, 40],
    neck: [0, -42],
    skin: SCALES,
    trim: 'scales',
    clean: true,
    ...(() => {
      // Focinho largo e chato, de frente, com os dentes encaixados na boca.
      const mouth = () =>
        jaws({
          hinge: [0, 12, 20],
          long: 74,
          wide: 45,
          thick: [19, 14],
          coat: '#3f7a48',
          belly: '#e3d482',
          open: 0.36,
          teeth: 15,
          toothSize: 10,
          taper: 0.24,
        });
      return {
        body: () =>
          join(
            headOf(
              [0, 30, -4],
              [58, 40, 42],
              ({ y }) => mix('#d9cf7a', '#3f7a48', step(-8, 4, y)),
              {
                muzzle: 0,
              },
            ),
            mouth().skin,
            ball([0, -50, 0], [52, 46, 44], '#3f7a48', 30),
            // Olhos no alto da cabeça e narinas na ponta do focinho.
            ...both((side) => ball([side * 28, 66, 14], [18, 18, 17], '#3f7a48', 22)),
            ...both((side) => ball([side * 13, 28, 84], [9, 7, 8], '#3f7a48', 14)),
            ...both((side) => ball([side * 28, -88, 20], [18, 11, 19], '#3f7a48', 16)),
            ...arms('#3f7a48', { hand: 'claws' }),
            heavyTail(
              [
                [24, -76, -28],
                [62, -84, -26],
                [88, -66, -18],
                [94, -42, -14],
              ],
              13,
              '#3f7a48',
            ),
          ),
        detail: () =>
          join(
            mouth().inside,
            ...nostrils(13, 31, 91, '#1f3f26', [3, 2.4, 2]),
            ball(
              [0, -50, 12],
              [35, 36, 36],
              ({ y }) => mix('#d9c25e', '#f7ecaa', step(-0.2, 0.2, sin(y * 0.5))),
              28,
            ),
            ...[0, 1, 2].map((index) =>
              spike(
                [0, 62 - index * 26, -30 - index * 10],
                [0, 0.8, -0.6],
                20,
                11,
                7,
                plain('#2c5a36'),
              ),
            ),
          ),
      };
    })(),
  },
  {
    name: 'tartaruga',
    hues: [0, 40, -40],
    faces: [{ x: -52, y: 26, scale: 0.6 }],
    visage: { eyes: 'natural', mouth: 'smile', colors: ['#5a4a1c', '#7a5a2a'], gap: 25, rise: 9 },
    clip: [-34, 46],
    neck: null,
    skin: SCALES,
    trim: 'rind',
    clean: true,
    // De lado, com a cabeça erguida e virada para a plateia: o casco alto é o que a identifica.
    body: () =>
      join(
        // Tímida: encolhe a cabeça e o pescoço para junto do casco.
        lifted(
          join(
            headOf([-52, 26, 30], [36, 31, 32], shaded('#7f9a45', '#a3bd5f', '#c3d98a'), {
              muzzle: 7,
              wide: 0.5,
            }),
            tube(
              [
                [-14, -36, 8],
                [-34, -24, 16],
                [-48, 4, 24],
              ],
              17,
              ({ y }) => mix('#7f9a45', '#a3bd5f', step(-0.5, 0.5, sin(y * 0.62))),
              16,
            ),
          ),
          [20, -34, 0],
        ),
        // Quatro patas de elefante, que andam em diagonal.
        ...[
          [-26, 30, 0],
          [54, 26, 0.5],
          [-14, -28, 0.5],
          [60, -26, 0],
        ].map(([x, z, phase]) =>
          rig(
            join(
              tube(
                [
                  [x, -44, z * 0.8],
                  [x - 3, -78, z],
                ],
                15,
                '#93ad50',
                6,
              ),
              ball([x - 5, -88, z + 1], [18, 10, 17], '#8aa348', 16),
              ...[-9, 0, 9].map((toe) =>
                made('plastic', ball([x - 20, -91, z + 1 + toe], [4, 4, 3.4], '#f3e6c0', 8)),
              ),
            ),
            'leg',
            { at: [x, -44, z], axis: [0, 0, 0.17], phase },
          ),
        ),
        rig(spike([88, -54, 0], [1, -0.3, 0], 22, 9, 8, plain('#93ad50')), 'tail', {
          at: [88, -54, 0],
          axis: [0, 0.4, 0.2],
          length: 22,
        }),
      ),
    detail: () => {
      const dome = (direction: Vector3): Point => {
        const { x, y, z } = direction;
        // Placas saltadas, com um sulco fundo entre elas.
        const { edge } = blotch(new Vector3(x * 74, y * 74, z * 74), 38);
        const raise = y > 0 ? 0.95 + 0.07 * step(0.02, 0.3, edge) : 0.95;
        return [x * 76 * raise + 20, (y > 0 ? y * 74 * raise : y * 16) - 42, z * 56 * raise];
      };
      return join(
        blob(
          dome,
          (_, { x, y, z }) => {
            if (y <= 0) return new Color('#e8cf8a');
            const { edge, pick } = blotch(new Vector3(x * 74, y * 74, z * 74), 38);
            // Anéis de crescimento, do centro claro para a borda escura.
            const rings = 0.5 + 0.5 * sin(edge * 30);
            const plate = mix('#8a5a2c', '#d9a24e', step(0.1, 0.8, edge) + 0.2 * rings - 0.1);
            return plate.lerp(new Color('#4a2f1a'), step(0.1, 0.03, edge) * 0.9 + pick * 0.06);
          },
          44,
        ),
        // Aba do casco, em volta.
        torus(1, 0.1, ({ x, y }) =>
          mix('#7a4f28', '#e0b264', step(-0.3, 0.3, sin(atan2(y, x) * 18))),
        )
          .scale(77, 57, 78)
          .rotateX(PI / 2)
          .translate(20, -44, 0),
        lifted(
          join(
            ...both((side) =>
              made('leather', ball([-52 + side * 3.6, 21, 68], [1.7, 2.1, 1.6], '#5f7532', 8)),
            ),
          ),
          [20, -34, 0],
        ),
      );
    },
  },
  {
    name: 'tartaruga marinha',
    family: 'tartaruga',
    hues: [0, -30],
    faces: [{ x: 0, y: 30, scale: 0.7 }],
    visage: { eyes: 'beady', mouth: 'smile', gap: 27, rise: 6, size: 1.15 },
    clip: [26, 58],
    neck: null,
    skin: SCALES,
    trim: 'rind',
    clean: true,
    body: () =>
      join(
        ball([0, 30, 34], [48, 42, 40], plates('#d9f0c4', '#4fae9a', 17), 34),
        // Nadadeiras compridas, que remam como asas.
        ...both((side) =>
          rig(
            ball([0, 0, 0], [46, 16, 7], plates('#d9f0c4', '#4fae9a', 15), 26)
              .rotateZ(side * -0.5)
              .translate(side * 62, -4, 10),
            'wing',
            { at: [side * 28, 14, 8], axis: [0.16, side * 0.3, side * 0.36], length: 70 },
          ),
        ),
        ...both((side) =>
          paddle(
            [side * 26, -66, 0],
            ball([0, 0, 0], [24, 13, 7], '#4fae9a', 18)
              .rotateZ(side * 0.8)
              .translate(side * 40, -82, 0),
            side * 0.25,
          ),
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
    faces: [{ x: 0, y: 32, scale: 0.94 }],
    // Olhos no alto, boca de ponta a ponta.
    visage: {
      eyes: 'bird',
      mouth: 'smile',
      colors: ['#e8a81c', '#d9802a'],
      ring: '#2f6a2c',
      gap: 42,
      rise: 24,
      mouthDrop: 10,
      mouthSize: 2.2,
      blush: true,
    },
    clip: [54, 24],
    neck: null,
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
        ...both((side) => ball([side * 40, 52, 18], [23, 23, 22], '#66c94a', 24)),
        ...both((side) => ball([side * 62, -66, 14], [24, 20, 26], '#5abf40', 18)),
        ...arms('#5abf40', {
          shoulder: [41, -32, 28],
          elbow: [59, -42, 50],
          wrist: [64, -55, 62],
          thick: 8,
          hand: 'webbed',
        }),
      ),
    detail: () =>
      join(
        // Papo que enche e esvazia.
        rig(ball([0, -44, 14], [42, 28, 42], '#eaf7b0', 24), 'jaw', {
          at: [0, -44, -20],
          axis: [0.1, 0, 0],
        }),
        ...nostrils(7, 14, 59.6, '#2f8a3a', [2.2, 2.6, 1.8]),
        // Vitória-régia.
        made(
          'leaf',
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
    faces: [{ x: 0, y: 40, scale: 0.8 }],
    visage: { ...REPTILE_EYE, gap: 36, rise: 14 },
    clip: [40, 62],
    neck: [0, -38],
    skin: SCALES,
    trim: 'scales',
    clean: true,
    ...(() => {
      const mouth = () =>
        jaws({
          hinge: [0, 14, 18],
          long: 62,
          wide: 37,
          thick: [22, 14],
          coat: '#5fc796',
          belly: '#4fb588',
          open: 0.32,
          teeth: 13,
          toothSize: 8,
          taper: 0.2,
        });
      return {
        body: () =>
          join(
            headOf([0, 38, -2], [58, 46, 46], shaded('#3f9f78', '#5fc796', '#8fe6bb'), {
              muzzle: 0,
            }),
            mouth().skin,
            ball([0, -48, 0], [56, 48, 46], shaded('#3f9f78', '#5fc796', '#5fc796'), 30),
            ...both((side) => ball([side * 30, -87, 20], [19, 12, 20], '#4fb588', 16)),
            ...arms('#4fb588', {
              // Os de tiranossauro: curtinhos, na frente do peito, com dois dedos de garra.
              shoulder: [37, -24, 27],
              elbow: [43, -33, 42],
              wrist: [40, -37, 53],
              thick: 5.5,
              hand: 'talons',
            }),
            heavyTail(
              [
                [26, -72, -26],
                [62, -82, -22],
                [90, -74, -10],
                [98, -58, -4],
              ],
              14,
              '#4fb588',
            ),
          ),
        detail: () =>
          join(
            mouth().inside,
            ball(
              [0, -48, 13],
              [38, 37, 37],
              ({ y }) => mix('#ffe39a', '#fff5cf', step(-0.2, 0.2, sin(y * 0.45))),
              28,
            ),
            // Placas das costas, à vista em volta da cabeça.
            ...[-2, -1, 0, 1, 2].map((index) =>
              spike(
                [index * 23, 74 - index * index * 6, -10],
                [index * 0.32, 1, -0.1],
                26 - abs(index) * 3,
                14,
                6,
                (along) => mix('#ff8f3d', '#ffd05c', along),
              ),
            ),
            ...nostrils(11, 22, 71, '#2c7a5a', [3, 3.4, 2.6]),
          ),
      };
    })(),
  },
  {
    name: 'cobra',
    hues: [0, 60, 150, -70],
    faces: [{ x: 0, y: 38, scale: 0.76 }],
    visage: { ...REPTILE_EYE, mouth: 'smile', mouthDrop: 4, mouthSize: 1.3, gap: 32, rise: 10 },
    clip: [34, 60],
    neck: null,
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
        // Língua bifurcada, que entra e sai do repouso o tempo todo.
        rig(
          made(
            'wax',
            join(
              tube(
                [
                  [0, 16, 58],
                  [0, 12, 72],
                  [0, 4, 82],
                ],
                2.6,
                '#d92b4a',
                8,
              ),
              ...both((side) =>
                tube(
                  [
                    [0, 4, 82],
                    [side * 4, -3, 86],
                    [side * 9, -8, 87],
                  ],
                  1.9,
                  '#d92b4a',
                  6,
                ),
              ),
            ),
          ),
          'fin',
          { at: [0, 16, 58], axis: [0.34, 0.2, 0], length: 30 },
        ),
        // Miolo da rosca e ponta do rabo.
        ball([0, -46, 0], [44, 44, 44], '#c9502a', 20),
        rig(
          join(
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
              ball(
                [93 - index, -38 + index * 9, 33 - index],
                [8 - index, 5, 8 - index],
                '#d9b06a',
                12,
              ),
            ),
          ),
          'buzz',
          { at: [66, -64, 36], axis: [0.05, 0, 0.14], length: 48 },
        ),
        ...nostrils(8, 32, 60, '#a8501c', [2.2, 2.8, 2]),
      ),
  },
];

/** Bico: a metade de cima passa por cima da de baixo, que abre para cantar. */
const beak = (
  [x, y, z]: Point,
  [width, height, length]: Point,
  paint: string,
  {
    /** Quanto a ponta desce, como a do papagaio. */
    hook = 0,
    under = paint,
  } = {},
): BufferGeometry => {
  const half = (up: number, thickness: number, long: number, color: string) =>
    made(
      'wax',
      blob(
        (point) => {
          const out = max(-0.4, point.z);
          const taper = 1 - 0.72 * max(0, point.z);
          const bend = max(0, out) ** 2 * hook;
          const side = point.y * up > 0 ? thickness : thickness * 0.24;
          return [x + point.x * width * taper, y + point.y * side * taper - bend, z + out * long];
        },
        color,
        12,
      ),
    );
  return join(
    half(1, height, length, paint),
    rig(half(-1, height * 0.6, length * 0.74, under).translate(0, -1.4, 0), 'jaw', {
      at: [x, y, z - 6],
      axis: [0.16, 0, 0],
    }),
  );
};
const birdFeet = (y: number, x = 22) =>
  both((side) =>
    rig(
      made(
        'leather',
        join(
          ...[-1, 0, 1].map((toe) =>
            ball([side * x + toe * 8, y, 30 - abs(toe) * 4], [6, 5, 13], '#ff9a2e', 10),
          ),
        ),
      ),
      'leg',
      { at: [side * x, y + 6, 14], axis: [0.18, 0, 0], phase: side * 0.25 },
    ),
  );

/** Asa presa no ombro, já um pouco aberta, com três camadas de penas. */
const birdWing = (
  side: number,
  [x, y, z]: Point,
  [length, width]: [number, number],
  [shoulder, middle, tip]: [string, string, string],
  { spread: open = 0.62, flap = 0.5, thick = 9 } = {},
): BufferGeometry =>
  rig(
    join(
      ...[
        { paint: tip, reach: 1, wide: 0.74, back: -5 },
        { paint: middle, reach: 0.74, wide: 0.88, back: -1 },
        { paint: shoulder, reach: 0.46, wide: 0.8, back: 3 },
      ].map(({ paint, reach, wide, back }) =>
        blob(
          ({ x: a, y: b, z: c }) => {
            // Pontas das penas recortadas na borda de baixo.
            const down = (1 - b) / 2;
            const comb = 1 + 0.07 * sin(a * 9) * step(0.5, 1, down);
            return [
              a * width * wide * (1 - 0.3 * down),
              -down * length * reach * comb + 6,
              c * thick * (1 - 0.4 * down) + back,
            ];
          },
          paint,
          11,
        ),
      ),
    )
      .rotateY(side * 0.35)
      .rotateZ(side * open)
      .translate(side * x, y, z),
    'wing',
    { at: [side * x, y, z], axis: [0.1, 0, side * flap], length: length * 0.62 },
  );

const BIRDS: Character[] = [
  {
    name: 'pinguim',
    hues: [0, 200, -30],
    faces: [{ x: 0, y: 26, scale: 0.86 }],
    visage: { eyes: 'beady', mouth: 'none', gap: 24, rise: 12, size: 1.1, blush: true },
    clip: [40, 60],
    neck: null,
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
          rig(
            ball([0, 0, 0], [10, 42, 20], '#2f3f66', 20)
              .rotateZ(side * 0.5)
              .translate(side * 80, -18, 0),
            'wing',
            { at: [side * 60, 18, 0], axis: [0, 0, side * 0.42], length: 40 },
          ),
        ),
      ),
    detail: () =>
      join(
        beak([0, 22, 55], [12, 7, 24], '#ffa62e', { under: '#e8801c' }),
        ...birdFeet(-90),
        made(
          'fabric',
          torus(66, 9, '#e8323f')
            .rotateX(PI / 2)
            .scale(1, 1, 0.88)
            .translate(0, -10, 0),
        ),
        rig(
          made('fabric', ball([26, -32, 58], [10, 24, 6], '#e8323f', 16).rotateZ(0.04)),
          'cloth',
          { at: [26, -12, 58], axis: [0.1, 0, 0.2], length: 42 },
        ),
      ),
  },
  {
    name: 'coruja',
    hues: [0, -14, 180],
    faces: [{ x: 0, y: 22, scale: 0.94 }],
    visage: {
      eyes: 'bird',
      mouth: 'none',
      colors: ['#ffc21c', '#ff9f1c'],
      ring: '#5f3f26',
      gap: 26,
      rise: 5,
      size: 1.3,
    },
    clip: [34, 60],
    neck: [0, -28],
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
          ear(
            spike([side * 40, 60, 0], [side * 0.5, 1, 0], 38, 17, 13, plain('#8a5f3c')),
            [side * 38, 56, 0],
            side,
            0.2,
          ),
        ),
      ),
    detail: () =>
      join(
        beak([0, 14, 57], [8, 9, 17], '#ffb52e', { hook: 9 }),
        ...both((side) =>
          birdWing(side, [58, 14, 2], [72, 30], ['#8a5f3c', '#a87a4e', '#5f3f26'], {
            spread: 0.42,
            flap: 0.4,
          }),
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
    visage: { eyes: 'beady', mouth: 'none', gap: 27, rise: 13, size: 1.1, blush: true },
    clip: [42, 50],
    neck: null,
    skin: { ...FUR, surface: 'plush' },
    trim: 'plush',
    clean: true,
    body: () =>
      join(
        ball([0, 2, 0], [76, 72, 68], shaded('#f5b81c', '#ffe04d', '#fff08a'), 34),
        ...both((side) =>
          rig(
            ball([0, 0, 0], [13, 28, 22], '#ffd02e', 18)
              .rotateZ(side * 0.8)
              .translate(side * 84, -4, 0),
            'buzz',
            { at: [side * 66, 12, 0], axis: [0, 0, side * 0.32] },
          ),
        ),
        ...[-1, 0, 1].map((index) =>
          ear(
            ball([0, 0, 0], [6, 17, 6], '#ffe04d', 12)
              .rotateZ(index * -0.55)
              .translate(index * 9, 82, 0),
            [index * 5, 70, 0],
            index,
            0.25,
            28,
          ),
        ),
      ),
    detail: () =>
      join(
        beak([0, 6, 63], [13, 8, 20], '#ff9a2e', { under: '#f07f1c' }),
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
    faces: [{ x: 0, y: 44, scale: 0.8 }],
    visage: {
      eyes: 'bird',
      mouth: 'none',
      colors: ['#2f8fe0', '#2fb8a8'],
      ring: '#ff9a2e',
      gap: 34,
      rise: 12,
      size: 0.95,
    },
    clip: [38, 70],
    neck: [0, -24, 0.76],
    skin: FEATHERS,
    trim: 'feather',
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => {
          const slim = 1 - 0.14 * step(0, 0.9, y);
          return [x * 62 * slim, y * 84 + 4, z * 54 * slim];
        },
        ({ x, y, z }) => {
          const bib = hypot(x / 52, (y - 26) / 44);
          return z > 0
            ? mix(y > -2 ? '#fffdf6' : '#ffd84d', '#26283a', step(0.92, 1.02, bib))
            : new Color('#26283a');
        },
        35,
      ),
    detail: () => {
      /** Bicão que sai do meio do rosto, avança para a frente e desce na ponta. */
      const half = (up: number) =>
        made(
          'wax',
          blob(
            ({ x, y, z }) => {
              const along = (z + 1) / 2;
              const slim = 1 - 0.5 * along ** 2.2;
              const thick = (y * up > 0 ? (up > 0 ? 21 : 9) : 2) * slim;
              return [
                x * 18 * slim,
                34 + y * thick - along ** 2 * 30,
                34 + along * (up > 0 ? 72 : 64),
              ];
            },
            ({ y }, { z, y: height }) => {
              const along = (z + 1) / 2;
              if (along > 0.86) return new Color('#2b2430');
              if (along < 0.2) return new Color('#3a3440');
              return up < 0
                ? new Color('#ff7a1f')
                : mix('#ff8a1f', '#ffd93a', step(-0.1, 0.5, height + (y - 34) * 0.004));
            },
            17,
          ),
        );
      return join(
        half(1),
        rig(half(-1), 'jaw', { at: [0, 34, 40], axis: [0.1, 0, 0] }),
        ...both((side) =>
          birdWing(side, [50, 6, 0], [70, 27], ['#33364d', '#26283a', '#1b1d2c'], { flap: 0.55 }),
        ),
        ...both((side) => ball([side * 8, -78, -18], [8, 24, 5], '#e8323f', 14)),
        ...birdFeet(-77, 18),
      );
    },
  },
  {
    name: 'arara',
    hues: [0, 200, 90],
    faces: [{ x: 0, y: 40, scale: 0.78 }],
    visage: {
      eyes: 'bird',
      mouth: 'none',
      colors: ['#ffd23f', '#e8f0c8'],
      ring: '#ffffff',
      gap: 30,
      rise: 7,
      size: 0.86,
    },
    clip: [32, 70],
    neck: [0, -20, 0.72],
    skin: FEATHERS,
    trim: 'feather',
    clean: true,
    body: () =>
      blob(
        ({ x, y, z }) => {
          const slim = 1 - 0.34 * step(0.1, -1, y);
          return [x * 62 * slim, y * 80 + 14, z * 56 * slim];
        },
        ({ x, y, z }) => {
          // Pele branca do rosto, com as linhas de penas de cada arara.
          const mask = hypot((abs(x) - 26) / 23, (y - 41) / 25);
          const lines = y < 38 && abs(x) > 14 ? step(0.72, 0.9, sin(y * 1.05)) * 0.7 : 0;
          return mix('#fff6ec', '#ee2f3a', z > 0 ? max(lines, step(0.9, 1.04, mask)) : 1);
        },
        38,
      ),
    detail: () =>
      join(
        beak([0, 38, 50], [15, 17, 30], '#f5ead8', { hook: 26, under: '#3a3440' }),
        ...both((side) =>
          birdWing(side, [50, 18, -4], [86, 31], ['#ee2f3a', '#ffd23f', '#2f7fe0'], {
            spread: 0.72,
            flap: 0.6,
          }),
        ),
        // Cauda comprida.
        ...['#2f7fe0', '#ee2f3a', '#2f7fe0'].map((color, index) =>
          rig(
            ball([(index - 1) * 11, -72, -14 - abs(index - 1) * 4], [8, 30, 6], color, 16),
            'cloth',
            { at: [(index - 1) * 6, -46, -14], axis: [0.1, 0, 0.12], length: 56, phase: index / 9 },
          ),
        ),
        ...birdFeet(-58, 18),
      ),
  },
];

/** Asa transparente não combina com malha opaca: clarinha e fina resolve. */
const wing = (side: number, y: number, size: Point, turn: number) =>
  rig(
    ball([0, 0, 0], size, '#e6f6ff', 18)
      .rotateZ(side * turn)
      .translate(side * 54, y, -26),
    'buzz',
    { at: [side * 24, y - 6, -26], axis: [0, side * 0.55, side * 0.24] },
  );
const antennae = (x: number, y: number, z: number) =>
  both((side) =>
    rig(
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
      'antenna',
      { at: [side * x, y, z], axis: [0.24, 0, 0.22], phase: side * 0.12, length: 34 },
    ),
  );

const TINY: Character[] = [
  {
    name: 'abelha',
    hues: [0, -12],
    faces: [{ x: 0, y: 12, scale: 0.9 }],
    visage: { eyes: 'beady', mouth: 'smile', gap: 30, rise: 6, size: 1.35, blush: true },
    clip: [40, 44],
    neck: [0, -36, 0.8],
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
        // Seis patinhas penduradas.
        ...both((side) =>
          join(
            ...[0, 1, 2].map((index) =>
              rig(
                tube(
                  [
                    [side * (16 + index * 14), -58 + index * 5, 40 - index * 12],
                    [side * (20 + index * 17), -76 + index * 5, 48 - index * 13],
                  ],
                  3.4,
                  '#3a2a24',
                  5,
                ),
                'leg',
                {
                  at: [side * (16 + index * 14), -58 + index * 5, 40 - index * 12],
                  axis: [0.3, 0, 0.2],
                  phase: index * 0.3 + (side > 0 ? 0.5 : 0),
                },
              ),
            ),
          ),
        ),
      ),
  },
  {
    name: 'joaninha',
    hues: [0, 40, 200],
    faces: [{ x: 0, y: 34, scale: 0.72 }],
    visage: { eyes: 'beady', mouth: 'smile', gap: 28, rise: 7, size: 1.35, blush: true },
    clip: [34, 56],
    neck: [0, -8, 0.7],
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
              rig(
                ball([side * (78 - index * 15), -46 - index * 17, 10], [12, 7, 9], DARK, 12),
                'leg',
                {
                  at: [side * (64 - index * 14), -42 - index * 18, 6],
                  axis: [0, side * 0.2, side * 0.3],
                  phase: (index % 2) * 0.5 + (side > 0 ? 0.25 : 0),
                },
              ),
            ),
          ),
        ),
      ),
  },
  {
    name: 'caracol',
    hues: [0, 60, 150, -60],
    faces: [{ x: -40, y: 25, scale: 0.6 }],
    // Olhos nas pontas das hastes.
    visage: { eyes: 'beady', mouth: 'smile', gap: 40, rise: 44, mouthDrop: 36, blush: false },
    clip: [-40, 26],
    neck: null,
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
              [-40 + side * 24, 48, 12],
            ],
            4.5,
            '#ffd9a0',
            5,
          ),
        ),
        ...both((side) => ball([-40 + side * 24, 52, 12], 11, '#ffd9a0', 16)),
      ),
    detail: () =>
      // A concha rola nas costas dele.
      whirled(
        rig(
          join(
            // Concha: a espiral fica pintada nos dois lados, e ela balança nas costas.
            blob(
              ({ x, y, z }) => [x * 58 + 34, y * 58 + 6, z * 36 - 6],
              ({ x, y }) => {
                const dx = x - 34,
                  dy = y - 6;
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
          'sway',
          { at: [30, -50, -6], axis: [0.05, 0, 0.1] },
        ),
        [34, 6, -6],
        [0, 0, -1],
      ),
  },
];

/** Bichos da terra, do mar e do ar. */
export const ANIMALS: Character[] = [...MAMMALS, ...SEA, ...REPTILES, ...BIRDS, ...TINY];
