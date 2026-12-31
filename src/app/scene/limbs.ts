import { BufferAttribute, BufferGeometry, Vector3 } from '../engine';
import type { Point } from './geometry';

interface LimbMotion {
  /** Idas e voltas por batida da música. */
  rate: number;
  /** Quanto a ponta se atrasa em relação à base, em radianos: é o que faz a peça ondular. */
  delay: number;
  /** Quanto a peça obedece ao embalo do corpo e à gravidade. */
  loose: number;
  /** Quanto o vigor da cena aumenta o movimento: o resto acontece até na música mais calma. */
  eager: number;
  /** Abre e fecha de uma vez, com pausa nas pontas, em vez de balançar. */
  snap?: boolean;
}

/**
 * Partes que se mexem sozinhas. Tudo anda na batida da música, e nada fica parado de vez:
 * o que muda com a cena é a força.
 */
export const LIMBS = {
  wing: { rate: 1, delay: 0.9, loose: 0.12, eager: 0.7 },
  /** Asa de inseto, que bate rápido. */
  buzz: { rate: 5, delay: 0.3, loose: 0, eager: 0.3 },
  tail: { rate: 1, delay: 1.7, loose: 0.3, eager: 0.5 },
  tongue: { rate: 0.5, delay: 1.3, loose: 0.5, eager: 0.4 },
  ear: { rate: 0.5, delay: 0.8, loose: 0.42, eager: 0.5 },
  leg: { rate: 2, delay: 0, loose: 0, eager: 0.4 },
  claw: { rate: 1, delay: 0, loose: 0, eager: 0.3, snap: true },
  /** Casca e tecido: quase só obedecem ao embalo. */
  cloth: { rate: 0.5, delay: 2.6, loose: 0.75, eager: 0.4 },
  leaf: { rate: 0.5, delay: 1.2, loose: 0.5, eager: 0.5 },
  fin: { rate: 1, delay: 1.2, loose: 0.1, eager: 0.5 },
  antenna: { rate: 0.5, delay: 0.9, loose: 0.45, eager: 0.5 },
  tentacle: { rate: 0.5, delay: 2.4, loose: 0.3, eager: 0.4 },
  /** Peça de máquina: vai de uma posição à outra e para. */
  servo: { rate: 0.5, delay: 0, loose: 0, eager: 0.3, snap: true },
  /** Pescoço, tromba e outras partes compridas. */
  sway: { rate: 0.25, delay: 0.8, loose: 0.16, eager: 0.4 },
  jaw: { rate: 0.5, delay: 0, loose: 0, eager: 0.3 },
  /** Braço e antebraço: quem os mexe é a coreografia, em `uArms`. */
  arm: { rate: 1, delay: 0, loose: 0.07, eager: 0.5 },
  hand: { rate: 1, delay: 0, loose: 0.1, eager: 0.5 },
  /** Baqueta, que bate no tempo da música, e arco de violino, que vai e vem. */
  strike: { rate: 1, delay: 0, loose: 0, eager: 0.4 },
  glide: { rate: 0.5, delay: 0, loose: 0, eager: 0.5 },
  /** Partes do número de cada um (`tricks.ts`): param no lugar quando ele acaba. */
  open: { rate: 0, delay: 0, loose: 0, eager: 0 },
  lift: { rate: 0, delay: 0, loose: 0, eager: 0 },
  whirl: { rate: 0, delay: 0, loose: 0, eager: 0 },
  beat: { rate: 0, delay: 0, loose: 0, eager: 0 },
  press: { rate: 0, delay: 0, loose: 0, eager: 0 },
} satisfies Record<string, LimbMotion>;
export type Limb = keyof typeof LIMBS;
export const LIMB_NAMES = Object.keys(LIMBS) as Limb[];

/** Zero e um querem dizer "parado": são os valores de quem não tem o atributo. */
export const FIRST_LIMB = 2;
/** Número da primeira parte que só se mexe no número de cada um. */
export const FIRST_TRICK = LIMB_NAMES.indexOf('open') + FIRST_LIMB;

/** Atributos das articulações, da mais perto da ponta para a mais perto do corpo. */
const LEVELS = [
  ['joint', 'swing'],
  ['jointOuter', 'swingOuter'],
] as const;
export const LIMB_ATTRIBUTES: string[] = LEVELS.flat();

interface Rig {
  /** Onde a peça se prende ao corpo. */
  at: Point;
  /** Eixo do giro; o comprimento é a amplitude, em radianos. */
  axis: Point;
  /** Fração de volta em que esta peça está à frente das outras do mesmo tipo. */
  phase?: number;
  /** Peça que se dobra: a esta distância da junta, o giro é inteiro. Sem isto, é rígida. */
  length?: number;
}

/**
 * Prende a peça por uma junta. Chamado de novo na peça que já tem junta, prende o conjunto:
 * a pinça abre e fecha enquanto o braço balança. Sempre depois de posicionar a malha.
 */
