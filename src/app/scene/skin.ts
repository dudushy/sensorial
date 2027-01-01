import {
  Color,
  Material,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshVertexLitMaterial,
} from '../engine';
import type { Graphics } from '../settings/graphics';
import { economyMaterial } from './economy';
import { Markings, blushColor } from './markings';
import { MotionUniforms, STILL, addMotion } from './motion';
import { SKIN_NOISE } from './noise';
import { SURFACES, SURFACE_LOOK, SURFACE_SHADER, Surface, surfaceUniforms } from './surfaces';

/** Pintinhas espalhadas: `cell` é a distância média entre elas, nas unidades do personagem. */
interface Spots {
  cell: number;
  radius: number;
  strength: number;
  color: string;
}

/**
 * Textura da casca, calculada no shader a partir da posição no personagem. Não há imagem:
 * o desenho acompanha a malha, não tem emenda e fica nítido em qualquer tamanho.
 */
export interface Skin {
  /** Material do mapa de textura, usado no nível de cinema. */
  surface?: Surface;
  /** 0 é espelhado, 1 é fosco. */
  roughness: number;
  /** Manchas suaves de claro e escuro. */
  mottle?: { scale: number; strength: number };
  spots?: Spots;
  /** Furinhos em baixo-relevo, como os da laranja. */
  pores?: { cell: number; radius: number; depth: number };
  /** Riscos do cabinho até a base, como os da maçã. */
  streaks?: { frequency: number; strength: number; color: string };
  /** Rede de fios em relevo, como a do melão. */
  net?: { scale: number; strength: number; color: string };
  /** Penugem ou pruína: contorno claro e aveludado. */
  fuzz?: number;
  /** Polpa à mostra: a casca acaba em `front` e, dali para a frente, há raios. */
  flesh?: { front: number; frequency: number; strength: number };
}

export const FOLIAGE: Skin = {
  surface: 'leaf',
  roughness: 0.42,
  mottle: { scale: 7, strength: 0.16 },
};

const VERTEX = `
varying vec3 vSkin;
/** Quanto a peça conserva a própria cor. Sem o atributo, vale zero: gira com o corpo. */
attribute float steady;
varying float vTurning;
`;

const CINEMATIC_VERTEX = `
attribute float matter;
varying vec3 vSkinNormal;
flat varying float vMatter;
`;

const CINEMATIC_FRAGMENT = `
#define CINEMATIC
varying vec3 vSkinNormal;
/** Material da peça; menor que zero é o do personagem, em \`uSurface\`. */
flat varying float vMatter;
uniform float uSurface;
${SURFACE_SHADER}
`;

