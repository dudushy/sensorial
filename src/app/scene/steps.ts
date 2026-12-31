import { plateau, smooth } from './easing';
import { Gesture, alternate } from './gestures';
import type { Move, Pose, Room } from './moves';

type Step = (
  progress: number,
  room: Room,
  size: number,
  move: Move,
  /** Contagens que o passo dura: inteira é tempo forte da música. */
  counts: number,
) => Partial<Pose>;

const { PI, sin, cos, abs, min, max, floor } = Math;
const TURN = PI * 2;

/** Sai do repouso na primeira contagem e volta a ele na última. */
const within = (progress: number, counts: number): number => plateau(progress, 1 / counts);
/** Passos de um lugar ao outro: um por contagem, com o pé parado no tempo forte. */
const walk = (count: number): number => floor(count) + smooth(count % 1);
/** Vai e volta em `period` contagens, de 0 a 1 e a 0, passo a passo. */
const there = (count: number, period: number): number => {
  const at = walk(count) % period;
  return 1 - abs(1 - (2 * at) / period);
};
/** Joelhos: dobra no tempo forte e estica no meio. */
const knees = (count: number, depth: number): Partial<Pose> => {
  const bend = (0.5 + 0.5 * cos(TURN * count)) * depth;
  return { scaleX: 1 + bend * 0.6, scaleY: 1 - bend };
};
/** O mesmo a cada dois tempos: agacha em um e voa no seguinte. */
const crouch = (count: number, depth: number) => knees(count / 2, depth);
/** Pulinho entre dois tempos fortes. */
const hop = (count: number): number => sin(PI * (count % 1)) ** 2;

/**
 * Passos no chão, contados no tempo da música. Começam e terminam em pé e parados, como os
 * outros, para qualquer um emendar em qualquer outro.
 */
