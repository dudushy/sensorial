import {
  Color,
  IUniform,
  MeshDepthMaterial,
  Vector3,
  WebGLProgramParametersWithUniforms,
} from 'three';
import { Random } from '../show/random';

/**
 * Como esta fruta cresceu: torta, bojuda, com calombos, manchas e o lado que pegou sol.
 * Duas frutas da mesma espécie nunca ficam iguais.
 */
export interface Growth {
  /** Entorta para o lado e para a frente, engorda embaixo ou em cima e torce. */
  bend: [number, number];
  taper: number;
  twist: number;
  /** Calombos: altura, nas unidades da fruta, e fases. */
  bumps: number;
  phases: [number, number, number];
  /** Muda o desenho da textura de lugar e de força. */
  patternOffset: number;
  patternStrength: number;
  /** Marquinhas de casca, de 0 a 1. */
  blemishes: number;
  /** Lado mais maduro (ou mais verde): direção, força e cor. */
  blush: [number, number, number];
  blushStrength: number;
  blushColor: string;
}

export function createGrowth(random: Random): Growth {
  const angle = random.range(0, Math.PI * 2);
  return {
    bend: [random.range(-5, 5), random.range(-2.5, 2.5)],
    taper: random.range(-0.055, 0.055),
    twist: random.range(-0.16, 0.16),
    bumps: random.range(0.5, 2),
    phases: [random.range(0, 6.3), random.range(0, 6.3), random.range(0, 6.3)],
    patternOffset: random.range(0, 400),
    patternStrength: random.range(0.65, 1.35),
    blemishes: random.chance(0.55) ? random.range(0.2, 0.6) : 0,
    blush: [Math.cos(angle), random.range(-0.5, 0.9), Math.sin(angle)],
    blushStrength: random.range(0, 0.38),
    blushColor: random.pick(['#ffe27a', '#c9e265', '#ff8d5c', '#ff6f7d', '#fff3c4']),
  };
}

export type GrowthUniforms = Record<'uBend' | 'uBumps', IUniform>;

/** Sem `growth`, a peça fica como foi modelada (enfeites). */
export const growthUniforms = (growth?: Growth): GrowthUniforms => ({
  uBend: {
    value: growth ? [growth.bend[0], growth.bend[1], growth.taper, growth.twist] : [0, 0, 0, 0],
  },
  uBumps: { value: growth ? [growth.bumps, ...growth.phases] : [0, 0, 0, 0] },
});

export const GROWTH_VERTEX = `
uniform vec4 uBend;
uniform vec4 uBumps;
vec3 grow(vec3 p) {
  vec3 q = p * 0.01;
  p.xz *= 1.0 + uBend.z * q.y;
  float c = cos(uBend.w * q.y);
  float s = sin(uBend.w * q.y);
  p.xz = vec2(c * p.x - s * p.z, s * p.x + c * p.z);
  p.xz += uBend.xy * q.y * q.y;
  return p + uBumps.x
    * (sin(q.yzx * 2.3 + uBumps.yzw) + 0.5 * sin(q.zxy * 4.1 + uBumps.wyz));
}
`;

/** Igual a `grow` do shader, para prender os enfeites na casca. */
export function grownPoint(point: Vector3, growth: Growth): Vector3 {
  const { bend, taper, twist, bumps, phases } = growth;
  const [qx, qy, qz] = [point.x * 0.01, point.y * 0.01, point.z * 0.01];
  const wide = 1 + taper * qy;
  const [x, z] = [point.x * wide, point.z * wide];
  const [c, s] = [Math.cos(twist * qy), Math.sin(twist * qy)];
  const wave = (a: number, phaseA: number, b: number, phaseB: number) =>
    bumps * (Math.sin(a * 2.3 + phaseA) + 0.5 * Math.sin(b * 4.1 + phaseB));
  return new Vector3(
    c * x - s * z + bend[0] * qy * qy + wave(qy, phases[0], qz, phases[2]),
    point.y + wave(qz, phases[1], qx, phases[0]),
    s * x + c * z + bend[1] * qy * qy + wave(qx, phases[2], qy, phases[1]),
  );
}

/** Aplica o crescimento aos vértices e às normais de um material do three.js. */
export function growVertices(
  shader: WebGLProgramParametersWithUniforms,
  uniforms: GrowthUniforms,
): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${GROWTH_VERTEX}`)
    .replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
      {
        vec3 side = normalize(cross(objectNormal,
          abs(objectNormal.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
        vec3 other = cross(objectNormal, side);
        vec3 origin = grow(position);
        objectNormal = normalize(cross(
          grow(position + side * 2.0) - origin,
          grow(position + other * 2.0) - origin));
      }`,
    )
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = grow(position);');
}

/** Material das sombras: a sombra acompanha a forma da fruta. */
export function growthShadowMaterial(uniforms: GrowthUniforms): MeshDepthMaterial {
  const material = new MeshDepthMaterial();
  material.onBeforeCompile = (shader) => growVertices(shader, uniforms);
  material.customProgramCacheKey = () => 'growth';
  return material;
}

export const blushColor = (growth?: Growth): Color => new Color(growth?.blushColor);
