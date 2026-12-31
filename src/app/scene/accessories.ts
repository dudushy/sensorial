import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Path,
  SRGBColorSpace,
  Shape,
  TorusGeometry,
} from '../engine';
import { Random } from '../show/random';
import {
  Paint,
  Point,
  ball,
  box,
  disc,
  finish,
  join,
  lathe,
  lod,
  mix,
  slab,
  spike,
  step,
  tube,
} from './geometry';
import type { Skin } from './skin';
import { bakeOcclusion, occlusionDirections } from './occlusion';
import { PackedGeometry, pack, unpack } from './packing';

const { PI, abs, cos, sin } = Math;

/** Cor de partida; cada personagem gira o matiz para a cor do próprio enfeite. */
const BASE = '#ff3d6e';
const BASE_HUE = 345;
const LIGHT = '#ff9db5';

export function starShape(radius: number): Shape {
  const shape = new Shape();
  for (let point = 0; point < 10; point++) {
    const angle = Math.PI / 2 + (point * Math.PI) / 5;
    const reach = point % 2 ? radius * 0.52 : radius;
    const x = Math.cos(angle) * reach,
      y = Math.sin(angle) * reach;
    if (point) shape.lineTo(x, y);
    else shape.moveTo(x, y);
  }
  shape.closePath();
  return shape;
}

export function heartShape(size: number): Shape {
  const shape = new Shape();
  shape.moveTo(0, -size);
  shape.bezierCurveTo(-size * 1.7, size * 0.2, -size * 0.9, size * 1.25, 0, size * 0.5);
  shape.bezierCurveTo(size * 0.9, size * 1.25, size * 1.7, size * 0.2, 0, -size);
  return shape;
}

/** Contorno de lente em volta do olho, na medida do olho grande. */
type Outline = (angle: number, side: number) => [x: number, y: number];

/** Óculos: duas armações que acompanham o contorno, e a ponte. */
function eyewear(outline: Outline): BufferGeometry {
  const lens = (side: number) => {
    // Um anel deformado: fechado em qualquer contorno, até nas pontas do coração.
    const geometry = new TorusGeometry(1, 0.1, lod(10, 6), lod(60, 30));
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    for (let index = 0; index < position.count; index++) {
      const around = uv.getY(index) * PI * 2;
      const [x, y] = outline((uv.getX(index) % 1) * PI * 2, side);
      const grow = 1.04 + 0.11 * cos(around);
      position.setXYZ(index, x * grow, y * grow, 3.6 * sin(around));
    }
    geometry.computeVertexNormals();
    return finish(geometry.translate(side * 29, 0, 6), BASE);
  };
  return join(lens(-1), lens(1), bridge());
}

const bridge = () =>
  tube(
    [
      [-7, 2, 7],
      [0, 5, 8],
      [7, 2, 7],
    ],
    3.4,
    BASE,
  );

const ring = (x: number) => finish(new TorusGeometry(23, 3.6, 10, 36).translate(x, 0, 6), BASE);

/** Copa arredondada de boné e gorro, da borda até o topo. */
const dome = (radius: number, height: number, paint: Paint, base = 0): BufferGeometry =>
  lathe(
    Array.from({ length: 8 }, (_, index): [number, number] => {
      const angle = (index / 7) * (PI / 2);
      return [radius * cos(angle), base + height * sin(angle)];
    }),
    paint,
    { smooth: false },
  );

const GOLD = '#ffc93c';

