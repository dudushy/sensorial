import { PATIENCE, measurePower } from './benchmark';

export const QUALITIES = ['minimal', 'light', 'low', 'medium', 'high', 'ultra'] as const;
export type Quality = (typeof QUALITIES)[number];

/** Nitidez da imagem, separada dos efeitos. */
export const DEFINITIONS = ['auto', 'low', 'high'] as const;
export type Definition = (typeof DEFINITIONS)[number];

/**
 * Cada ajuste dos gráficos e os valores dele, do mais leve ao mais pesado. São independentes: um
 * nível é só um pacote deles, e a pessoa e o automático mexem em um de cada vez.
 */
export const OPTIONS = {
  lights: ['off', 'low', 'medium', 'high', 'ultra'],
  shadows: ['off', 'low', 'medium', 'high'],
  occlusion: ['off', 'low', 'high'],
  reflections: ['off', 'low', 'high'],
  bloom: ['off', 'low', 'high'],
  flares: ['off', 'on'],
  fog: ['off', 'on'],
  rays: ['off', 'on'],
  detail: ['low', 'medium', 'high', 'ultra'],
  textures: ['off', 'on'],
  clearcoat: ['off', 'on'],
  outline: ['low', 'medium', 'high'],
  fluidity: ['low', 'medium', 'high'],
  smoothing: ['off', 'low', 'medium', 'high'],
  lens: ['off', 'on'],
  grain: ['off', 'on'],
  floor: ['off', 'on'],
  // Do mais leve ao mais pesado, como os outros: em blocos é o que menos custa, e os blocos
  // sem alisar as bordas (`rough`) custam menos ainda.
  pixels: ['rough', 'on', 'off'],
} as const;
export type Option = keyof typeof OPTIONS;
export type Options = { [Key in Option]: (typeof OPTIONS)[Key][number] };
/** Ajustes fora do padrão do nível. */
export type Effects = Partial<Options>;
export const OPTION_KEYS = Object.keys(OPTIONS) as Option[];

const FLAT_ONLY: readonly Option[] = ['outline', 'fluidity'];
const SOLID_ONLY: readonly Option[] = [
  'flares',
  'fog',
  'rays',
  'textures',
  'clearcoat',
  'lens',
  'grain',
];

/**
 * O que o 3D leve não tem: tudo isto é conta feita por pixel. O reflexo entra na lista porque
 * quem reflete é o piso, e o piso dele só recebe a cor pronta do vértice.
 */
const HEAVY_ONLY: readonly Option[] = ['shadows', 'reflections', 'textures', 'clearcoat'];

/** O que só o 3D leve tem: a imagem em blocos, como em jogo antigo. */
const LIGHT_ONLY: readonly Option[] = ['pixels'];

/** Se o ajuste faz diferença no nível: o desenho em 2D e o 3D leve têm os deles. */
export const applies = (option: Option, quality: Quality): boolean =>
  !(quality === 'minimal' ? SOLID_ONLY : FLAT_ONLY).includes(option) &&
  !(quality === 'light' ? HEAVY_ONLY : LIGHT_ONLY).includes(option);

/** Linhas de blocos no lado menor da tela, no pixelado: perto dos videogames de 16 bits. */
const PIXEL_ROWS = 256;

/**
 * De quantos pontos da tela é o lado de cada bloco do pixelado. Sempre um número inteiro, para
 * todos os blocos saírem do mesmo tamanho. `shortSide` é o lado menor da imagem, em pontos.
 */
export const pixelBlocks = (shortSide: number): number =>
  Math.max(2, Math.round(shortSide / PIXEL_ROWS));

const PLAIN: Options = {
  lights: 'low',
  shadows: 'off',
  occlusion: 'high',
  reflections: 'off',
  bloom: 'off',
  flares: 'on',
  fog: 'off',
  rays: 'off',
  detail: 'medium',
  textures: 'off',
  clearcoat: 'off',
  outline: 'medium',
  fluidity: 'medium',
  smoothing: 'medium',
  lens: 'off',
  grain: 'off',
  floor: 'on',
  pixels: 'off',
};

