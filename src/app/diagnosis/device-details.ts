import type { DetailLine } from './diagnosis';

/**
 * Tudo o que o navegador conta do aparelho além do básico: sistema, tela, processador, placa de
 * vídeo e som. Cada leitura é opcional e protegida, porque navegador de TV antiga não tem metade
 * delas, e nenhuma pode impedir o benchmark de terminar.
 */

/** Uma leitura que pode não existir neste navegador. */
function attempt<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/** Espera por uma resposta do navegador: navegador de TV pode nunca responder. */
const PATIENCE_MILLISECONDS = 1500;
const patient = <T>(answer: Promise<T>): Promise<T | undefined> =>
  Promise.race([
    answer.catch(() => undefined),
    new Promise<undefined>((resolve) => setTimeout(resolve, PATIENCE_MILLISECONDS)),
  ]);

const matches = (query: string): boolean => attempt(() => matchMedia(query).matches) ?? false;
/** Texto curto e em minúsculas: no QR Code, maiúscula custa três letras. */
const tidy = (text: unknown, length = 48): string | undefined =>
  typeof text === 'string' && text.trim() ? text.trim().toLowerCase().slice(0, length) : undefined;
const megabytes = (bytes: unknown): number | undefined =>
  typeof bytes === 'number' && bytes > 0 ? Math.round(bytes / 1048576) : undefined;

/** Voltas da conta de `cpuScore`. */
const CPU_TURNS = 3000000;
const CPU_RUNS = 3;

/**
 * Tempo de uma conta fixa de números quebrados, em milissegundos: a melhor de três vezes. É a
 * velocidade de um núcleo do processador para o tipo de conta que o show faz a cada quadro.
 * Referência: um computador de mesa atual marca perto de 15.
 */
export function cpuScore(now: () => number = () => performance.now()): number {
  let best = Infinity;
  let keep = 0;
  for (let run = 0; run < CPU_RUNS; run++) {
    const start = now();
    let sum = 0;
    for (let turn = 1; turn <= CPU_TURNS; turn++) sum += Math.sqrt(turn) * Math.sin(turn * 0.001);
    keep += sum;
    best = Math.min(best, now() - start);
  }
  // O resultado é usado, para o navegador não jogar a conta fora.
  return keep === keep ? best : 0;
}

interface BrandedNavigator {
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
    getHighEntropyValues?: (hints: string[]) => Promise<Record<string, unknown>>;
  };
  connection?: { effectiveType?: string; downlink?: number; saveData?: boolean };
  deviceMemory?: number;
}

async function systemLine(): Promise<DetailLine> {
  const browser = navigator as Navigator & BrandedNavigator;
  const data = browser.userAgentData;
  // Só o Chromium novo conta o modelo e a versão do sistema, e só quando perguntado.
  const high = data?.getHighEntropyValues
    ? await patient(
        data.getHighEntropyValues(['model', 'platformVersion', 'architecture', 'bitness']),
      )
    : undefined;
  const { connection } = browser;
  return {
    name: 'sis',
    fields: [
      ['plat', tidy(data?.platform) ?? tidy(navigator.platform)],
      ['modelo', tidy(high?.['model'])],
      ['versao', tidy(high?.['platformVersion'], 16)],
      [
        'arq',
        [tidy(high?.['architecture'], 8), tidy(high?.['bitness'], 4)].filter(Boolean).join('-'),
      ],
      ['idioma', tidy(navigator.language, 8)],
      ['toque', navigator.maxTouchPoints || undefined],
      [
        'ponteiro',
        matches('(pointer: coarse)') ? 'grosso' : matches('(pointer: fine)') ? 'fino' : undefined,
      ],
      [
        'rede',
        [tidy(connection?.effectiveType, 8), connection?.downlink].filter(Boolean).join('-'),
      ],
      ['economia', connection?.saveData || undefined],
      ['menos-movimento', matches('(prefers-reduced-motion: reduce)') || undefined],
    ],
  };
}

function screenLine(): DetailLine {
  const gamut = ['rec2020', 'p3', 'srgb'].find((name) => matches(`(color-gamut: ${name})`));
  return {
    name: 'janela',
    fields: [
      ['', `${innerWidth}x${innerHeight}`],
      ['util', attempt(() => `${screen.availWidth}x${screen.availHeight}`)],
      ['cor', attempt(() => screen.colorDepth)],
      ['gama', gamut],
      ['hdr', matches('(dynamic-range: high)') || undefined],
      ['deitada', matches('(orientation: landscape)') || undefined],
      ['cheia', matches('(display-mode: fullscreen)') || undefined],
    ],
  };
}

