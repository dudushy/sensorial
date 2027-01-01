import { Effects, OPTIONS, OPTION_KEYS, QUALITIES, Quality } from '../settings/graphics';
import { directionOf } from '../show/direction';
import { Random } from '../show/random';
import { Timeline } from '../show/timeline';
import { Choreographer } from './choreographer';
import type { Look } from './looks';
import { FrameProbe, ProbeReport } from './probe';

/**
 * Roteiro de medição: o mesmo show, quadro a quadro, em todas as rodadas e em todos os níveis
 * de gráficos, para um antes e depois valer. O relógio não é o da parede: cada quadro anda um
 * sexagésimo de segundo, por mais que a tela demore.
 *
 * `?medir=60&semente=7&nivel=ultra&modo=show&tela=3440x1440`
 */
export interface TrialRequest {
  /** Segundos medidos, divididos entre as tomadas. */
  seconds: number;
  seed: number;
  /** Nível fixo; sem ele, o automático escolhe, com o teste da abertura. */
  quality?: Quality;
  mode?: 'baby' | 'show';
  /** Personagens e objetos; 1 é o palco cheio. */
  density: number;
  /** Tamanho da cena, em pixels; sem ele, o da janela. */
  screen?: { width: number; height: number };
  /** Fração da resolução em que a cena é desenhada; 1 é a tela inteira. */
  scale: number;
  /** Ajustes fora do pacote do nível, como `smoothing:medium`. */
  effects: Effects;
  /** Quadro do roteiro em que a imagem para, para ser fotografada. */
  hold?: number;
  /** Quantas vezes desenhar cada quadro, para a placa de vídeo não descansar entre eles. */
  load: number;
  /** Até onde procurar as tomadas, em segundos de show; sem isto, oito minutos. */
  horizon?: number;
  /** Não desenha o piso do palco: o show e as tomadas são os mesmos, para medir o custo dele. */
  bare?: boolean;
}

/** Passo do relógio do roteiro, em segundos. */
export const TRIAL_STEP = 1 / 60;
/** Quadros desenhados antes de cada tomada, sem medir: a placa recebe malhas e programas. */
const LEAD_FRAMES = 60;
/** Até onde procurar as tomadas, em segundos de roteiro. */
const HORIZON_SECONDS = 480;
/** Tempo seguido sem desenhar, antes de devolver a vez à página. */
const BUSY_MILLISECONDS = 12;

export function parseTrial(query: URLSearchParams): TrialRequest | undefined {
  if (!query.has('semente') || !Number(query.get('medir'))) return undefined;
  const quality = query.get('nivel') as Quality | null;
  const [width, height] = (query.get('tela') ?? '').split('x').map(Number);
  const effects: Effects = {};
  for (const pair of (query.get('efeitos') ?? '').split(',')) {
    const [option, value] = pair.split(':') as [keyof Effects, string];
    if (OPTION_KEYS.includes(option) && (OPTIONS[option] as readonly string[]).includes(value)) {
      Object.assign(effects, { [option]: value });
    }
  }
  const mode = query.get('modo');
  return {
    seconds: Number(query.get('medir')),
    seed: Number(query.get('semente')),
    quality: quality && QUALITIES.includes(quality) ? quality : undefined,
    mode: mode === 'bebe' ? 'baby' : mode === 'show' ? 'show' : undefined,
    density: Number(query.get('densidade')) || 1,
    screen: width > 0 && height > 0 ? { width, height } : undefined,
    scale: Math.min(1, Number(query.get('escala')) || 1),
    effects,
    hold: query.has('parar') ? Number(query.get('parar')) : undefined,
    load: Math.max(1, Math.round(Number(query.get('carga')) || 1)),
  };
}

/** O que define quem dança e onde: igual no roteiro e em quem o planeja. */
export interface Casting {
  density: number;
  /** Com objetos em volta, o palco esvazia entre as músicas. */
  objects: number;
  floor: boolean;
}