/** O pacote de cada nível. */
const PACKAGES: Record<Quality, Options> = {
  // Desenho animado em 2D: leve porque nada é 3D, e não porque é malfeito.
  minimal: {
    ...PLAIN,
    lights: 'high',
    shadows: 'high',
    reflections: 'low',
    bloom: 'low',
    detail: 'high',
  },
  // O 3D de placa de vídeo fraca: os mesmos personagens, com a luz calculada por vértice.
  light: PLAIN,
  low: PLAIN,
  medium: { ...PLAIN, lights: 'medium', shadows: 'low', bloom: 'high', clearcoat: 'on' },
  high: {
    ...PLAIN,
    lights: 'high',
    shadows: 'medium',
    reflections: 'low',
    bloom: 'high',
    clearcoat: 'on',
    detail: 'high',
  },
  ultra: {
    ...PLAIN,
    lights: 'ultra',
    shadows: 'high',
    reflections: 'high',
    bloom: 'high',
    fog: 'on',
    rays: 'on',
    detail: 'ultra',
    textures: 'on',
    clearcoat: 'on',
    smoothing: 'high',
    lens: 'on',
    grain: 'on',
  },
};

/** O que está valendo, com o nível e as mudanças somados. */
export const optionsOf = (quality: Quality, effects: Effects = {}): Options => {
  const options = { ...PACKAGES[quality], ...effects };
  // No 3D, quem reflete é o chão do palco.
  if (quality !== 'minimal' && options.floor === 'off') options.reflections = 'off';
  return options;
};

/** Os ajustes em números, como quem desenha precisa deles. */
export interface Graphics {
  /** Cena em 16 bits por cor, com conversão para a tela só no final. */
  hdr: boolean;
  /** Quanta luz se espalha do que passa do branco da tela; 0 desliga. */
  bloom: number;
  /** Amostras de antisserrilhado da cena em HDR. */
  samples: number;
  /** Suavizar as bordas quando a cena não é em HDR. */
  smooth: boolean;
  spotlights: number;
  /** Lado do mapa de sombras; 0 desliga. */
  shadowSize: number;
  /** Força da sombra dos pés no chão, de 0 a 1. */
  contact: number;
  /** Quanto as frestas escurecem (oclusão de ambiente). */
  occlusion: number;
  /** Tamanho do reflexo, em fração da imagem; 0 desliga. */
  reflections: number;
  /** Verniz na casca, com reflexos do estúdio. */
  clearcoat: boolean;
  /**
   * Luz calculada por vértice, e não por pixel: o 3D que cabe em placa de vídeo de TV. Sem
   * verniz, sem texturas realistas e sem sombra de holofote.
   */
  simple: boolean;
  /**
   * Pixelado: o 3D leve desenhado com poucos pontos e ampliado em blocos nítidos. O custo cai com
   * a quantidade de pontos, e é o que sobra para o aparelho que não aguenta mais nada.
   */
  pixelated: boolean;
  /** Fração do detalhe das malhas. */
  detail: number;
  /** Desenho animado em 2D: cores chapadas e contorno preto (`cartoon.ts`). */
  economy: boolean;
  /** Grossura do contorno do desenho em 2D. */
  outline: number;
  /** Quantas poses por batida tem o desenho em 2D. */
  fluidity: Options['fluidity'];
  /** Casca com microrrelevo, luz que atravessa a polpa e mapas de textura realistas. */
  textures: boolean;
  /** Neblina nos fachos e poeira no ar. */
  fog: boolean;
  /** Raios de luz que saem do holofote. */
  rays: boolean;
  /** Clarão e discos de luz na lente. */
  flares: boolean;
  /** Cores que se abrem na borda e vinheta. */
  lens: boolean;
  grain: boolean;
  /** Se às vezes o grupo desce para dançar em um piso; sem ele, todos flutuam. */
  floor: boolean;
}

