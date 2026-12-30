/**
 * Desenho das frutas. Todas cabem em um círculo de raio 100 centrado na origem,
 * que é também o eixo da cambalhota.
 */
type Context = CanvasRenderingContext2D;

export interface Face {
  x: number;
  y: number;
  scale: number;
}

export const MOUTHS = ['laugh', 'smile', 'cat', 'tongue', 'tiny'] as const;

export interface FaceStyle {
  /** Cor da íris. */
  iris: string;
  eyeScale: number;
  eyeGap: number;
  mouth: (typeof MOUTHS)[number];
  mouthScale: number;
  lashes: number;
  freckles: boolean;
}

export const ACCESSORIES = ['bow', 'flower', 'star', 'heart', 'partyHat', 'glasses'] as const;
export type Accessory = (typeof ACCESSORIES)[number];

export interface Fruit {
  name: string;
  /** Variações de cor da espécie, em graus de matiz (maçã vermelha, verde, amarela). */
  hues: number[];
  /** Onde prender o enfeite, quando o lugar padrão não serve. */
  clip?: [number, number];
  faces: Face[];
  paint(context: Context, vary: (tone: Tone) => Tone): void;
}

interface Tone {
  light: string;
  base: string;
  shade: string;
  outline: string;
}

const LEAF: Tone = { light: '#a8f06a', base: '#4fc83d', shade: '#1f9a3c', outline: '#0f6b32' };
const STEM = '#a8683a';

function gradient(context: Context, tone: Tone, x: number, y: number, radius: number) {
  const fill = context.createRadialGradient(
    x - radius * 0.35,
    y - radius * 0.4,
    radius * 0.1,
    x,
    y,
    radius * 1.15,
  );
  fill.addColorStop(0, tone.light);
  fill.addColorStop(0.5, tone.base);
  fill.addColorStop(1, tone.shade);
  return fill;
}

function shape(context: Context, path: string | Path2D, tone: Tone, x = 0, y = 0, radius = 90) {
  const outline = typeof path === 'string' ? new Path2D(path) : path;
  context.fillStyle = gradient(context, tone, x, y, radius);
  context.fill(outline);
  context.strokeStyle = tone.outline;
  context.lineWidth = 5;
  context.lineJoin = 'round';
  context.stroke(outline);
}

function ellipsePath(x: number, y: number, radiusX: number, radiusY = radiusX, rotation = 0) {
  const path = new Path2D();
  path.ellipse(x, y, radiusX, radiusY, rotation, 0, Math.PI * 2);
  return path;
}

function shine(context: Context, x: number, y: number, radiusX: number, radiusY: number) {
  context.fillStyle = 'rgba(255, 255, 255, 0.6)';
  context.fill(ellipsePath(x, y, radiusX, radiusY, -0.7));
}

function line(context: Context, path: string, color: string, width: number) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineCap = 'round';
  context.stroke(new Path2D(path));
}

function leaf(context: Context, x: number, y: number, angle: number, length: number) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  const half = length * 0.34;
  shape(
    context,
    `M0 0 C${length * 0.25} ${-half} ${length * 0.75} ${-half} ${length} 0 C${length * 0.75} ${half} ${length * 0.25} ${half} 0 0 Z`,
    LEAF,
    length / 2,
    0,
    length * 0.6,
  );
  line(context, `M${length * 0.18} 0 L${length * 0.75} 0`, LEAF.outline, 2.5);
  context.restore();
}

function drop(context: Context, x: number, y: number, angle: number, color: string, scale = 1) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.scale(scale, scale);
  context.fillStyle = color;
  context.fill(new Path2D('M0 -7 C5 -1 5 6 0 6 C-5 6 -5 -1 0 -7 Z'));
  context.restore();
}

/** Gira o matiz e ajusta a luz de uma cor `#rrggbb`. */
function shiftColor(hex: string, hueShift: number, lightShift: number): string {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const light = (max + min) / 2;
  const range = max - min;
  let hue = 0;
  if (range) {
    if (max === red) hue = ((green - blue) / range) % 6;
    else if (max === green) hue = (blue - red) / range + 2;
    else hue = (red - green) / range + 4;
  }
  const saturation = range ? range / (1 - Math.abs(2 * light - 1)) : 0;
  return `hsl(${hue * 60 + hueShift} ${saturation * 100}% ${light * 100 + lightShift}%)`;
}

