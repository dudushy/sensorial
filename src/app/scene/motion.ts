import { MeshDepthMaterial, Quaternion, Vector3, Vector4 } from '../engine';
import type { IUniform, ShaderSource } from '../engine';
import { smooth } from './easing';
import { FIRST_LIMB, FIRST_TRICK, LIMBS, LIMB_NAMES, Limb } from './limbs';

/** Consistência do corpo, da pedra à gelatina. */
export interface Feel {
  /** Quanto o corpo cede; zero é duro. */
  give: number;
  /** Balanços por segundo depois de um tranco. */
  hertz: number;
  /** Quão rápido o balanço acaba: perto de 0 treme muito, 1 não treme. */
  damping: number;
  /** Ondas que correm pela superfície. */
  ripple: number;
  /** Quanto o corpo achata e estica nos passos da dança. */
  squash: number;
  /** Suco escorrendo pela superfície, de 0 a 1. */
  wet?: number;
}

export const FEELS = {
  /** Metal, madeira e plástico. */
  rigid: { give: 0, hertz: 6, damping: 1, ripple: 0, squash: 0.08 },
  /** Fruta inteira: quase não cede. */
  firm: { give: 0.14, hertz: 4.6, damping: 0.42, ripple: 0, squash: 0.45 },
  /** Fruta cortada, molhada de suco. */
  juicy: { give: 0.3, hertz: 3.6, damping: 0.28, ripple: 0.004, squash: 0.7, wet: 1 },
  /** Pão, hambúrguer e bolo: amassam e voltam devagar. */
  soft: { give: 0.62, hertz: 2.3, damping: 0.42, ripple: 0, squash: 1.15 },
  /** Sorvete, creme e cobertura: pesados e lentos. */
  creamy: { give: 0.75, hertz: 1.5, damping: 0.5, ripple: 0.012, squash: 1.1 },
  /** Pudim e gelatina: tremem por muito tempo. */
  jelly: { give: 1.15, hertz: 2.5, damping: 0.1, ripple: 0.026, squash: 1.35 },
  /** Pelúcia e bicho peludo. */
  plush: { give: 0.4, hertz: 2.6, damping: 0.42, ripple: 0, squash: 1 },
  /** Bicho de corpo mole: polvo, sapo e baleia. */
  rubbery: { give: 0.6, hertz: 2.4, damping: 0.24, ripple: 0.008, squash: 1.15 },
  /** Folha e tecido. */
  floppy: { give: 0.7, hertz: 1.8, damping: 0.32, ripple: 0.016, squash: 0.8 },
} satisfies Record<string, Feel>;
export type FeelName = keyof typeof FEELS;

/** Elos da corrente que as partes soltas seguem: cada um persegue o anterior, com atraso. */
const LINKS = 4;

export interface MotionUniforms {
  [uniform: string]: IUniform;
  /** Força em cada elo da corrente, em gravidades. */
  uPull: IUniform<Vector3[]>;
  /** Eixo do giro do corpo e força que joga as partes soltas para fora. */
  uSpin: IUniform<Vector4>;
  /** Inclinação em x, esticamento, inclinação em z e torção. */
  uSoft: IUniform<Vector4>;
  /** Força e fase das ondas da superfície, e o relógio do suco que escorre. */
  uRipple: IUniform<Vector4>;
  /** Por tipo de parte: fase, atraso, soltura e força. */
  uLimb: IUniform<Vector4[]>;
  /** Braço esquerdo e direito: quanto sobe, vai à frente, dobra à frente e dobra para cima. */
  uArms: IUniform<Vector4[]>;
  /** Quanto do número do personagem já passou, e a batida da música. */
  uTrick: IUniform<Vector4>;
}

/** Gesto dos braços, em radianos. Tudo em zero é o braço solto ao lado do corpo. */
export interface ArmPose {
  /** Para o lado e para cima. */
  raise: number;
  /** Para a frente. */
  reach: number;
  /** Cotovelo: para a frente e para cima. */
  bend: number;
  curl: number;
}

