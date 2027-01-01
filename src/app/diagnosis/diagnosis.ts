import type { ProbeReport } from '../scene/probe';
import type { TrialRequest } from '../scene/trial';
import { PIXELATED } from '../settings/autopilot';
import { Effects, Preset, Quality } from '../settings/graphics';
import { COMPACT_MARK, compact, expand } from './compact';

/**
 * Benchmark do aparelho: `?benchmark` roda o roteiro de medição uma vez com os ajustes
 * automáticos e uma vez em cada nível de gráficos, e termina em uma página com o resultado em
 * texto, para copiar ou ler por QR Code. Cada etapa recarrega a página e leva o que já mediu no
 * próprio endereço, depois do `#`: não depende de memória do navegador, e uma etapa que trave
 * o aparelho não apaga as anteriores.
 */
/** Uma etapa: o automático do aparelho, ou um nível fixo em um dos modos. */
export interface DiagnosisStep {
  level: 'auto' | Quality;
  mode?: 'baby' | 'show';
  /** Uma variação do nível, para saber o que pesa: o nome dela e o que muda. */
  tag?: string;
  effects?: Effects;
  /** Não desenha o piso do palco, sem mudar o show. */
  bare?: boolean;
}

/** O 2D mais leve da escada, e o mesmo sem alisar as bordas, que em placa de TV pode pesar. */
const LIGHT: Effects = { reflections: 'off', bloom: 'off', detail: 'low', fluidity: 'low' };
const JAGGED: Effects = { ...LIGHT, smoothing: 'off' };
/**
 * O 3D leve no mais simples dele: a diferença para o comum diz quanto do que sobra é dos
 * triângulos, do holofote e das bordas lisas.
 */
const PLAINEST: Effects = { smoothing: 'off', lights: 'off', detail: 'low' };

/**
 * O modo bebê é o padrão do site e o show é o mais pesado: o 2D e o 3D mais simples são medidos
 * nos dois, porque em aparelho fraco o 2D pode travar no script e o 3D não. Os níveis leves dos
 * dois modos vêm antes dos pesados de qualquer um: um nível pesado pode deixar o aparelho sem
 * memória, e o que for medido depois dele já não vale.
 */
export const DIAGNOSIS_STEPS: readonly DiagnosisStep[] = [
  { level: 'auto' },
  { level: 'minimal', mode: 'baby' },
  { level: 'minimal', mode: 'baby', tag: 'leve', effects: LIGHT },
  { level: 'minimal', mode: 'baby', tag: 'leve-serrilhado', effects: JAGGED },
  { level: 'light', mode: 'baby', tag: 'leve', effects: PLAINEST },
  { level: 'light', mode: 'baby' },
  { level: 'low', mode: 'baby' },
  // No show, o 2D mais leve vem antes: se o comum derrubar o navegador, este já foi medido.
  { level: 'minimal', mode: 'show', tag: 'leve', effects: LIGHT },
  { level: 'minimal', mode: 'show' },
  { level: 'light', mode: 'show', tag: 'leve', effects: PLAINEST },
  // O mesmo show, nos mesmos momentos, só sem desenhar o piso: a diferença é o custo dele.
  { level: 'light', mode: 'show', tag: 'leve-sem-chao', effects: PLAINEST, bare: true },
  { level: 'light', mode: 'show' },
  // O 3D leve inteiro sem uma coisa de cada vez: diz qual delas o automático deve ceder primeiro.
  { level: 'light', mode: 'show', tag: 'serrilhado', effects: { smoothing: 'off' } },
  { level: 'light', mode: 'show', tag: 'sem-holofote', effects: { lights: 'off' } },
  { level: 'light', mode: 'show', tag: 'malha-leve', effects: { detail: 'low' } },
  // O último degrau do automático: o 3D leve em blocos, com uma fração dos pontos da tela.
  { level: 'light', mode: 'show', tag: 'pixelado', effects: PIXELATED },
  { level: 'light', mode: 'baby', tag: 'pixelado', effects: PIXELATED },
  { level: 'low', mode: 'show' },
  { level: 'medium', mode: 'baby' },
  { level: 'high', mode: 'baby' },
  { level: 'ultra', mode: 'baby' },
  // Do baixo para o médio entram a cena em HDR com brilho e as sombras: cada um é medido fora.
  { level: 'medium', mode: 'show', tag: 'sem-brilho', effects: { bloom: 'off' } },
  { level: 'medium', mode: 'show', tag: 'sem-sombra', effects: { shadows: 'off' } },
  { level: 'medium', mode: 'show' },
  { level: 'high', mode: 'show' },
  { level: 'ultra', mode: 'show' },
];
/** Versão do formato do texto: quem lê sabe o que esperar. */
export const DIAGNOSIS_VERSION = 4;
/**
 * A medição vai de ponta a ponta: nível lento também é medido. Só acima deste tempo por quadro
 * (4 por segundo) os mais pesados do mesmo modo são pulados, porque daí em diante o aparelho
 * costuma travar ou fechar o navegador, e o que já foi medido se perderia.
 */
