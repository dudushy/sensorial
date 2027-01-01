import type { Shading } from './materials';

/**
 * Shaders do motor. Os trechos `#include <nome>` são pontos de encaixe: um material troca o
 * trecho pelo que precisa, e os que sobram viram o código padrão daqui.
 */

/** Luzes que um programa conhece: muda o código, então muda o programa. */
export interface LightSetup {
  spots: number;
  spotShadows: boolean;
  sunShadow: boolean;
}

/** O que muda entre os programas de um mesmo material. */
export interface Variant extends LightSetup {
  instanced: boolean;
  instanceColors: boolean;
  vertexColors: boolean;
  /** Converte para as cores da tela; em uma imagem intermediária, fica em luz linear. */
  screen: boolean;
  toneMapped: boolean;
}

const PRECISION = `precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp sampler2DShadow;
`;

const defines = (names: Record<string, boolean | number>): string =>
  Object.entries(names)
    .filter(([, value]) => value !== false)
    .map(([name, value]) => `#define ${name}${value === true ? '' : ` ${value}`}\n`)
    .join('');

export const vertexPrefix = (variant: Variant): string => `#version 300 es
${PRECISION}#define attribute in
#define varying out
#define texture2D texture
${defines({
  USE_COLOR: variant.vertexColors,
  USE_INSTANCING: variant.instanced,
  USE_INSTANCING_COLOR: variant.instanceColors,
  SCREEN_OUTPUT: variant.screen,
  TONE_MAPPING: variant.screen && variant.toneMapped,
})}uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, viewMatrix;
uniform mat3 normalMatrix;
uniform vec3 cameraPosition;
in vec3 position;
in vec3 normal;
in vec2 uv;
#ifdef USE_COLOR
in vec3 color;
#endif
#ifdef USE_INSTANCING
in mat4 instanceMatrix;
#endif
#ifdef USE_INSTANCING_COLOR
in vec3 instanceColor;
#endif
`;

export const fragmentPrefix = (variant: Variant): string => `#version 300 es
${PRECISION}#define varying in
#define texture2D texture
#define gl_FragColor fragColor
${defines({
  USE_COLOR: variant.vertexColors,
  USE_INSTANCING: variant.instanced,
  SCREEN_OUTPUT: variant.screen,
  TONE_MAPPING: variant.screen && variant.toneMapped,
})}layout(location = 0) out highp vec4 fragColor;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
uniform float toneMappingExposure;

vec4 sRGBTransferOETF(vec4 value) {
  return vec4(mix(
    pow(max(value.rgb, 0.0), vec3(0.41666)) * 1.055 - 0.055,
    value.rgb * 12.92,
    vec3(lessThanEqual(value.rgb, vec3(0.0031308)))), value.a);
}

vec4 linearToOutputTexel(vec4 value) {
  #ifdef SCREEN_OUTPUT
  return sRGBTransferOETF(value);
  #else
  return value;
  #endif
}

/** Curva neutra: guarda as cores como são até perto do branco e só então comprime. */
vec3 toneMapping(vec3 color) {
  const float start = 0.76;
  const float desaturation = 0.15;
  color *= toneMappingExposure;
  float low = min(color.r, min(color.g, color.b));
  color -= low < 0.08 ? low - 6.25 * low * low : 0.04;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < start) return color;
  float d = 1.0 - start;
  float squeezed = 1.0 - d * d / (peak + d - start);
  color *= squeezed / peak;
  float gray = 1.0 - 1.0 / (desaturation * (peak - squeezed) + 1.0);
  return mix(color, vec3(squeezed), gray);
}
`;

/** Código padrão de cada ponto de encaixe. */
const CHUNKS: Record<string, string> = {
  common: '',
  uv_vertex: `#ifdef USE_MAP
  vMapUv = (mapTransform * vec3(uv, 1.0)).xy;
  #endif`,
  color_vertex: `vColor = vec3(1.0);
  #ifdef USE_COLOR
  vColor *= color;
  #endif
  #ifdef USE_INSTANCING_COLOR
  vColor *= instanceColor;
  #endif`,
  beginnormal_vertex: 'vec3 objectNormal = normal;',
  begin_vertex: 'vec3 transformed = position;',
  color_fragment: 'diffuseColor.rgb *= vColor;',
  roughnessmap_fragment: '',
  metalnessmap_fragment: '',
  normal_fragment_maps: '',
  clearcoat_normal_fragment_begin: '',
  emissivemap_fragment: `#ifdef USE_EMISSIVEMAP
  totalEmissiveRadiance *= texture(emissiveMap, vMapUv).rgb;
  #endif`,
  lights_physical_fragment: '',
  opaque_fragment: 'gl_FragColor = vec4(outgoingLight, diffuseColor.a);',
  tonemapping_fragment: `#ifdef TONE_MAPPING
  gl_FragColor.rgb = toneMapping(gl_FragColor.rgb);
  #endif`,
  colorspace_fragment: 'gl_FragColor = linearToOutputTexel(gl_FragColor);',
  vertex_surface: '',
};

