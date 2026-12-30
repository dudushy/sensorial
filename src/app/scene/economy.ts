import { IUniform, ShaderMaterial } from 'three';
import { GROWTH_VERTEX } from './growth';
import { SKIN_NOISE } from './noise';

/**
 * Luz do estúdio para placa de vídeo de TV: cor, textura e luz são calculadas por vértice,
 * e cada pixel só soma o brilho. As intensidades imitam as luzes do `scene-renderer.ts`.
 */
const LIGHT = `
varying mediump vec3 vShade;
varying mediump vec3 vFacing;
void shine(vec3 color, vec3 normal, float brightness) {
  vec3 n = normalize(normalMatrix * normal);
  float key = max(dot(n, vec3(-0.358, 0.597, 0.717)), 0.0);
  float rim = max(dot(n, vec3(0.76, 0.228, -0.608)), 0.0);
  vec3 light = vec3(0.62, 0.57, 0.48) * key + vec3(0.17, 0.24, 0.5) * rim
    + mix(vec3(0.3, 0.26, 0.36), vec3(0.58), n.y * 0.5 + 0.5);
  // Já nas cores da tela, para não converter pixel a pixel.
  vShade = pow(min(color * light * brightness, vec3(1.0)), vec3(0.4545));
  vFacing = n;
}
`;

const FRAGMENT = `
varying mediump vec3 vShade;
varying mediump vec3 vFacing;
uniform mediump float uGloss;
void main() {
  mediump vec3 n = normalize(vFacing);
  mediump float shine = max(dot(n, vec3(-0.193, 0.322, 0.927)), 0.0);
  shine *= shine;
  shine *= shine;
  shine *= shine;
  shine *= shine;
  shine *= shine;
  mediump float edge = 1.0 - max(n.z, 0.0);
  gl_FragColor = vec4(vShade * (1.0 + 0.25 * edge * edge) + shine * uGloss, 1.0);
}
`;

const SKIN_VERTEX = `
uniform float uHue, uBrightness;
uniform vec2 uMottle, uStreaks, uVary;
uniform vec3 uFlesh, uStreakColor, uBlushColor;
uniform vec4 uBlush;
${GROWTH_VERTEX}
${SKIN_NOISE}
${LIGHT}
void main() {
  vec3 p = position;
  vec3 tint = color;
  float peel = 1.0 - smoothstep(uFlesh.x - 0.8, uFlesh.x + 0.2, p.z);
  if (uMottle.y > 0.0) {
    tint *= 1.0 + (skinNoise((p + uVary.x) / uMottle.x) - 0.5) * 1.6 * uMottle.y;
  }
  if (uStreaks.y > 0.0) {
    vec2 side = p.xz / (length(p.xz) + 4.0);
    float n = skinNoise(vec3(side * uStreaks.x, p.y * 0.012 + uVary.x));
    tint = mix(tint, uStreakColor, smoothstep(0.52, 0.8, n) * uStreaks.y * peel);
  }
  if (uFlesh.z > 0.0) {
    vec2 ray = p.xy / (length(p.xy) + 1.0);
    float n = skinNoise(vec3(ray * uFlesh.y, length(p.xy) * 0.03));
    tint *= 1.0 + (n - 0.5) * 2.0 * uFlesh.z * (1.0 - peel);
  }
  if (uBlush.w > 0.0) {
    float side = dot(normalize(p + 0.001), normalize(uBlush.xyz));
    tint = mix(tint, uBlushColor, smoothstep(0.1, 1.1, side) * uBlush.w * peel);
  }
  vec3 gray = vec3(0.57735);
  tint = tint * cos(uHue) + cross(gray, tint) * sin(uHue)
    + gray * dot(gray, tint) * (1.0 - cos(uHue));
  shine(clamp(tint, 0.0, 1.0), normal, uBrightness);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(grow(p), 1.0);
}
`;

const TOY_VERTEX = `
${LIGHT}
void main() {
  vec3 seed = fract(instanceColor * vec3(91.7, 57.3, 73.9)) * 6.283;
  vec3 p = position + 0.055 * sin(position.yzx * 2.7 + seed);
  p.xy += vec2(sin(seed.x), sin(seed.y)) * 0.13 * position.yx * position.yx;
  float tone = 0.5 + 0.5 * sin(dot(position, sin(seed.zxy)) * 1.8 + seed.y);
  vec3 tint = color * instanceColor
    * mix(vec3(1.0), 0.82 + 0.32 * sin(seed.yzx + vec3(0.0, 2.1, 4.2)), tone);
  shine(tint, mat3(instanceMatrix) * normal, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
}
`;

/** Casca das frutas e enfeites. Usa os mesmos parâmetros da versão completa. */
export const economyMaterial = (
  uniforms: Record<string, IUniform>,
  brightness: number,
  gloss: number,
): ShaderMaterial =>
  new ShaderMaterial({
    vertexColors: true,
    uniforms: { ...uniforms, uBrightness: { value: brightness }, uGloss: { value: gloss } },
    vertexShader: SKIN_VERTEX,
    fragmentShader: FRAGMENT,
  });

/** Objetos em volta, que são desenhados em lote. */
export const economyToyMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    vertexColors: true,
    uniforms: { uGloss: { value: 0.25 } },
    vertexShader: TOY_VERTEX,
    fragmentShader: FRAGMENT,
  });
