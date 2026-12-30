import { PATIENCE, measurePower } from './benchmark';

export const QUALITIES = ['minimal', 'low', 'medium', 'high', 'ultra'] as const;
export type Quality = (typeof QUALITIES)[number];

/** Nitidez da imagem, separada dos efeitos. */
export const DEFINITIONS = ['auto', 'low', 'high'] as const;
export type Definition = (typeof DEFINITIONS)[number];

/** O que cada nível de gráficos liga. */
export interface Graphics {
  /** Teto de pixels desenhados: em TV 4K, desenha menor e deixa a tela ampliar. */
  maxPixels: number;
  maxPixelRatio: number;
  /** Cena em 16 bits por cor, com bloom e conversão para a tela só no final. */
  hdr: boolean;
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
  /** Luz e textura por vértice, sem antisserrilhado: para placa de vídeo de TV. */
  economy: boolean;
  /**
   * Acabamento de cinema: casca com microrrelevo e luz que atravessa a polpa, neblina nos
   * fachos, raios de luz, poeira no ar, lente e grão de filme.
   */
  cinematic: boolean;
}

export const GRAPHICS: Record<Quality, Graphics> = {
  minimal: {
    maxPixels: 1280 * 720,
    maxPixelRatio: 1,
    hdr: false,
    samples: 0,
    spotlights: 0,
    shadowSize: 0,
    reflections: false,
    clearcoat: false,
    detail: 0.45,
    economy: true,
    cinematic: false,
  },
  low: {
    maxPixels: 1_000_000,
    maxPixelRatio: 1.25,
    hdr: false,
    samples: 0,
    spotlights: 1,
    shadowSize: 0,
    reflections: false,
    clearcoat: false,
    detail: 0.6,
    economy: false,
    cinematic: false,
  },
  medium: {
    maxPixels: 2_000_000,
    maxPixelRatio: 2,
    hdr: true,
    samples: 2,
    spotlights: 2,
    shadowSize: 1024,
    reflections: false,
    clearcoat: true,
    detail: 0.8,
    economy: false,
    cinematic: false,
  },
  high: {
    maxPixels: 3_700_000,
    maxPixelRatio: 2,
    hdr: true,
    samples: 4,
    spotlights: 3,
    shadowSize: 2048,
    reflections: true,
    clearcoat: true,
    detail: 1,
    economy: false,
    cinematic: false,
  },
  ultra: {
    maxPixels: 3840 * 2160,
    maxPixelRatio: 2,
    hdr: true,
    samples: 8,
    spotlights: 4,
    shadowSize: 4096,
    reflections: true,
    clearcoat: true,
    detail: 1.25,
    economy: false,
    cinematic: true,
  },
};

/** Um nível de gráficos com a nitidez aplicada. */
export interface Rendering extends Graphics {
  /** Fração da resolução. */
  scale: number;
  /** Antisserrilhado da própria tela, para os níveis sem HDR. */
  antialias: boolean;
  /** Pode baixar a resolução se os quadros atrasarem. */
  adaptive: boolean;
}

/** Alta: resolução cheia e bordas lisas, sempre. Baixa: imagem menor e sem antisserrilhado. */
export function renderingOf(quality: Quality, definition: Definition): Rendering {
  const graphics = GRAPHICS[quality];
  if (definition === 'high') {
    return {
      ...graphics,
      maxPixels: 3840 * 2160,
      maxPixelRatio: 2,
      samples: Math.max(4, graphics.samples),
      scale: 1,
      antialias: !graphics.hdr,
      adaptive: false,
    };
  }
  const low = definition === 'low';
  return {
    ...graphics,
    samples: low ? 0 : graphics.samples,
    scale: low ? 0.6 : 1,
    antialias: !low && quality === 'low',
    adaptive: true,
  };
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
  volume: number;
  speed: number;
  density: number;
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

/** Escolhe gráficos, volume, velocidade e densidade para o aparelho. */
export function recommend(device: Device, quality = recommendQuality(device)): Preset {
  const density =
    { minimal: 0.5, low: 0.6, medium: 1, high: 1.3, ultra: 1.5 }[quality] *
    (device.mobile ? 0.85 : 1);
  return {
    quality,
    definition: 'auto',
    density: Math.round(density * 20) / 20,
    // Alto-falante de celular é fraco; o da TV enche a sala.
    volume: device.tv ? 0.6 : device.mobile ? 0.9 : 0.75,
    speed: device.reducedMotion ? 0.7 : quality === 'low' || quality === 'minimal' ? 0.9 : 1,
  };
}

/**
 * Força mínima da placa de vídeo para cada nível, na escala de `measurePower`. Referência:
 * uma RTX 4060 marca de 800 (parada) a 2200.
 */
const POWER = { low: 15, medium: 80, high: 400, ultra: 1000 };

/**
 * A medição decide; o nome da placa é o palpite quando não deu para medir. Núcleos e memória
 * pesam pouco: navegadores que protegem a privacidade inventam os dois.
 */
function recommendQuality(device: Device): Quality {
  const { gpu, cores, memory, maxTextureSize, power, mobile, tv } = device;
  const atLeast = (level: keyof typeof POWER, guess: boolean) =>
    power === undefined ? guess : power >= POWER[level];
  const strong = STRONG_GPU.test(gpu);
  if (SOFTWARE_GPU.test(gpu) || !atLeast('low', true)) return 'minimal';
  // A placa de vídeo de TV é bem mais fraca que a de celular, e o navegador nem sempre diz qual é.
  if (tv) return strong || atLeast('high', false) ? 'medium' : 'minimal';
  if (WEAK_GPU.test(gpu) || !atLeast('medium', true) || maxTextureSize < 8192) return 'low';
  const modest = cores <= 2 || (memory !== undefined && memory <= 2);
  if (modest && !atLeast('high', false)) return 'low';
  // Celular esquenta e perde força depois de alguns minutos.
  if (mobile || !atLeast('high', strong && cores >= 6)) return 'medium';
  return maxTextureSize >= 16_384 && atLeast('ultra', false) ? 'ultra' : 'high';
}

/**
 * Até onde o automático pode subir se sobrar folga: a medição da abertura às vezes erra para
 * menos. TV fica onde está, e celular esquenta. O ultra só entra pela medição.
 */
export function highestQuality(device: Device): Quality {
  const start = recommendQuality(device);
  if (device.tv || SOFTWARE_GPU.test(device.gpu)) return start;
  const top = device.mobile ? 'medium' : 'high';
  return QUALITIES.indexOf(top) > QUALITIES.indexOf(start) ? top : start;
}

/** Nível automático durante o show: desce se não der conta, e volta a subir com cuidado. */
export class AutomaticQuality {
  quality: Quality;
  private readonly highest: Quality;
  /** Uma segunda chance por nível, para não ficar trocando sem parar. */
  private readonly retried = new Set<Quality>();

  constructor(device: Device) {
    this.quality = recommendQuality(device);
    this.highest = highestQuality(device);
  }

  /** Devolve se desceu. */
  lower(): boolean {
    const level = QUALITIES.indexOf(this.quality);
    if (!level) return false;
    this.quality = QUALITIES[level - 1];
    return true;
  }

  /** Devolve se subiu. */
  raise(): boolean {
    const level = QUALITIES.indexOf(this.quality);
    const next = QUALITIES[level + 1];
    if (level >= QUALITIES.indexOf(this.highest) || this.retried.has(next)) return false;
    this.retried.add(next);
    this.quality = next;
    return true;
  }
}
