import type { Texture, WebGLRenderer } from 'three';

/** Materiais com mapa de textura próprio, na ordem das camadas do mapa. */
export const SURFACES = [
  'peel',
  'wax',
  'flesh',
  'rough',
  'crumb',
  'crust',
  'wood',
  'metal',
  'plastic',
  'plush',
  'cream',
  'leather',
  'leaf',
  'fabric',
  'apple',
  'husk',
  'rind',
  'stem',
  'chocolate',
  'paper',
  'meat',
  'velvet',
  'fur',
  'scales',
  'feather',
] as const;
export type Surface = (typeof SURFACES)[number];

interface SurfaceLook {
  /**
   * Lado do azulejo, nas unidades do personagem. No tamanho do show, uma unidade tem perto de
   * um pixel: desenho miúdo demais some, e a peça parece lisa.
   */
  size: number;
  /** Força do relevo. */
  relief: number;
  /** Força da variação de cor. */
  shade: number;
  /** 0 é espelhado, 1 é fosco. Vale para as peças; a casca usa a da própria `Skin`. */
  roughness: number;
  metal?: boolean;
  /** Verniz por cima, de 0 a 1. */
  coat: number;
  /** O desenho corre do cabinho até a base, em volta do eixo, como na maçã. */
  meridian?: boolean;
}

export const SURFACE_LOOK: Record<Surface, SurfaceLook> = {
  peel: { size: 115, relief: 0.8, shade: 0.6, roughness: 0.34, coat: 0.45 },
  wax: { size: 150, relief: 0.25, shade: 0.6, roughness: 0.24, coat: 0.6 },
  flesh: { size: 135, relief: 0.55, shade: 0.6, roughness: 0.32, coat: 0.45 },
  rough: { size: 135, relief: 0.85, shade: 0.75, roughness: 0.75, coat: 0.03 },
  crumb: { size: 125, relief: 1, shade: 0.75, roughness: 0.85, coat: 0 },
  crust: { size: 140, relief: 0.85, shade: 0.85, roughness: 0.55, coat: 0.12 },
  wood: { size: 150, relief: 0.4, shade: 0.95, roughness: 0.42, coat: 0.35 },
  metal: { size: 130, relief: 0.16, shade: 0.35, roughness: 0.24, metal: true, coat: 0.2 },
  plastic: { size: 130, relief: 0.1, shade: 0.18, roughness: 0.22, coat: 0.6 },
  plush: { size: 72, relief: 1.2, shade: 0.8, roughness: 0.95, coat: 0 },
  cream: { size: 125, relief: 0.55, shade: 0.35, roughness: 0.42, coat: 0.25 },
  leather: { size: 95, relief: 0.8, shade: 0.6, roughness: 0.55, coat: 0.12 },
  leaf: { size: 95, relief: 0.7, shade: 0.7, roughness: 0.45, coat: 0.2 },
  fabric: { size: 46, relief: 0.9, shade: 0.6, roughness: 0.9, coat: 0 },
  apple: { size: 170, relief: 0.2, shade: 0.6, roughness: 0.22, coat: 0.65, meridian: true },
  husk: { size: 150, relief: 1.2, shade: 1, roughness: 0.95, coat: 0, meridian: true },
  rind: { size: 160, relief: 0.4, shade: 0.7, roughness: 0.4, coat: 0.35, meridian: true },
  stem: { size: 60, relief: 0.9, shade: 0.8, roughness: 0.8, coat: 0 },
  chocolate: { size: 130, relief: 0.45, shade: 0.5, roughness: 0.32, coat: 0.4 },
  paper: { size: 120, relief: 0.45, shade: 0.35, roughness: 0.8, coat: 0.04 },
  meat: { size: 95, relief: 0.9, shade: 0.9, roughness: 0.42, coat: 0.35 },
  velvet: { size: 110, relief: 0.5, shade: 0.6, roughness: 0.9, coat: 0 },
  fur: { size: 100, relief: 1.1, shade: 0.85, roughness: 0.92, coat: 0 },
  scales: { size: 105, relief: 0.9, shade: 0.7, roughness: 0.42, coat: 0.3 },
  feather: { size: 105, relief: 0.8, shade: 0.75, roughness: 0.75, coat: 0.05 },
};

/** Voltas do desenho em torno do eixo, nos materiais que seguem o eixo. */
const MERIDIAN_TILES = 4;

const table = (name: string, row: (look: SurfaceLook) => (number | boolean)[]): string =>
  `const vec4 ${name}[${SURFACES.length}] = vec4[](${SURFACES.map(
    (surface) =>
      `vec4(${row(SURFACE_LOOK[surface])
        .map((value) => Number(value).toFixed(5))
        .join(', ')})`,
  ).join(',\n')});`;