const motionUniforms = (): MotionUniforms => ({
  uPull: { value: Array.from({ length: LINKS }, () => new Vector3()) },
  uSpin: { value: new Vector4() },
  uSoft: { value: new Vector4() },
  uRipple: { value: new Vector4() },
  uLimb: { value: LIMB_NAMES.map(() => new Vector4()) },
  uArms: { value: [new Vector4(), new Vector4()] },
  uTrick: { value: new Vector4() },
});

/** De quem não se mexe por conta própria, como os chapéus. */
export const STILL = motionUniforms();

/** Número do braço no atributo da junta; o do antebraço é o seguinte. */
const ARM = LIMB_NAMES.indexOf('arm') + FIRST_LIMB;
const trick = (limb: Limb) => LIMB_NAMES.indexOf(limb) + FIRST_LIMB;

/** A parte sai do lugar em vez de girar? */
export const isShift = (way: number): boolean =>
  Math.floor(way) === trick('lift') || Math.floor(way) === trick('press');

/** Quanto uma parte já saiu do lugar no número, igual ao que o shader calcula. */
export function trickShare(way: number, progress: number, beat: number): number {
  if (progress <= 0 || way < FIRST_TRICK) return 0;
  const kind = Math.floor(way),
    phase = way % 1;
  if (kind === trick('beat') || kind === trick('press')) {
    const pulse = 0.5 - 0.5 * Math.cos(TAU * (beat + phase));
    return pulse * smooth(progress / 0.12) * smooth((1 - progress) / 0.12);
  }
  const own = Math.min(1, Math.max(0, progress * 1.5 - phase * 0.5));
  return kind === trick('whirl') ? smooth(own) : smooth(own / 0.32) * smooth((1 - own) / 0.32);
}

/** Move os vértices: primeiro as partes, da ponta para o corpo, e depois a carne toda. */
export const MOTION_SHADER = `
attribute vec4 joint, swing, jointOuter, swingOuter;
uniform vec3 uPull[${LINKS}];
uniform vec4 uSpin, uSoft, uRipple;
uniform vec4 uLimb[${LIMB_NAMES.length}];
uniform vec4 uArms[2];
uniform vec4 uTrick;

float motionTrick(int kind, float phase) {
  if (kind >= ${trick('beat')}) {
    float pulse = 0.5 - 0.5 * cos(6.28318 * (uTrick.y + phase));
    return pulse * smoothstep(0.0, 0.12, uTrick.x) * smoothstep(0.0, 0.12, 1.0 - uTrick.x);
  }
  float own = clamp(uTrick.x * 1.5 - phase * 0.5, 0.0, 1.0);
  if (kind == ${trick('whirl')}) return smoothstep(0.0, 1.0, own);
  return smoothstep(0.0, 0.32, own) * smoothstep(0.0, 0.32, 1.0 - own);
}

vec3 motionTurn(vec3 v, vec3 turn) {
  float angle = length(turn);
  if (angle < 1e-4) return v;
  vec3 axis = turn / angle;
  return v * cos(angle) + cross(axis, v) * sin(angle)
    + axis * dot(axis, v) * (1.0 - cos(angle));
}

void motionLimb(vec4 root, vec4 way, inout vec3 p, inout vec3 n) {
  int kind = int(way.w);
  if (kind < ${FIRST_LIMB}) return;
  if (kind >= ${FIRST_TRICK}) {
    if (uTrick.x <= 0.0) return;
    vec3 go = way.xyz * motionTrick(kind, fract(way.w)) * root.w;
    if (kind == ${trick('lift')} || kind == ${trick('press')}) {
      p += go;
      return;
    }
    p = root.xyz + motionTurn(p - root.xyz, go);
    n = motionTurn(n, go);
    return;
  }
  vec4 limb = uLimb[kind - 2];
  float along = root.w;
  float wave = sin(6.28318 * (limb.x + fract(way.w)) - max(limb.y, 0.0) * along);
  if (kind == ${trick('glide')}) {
    p += way.xyz * wave * limb.w;
    return;
  }
  if (kind == ${trick('strike')}) wave = 0.5 + 0.5 * wave;
  // Atraso negativo marca o que abre e fecha de uma vez.
  if (limb.y < 0.0) wave = smoothstep(-0.35, 0.35, wave) * 2.0 - 1.0;
  vec3 arm = p - root.xyz;
  float link = along * ${LINKS - 1}.0;
  int near = int(min(link, ${LINKS - 2}.0));
  vec3 pull = mix(uPull[near], uPull[near + 1], link - float(near));
  vec3 way3 = arm / (length(arm) + 0.001);
  pull += (way3 - uSpin.xyz * dot(uSpin.xyz, way3)) * uSpin.w;
  vec3 turn = way.xyz * wave * limb.w;
  if (kind == ${ARM}) {
    vec4 gesture = way.x > 0.0 ? uArms[1] : uArms[0];
    turn = vec3(-gesture.y, 0.0, way.x * gesture.x);
  } else if (kind == ${ARM + 1}) {
    vec4 gesture = way.x > 0.0 ? uArms[1] : uArms[0];
    turn = vec3(-gesture.z, 0.0, way.x * gesture.w);
  }
  turn = (turn + cross(way3, pull) * limb.z) * along;
  p = root.xyz + motionTurn(arm, turn);
  n = motionTurn(n, turn);
}

void motionMove(inout vec3 p, inout vec3 n) {
  motionLimb(joint, swing, p, n);
  motionLimb(jointOuter, swingOuter, p, n);
  float height = p.y * 0.01;
  float lift = max(0.0, height * 0.5 + 0.5);
  float twist = uSoft.w * height;
  mat2 around = mat2(cos(twist), -sin(twist), sin(twist), cos(twist));
  float wide = 1.0 - 0.5 * uSoft.y + uRipple.x * sin(height * 7.0 - uRipple.y);
  p.xz = around * p.xz * wide + uSoft.xz * lift * lift * 100.0;
  p.y *= 1.0 + uSoft.y;
  n.xz = around * n.xz;
  n.y -= dot(n.xz, uSoft.xz) * lift;
}
`;

