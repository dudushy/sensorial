import { CanvasTexture, SRGBColorSpace, Texture } from '../engine';

type Context = CanvasRenderingContext2D;

export const MOUTHS = ['laugh', 'smile', 'cat', 'tongue', 'tiny'] as const;
export type Mouth = (typeof MOUTHS)[number];

/** Jeito do rosto de cada personagem, fiel ao que ele é. */
export interface Visage {
  eyes:
    /** Olho grande de anime. */
    | 'anime'
    /** Mamífero: íris grande, pálpebra e sobrancelha. */
    | 'natural'
    /** Pupila em fenda, de gato e de jacaré. */
    | 'slit'
    /** Ave: anel claro em volta de um olho redondo. */
    | 'bird'
    /** Bolinha preta e brilhante. */
    | 'beady'
    /** Desenho animado dos anos 30: pupila com uma fatia a menos. */
    | 'pie'
    /** Botão costurado, de bicho de pelúcia. */
    | 'button'
    /** Tela de tubo com o rosto em pixels. */
    | 'screen';
  /** `none` em quem tem boca, focinho ou bico na própria malha. Sem isto, sorteia. */
  mouth?: 'none' | Mouth;
  /** Cores possíveis da íris ou da tela. */
  colors?: string[];
  /** Distância de cada olho ao meio do rosto. */
  gap?: number;
  /** Altura dos olhos, para cima. */
  rise?: number;
  size?: number;
  /** Bicho visto de lado: só um olho aparece. */
  single?: boolean;
  /** Quanto a boca desenhada desce: quem tem os olhos no alto da cabeça sorri mais embaixo. */
  mouthDrop?: number;
  mouthSize?: number;
  /** Bochecha rosada. */
  blush?: boolean;
  /** Cor da sobrancelha; sem isto, não tem. */
  brow?: string;
  /** Anel em volta do olho de ave. */
  ring?: string;
}

export const ANIME: Visage = { eyes: 'anime', blush: true };

export interface FaceStyle {
  visage: Visage;
  /** Cor da íris. */
  iris: string;
  eyeScale: number;
  eyeGap: number;
  mouth: Mouth;
  mouthScale: number;
  lashes: number;
  freckles: boolean;
}

/** O rosto é desenhado em um quadrado que vai de -FACE_REACH a +FACE_REACH. */
export const FACE_REACH = 70;
/** Expressões lado a lado na textura. */
export const EXPRESSIONS = ['open', 'half', 'closed', 'joy'] as const;
export type Expression = (typeof EXPRESSIONS)[number];

const EYE = '#2a1230';
const { PI } = Math;

/** Na gravação de vídeo não há página, e a tela de desenho é outra. */
function createCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof document === 'undefined') return new OffscreenCanvas(width, height);
  return Object.assign(document.createElement('canvas'), { width, height });
}

/** Textura com todas as expressões de um personagem; trocar de expressão é só deslocar. */
export function createFaceTexture(style: FaceStyle, cellPixels = 384): Texture {
  const canvas = createCanvas(cellPixels * EXPRESSIONS.length, cellPixels);
  const context = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (context) {
    const scale = cellPixels / (FACE_REACH * 2);
    EXPRESSIONS.forEach((expression, index) => {
      context.save();
      context.translate(cellPixels * (index + 0.5), cellPixels / 2);
      context.scale(scale, scale);
      drawFace(context, style, expression);
      context.restore();
    });
  }
  const texture: Texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  texture.repeat.set(1 / EXPRESSIONS.length, 1);
  return texture;
}

function ellipse(x: number, y: number, radiusX: number, radiusY = radiusX): Path2D {
  const path = new Path2D();
  path.ellipse(x, y, radiusX, radiusY, 0, 0, PI * 2);
  return path;
}

function line(context: Context, path: string, color: string, width: number) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineCap = 'round';
  context.stroke(new Path2D(path));
}

function dot(context: Context, color: string, x: number, y: number, rx: number, ry = rx) {
  context.fillStyle = color;
  context.fill(ellipse(x, y, rx, ry));
}

