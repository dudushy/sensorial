import { Random } from '../show/random';
import { plateau, smooth } from './easing';
import type { DanceStyle } from '../show/score';
import { Arms, GESTURES, Gesture } from './gestures';
import { STEPS, STEP_ENERGY, STEP_GESTURES, STEP_KINDS, StepKind } from './steps';

/** Espaço livre em volta do personagem, para dançar sem encostar nos vizinhos. */
export interface Room {
  x: number;
  up: number;
}

/** Diferença em relação ao personagem parado. */
export interface Pose {
  dx: number;
  dy: number;
  /** Inclinação para os lados, em radianos. */
  angle: number;
  /** Inclinação para a frente e para os lados do rosto, em radianos. */
  tiltX: number;
  tiltY: number;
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
  /** O que fazem os braços, em quem tem. */
  gesture: Gesture;
}

type MoveFunction = (
  progress: number,
  room: Room,
  size: number,
  move: Move,
  counts: number,
) => Partial<Pose>;

const { PI, sin, cos, min } = Math;
const TURN = PI * 2;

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
 * Passos de dança. Todos começam e terminam com o personagem em pé e parado
 * (ou depois de uma volta completa), então qualquer um emenda no outro.
 */
const FLOATING = {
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
  /** Twist: o rosto vai de um lado para o outro. */
  twist: (progress, _room, _size, { direction, amount }) => {
    const envelope = sin(PI * progress);
    return {
      tiltY: direction * 0.6 * sin(TURN * 2 * progress) * envelope * amount,
      ...squashed(0.05 * sin(TURN * 4 * progress) * envelope),
    };
  },
  /** Diz que sim com o corpo todo. */
  nod: (progress, _room, _size, { amount }) => ({
    tiltX: 0.4 * sin(TURN * 2 * progress) * sin(PI * progress) * amount,
  }),
  /** Pulo de estrela: cresce e se abre no alto. */
  starJump: (progress, room, _size, { direction, amount }) => {
    const { height, squash } = jump(progress, 0.16);
    const body = squash
      ? squashed(squash * 0.12)
      : { scaleX: 1 + 0.07 * height, scaleY: 1 + 0.07 * height };
    return { dy: -room.up * height * amount, angle: direction * 0.3 * height, ...body };
  },
  /** Sobe em espiral girando e desce. */
  swirl: (progress, room, _size, { direction, amount }) => ({
    dx: direction * room.x * 0.8 * sin(TURN * 2 * progress) * sin(PI * progress),
    dy: -room.up * plateau(progress, 0.45) * amount,
    turn: direction * TURN * smooth(progress),
  }),
  /** Passinhos leves para o lado e de volta. */
  tiptoe: (progress, room, size, { direction, amount }) => {
    const envelope = sin(PI * progress);
    return {
      dx: direction * room.x * envelope ** 2,
      dy: -min(room.up, size * 0.12) * sin(PI * 6 * progress) ** 2 * envelope * amount,
      angle: direction * 0.14 * sin(PI * 6 * progress) * envelope,
    };
  },
  /** Bate como um coração. */
  heartbeat: (progress, _room, _size, { amount }) => {
    const beat = sin(TURN * 2 * progress) ** 2 * (0.6 + 0.4 * sin(TURN * 4 * progress));
    const scale = 1 + 0.08 * beat * amount;
    return { scaleX: scale, scaleY: scale };
  },
  /** Pião perdendo o equilíbrio: o corpo desenha um círculo. */
  spinningTop: (progress, _room, _size, { direction, amount }) => {
    const envelope = 0.32 * sin(PI * progress) * amount;
    return {
      angle: direction * envelope * sin(TURN * 2 * progress),
      tiltX: envelope * cos(TURN * 2 * progress),
    };
  },
  /** Vai e volta em arco, como em um balanço de parque. */
  swing: (progress, room, _size, { direction, amount }) => {
    const arc = sin(TURN * progress) * smooth(progress * 5) * smooth((1 - progress) * 5);
    return {
      dx: direction * room.x * arc,
      dy: -min(room.up, room.x) * 0.5 * arc ** 2 * amount,
      angle: direction * 0.38 * arc,
    };
  },
  /** Rebola: o corpo vai para um lado e se inclina para o outro. */
  hula: (progress, room, _size, { direction, amount }) => {
    const swing = sin(TURN * 3 * progress) * sin(PI * progress);
    return {
      dx: direction * room.x * 0.4 * swing,
      angle: -direction * 0.2 * swing * amount,
      ...squashed(0.04 * swing ** 2),
    };
  },
  /** Vira o rosto, envergonhado, e volta com um salto de alegria. */
  peek: (progress, _room, _size, { direction, amount }) => {
    const pop = sin(PI * smooth((progress - 0.68) / 0.32));
    return {
      tiltY: direction * 1.25 * plateau(min(1, progress / 0.75), 0.32) * (0.6 + 0.4 * amount),
      scaleX: 1 + 0.09 * pop,
      scaleY: 1 + 0.09 * pop,
    };
  },
  /** Quica como uma bola, cada vez mais baixo. */
  bounce: (progress, room, size, { amount }) => {
    const { height, squash } = jump((progress * 3) % 1, 0.2);
    const energy = 1 - 0.3 * min(2, Math.floor(progress * 3));
    return {
      dy: -min(room.up, size * 0.6) * height * energy * amount,
      ...squashed(squash * 0.14 * energy),
    };
  },
  /** Desliza para o lado, como no gelo, e volta. */
  glide: (progress, room, _size, { direction, amount }) => ({
    dx: direction * room.x * plateau(progress, 0.42),
    angle: direction * 0.24 * sin(TURN * progress) * amount,
    tiltY: direction * 0.4 * sin(TURN * progress) * amount,
  }),
  /** Espreguiça para um lado e depois para o outro. */
  stretch: (progress, _room, _size, { direction, amount }) => {
    const side = sin(TURN * progress);
    const reach = 0.11 * side ** 2 * amount;
    return { angle: direction * 0.3 * side * amount, scaleX: 1 - reach * 0.6, scaleY: 1 + reach };
  },
} satisfies Record<string, MoveFunction>;
type FloatingKind = keyof typeof FLOATING;