export function drawBody(context: Context, fruit: Fruit, hueShift: number, lightShift: number) {
  const vary = (tone: Tone): Tone => ({
    light: shiftColor(tone.light, hueShift, lightShift),
    base: shiftColor(tone.base, hueShift, lightShift),
    shade: shiftColor(tone.shade, hueShift, lightShift),
    outline: shiftColor(tone.outline, hueShift, 0),
  });
  fruit.paint(context, vary);
}

export const FRUITS: Fruit[] = [
  {
    name: 'morango',
    hues: [0],
    faces: [{ x: 0, y: 2, scale: 0.95 }],
    paint(context, vary) {
      shape(
        context,
        'M0 92 C-32 90 -84 26 -80 -20 C-77 -60 -30 -68 0 -54 C30 -68 77 -60 80 -20 C84 26 32 90 0 92 Z',
        vary({ light: '#ff8a8f', base: '#ff3b52', shade: '#d3123f', outline: '#94082f' }),
      );
      const seeds = [
        [-62, -22],
        [62, -22],
        [-30, -36],
        [30, -36],
        [-44, 44],
        [44, 44],
        [-22, 60],
        [22, 60],
        [0, 76],
        [0, 50],
      ];
      for (const [x, y] of seeds) drop(context, x, y, 0, '#ffe27a', 0.85);
      for (const angle of [-2.75, -2.15, -1.57, -1, -0.4]) leaf(context, 0, -56, angle, 40);
      leaf(context, 0, -60, 0.45, 44);
      leaf(context, 0, -60, Math.PI - 0.45, 44);
      shine(context, -56, -38, 7, 13);
    },
  },
  {
    name: 'laranja',
    hues: [0, -8],
    faces: [{ x: 0, y: 10, scale: 1.05 }],
    paint(context, vary) {
      shape(
        context,
        ellipsePath(0, 8, 82),
        vary({
          light: '#ffd06b',
          base: '#ff9d1f',
          shade: '#f27405',
          outline: '#b34a00',
        }),
      );
      context.fillStyle = 'rgba(179, 74, 0, 0.35)';
      for (const [x, y] of [
        [-26, -44],
        [32, -40],
        [58, 44],
        [-50, 54],
        [8, 74],
        [38, 66],
        [-20, 72],
      ]) {
        context.fill(ellipsePath(x, y, 2.6));
      }
      line(context, 'M0 -70 L2 -84', STEM, 9);
      leaf(context, 3, -76, -0.35, 52);
      shine(context, -48, -36, 9, 17);
    },
  },
  {
    name: 'banana',
    hues: [0],
    clip: [-22, -62],
    faces: [{ x: -16, y: 22, scale: 0.78 }],
    paint(context, vary) {
      shape(
        context,
        'M-34 -84 C-28 -92 -12 -90 -10 -80 C-6 -44 22 -4 76 12 C88 16 92 32 82 40 C44 78 -34 84 -62 34 C-80 0 -66 -50 -34 -84 Z',
        vary({ light: '#fff3a1', base: '#ffdc3d', shade: '#f7b500', outline: '#b07a00' }),
      );
      line(context, 'M-22 -86 L-20 -96', '#8a6a1f', 14);
      line(context, 'M81 24 L84 29', '#8a6a1f', 13);
      line(context, 'M-46 54 C-20 74 26 68 58 44', 'rgba(176, 122, 0, 0.45)', 4);
      shine(context, -48, -34, 6, 16);
    },
  },
  {
    name: 'melancia',
    hues: [0, 12],
    clip: [62, -46],
    faces: [{ x: 0, y: -8, scale: 0.92 }],
    paint(context, vary) {
      const slice = (radius: number, top: number) =>
        `M${-radius} ${top} A${radius} ${radius} 0 0 0 ${radius} ${top} Z`;
      shape(
        context,
        slice(94, -44),
        vary({
          light: '#7be36a',
          base: '#2fb84c',
          shade: '#128a3c',
          outline: '#0b5f2c',
        }),
      );
      context.fillStyle = '#f2ffd9';
      context.fill(new Path2D(slice(81, -42)));
      context.fillStyle = gradient(
        context,
        vary({ light: '#ff9a9f', base: '#ff5468', shade: '#f0304f', outline: '#94082f' }),
        0,
        -10,
        74,
      );
      context.fill(new Path2D(slice(73, -42)));
      for (const [x, y, angle] of [
        [-56, -30, 0.5],
        [56, -30, -0.5],
        [-22, -32, 0.2],
        [22, -32, -0.2],
        [-30, 16, 0.4],
        [30, 16, -0.4],
      ]) {
        drop(context, x, y, angle, '#4a1024', 0.8);
      }
      shine(context, -80, -20, 3.5, 10);
    },
  },
  {
    name: 'uva',
    hues: [0, 0, -175],
    clip: [46, -44],
    faces: [{ x: 0, y: -6, scale: 0.95 }],
    paint(context, vary) {
      line(context, 'M0 -58 C0 -74 4 -84 12 -92', STEM, 9);
      const grape = vary({
        light: '#dba6ff',
        base: '#a155f0',
        shade: '#6f2bc9',
        outline: '#471590',
      });
      const rows: [number, number[]][] = [
        [76, [0]],
        [44, [-26, 26]],
        [-38, [-54, -18, 18, 54]],
        [6, [-52, 52, 0]],
      ];
      for (const [y, columns] of rows) {
        for (const x of columns) {
          const radius = x === 0 && y === 6 ? 34 : 28;
          shape(context, ellipsePath(x, y, radius), grape, x, y, radius);
          shine(context, x - radius * 0.42, y - radius * 0.5, 3.5, 6);
        }
      }
      // Bago da frente, liso, para o rosto ficar legível.
      shape(context, ellipsePath(0, 0, 58, 48), grape, 0, 0, 56);
      shine(context, -34, -28, 5, 10);
      leaf(context, 4, -64, -0.25, 50);
      leaf(context, -2, -64, Math.PI + 0.3, 46);
    },
  },
  {
    name: 'abacaxi',
    hues: [0],
    clip: [40, -14],
    faces: [{ x: 0, y: 30, scale: 0.9 }],
    paint(context, vary) {
      for (const [angle, length] of [
        [-2.6, 46],
        [-0.54, 46],
        [-2.2, 58],
        [-0.94, 58],
        [-1.85, 66],
        [-1.29, 66],
        [-1.57, 68],
      ]) {
        leaf(context, 0, -30, angle, length);
      }
      const body = ellipsePath(0, 32, 60, 64);
      shape(
        context,
        body,
        vary({ light: '#ffe98a', base: '#ffc42e', shade: '#ee9410', outline: '#a55e00' }),
        0,
        32,
        66,
      );
      context.save();
      context.clip(body);
      for (let offset = -160; offset <= 160; offset += 27) {
        line(
          context,
          `M${offset - 70} -40 L${offset + 70} 104 M${offset + 70} -40 L${offset - 70} 104`,
          'rgba(165, 94, 0, 0.28)',
          3,
        );
      }
      context.restore();
      shine(context, -38, -4, 6, 12);
    },
  },
  {
    name: 'maçã',
    hues: [0, 0, 95, 48],
    faces: [{ x: 0, y: 12, scale: 1.05 }],
    paint(context, vary) {
      line(context, 'M0 -48 C0 -66 4 -78 12 -90', STEM, 9);
      shape(
        context,
        'M0 -50 C-25 -74 -88 -64 -86 -2 C-84 54 -44 94 -16 88 C-6 86 6 86 16 88 C44 94 84 54 86 -2 C88 -64 25 -74 0 -50 Z',
        vary({ light: '#ff9b8a', base: '#f8323c', shade: '#c40f34', outline: '#850828' }),
      );
      leaf(context, 6, -66, -0.4, 52);
      shine(context, -56, -34, 9, 17);
    },
  },
  {
    name: 'pera',
    hues: [0, -28],
    clip: [26, -52],
    faces: [{ x: 0, y: 34, scale: 0.98 }],
    paint(context, vary) {
      line(context, 'M0 -74 C0 -84 3 -90 8 -96', STEM, 9);
      shape(
        context,
        'M0 -78 C-26 -78 -36 -52 -42 -30 C-50 -4 -76 10 -76 44 C-76 80 -38 92 0 92 C38 92 76 80 76 44 C76 10 50 -4 42 -30 C36 -52 26 -78 0 -78 Z',
        vary({ light: '#efff9a', base: '#b9e53b', shade: '#7dbd1e', outline: '#4c8010' }),
        0,
        20,
        88,
      );
      leaf(context, 2, -80, 0.1, 46);
      shine(context, -24, -48, 6, 13);
    },
  },
  {
    name: 'mirtilo',
    hues: [0, 18],
    faces: [{ x: 0, y: 14, scale: 1.05 }],
    paint(context, vary) {
      const tone = vary({
        light: '#a9c4ff',
        base: '#4f7cf5',
        shade: '#2b4dcc',
        outline: '#152a8a',
      });
      shape(context, ellipsePath(0, 6, 82), tone, 0, 6, 82);
      shape(
        context,
        'M-30 -56 L-18 -66 L-14 -82 L0 -72 L14 -82 L18 -66 L30 -56 L14 -48 L0 -42 L-14 -48 Z',
        vary({ light: '#4a66d8', base: '#2f49b8', shade: '#1f3494', outline: '#152a8a' }),
        0,
        -60,
        30,
      );
      shine(context, -54, -32, 9, 17);
    },
  },
  {
    name: 'pêssego',
    hues: [0],
    faces: [{ x: 0, y: 14, scale: 1.02 }],
    paint(context, vary) {
      shape(
        context,
        'M4 -62 C-30 -84 -88 -56 -84 6 C-81 58 -38 88 0 90 C38 88 81 58 84 6 C88 -52 40 -82 4 -62 Z',
        vary({ light: '#ffe0b8', base: '#ffb185', shade: '#ff7d7a', outline: '#c4483f' }),
      );
      line(context, 'M4 -60 C-8 -50 -12 -42 -12 -32', '#c4483f', 4);
      leaf(context, 2, -64, -0.55, 50);
      leaf(context, 2, -64, Math.PI + 0.35, 46);
      shine(context, -58, -30, 8, 15);
    },
  },
  {
    name: 'cereja',
    hues: [0, 14],
    clip: [60, 4],
    faces: [
      { x: -44, y: 38, scale: 0.6 },
      { x: 46, y: 30, scale: 0.6 },
    ],
    paint(context, vary) {
      line(context, 'M-40 0 C-34 -40 -14 -70 8 -84', '#5fae3a', 7);
      line(context, 'M44 -8 C40 -40 26 -68 8 -84', '#5fae3a', 7);
      leaf(context, 8, -82, 0.25, 54);
      const tone = vary({
        light: '#ff8fa3',
        base: '#ec1e4f',
        shade: '#a90a3a',
        outline: '#700527',
      });
      shape(context, ellipsePath(-44, 40, 46), tone, -44, 40, 46);
      shape(context, ellipsePath(46, 32, 46), tone, 46, 32, 46);
      shine(context, -72, 16, 5, 9);
      shine(context, 18, 8, 5, 9);
    },
  },
  {
    name: 'kiwi',
    hues: [0],
    clip: [48, -58],
    faces: [{ x: 0, y: 4, scale: 0.86 }],
    paint(context, vary) {
      shape(
        context,
        ellipsePath(0, 0, 86),
        vary({
          light: '#c98f55',
          base: '#a06a35',
          shade: '#7a4a20',
          outline: '#573212',
        }),
      );
      const flesh = context.createRadialGradient(0, 0, 20, 0, 0, 76);
      flesh.addColorStop(0, '#fbffd6');
      flesh.addColorStop(0.45, '#d6f27a');
      flesh.addColorStop(1, '#7ccb2e');
      context.fillStyle = flesh;
      context.fill(ellipsePath(0, 0, 76));
      for (let seed = 0; seed < 18; seed++) {
        const angle = (seed / 18) * Math.PI * 2;
        const [x, y] = [Math.cos(angle) * 62, Math.sin(angle) * 62];
        drop(context, x, y, angle - Math.PI / 2, '#2c3b12', 0.75);
      }
    },
  },
  {
    name: 'limão',
    hues: [0, 40],
    faces: [{ x: 0, y: 10, scale: 1 }],
    paint(context, vary) {
      shape(
        context,
        'M-94 8 C-90 -4 -80 -8 -72 -18 C-52 -62 52 -62 72 -18 C80 -8 90 -4 94 8 C90 20 80 24 72 34 C52 78 -52 78 -72 34 C-80 24 -90 20 -94 8 Z',
        vary({ light: '#fffbb0', base: '#ffe83a', shade: '#f2c200', outline: '#b08a00' }),
      );
      leaf(context, -4, -44, -0.7, 46);
      shine(context, -48, -22, 7, 14);
    },
  },
  {
    name: 'manga',
    hues: [0, -14],
    faces: [{ x: 0, y: 14, scale: 1 }],
    paint(context, vary) {
      line(context, 'M22 -66 C22 -78 26 -84 32 -90', STEM, 9);
      shape(
        context,
        'M22 -70 C-20 -76 -82 -30 -82 26 C-82 66 -46 90 -8 88 C46 86 84 44 82 -8 C80 -46 58 -66 22 -70 Z',
        vary({ light: '#ffe27a', base: '#ffb02e', shade: '#f4573c', outline: '#a8361c' }),
      );
      leaf(context, 24, -74, 0.1, 48);
      shine(context, -50, -18, 8, 17);
    },
  },
  {
    name: 'ameixa',
    hues: [0, 40],
    faces: [{ x: 0, y: 12, scale: 1.02 }],
    paint(context, vary) {
      line(context, 'M0 -60 C0 -74 4 -82 10 -90', STEM, 8);
      shape(
        context,
        'M0 -66 C-46 -78 -82 -40 -80 12 C-78 60 -42 88 0 88 C42 88 78 60 80 12 C82 -40 46 -78 0 -66 Z',
        vary({ light: '#d99bf0', base: '#9a3fc4', shade: '#5f1f94', outline: '#3d0f66' }),
      );
      line(context, 'M0 -64 C-10 -52 -12 -44 -10 -34', 'rgba(61, 15, 102, 0.6)', 4);
      leaf(context, 4, -68, -0.3, 46);
      shine(context, -52, -30, 8, 16);
    },
  },
  {
    name: 'abacate',
    hues: [0],
    clip: [24, -62],
    faces: [{ x: 0, y: 36, scale: 0.78 }],
    paint(context, vary) {
      const pear =
        'M0 -88 C-26 -88 -36 -60 -44 -34 C-52 -8 -74 10 -74 40 C-74 76 -38 94 0 94 C38 94 74 76 74 40 C74 10 52 -8 44 -34 C36 -60 26 -88 0 -88 Z';
      shape(
        context,
        pear,
        vary({ light: '#6fae4a', base: '#3f8a34', shade: '#23622a', outline: '#123f1b' }),
      );
      context.save();
      context.scale(0.85, 0.87);
      context.fillStyle = gradient(
        context,
        vary({ light: '#fbffc9', base: '#e4f29a', shade: '#a9d45a', outline: '#123f1b' }),
        0,
        20,
        90,
      );
      context.fill(new Path2D(pear));
      context.restore();
      shape(
        context,
        ellipsePath(0, 36, 50, 47),
        vary({ light: '#d79a63', base: '#a9683a', shade: '#7c4522', outline: '#573012' }),
        0,
        36,
        50,
      );
      shine(context, -30, 10, 5, 9);
    },
  },
  {
    name: 'pitaia',
    hues: [0, 65],
    faces: [{ x: 0, y: 14, scale: 0.95 }],
    paint(context, vary) {
      const tone = vary({
        light: '#ff9fd0',
        base: '#ff4fa3',
        shade: '#d81b7a',
        outline: '#8f0c52',
      });
      const scale = vary({
        light: '#ff8fc4',
        base: '#f7479b',
        shade: '#8bd44a',
        outline: '#8f0c52',
      });
      for (const [x, y, angle] of [
        [-58, -34, -2.5],
        [58, -34, -0.64],
        [-66, 14, 2.9],
        [66, 14, 0.24],
        [-22, -58, -1.95],
        [22, -58, -1.2],
      ]) {
        context.save();
        context.translate(x, y);
        context.rotate(angle);
        shape(context, 'M-8 -16 C10 -16 24 -8 34 0 C24 8 10 16 -8 16 Z', scale, -10, 0, 40);
        context.restore();
      }
      shape(context, ellipsePath(0, 12, 72, 78), tone, 0, 12, 78);
      for (const [x, y] of [
        [-40, -34],
        [40, -34],
        [0, -48],
        [-48, 54],
        [48, 54],
        [0, 76],
      ]) {
        line(context, `M${x - 9} ${y + 5} Q${x} ${y - 10} ${x + 9} ${y + 5}`, scale.shade, 5);
      }
      shine(context, -52, -14, 6, 13);
    },
  },
  {
    name: 'framboesa',
    hues: [0, -60, -95],
    faces: [{ x: 0, y: 8, scale: 0.95 }],
    paint(context, vary) {
      const tone = vary({
        light: '#ff9ab5',
        base: '#f0386b',
        shade: '#c0144d',
        outline: '#860a38',
      });
      const rows: [number, number[]][] = [
        [-42, [-46, -16, 16, 46]],
        [76, [-14, 14]],
        [-14, [-66, 66]],
        [18, [-62, 62]],
        [48, [-44, -15, 15, 44]],
      ];
      for (const [y, columns] of rows) {
        for (const x of columns) {
          shape(context, ellipsePath(x, y, 19), tone, x, y, 19);
        }
      }
      shape(context, ellipsePath(0, 8, 58, 46), tone, 0, 8, 58);
      for (const angle of [-2.7, -2.1, -1.57, -1.04, -0.44]) leaf(context, 0, -56, angle, 38);
      shine(context, -36, -18, 5, 10);
    },
  },
  {
    name: 'melão',
    hues: [0, 45],
    faces: [{ x: 0, y: 14, scale: 1.05 }],
    paint(context, vary) {
      line(context, 'M0 -68 C-2 -80 4 -88 14 -88', '#5fae3a', 9);
      const body = ellipsePath(0, 10, 86, 78);
      const tone = vary({
        light: '#fff0b8',
        base: '#ffcf70',
        shade: '#f09a3c',
        outline: '#a8602a',
      });
      shape(context, body, tone, 0, 10, 86);
      context.save();
      context.clip(body);
      for (const bend of [-78, -44, 44, 78]) {
        line(context, `M0 -70 Q${bend * 1.7} 10 0 90`, 'rgba(255, 250, 225, 0.6)', 5);
      }
      context.restore();
      shine(context, -56, -26, 8, 15);
    },
  },
  {
    name: 'rodela de laranja',
    hues: [0, 70, 25, -18],
    clip: [52, -58],
    faces: [{ x: 0, y: 4, scale: 0.92 }],
    paint(context, vary) {
      const tone = vary({
        light: '#ffc766',
        base: '#ff9a1f',
        shade: '#f57c0a',
        outline: '#b34a00',
      });
      shape(context, ellipsePath(0, 0, 88), tone, 0, 0, 88);
      context.fillStyle = '#fff6dc';
      context.fill(ellipsePath(0, 0, 77));
      context.fillStyle = tone.base;
      for (let wedge = 0; wedge < 8; wedge++) {
        context.save();
        context.rotate((wedge / 8) * Math.PI * 2);
        context.fill(new Path2D('M8 0 L62 -21 Q74 0 62 21 Z'));
        context.restore();
      }
      // Miolo claro, para o rosto ficar legível.
      context.fillStyle = tone.light;
      context.fill(ellipsePath(0, 6, 56, 42));
    },
  },
];