const FRAGMENT = `
varying vec3 vSkin;
varying float vTurning;
uniform mat3 normalMatrix;
uniform float uHue, uFuzz, uDew, uWet, uRim;
uniform vec4 uRipple;
uniform vec2 uMottle, uStreaks, uNet;
uniform vec3 uSpots, uPores, uFlesh;
uniform vec3 uSpotColor, uStreakColor, uNetColor, uBlushColor;
/** Deslocamento do desenho e força das marquinhas. */
uniform vec2 uVary;
uniform vec4 uBlush;

${SKIN_NOISE}
vec3 skinHash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

/** Uma bolinha por célula: xyz é a distância ao centro, em raios; w é a máscara. */
vec4 skinDot(vec3 p, float cell, float radius, float keep) {
  vec3 q = p / cell;
  vec3 id = floor(q);
  vec3 h = skinHash3(id + 11.0);
  float r = min(0.48, radius / cell * (0.65 + 0.5 * h.x));
  vec3 d = (q - id - mix(vec3(r), vec3(1.0 - r), h)) / r;
  return vec4(d, (1.0 - smoothstep(0.55, 1.0, length(d))) * step(skinHash(id + 5.0), keep));
}

/** Some com o detalhe que ficaria menor que um pixel, para não cintilar. */
float skinFade(float detail) {
  return 1.0 - smoothstep(0.3, 0.9, length(fwidth(vSkin)) / detail);
}

vec3 skinRelief = vec3(0.0);
float skinGloss = 0.0;
float skinWear = 0.5;

vec3 skinColor(vec3 color) {
  vec3 p = vSkin;
  vec3 s = p + uVary.x;
  float peel = 1.0 - smoothstep(uFlesh.x - 0.8, uFlesh.x + 0.2, p.z);

  if (uMottle.y > 0.0) {
    float n = skinNoise(s / uMottle.x) * 0.65 + skinNoise(s / uMottle.x * 2.3 + 9.0) * 0.35;
    color *= 1.0 + (n - 0.5) * 2.0 * uMottle.y;
  }
  if (uStreaks.y > 0.0) {
    vec2 side = p.xz / (length(p.xz) + 4.0);
    float n = skinNoise(vec3(side * uStreaks.x, p.y * 0.012 + uVary.x));
    color = mix(color, uStreakColor, smoothstep(0.52, 0.8, n) * uStreaks.y * peel);
  }
  if (uFlesh.z > 0.0) {
    vec2 ray = p.xy / (length(p.xy) + 1.0);
    float n = skinNoise(vec3(ray * uFlesh.y, length(p.xy) * 0.03));
    color *= 1.0 + (n - 0.5) * 2.0 * uFlesh.z * (1.0 - peel);
  }
  if (uNet.y > 0.0) {
    float a = abs(skinNoise(s / uNet.x) - 0.5);
    float b = abs(skinNoise(s / uNet.x * 1.4 + 17.0) - 0.5);
    float line = 1.0 - smoothstep(0.02, 0.085, min(a, b));
    color = mix(color, uNetColor, line * uNet.y * skinFade(uNet.x * 0.2));
  }
  if (uSpots.z > 0.0) {
    float mask = skinDot(s, uSpots.x, uSpots.y, 0.75).w;
    color = mix(color, uSpotColor, mask * uSpots.z * peel * skinFade(uSpots.y));
  }
  if (uPores.z > 0.0) {
    vec4 pore = skinDot(s, uPores.x, uPores.y, 1.0);
    float strength = pore.w * uPores.z * peel * skinFade(uPores.y);
    skinRelief -= pore.xyz * strength;
    color *= 1.0 - 0.16 * strength;
  }
  if (uBlush.w > 0.0) {
    // Lado que pegou mais sol, com a borda irregular.
    float side = dot(normalize(p + 0.001), normalize(uBlush.xyz));
    side += (skinNoise(s / 30.0) - 0.5) * 0.5;
    color = mix(color, uBlushColor, smoothstep(0.1, 1.1, side) * uBlush.w * peel);
  }
  if (uVary.y > 0.0) {
    // Marquinhas de casca: poucas, tortas e de contorno macio.
    vec3 bent = s + (vec3(skinNoise(s / 6.0), skinNoise(s / 6.0 + 31.0), 0.5) - 0.5) * 9.0;
    float mark = skinDot(bent, 38.0, 6.5, 0.4).w;
    color = mix(color, color * vec3(0.62, 0.46, 0.34), mark * uVary.y * peel);
  }
  if (uDew > 0.0) {
    // Gotinhas de orvalho: lentes lisas que clareiam embaixo.
    vec4 drop = skinDot(s + 40.0, 21.0, 5.5, 0.5);
    float mask = smoothstep(0.0, 0.5, drop.w) * uDew * peel * skinFade(5.0);
    skinRelief += drop.xyz * mask * 0.85;
    skinGloss = mask;
    color *= 1.0 + mask * (0.22 - 0.3 * drop.y);
  }
  if (uWet > 0.0) {
    // Suco: película lisa em toda parte e gotas que escorrem devagar, cada faixa no seu ritmo.
    float lane = skinNoise(vec3(p.x, 0.0, p.z) / 13.0 + uVary.x);
    vec3 run = vec3(s.x, (s.y + uRipple.z * (5.0 + 14.0 * lane)) * 0.62, s.z);
    vec4 drop = skinDot(run, 24.0, 5.2, 0.42);
    float mask = smoothstep(0.0, 0.5, drop.w) * uWet * skinFade(5.0);
    skinRelief += drop.xyz * mask * 0.8;
    skinGloss = max(skinGloss, max(mask, uWet * (0.45 + 0.35 * lane)));
    color *= 1.0 - 0.06 * uWet + mask * (0.2 - 0.28 * drop.y);
  }
  #ifdef CINEMATIC
  if (uSurfaceFade < 1.0) {
    // Enquanto os mapas não chegam, microrrelevo calculado: nada na natureza é liso de perto.
    vec3 fine = vec3(skinNoise(s / 1.7), skinNoise(s / 1.7 + 7.0), skinNoise(s / 1.7 + 13.0)) - 0.5;
    skinRelief += fine * 0.2 * skinFade(1.7) * (1.0 - uSurfaceFade);
  }
  float broad = skinNoise(s / 24.0 + 3.0);
  skinWear = broad;
  if (uSurfaceFade > 0.0) {
    vec3 bump;
    int kind = int((vMatter < -0.5 ? uSurface : vMatter) + 0.5);
    vec3 at = SURFACE_LOOK[kind].w > 0.5 ? p + vec3(0.0, uVary.x, 0.0) : s;
    vec4 map = surfaceMap(at, normalize(vSkinNormal), kind, bump);
    skinRelief += bump * uSurfaceFade;
    skinWear = mix(skinWear, map.z * 0.8 + skinWear * 0.2, uSurfaceFade);
    float tone = (map.w - 0.5) * 2.0 + (broad - 0.5) * 0.35;
    color = surfaceTint(color, tone * SURFACE_LOOK[kind].z * uSurfaceFade);
  }
  #endif
  // Giro de matiz em torno do eixo dos cinzas (fórmula de Rodrigues).
  vec3 gray = vec3(0.57735);
  float turning = uHue * vTurning;
  color = color * cos(turning) + cross(gray, color) * sin(turning)
    + gray * dot(gray, color) * (1.0 - cos(turning));
  return clamp(color, 0.0, 1.0);
}
`;