/** Troca os pontos de encaixe que sobraram pelo código padrão. */
export const resolveIncludes = (source: string, extra: Record<string, string> = {}): string =>
  source.replace(/#include <(\w+)>/g, (_, name: string) => {
    const chunk = extra[name] ?? CHUNKS[name];
    if (chunk === undefined) throw new Error(`Trecho de shader desconhecido: ${name}`);
    return chunk;
  });

const LIT_VERTEX = `
#include <common>
varying vec3 vViewPosition;
varying vec3 vWorldPosition;
varying vec3 vNormal;
varying vec3 vColor;
#ifdef USE_MAP
uniform mat3 mapTransform;
varying vec2 vMapUv;
#endif
void main() {
  #include <uv_vertex>
  #include <color_vertex>
  #include <beginnormal_vertex>
  #include <begin_vertex>
  vec4 placed = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  placed = instanceMatrix * placed;
  // A cópia pode ter tamanho diferente em cada eixo: a normal segue a inversa transposta.
  mat3 turn = mat3(instanceMatrix);
  objectNormal /= vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2]));
  objectNormal = turn * objectNormal;
  #endif
  vec4 seen = modelViewMatrix * placed;
  vNormal = normalize(normalMatrix * objectNormal);
  vViewPosition = -seen.xyz;
  vWorldPosition = (modelMatrix * placed).xyz;
  gl_Position = projectionMatrix * seen;
}
`;

const LIGHT_UNIFORMS = `
uniform vec3 hemiSky, hemiGround, hemiUp;
uniform vec3 sunDirection[2], sunColor[2];
uniform vec4 envLook;
#ifdef SUN_SHADOW
uniform sampler2DShadow sunShadowMap;
uniform mat4 sunShadowMatrix;
/** Desvio, desvio pela normal, raio em frações do mapa e força. */
uniform vec4 sunShadowLook;
#endif
#if NUM_SPOTS > 0
uniform vec3 spotPosition[NUM_SPOTS], spotDirection[NUM_SPOTS], spotColor[NUM_SPOTS];
/** Cosseno da borda do cone e de onde a penumbra começa. */
uniform vec2 spotCone[NUM_SPOTS];
#ifdef SPOT_SHADOWS
uniform mat4 spotShadowMatrix[NUM_SPOTS];
uniform vec4 spotShadowLook[NUM_SPOTS];
#endif
#endif
`;

const SHADOWS = `
#if defined(SUN_SHADOW) || defined(SPOT_SHADOWS)
/** Ruído que muda de pixel em pixel: gira as amostras e troca faixas por um grão fino. */
float shadowTurn() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
}

/** Quanto de luz chega, de 0 a 1: nove leituras em espiral, cada uma já com a média de quatro. */
float shadowLight(sampler2DShadow map, vec4 at, vec4 look) {
  vec3 p = at.xyz / at.w;
  p.z += look.x;
  if (at.w <= 0.0 || any(greaterThan(abs(p - 0.5), vec3(0.5)))) return 1.0;
  float turn = shadowTurn() * 6.2832;
  float lit = 0.0;
  for (int i = 0; i < 9; i++) {
    float angle = turn + float(i) * 2.39996;
    float reach = sqrt((float(i) + 0.5) / 9.0) * look.z;
    lit += texture(map, vec3(p.xy + vec2(cos(angle), sin(angle)) * reach, p.z));
  }
  return mix(1.0, lit / 9.0, look.w);
}
#endif
`;