/** Chapéus: a boca fica em y = 0, com uns 27 de raio, e a frente para +z. */
const HATS = {
  partyHat: () =>
    join(
      spike([0, -3, 0], [0, 1, 0], 58, 26, 26, (along) =>
        mix(BASE, LIGHT, Math.round(along * 5) % 2),
      ),
      ball([0, 56, 0], 8, '#ffffff'),
    ),
  topHat: () =>
    lathe(
      [
        [0, -2],
        [39, -2],
        [41, 1],
        [27, 4],
        [26, 5],
        [26, 15],
        [26, 16],
        [30, 49],
        [28, 51],
        [0, 51],
      ],
      ({ y }) => new Color(y > 4.5 && y < 15.5 ? '#ffd9e2' : '#a3264b'),
      { smooth: false },
    ),
  cap: () =>
    join(
      dome(29, 27, ({ x, z }) => mix(BASE, LIGHT, step(-0.1, 0.1, sin(Math.atan2(x, z) * 3)))),
      ball([0, 5, 32], [24, 3.5, 22], '#c4184a').rotateX(0.12),
      ball([0, 27, 0], [5, 3, 5], '#ffffff', 10),
    ),
  beanie: () =>
    join(
      lathe(
        [
          [29, -2],
          [33, 1],
          [33, 10],
          [29, 13],
        ],
        '#ffffff',
      ),
      dome(29, 28, ({ y }) => mix(BASE, LIGHT, step(-0.2, 0.2, sin(y * 0.55))), 10),
      ball([0, 43, 0], 10, '#ffffff'),
    ),
  chefHat: () =>
    join(
      lathe(
        [
          [25, -2],
          [25, 20],
        ],
        '#f4f1ea',
      ),
      ...Array.from({ length: 6 }, (_, index) => {
        const angle = (index / 6) * PI * 2;
        return ball([cos(angle) * 17, 30, sin(angle) * 17], 16, '#ffffff', 12);
      }),
      ball([0, 38, 0], 17, '#ffffff', 12),
    ),
  crown: () =>
    join(
      lathe(
        [
          [27, -2],
          [27, 15],
          [24, 15],
          [24, 8],
          [0, 8],
        ],
        GOLD,
        { smooth: false },
      ),
      ...Array.from({ length: 6 }, (_, index) => {
        const angle = ((index + 0.5) / 6) * PI * 2;
        const x = sin(angle) * 25.5,
          z = cos(angle) * 25.5;
        return join(
          spike([x, 10, z], [0, 1, 0], 22, 9, 9, () => new Color(GOLD)),
          ball([x, 33, z], 4, '#ffffff', 10),
          ball([x * 1.06, 7, z * 1.06], 4, index % 2 ? '#ff3d6e' : '#3fa9ff', 10),
        );
      }),
    ),
  strawHat: () =>
    lathe(
      [
        [0, -2],
        [47, -3],
        [48, 0],
        [29, 3],
        [28, 4],
        [27.5, 12],
        [27, 13],
        [23, 24],
        [12, 29],
        [0, 30],
      ],
      ({ y }) => new Color(y > 3.5 && y < 12.5 ? '#e0355e' : '#f0cf7a'),
      { smooth: false },
    ),
  wizardHat: () =>
    join(
      lathe(
        [
          [0, -2],
          [42, -2],
          [43, 1],
          [26, 3],
        ],
        '#c4184a',
        { smooth: false },
      ),
      spike([0, 1, 0], [-0.12, 1, 0], 70, 27, 27, (along) => mix('#c4184a', LIGHT, along)),
      ...(
        [
          [0, 16, 21],
          [-12, 30, 11],
          [7, 36, 11],
        ] as Point[]
      ).map(([x, y, z], index) =>
        slab(starShape(6 - index), 3, '#ffffff', 0.8)
          .rotateX(-0.35)
          .translate(x, y, z),
      ),
    ),
  propellerHat: () =>
    join(
      dome(28, 26, ({ x, z }) =>
        sin(Math.atan2(x, z) * 4) > 0 ? new Color(BASE) : new Color(GOLD),
      ),
      ball([0, 31, 0], [3, 7, 3], '#ffffff', 10),
      ...[-1, 1].map((side) => ball([side * 16, 38, 0], [16, 2.5, 6], '#3fa9ff', 12)),
      ball([0, 39, 0], 4.5, '#ffffff', 10),
    ),
  flowerCrown: () =>
    join(
      // Ramo que segura as flores.
      tube(
        Array.from({ length: 33 }, (_, index): Point => {
          const angle = (index / 32) * PI * 2;
          return [sin(angle) * 29, 4, cos(angle) * 29];
        }),
        2.4,
        '#6fbf5a',
        48,
      ),
      ...Array.from({ length: 8 }, (_, index) => {
        const angle = (index / 8) * PI * 2;
        const color = [LIGHT, '#ffffff', GOLD][index % 3];
        const petals = Array.from({ length: 5 }, (_, petal) => {
          const turn = (petal / 5) * PI * 2;
          return ball([cos(turn) * 6, sin(turn) * 6, 0], [5, 5, 3], color, 8);
        });
        return join(...petals, ball([0, 0, 2.5], 4, index % 3 === 2 ? BASE : GOLD, 8))
          .rotateY(angle)
          .translate(sin(angle) * 29, 5, cos(angle) * 29);
      }),
    ),
};

