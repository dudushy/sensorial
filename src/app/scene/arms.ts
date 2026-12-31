import { BufferGeometry, Color, Quaternion, Vector3 } from '../engine';
import { Paint, Point, ball, join, made, spike, tube } from './geometry';
import { Limb, rig } from './limbs';

/** Mão de cada tipo de bicho. */
export type Hand = 'paw' | 'claws' | 'talons' | 'hoof' | 'fingers' | 'webbed';

export interface ArmShape {
  /** Ombro, cotovelo e punho do lado direito, com o braço em repouso. O outro lado é o espelho. */
  shoulder?: Point;
  elbow?: Point;
  wrist?: Point;
  thick?: number;
  hand?: Hand;
  /** Cor da mão, quando não é a do braço. */
  glove?: Paint;
}

// Pata dianteira de bicho: curta e gordinha. Braço comprido é de gente.
const SHOULDER: Point = [39, -31, 14];
const ELBOW: Point = [53, -42, 26];
const WRIST: Point = [58, -54, 37];

const NAIL = '#fff6df';
const DOWN = new Vector3(0, -1, 0);

const mirrored = ([x, y, z]: Point, side: number): Point => [side * x, y, z];

/** Mão virada para baixo, com o punho na origem e a palma para trás. */
function handOf(kind: Hand, size: number, paint: Paint): BufferGeometry {
  const palm = (width: number, height: number) =>
    ball([0, -size * 0.55, 0], [size * width, size * height, size * 0.85], paint, 14);
  const toes = (length: number, thick: number) =>
    [-1, 0, 1].map((toe) =>
      ball(
        [toe * size * 0.62, -size * (1.25 - Math.abs(toe) * 0.16), size * 0.28],
        [size * thick, size * length, size * 0.48],
        paint,
        10,
      ),
    );
  switch (kind) {
    case 'paw':
      return join(palm(1.15, 1), ...toes(0.46, 0.42));
    case 'claws':
      return join(
        palm(1.1, 1),
        ...toes(0.46, 0.42),
        ...[-1, 0, 1].map((toe) =>
          made(
            'plastic',
            spike(
              [toe * size * 0.62, -size * (1.5 - Math.abs(toe) * 0.16), size * 0.4],
              [0, -1, 0.35],
              size * 0.62,
              size * 0.22,
              size * 0.22,
              () => new Color(NAIL),
            ),
          ),
        ),
      );
    case 'talons':
      return join(
        palm(0.95, 0.9),
        ...[-1, 1].map((toe) =>
          made(
            'plastic',
            spike(
              [toe * size * 0.5, -size * 1.05, size * 0.2],
              [toe * 0.15, -1, 0.5],
              size * 1.15,
              size * 0.34,
              size * 0.34,
              () => new Color(NAIL),
            ),
          ),
        ),
      );
    case 'hoof':
      return join(
        ball([0, -size * 0.4, 0], [size * 1.05, size * 0.9, size], paint, 14),
        ...[-1, 1].map((half) =>
          ball(
            [half * size * 0.42, -size * 1.1, size * 0.1],
            [size * 0.56, size * 0.62, size * 0.86],
            '#5a4a54',
            12,
          ),
        ),
      );
    case 'fingers':
      return join(
        palm(0.95, 0.9),
        ...[-1, 0, 1].map((finger) =>
          ball(
            [finger * size * 0.56, -size * (1.6 - Math.abs(finger) * 0.2), size * 0.1],
            [size * 0.31, size * 0.72, size * 0.36],
            paint,
            10,
          ),
        ),
        // Polegar.
        ball(
          [-size * 0.95, -size * 0.6, size * 0.45],
          [size * 0.5, size * 0.32, size * 0.34],
          paint,
        ),
      );
    case 'webbed':
      return join(
        palm(1, 0.7),
        ...[-1, 0, 1].map((finger) =>
          join(
            tube(
              [
                [finger * size * 0.3, -size * 0.6, 0],
                [finger * size * 1.1, -size * (1.6 - Math.abs(finger) * 0.2), size * 0.3],
              ],
              size * 0.26,
              paint,
              4,
            ),
            ball(
              [finger * size * 1.15, -size * (1.7 - Math.abs(finger) * 0.2), size * 0.32],
              size * 0.42,
              paint,
              10,
            ),
          ),
        ),
      );
  }
}

/** Prende a peça às duas juntas do braço: ela dobra no cotovelo e sobe com o ombro. */
export function held(side: number, geometry: BufferGeometry, shape: ArmShape = {}): BufferGeometry {
  const { shoulder = SHOULDER, elbow = ELBOW } = shape;
  return joint(
    joint(geometry, 'hand', mirrored(elbow, side), side),
    'arm',
    mirrored(shoulder, side),
    side,
  );
}

/** Quem gira é a coreografia; o eixo só diz de que lado é o braço. */
const joint = (geometry: BufferGeometry, limb: Limb, at: Point, side: number, length = 14) =>
  rig(geometry, limb, { at, axis: [side, 0, 0], length });

/** Braço com ombro, cotovelo e mão, solto ao lado do corpo. Quem o mexe é a coreografia. */
export function arm(side: number, paint: Paint, shape: ArmShape = {}): BufferGeometry {
  const {
    shoulder = SHOULDER,
    elbow = ELBOW,
    wrist = WRIST,
    thick = 11,
    hand = 'paw',
    glove = paint,
  } = shape;
  const [from, bend, end] = [shoulder, elbow, wrist].map((point) => mirrored(point, side));
  const forward = new Vector3(...end).sub(new Vector3(...bend)).normalize();
  const palm = handOf(hand, thick * 1.12, glove);
  if (side < 0) mirror(palm);
  palm.applyQuaternion(new Quaternion().setFromUnitVectors(DOWN, forward)).translate(...end);
  const upper = tube([from, bend], thick, paint, 6);
  const lower = joint(join(tube([bend, end], thick * 0.94, paint, 6), palm), 'hand', bend, side);
  return joint(join(upper, lower), 'arm', from, side);
}

export const arms = (paint: Paint, shape?: ArmShape): BufferGeometry[] =>
  [-1, 1].map((side) => arm(side, paint, shape));

/** Espelha a malha sem a virar do avesso. */
function mirror(geometry: BufferGeometry): void {
  geometry.scale(-1, 1, 1);
  const faces = geometry.index?.array ?? [];
  for (let face = 0; face < faces.length; face += 3) {
    [faces[face], faces[face + 1]] = [faces[face + 1], faces[face]];
  }
}
