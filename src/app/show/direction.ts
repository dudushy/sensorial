import type { Act, DanceStyle, Scene } from './score';

/** Como os holofotes acompanham a dança. Todos andam em compassos inteiros, sem piscar. */
export type LightPlan =
  /** Um só, que passeia devagar: é o das partes calmas. */
  | 'drift'
  /** Todos varrem o palco juntos, de um lado para o outro. */
  | 'sweep'
  /** Partem das pontas, cruzam no meio e voltam. */
  | 'cross'
  /** Acendem um depois do outro. */
  | 'chase'
  /** Crescem e baixam juntos, como quem respira. */
  | 'breathe'
  /** Um forte no meio do palco, os outros quase apagados. */
  | 'solo';

/**
 * O foco de cada parte da música. Ou o palco é da dança, com luz e fundo limpo, ou é dos
 * objetos que passam devagar: os dois ao mesmo tempo só no auge da festa, e bem de leve.
 */
export interface Direction {
  /** Quanto dos objetos do cenário aparece, de 0 a 1. */
  objects: number;
  /** Quanto as luzes seguem a coreografia, de 0 a 1. */
  lights: number;
  plan: LightPlan;
  /** Como o chão se ilumina, quando há dança nele. */
  floor: FloorLight;
}

/** O chão nem sempre está aceso: às vezes só se vê o que os holofotes tocam. */
export interface FloorLight {
  /** Luz própria do piso, de 0 a 1. */
  glow: number;
  /** Quanto as manchas dos holofotes aparecem nele, de 0 a 1. */
  pools: number;
  /** Disco de luz sob cada um, da cor dele: quanto mais escuro o chão, mais ele aparece. */
  discs: number;
}

const DARK: FloorLight = { glow: 0, pools: 0.12, discs: 1 };
const SPOTS: FloorLight = { glow: 0, pools: 1, discs: 0.8 };
const DIM: FloorLight = { glow: 0.3, pools: 0.8, discs: 0.65 };
const BRIGHT: FloorLight = { glow: 1, pools: 1, discs: 0.4 };
const FLOORS: Record<LightPlan, readonly FloorLight[]> = {
  drift: [SPOTS, DIM, DARK],
  sweep: [SPOTS, DIM, BRIGHT],
  cross: [DIM, SPOTS, DARK],
  chase: [SPOTS, DARK, DIM],
  breathe: [BRIGHT, DIM, SPOTS],
  solo: [SPOTS, DARK],
};

type Focus = Omit<Direction, 'floor'>;
const CALM: Focus = { objects: 0.8, lights: 0, plan: 'drift' };
/** Abaixo desta fração do auge da música, a parte é calma. */
const CALM_SHARE = 0.68;
/** Música tão mansa que nunca vira dança de palco. */
const LULLABY_LEVEL = 0.4;
/** Chuva leve de objetos no último refrão de uma música animada. */
const CELEBRATION = { energy: 0.7, objects: 0.3 };

const PLANS: Record<DanceStyle | 'club', readonly LightPlan[]> = {
  party: ['sweep', 'breathe', 'chase', 'cross'],
  club: ['cross', 'sweep', 'chase'],
  tango: ['solo', 'cross'],
  waltz: ['breathe', 'sweep'],
  ballet: ['solo', 'breathe'],
};

/** A mesma parte da mesma música tem sempre a mesma direção: ninguém precisa guardá-la. */
export function directionOf(scene: Scene, act: Act): Direction {
  const focus = focusOf(scene, act);
  const floors = FLOORS[focus.plan];
  // Muda de uma parte para a outra e também de uma música para a outra.
  const turn = scene.index * 2 + scene.acts.indexOf(act);
  return { ...focus, floor: floors[turn % floors.length] };
}

function focusOf(scene: Scene, act: Act): Focus {
  const { acts, club, dance, energy, index } = scene;
  const place = acts.indexOf(act);
  const peak = Math.max(...acts.map(({ level }) => level));
  const { role, level } = act;
  if (role === 'intro' || role === 'outro' || role === 'break') return CALM;
  if (peak < LULLABY_LEVEL) return CALM;
  // A subida prepara o refrão: o fundo se esvazia antes de ele chegar.
  if (role === 'build') return { objects: 0, lights: 0.7, plan: 'breathe' };
  if (level < peak * CALM_SHARE) return CALM;
  const plans = PLANS[club ? 'club' : dance];
  const last = place === acts.length - 2;
  return {
    objects: last && energy >= CELEBRATION.energy ? CELEBRATION.objects : 0,
    lights: 1,
    plan: plans[(index + place) % plans.length],
  };
}

/** Confete quando o refrão explode: quanto dos objetos aparece, e em quantas batidas some. */
const BURST = { objects: 0.45, beats: 12 };
/** Em quantas batidas as luzinhas do piso acendem todas. */
const MARKS_BEATS = 24;

/**
 * Os objetos seguem a energia: uma chuva curta quando o refrão chega, que logo deixa o palco
 * limpo para a dança.
 */
export function burstAt(direction: Direction, act: Act, beat: number): number {
  if (direction.lights < 1 || (act.role !== 'chorus' && act.role !== 'drop')) return 0;
  const into = (beat - act.startBeat) / BURST.beats;
  if (into < 0 || into >= 1) return 0;
  return BURST.objects * (1 - into * into * (3 - 2 * into));
}

/** Luzinhas do piso, de 0 a 1: acendem aos poucos enquanto a parte dançada da música avança. */
export function marksAt(direction: Direction, act: Act, beat: number): number {
  const into = Math.min(1, Math.max(0, (beat - act.startBeat) / MARKS_BEATS));
  return direction.lights * into * into * (3 - 2 * into);
}

/** Onde está e quanto acende o holofote `index` de `count`: posição de 0 a 1 e força. */
export function lampAt(
  plan: LightPlan,
  beat: number,
  index: number,
  count: number,
  /** Onde escrever a resposta: quem chama a cada quadro passa sempre o mesmo. */
  out: LampPlace = { x: 0, from: 0, power: 0 },
): LampPlace {
  const side = count > 1 ? (index / (count - 1)) * 2 - 1 : 0;
  out.from = 0.5 + side * 0.42;
  switch (plan) {
    case 'sweep':
      out.x = 0.5 + 0.3 * wave(beat, 16, side * 0.14);
      out.power = 0.85;
      break;
    case 'cross':
      out.x = 0.5 + (side || 0.4) * 0.34 * wave(beat, 16, 0);
      out.power = 0.85;
      break;
    case 'chase': {
      const turn = 0.5 + 0.5 * wave(beat, 8, -index / count);
      out.x = 0.5 + side * 0.32;
      out.power = 0.2 + 0.8 * turn * turn;
      break;
    }
    case 'breathe':
      out.x = 0.5 + side * 0.28;
      out.power = 0.65 - 0.3 * wave(beat, 8, 0);
      break;
    case 'solo':
      if (index) {
        out.x = 0.5 + (side || 0.8) * 0.36;
        out.power = 0.22;
      } else {
        out.x = 0.5 + 0.06 * wave(beat, 32, 0);
        out.from = 0.5;
        out.power = 1;
      }
      break;
    default:
      out.x = 0.5;
      out.power = index ? 0 : 0.7;
  }
  return out;
}

export interface LampPlace {
  x: number;
  from: number;
  power: number;
}

const wave = (beat: number, beats: number, shift: number) =>
  Math.cos((beat / beats + shift) * Math.PI * 2);
