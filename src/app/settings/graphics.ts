import { PATIENCE, measurePower } from './benchmark';

export const QUALITIES = ['minimal', 'low', 'medium', 'high', 'ultra'] as const;
export type Quality = (typeof QUALITIES)[number];

/** Nitidez da imagem, separada dos efeitos. */
export const DEFINITIONS = ['auto', 'low', 'high'] as const;
export type Definition = (typeof DEFINITIONS)[number];

/** O que a pessoa pode ligar e desligar por conta própria, do mais leve ao mais pesado. */
export const EFFECTS = ['lights', 'shadows', 'bloom', 'reflections', 'textures', 'cinema'] as const;
export type Effect = (typeof EFFECTS)[number];
/** Efeitos fora do padrão do nível: ligados ou desligados. */
export type Effects = Partial<Record<Effect, boolean>>;

/** O que cada nível de gráficos liga. */
export interface Graphics {
  /** Cena em 16 bits por cor, com conversão para a tela só no final. */
  hdr: boolean;
  /** O que passa do branco da tela espalha luz. */
  bloom: boolean;
  /** Amostras de antisserrilhado da cena em HDR. */
  samples: number;
  spotlights: number;
  /** Lado do mapa de sombras; 0 desliga. */
  shadowSize: number;
  /** Personagens refletidos na parede do palco. */
  reflections: boolean;
  /** Verniz na casca, com reflexos do estúdio. */
  clearcoat: boolean;
  /** Fração do detalhe das malhas. */
  detail: number;
  /**
   * Desenho animado em 2D: cores chapadas e contorno preto (`cartoon.ts`). É o mais leve, e os
   * outros efeitos não se aplicam a ele.
   */
  economy: boolean;
  /** Casca com microrrelevo, luz que atravessa a polpa e mapas de textura realistas. */
  textures: boolean;
  /** Acabamento de cinema: neblina nos fachos, raios de luz, poeira no ar, lente e grão. */
  cinematic: boolean;
}

export const GRAPHICS: Record<Quality, Graphics> = {
  minimal: {
    hdr: false,
    bloom: false,
    samples: 0,
    spotlights: 0,
    shadowSize: 0,
    reflections: false,
    clearcoat: false,
    detail: 0.45,
    economy: true,
    textures: false,
    cinematic: false,
  },
  low: {
    hdr: false,
    bloom: false,
    samples: 0,
    spotlights: 1,
    shadowSize: 0,
    reflections: false,
    clearcoat: false,
    detail: 0.6,
    economy: false,
    textures: false,
    cinematic: false,
  },
  medium: {
    hdr: true,
    bloom: true,
    samples: 4,
    spotlights: 2,
    shadowSize: 1024,
    reflections: false,
    clearcoat: true,
    detail: 0.8,
    economy: false,
    textures: false,
    cinematic: false,
  },
  high: {
    hdr: true,
    bloom: true,
    samples: 4,
    spotlights: 3,
    shadowSize: 2048,
    reflections: true,
    clearcoat: true,
    detail: 1,
    economy: false,
    textures: false,
    cinematic: false,
  },
  ultra: {
    hdr: true,
    bloom: true,
    samples: 8,
    spotlights: 4,
    shadowSize: 4096,
    reflections: true,
    clearcoat: true,
    detail: 1.25,
    economy: false,
    textures: true,
    cinematic: true,
  },
};

/** Um nível de gráficos com a nitidez aplicada. */
export interface Rendering extends Graphics {
  /** Fração da resolução. */
  scale: number;
  /** Antisserrilhado da própria tela, para os níveis sem HDR. */
  antialias: boolean;
}

const LOW_DEFINITION = 0.6;

/** O mínimo para um efeito ligado à mão em um nível que não o tem. */
const ADDED = { spotlights: 2, shadowSize: 1024, samples: 4 };

/** Liga e desliga os efeitos escolhidos, com o que cada um precisa para funcionar. */
function withEffects(graphics: Graphics, effects: Effects): Graphics {
  if (graphics.economy) return graphics;
  const { lights, shadows, bloom, reflections, textures, cinema } = effects;
  const next = { ...graphics };
  if (lights !== undefined) next.spotlights = lights ? graphics.spotlights || ADDED.spotlights : 0;
  if (shadows !== undefined)
    next.shadowSize = shadows ? graphics.shadowSize || ADDED.shadowSize : 0;
  next.bloom = bloom ?? graphics.bloom;
  // Quem reflete é a parede do palco, que só existe onde há holofote.
  next.reflections = (reflections ?? graphics.reflections) && next.spotlights > 0;
  next.textures = textures ?? graphics.textures;
  next.clearcoat ||= next.textures;
  next.cinematic = cinema ?? graphics.cinematic;
  if (!graphics.hdr && (next.bloom || next.reflections || next.cinematic)) {
    next.hdr = true;
    next.samples = ADDED.samples;
  }
  return next;
}

/** Quais efeitos estão mesmo no ar. */
export const effectsOf = (graphics: Graphics): Record<Effect, boolean> => ({
  lights: graphics.spotlights > 0,
  shadows: graphics.shadowSize > 0,
  bloom: graphics.bloom,
  reflections: graphics.reflections,
  textures: graphics.textures,
  cinema: graphics.cinematic,
});