/** Óculos, centrados entre os olhos. */
const EYEWEAR = {
  roundGlasses: () => join(ring(-29), ring(29), bridge()),
  squareGlasses: () =>
    eyewear((angle) => {
      const x = cos(angle),
        y = sin(angle);
      const reach = (abs(x) ** 5 + abs(y) ** 5) ** (-1 / 5);
      return [x * reach * 21, y * reach * 20];
    }),
  heartGlasses: () =>
    eyewear((angle) => [
      -25 * sin(angle) ** 3,
      1.75 * (13 * cos(angle) - 5 * cos(2 * angle) - 2 * cos(3 * angle) - cos(4 * angle)) + 1,
    ]),
  starGlasses: () =>
    eyewear((angle) => {
      const reach = 25 + 5 * cos(5 * (angle - PI / 2));
      return [cos(angle) * reach, sin(angle) * reach];
    }),
  catGlasses: () =>
    eyewear((angle, side) => {
      // Ponta para cima do lado de fora.
      const flare = 9 * Math.max(0, cos(angle - (side > 0 ? 0.7 : PI - 0.7))) ** 6;
      return [cos(angle) * 22 + side * flare, sin(angle) * 20 + flare];
    }),
  monocle: () =>
    join(
      ring(29),
      tube(
        [
          [51, -4, 6],
          [56, -24, 4],
          [50, -44, 2],
        ],
        1.8,
        BASE,
      ),
    ),
};

/** Enfeites presos do lado, com a base na origem e a frente para +z. */
const CLIPS = {
  bow: () =>
    join(
      ...[-1, 1].map((side) =>
        ball([side * 18, 0, 4], [18, 15, 8], ({ x }) => mix(BASE, LIGHT, Math.abs(x) / 40)),
      ),
      ball([0, 0, 7], [8, 9, 8], LIGHT),
    ),
  flower: () =>
    join(
      ...Array.from({ length: 5 }, (_, petal) => {
        const angle = (petal / 5) * Math.PI * 2 + Math.PI / 2;
        return ball([Math.cos(angle) * 14, Math.sin(angle) * 14, 4], [11, 11, 6], LIGHT);
      }),
      ball([0, 0, 8], [9, 9, 6], '#ffffff'),
    ),
  star: () => slab(starShape(25), 14, BASE, 4).translate(0, 0, 6),
  heart: () => slab(heartShape(19), 16, BASE, 6).translate(0, 0, 6),
  butterfly: () =>
    join(
      ...[-1, 1].flatMap((side) => [
        ball([side * 14, 8, 5], [13, 12, 3], BASE).rotateY(side * -0.25),
        ball([side * 11, -10, 5], [9, 9, 3], LIGHT).rotateY(side * -0.25),
      ]),
      ball([0, 0, 6], [3.5, 15, 4], '#ffffff', 10),
    ),
};