export function rig(
  geometry: BufferGeometry,
  limb: Limb,
  { at, axis, phase = 0, length }: Rig,
): BufferGeometry {
  const level = LEVELS.find(([joint]) => !geometry.hasAttribute(joint));
  if (!level) throw new Error('Uma peça tem no máximo duas juntas.');
  const position = geometry.getAttribute('position');
  const [joints, swings] = [0, 1].map(() => new Float32Array(position.count * 4));
  const root = new Vector3(...at),
    point = new Vector3();
  // A parte inteira é o tipo; a fração, a fase.
  const kind = LIMB_NAMES.indexOf(limb) + FIRST_LIMB + (((phase % 1) + 1) % 1) * 0.99;
  for (let index = 0; index < position.count; index++) {
    const distance = point.fromBufferAttribute(position, index).distanceTo(root);
    joints.set([...at, length ? Math.min(1, distance / length) : 1], index * 4);
    swings.set([...axis, kind], index * 4);
  }
  geometry.setAttribute(level[0], new BufferAttribute(joints, 4));
  geometry.setAttribute(level[1], new BufferAttribute(swings, 4));
  return geometry;
}

/** Abre até `axis`, segura e fecha: casca, tampa. Com `length`, dobra em vez de girar inteira. */
export const opened = (
  geometry: BufferGeometry,
  at: Point,
  axis: Point,
  length?: number,
  phase = 0,
) => rig(geometry, 'open', { at, axis, phase, length });
/** Sai do lugar, segura e volta: camada, argola. `phase` diz a ordem. */
export const lifted = (geometry: BufferGeometry, by: Point, phase = 0) =>
  rig(geometry, 'lift', { at: [0, 0, 0], axis: by, phase });
/** Dá voltas inteiras: roda, papel de bala. */
export const whirled = (geometry: BufferGeometry, at: Point, turns: Point, phase = 0) =>
  rig(geometry, 'whirl', {
    at,
    axis: turns.map((turn) => turn * Math.PI * 2) as Point,
    phase,
  });
/** Bate no tempo da música: baqueta, badalo. */
export const beaten = (
  geometry: BufferGeometry,
  at: Point,
  axis: Point,
  phase = 0,
  length?: number,
) => rig(geometry, 'beat', { at, axis, phase, length });
/** Pula ou afunda no tempo da música: tecla, pipoca. */
export const pressed = (geometry: BufferGeometry, by: Point, phase = 0) =>
  rig(geometry, 'press', { at: [0, 0, 0], axis: by, phase });

/** Junta do número de cada um no vértice mais perto do ponto: quem está em cima vai junto. */
/** Se a malha tem braços: sem eles, o gesto da dança não muda nada. */
export const hasArms = (geometry: BufferGeometry): boolean => {
  const arm = LIMB_NAMES.indexOf('arm') + FIRST_LIMB;
  return LEVELS.some(([, swing]) => {
    const swings = geometry.getAttribute(swing) as BufferAttribute | undefined;
    if (!swings) return false;
    for (let index = 0; index < swings.count; index++) {
      if (Math.floor(swings.getW(index)) === arm) return true;
    }
    return false;
  });
};

export function trickNear(
  parts: BufferGeometry[],
  x: number,
  y: number,
  z: number,
): { root: number[]; way: number[] } | null {
  let nearest = Infinity;
  let owner: BufferGeometry | undefined;
  let vertex = 0;
  // Só procura; a junta do vértice mais próximo é lida uma vez, no fim.
  for (const part of parts) {
    const { count } = part.getAttribute('position');
    const array = part.getAttribute('position').array as Float32Array;
    for (let index = 0, at = 0; index < count; index++, at += 3) {
      const dx = array[at] - x,
        dy = array[at + 1] - y,
        dz = array[at + 2] - z;
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance >= nearest) continue;
      nearest = distance;
      owner = part;
      vertex = index;
    }
  }
  if (!owner) return null;
  for (const names of LEVELS) {
    const swing = owner.getAttribute(names[1])?.array;
    if (!swing || swing[vertex * 4 + 3] < FIRST_TRICK) continue;
    const [root, way] = names.map((name) => {
      const values = owner.getAttribute(name).array;
      return Array.from({ length: 4 }, (_, axis) => values[vertex * 4 + axis]);
    });
    return { root, way };
  }
  return null;
}

/** Prende a malha inteira à mesma junta. */
export function follow(
  geometry: BufferGeometry,
  joint: { root: number[]; way: number[] } | null,
): void {
  if (!joint) return;
  const { count } = geometry.getAttribute('position');
  for (const [name, values] of [
    ['joint', joint.root],
    ['swing', joint.way],
  ] as const) {
    const all = new Float32Array(count * 4);
    for (let index = 0; index < count; index++) all.set(values, index * 4);
    geometry.setAttribute(name, new BufferAttribute(all, 4));
  }
}

/** Dá juntas vazias a quem não tem, para as peças poderem ser unidas. */
export function matchLimbs(parts: BufferGeometry[]): void {
  for (const name of LIMB_ATTRIBUTES) {
    if (!parts.some((part) => part.hasAttribute(name))) continue;
    for (const part of parts) {
      if (part.hasAttribute(name)) continue;
      const { count } = part.getAttribute('position');
      part.setAttribute(name, new BufferAttribute(new Float32Array(count * 4), 4));
    }
  }
}

/** Gira a peça pronta em volta do eixo vertical, levando as juntas junto. */
export function swivel(geometry: BufferGeometry, angle: number): BufferGeometry {
  geometry.rotateY(angle);
  const up = new Vector3(0, 1, 0);
  const point = new Vector3();
  for (const name of LIMB_ATTRIBUTES) {
    const attribute = geometry.getAttribute(name);
    if (!attribute) continue;
    for (let index = 0; index < attribute.count; index++) {
      const { x, y, z } = point.fromBufferAttribute(attribute, index).applyAxisAngle(up, angle);
      attribute.setXYZ(index, x, y, z);
    }
  }
  return geometry;
}