const MOVES = { ...FLOATING, ...STEPS };
export type MoveKind = keyof typeof MOVES;
export const MOVE_KINDS = Object.keys(MOVES) as MoveKind[];
const FLOATING_KINDS = Object.keys(FLOATING) as FloatingKind[];

/** Passos no lugar, para quem está ouvindo a pergunta dos outros. */
export const RESTING: MoveKind[] = [
  'sway',
  'nod',
  'twist',
  'heartbeat',
  'tiptoe',
  'hula',
  'peek',
  'stretch',
];

/** Giros de 360 graus são a atração principal: saem com mais frequência. */
export const FAVORITES: MoveKind[] = [
  'swirl',
  'somersault',
  'travelingSomersault',
  'loop',
  'spin',
  'roll',
];

/** Passos de cada dança no palco. */
export const DANCE_STEPS: Record<DanceStyle, readonly MoveKind[]> = {
  party: [
    ...(['stepTouch', 'march', 'boxStep', 'grapevine', 'chaCha', 'twistDown', 'pop'] as const),
    ...(['shimmy', 'robot', 'bodyWave', 'clapJump', 'moonwalk', 'sprinkler'] as const),
    ...(['discoPoint', 'charleston', 'highKick', 'hula', 'hops'] as const),
  ],
  tango: ['tangoWalk', 'lunge', 'tangoWalk', 'dip', 'pirouette', 'twist', 'chaCha'],
  waltz: ['waltzStep', 'pirouette', 'waltzStep', 'sway', 'dip', 'curtsy', 'bourree'],
  ballet: ['plie', 'arabesque', 'pirouette', 'jete', 'bourree', 'curtsy', 'waltzStep'],
};
/** Auge da dança: a volta, o salto ou a pose que todos fazem juntos. */
export const DANCE_FINALES: Record<DanceStyle, readonly MoveKind[]> = {
  party: ['clapJump', 'pirouette', 'jete', 'somersault', 'starJump', 'highKick'],
  tango: ['pirouette', 'dip', 'lunge'],
  waltz: ['pirouette', 'dip'],
  ballet: ['jete', 'pirouette', 'arabesque'],
};
/** O que faz quem assiste ao solo de outro: marca o tempo sem sair do lugar. */
export const WATCHING: readonly MoveKind[] = ['stepTouch', 'march', 'pop'];
export const WATCHING_GESTURE: Gesture = 'clap';