const TOO_SLOW_MILLISECONDS = 250;
/** Segundos medidos por etapa, e até onde procurar as tomadas: TV fraca demora a chegar lá. */
const SECONDS = 3;
const HORIZON_SECONDS = 90;
const SEED = 7;
/** A lotação que o automático usa no show. */
const DENSITY = 0.5;

export type Diagnosis =
  /** Medindo: `step` é a posição em `DIAGNOSIS_STEPS`. */
  | ({ stage: 'run'; step: number; lines: string[] } & DiagnosisStep)
  /** Acabou neste aparelho: falta juntar os dados dele e mostrar. */
  | { stage: 'done'; lines: string[] }
  /** Aberto em outro aparelho, pelo QR Code: só mostra o texto. */
  | { stage: 'view'; lines: string[] };

/**
 * O texto no endereço, escrito curto: o QR Code cresce com cada letra, e a forma comum de
 * escrever um endereço gasta três letras em cada espaço e em cada barra. Aqui o separador dos
 * campos vira `;`, o espaço vira `_` e a quebra de linha vira `~`; só o que confundiria a
 * leitura é escrito com `%`.
 */
const SEPARATOR = ' | ';
const encode = (lines: readonly string[]): string =>
  lines
    .map((line) =>
      line
        .replace(/[^\x20-\x7e]+|[%_~;#"<>`]/g, (letters) =>
          letters.charCodeAt(0) > 0x7e || letters.charCodeAt(0) < 0x20
            ? encodeURIComponent(letters)
            : `%${letters.charCodeAt(0).toString(16).toUpperCase()}`,
        )
        .split(SEPARATOR)
        .join(';')
        .replace(/ /g, '_'),
    )
    .join('~');

/** Lê o texto do endereço, no formato comum ou no curto do QR Code. */
const decode = (hash: string): string[] => {
  const text = hash.replace(/^#/, '');
  // Um leitor de QR Code pode reescrever `$` e `*` com `%`: o formato curto não usa `%`.
  let plain = text;
  try {
    plain = decodeURIComponent(text);
  } catch {
    // Não era um endereço reescrito.
  }
  if (plain.startsWith(COMPACT_MARK)) return expand(plain.slice(COMPACT_MARK.length)) ?? [];
  return decodeLines(text);
};

const decodeLines = (text: string): string[] =>
  text
    .split('~')
    .map((line) => {
      const plain = line.split(';').join(SEPARATOR).replace(/_/g, ' ');
      try {
        return decodeURIComponent(plain);
      } catch {
        return plain;
      }
    })
    .filter((line) => line);

export function parseDiagnosis(query: URLSearchParams, hash: string): Diagnosis | undefined {
  // O primeiro nome do endereço ainda vale, para quem guardou o antigo.
  const value = query.get('benchmark') ?? query.get('diagnostico');
  if (value === null) return undefined;
  const lines = decode(hash);
  if (value === 'ver') return { stage: 'view', lines };
  if (value === 'fim') return { stage: 'done', lines };
  const step = Math.floor(Number(value)) || 0;
  if (step < 0 || step >= DIAGNOSIS_STEPS.length) return { stage: 'done', lines };
  return { stage: 'run', step, ...DIAGNOSIS_STEPS[step], lines };
}

/** O pedido de medição de uma etapa. No automático, o modo e os ajustes são os do aparelho. */
export const trialOf = ({ level, mode, effects = {}, bare }: DiagnosisStep): TrialRequest => ({
  seconds: SECONDS,
  seed: SEED,
  quality: level === 'auto' ? undefined : level,
  mode,
  density: DENSITY,
  scale: 1,
  effects,
  load: 1,
  horizon: HORIZON_SECONDS,
  bare,
});

/** O que o teste da abertura mediu antes de escolher os ajustes automáticos. */
export interface OpeningTrace {
  /** Milissegundos por quadro da tela sem desenhar nada; ausente se não deu para saber. */
  rhythm?: number;
  /** Tempo por quadro que um nível precisa caber. */
  budget: number;
  /** `owed`: quanto a placa ainda devia no fim do teste, já repartido no custo. */
  tests: { quality: Quality; scale: number; cost?: number; owed?: number }[];
  /** Ensaio longo com os ajustes escolhidos: primeiro e último terço. */
  sustained?: [number, number];
}

const tenth = (value: number) => String(Math.round(value * 10) / 10);

/**
 * Memória no fim de uma etapa, em MB: a de vídeo pelas contas do motor e a da página, onde o
 * navegador conta. Em aparelho de pouca memória, é ela que fecha o navegador.
 */
export interface StepMemory {
  video: number;
  parts: Record<'targets' | 'shadows' | 'textures' | 'meshes', number>;
  heap?: number;
}

/** O resultado de uma etapa em uma linha. Tempos em milissegundos: média/p99/máximo. */
export function lineOf(
  level: 'auto' | Quality,
  report: ProbeReport,
  preset: Preset,
  mode: 'baby' | 'show',
  opening?: OpeningTrace,
  tag?: string,
  memory?: StepMemory,
): string {
  const { frame, script, gpu, late, frames, width, height, triangles, drawCalls, poses } = report;
  const parts = [
    `${level}${level === 'auto' ? `=${preset.quality}` : ''}${tag ? `+${tag}` : ''} ${mode === 'baby' ? 'bebe' : 'show'}`,
    `q ${tenth(frame.average)}/${tenth(frame.p99)}/${tenth(frame.max)}`,
    `js ${tenth(script.average)}/${tenth(script.p99)}/${tenth(script.max)}`,
    gpu ? `gpu ${tenth(gpu.average)}/${tenth(gpu.p99)}/${tenth(gpu.max)}` : 'gpu -',
    `atrasos ${late}/${frames}`,
    `${width}x${height}`,
    `tri ${Math.round(triangles / 1000)}k`,
    `des ${drawCalls}`,
  ];
  // No 2D, cada pose nova é um desenho inteiro: muitas durante a medição explicam as travadas.
  if (preset.quality === 'minimal') parts.push(`poses ${poses}`);
  if (memory) {
    const { targets, shadows, textures, meshes } = memory.parts;
    const megabytes = [targets, shadows, textures, meshes].map(Math.round);
    // Imagens onde o show é desenhado, sombras, texturas e malhas.
    parts.push(`vid ${Math.round(memory.video)} MB (${megabytes.join('+')})`);
    if (memory.heap !== undefined) parts.push(`pag ${Math.round(memory.heap)} MB`);
  }
  if (level === 'auto') {
    const effects = Object.entries(preset.effects ?? {})
      .map(([option, value]) => `${option}:${value}`)
      .join(',');
    parts.push(
      `dens ${preset.density}`,
      `obj ${preset.objects}`,
      `esc ${preset.definition}:${preset.scale}`,
      `fx ${effects || '-'}`,
    );
    // O que o teste da abertura viu: o ritmo da tela, o limite e o custo de cada tentativa.
    if (opening) {
      const tests = opening.tests
        .map(
          ({ quality, scale, cost, owed }) =>
            `${quality}@${scale}:${cost ? tenth(cost) : '?'}${owed && owed >= 1 ? `+${Math.round(owed)}` : ''}`,
        )
        .join(',');
      parts.push(
        `abertura ritmo ${opening.rhythm === undefined ? '?' : tenth(opening.rhythm)}`,
        `limite ${tenth(opening.budget)}`,
        `testes ${tests || '-'}`,
      );
      if (opening.sustained) {
        parts.push(`longo ${opening.sustained.map(tenth).join('>')}`);
      }
    }
  }
  if (report.passes) {
    parts.push(
      Object.entries(report.passes)
        .map(([pass, spread]) => `${pass}:${tenth(spread.share)}`)
        .join(','),
    );
  }
  return parts.join(' | ');
}

/** Uma etapa que não chegou ao fim. */
export const failureLine = ({ level, mode, tag }: DiagnosisStep, reason: string): string =>
  `${level}${tag ? `+${tag}` : ''}${mode ? (mode === 'baby' ? ' bebe' : ' show') : ''} | falhou: ${reason.slice(0, 120)}`;

/** Marca da linha de uma etapa medida com a janela escondida. */
export const HIDDEN_MARK = 'janela escondida';
const CRASHED = 'o navegador fechou nesta etapa';
const STEP_LINE = /^([a-z]+)(\+[a-z-]+)? (bebe|show) \| (?:q ([\d.]+)\/|falhou: (.*))/;

/** Se o resultado de uma etapa encerra o modo dela: as que faltam dele seriam mais pesadas. */
const closes = (
  { level, tag }: Pick<DiagnosisStep, 'level' | 'tag'>,
  outcome: { milliseconds: number } | 'failed' | 'crashed',
): boolean => {
  const heavy = level !== 'auto' && level !== 'minimal' && !tag;
  // Etapa que fechou o navegador encerra o modo dela, seja qual for o nível.
  return outcome === 'crashed'
    ? level !== 'auto'
    : // Arredondado como na linha: a conta dá o mesmo agora e depois de a página recarregar.
      heavy &&
        (outcome === 'failed' || Number(tenth(outcome.milliseconds)) > TOO_SLOW_MILLISECONDS);
};

/** Os modos que as etapas já medidas encerraram, lidos das linhas delas. */
function closedModes(lines: readonly string[]): Set<'baby' | 'show'> {
  const closed = new Set<'baby' | 'show'>();
  for (const line of lines) {
    const found = STEP_LINE.exec(line);
    // Etapa medida com a janela escondida não diz nada do aparelho, e não encerra nada.
    if (!found || line.includes(HIDDEN_MARK)) continue;
    const [, level, tag, mode, average, reason] = found;
    const outcome =
      reason === undefined
        ? { milliseconds: Number(average) }
        : reason.startsWith(CRASHED)
          ? 'crashed'
          : 'failed';
    const step = { level: level as DiagnosisStep['level'], tag: tag?.slice(1) };
    if (closes(step, outcome)) closed.add(mode === 'bebe' ? 'baby' : 'show');
  }
  return closed;
}

/**
 * Para onde ir depois de uma etapa: a próxima. Se um nível em 3D falhou ou passou do limite, os
 * mais pesados do mesmo modo são pulados, agora ou quando a vez deles chegar, e a medição segue
 * com o que resta do outro modo. O automático, o 2D e as variações nunca pulam nada.
 */
export function nextOf(
  step: number,
  lines: readonly string[],
  outcome: { milliseconds: number } | 'failed' | 'crashed',
): string {
  const current = DIAGNOSIS_STEPS[step];
  const closed = closedModes(lines);
  if (current.mode && closes(current, outcome)) closed.add(current.mode);
  let next = step + 1;
  while (next < DIAGNOSIS_STEPS.length && closed.has(DIAGNOSIS_STEPS[next].mode!)) next++;
  return addressOf(next < DIAGNOSIS_STEPS.length ? String(next) : 'fim', lines);
}

/** Endereço de uma etapa, do fim ou da leitura, com o texto junto. */
export const addressOf = (stage: string, lines: readonly string[], origin = ''): string =>
  `${origin}/?benchmark=${stage}#${encode(lines)}`;

/**
 * Endereço que o QR Code leva, em duas partes: o começo, em bytes, e o texto no formato curto,
 * que o QR Code guarda em modo alfanumérico.
 */
export const codeAddressOf = (lines: readonly string[], origin: string): [string, string] => [
  `${origin}/?benchmark=ver#`,
  COMPACT_MARK + compact(lines),
];

/** Maior QR Code mostrado: versão 15, com 77 quadradinhos de lado, que a câmera lê de longe. */
export const CODE_VERSION = 15;
/** No máximo nove QR Codes: o número da parte tem um algarismo só. */
const MOST_PARTS = 9;
const PART_HEADER = /^parte ([1-9])\/([1-9]) ([0-9a-z]{4})$/;

/** Nome curto do texto, para o outro aparelho saber que as partes são da mesma medição. */
function nameOfText(text: string): string {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(36).padStart(4, '0').slice(-4);
}

/**
 * O texto repartido em QR Codes pequenos: um só, com tudo, ficava grande demais para a câmera
 * do celular reconhecer. Cada parte é um endereço como o de `codeAddressOf`, com uma primeira
 * linha que diz qual parte é, de quantas, e de qual medição. `room` é quantas letras do formato
 * curto cabem em um QR Code. Se couber tudo em um, é o endereço de sempre.
 */
export function codePartsOf(
  lines: readonly string[],
  origin: string,
  room: number,
): [string, string][] {
  const whole = codeAddressOf(lines, origin);
  if (whole[1].length <= room) return [whole];
  const text = lines.join('\n');
  const name = nameOfText(text);
  const lettersOf = (piece: string, part = 9, total = 9) =>
    COMPACT_MARK + compact([`parte ${part}/${total} ${name}`, ...piece.split('\n')]);
  const pieces: string[] = [];
  let start = 0;
  while (start < text.length) {
    // O maior pedaço que cabe, de preferência até o fim de uma linha.
    let low = start + 1;
    let high = text.length;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (lettersOf(text.slice(start, middle)).length <= room) low = middle;
      else high = middle - 1;
    }
    let end = low;
    const lineEnd = text.lastIndexOf('\n', end - 1) + 1;
    if (end < text.length && lineEnd > start) end = lineEnd;
    // Não parte um par de letras ao meio.
    const last = text.charCodeAt(end - 1);
    if (end < text.length && end - start > 1 && last >= 0xd800 && last <= 0xdbff) end--;
    pieces.push(text.slice(start, end));
    start = end;
  }
  if (pieces.length > MOST_PARTS) throw new Error('Texto grande demais para os QR Codes.');
  return pieces.map((piece, index) => [whole[0], lettersOf(piece, index + 1, pieces.length)]);
}

/** Uma parte lida pelo QR Code: qual é, de quantas, de qual medição, e o pedaço do texto. */
export interface CodePart {
  part: number;
  total: number;
  name: string;
  piece: string;
}

/** As linhas abertas pelo QR Code são uma parte de um texto maior? */
export function partOf(lines: readonly string[]): CodePart | undefined {
  const header = PART_HEADER.exec(lines[0] ?? '');
  if (!header) return undefined;
  const [part, total] = [Number(header[1]), Number(header[2])];
  if (part > total) return undefined;
  return { part, total, name: header[3], piece: lines.slice(1).join('\n') };
}

/** As partes já lidas neste aparelho, guardadas entre uma leitura e outra. */
export interface SavedParts {
  name: string;
  total: number;
  pieces: Record<number, string>;
}
export const PARTS_KEY = 'sensorial-benchmark-parts';

/** Junta a parte nova às guardadas; as de outra medição são esquecidas. */
export function addPart(saved: string | null, { part, total, name, piece }: CodePart): SavedParts {
  let kept: SavedParts | undefined;
  try {
    kept = saved ? (JSON.parse(saved) as SavedParts) : undefined;
  } catch {
    kept = undefined;
  }
  const same =
    !!kept && kept.name === name && kept.total === total && typeof kept.pieces === 'object';
  return { name, total, pieces: { ...(same ? kept!.pieces : {}), [part]: piece } };
}

/** O texto com o que já foi lido, e quais partes faltam. Onde falta uma parte, fica um aviso. */
export function joinParts({ total, pieces }: SavedParts): { lines: string[]; missing: number[] } {
  const missing: number[] = [];
  let text = '';
  for (let part = 1; part <= total; part++) {
    const piece = pieces[part];
    if (typeof piece === 'string') {
      text += piece;
      continue;
    }
    missing.push(part);
    text += `${text && !text.endsWith('\n') ? '\n' : ''}[falta ler o QR Code ${part} de ${total}]\n`;
  }
  return { lines: text.replace(/\n$/, '').split('\n'), missing };
}

/** O que o navegador conta do aparelho, já lido. */
export interface DeviceFacts {
  userAgent: string;
  gpu: string;
  screen: string;
  pixelRatio: number;
  /** Quadros por segundo da tela, medidos. */
  rate: number;
  cores: number;
  memory?: number;
  maxTextureSize: number;
  samples: number;
  power?: number;
  /** O que a placa sabe fazer, das funções opcionais que o show usa. */
  features: string[];
  kind: string;
  /** O resto do que o navegador conta: sistema, janela, processador, placa e som. */
  details?: readonly DetailLine[];
}

/** Uma linha de detalhes: o nome dela e os campos, cada um com o nome e o valor. */
export interface DetailLine {
  name: string;
  /** Campo sem valor fica de fora; `true` escreve só o nome; nome vazio escreve só o valor. */
  fields: [string, string | number | boolean | undefined][];
}

const detailLine = ({ name, fields }: DetailLine): string | undefined => {
  const parts = fields
    .filter(([, value]) => value !== undefined && value !== false && value !== '')
    .map(([field, value]) =>
      value === true ? field : field ? `${field} ${value}` : String(value),
    );
  return parts.length ? `${name} ${parts.join(SEPARATOR)}` : undefined;
};

/** As linhas do aparelho, que abrem o texto. */
export const deviceLines = (device: DeviceFacts): string[] => [
  `SENSORIAL BENCHMARK ${DIAGNOSIS_VERSION}`,
  `ua ${device.userAgent.slice(0, 160)}`,
  `gpu ${device.gpu || '?'}`,
  [
    `tela ${device.screen} @${tenth(device.pixelRatio)}`,
    `${Math.round(device.rate)} Hz`,
    device.kind,
    `nucleos ${device.cores}`,
    `mem ${device.memory ?? '?'} GB`,
    `forca ${device.power === undefined ? '?' : Math.round(device.power)}`,
  ].join(' | '),
  [
    `tex ${device.maxTextureSize}`,
    `amostras ${device.samples}`,
    device.features.join(' ') || 'sem extras',
  ].join(' | '),
  ...(device.details ?? []).map(detailLine).filter((line): line is string => !!line),
];

/** O nome de uma etapa para quem está olhando a tela. */
const LEVEL_NAMES: Record<DiagnosisStep['level'], string> = {
  auto: 'automático',
  minimal: 'mínimo (2D)',
  light: '3D leve',
  low: 'baixo',
  medium: 'médio',
  high: 'alto',
  ultra: 'ultra',
};
export const nameOf = ({ level, mode, tag }: DiagnosisStep): string =>
  [LEVEL_NAMES[level], tag, mode && (mode === 'baby' ? 'modo bebê' : 'modo show')]
    .filter((part) => part)
    .join(', ');

/**
 * O que fica guardado no aparelho enquanto a medição anda: se uma etapa fechar o navegador, o
 * endereço se perde, e é por aqui que a página sabe o que já mediu e onde parou.
 */
export interface Progress {
  /** Etapa que estava sendo medida. */
  step: number;
  lines: string[];
  /** Quando ela começou, em milissegundos. */
  at: number;
}
export const PROGRESS_KEY = 'sensorial-benchmark';
/** Depois deste tempo, o que ficou guardado é de outra medição. */
const STALE_MILLISECONDS = 30 * 60 * 1000;

/**
 * Ao abrir uma etapa: se a medição anterior parou no meio, o endereço para continuar depois da
 * etapa que fechou o navegador, com ela anotada. Vale para quem abre a medição do começo
 * (`running` de fora) e para o navegador que volta sozinho à etapa que o derrubou.
 */
export function resumeOf(saved: string | null, now: number, running?: number): string | undefined {
  if (!saved) return undefined;
  let progress: Progress;
  try {
    progress = JSON.parse(saved) as Progress;
  } catch {
    return undefined;
  }
  const step = DIAGNOSIS_STEPS[progress.step];
  if (running !== undefined && running !== progress.step) return undefined;
  if (!step || !Array.isArray(progress.lines) || now - progress.at > STALE_MILLISECONDS) {
    return undefined;
  }
  const lines = [...progress.lines, failureLine(step, CRASHED)];
  return nextOf(progress.step, lines, 'crashed');
}
