import { IUniform, ShaderMaterial } from '../engine';
import { MOTION_SHADER } from './motion';
import { SKIN_NOISE } from './noise';

/**
 * Pintura de desenho animado, para placa de vídeo de TV: cor e textura são calculadas por
 * vértice, e cada pixel só escolhe entre luz, sombra e brilho, sem meio-termo. O contorno fica
 * com o `ink.ts`.
 */
const LIGHT = `
varying mediump vec3 vShade;
varying mediump vec3 vFacing;
varying mediump float vDepth;
void shine(vec3 color, vec3 normal, float brightness) {
  // Já nas cores da tela, para não converter pixel a pixel.
  vShade = pow(min(color * brightness, vec3(1.0)), vec3(0.4545));
  vFacing = normalize(normalMatrix * normal);
}
`;

const FRAGMENT = `
varying mediump vec3 vShade;
varying mediump vec3 vFacing;
varying mediump float vDepth;
uniform mediump float uGloss;
uniform mediump float uRim;
void main() {
  mediump vec3 n = normalize(vFacing);
  // A divisa entre luz e sombra tem a largura de um pixel da folha: mais fina que isso, ela
  // sai riscada em casca de relevo miúdo, como a do milho.
  mediump float turn = dot(n, vec3(-0.45, 0.62, 0.64));
  mediump float soft = max(fwidth(turn), 0.07);
  mediump float lit = smoothstep(0.13 - soft, 0.13 + soft, turn);
  mediump vec3 color = vShade * mix(vec3(0.68, 0.6, 0.76), vec3(1.0), lit);
  // Mancha de brilho com borda, como a de um desenho.
  mediump float shine = smoothstep(0.955, 0.965, dot(n, vec3(-0.42, 0.55, 0.722)));
  // Na quina de uma peça fina, como a folha do milho, a normal vira de uma vez e o brilho
  // sairia como um fio branco, que borrado vira uma faixa cinza: ali ele não entra.
  shine *= 1.0 - smoothstep(0.15, 0.35, length(fwidth(n)));
  color = mix(color, vec3(1.0), shine * min(uGloss * 1.6, 0.75));
  // Contorno de luz branca em quem é quase preto.
  color = mix(color, vec3(1.0), uRim * min(1.0, 1.1 * pow(1.0 - abs(n.z), 2.6)));
  // A transparência guarda a profundidade, para o \`ink.ts\` saber onde passar as linhas.
  gl_FragColor = vec4(color, 0.6 + 0.35 * (1.0 - vDepth));
}
`;

const SKIN_VERTEX = `
attribute float steady;
uniform float uHue, uBrightness;
uniform vec2 uMottle, uStreaks, uVary;
uniform vec3 uFlesh, uStreakColor, uBlushColor;
uniform vec4 uBlush;
${SKIN_NOISE}
${LIGHT}
${MOTION_SHADER}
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
  float turning = uHue * (1.0 - steady);
  tint = tint * cos(turning) + cross(gray, tint) * sin(turning)
    + gray * dot(gray, tint) * (1.0 - cos(turning));
  // A textura fica na posição de repouso: a carne se mexe e leva o desenho junto.
  vec3 facing = normal;
  motionMove(p, facing);
  shine(clamp(tint, 0.0, 1.0), facing, uBrightness);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  // A câmera do desenho não tem perspectiva: a profundidade anda em passos iguais.
  vDepth = gl_Position.z * 0.5 + 0.5;
}
`;

const TOY_VERTEX = `
${LIGHT}
void main() {
  vec3 seed = fract(instanceColor * vec3(91.7, 57.3, 73.9)) * 6.283;
  float tone = 0.5 + 0.5 * sin(dot(position, sin(seed.zxy)) * 1.8 + seed.y);
  vec3 tint = color * instanceColor
    * mix(vec3(1.0), 0.82 + 0.32 * sin(seed.yzx + vec3(0.0, 2.1, 4.2)), tone);
  shine(tint, mat3(instanceMatrix) * normal, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vDepth = gl_Position.z * 0.5 + 0.5;
}
`;

/** Casca dos personagens e enfeites. Usa os mesmos parâmetros da versão completa. */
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

/** Objetos em volta: cada modelo é desenhado uma vez só, em uma folha. */
export const economyToyMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    vertexColors: true,
    uniforms: { uGloss: { value: 0.25 } },
    vertexShader: TOY_VERTEX,
    fragmentShader: FRAGMENT,
  });