/** O que vai abaixo do rosto. */
const NECKWEAR = {
  bowTie: () =>
    join(
      ...[-1, 1].map((side) =>
        ball([side * 14, 0, 3], [13, 10, 6], ({ x }) => mix(BASE, LIGHT, abs(x) / 32)),
      ),
      ball([0, 0, 6], [5, 6, 5], LIGHT),
    ),
  necktie: () => {
    const shape = new Shape();
    shape.moveTo(-5, 0);
    shape.lineTo(-10, -30);
    shape.lineTo(0, -40);
    shape.lineTo(10, -30);
    shape.lineTo(5, 0);
    shape.closePath();
    return join(
      slab(
        shape,
        7,
        ({ x, y }) => (sin((x + y) * 0.55) > 0.3 ? new Color(LIGHT) : new Color(BASE)),
        2,
      ).translate(0, -2, 3),
      ball([0, 1, 4], [8, 6, 5], BASE),
    );
  },
  medal: () =>
    join(
      ...[-1, 1].map((side) =>
        box([8, 24, 4], side > 0 ? '#3fa9ff' : '#ff3d6e', 1)
          .rotateZ(side * -0.35)
          .translate(side * 5, -2, 2),
      ),
      disc(13, 7, GOLD, 2).translate(0, -22, 4),
      slab(starShape(7), 4, '#fff3bf', 1).translate(0, -22, 8),
    ),
};

const WARDROBE = { hat: HATS, eyes: EYEWEAR, clip: CLIPS, neck: NECKWEAR };

/** Lugar do corpo que recebe um acessório. Cada um é sorteado à parte. */
export type Slot = keyof typeof WARDROBE;
export type Accessory =
  keyof typeof HATS | keyof typeof EYEWEAR | keyof typeof CLIPS | keyof typeof NECKWEAR;

const kinds = <T extends object>(items: T) => Object.keys(items) as Accessory[];
export const ACCESSORIES: Record<Slot, Accessory[]> = {
  hat: kinds(HATS),
  eyes: kinds(EYEWEAR),
  clip: kinds(CLIPS),
  neck: kinds(NECKWEAR),
};

export interface Piece {
  kind: Accessory;
  /** Giro de matiz, em graus. */
  hue: number;
}
export type Outfit = Partial<Record<Slot, Piece>>;

/**
 * Distância, na roda de cores, entre o personagem e o que ele veste: vizinhas, em triângulo ou
 * opostas. A mesma cor sumiria no corpo, e qualquer outra briga com ela.
 */
const HARMONIES = [35, -35, 120, -120, 150, -150, 180];

/**
 * Combinação de acessórios: de nada a tudo ao mesmo tempo. A paleta é uma só por personagem, e
 * sai da cor dele. Em quem é branco, cinza ou preto (`null`), qualquer cor combina.
 */
export function createOutfit(random: Random, hue: number | null): Outfit {
  const outfit: Outfit = {};
  const main = hue === null ? random.range(0, 360) : hue + random.pick(HARMONIES);
  const wear = (slot: Slot, chance: number) => {
    if (!random.chance(chance)) return;
    const target = main + random.range(-9, 9);
    outfit[slot] = {
      kind: random.pick(ACCESSORIES[slot]),
      hue: (((target - BASE_HUE) % 360) + 360) % 360,
    };
  };
  wear('hat', 0.42);
  wear('eyes', 0.36);
  // Com chapéu, a cabeça já está cheia.
  wear('clip', outfit.hat ? 0.1 : 0.35);
  wear('neck', 0.24);
  return outfit;
}

const BUILDERS = { ...HATS, ...EYEWEAR, ...CLIPS, ...NECKWEAR } as Record<
  Accessory,
  () => BufferGeometry
>;

const METALS: Accessory[] = ['crown', 'medal'];
const CLOTHES: Accessory[] = [...ACCESSORIES.hat, 'bow', 'bowTie', 'necktie'];

