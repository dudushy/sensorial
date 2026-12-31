import { BufferGeometry, CatmullRomCurve3, Color, Shape, Vector2, Vector3 } from '../engine';
import type { Visage } from './faces';
import { Point, ball, blob, leaf, made, mix, slab, step } from './geometry';
import { Skin } from './skin';
import type { Surface } from './surfaces';

/** Onde fica o rosto, visto de frente. `y` cresce para cima. */
export interface Face {
  x: number;
  y: number;
  scale: number;
}

/**
 * Um personagem. A malha cabe em uma esfera de raio 100 centrada na origem e olha para +z.
 */
export interface Character {
  name: string;
  /** Versões da mesma coisa (inteira, cortada, descascada). Sem isto, é filho único. */
  family?: string;
  /** Variações de cor, em graus de matiz (maçã vermelha, verde, amarela). */
  hues: number[];
  faces: Face[];
  /** Jeito do rosto. Sem isto, o da tabela de `natures.ts`. */
  visage?: Visage;
  /**
   * Rosto de perfil: quanto o corpo está virado, em radianos. O outro lado ganha o mesmo olho,
   * para quem gira não ficar cego.
   */
  profile?: number;
  /** Onde prender o enfeite. */
  clip: [number, number];
  /**
   * Pescoço, para a gravata: x, y e tamanho. `null` em quem não tem, ou já usa coleira. Sem
   * isto, é logo abaixo do rosto, que só serve para quem não tem focinho.
   */
  neck?: [x: number, y: number, scale?: number] | null;
  /** Textura da parte que muda de cor. */
  skin: Skin;
  /** Do que é feito o resto, quando a peça não diz. Sem isto, folha ou plástico. */
  trim?: Surface;
  /** Sem marquinhas nem orvalho: doce, instrumento e brinquedo não amadurecem. */
  clean?: boolean;
  /** Parte que muda de cor com `hues`, onde fica o rosto. */
  body(): BufferGeometry;
  /** O resto. Acompanha a cor do corpo, menos o que tem cor própria: ver `palette.ts`. */
  detail(): BufferGeometry | null;
}

export const STEM = '#9a6238';
const { PI, cos, exp, hypot, min, sin } = Math;

/** Degradê vertical: a base é mais escura. */
export const shaded =
  (shade: string, base: string, light: string) =>
  (_: Vector3, direction: Vector3): Color =>
    direction.y < 0
      ? mix(base, shade, -direction.y)
      : mix(base, light, direction.y * direction.y * 0.7);