/** Elenco e danças de um show que pode ser repetido: os sorteios dele não dependem de mais nada. */
export function castShow(
  random: Random,
  timeline: Timeline,
  width: number,
  height: number,
  { density, objects, floor }: Casting,
): Choreographer {
  const choreographer = new Choreographer(random.fork(1), timeline, width, height);
  choreographer.density = density;
  choreographer.gapless = !objects;
  choreographer.allowFloor(floor, 0);
  choreographer.restart();
  return choreographer;
}

/** A partitura de um show com semente. */
export const scoreOf = (random: Random, request?: ConstructorParameters<typeof Timeline>[1]) =>
  new Timeline(random.fork(0), request);

/** Um trecho medido do roteiro. */
export interface Take {
  name: 'floor' | 'flight' | 'recast' | 'crowd';
  /** Primeiro quadro, contado do começo do show. */
  from: number;
  frames: number;
  /** O que há nele: quanto de chão, quantos dançam e quantos entram. */
  ground: number;
  crowd: number;
  mostCrowd: number;
  entries: number;
  /** Fração do trecho com os holofotes na dança. */
  lit: number;
}

/**
 * Assiste ao show inteiro sem desenhar e escolhe os trechos mais pesados: o palco mais cheio no
 * chão, que é onde há reflexo; o voo mais cheio com todos os holofotes; e a maior troca de
 * elenco. Onde um deles não existe, como no modo bebê, entra o palco mais cheio que sobrar.
 */
export function planTakes(
  random: Random,
  width: number,
  height: number,
  casting: Casting,
  speed: number,
  takeFrames: number,
  request?: ConstructorParameters<typeof Timeline>[1],
  horizon = HORIZON_SECONDS,
): Take[] {
  const timeline = scoreOf(random, request);
  const choreographer = castShow(random, timeline, width, height, casting);
  const frames = Math.round(horizon / TRIAL_STEP);
  const ground = new Float32Array(frames);
  const crowd = new Uint8Array(frames);
  const entries = new Uint8Array(frames);
  const lit = new Uint8Array(frames);
  let before = new Set<Look>();
  let now = new Set<Look>();
  for (let frame = 0; frame < frames; frame++) {
    const beat = timeline.beatAt(frame * TRIAL_STEP * speed);
    const performers = choreographer.stageAt(beat);
    ground[frame] = choreographer.groundAt(beat);
    crowd[frame] = performers.length;
    now.clear();
    for (const { look } of performers) {
      now.add(look);
      if (!before.has(look)) entries[frame]++;
    }
    [before, now] = [now, before];
    lit[frame] = Number(directionOf(timeline.sceneAt(beat), timeline.actAt(beat)).lights >= 1);
  }

  const worth: Record<Take['name'], (frame: number) => number> = {
    floor: (frame) => (ground[frame] >= 0.99 ? crowd[frame] : 0),
    flight: (frame) => (ground[frame] <= 0.01 && lit[frame] ? crowd[frame] : 0),
    recast: (frame) => entries[frame],
    crowd: (frame) => crowd[frame],
  };
  const taken: Take[] = [];
  const free = (from: number) =>
    taken.every((take) => from + takeFrames <= take.from || from >= take.from + take.frames);
  const best = (name: Take['name']): number | undefined => {
    let found: number | undefined;
    let most = 0;
    let sum = 0;
    // Soma corrida: a janela anda um quadro por vez.
    for (let frame = 0; frame < frames; frame++) {
      sum += worth[name](frame);
      if (frame >= takeFrames) sum -= worth[name](frame - takeFrames);
      const from = frame - takeFrames + 1;
      // O começo do show ainda é a chegada do elenco.
      if (from < LEAD_FRAMES || sum <= most || !free(from)) continue;
      most = sum;
      found = from;
    }
    return found;
  };
  for (const name of ['floor', 'flight', 'recast'] as const) {
    let take: Take['name'] = name;
    let from = best(name);
    if (from === undefined) {
      take = 'crowd';
      from = best('crowd') ?? taken.length * takeFrames + LEAD_FRAMES;
    }
    const mean = (values: ArrayLike<number>) => {
      let sum = 0;
      for (let frame = from; frame < from + takeFrames; frame++) sum += values[frame];
      return Math.round((sum / takeFrames) * 100) / 100;
    };
    taken.push({
      name: take,
      from,
      frames: takeFrames,
      ground: mean(ground),
      crowd: mean(crowd),
      mostCrowd: Math.max(...crowd.subarray(from, from + takeFrames)),
      entries: Math.round(mean(entries) * takeFrames),
      lit: mean(lit),
    });
  }
  return taken.sort((one, other) => one.from - other.from);
}