function drawFace(context: Context, style: FaceStyle, expression: Expression) {
  const { visage } = style;
  if (visage.eyes === 'screen') {
    drawScreen(context, style, expression);
    return;
  }
  const { gap = 28, rise = 2, size = 1 } = visage;
  for (const side of visage.single ? [1] : [-1, 1]) {
    if (visage.blush) drawCheek(context, side, style.freckles);
    context.save();
    context.translate(visage.single ? 0 : side * (gap + style.eyeGap), -rise);
    context.scale(style.eyeScale * size, style.eyeScale * size);
    drawEye(context, style, side, expression);
    context.restore();
  }
  if (visage.mouth === 'none') return;
  context.save();
  context.translate(0, 14 + (visage.mouthDrop ?? 0));
  const wide = style.mouthScale * (visage.mouthSize ?? 1);
  context.scale(wide, wide);
  const mouth = visage.mouth ?? style.mouth;
  if (visage.eyes === 'pie') drawGrin(context, mouth);
  else if (visage.eyes === 'button') drawStitches(context);
  else drawMouth(context, mouth);
  context.restore();
}

function drawCheek(context: Context, side: number, freckles: boolean) {
  dot(context, 'rgba(255, 82, 130, 0.6)', side * 46, 19, 11, 7);
  if (!freckles) return;
  for (const [x, y] of [
    [-4, -1],
    [4, -1],
    [0, 3],
  ]) {
    dot(context, 'rgba(120, 40, 30, 0.6)', side * 46 + x, 19 + y, 1.6);
  }
}

function drawEye(context: Context, style: FaceStyle, side: number, expression: Expression) {
  const { eyes, brow } = style.visage;
  if (brow) {
    // Sobrancelha que sobe quando o bicho está contente.
    const lift = expression === 'joy' ? -5 : 0;
    line(
      context,
      `M${side * -8} ${-21 + lift} Q${side * 2} ${-28 + lift} ${side * 11} -21`,
      brow,
      5,
    );
  }
  if (eyes === 'button') {
    drawButton(context, expression);
    return;
  }
  if (expression === 'joy') {
    line(context, 'M-12 5 Q0 -15 12 5', EYE, 6);
    return;
  }
  if (expression === 'closed') {
    line(context, 'M-12 0 Q0 8 12 0', EYE, 6);
    return;
  }
  context.scale(1, expression === 'half' ? 0.5 : 1);
  switch (eyes) {
    case 'natural':
      drawNatural(context, style, side);
      return;
    case 'slit':
      drawSlit(context, style, side);
      return;
    case 'bird':
      dot(context, style.visage.ring ?? '#fff3d6', 0, 0, 17);
      dot(context, style.iris, 0, 0, 13);
      dot(context, '#17121c', 0, 0, 9);
      dot(context, '#ffffff', -3.5, -4, 3.4);
      return;
    case 'beady':
      dot(context, '#1d1622', 0, 0, 10.5, 12);
      dot(context, '#ffffff', -3.4, -4.4, 3.8, 4.2);
      dot(context, 'rgba(255, 255, 255, 0.7)', 3.4, 4.4, 1.7);
      return;
    case 'pie':
      drawPie(context, side);
      return;
    default:
      drawAnime(context, style, side);
  }
}

/** Olho no estilo anime: grande, com brilho duplo. */
function drawAnime(context: Context, style: FaceStyle, side: number) {
  dot(context, EYE, 0, 0, 14, 19);
  context.save();
  context.clip(ellipse(0, 0, 11.5, 16.5));
  dot(context, style.iris, 0, 13, 13, 13);
  context.restore();
  dot(context, '#ffffff', -4, -8, 6, 7);
  dot(context, '#ffffff', 5, 7, 3);
  // Cílios puxados para fora.
  if (style.lashes > 0) line(context, `M${side * 11} -13 L${side * 18} -18`, EYE, 4);
  if (style.lashes > 1) line(context, `M${side * 13} -7 L${side * 20} -9`, EYE, 3.5);
}