export const STEPS = {
  /** Dois para lá, dois para cá. */
  stepTouch: (progress, room, _size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    return {
      dx: direction * room.x * (2 * there(count, 4) - 1) * hold * amount,
      angle: direction * 0.13 * alternate(count / 2) * hold,
      ...knees(count, 0.07 * hold),
    };
  },
  /** Marcha: o peso troca de pé a cada tempo. */
  march: (progress, room, size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    return {
      dy: -min(room.up, size * 0.05) * hop(count) * hold,
      angle: direction * 0.12 * alternate(count) * hold * amount,
      ...knees(count, 0.05 * hold),
    };
  },
  /** Quadrado no chão: lado, frente, lado, trás. */
  boxStep: (progress, room, _size, { direction }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    const side = walk(count) % 4;
    const x = min(1, side, 4 - side) * 2 - 1,
      near = smooth(side - 1) - smooth(side - 3);
    return {
      dx: direction * room.x * x * hold * 0.8,
      tiltY: direction * 0.3 * x * hold,
      tiltX: 0.12 * near * hold,
      ...knees(count, 0.06 * hold),
    };
  },
  /** Cruza e abre os pés andando para o lado, e volta. */
  grapevine: (progress, room, size, { direction }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    return {
      dx: direction * room.x * there(count, 8) * hold,
      dy: -min(room.up, size * 0.04) * hop(count) * hold,
      tiltY: direction * 0.42 * alternate(count) * hold,
      ...knees(count, 0.05 * hold),
    };
  },
  /** Um, dois, cha-cha-chá. */
  chaCha: (progress, room, _size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    // Dois passos lentos e três rápidos em cada compasso.
    const quick = count % 4 > 2 ? 2 : 1;
    return {
      dx: direction * room.x * 0.7 * (2 * there(count, 4) - 1) * hold,
      angle: -direction * 0.17 * alternate(count * quick) * hold * amount,
      ...knees(count * quick, 0.05 * hold),
    };
  },
  /** Twist: gira o quadril descendo até o chão e sobe de volta. */
  twistDown: (progress, _room, _size, { direction, amount }, counts) => {
    const low = plateau(progress, 0.4) * 0.2 * amount;
    return {
      tiltY: direction * 0.5 * sin(PI * progress * counts) * within(progress, counts),
      scaleX: 1 + low * 0.5,
      scaleY: 1 - low,
    };
  },
  /** Batida seca de corpo inteiro no tempo forte. */
  pop: (progress, _room, _size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    const snap = 0.5 + 0.5 * cos(TURN * count);
    return {
      tiltY: direction * 0.32 * alternate(count / 2) * hold,
      scaleX: 1 + 0.07 * snap ** 2 * hold * amount,
      scaleY: 1 + 0.09 * (snap ** 2 - 0.4) * hold * amount,
    };
  },
  /** Treme os ombros, inclinado para a frente e para trás. */
  shimmy: (progress, _room, _size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    return {
      tiltX: 0.2 * alternate(count / 4) * hold,
      tiltY: direction * 0.16 * sin(TURN * count) * hold * amount,
      ...knees(count, 0.04 * hold),
    };
  },
  /** Robô: vira de uma vez, para e vira de novo. */
  robot: (progress, _room, _size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    const at = (floor(count) + smooth((count % 1) * 2.4)) % 4;
    const turned = min(at, 4 - at) - 1;
    return {
      tiltY: direction * 0.5 * turned * hold * amount,
      angle: direction * 0.08 * (at % 2 > 1 ? 2 - (at % 2) : at % 2) * hold,
    };
  },
  /** Onda que sobe pelo corpo. */
  bodyWave: (progress, _room, _size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts) * amount;
    const wave = sin(PI * count);
    return {
      tiltX: 0.26 * wave * hold,
      angle: direction * 0.1 * sin((PI * count) / 2) * hold,
      scaleX: 1 - 0.05 * sin(PI * count + 1) * hold,
      scaleY: 1 + 0.08 * sin(PI * count + 1) * hold,
    };
  },
  /** Pula nos tempos ímpares, e bate palma no alto. */
  clapJump: (progress, room, size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    const air = count % 2 > 1 ? hop(count) : 0;
    return {
      dy: -min(room.up, size * 0.24) * air * hold * amount,
      angle: direction * 0.1 * alternate(count / 2) * hold,
      ...crouch(count, 0.12 * hold),
    };
  },
  /** Desliza de costas para um lado e volta. */
  moonwalk: (progress, room, _size, { direction }, counts) => {
    const hold = within(progress, counts);
    const count = progress * counts;
    return {
      dx: -direction * room.x * plateau(progress, 0.45),
      tiltY: direction * 0.85 * plateau(progress, 0.22),
      tiltX: 0.08 * alternate(count) * hold,
      ...knees(count, 0.04 * hold),
    };
  },
  /** Aspersor: gira o corpo em pulinhos e volta de uma vez. */
  sprinkler: (progress, _room, _size, { direction }, counts) => {
    const count = progress * counts;
    return {
      tiltY: direction * (0.7 * there(count, 8) - 0.25) * within(progress, counts),
      ...knees(count, 0.06 * within(progress, counts)),
    };
  },
  /** Discoteca: quadril para um lado, mão para o outro. */
  discoPoint: (progress, room, _size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    return {
      dx: direction * room.x * 0.35 * alternate(count / 2) * hold,
      angle: direction * 0.2 * alternate(count / 2) * hold * amount,
      ...knees(count, 0.06 * hold),
    };
  },
  /** Charleston: chuta para a frente e para trás. */
  charleston: (progress, room, size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    return {
      dy: -min(room.up, size * 0.07) * hop(count) * hold,
      tiltX: -0.24 * alternate(count) * hold * amount,
      tiltY: direction * 0.24 * alternate(count / 2) * hold,
    };
  },
  /** Chute de cancã: recua o corpo e sobe no tempo forte. */
  highKick: (progress, room, size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    const kick = count % 2 > 1 ? hop(count) : 0;
    return {
      dy: -min(room.up, size * 0.1) * kick * hold,
      angle: direction * 0.24 * kick * hold * amount * (count % 4 > 2 ? -1 : 1),
      ...crouch(count, 0.09 * hold),
    };
  },

  /** Pirueta: prepara, dá duas voltas de pé e para de frente. */
  pirouette: (progress, _room, _size, { direction }) => {
    const spin = smooth((progress - 0.11) / 0.78);
    const ready =
      plateau(min(1, progress / 0.24), 0.5) + plateau(max(0, progress - 0.8) / 0.2, 0.5);
    const tall = sin(PI * spin);
    return {
      turn: direction * TURN * 2 * spin,
      scaleX: 1 + 0.06 * ready - 0.05 * tall,
      scaleY: 1 - 0.12 * ready + 0.07 * tall,
    };
  },
  /** Plié: desce devagar com as costas retas e sobe na ponta. */
  plie: (progress, _room, _size, { amount }) => {
    const bend = sin(TURN * progress) * sin(PI * progress);
    return { scaleX: 1 + 0.1 * bend * amount, scaleY: 1 - 0.18 * bend * amount };
  },
  /** Arabesco: inclina-se inteiro sobre um pé e segura. */
  arabesque: (progress, room, _size, { direction, amount }) => {
    const hold = plateau(progress, 0.32);
    return {
      dx: direction * room.x * 0.3 * hold,
      angle: direction * 0.42 * hold * amount,
      tiltY: direction * 0.35 * hold,
      scaleY: 1 + 0.05 * hold,
    };
  },
  /** Grande salto: corre, voa em arco com os braços abertos e pousa. */
  jete: (progress, room, size, { direction, amount }) => {
    const flight = min(1, max(0, (progress - 0.3) / 0.4));
    const across = 0.5 - 0.5 * cos(TURN * smooth(progress));
    const land = plateau(min(1, max(0, (progress - 0.7) / 0.2)), 0.5);
    const press = plateau(min(1, max(0, (progress - 0.12) / 0.18)), 0.5);
    return {
      dx: direction * room.x * across,
      dy: -min(room.up, size * 0.42) * 4 * flight * (1 - flight) * amount,
      angle: direction * 0.2 * sin(PI * flight) - direction * 0.1 * press,
      scaleX: 1 + 0.07 * (land + press),
      scaleY: 1 - 0.13 * (land + press),
    };
  },
  /** Na ponta dos pés: passinhos miúdos de um lado ao outro. */
  bourree: (progress, room, size, { direction }, counts) => {
    const hold = within(progress, counts);
    return {
      dx: direction * room.x * sin(TURN * smooth(progress)),
      dy: -min(room.up, size * 0.03) * sin(TURN * progress * counts) ** 2 * hold,
      angle: direction * 0.07 * cos(TURN * smooth(progress)) * hold,
      scaleY: 1 + 0.05 * hold,
    };
  },
  /** Agradece: um pé atrás e o corpo desce. */
  curtsy: (progress, _room, _size, { direction, amount }) => {
    const bow = plateau(progress, 0.36);
    return {
      tiltX: 0.42 * bow * amount,
      tiltY: direction * 0.2 * bow,
      scaleX: 1 + 0.05 * bow,
      scaleY: 1 - 0.12 * bow,
    };
  },

  /** Valsa: um tempo desce, dois sobem, de um lado ao outro. */
  waltzStep: (progress, room, size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    const rise = 0.5 - 0.5 * cos(TURN * count);
    return {
      dx: direction * room.x * 0.7 * alternate(count / 2) * hold,
      dy: -min(room.up, size * 0.05) * rise * hold,
      angle: direction * 0.14 * sin(PI * count) * hold * amount,
      ...knees(count, 0.06 * hold),
    };
  },
  /** Tango: anda firme, para, e vira o rosto de uma vez. */
  tangoWalk: (progress, room, _size, { direction, amount }, counts) => {
    const count = progress * counts;
    const hold = within(progress, counts);
    const look = smooth(((count % 4) - 2.7) * 3.3) * smooth((4 - (count % 4)) * 3.3);
    return {
      dx: direction * room.x * there(count, 8) * hold,
      tiltY: direction * 0.58 * look * hold * amount,
      tiltX: 0.07 * hold,
      scaleX: 1 + 0.05 * hold,
      scaleY: 1 - 0.07 * hold,
    };
  },
  /** Corte: afunda o joelho para um lado, segura e volta. */
  lunge: (progress, room, _size, { direction, amount }, counts) => {
    const hold = plateau(progress, 1.5 / counts);
    return {
      dx: direction * room.x * 0.6 * hold,
      angle: -direction * 0.3 * hold * amount,
      tiltY: direction * 0.5 * hold,
      scaleX: 1 + 0.07 * hold,
      scaleY: 1 - 0.16 * hold,
    };
  },
  /** Queda nos braços do par: deita para trás e volta. */
  dip: (progress, _room, _size, { direction, amount }) => {
    const fall = plateau(progress, 0.34);
    return {
      tiltX: -0.38 * fall,
      angle: direction * 0.52 * fall * amount,
      scaleY: 1 - 0.07 * fall,
    };
  },
} satisfies Record<string, Step>;