/**
 * A casca calculada por vértice, para o material de luz por vértice: manchas, riscos, polpa, lado
 * corado e giro de matiz. O que é miúdo demais para um vértice (poros, pintas, rede, gotas) fica
 * de fora.
 */
const SIMPLE_VERTEX = `
attribute float steady;
uniform float uHue, uFuzz, uRim, uWet;
uniform vec2 uMottle, uStreaks, uVary;
uniform vec3 uFlesh, uStreakColor, uBlushColor;
uniform vec4 uBlush;
${SKIN_NOISE}
vec3 skinTint(vec3 tint, vec3 p) {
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
  return clamp(tint, 0.0, 1.0);
}
`;

/** A mesma casca com a luz por vértice: nenhuma conta de textura ou de luz é feita por pixel. */
function simpleSkinMaterial(
  skin: Skin,
  uniforms: Record<string, { value: unknown }>,
  motion: MotionUniforms,
  brightness: number,
): Material {
  const material = new MeshVertexLitMaterial({
    vertexColors: true,
    roughness: skin.roughness,
    metalness: 0,
  });
  material.color.setScalar(brightness);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    addMotion(shader, motion);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SIMPLE_VERTEX}`)
      .replace(
        '#include <color_vertex>',
        '#include <color_vertex>\nvColor = skinTint(vColor, position);',
      )
      .replace(
        '#include <vertex_surface>',
        `#include <vertex_surface>
        {
          // Casca molhada brilha mais; penugem e quem é quase preto ganham contorno de luz.
          roughnessFactor = mix(roughnessFactor, 0.3, 0.6 * uWet);
          float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
          totalEmissiveRadiance += mix(base, vec3(1.0), 0.35) * edge * edge * uFuzz;
          totalEmissiveRadiance += vec3(1.1) * pow(edge, 2.6) * uRim;
        }`,
      );
  };
  return material;
}

/** Peças de cor fixa de doces, instrumentos e brinquedos. */
export const trimSkin = (surface: Surface = 'plastic'): Skin => ({
  ...FOLIAGE,
  surface,
  roughness: SURFACE_LOOK[surface].roughness,
});

/** `clearcoat` é o verniz com reflexos nítidos; `economy`, a versão para TV. */
export type SkinGraphics = Pick<
  Graphics,
  'clearcoat' | 'detail' | 'economy' | 'simple' | 'textures'
>;

interface SkinOptions {
  /** Giro de matiz, em graus. */
  hue?: number;
  brightness?: number;
  dew?: number;
  /** Suco escorrendo, de 0 a 1. */
  wet?: number;
  /** Física de quem usa a pele. Sem isto, a peça não se deforma. */
  motion?: MotionUniforms;
  graphics?: SkinGraphics;
  markings?: Markings;
  /** Contorno de luz branca, de 0 a 1, para quem é escuro demais. */
  rim?: number;
}

/**
 * Material com a cor dos vértices, a textura da casca e giro de matiz por personagem.
 * Todas as peças usam o mesmo programa: trocar de personagem não compila shader.
 */
export function skinMaterial(
  skin: Skin,
  {
    hue = 0,
    brightness = 1,
    dew = 0,
    wet = 0,
    motion = STILL,
    graphics,
    markings,
    rim = 0,
  }: SkinOptions = {},
): Material {
  const { mottle, spots, pores, streaks, net, fuzz = 0, flesh } = skin;
  const strength = markings?.patternStrength ?? 1;
  const uniforms = {
    uVary: { value: [markings?.patternOffset ?? 0, markings?.blemishes ?? 0] },
    uBlush: { value: [...(markings?.blush ?? [0, 1, 0]), markings?.blushStrength ?? 0] },
    uBlushColor: { value: blushColor(markings) },
    uHue: { value: (hue * Math.PI) / 180 },
    uFuzz: { value: fuzz },
    uRim: { value: rim },
    uDew: { value: dew },
    uWet: { value: wet },
    uMottle: { value: [mottle?.scale ?? 1, (mottle?.strength ?? 0) * strength] },
    uStreaks: {
      value: [streaks?.frequency ?? 1, Math.min(1, (streaks?.strength ?? 0) * strength)],
    },
    uNet: { value: [net?.scale ?? 1, Math.min(1, (net?.strength ?? 0) * strength)] },
    uSpots: {
      value: [spots?.cell ?? 1, spots?.radius ?? 1, Math.min(1, (spots?.strength ?? 0) * strength)],
    },
    uPores: { value: [pores?.cell ?? 1, pores?.radius ?? 1, pores?.depth ?? 0] },
    uFlesh: { value: [flesh?.front ?? 1e4, flesh?.frequency ?? 1, flesh?.strength ?? 0] },
    uSpotColor: { value: new Color(spots?.color) },
    uStreakColor: { value: new Color(streaks?.color) },
    uNetColor: { value: new Color(net?.color) },
  };
  if (graphics?.economy) {
    const gloss = (skin.fuzz ? 0.05 : Math.max(0.08, 0.55 - skin.roughness)) + wet * 0.25;
    return economyMaterial({ ...uniforms, ...motion }, brightness, gloss);
  }
  if (graphics?.simple) return simpleSkinMaterial(skin, uniforms, motion, brightness);
  const base = {
    vertexColors: true,
    roughness: skin.roughness,
    metalness: 0,
  };
  const material = graphics?.clearcoat
    ? new MeshPhysicalMaterial({
        ...base,
        // Casca aveludada quase não tem verniz; nunca zero, para o programa ser o mesmo.
        clearcoat: skin.fuzz ? 0.03 : Math.max(0.06, 0.95 - skin.roughness * 1.5),
        clearcoatRoughness: 0.1,
      })
    : new MeshStandardMaterial(base);
  const cinematic = !!graphics?.textures;
  const { surface = 'plastic' } = skin;
  const uSurface = { value: SURFACES.indexOf(surface) };
  if (cinematic && surface === 'metal') {
    material.metalness = 0.85;
    material.roughness = Math.max(0.2, skin.roughness);
  }
  material.color.setScalar(brightness);

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, cinematic ? { ...surfaceUniforms, uSurface } : {});
    addMotion(shader, motion);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${VERTEX}${cinematic ? CINEMATIC_VERTEX : ''}`,
      )
      .replace(
        'vec3 transformed = motionPosition;',
        `vec3 transformed = motionPosition;
        vSkin = position;
        vTurning = 1.0 - steady;
        ${cinematic ? 'vSkinNormal = normal; vMatter = matter;' : ''}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${cinematic ? CINEMATIC_FRAGMENT : ''}\n${FRAGMENT}`,
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb = skinColor(diffuseColor.rgb);',
      )
      .replace(
        '#include <clearcoat_normal_fragment_begin>',
        `#include <clearcoat_normal_fragment_begin>
        #if defined(CINEMATIC) && defined(USE_CLEARCOAT)
        // O verniz acompanha o relevo, só que mais liso.
        clearcoatNormal = normalize(mix(clearcoatNormal, normal, 0.55));
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        #ifdef CINEMATIC
        vec4 feel = SURFACE_FEEL[int(max(vMatter, 0.0) + 0.5)];
        bool ownMatter = vMatter > -0.5;
        if (ownMatter) roughnessFactor = feel.x;
        #endif
        roughnessFactor = mix(roughnessFactor * (0.75 + 0.5 * skinWear), 0.06, skinGloss);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        #ifdef CINEMATIC
        if (ownMatter) metalnessFactor = feel.y * 0.85;
        #endif`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #if defined(CINEMATIC) && defined(USE_CLEARCOAT)
        if (ownMatter) material.clearcoat = feel.z;
        #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(normalize(normalMatrix[0]), normalize(normalMatrix[1]), normalize(normalMatrix[2])) * skinRelief);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
          totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0), 0.35) * rim * rim * uFuzz;
          // Pela forma, sem o relevo da casca: o pelo do gato preto ficaria cinza.
          float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
          totalEmissiveRadiance += vec3(1.1) * pow(edge, 2.6) * uRim;
          #ifdef CINEMATIC
          // Luz que entra na polpa e sai do lado da sombra, mais quente.
          float facing = dot(normal, normalize(vec3(-0.36, 0.6, 0.72)));
          float inside = clamp((facing + 0.55) / 1.55, 0.0, 1.0) - clamp(facing, 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.55, 0.42) * inside * 0.32;
          totalEmissiveRadiance += diffuseColor.rgb * pow(rim, 3.0) * 0.2;
          #endif
        }`,
      );
  };
  return material;
}
