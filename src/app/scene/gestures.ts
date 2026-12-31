import type { ArmPose } from './motion';

/** Braço esquerdo e direito. */
export type Arms = readonly [ArmPose, ArmPose];

const { PI, sin, cos, max } = Math;

const arm = (raise = 0, reach = 0, bend = 0, curl = 0): ArmPose => ({ raise, reach, bend, curl });
const both = (pose: ArmPose): Arms => [pose, pose];

/** De 0 a 1 e de volta em cada contagem, com o auge no tempo forte. */
const hit = (count: number): number => (0.5 + 0.5 * cos(2 * PI * count)) ** 2;
/** De -1 a 1: passa de um lado ao outro a cada contagem, e segura um instante em cada um. */
export const alternate = (count: number): number => {
  const wave = cos(PI * count);
  return wave * (1.5 - 0.5 * wave * wave);
};

/**
 * Gestos dos braços, em função da contagem da música. Contagem inteira é tempo forte: a palma
 * bate, o punho sobe e a mão aponta exatamente nela.
 */
export const GESTURES = {
  /** Solto ao lado do corpo, no balanço. */
  loose: (count) => {
    const swing = alternate(count / 2) * 0.18;
    return [arm(0.18 + swing), arm(0.18 - swing)];
  },
  /** Como quem anda: um vai à frente quando o outro volta. */
  walk: (count) => {
    const swing = alternate(count);
    return [arm(0.1, 0.45 * swing, 0.5), arm(0.1, -0.45 * swing, 0.5)];
  },
  /** Palmas na altura do rosto. */
  clap: (count) => {
    const shut = hit(count);
    return both(arm(0.85 + 0.25 * shut, 0.5, 0.3, 0.35 + 0.95 * shut));
  },
  /** Braços para o alto, balançando juntos. */
  sway: (count) => {
    const lean = alternate(count / 2) * 0.32;
    return [arm(1.35 + lean, 0, 0, -0.15), arm(1.35 - lean, 0, 0, -0.15)];
  },
  /** Festa: os dois para cima no tempo forte. */
  up: (count) => both(arm(1.1 + 0.4 * hit(count), 0, 0, 0.1 - 0.3 * hit(count))),
  /** Um punho de cada vez. */
  pump: (count) => {
    const left = max(0, alternate(count)),
      right = max(0, -alternate(count));
    return [arm(0.35 + 1.15 * left, 0, 0, 0.5), arm(0.35 + 1.15 * right, 0, 0, 0.5)];
  },
  /** Mãos na cintura. */
  hips: () => both(arm(0.62, 0, 0, -1.35)),
  /** Uma mão na cintura e a outra apontando para o alto e para o chão. */
  point: (count) => {
    const high = 0.5 + 0.5 * alternate(count / 2);
    return [arm(0.62, 0, 0, -1.35), arm(0.15 + 1.4 * high, 0, 0, -0.1)];
  },
  /** Aspersor de jardim: um braço atrás da cabeça e o outro varre em pulinhos. */
  sprinkler: (count) => {
    const step = (Math.floor(count) % 4) + 0.5 + 0.5 * alternate(count + 1);
    return [arm(1.45, 0, 0, 1.2), arm(0.75, 0.25 + step * 0.22, 0, -0.1)];
  },
  /** Robô: ângulos retos, um braço de cada vez. */
  robot: (count) => {
    const phase = Math.floor(count) % 4;
    const left = phase === 1 || phase === 2,
      right = phase >= 2;
    return [arm(0.85, 0, 0, left ? 1.45 : -1.2), arm(0.85, 0, 0, right ? 1.45 : -1.2)];
  },
  /** Onda que passa de uma mão à outra. */
  wave: (count) => {
    const at = (delay: number) => sin(PI * (count - delay));
    return [
      arm(0.85 + 0.35 * at(0.4), 0, 0, 0.4 * at(0)),
      arm(0.85 + 0.35 * at(1), 0, 0, 0.4 * at(1.4)),
    ];
  },
  /** Ombrinhos: braços abertos, tremendo no dobro do tempo. */
  shimmy: (count) => {
    const shake = 0.2 * sin(2 * PI * count);
    return [arm(0.7 + shake, 0.3), arm(0.7 - shake, 0.3)];
  },
  /** Acena para a plateia. */
  hello: (count) => [arm(0.15), arm(1.4, 0, 0, 0.35 * alternate(count))],
  /** Primeira posição do balé: um círculo à frente do corpo. */
  first: () => both(arm(0.45, 0.55, 0.35, -0.45)),
  /** Segunda posição: braços abertos, em linha suave. */
  second: (count) => both(arm(0.92 + 0.05 * sin((PI * count) / 4), 0.1, 0, -0.12)),
  /** Quinta posição: um círculo acima da cabeça. */
  fifth: () => both(arm(1.38, 0, 0, 0.62)),
  /** Do primeiro ao alto, abrindo pelos lados, em oito contagens. */
  portDeBras: (count) => {
    const lift = 0.5 - 0.5 * cos((PI * count) / 4);
    return both(arm(0.25 + 1.13 * lift, 0.45 * (1 - lift), 0.2 * (1 - lift), -0.3 + 0.9 * lift));
  },
  /** Arabesco: um braço à frente e o outro para trás. */
  arabesque: () => [arm(0.85, 0, 0, -0.1), arm(1.15, 0.45, 0, 0)],
  /** Abraço de dança de salão: uma mão no ombro do par e a outra estendida, na mão dele. */
  hold: () => [arm(0.5, 1.05, 0.25), arm(0.95, 0.5, 0.1)],
  /** Um braço para o alto, no fim da frase do tango. */
  flourish: (count) => [arm(0.62, 0, 0, -1.35), arm(1.1 + 0.4 * hit(count / 2), 0, 0, 0.55)],
  /** No ar: braços bem abertos. */
  fly: (count) => both(arm(1.15 + 0.15 * sin(2 * PI * count), 0, 0, -0.1)),
  /** Encolhidos, para girar. */
  tuck: () => both(arm(0.3, 0.75, 0.75, -0.2)),
} satisfies Record<string, (count: number) => Arms>;

export type Gesture = keyof typeof GESTURES;