const ENVIRONMENT = `
/** Um refletor de estúdio: mancha de luz em volta de \`at\`, que se abre com a rugosidade. */
float softbox(vec3 way, vec3 at, float size, float blur) {
  float spread = size * size + blur;
  return exp((dot(way, at) - 1.0) / spread) * (size * size / spread);
}

/**
 * Estúdio calculado: teto claro, chão escuro e cinco refletores. Não há imagem do ambiente:
 * a direção e a rugosidade bastam para dizer quanta luz vem de cada lado.
 */
vec3 studioLight(vec3 way, float roughness) {
  way.xz = mat2(envLook.x, -envLook.y, envLook.y, envLook.x) * way.xz;
  float blur = roughness * roughness * 0.7;
  float soft = 0.45 + 1.4 * roughness;
  vec3 light = mix(vec3(0.2, 0.19, 0.22), vec3(0.52, 0.53, 0.58),
    smoothstep(-soft, soft, way.y + 0.15));
  light += vec3(2.6, 2.55, 2.4) * softbox(way, vec3(0.0, 1.0, 0.0), 0.42, blur);
  light += vec3(5.6, 5.2, 4.6) * softbox(way, vec3(-0.588, 0.343, 0.733), 0.17, blur);
  light += vec3(3.4, 3.8, 4.6) * softbox(way, vec3(0.825, 0.206, -0.526), 0.15, blur);
  light += vec3(2.4, 2.4, 2.6) * softbox(way, vec3(-0.976, 0.098, -0.195), 0.2, blur);
  light += vec3(1.1, 1.05, 1.0) * softbox(way, vec3(0.287, -0.096, 0.953), 0.34, blur);
  return light * envLook.z;
}
`;

const BRDF = `
const float PI = 3.14159265;

struct PhysicalMaterial {
  vec3 diffuseColor;
  vec3 specularColor;
  float roughness;
  float clearcoat;
  float clearcoatRoughness;
};

/** Brilho de uma luz direta: microfacetas GGX com a sombra entre elas. */
vec3 gloss(vec3 n, vec3 v, vec3 l, vec3 f0, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  vec3 h = normalize(l + v);
  float nl = clamp(dot(n, l), 0.0, 1.0);
  float nv = clamp(dot(n, v), 0.0001, 1.0);
  float nh = clamp(dot(n, h), 0.0, 1.0);
  float vh = clamp(dot(v, h), 0.0, 1.0);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float spread = a2 / (PI * d * d);
  float seen = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv)
    + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 0.00001);
  float edge = exp2((-5.55473 * vh - 6.98316) * vh);
  return (f0 * (1.0 - edge) + edge) * (spread * seen);
}

/** Quanto do ambiente é refletido nesta inclinação: fator da cor e parcela fixa. */
vec2 mirrorShare(float nv, float roughness) {
  vec4 r = roughness * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
`;

/** Soma da luz dos holofotes: um bloco por lâmpada, porque cada sombra tem o próprio mapa. */
const spotBlock = (index: number, shadows: boolean): string => `
  if (spotColor[${index}].r + spotColor[${index}].g + spotColor[${index}].b > 0.0) {
    vec3 reach = spotPosition[${index}] + vViewPosition;
    vec3 l = normalize(reach);
    float inside = smoothstep(spotCone[${index}].x, spotCone[${index}].y,
      dot(l, spotDirection[${index}]));
    if (inside > 0.0) {
      vec3 power = spotColor[${index}] * inside;
      ${
        shadows
          ? `power *= shadowLight(spotShadowMap${index}, spotShadowMatrix[${index}]
        * vec4(vWorldPosition + worldNormal * spotShadowLook[${index}].y, 1.0),
        spotShadowLook[${index}]);`
          : ''
      }
      addLight(l, power);
    }
  }`;

const lighting = ({ spots, spotShadows }: LightSetup): string => `
  vec3 viewWay = normalize(vViewPosition);
  vec3 directDiffuse = vec3(0.0), directGloss = vec3(0.0), coatGloss = vec3(0.0);
  #if defined(SUN_SHADOW) || defined(SPOT_SHADOWS)
  vec3 worldNormal = normalize((vec4(flatNormal, 0.0) * viewMatrix).xyz);
  #endif
  #define addLight(l, power) { \\
    vec3 irradiance = (power) * clamp(dot(normal, l), 0.0, 1.0); \\
    directDiffuse += irradiance; \\
    ADD_GLOSS(l, power, irradiance) \\
  }
  #ifndef SPOTS_ONLY
  for (int i = 0; i < 2; i++) {
    vec3 power = sunColor[i];
    #ifdef SUN_SHADOW
    if (i == 0) power *= shadowLight(sunShadowMap, sunShadowMatrix
      * vec4(vWorldPosition + worldNormal * sunShadowLook.y, 1.0), sunShadowLook);
    #endif
    addLight(sunDirection[i], power);
  }
  #endif
  ${Array.from({ length: spots }, (_, index) => spotBlock(index, spotShadows)).join('')}
`;