const EYE = '#2a1230';

/**
 * Rosto no estilo anime: olhos grandes e afastados, brilho duplo, bochecha rosada.
 * `open` vai de 0 (piscando) a 1; `joy` troca os olhos por arcos felizes.
 */
export function drawFace(
  context: Context,
  face: Face,
  style: FaceStyle,
  open: number,
  joy: boolean,
) {
  context.save();
  context.translate(face.x, face.y);
  context.scale(face.scale, face.scale);

  for (const side of [-1, 1]) {
    context.fillStyle = 'rgba(255, 92, 138, 0.55)';
    context.fill(ellipsePath(side * 46, 19, 11, 7));
    if (style.freckles) {
      context.fillStyle = 'rgba(120, 40, 30, 0.6)';
      for (const [x, y] of [
        [-4, -1],
        [4, -1],
        [0, 3],
      ]) {
        context.fill(ellipsePath(side * 46 + x, 19 + y, 1.6));
      }
    }

    context.save();
    context.translate(side * (28 + style.eyeGap), -2);
    context.scale(style.eyeScale, style.eyeScale);
    if (joy || open < 0.15) {
      line(context, joy ? 'M-12 5 Q0 -15 12 5' : 'M-12 0 Q0 8 12 0', EYE, 6);
    } else {
      context.scale(1, open);
      context.fillStyle = EYE;
      context.fill(ellipsePath(0, 0, 14, 19));
      context.save();
      context.clip(ellipsePath(0, 0, 11.5, 16.5));
      context.fillStyle = style.iris;
      context.fill(ellipsePath(0, 13, 13, 13));
      context.restore();
      context.fillStyle = '#ffffff';
      context.fill(ellipsePath(-4, -8, 6, 7));
      context.fill(ellipsePath(5, 7, 3));
      // Cílios puxados para fora.
      if (style.lashes > 0) line(context, `M${side * 11} -13 L${side * 18} -18`, EYE, 4);
      if (style.lashes > 1) line(context, `M${side * 13} -7 L${side * 20} -9`, EYE, 3.5);
    }
    context.restore();
  }

  context.translate(0, 14);
  context.scale(style.mouthScale, style.mouthScale);
  drawMouth(context, style.mouth);
  context.restore();
}