const FLOATING_ENERGY: Record<FloatingKind, number> = {
  somersault: 1,
  travelingSomersault: 1,
  loop: 0.9,
  swirl: 0.85,
  starJump: 0.85,
  hops: 0.8,
  bounce: 0.75,
  roll: 0.7,
  figureEight: 0.65,
  orbit: 0.6,
  swing: 0.6,
  spin: 0.5,
  hula: 0.45,
  glide: 0.4,
  jelly: 0.4,
  sway: 0.35,
  tiptoe: 0.35,
  twist: 0.35,
  balloon: 0.3,
  spinningTop: 0.3,
  peek: 0.2,
  stretch: 0.2,
  greet: 0.2,
  nod: 0.15,
  heartbeat: 0.1,
};
/** Quanto cada passo agita a tela, de 0 a 1. */
export const MOVE_ENERGY: Record<MoveKind, number> = { ...FLOATING_ENERGY, ...STEP_ENERGY };

/** Braços de quem voa: abertos nos giros e saltos, soltos no resto. */
const FLOATING_GESTURES: Partial<Record<FloatingKind, readonly Gesture[]>> = {
  somersault: ['tuck', 'fly'],
  travelingSomersault: ['tuck', 'fly'],
  loop: ['fly'],
  orbit: ['fly', 'wave'],
  spin: ['fly', 'fifth'],
  roll: ['fifth', 'fly'],
  swirl: ['fly', 'fifth'],
  starJump: ['fly', 'up'],
  hops: ['up', 'clap'],
  bounce: ['pump', 'up'],
  balloon: ['fifth', 'fly'],
  greet: ['hello'],
  hula: ['hips', 'wave'],
  swing: ['sway'],
  sway: ['sway', 'wave'],
  figureEight: ['wave', 'fly'],
  nod: ['clap', 'hello'],
  tiptoe: ['second', 'hips'],
  stretch: ['up', 'sway'],
};
const isStep = (kind: MoveKind): kind is StepKind => kind in STEPS;
const gesturesOf = (kind: MoveKind): readonly Gesture[] =>
  isStep(kind) ? STEP_GESTURES[kind] : (FLOATING_GESTURES[kind] ?? ['loose', 'walk']);
export { STEP_KINDS };

/** `vigor`, de 0 a 1, puxa o sorteio para passos calmos ou agitados. */
export function randomMove(random: Random, kinds?: readonly MoveKind[], vigor = 0.6): Move {
  const pool = kinds ?? (random.chance(0.2 + 0.6 * vigor) ? FAVORITES : FLOATING_KINDS);
  const mismatch = (kind: MoveKind) => Math.abs(MOVE_ENERGY[kind] - vigor);
  const first = random.pick(pool),
    second = random.pick(pool);
  const kind = mismatch(first) <= mismatch(second) ? first : second;
  return {
    kind,
    direction: random.chance(0.5) ? 1 : -1,
    // Com mais frequência no eixo em que o rosto fica sempre à vista. No chão, só em pé.
    axis: isStep(kind) ? 'y' : random.pick(['z', 'z', 'x', 'x', 'y'] as const),
    amount: random.range(0.6, 1),
    gesture: random.pick(gesturesOf(kind)),
  };
}

/** Braços no instante do passo. O gesto entra e sai aos poucos: ver `Motion`. */
export const armsOf = (move: Move, progress: number, counts: number): Arms =>
  GESTURES[move.gesture](progress * counts);

export function poseOf(move: Move, progress: number, room: Room, size: number, counts = 8): Pose {
  const perform: MoveFunction = MOVES[move.kind];
  return {
    dx: 0,
    dy: 0,
    angle: 0,
    tiltX: 0,
    tiltY: 0,
    turn: 0,
    scaleX: 1,
    scaleY: 1,
    ...perform(progress, room, size, move, counts),
  };
}