const LIT_FRAGMENT = `
#include <common>
uniform vec3 diffuse;
uniform float opacity;
uniform float roughness, metalness;
uniform vec3 emissive;
#ifdef USE_CLEARCOAT
uniform float clearcoat, clearcoatRoughness;
#endif
#ifdef USE_MAP
uniform sampler2D map;
varying vec2 vMapUv;
#endif
#ifdef USE_EMISSIVEMAP
uniform sampler2D emissiveMap;
#endif
varying vec3 vViewPosition;
varying vec3 vWorldPosition;
varying vec3 vNormal;
varying vec3 vColor;
#include <lights_pars>
void main() {
  vec4 diffuseColor = vec4(diffuse, opacity);
  vec3 totalEmissiveRadiance = emissive;
  #ifdef USE_MAP
  diffuseColor *= texture(map, vMapUv);
  #endif
  #include <color_fragment>
  #ifdef UNLIT
  vec3 outgoingLight = diffuseColor.rgb;
  #else
  float roughnessFactor = roughness;
  #include <roughnessmap_fragment>
  float metalnessFactor = metalness;
  #include <metalnessmap_fragment>
  vec3 normal = normalize(vNormal);
  vec3 flatNormal = normal;
  #include <normal_fragment_maps>
  vec3 clearcoatNormal = flatNormal;
  #include <clearcoat_normal_fragment_begin>
  #include <emissivemap_fragment>
  PhysicalMaterial material;
  material.diffuseColor = diffuseColor.rgb * (1.0 - metalnessFactor);
  material.specularColor = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
  // Superfície muito curva em poucos pixels: fica mais fosca, para o brilho não cintilar.
  vec3 bend = max(abs(dFdx(flatNormal)), abs(dFdy(flatNormal)));
  float curved = max(max(bend.x, bend.y), bend.z);
  material.roughness = min(max(roughnessFactor, 0.0525) + curved, 1.0);
  #ifdef USE_CLEARCOAT
  material.clearcoat = clearcoat;
  material.clearcoatRoughness = min(max(clearcoatRoughness, 0.0525) + curved, 1.0);
  #else
  material.clearcoat = 0.0;
  material.clearcoatRoughness = 1.0;
  #endif
  #include <lights_physical_fragment>
  #include <lights_fragment_begin>
  #endif
  #include <opaque_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const PHYSICAL_END = `
  vec3 outgoingLight = (directDiffuse / PI) * material.diffuseColor + directGloss;
  #ifndef SPOTS_ONLY
  vec3 sky = mix(hemiGround, hemiSky, 0.5 * dot(normal, hemiUp) + 0.5);
  outgoingLight += sky / PI * material.diffuseColor;
  if (envLook.z > 0.0) {
    mat3 toWorld = transpose(mat3(viewMatrix));
    float nv = clamp(dot(normal, viewWay), 0.0, 1.0);
    vec2 share = mirrorShare(nv, material.roughness);
    outgoingLight += studioLight(toWorld * normal, 1.0) * material.diffuseColor
      + studioLight(toWorld * reflect(-viewWay, normal), material.roughness)
        * (material.specularColor * share.x + share.y);
    #ifdef USE_CLEARCOAT
    float coatNv = clamp(dot(clearcoatNormal, viewWay), 0.0, 1.0);
    vec2 coatShare = mirrorShare(coatNv, material.clearcoatRoughness);
    coatGloss += studioLight(toWorld * reflect(-viewWay, clearcoatNormal),
      material.clearcoatRoughness) * (0.04 * coatShare.x + coatShare.y);
    #endif
  }
  #endif
  #ifdef USE_CLEARCOAT
  {
    // O verniz reflete uma parte da luz antes de ela chegar à tinta.
    float coatNv = clamp(dot(clearcoatNormal, viewWay), 0.0, 1.0);
    float kept = 0.04 + 0.96 * pow(1.0 - coatNv, 5.0);
    outgoingLight = outgoingLight * (1.0 - material.clearcoat * kept)
      + coatGloss * material.clearcoat;
  }
  #endif
  outgoingLight += totalEmissiveRadiance;