/**
 * Leitura dos mapas no shader, sem precisar de coordenadas na malha: pelos três lados da peça,
 * cada um com o peso da direção em que ela olha, ou em volta do eixo.
 */
export const SURFACE_SHADER = `
precision highp sampler2DArray;
uniform sampler2DArray uSurfaces;
uniform float uSurfaceFade;
${table('SURFACE_LOOK', ({ size, relief, shade, meridian = false }) => [1 / size, relief, shade, meridian])}
${table('SURFACE_FEEL', ({ roughness, metal = false, coat }) => [roughness, metal, coat, 0])}

/** Relevo em \`bump\`; em z e w, a rugosidade e o claro e escuro. */
vec4 surfaceMap(vec3 p, vec3 normal, int kind, out vec3 bump) {
  vec4 look = SURFACE_LOOK[kind];
  float layer = float(kind);
  vec4 map;
  // Fora do desvio: dentro dele a placa de vídeo não garante o cálculo.
  vec3 px = dFdx(p) * look.x, py = dFdy(p) * look.x;
  if (look.w > 0.5) {
    float turn = atan(p.x, p.z);
    vec2 at = vec2(turn * ${(MERIDIAN_TILES / (Math.PI * 2)).toFixed(5)}, p.y * look.x);
    vec2 dx = dFdx(at), dy = dFdy(at);
    // Onde a volta se fecha, o salto do ângulo não pode virar um risco borrado.
    dx.x -= ${MERIDIAN_TILES}.0 * floor(dx.x / ${MERIDIAN_TILES}.0 + 0.5);
    dy.x -= ${MERIDIAN_TILES}.0 * floor(dy.x / ${MERIDIAN_TILES}.0 + 0.5);
    map = textureGrad(uSurfaces, vec3(at, layer), dx, dy);
    vec2 slope = map.xy * 2.0 - 1.0;
    bump = (vec3(cos(turn), 0.0, -sin(turn)) * slope.x + vec3(0.0, slope.y, 0.0)) * look.y;
  } else {
    vec3 weight = pow(abs(normal), vec3(5.0));
    weight /= weight.x + weight.y + weight.z;
    vec3 at = p * look.x;
    vec4 x = textureGrad(uSurfaces, vec3(at.zy, layer), px.zy, py.zy);
    vec4 y = textureGrad(uSurfaces, vec3(at.xz + 0.37, layer), px.xz, py.xz);
    vec4 z = textureGrad(uSurfaces, vec3(at.xy + 0.71, layer), px.xy, py.xy);
    bump = (vec3(0.0, x.yx * 2.0 - 1.0) * weight.x
      + vec3(y.x * 2.0 - 1.0, 0.0, y.y * 2.0 - 1.0) * weight.y
      + vec3(z.xy * 2.0 - 1.0, 0.0) * weight.z) * look.y;
    map = x * weight.x + y * weight.y + z * weight.z;
  }
  return map;
}

/** Na natureza, o escuro é mais saturado e o claro puxa para o creme: não é só mais ou menos luz. */
vec3 surfaceTint(vec3 color, float tone) {
  return tone < 0.0
    ? mix(color, color * (0.2 + 0.55 * color), min(1.0, -tone * 1.35))
    : mix(color, mix(color, vec3(1.0, 0.94, 0.84), 0.55), min(1.0, tone));
}
`;

/** Compartilhados por todos os materiais: os mapas entram aos poucos quando ficam prontos. */
export const surfaceUniforms = {
  uSurfaces: { value: null as Texture | null },
  uSurfaceFade: { value: 0 },
};

let release: (() => void) | undefined;
let request = 0;

/**
 * Desenha os mapas na placa de vídeo. O código só é baixado quando um nível que usa mapas
 * é ligado: os outros níveis não gastam rede nem memória com isto.
 */
export async function loadSurfaces(renderer: WebGLRenderer): Promise<void> {
  const current = ++request;
  if (release) return;
  const { drawSurfaces } = await import('./surface-maps');
  const maps = await drawSurfaces(renderer, () => current === request);
  if (!maps) return;
  release = () => maps.dispose();
  surfaceUniforms.uSurfaces.value = maps.texture;
}

export function clearSurfaces(): void {
  request++;
  release?.();
  release = undefined;
  surfaceUniforms.uSurfaces.value = null;
  surfaceUniforms.uSurfaceFade.value = 0;
}