export const around = <T>(count: number, make: (angle: number, index: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => make((index / count) * PI * 2, index));

export const calyx = (y: number, count: number, length: number, up: number): BufferGeometry[] =>
  around(count, (angle) => leaf([0, y, 0], angle + 0.3, up, length));

/** Folhas dos lados e atrás, sem tapar o rosto. */
export const sideLeaves = (y: number, length: number, up: number): BufferGeometry[] =>
  [0.15, 1.1, PI / 2, PI - 1.1, PI - 0.15].map((angle) => leaf([0, y, 0], angle, up, length));

/** Distância do eixo vertical, de 0 a 1. */
export const radial = ({ x, z }: Vector3): number => hypot(x, z);

/** Sulco vertical nas costas, como o do pêssego. */
export const cleft = ({ x, z }: Vector3): number =>
  z < 0.2 ? 1 - 0.09 * exp((-x * x) / 0.012) : 1;

/** Largura da pera em cada altura. */
export const pearNeck = (y: number): number => 1 - 0.5 * step(-0.15, 0.7, y);

export const pearShape = (width: number, depth: number, direction: Vector3): Point => {
  const neck = pearNeck(direction.y);
  return [direction.x * width * neck, direction.y * 92, direction.z * depth * neck];
};

export const halfRing = (outer: number, inner: number): Shape => {
  const shape = new Shape();
  shape.absarc(0, 0, outer, PI, PI * 2, false);
  if (inner) {
    shape.lineTo(inner, 0);
    shape.absarc(0, 0, inner, PI * 2, PI, true);
  }
  shape.closePath();
  return shape;
};

interface Cut {
  /** Raios em x, y e z, antes do corte. */
  size: Point;
  /** Profundidade do corte: dali para a frente, não há nada. */
  front?: number;
  peel: [dark: string, light: string];
  /** Cor da polpa: `ratio` vai de 0, no meio, a 1, na casca. */
  flesh: (ratio: number, x: number, y: number) => Color;
  /** Onde a polpa acaba e a casca aparece. */
  rim?: number;
  /** Material da casca; o da polpa é o do personagem. */
  rind?: Surface;
  /** Largura em cada altura, para o que não é oval. */
  neck?: (y: number) => number;
}

/** Fruta ou legume cortado ao meio, com o corte virado para a frente. */
export const halved = ({
  size: [width, height, depth],
  front = 22,
  peel,
  flesh,
  rim = 0.92,
  rind = 'wax',
  neck = () => 1,
}: Cut): BufferGeometry => {
  const peeled = (
    { x, y, z }: Vector3,
    ratio = hypot(x / (width * neck(y / height)), y / height),
  ) => z < front - 0.5 || ratio > rim;
  return made(
    rind,
    blob(
      ({ x, y, z }) => [x * width * neck(y), y * height, min(z * depth * neck(y), front)],
      (point) => {
        const { x, y, z } = point;
        const ratio = hypot(x / (width * neck(y / height)), y / height);
        return peeled(point, ratio)
          ? mix(peel[0], peel[1], (z + depth) / (depth + front))
          : flesh(ratio / rim, x, y);
      },
      40,
    ),
    peeled,
  );
};

/** Gomos de fruta cítrica, em volta do centro. */
export const segments = (
  radius: number,
  z: number,
  depth: number,
  paint: string,
): BufferGeometry[] => {
  const wedge = new Shape();
  wedge.moveTo(radius * 0.13, 0);
  wedge.lineTo(radius, radius * -0.34);
  wedge.quadraticCurveTo(radius * 1.22, 0, radius, radius * 0.34);
  wedge.closePath();
  return around(8, (angle) => slab(wedge, depth, paint).rotateZ(angle).translate(0, 0, z));
};

/** Sementes em volta do centro, deitadas sobre o corte. */
export const seeds = (
  count: number,
  [radiusX, radiusY, z]: Point,
  size: Point,
  paint: string,
): BufferGeometry[] =>
  around(count, (angle) =>
    ball([0, 0, 0], size, paint, 10)
      .rotateZ(angle + PI / 2)
      .translate(cos(angle) * radiusX, sin(angle) * radiusY, z),
  );

/** Contorno macio que passa pelos pontos. */
export const curved = (points: [number, number][], samples = 72): Shape => {
  const curve = new CatmullRomCurve3(
    points.map(([x, y]) => new Vector3(x, y, 0)),
    true,
  );
  const outline = curve.getPoints(samples).slice(0, -1);
  return new Shape(outline.map(({ x, y }) => new Vector2(x, y)));
};

/** Contorno simétrico, dado só pelo lado direito, de baixo para cima. */
export const mirrored = (points: [number, number][]): Shape =>
  curved([...points, ...[...points].reverse().map(([x, y]): [number, number] => [-x, y])]);

/** Contorno de cantos retos. */
export const polygon = (points: [number, number][]): Shape =>
  new Shape(points.map(([x, y]) => new Vector2(x, y)));

const SPRINKLES = ['#ff5d8f', '#ffd23f', '#4cc9f0', '#80ed99', '#c77dff', '#ffffff'];

/** Granulado colorido espalhado nos pontos dados. */
export const sprinkles = (points: Point[]): BufferGeometry[] =>
  points.map((point, index) =>
    ball([0, 0, 0], [2.6, 6.5, 2.6], SPRINKLES[index % SPRINKLES.length], 8)
      .rotateZ(index * 2.4)
      .translate(...point),
  );