`;

const GLOSS_PHYSICAL = `
#ifdef USE_CLEARCOAT
#define ADD_GLOSS(l, power, irradiance) \\
  directGloss += irradiance * gloss(normal, viewWay, l, material.specularColor, material.roughness); \\
  coatGloss += (power) * clamp(dot(clearcoatNormal, l), 0.0, 1.0) \\
    * gloss(clearcoatNormal, viewWay, l, vec3(0.04), material.clearcoatRoughness);
#else
#define ADD_GLOSS(l, power, irradiance) \\
  directGloss += irradiance * gloss(normal, viewWay, l, material.specularColor, material.roughness);
#endif
`;

/**
 * Luz calculada por vértice, para placa de vídeo fraca: lá o que pesa é a conta feita em cada
 * pixel, e uma TV tem quase um milhão deles contra poucas dezenas de milhares de vértices. As
 * luzes e as fórmulas são as mesmas do material completo; o pixel só recebe a cor pronta.
 */
const VERTEX_LIT_VERTEX = `
#include <common>
uniform vec3 diffuse;
uniform float roughness, metalness;
uniform vec3 emissive;
uniform float toneMappingExposure;
varying vec3 vViewPosition;
varying vec3 vNormal;
/** Sem textura: a cor final, já nas cores da tela. Com textura: a luz que a textura multiplica. */
varying mediump vec3 vShade;
#ifdef USE_MAP
uniform mat3 mapTransform;
varying vec2 vMapUv;
/** O brilho não passa pela textura. */
varying mediump vec3 vGloss;
#endif
vec3 vColor;
#include <lights_pars>
void main() {
  #include <uv_vertex>
  #include <color_vertex>
  #include <beginnormal_vertex>
  #include <begin_vertex>
  vec4 placed = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  placed = instanceMatrix * placed;
  mat3 turn = mat3(instanceMatrix);
  objectNormal /= vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2]));
  objectNormal = turn * objectNormal;
  #endif
  vec4 seen = modelViewMatrix * placed;
  vec3 normal = normalize(normalMatrix * objectNormal);
  vNormal = normal;
  vViewPosition = -seen.xyz;
  gl_Position = projectionMatrix * seen;
  vec3 base = diffuse * vColor;
  float roughnessFactor = roughness;
  float metalnessFactor = metalness;
  vec3 totalEmissiveRadiance = emissive;
  #include <vertex_surface>
  PhysicalMaterial material;
  material.diffuseColor = base * (1.0 - metalnessFactor);
  material.specularColor = mix(vec3(0.04), base, metalnessFactor);
  // Brilho fino demais pularia de um vértice para o outro: o mais nítido aqui já é largo.
  material.roughness = clamp(roughnessFactor, 0.3, 1.0);
  material.clearcoat = 0.0;
  material.clearcoatRoughness = 1.0;
  #include <lights_vertex>
}
`;

const VERTEX_LIT_FRAGMENT = `
#include <common>
uniform float opacity;
varying vec3 vViewPosition;
varying vec3 vNormal;
varying mediump vec3 vShade;
#ifdef USE_MAP
uniform sampler2D map;
varying vec2 vMapUv;
varying mediump vec3 vGloss;
#endif
#ifdef USE_EMISSIVEMAP
uniform sampler2D emissiveMap;
uniform vec3 emissive;
#endif
void main() {
  mediump vec4 diffuseColor = vec4(1.0, 1.0, 1.0, opacity);
  #ifdef USE_MAP
  mediump vec4 texel = texture(map, vMapUv);
  diffuseColor.a *= texel.a;
  mediump vec3 outgoingLight = vShade * texel.rgb + vGloss;
  #ifdef USE_EMISSIVEMAP
  outgoingLight += emissive * texture(emissiveMap, vMapUv).rgb;
  #endif
  #else
  mediump vec3 outgoingLight = vShade;
  #endif
  #include <opaque_fragment>
  #ifdef USE_MAP
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #endif
}
`;

/** As cores da tela calculadas no vértice, com as mesmas curvas do pixel. */
const VERTEX_SCREEN = `
vec3 vertexScreen(vec3 color) {
  #ifdef TONE_MAPPING
  const float start = 0.76;
  color *= toneMappingExposure;
  float low = min(color.r, min(color.g, color.b));
  color -= low < 0.08 ? low - 6.25 * low * low : 0.04;
  float peak = max(color.r, max(color.g, color.b));
  if (peak >= start) {
    float d = 1.0 - start;
    float squeezed = 1.0 - d * d / (peak + d - start);
    color *= squeezed / peak;
    float gray = 1.0 - 1.0 / (0.15 * (peak - squeezed) + 1.0);
    color = mix(color, vec3(squeezed), gray);
  }
  #endif
  #ifdef SCREEN_OUTPUT
  color = mix(pow(max(color, 0.0), vec3(0.41666)) * 1.055 - 0.055, color * 12.92,
    vec3(lessThanEqual(color, vec3(0.0031308))));
  #endif
  return color;
}
`;

const VERTEX_LIT_END = `
  vec3 lightIn = directDiffuse / PI;
  vec3 glossOut = directGloss;
  vec3 sky = mix(hemiGround, hemiSky, 0.5 * dot(normal, hemiUp) + 0.5);
  lightIn += sky / PI;
  if (envLook.z > 0.0) {
    mat3 toWorld = transpose(mat3(viewMatrix));
    float nv = clamp(dot(normal, viewWay), 0.0, 1.0);
    vec2 share = mirrorShare(nv, material.roughness);
    lightIn += studioLight(toWorld * normal, 1.0);
    glossOut += studioLight(toWorld * reflect(-viewWay, normal), material.roughness)
      * (material.specularColor * share.x + share.y);
  }
  #ifdef USE_MAP
  vShade = lightIn * material.diffuseColor;
  #ifdef USE_EMISSIVEMAP
  vGloss = glossOut;
  #else
  vGloss = glossOut + totalEmissiveRadiance;
  #endif
  #else
  vShade = vertexScreen(lightIn * material.diffuseColor + glossOut + totalEmissiveRadiance);
  #endif