/** Encaixa o movimento em um material pronto do three.js. */
export function addMotion(shader: ShaderSource, uniforms: MotionUniforms): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', `${MOTION_SHADER}\nvec3 motionPosition;\nvoid main() {`)
    .replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      motionPosition = position;
      vec3 motionNormal = normal;
      motionMove(motionPosition, motionNormal);`,
    )
    .replace(
      '#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\nobjectNormal = motionNormal;',
    )
    .replace('#include <begin_vertex>', 'vec3 transformed = motionPosition;');
}

/** Sombra de quem se mexe: sem isto, a asa bateria e a sombra dela não. */
export function motionShadow(uniforms: MotionUniforms): MeshDepthMaterial {
  const material = new MeshDepthMaterial();
  material.onBeforeCompile = (shader) => addMotion(shader, uniforms);
  return material;
}

/** Passo fixo da simulação: o resultado não depende de quantos quadros o aparelho desenha. */
const STEP = 1 / 120;
/** Buraco no tempo maior que isto não é movimento: a aba voltou, ou o personagem trocou. */
const LONGEST_GAP = 0.25;
/** Unidades por segundo ao quadrado que valem uma gravidade. O palco é em câmera lenta. */
const GRAVITY = 1500;
const MAX_FORCE = 2.4;
const TAU = Math.PI * 2;
/** Ritmo e amortecimento de cada elo da corrente. */
const CHAIN = [
  { hertz: 2.1, damping: 0.62 },
  { hertz: 2, damping: 0.5 },
  { hertz: 1.8, damping: 0.42 },
  { hertz: 1.6, damping: 0.36 },
];

const UP = new Vector3(0, 1, 0);
/** O braço persegue o gesto nesta velocidade: a troca de passo não dá tranco. */
const ARM_PACE = 13;

/** Um passo de mola: `value` persegue `target` e passa um pouco do ponto. */
const spring = (
  value: Vector3,
  speed: Vector3,
  target: Vector3,
  hertz: number,
  damping: number,
): void => {
  // Conta aberta, sem chamadas: é o trecho mais repetido do quadro.
  const pace = TAU * hertz;
  const pull = pace * pace * STEP;
  const drag = 1 / (1 + 2 * damping * pace * STEP);
  speed.x = (speed.x + (target.x - value.x) * pull) * drag;
  speed.y = (speed.y + (target.y - value.y) * pull) * drag;
  speed.z = (speed.z + (target.z - value.z) * pull) * drag;
  value.x += speed.x * STEP;
  value.y += speed.y * STEP;
  value.z += speed.z * STEP;
};

/**
 * Física de um personagem: mede o tranco do corpo e devolve o balanço da carne e das partes
 * soltas. Só sabe o que o corpo fez, então serve para qualquer passo de dança.
 */
export class Motion {
  readonly uniforms = motionUniforms();
  private readonly chain = CHAIN.map(() => ({ value: new Vector3(), speed: new Vector3() }));
  /** Inclinação em x, esticamento e inclinação em z. */
  private readonly flesh = { value: new Vector3(), speed: new Vector3() };
  /** Torção, em x; os outros eixos sobram. */
  private readonly twist = { value: new Vector3(), speed: new Vector3() };
  private readonly place = new Vector3();
  private readonly velocity = new Vector3();
  private readonly turn = new Quaternion();
  private readonly force = new Vector3();
  private readonly sag = new Vector3();
  private readonly wring = new Vector3();
  private readonly spin = new Vector3();
  private readonly scratch = new Vector3();
  private readonly change = new Quaternion();
  private readonly back = new Quaternion();
  private seconds = NaN;
  private rest = 0;

  constructor(readonly feel: Feel) {}

  /** `place` vem em unidades do personagem, para grandes e pequenos balançarem igual. */
  update(
    seconds: number,
    beat: number,
    vigor: number,
    place: Vector3,
    turn: Quaternion,
    calm: boolean,
    arms?: readonly ArmPose[],
    trick = 0,
    lively = 0,
  ): void {
    this.uniforms.uTrick.value.set(calm ? 0 : trick, beat % 1, 0, 0);
    const gap = seconds - this.seconds;
    this.seconds = seconds;
    if (arms) this.gesture(arms, gap > 0 ? 1 - Math.exp(-gap * ARM_PACE) : 1, calm ? 0.35 : 1);
    if (gap > 0 && gap < LONGEST_GAP && !calm) this.simulate(gap, beat, place, turn);
    else if (gap !== 0) {
      this.velocity.set(0, 0, 0);
      this.rest = 0;
      if (calm) this.settle();
    }
    this.place.copy(place);
    this.turn.copy(turn);
    this.publish(beat, calm ? 0.25 : vigor, calm, calm ? 0 : lively);
  }

  /**
   * Pose parada, sem física e sem passado: a mesma batida dá sempre o mesmo desenho. O movimento
   * das partes se repete a cada duas batidas.
   */
  hold(beat: number, arms: readonly ArmPose[], trick: number, lively: number): void {
    this.seconds = beat;
    this.settle();
    this.uniforms.uTrick.value.set(trick, beat % 1, 0, 0);
    this.gesture(arms, 1, 1);
    this.publish(beat, 0.8, false, lively, 0.5);
  }

  private gesture(arms: readonly ArmPose[], share: number, amount: number): void {
    const { uArms } = this.uniforms;
    for (let side = 0; side < arms.length; side++) {
      const arm = arms[side];
      const now = uArms.value[side];
      now.x += (arm.raise * amount - now.x) * share;
      now.y += (arm.reach * amount - now.y) * share;
      now.z += (arm.bend * amount - now.z) * share;
      now.w += (arm.curl * amount - now.w) * share;
    }
  }

  private settle(): void {
    for (let link = 0; link < this.chain.length; link++) {
      this.chain[link].value.set(0, 0, 0);
      this.chain[link].speed.set(0, 0, 0);
    }
    this.flesh.value.set(0, 0, 0);
    this.flesh.speed.set(0, 0, 0);
    this.twist.value.set(0, 0, 0);
    this.twist.speed.set(0, 0, 0);
    this.spin.set(0, 0, 0);
  }

  private simulate(gap: number, beat: number, place: Vector3, turn: Quaternion): void {
    const { feel, force, scratch, back, change, sag, wring, velocity } = this;
    back.copy(turn).invert();
    // Aceleração do corpo, vista por quem está nele.
    scratch.copy(place).sub(this.place).divideScalar(gap);
    force
      .copy(velocity)
      .sub(scratch)
      .divideScalar(gap * GRAVITY);
    velocity.copy(scratch);
    force.clampLength(0, MAX_FORCE).applyQuaternion(back);
    // Velocidade do giro, também no corpo.
    change.copy(back).multiply(this.turn).invert();
    const half = change.w < 0 ? -1 : 1;
    scratch.set(change.x, change.y, change.z).multiplyScalar((2 * half) / gap);
    this.spin.lerp(scratch, Math.min(1, gap * 8));

    // A carne cede para trás do movimento, e o alto do corpo fica para trás no giro.
    const pulse = Math.sin(TAU * beat);
    sag
      .set(force.x * 0.2 + this.spin.z * 0.05, force.y * 0.12, force.z * 0.2 - this.spin.x * 0.05)
      .multiplyScalar(feel.give);
    sag.y += pulse * 0.028 * feel.give;
    wring.set(-this.spin.y * 0.11 * feel.give, 0, 0);

    // Nas partes soltas, conta também a gravidade quando o corpo vira.
    scratch.copy(UP).applyQuaternion(back);
    force.sub(scratch).add(UP).clampLength(0, MAX_FORCE);

    this.rest += gap;
    for (; this.rest >= STEP; this.rest -= STEP) {
      let target = force;
      for (let link = 0; link < this.chain.length; link++) {
        const { value, speed } = this.chain[link];
        spring(value, speed, target, CHAIN[link].hertz, CHAIN[link].damping);
        target = value;
      }
      spring(this.flesh.value, this.flesh.speed, sag, feel.hertz, feel.damping);
      spring(this.twist.value, this.twist.speed, wring, feel.hertz, feel.damping);
    }
  }

  private publish(
    beat: number,
    vigor: number,
    calm: boolean,
    lively: number,
    /** Ritmo da parte mais lenta. */
    slowest = 0,
  ): void {
    const { uPull, uSpin, uSoft, uRipple, uLimb } = this.uniforms;
    const { feel, flesh, twist, spin } = this;
    for (let link = 0; link < this.chain.length; link++)
      uPull.value[link].copy(this.chain[link].value);
    const speed = spin.length();
    if (speed > 1e-3) {
      const { x, y, z } = spin;
      uSpin.value.set(x / speed, y / speed, z / speed, Math.min(1.1, speed * speed * 0.045));
    } else uSpin.value.set(0, 1, 0, 0);
    uSoft.value.set(
      0.42 * Math.tanh(flesh.value.x / 0.42),
      0.24 * Math.tanh(flesh.value.y / 0.24),
      0.42 * Math.tanh(flesh.value.z / 0.42),
      0.6 * Math.tanh(twist.value.x / 0.6),
    );
    const shaking = Math.min(1, flesh.speed.length() * 0.9);
    uRipple.value.set(
      calm ? 0 : feel.ripple * (0.35 + shaking),
      (beat * TAU) % (TAU * 100),
      this.seconds % 10_000,
      0,
    );
    for (let index = 0; index < LIMB_NAMES.length; index++) {
      const limb: (typeof LIMBS)[Limb] & { snap?: boolean } = LIMBS[LIMB_NAMES[index]];
      uLimb.value[index].set(
        (beat * (limb.rate && Math.max(slowest, limb.rate))) % 1,
        limb.snap ? -1 : limb.delay,
        calm ? 0 : limb.loose,
        (1 - limb.eager + limb.eager * vigor) * (1 + lively),
      );
    }
  }

  /** Onde vai parar um ponto do corpo, para os enfeites acompanharem a carne. */
  carry(point: Vector3): Vector3 {
    const { x: leanX, y: stretch, z: leanZ, w: wring } = this.uniforms.uSoft.value;
    const height = point.y * 0.01;
    const lift = Math.max(0, height * 0.5 + 0.5) ** 2 * 100;
    const c = Math.cos(wring * height),
      s = Math.sin(wring * height);
    const wide = 1 - 0.5 * stretch;
    return point.set(
      (c * point.x + s * point.z) * wide + leanX * lift,
      point.y * (1 + stretch),
      (c * point.z - s * point.x) * wide + leanZ * lift,
    );
  }
}