/** Olho de bicho: pouco branco, íris grande com raios e pálpebra marcada. */
function drawNatural(context: Context, style: FaceStyle, side: number) {
  dot(context, '#201520', 0, 0, 15.5, 16.5);
  dot(context, '#fffaf2', 0, 0.8, 13, 14);
  dot(context, style.iris, side * -1.2, 0.8, 12, 12.8);
  context.save();
  context.clip(ellipse(side * -1.2, 0.8, 12, 12.8));
  dot(context, 'rgba(255, 225, 150, 0.45)', side * -1.2, 9, 10, 7);
  context.restore();
  dot(context, '#150d16', side * -1.2, 0.4, 8.2, 9);
  dot(context, '#ffffff', -4.6, -4.8, 3.9, 4.3);
  dot(context, 'rgba(255, 255, 255, 0.75)', 3.6, 5.2, 1.8);
  // Pálpebra, mais grossa do lado de fora.
  line(context, `M${side * -14} -9 Q${side * -2} -23 ${side * 16} -5`, '#201520', 4.6);
}

function drawSlit(context: Context, style: FaceStyle, side: number) {
  dot(context, '#201520', 0, 0, 16, 16.5);
  dot(context, style.iris, 0, 0.5, 13.4, 14);
  context.save();
  context.clip(ellipse(0, 0.5, 13.4, 14));
  dot(context, 'rgba(255, 255, 210, 0.5)', 0, 11, 12, 8);
  context.restore();
  dot(context, '#130c12', 0, 0.5, 4, 12);
  dot(context, '#ffffff', -5, -5.4, 3.6, 4);
  line(context, `M${side * -14} -10 Q${side * -3} -22 ${side * 16} -5`, '#201520', 4.4);
}

/** A fatia que falta na pupila é o brilho dos desenhos antigos. */
function drawPie(context: Context, side: number) {
  dot(context, '#1a1420', 0, -1, 15.5, 21.5);
  dot(context, '#fffdf4', 0, -1, 12.6, 18.6);
  context.save();
  context.translate(side * -2, 4);
  context.scale(1, 1.35);
  context.fillStyle = '#1a1420';
  context.beginPath();
  context.moveTo(0, 0);
  context.arc(0, 0, 8.6, -PI * 0.12, PI * 1.62);
  context.closePath();
  context.fill();
  context.restore();
}

function drawButton(context: Context, expression: Expression) {
  // Botão não pisca: ele se inclina, e a linha aparece mais.
  context.rotate(expression === 'joy' ? 0.5 : expression === 'open' ? 0 : 0.18);
  dot(context, 'rgba(40, 20, 30, 0.35)', 1, 2, 15);
  dot(context, '#231b2a', 0, 0, 14);
  dot(context, '#4a3d57', 0, 0, 11);
  dot(context, '#2d2436', 0, 0.8, 9.6);
  for (const x of [-4, 4]) for (const y of [-4, 4]) dot(context, '#140e18', x, y, 1.6);
  dot(context, '#ffffff', -4.8, -5.6, 3.6, 4);
  dot(context, 'rgba(255, 255, 255, 0.6)', 5, 5.6, 1.8);
}

/** Focinho e sorriso bordados. */
function drawStitches(context: Context) {
  dot(context, '#5a2a34', 0, -6, 7, 5);
  line(context, 'M0 -2 L0 5 M0 5 Q-7 14 -15 6 M0 5 Q7 14 15 6', '#3a2230', 3.4);
}

/** Sorriso de orelha a orelha, com covinhas, e às vezes a língua. */
function drawGrin(context: Context, mouth: Mouth) {
  const ink = '#1a1420';
  if (mouth === 'smile' || mouth === 'cat') {
    line(context, 'M-20 0 Q0 24 20 0', ink, 4.6);
    line(context, 'M-24 -2 Q-20 -4 -17 1 M24 -2 Q20 -4 17 1', ink, 3.4);
    return;
  }
  const open = new Path2D('M-21 0 Q0 8 21 0 Q18 27 0 27 Q-18 27 -21 0 Z');
  context.fillStyle = '#3a0c1c';
  context.fill(open);
  context.save();
  context.clip(open);
  dot(context, '#ff5f6e', 0, 26, 13, 9);
  if (mouth === 'laugh') {
    context.fillStyle = '#fffdf4';
    context.fillRect(-22, -2, 44, 9);
  }
  context.restore();
  context.strokeStyle = ink;
  context.lineWidth = 3.6;
  context.lineJoin = 'round';
  context.stroke(open);
  line(context, 'M-25 -3 Q-21 -5 -18 1 M25 -3 Q21 -5 18 1', ink, 3.4);
}

