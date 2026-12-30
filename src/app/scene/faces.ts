import { CanvasTexture, SRGBColorSpace } from 'three';

type Context = CanvasRenderingContext2D;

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

/** O rosto é desenhado em um quadrado que vai de -FACE_REACH a +FACE_REACH. */
export const FACE_REACH = 70;
/** Expressões lado a lado na textura. */
export const EXPRESSIONS = ['open', 'half', 'closed', 'joy'] as const;
export type Expression = (typeof EXPRESSIONS)[number];

const CELL_PIXELS = 384;
const EYE = '#2a1230';

/** Textura com todas as expressões de uma fruta; trocar de expressão é só deslocar. */
export function createFaceTexture(style: FaceStyle): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL_PIXELS * EXPRESSIONS.length;
  canvas.height = CELL_PIXELS;
  const context = canvas.getContext('2d');
  if (context) {
    const scale = CELL_PIXELS / (FACE_REACH * 2);
    EXPRESSIONS.forEach((expression, index) => {
      context.save();
      context.translate(CELL_PIXELS * (index + 0.5), CELL_PIXELS / 2);
      context.scale(scale, scale);
      drawFace(context, style, expression);
      context.restore();
    });
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  texture.repeat.set(1 / EXPRESSIONS.length, 1);
  return texture;
}

function ellipse(x: number, y: number, radiusX: number, radiusY = radiusX): Path2D {
  const path = new Path2D();
  path.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
  return path;
}

function line(context: Context, path: string, color: string, width: number) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineCap = 'round';
  context.stroke(new Path2D(path));
}

/** Rosto no estilo anime: olhos grandes e afastados, brilho duplo, bochecha rosada. */
function drawFace(context: Context, style: FaceStyle, expression: Expression) {
  for (const side of [-1, 1]) {
    context.fillStyle = 'rgba(255, 82, 130, 0.6)';
    context.fill(ellipse(side * 46, 19, 11, 7));
    if (style.freckles) {
      context.fillStyle = 'rgba(120, 40, 30, 0.6)';
      for (const [x, y] of [
        [-4, -1],
        [4, -1],
        [0, 3],
      ]) {
        context.fill(ellipse(side * 46 + x, 19 + y, 1.6));
      }
    }

    context.save();
    context.translate(side * (28 + style.eyeGap), -2);
    context.scale(style.eyeScale, style.eyeScale);
    if (expression === 'joy') line(context, 'M-12 5 Q0 -15 12 5', EYE, 6);
    else if (expression === 'closed') line(context, 'M-12 0 Q0 8 12 0', EYE, 6);
    else drawEye(context, style, side, expression === 'half' ? 0.5 : 1);
    context.restore();
  }

  context.translate(0, 14);
  context.scale(style.mouthScale, style.mouthScale);
  drawMouth(context, style.mouth);
}

function drawEye(context: Context, style: FaceStyle, side: number, open: number) {
  context.scale(1, open);
  context.fillStyle = EYE;
  context.fill(ellipse(0, 0, 14, 19));
  context.save();
  context.clip(ellipse(0, 0, 11.5, 16.5));
  context.fillStyle = style.iris;
  context.fill(ellipse(0, 13, 13, 13));
  context.restore();
  context.fillStyle = '#ffffff';
  context.fill(ellipse(-4, -8, 6, 7));
  context.fill(ellipse(5, 7, 3));
  // Cílios puxados para fora.
  if (style.lashes > 0) line(context, `M${side * 11} -13 L${side * 18} -18`, EYE, 4);
  if (style.lashes > 1) line(context, `M${side * 13} -7 L${side * 20} -9`, EYE, 3.5);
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
      context.fillStyle = '#ff7f9c';
      context.fill(ellipse(0, mouth === 'tiny' ? 14 : 20, 9, 7));
      context.restore();
      context.strokeStyle = EYE;
      context.lineWidth = 3;
      context.lineJoin = 'round';
      context.stroke(open);
    }
  }
}