/** Material de cada acessório: ouro, tecido ou plástico. */
export function accessorySkin(kind: Accessory): Skin {
  if (METALS.includes(kind)) return { surface: 'metal', roughness: 0.32 };
  return { surface: CLOTHES.includes(kind) ? 'fabric' : 'plastic', roughness: 0.32 };
}

/** Ouro e palha têm cor própria: só o resto da peça muda de matiz. */
function keepGold(geometry: BufferGeometry): void {
  const colors = geometry.getAttribute('color');
  const steady = new Float32Array(colors.count);
  const color = new Color();
  const hsl = { h: 0, s: 0, l: 0 };
  for (let index = 0; index < colors.count; index++) {
    const { h } = color.fromBufferAttribute(colors, index).getHSL(hsl, SRGBColorSpace);
    if (h > 0.09 && h < 0.16) steady[index] = 1;
  }
  geometry.setAttribute('steady', new BufferAttribute(steady, 1));
}

/** Metade da largura de uma armação comum. */
const TEMPLE = 49;

/** Curva a armação em volta do rosto e põe as hastes. */
function wrapped(kind: Accessory, wrap: number): BufferGeometry {
  const front = BUILDERS[kind]();
  const position = front.getAttribute('position');
  for (let index = 0; index < position.count; index++) {
    const along = Math.min(1.2, abs(position.getX(index)) / TEMPLE);
    position.setZ(index, position.getZ(index) - wrap * along * along);
  }
  if (kind === 'monocle') return front;
  // As hastes nascem na ponta da armação, seja redonda ou de estrela.
  let edge = 0,
    depth = 0;
  for (let index = 0; index < position.count; index++) {
    if (abs(position.getY(index) - 4) > 5 || position.getX(index) <= edge) continue;
    [edge, depth] = [position.getX(index), position.getZ(index)];
  }
  const temples = [-1, 1].map((side) =>
    tube(
      [
        [side * (edge - 1.5), 4, depth],
        [side * (edge + 1), 4, depth - 18],
        [side * (edge - 5), 0, depth - 46],
      ],
      2.2,
      BASE,
      8,
    ),
  );
  return join(front, ...temples);
}

const cache = new Map<string, BufferGeometry>();

export function clearAccessories(): void {
  for (const geometry of cache.values()) geometry.dispose();
  cache.clear();
}

/** `wrap` é a curva dos óculos: quanto as pontas da armação vão para trás. */
/** Curvas em que a armação dos óculos existe. */
export const WRAPS = [0, 6, 12, 18, 24];

/** Todas as peças que alguém pode usar, para ficarem prontas antes de a primeira aparecer. */
export const accessoryKeys = (): string[] =>
  (Object.keys(BUILDERS) as Accessory[]).flatMap((accessory) =>
    (accessory in EYEWEAR ? WRAPS : [0]).map((wrap) => `${accessory} ${wrap}`),
  );

/** A peça pronta, embalada para ir de um ajudante para a página. */
export function packAccessory(key: string, buffers: ArrayBuffer[]): PackedGeometry {
  const [accessory, wrap] = key.split(' ');
  return pack(accessoryGeometry(accessory as Accessory, Number(wrap)), buffers);
}

/** Guarda a peça que um ajudante montou, se a página ainda não tiver feito a dela. */
export function adoptAccessory(key: string, packed: PackedGeometry): void {
  if (!cache.has(key)) cache.set(key, unpack(packed));
}

export function accessoryGeometry(accessory: Accessory, wrap = 0): BufferGeometry {
  const key = `${accessory} ${wrap}`;
  let geometry = cache.get(key);
  if (!geometry) {
    geometry = accessory in EYEWEAR ? wrapped(accessory, wrap) : BUILDERS[accessory]();
    cache.set(key, geometry);
    keepGold(geometry);
    bakeOcclusion([geometry], occlusionDirections() / 2);
  }
  return geometry;
}