function drawMouth(context: Context, mouth: Mouth) {
  switch (mouth) {
    case 'smile':
      line(context, 'M-12 2 Q0 17 12 2', EYE, 5);
      return;
    case 'cat':
      line(context, 'M-14 2 Q-7 13 0 3 Q7 13 14 2', EYE, 5);
      return;
    case 'tongue':
      context.fillStyle = '#ff6f92';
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
      dot(context, '#ff7f9c', 0, mouth === 'tiny' ? 14 : 20, 9, 7);
      context.restore();
      context.strokeStyle = EYE;
      context.lineWidth = 3;
      context.lineJoin = 'round';
      context.stroke(open);
    }
  }
}

/** Pixels de cada expressão na tela do robô: `#` aceso. */
const PIXEL_EYES: Record<Expression, string[]> = {
  open: ['.###.', '##.##', '#..##', '#####', '.###.'],
  half: ['.....', '.....', '#####', '#####', '.....'],
  closed: ['.....', '.....', '.....', '#####', '.....'],
  joy: ['..#..', '.###.', '##.##', '#...#', '.....'],
};
const PIXEL_MOUTHS: Record<Mouth, string[]> = {
  laugh: ['###########', '#.#.#.#.#.#', '#.#.#.#.#.#', '.#########.'],
  smile: ['#.........#', '##.......##', '.##.....##.', '...#####...'],
  cat: ['#....#....#', '#...#.#...#', '.###...###.', '...........'],
  tongue: ['#.........#', '.#########.', '.....###...', '......#....'],
  tiny: ['...#####...', '...#...#...', '...#####...', '...........'],
};

/** Televisor de tubo: moldura, tela escura, linhas de varredura e pixels acesos. */
function drawScreen(context: Context, style: FaceStyle, expression: Expression) {
  const panel = (inset: number, radius: number, color: string) => {
    const width = 62 - inset,
      height = 44 - inset;
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-width + radius, -height);
    context.arcTo(width, -height, width, height, radius);
    context.arcTo(width, height, -width, height, radius);
    context.arcTo(-width, height, -width, -height, radius);
    context.arcTo(-width, -height, width, -height, radius);
    context.closePath();
    context.fill();
  };
  panel(0, 17, '#c9d3e0');
  panel(3, 15, '#5b6578');
  panel(7, 13, '#0b1712');
  const paint = (rows: string[], left: number, top: number, size: number) => {
    // Halo do fósforo por baixo, pixel nítido por cima.
    for (const [spread, alpha] of [
      [1.6, 0.25],
      [-0.5, 1],
    ]) {
      context.globalAlpha = alpha;
      context.fillStyle = style.iris;
      rows.forEach((row, y) =>
        [...row].forEach((cell, x) => {
          if (cell !== '#') return;
          context.fillRect(
            left + x * size - spread,
            top + y * size - spread,
            size + spread * 2,
            size + spread * 2,
          );
        }),
      );
    }
    context.globalAlpha = 1;
  };
  for (const side of [-1, 1]) paint(PIXEL_EYES[expression], side * 27 - 12.5, -27, 5);
  paint(PIXEL_MOUTHS[expression === 'joy' ? 'laugh' : style.mouth], -24.75, 8, 4.5);
  context.fillStyle = 'rgba(0, 0, 0, 0.22)';
  for (let y = -36; y < 37; y += 4) context.fillRect(-55, y, 110, 1.4);
  // Reflexo do vidro.
  line(context, 'M-47 -20 Q-46 -31 -34 -32', 'rgba(255, 255, 255, 0.5)', 4);
}