/**
 * Alta: resolução cheia e bordas lisas, sempre. Baixa: imagem menor e sem antisserrilhado.
 * Automática: como a alta, mas `scale` cai se nada mais segurar os quadros.
 */
export function renderingOf(
  quality: Quality,
  definition: Definition,
  scale = 1,
  effects: Effects = {},
): Rendering {
  const graphics = withEffects(GRAPHICS[quality], effects);
  if (definition === 'low') {
    return { ...graphics, samples: 0, scale: LOW_DEFINITION, antialias: false };
  }
  return { ...graphics, scale: definition === 'high' ? 1 : scale, antialias: !graphics.hdr };
}

export interface Device {
  /** Nome da placa de vídeo, quando o navegador conta. */
  gpu: string;
  cores: number;
  /** Memória em GB; o navegador informa no máximo 8, e alguns não informam. */
  memory?: number;
  maxTextureSize: number;
  /** Força medida da placa de vídeo (`benchmark.ts`); ausente se não deu para medir. */
  power?: number;
  /** Pixels reais da tela. */
  screenPixels: number;
  mobile: boolean;
  tv: boolean;
  reducedMotion: boolean;
}

export interface Preset {
  quality: Quality;
  definition: Definition;
  /** Fração da resolução que o automático usa; vale só com a definição no automático. */
  scale: number;
  volume: number;
  speed: number;
  density: number;
  /** O que foge do padrão do nível. */
  effects?: Effects;
}

const SOFTWARE_GPU = /swiftshader|llvmpipe|software|basic render/i;
const WEAK_GPU =
  /mali-(4|t|g3|g5)|adreno[^\d]*[2-5]\d\d|powervr|videocore|intel[^,]* hd|tegra|vivante/i;
const STRONG_GPU = /rtx|gtx 1[06]|radeon (rx|pro)|apple m\d|arc\W*a\d/i;

/** Lê o que o navegador conta sobre o aparelho. */
export function readDevice(): Device {
  // A mesma preferência do show: notebook com duas placas tem que medir a que vai desenhar.
  const gl = document
    .createElement('canvas')
    .getContext('webgl2', { powerPreference: 'high-performance' });
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const { userAgent, hardwareConcurrency, maxTouchPoints } = navigator;
  const device: Device = {
    gpu: String((gl && gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)) ?? ''),
    cores: hardwareConcurrency || 4,
    memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    maxTextureSize: gl ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) : 0,
    screenPixels: screen.width * screen.height * (devicePixelRatio || 1) ** 2,
    // O iPad se apresenta como Mac, mas tem tela de toque.
    mobile:
      /Android|iPhone|iPad|Mobile/i.test(userAgent) ||
      (/Mac/.test(userAgent) && maxTouchPoints > 1),
    tv: /\bTV\b|SmartTV|Tizen|Web0S|webOS|BRAVIA|AFT[A-Z]|CrKey|GoogleTV/i.test(userAgent),
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
  // TV e celular não têm placa que demore a acelerar, e já abrem mais devagar.
  const patience = device.tv || device.mobile ? PATIENCE.brief : PATIENCE.long;
  if (gl) device.power = measurePower(gl, patience, POWER.ultra);
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return device;
}

/** Volume e velocidade para o aparelho. O resto vem da escada do `autopilot.ts`. */
export const comfortOf = ({ tv, mobile, reducedMotion }: Device) => ({
  // Alto-falante de celular é fraco; o da TV enche a sala.
  volume: tv ? 0.6 : mobile ? 0.9 : 0.75,
  speed: reducedMotion ? 0.7 : 1,
});

/**
 * Força mínima da placa de vídeo para cada nível, na escala de `measurePower`. Referência:
 * uma RTX 4060 marca de 800 (parada) a 2200.
 */
const POWER = { low: 15, medium: 80, high: 400, ultra: 1000 };

/**
 * Por onde o teste da abertura começa. A medição decide; o nome da placa é o palpite quando
 * não deu para medir. Um começo bom poupa espera: quem dá a palavra final é a cena de verdade.
 */
export function firstGuess({
  gpu,
  cores,
  memory,
  maxTextureSize,
  power,
  mobile,
  tv,
}: Device): Quality {
  if (SOFTWARE_GPU.test(gpu)) return 'minimal';
  if (power === undefined) {
    if (tv) return 'minimal';
    if (WEAK_GPU.test(gpu) || maxTextureSize < 8192 || cores <= 2 || (memory ?? 8) <= 2) {
      return 'low';
    }
    return STRONG_GPU.test(gpu) && !mobile && cores >= 6 ? 'high' : 'medium';
  }
  if (power < POWER.low) return 'minimal';
  if (power < POWER.medium) return 'low';
  // Celular esquenta e perde força depois de alguns minutos.
  if (power < POWER.high || mobile) return 'medium';
  return power < POWER.ultra || maxTextureSize < 16_384 ? 'high' : 'ultra';
}