/** O que o roteiro pede de quem desenha. */
export interface TrialStage {
  /** Põe na placa de vídeo tudo o que o instante atual usa, de uma vez. */
  settle(): Promise<void>;
  /** Desenha o instante atual do relógio. Sem `now`, só a dança anda, sem imagem. */
  step(now?: number): void;
  /** Quem recebe os tempos dos quadros desenhados, ou ninguém. */
  watch(probe?: FrameProbe): void;
  readonly context: WebGL2RenderingContext;
}

export interface TrialReport extends ProbeReport {
  seed: number;
  takes: (Take & { report: ProbeReport })[];
}

const frameOnScreen = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const pause = () => new Promise<void>((resolve) => setTimeout(resolve));

/**
 * Roda o roteiro: anda sem desenhar até cada tomada, desenha um pouco sem medir e então mede
 * um quadro por quadro da tela. Devolve o resumo; com `hold`, para naquele quadro e não volta.
 */
export async function runTrial(
  stage: TrialStage,
  clock: { seconds: number },
  takes: readonly Take[],
  speed: number,
  { seed, hold }: Pick<TrialRequest, 'seed' | 'hold'>,
  onHeld: (seek: (frame: number) => Promise<void>) => void,
): Promise<TrialReport> {
  const total = takes.reduce((sum, take) => sum + take.frames, 0);
  const probe = new FrameProbe(stage.context, total / 480 + 1);
  let frame = 0;
  const go = (to: number) => (clock.seconds = (frame = to) * TRIAL_STEP * speed);
  for (const take of takes) {
    let since = performance.now();
    while (frame < take.from - LEAD_FRAMES) {
      go(frame + 1);
      stage.step();
      if (performance.now() - since < BUSY_MILLISECONDS) continue;
      await pause();
      since = performance.now();
    }
    await stage.settle();
    while (frame < take.from) {
      go(frame + 1);
      stage.step(await frameOnScreen());
    }
    stage.watch(probe);
    probe.pause();
    for (let shot = 0; shot < take.frames; shot++) {
      if (probe.frames === hold) {
        stage.watch();
        // Parado, o roteiro ainda anda para a frente, até o quadro do show que for pedido.
        onHeld(async (to) => {
          while (frame < to) {
            go(frame + 1);
            stage.step();
          }
          await stage.settle();
        });
        // A imagem fica parada neste instante, redesenhada a cada quadro da tela.
        for (;;) stage.step(await frameOnScreen());
      }
      const now = await frameOnScreen();
      go(frame + 1);
      stage.step(now);
    }
    stage.watch();
  }
  // As últimas respostas da placa de vídeo chegam alguns quadros depois.
  for (let waited = 0; waited < 30 && !probe.settled; waited++) await frameOnScreen();
  let from = 0;
  const report: TrialReport = {
    ...probe.report(),
    seed,
    takes: takes.map((take) => {
      const part = { ...take, report: probe.report(from, from + take.frames) };
      from += take.frames;
      return part;
    }),
  };
  (window as unknown as { sensorialSeries?: unknown }).sensorialSeries = probe.series();
  probe.dispose();
  return report;
}