async function processorLine(): Promise<DetailLine> {
  const memory = (performance as Performance & { memory?: { jsHeapSizeLimit?: number } }).memory;
  const estimate = navigator.storage?.estimate
    ? await patient(navigator.storage.estimate())
    : undefined;
  const score = attempt(() => cpuScore());
  return {
    name: 'cpu',
    fields: [
      ['', score === undefined ? undefined : `${Math.round(score * 10) / 10} ms`],
      ['heap', megabytes(memory?.jsHeapSizeLimit)],
      ['disco', megabytes(estimate?.quota)],
    ],
  };
}

/** Famílias de textura comprimida, pelo começo do nome da extensão. */
const COMPRESSED: readonly [string, string][] = [
  ['WEBGL_compressed_texture_astc', 'astc'],
  ['WEBGL_compressed_texture_etc', 'etc'],
  ['WEBGL_compressed_texture_s3tc', 's3tc'],
  ['EXT_texture_compression_bptc', 'bptc'],
];

function graphicsLines(): DetailLine[] {
  const canvas = document.createElement('canvas');
  // A mesma placa que o show e a medição usam, em aparelho com duas.
  const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) return [];
  const number = (name: number) => attempt(() => Number(gl.getParameter(name)));
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const bits = (stage: number, kind: number) =>
    attempt(() => gl.getShaderPrecisionFormat(stage, kind)?.precision);
  const viewport = attempt(() => gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array);
  const extensions = attempt(() => gl.getSupportedExtensions()) ?? [];
  const lines: DetailLine[] = [
    {
      name: 'gl',
      fields: [
        ['', tidy(gl.getParameter(gl.VERSION), 40)],
        ['glsl', tidy(gl.getParameter(gl.SHADING_LANGUAGE_VERSION), 40)],
        ['fab', tidy(gl.getParameter(info?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR), 32)],
        ['ext', extensions.length],
      ],
    },
    {
      name: 'limites',
      fields: [
        ['rb', number(gl.MAX_RENDERBUFFER_SIZE)],
        ['vp', viewport ? `${viewport[0]}x${viewport[1]}` : undefined],
        ['cubo', number(gl.MAX_CUBE_MAP_TEXTURE_SIZE)],
        ['camadas', number(gl.MAX_ARRAY_TEXTURE_LAYERS)],
        [
          'unif',
          `${number(gl.MAX_VERTEX_UNIFORM_VECTORS)}/${number(gl.MAX_FRAGMENT_UNIFORM_VECTORS)}`,
        ],
        ['var', number(gl.MAX_VARYING_VECTORS)],
        [
          'tu',
          `${number(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS)}/${number(gl.MAX_TEXTURE_IMAGE_UNITS)}`,
        ],
        ['alvos', number(gl.MAX_DRAW_BUFFERS)],
        // Precisão do número quebrado no pixel: alta e média. Média de 10 bits é placa fraca.
        [
          'prec',
          `${bits(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)}/${bits(gl.FRAGMENT_SHADER, gl.MEDIUM_FLOAT)}`,
        ],
        ['aniso', aniso ? number(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : undefined],
        [
          'comp',
          COMPRESSED.filter(([start]) => extensions.some((name) => name.startsWith(start)))
            .map(([, short]) => short)
            .join(' '),
        ],
      ],
    },
  ];
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  // Se o navegador avisa que o WebGL dele é lento, o desenho é feito pelo processador.
  const strict = attempt(() =>
    document.createElement('canvas').getContext('webgl2', {
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: true,
    }),
  );
  if (!strict) lines[0].fields.push(['lento', true]);
  strict?.getExtension('WEBGL_lose_context')?.loseContext();
  return lines;
}

function soundLine(): DetailLine {
  const Context =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const context = Context ? attempt(() => new Context()) : undefined;
  const milliseconds = (seconds: unknown) =>
    typeof seconds === 'number' && seconds > 0 ? `${Math.round(seconds * 1000)} ms` : undefined;
  const line: DetailLine = {
    name: 'som',
    fields: [
      ['', context ? `${context.sampleRate} hz` : undefined],
      ['canais', context?.destination.maxChannelCount],
      ['atraso', milliseconds(context?.baseLatency)],
      [
        'saida',
        milliseconds(
          (context as (AudioContext & { outputLatency?: number }) | undefined)?.outputLatency,
        ),
      ],
    ],
  };
  void attempt(() => context?.close());
  return line;
}

/** Lê tudo; uma parte que falhe some do texto, sem derrubar as outras. */
export async function readDetails(): Promise<DetailLine[]> {
  const parts: (DetailLine | DetailLine[] | undefined)[] = [
    await systemLine().catch(() => undefined),
    attempt(screenLine),
    await processorLine().catch(() => undefined),
    attempt(graphicsLines),
    attempt(soundLine),
  ];
  const lines: DetailLine[] = [];
  for (const part of parts) {
    if (Array.isArray(part)) lines.push(...part);
    else if (part) lines.push(part);
  }
  return lines;
}