function drawMouth(context: Context, mouth: FaceStyle['mouth']) {
  switch (mouth) {
    case 'smile':
      line(context, 'M-12 2 Q0 17 12 2', EYE, 5);
      return;
    case 'cat':
      line(context, 'M-14 2 Q-7 13 0 3 Q7 13 14 2', EYE, 5);
      return;
    case 'tongue':
      context.fillStyle = '#ff7f9c';
      context.fill(new Path2D('M-1 9 L11 7 C12 22 1 23 -1 9 Z'));
      line(context, 'M-13 2 Q0 17 13 2', EYE, 5);
      return;
    default: {
      const open = new Path2D(
        mouth === 'tiny'
          ? 'M-7 2 Q0 5 7 2 Q7 14 0 14 Q-7 14 -7 2 Z'
          : 'M-13 0 Q0 5 13 0 Q13 21 0 21 Q-13 21 -13 0 Z',
      );
      context.fillStyle = '#7d1238';
      context.fill(open);
      context.save();
      context.clip(open);
      context.fillStyle = '#ff7f9c';
      context.fill(ellipsePath(0, mouth === 'tiny' ? 14 : 20, 9, 7));
      context.restore();
      context.strokeStyle = EYE;
      context.lineWidth = 3;
      context.lineJoin = 'round';
      context.stroke(open);
    }
  }
}