export const DETAIL: Record<Options['detail'], number> = {
  low: 0.45,
  medium: 0.75,
  high: 1,
  ultra: 1.25,
};
const LIGHTS: Record<Options['lights'], number> = { off: 0, low: 1, medium: 2, high: 3, ultra: 4 };
const SHADOWS: Record<Options['shadows'], number> = { off: 0, low: 1024, medium: 2048, high: 4096 };
const CONTACT: Record<Options['shadows'], number> = { off: 0, low: 0.6, medium: 0.8, high: 1 };
const OCCLUSION: Record<Options['occlusion'], number> = { off: 0, low: 0.42, high: 0.72 };
const REFLECTIONS: Record<Options['reflections'], number> = { off: 0, low: 1 / 3, high: 1 / 2 };
const BLOOM: Record<Options['bloom'], number> = { off: 0, low: 0.5, high: 1 };
const SMOOTHING: Record<Options['smoothing'], number> = { off: 0, low: 2, medium: 4, high: 8 };
const OUTLINE: Record<Options['outline'], number> = { low: 0.6, medium: 1, high: 1.5 };

export function graphicsOf(quality: Quality, effects: Effects = {}): Graphics {
  const options = optionsOf(quality, effects);
  const economy = quality === 'minimal';
  const simple = quality === 'light';
  const pixelated = simple && options.pixels !== 'off';
  const on = (option: 'textures' | 'fog' | 'rays' | 'flares' | 'lens' | 'grain' | 'clearcoat') =>
    !economy &&
    options[option] === 'on' &&
    !(simple && (option === 'textures' || option === 'clearcoat')) &&
    // Os blocos são a própria tela em tamanho menor: nada de cena em HDR por cima deles.
    !(pixelated && (option === 'rays' || option === 'lens' || option === 'grain'));
  const bloom = pixelated ? 0 : BLOOM[options.bloom],
    reflections = simple ? 0 : REFLECTIONS[options.reflections];
  const [rays, lens, grain] = [on('rays'), on('lens'), on('grain')];
  const hdr = !economy && !!(bloom || reflections || rays || lens || grain);
  const samples = SMOOTHING[options.smoothing];
  return {
    hdr,
    bloom,
    samples: hdr ? samples : 0,
    // Em blocos, quem diz se as bordas são lisas é o próprio ajuste dos blocos: lisas, os blocos
    // da borda não ficam trocando de cor enquanto o personagem dança.
    smooth: pixelated ? options.pixels === 'on' : samples > 0,
    spotlights: LIGHTS[options.lights],
    shadowSize: economy || simple ? 0 : SHADOWS[options.shadows],
    // No 3D, quem encosta no chão o escurece mesmo sem sombra de holofote.
    contact: economy
      ? CONTACT[options.shadows]
      : options.occlusion !== 'off'
        ? 1
        : // O 3D leve não tem sombras, nem o ajuste delas: uma escolha antiga não vale nele.
          CONTACT[simple ? 'off' : options.shadows],
    occlusion: OCCLUSION[options.occlusion],
    reflections,
    clearcoat: on('clearcoat') || on('textures'),
    simple,
    pixelated,
    detail: DETAIL[options.detail],
    economy,
    outline: OUTLINE[options.outline],
    fluidity: options.fluidity,
    textures: on('textures'),
    fog: on('fog'),
    rays,
    flares: on('flares'),
    lens,
    grain,
    floor: options.floor === 'on',
  };
}

/** Os níveis sem nenhuma mudança. */
export const GRAPHICS = Object.fromEntries(
  QUALITIES.map((quality) => [quality, graphicsOf(quality)]),
) as Record<Quality, Graphics>;

/** Um nível de gráficos com a nitidez aplicada. */
export interface Rendering extends Graphics {
  /** Fração da resolução. */
  scale: number;
  /** Antisserrilhado da própria tela, para os níveis sem HDR. */
  antialias: boolean;
}

