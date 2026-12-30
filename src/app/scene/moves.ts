import { Random } from '../show/random';

/** Espaço livre em volta da fruta, para dançar sem encostar nas vizinhas. */
export interface Room {
  x: number;
  up: number;
}

/** Diferença em relação à fruta parada. */
export interface Pose {
  dx: number;
  dy: number;
  /** Inclinação para os lados, em radianos. */
  angle: number;
  /** Volta completa, no eixo sorteado para o passo. */
  turn: number;
  scaleX: number;
  scaleY: number;
}

export interface Move {
  kind: MoveKind;
  direction: 1 | -1;
  /** Eixo da volta completa: x é cambalhota, y é pirueta e z é estrelinha. */
  axis: 'x' | 'y' | 'z';
  /** Intensidade, de 0 a 1. */
  amount: number;
}

type MoveFunction = (progress: number, room: Room, size: number, move: Move) => Partial<Pose>;

const { PI, sin, cos, min } = Math;
const TURN = PI * 2;

/** Começa e termina parado, para nada ter tranco. */
export const smooth = (value: number): number => {
  const clamped = Math.min(1, Math.max(0, value));
  return clamped * clamped * (3 - 2 * clamped);
};

/** Sobe, segura e desce, de 0 a 1 e de volta a 0. */
const plateau = (progress: number, ramp: number): number =>
  smooth(progress / ramp) * smooth((1 - progress) / ramp);

const squashed = (amount: number): Partial<Pose> => ({
  scaleX: 1 + amount * 0.7,
  scaleY: 1 - amount,
});

/** Pulo com impulso, voo e pouso. `ground` é a fração do tempo em cada ponta, no chão. */
function jump(progress: number, ground: number): { height: number; air: number; squash: number } {
  if (progress < ground) return { height: 0, air: 0, squash: sin((PI * progress) / ground) };
  if (progress > 1 - ground) {
    return { height: 0, air: 1, squash: sin((PI * (1 - progress)) / ground) };
  }
  const air = (progress - ground) / (1 - ground * 2);
  return { height: 4 * air * (1 - air), air, squash: 0 };
}

/**
 * Passos de dança. Todos começam e terminam com a fruta em pé e parada
 * (ou depois de uma volta completa), então qualquer um emenda no outro.
 */
const MOVES = {
  /** Cambalhota de 360 graus no ar. */
  somersault: (progress, room, _size, { direction, amount }) => {
    const { height, air, squash } = jump(progress, 0.1);
    return {
      dy: -room.up * height * amount,
      turn: direction * TURN * smooth(air),
      ...squashed(squash * 0.13),
    };
  },
  /** Cambalhota no ar passeando para o lado e voltando. */
  travelingSomersault: (progress, room, _size, { direction, amount }) => {
    const { height, air, squash } = jump(progress, 0.1);
    return {
      dx: direction * room.x * sin(PI * smooth(air)),
      dy: -room.up * height * amount,
      turn: direction * TURN * smooth(air),
      ...squashed(squash * 0.12),
    };
  },
  /** Gira no lugar. */
  spin: (progress, _room, _size, { direction }) => {
    const shrink = 1 - 0.07 * sin(PI * progress);
    return { turn: direction * TURN * smooth(progress), scaleX: shrink, scaleY: shrink };
  },
  /** Rola para o lado e volta. */
  roll: (progress, room, _size, { direction }) => ({
    dx: direction * room.x * sin(PI * smooth(progress)),
    turn: direction * TURN * smooth(progress),
  }),
  /** Faz um círculo no ar enquanto gira. */
  loop: (progress, room, _size, { direction, amount }) => {
    const turn = TURN * smooth(progress);
    return {
      dx: direction * room.x * sin(turn) * amount,
      dy: (-room.up / 2) * (1 - cos(turn)) * amount,
      turn: direction * turn,
    };
  },
  /** Faz um círculo no ar sem girar. */
  orbit: (progress, room, _size, { direction, amount }) => {
    const turn = TURN * smooth(progress);
    return {
      dx: direction * room.x * sin(turn) * amount,
      dy: (-room.up / 2) * (1 - cos(turn)) * amount,
      angle: direction * 0.25 * sin(turn),
    };
  },
  /** Dois pulinhos inclinando para os lados. */
  hops: (progress, room, size, { direction, amount }) => {
    const { height, squash } = jump((progress * 2) % 1, 0.18);
    return {
      dy: -min(room.up, size * 0.7) * height * amount,
      angle: direction * 0.22 * sin(TURN * progress),
      ...squashed(squash * 0.1),
    };
  },
  /** Balança como um pêndulo. */
  sway: (progress, room, _size, { direction, amount }) => {
    const swing = sin(TURN * 2 * progress) * sin(PI * progress);
    return { dx: direction * room.x * swing * 0.6, angle: direction * 0.42 * swing * amount };
  },
  /** Gelatina: achata e estica. */
  jelly: (progress, _room, _size, { amount }) =>
    squashed(0.13 * sin(TURN * 3 * progress) * sin(PI * progress) * amount),
  /** Sobe como um balão, flutua e desce. */
  balloon: (progress, room, _size, { direction, amount }) => {
    const lift = plateau(progress, 0.42);
    const puff = 1 + 0.07 * lift;
    return {
      dy: -room.up * lift * amount,
      angle: direction * 0.16 * sin(TURN * 2 * progress) * lift,
      scaleX: puff,
      scaleY: puff,
    };
  },
  /** Desenha um oito deitado. */
  figureEight: (progress, room, _size, { direction, amount }) => {
    const turn = TURN * smooth(progress);
    return {
      dx: direction * room.x * sin(turn),
      dy: -room.up * 0.5 * sin(turn) ** 2 * amount,
      angle: direction * 0.2 * sin(turn * 2),
    };
  },
  /** Faz uma reverência para o público. */
  greet: (progress, _room, _size, { direction, amount }) => {
    const bend = plateau(progress, 0.35);
    return { angle: direction * 0.45 * bend * amount, ...squashed(0.07 * bend) };
  },
} satisfies Record<string, MoveFunction>;

export type MoveKind = keyof typeof MOVES;
export const MOVE_KINDS = Object.keys(MOVES) as MoveKind[];

/** Giros de 360 graus são a atração principal: saem com mais frequência. */
const FAVORITES: MoveKind[] = ['somersault', 'travelingSomersault', 'loop', 'spin', 'roll'];

export function randomMove(random: Random): Move {
  return {
    kind: random.pick(random.chance(0.62) ? FAVORITES : MOVE_KINDS),
    direction: random.chance(0.5) ? 1 : -1,
    // Com mais frequência no eixo em que o rosto fica sempre à vista.
    axis: random.pick(['z', 'z', 'x', 'x', 'y'] as const),
    amount: random.range(0.6, 1),
  };
}

export function poseOf(move: Move, progress: number, room: Room, size: number): Pose {
  const perform: MoveFunction = MOVES[move.kind];
  return {
    dx: 0,
    dy: 0,
    angle: 0,
    turn: 0,
    scaleX: 1,
    scaleY: 1,
    ...perform(progress, room, size, move),
  };
}