export type StepKind = keyof typeof STEPS;
export const STEP_KINDS = Object.keys(STEPS) as StepKind[];

/** O que os braços fazem em cada passo. Mais de um: cada coreografia sorteia o seu. */
export const STEP_GESTURES: Record<StepKind, readonly Gesture[]> = {
  stepTouch: ['clap', 'loose', 'sway', 'hips'],
  march: ['walk', 'pump', 'clap'],
  boxStep: ['hips', 'second', 'pump'],
  grapevine: ['clap', 'wave', 'hips'],
  chaCha: ['hips', 'walk', 'wave'],
  twistDown: ['shimmy', 'walk', 'up'],
  pop: ['pump', 'robot', 'up'],
  shimmy: ['shimmy'],
  robot: ['robot'],
  bodyWave: ['wave', 'sway'],
  clapJump: ['clap', 'up'],
  moonwalk: ['walk', 'loose'],
  sprinkler: ['sprinkler'],
  discoPoint: ['point'],
  charleston: ['walk', 'shimmy'],
  highKick: ['hips', 'second'],
  pirouette: ['fifth', 'first', 'tuck'],
  plie: ['portDeBras', 'second'],
  arabesque: ['arabesque'],
  jete: ['fly', 'fifth'],
  bourree: ['fifth', 'portDeBras'],
  curtsy: ['second', 'first'],
  waltzStep: ['second', 'portDeBras'],
  tangoWalk: ['hold', 'flourish'],
  lunge: ['flourish', 'arabesque'],
  dip: ['fly', 'fifth'],
};

/** Quanto cada passo agita a tela, de 0 a 1. */
export const STEP_ENERGY: Record<StepKind, number> = {
  clapJump: 0.95,
  highKick: 0.85,
  charleston: 0.85,
  jete: 0.8,
  pop: 0.8,
  march: 0.75,
  shimmy: 0.75,
  chaCha: 0.72,
  grapevine: 0.7,
  twistDown: 0.7,
  stepTouch: 0.65,
  discoPoint: 0.65,
  boxStep: 0.6,
  pirouette: 0.65,
  robot: 0.55,
  bodyWave: 0.55,
  sprinkler: 0.55,
  moonwalk: 0.5,
  tangoWalk: 0.55,
  waltzStep: 0.45,
  bourree: 0.4,
  lunge: 0.35,
  dip: 0.35,
  arabesque: 0.3,
  plie: 0.25,
  curtsy: 0.2,
};