export function drawAccessory(
  context: Context,
  accessory: Accessory,
  hue: number,
  [x, y]: [number, number],
  scale: number,
) {
  const tone: Tone = {
    light: `hsl(${hue} 100% 82%)`,
    base: `hsl(${hue} 95% 64%)`,
    shade: `hsl(${hue} 85% 50%)`,
    outline: `hsl(${hue} 80% 28%)`,
  };
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  if (accessory !== 'glasses') context.rotate(0.45);

  switch (accessory) {
    case 'bow':
      shape(context, 'M0 0 C-12 -20 -34 -20 -32 0 C-34 20 -12 20 0 0 Z', tone, -16, 0, 22);
      shape(context, 'M0 0 C12 -20 34 -20 32 0 C34 20 12 20 0 0 Z', tone, 16, 0, 22);
      shape(context, ellipsePath(0, 0, 8), tone, 0, 0, 8);
      break;
    case 'flower':
      for (let petal = 0; petal < 5; petal++) {
        const angle = (petal / 5) * Math.PI * 2;
        const [px, py] = [Math.cos(angle) * 13, Math.sin(angle) * 13];
        shape(context, ellipsePath(px, py, 10), tone, px, py, 10);
      }
      context.fillStyle = '#ffe36b';
      context.fill(ellipsePath(0, 0, 8));
      break;
    case 'star':
      shape(
        context,
        'M0 -24 L7 -8 L24 -7 L11 4 L15 21 L0 12 L-15 21 L-11 4 L-24 -7 L-7 -8 Z',
        tone,
        0,
        0,
        24,
      );
      break;
    case 'heart':
      shape(context, 'M0 20 C-34 -4 -18 -26 0 -10 C18 -26 34 -4 0 20 Z', tone, 0, 0, 22);
      break;
    case 'partyHat':
      shape(context, 'M-20 8 L0 -40 L20 8 Q0 16 -20 8 Z', tone, 0, -10, 28);
      line(context, 'M-12 -6 Q0 0 12 -6', '#ffffff', 4);
      context.fillStyle = '#ffe36b';
      context.fill(ellipsePath(0, -40, 7));
      break;
    case 'glasses':
      context.strokeStyle = tone.base;
      context.lineWidth = 6;
      context.stroke(ellipsePath(-28, -2, 23));
      context.stroke(ellipsePath(28, -2, 23));
      line(context, 'M-6 -5 Q0 -9 6 -5', tone.base, 6);
      break;
  }
  context.restore();
}