const LOW_DEFINITION = 0.6;

/**
 * Alta: resolução cheia. Baixa: imagem menor e, se a pessoa não pediu o contrário, sem
 * antisserrilhado. Automática: como a alta, mas `scale` cai se nada mais segurar os quadros.
 */
export function renderingOf(
  quality: Quality,
  definition: Definition,
  scale = 1,
  effects: Effects = {},
): Rendering {
  const low = definition === 'low';
  const graphics = graphicsOf(quality, low ? { smoothing: 'off', ...effects } : effects);
  // O Ultra só cede resolução onde o filme amplia a imagem com nitidez: sem HDR, como no modo
  // bebê, quem ampliaria é a tela, e o borrão se nota mais que o próximo degrau.
  const whole = definition === 'high' || (quality === 'ultra' && !graphics.hdr);
  return {
    ...graphics,
    // Em blocos, o tamanho da imagem é o dos blocos (`pixelBlocks`), e não uma fração.
    scale: graphics.pixelated ? 1 : low ? LOW_DEFINITION : whole ? 1 : scale,
    antialias: !graphics.hdr && graphics.smooth,
  };
}

/**
 * Os valores que dão imagens diferentes. Sem HDR, quem alisa as bordas é a tela, que só sabe
 * ligar e desligar.
 */
export const valuesOf = (option: Option, { hdr }: Pick<Graphics, 'hdr'>): readonly string[] =>
  option === 'smoothing' && !hdr ? ['off', 'on'] : OPTIONS[option];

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
  /** Quantidade de personagens; 1 é o palco cheio. */
  density: number;
  /** Quantidade de objetos em volta. */
  objects: number;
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

/** Gigabytes até onde uma TV é tratada como de pouca memória. */
const TIGHT_MEMORY = 2;

/**
 * TV de pouca memória, ou que não conta quanta tem: o navegador dela fecha a página que passa do
 * limite. Só a TV entra na regra: nos outros aparelhos o número não é de confiança, porque o Brave
 * inventa a memória de propósito.
 */
export const isTight = ({ tv, memory }: Pick<Device, 'tv' | 'memory'>): boolean =>
  tv && (memory ?? 0) <= TIGHT_MEMORY;

/**
 * O nível mais pesado que o automático testa em TV de pouca memória. Testar já custa: na
 * simulação em 1920x1080, a abertura do modo bebê levava o navegador de 451 MB no 3D leve e no
 * Baixo para 505 no Médio, 586 no Alto e 950 no Ultra, mesmo que o nível não fosse escolhido.
 */
export const TIGHT_CEILING: Quality = 'low';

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
const POWER = { low: 20, medium: 80, high: 400, ultra: 1000 };

/**
 * Por onde o teste da abertura começa. A medição decide; o nome da placa é o palpite quando
 * não deu para medir. Um começo bom poupa espera: quem dá a palavra final é a cena de verdade.
 * Até o aparelho mais fraco começa pelo 3D, para o desenho em 2D ser só o último recurso.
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
    if (tv || WEAK_GPU.test(gpu) || maxTextureSize < 8192 || cores <= 2 || (memory ?? 8) <= 2) {
      return 'low';
    }
    return STRONG_GPU.test(gpu) && !mobile && cores >= 6 ? 'high' : 'medium';
  }
  // Muito abaixo do 3D comum (a TV que o benchmark mediu marca 3): começa pelo 3D leve e sobe
  // se couber, em vez de gastar a abertura em testes que não têm como passar.
  if (power < POWER.low) return 'light';
  if (power < POWER.medium) return 'low';
  if (power < POWER.high) return 'medium';
  // Celular esquenta e perde força depois de alguns minutos: começa um nível abaixo.
  if (mobile) return power < POWER.ultra ? 'medium' : 'high';
  return power < POWER.ultra || maxTextureSize < 16_384 ? 'high' : 'ultra';
}