`;

/** Código de um material iluminado, ainda com os pontos de encaixe. */
export function litSource(shading: Shading): { vertexShader: string; fragmentShader: string } {
  if (shading === 'depth') {
    return { vertexShader: LIT_VERTEX, fragmentShader: 'void main() {}\n' };
  }
  if (shading === 'vertex') {
    return { vertexShader: VERTEX_LIT_VERTEX, fragmentShader: VERTEX_LIT_FRAGMENT };
  }
  return { vertexShader: LIT_VERTEX, fragmentShader: LIT_FRAGMENT };
}

/** Definições e trechos que dependem das luzes da cena. */
export function litChunks(
  shading: Shading,
  setup: LightSetup,
  features: { map: boolean; emissiveMap: boolean; clearcoat: boolean },
): { defines: string; chunks: Record<string, string> } {
  if (shading === 'vertex') {
    // Sem sombra de holofote: ela é lida pixel a pixel, e este material existe para não fazer isso.
    return {
      defines: defines({
        USE_MAP: features.map,
        USE_EMISSIVEMAP: features.emissiveMap && features.map,
        NUM_SPOTS: setup.spots,
      }),
      chunks: {
        lights_pars: `${LIGHT_UNIFORMS}${ENVIRONMENT}${BRDF}${GLOSS_PHYSICAL}${VERTEX_SCREEN}`,
        lights_vertex: `${lighting({ ...setup, spotShadows: false })}${VERTEX_LIT_END}`,
      },
    };
  }
  const lit = shading === 'physical' || shading === 'lambert';
  const spotMaps = Array.from(
    { length: setup.spotShadows ? setup.spots : 0 },
    (_, index) => `uniform sampler2DShadow spotShadowMap${index};\n`,
  ).join('');
  return {
    defines: defines({
      USE_MAP: features.map,
      USE_EMISSIVEMAP: features.emissiveMap && features.map,
      USE_CLEARCOAT: features.clearcoat,
      UNLIT: !lit,
      SPOTS_ONLY: shading === 'lambert',
      NUM_SPOTS: lit ? setup.spots : 0,
      SUN_SHADOW: lit && shading !== 'lambert' && setup.sunShadow,
      SPOT_SHADOWS: lit && setup.spotShadows && setup.spots > 0,
    }),
    chunks: {
      lights_pars: lit
        ? `${LIGHT_UNIFORMS}${spotMaps}${SHADOWS}${ENVIRONMENT}${BRDF}${
            shading === 'lambert' ? '#define ADD_GLOSS(l, power, irradiance)\n' : GLOSS_PHYSICAL
          }`
        : '',
      lights_fragment_begin: lit
        ? `${lighting(setup)}${
            shading === 'lambert'
              ? 'vec3 outgoingLight = (directDiffuse / PI) * material.diffuseColor;'
              : PHYSICAL_END
          }`
        : '',
    },
  };
}
