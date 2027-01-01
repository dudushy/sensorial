import {
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Renderer,
  Scene,
  Vector2,
} from '../engine';
import type { Report } from '../../boot';
import { Preset, Quality, Rendering, pixelBlocks, renderingOf } from '../settings/graphics';
import { Direction, burstAt, directionOf, marksAt } from '../show/direction';
import { Random } from '../show/random';
import { accentAt } from '../show/pulse';
import type { Act } from '../show/score';
import { ShowClock, Timeline } from '../show/timeline';
import { Ambience } from './ambience';
import { Acting, Cartoon } from './cartoon';
import { Choreographer, Performer } from './choreographer';
import { Expression } from './faces';
import { clearAccessories } from './accessories';
import { nearestFirst } from './depth';
import { CHARACTERS } from './cast';
import {
  CharacterModel,
  buildsApart,
  clearSpecies,
  finishSpecies,
  isBuilt,
  isReady,
  prepareAccessories,
  prepareSpecies,
  restartSpecies,
  takeArrival,
  trimSpecies,
} from './character-model';
import { FlatLights } from './flat-lights';
import { Footing, StageFloor } from './floor';
import { MAX_ACTORS, prepareFigures } from './formations';
import { setDetail } from './geometry';
import { setOcclusion } from './occlusion';
import { Look } from './looks';
import { FrameProbe } from './probe';
import { Pace, openingBudget, openingFits } from './pace';
import { Casting, TrialStage, castShow } from './trial';
import { Mirror, Pipeline } from './pipeline';
import { clearSurfaces, loadSurfaces, surfaceUniforms } from './surfaces';
import { floorAt } from './stage';
import { LightCue, StageLights } from './stage-lights';

const FIELD_OF_VIEW = 24;

/** Memória do aparelho em GB, onde o navegador conta. */
const DEVICE_MEMORY =
  typeof navigator === 'undefined'
    ? undefined
    : (navigator as Navigator & { deviceMemory?: number }).deviceMemory;

/** Mais que isto, só em tela 8K: não há olho que veja. */
const MAX_PIXELS = 3840 * 2160;
const MAX_PIXEL_RATIO = 2;

/**
 * Teste da abertura, em milissegundos por quadro. Abaixo de `easy`, tenta gráficos melhores;
 * acima de `fits`, cede. O alvo é 60 quadros por segundo, e quase todo o show é mais leve que o teste.
 */
const REHEARSAL = {
  /**
   * Quadros de cada teste, e quantos do começo não contam. Em celular, os primeiros saem no
   * ritmo da tela mesmo com a placa atrasada, porque ela ainda tem fila para encher: no aparelho
   * medido pelo benchmark, 22 quadros davam 12,6 ms onde o mesmo ensaio, mais longo, dava de 28
   * a 34 ms, que é o que o show faz. Só o fim do teste é julgado.
   */
  frames: 40,
  warmup: 24,
  /** Quadros do começo que não contam ao medir o ritmo da tela e no ensaio longo. */
  ignored: 6,
  least: 4,
  milliseconds: 700,
  /** Quadros sem desenhar nada, para saber o ritmo da tela. */
  idle: 14,
  climbFor: 6000,
  /** Tela mais lenta que isto é janela coberta, e não o ritmo do aparelho. */
  slowest: 50,
  /**
   * Em aparelho lento, o que ainda está sendo preparado atrás da tela de carregamento atrasa os
   * quadros parados: a medição do ritmo espera até este tempo por quadros limpos.
   */
  settle: 2000,
  /**
   * Sem ritmo limpo, ainda dá para testar se os quadros chegam mais depressa que isto: é
   * aparelho lento, e não janela coberta, que o navegador desenha perto de uma vez por segundo.
   */
  covered: 250,
  /**
   * Teste perdido: depois destes quadros, se os últimos passaram todos de `far` vezes o limite,
   * ele acaba ali. Em aparelho fraco, cada teste inteiro de um nível pesado leva vários segundos.
   */
  hopeless: 12,
  hopelessTail: 6,
  far: 3,
  /** Sem quadro por este tempo, a aba está escondida e não dá para testar. */
  patience: 1000,
  /**
   * Nos primeiros quadros de um teste a espera é maior: em placa fraca, preparar os materiais
   * dos ajustes novos pode segurar a tela por mais de um segundo, e isso não é aba escondida.
   * No celular medido pelo benchmark, um teste a cada abertura terminava sem medição.
   */
  hitch: 4000,
  hitchFrames: 3,
};
/** Espera o próximo quadro da tela e devolve a hora dele; `undefined` se a aba está escondida. */
const nextFrame = (patience = REHEARSAL.patience) =>
  new Promise<number | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), patience);
    requestAnimationFrame((now) => {
      clearTimeout(timer);
      resolve(now);
    });
  });

/** Os tempos entre quadros que contam: sem os primeiros nem o pior, que costuma ser um soluço à parte. */
const settledOf = (times: number[], ignored: number): number[] => {
  const settled = times.slice(ignored).sort((a, b) => a - b);
  if (settled.length > REHEARSAL.least) settled.pop();
  return settled;
};

/** Tempo típico entre quadros. */
const typicalOf = (times: number[], ignored: number): number => {
  const settled = settledOf(times, ignored);
  return settled.reduce((sum, time) => sum + time, 0) / settled.length;
};

/** Tempo de montagem entre um quadro e outro da tela de carregamento. */
const ASSEMBLY_MILLISECONDS = 12;
/** Depois disto, o resto do elenco é montado com o show no ar. */
const PATIENCE_MILLISECONDS = 7000;

/** Luz geral, antes de os holofotes a baixarem. */
const HOUSE = { key: 1.9, rim: 1.6, sky: 0.7, environment: 0.4 };
/** No nível de cinema, mais reflexos do estúdio na casca. */
const CINEMATIC_ENVIRONMENT = 0.6;

/** De quantos em quantos quadros refazer malhas: a maioria sem trabalho extra, para medir o ritmo. */
const REFRESH_EVERY_FRAMES = 3;
/** Quantos personagens ficam montados fora da tela, à espera da vez. */
const SPARE_MODELS = 4;
/** Batidas do ensaio que aquece o planejamento das danças, e de quantas em quantas ele respira. */
const WARM_UP = { beats: 1600, step: 0.5, breatheEvery: 400 };

/** Com mais que isto por montar, é o começo do show, e os quadros ainda não contam. */
const CROWDED = 4;

/** Fundo do palco: a que passo os objetos andam, da música mais calma à festa. */
const BACKDROP = { pace: [0.55, 1.2], seconds: 5 } as const;
/** Em quanto tempo o foco passa dos objetos para as luzes, e de volta. */
const REFOCUS_SECONDS = 2.2;
/** Quanto dos objetos some enquanto alguém dança sozinho sob o holofote. */
const SOLO_CLEARING = 0.65;
/** Quanto dos objetos some enquanto se dança no chão: os olhos ficam em quem dança. */
const FLOOR_CLEARING = 0.5;
/** Buraco maior que isto entre dois quadros é pausa, e não movimento. */
const LONGEST_FRAME_SECONDS = 0.25;

const EXPOSURE = 0.95;

const NO_ARMS = [
  { raise: 0, reach: 0, bend: 0, curl: 0 },
  { raise: 0, reach: 0, bend: 0, curl: 0 },
] as unknown as Acting['arms'];

const BLINK_EVERY_SECONDS = 5;
const BLINK_SECONDS = 0.35;

/** Filmagem fora da tela, com tamanho fixo. */
export interface Film {
  width: number;
  height: number;
  pixelRatio: number;
  /** O mesmo que "reduzir movimento" no aparelho. */
  calm: boolean;
  /**
   * Na tela, com as economias do show ao vivo: é o roteiro de medição (`trial.ts`), que precisa
   * do mesmo tamanho em toda rodada. Sem isto, é a gravação de um vídeo, sem economia nenhuma.
   */
  live?: boolean;
  /**
   * Quantas vezes cada quadro é desenhado, só no roteiro de medição. Uma placa forte descansa
   * entre os quadros e anda mais devagar; ocupada assim, o tempo dela vira o custo de verdade.
   */
  load?: number;
  /**
   * Só no benchmark: depois do teste da abertura, repete o ensaio por este número de quadros
   * com os ajustes escolhidos, para comparar um teste curto com o show sustentado.
   */
  sustained?: number;
  /** Só no benchmark: o piso do palco não é desenhado, e o show continua o mesmo. */
  bare?: boolean;
}

/**
 * Quem decide o que ceder conforme o aparelho dá conta. Subir, só no teste da abertura (`leap`):
 * durante o show o nível escolhido fica, e só desce se o show ficar lento.
 */
export interface Tuner {
  current(): Preset;
  lower(milliseconds: number): boolean;
  /** O show passou uma medição inteira sem atraso desde a última mudança. */
  steady(): void;
  /** Sobe um nível inteiro. */
  leap(): boolean;
  /** Os ajustes atuais cabem no aparelho. */
  approve(): void;
  readonly approved: boolean;
  /** Volta aos últimos ajustes aprovados, quando os atuais não puderam ser medidos. */
  retreat(): boolean;
  settle(milliseconds: number): void;
  /** Os ajustes não mudam: é uma medição com o nível escolhido. */
  readonly fixed?: boolean;
}

/** Como em "gráficos ultra". */
export const QUALITY_NAMES: Record<Quality, string> = {
  minimal: 'em 2D',
  light: 'leves',
  low: 'simples',
  medium: 'médios',
  high: 'altos',
  ultra: 'ultra',
};

/** Deixa a tela de carregamento andar. Janela coberta quase não tem quadros: não espera por eles. */
const breathe = () =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 100);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      // Só depois de o quadro ir para a tela.
      setTimeout(resolve);
    });
  });

/** Desenha o show em 3D, quadro a quadro. Uma unidade da cena vale um pixel da tela. */
export class SceneRenderer implements TrialStage {
  private renderer: Renderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW);
  private resizeObserver?: ResizeObserver;
  private readonly reducedMotion: { readonly matches: boolean };
  private readonly ambience: Ambience;
  private choreographer: Choreographer;
  private casting: Casting = { density: 1, objects: 1, floor: true };
  private readonly models = new Map<Look, CharacterModel>();
  /** Quem espera fora da tela já montado e na placa de vídeo, para a estreia não custar nada. */
  private readonly spares = new Map<Look, CharacterModel>();
  private readonly waitingLooks: Look[] = [];
  private width: number;
  private height: number;
  private frame = 0;
  /** Número do quadro: quem não foi visto nele saiu de cena. */
  private turn = 0;
  /** Objetos reaproveitados a cada quadro, para o desenho não criar memória. */
  private readonly footings: Footing[] = Array.from({ length: MAX_ACTORS }, () => ({
    x: 0,
    y: 0,
    size: 1,
    lift: 0,
    hue: null,
    featured: false,
  }));
  private readonly feet: Footing[] = [];
  private readonly floorLight = { glow: 0, pools: 0, discs: 0, marks: 0 };
  private readonly musicCue = { beat: 0, accent: 0, part: 0 };
  private readonly lightCue: LightCue = {
    share: 0,
    plan: 'drift',
    beat: 0,
    accent: 0,
    focus: 0.5,
    follow: 0,
  };
  private readonly stance: Acting = {
    floor: 0,
    ground: 0,
    beat: 0,
    trick: 0,
    arms: NO_ARMS,
    expression: 'open',
  };
  private directed?: Act;
  private probe?: FrameProbe;
  /** Poses do desenho em 2D feitas desde a última medida de quadro. */
  private posed = 0;
  private readonly key = new DirectionalLight('#fff4e0');
  private readonly rim = new DirectionalLight('#9db8ff');
  private readonly sky = new HemisphereLight('#ffffff', '#6a5a80');
  private stage!: StageLights;
  private floor!: StageFloor;
  private pipeline!: Pipeline;
  /** Só no desenho em 2D. */
  private cartoon?: Cartoon;
  private flatLights?: FlatLights;
  private readonly squash = new Vector2();
  /** O piso reflete cada um a partir dos próprios pés, e não de uma linha só para todos. */
  private readonly mirror: Mirror = (() => {
    const scene = this;
    return {
      get active() {
        return scene.ground > 0.01;
      },
      get line() {
        return scene.stage.floorHeight;
      },
      shift(reflected: boolean) {
        const way = reflected ? 2 : -2;
        for (const { root, foot } of scene.models.values()) {
          root.position.y += way * (scene.stage.floorHeight - foot);
        }
      },
      show: (image) => scene.floor.reflect(image),
    };
  })();
  private graphics: Rendering;
  /** Se a tela atual tem antisserrilhado; só dá para escolher ao criá-la. */
  private antialias: boolean;
  /** Aumento da imagem durante o teste, que vale para a tela cheia mesmo com a janela menor. */
  private enlargement = 1;
  private readonly pace = new Pace();
  /** Mapas de textura a caminho. */
  private surfaces?: Promise<void>;
  private sharing = false;
  private drawn = 0;
  /** Quanto o chão do palco aparece, de 0 a 1. */
  private ground = 0;
  /** Animação do fundo, que segue a música com calma, e o relógio próprio dele. */
  private backdrop = {
    level: NaN,
    seconds: 0,
    at: 0,
    objects: 0,
    lights: 0,
    glow: 0,
    pools: 0,
    discs: 0,
    marks: 0,
  };
  private direction!: Direction;
  /** Quem espera para entrar e ainda não tem malha. */
  private pending: number[] = [];

  constructor(
    private canvas: HTMLCanvasElement | OffscreenCanvas,
    private readonly clock: Pick<ShowClock, 'seconds'>,
    private readonly timeline: Timeline,
    private readonly random: Random,
    private readonly tuner: Tuner,
    /** Defeito que deixaria a tela preta: quem chama mostra o motivo. */
    private readonly onFailure: (reason: string) => void,
    private readonly film?: Film,
  ) {
    this.reducedMotion = film
      ? { matches: film.calm }
      : matchMedia('(prefers-reduced-motion: reduce)');
    const preset = tuner.current();
    this.graphics = renderingOf(preset.quality, preset.definition, preset.scale, preset.effects);
    this.antialias = this.graphics.antialias;
    this.renderer = this.createRenderer();
    this.addLights();

    const { width, height } = film ?? this.screenSize ?? { width: innerWidth, height: innerHeight };
    this.width = width;
    this.height = height;
    // Cada parte com os próprios sorteios: com semente, o que uma gasta não muda as outras.
    this.ambience = new Ambience(random.fork(2));
    this.scene.add(this.ambience.root);
    this.choreographer = new Choreographer(random.fork(1), timeline, this.width, this.height);
    this.build();
    this.configure(preset);
  }

  private createRenderer(): Renderer {
    const { antialias } = this;
    // Os dois tipos de tela avisam das mesmas falhas.
    const canvas = this.canvas as HTMLCanvasElement;
    const renderer = new Renderer({
      canvas,
      antialias,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor('#000000');
    renderer.setOpaqueSort(nearestFirst);
    renderer.onShaderError = (reason) => this.fail(`Shader: ${reason}`);
    canvas.addEventListener('webglcontextlost', () => {
      // Uma tela que já foi trocada pode parar em paz.
      if (canvas === this.canvas && !this.released) this.fail('A placa de vídeo parou.');
    });
    canvas.addEventListener('webglcontextrestored', () => this.onFailure(''));
    renderer.toneMappingExposure = EXPOSURE;
    return renderer;
  }

  /** Troca a tela por outra, com ou sem antisserrilhado. A dança continua de onde estava. */
  private replaceCanvas(): void {
    const { renderer } = this;
    // Só acontece na página: o filme é sempre em HDR.
    const canvas = this.canvas as HTMLCanvasElement;
    const fresh = canvas.cloneNode() as HTMLCanvasElement;
    this.antialias = this.graphics.antialias;
    this.canvas = fresh;
    renderer.dispose();
    renderer.forceContextLoss();
    this.renderer = this.createRenderer();
    canvas.replaceWith(fresh);
    this.resizeObserver?.disconnect();
    this.resizeObserver?.observe(fresh);
  }

  /** O que o teste da abertura mediu, para o diagnóstico do aparelho. */
  readonly opening: {
    rhythm?: number;
    budget: number;
    tests: { quality: Quality; scale: number; cost?: number; owed?: number }[];
    /** Ensaio longo do benchmark: tempo por quadro no primeiro e no último terço. */
    sustained?: [number, number];
  } = { budget: 0, tests: [] };

  /** Quadros desenhados até agora e tamanho real da imagem, para os ajustes. */
  get reading(): { frames: number; width: number; height: number } {
    const { width, height } = this.canvas;
    return { frames: this.drawn, width, height };
  }

  /** Quem recebe os tempos de cada quadro e de cada etapa dele, ou ninguém. */
  watch(probe?: FrameProbe): void {
    this.probe = probe;
    this.renderer.onPass = probe?.enter;
  }

  get context(): WebGL2RenderingContext {
    return this.renderer.getContext();
  }

  /** Memória de vídeo que o show ocupa agora, em bytes, pelas contas do motor. */
  get videoMemory(): Record<'targets' | 'shadows' | 'textures' | 'meshes', number> {
    return this.renderer.memory();
  }

  /** Põe na placa de vídeo, de uma vez, as texturas e o elenco do instante atual. */
  async settle(): Promise<void> {
    await this.surfaces;
    if (surfaceUniforms.uSurfaces.value) surfaceUniforms.uSurfaceFade.value = 1;
    this.finishStage();
  }

  /** Monta já quem está em cena e quem espera a vez. */
  private finishStage(): void {
    const { cast } = this;
    cast.length = 0;
    this.choreographer.collectWaiting(cast);
    for (const look of this.models.keys()) cast.push(look.species);
    this.finishCast(cast);
  }

  /**
   * Um passo do roteiro de medição, no instante do relógio. Sem `now`, só a dança anda: nada é
   * desenhado, e as malhas são montadas na hora, para o passo não depender dos ajudantes.
   */
  step(now?: number): void {
    const { info } = this.renderer;
    info.calls = info.triangles = 0;
    if (now === undefined) {
      this.finishStage();
      this.draw(false);
      return;
    }
    this.probe?.begin(now);
    this.draw();
    this.prepareCast();
    this.prepareSpares();
    this.probe?.end(info.calls, info.triangles, this.posed);
    this.posed = 0;
  }

  /** A imagem atual, para comparar duas versões do mesmo instante. */
  snapshot(): Promise<Blob | null> {
    this.draw();
    const canvas = this.canvas as HTMLCanvasElement;
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  private fail(reason: string): void {
    console.error('Falha ao desenhar a cena.', reason);
    this.onFailure(reason.slice(0, 300));
  }

  /** Quanto o palco se mexe agora, de 0 a 1. A música acompanha. */
  get movement(): number {
    return this.choreographer.movement;
  }

  /** Aplica os ajustes sem interromper a dança. */
  configure({ quality, definition, density, objects, scale, effects }: Preset): void {
    this.ambience.density = objects;
    this.choreographer.density = density;
    this.choreographer.gapless = !objects;
    const graphics = renderingOf(quality, definition, scale, effects);
    this.casting = { density, objects, floor: graphics.floor };
    this.choreographer.allowFloor(graphics.floor, this.timeline.beatAt(this.clock.seconds));
    const looks = (rendering: Rendering) => JSON.stringify({ ...rendering, scale: 0 });
    const sameLevel = looks(graphics) === looks(this.graphics);
    if (sameLevel && graphics.scale === this.graphics.scale) return;
    this.graphics = graphics;
    this.pace.reset();
    if (!sameLevel) this.build();
    this.applySize();
  }

  /**
   * Monta a abertura e testa o aparelho com o show de verdade, no momento mais pesado e do
   * tamanho da tela cheia. Termina com os ajustes automáticos escolhidos.
   */
  async load(report: Report): Promise<void> {
    const start = performance.now();
    const screenPixels = screen.width * screen.height;
    // O roteiro de medição já tem o tamanho que pediu.
    this.enlargement = this.film
      ? 1
      : Math.max(1, Math.sqrt(screenPixels / (this.width * this.height)));
    this.configure(this.tuner.current());
    this.applySize();
    this.choreographer.restart(true);
    await this.assemble(this.choreographer.opening, (done, name) =>
      report(0.35 + 0.35 * done, `Montando os personagens: ${name}`),
    );

    let fits = false;
    const test = async (step: number) => {
      const { quality, scale } = this.tuner.current();
      report(
        0.7 + 0.2 * (1 - 0.7 ** step),
        `Testando o aparelho: gráficos ${QUALITY_NAMES[quality]}`,
      );
      const times: number[] = [];
      const cost = await this.rehearse(REHEARSAL.frames, times);
      this.opening.tests.push({
        quality,
        scale,
        cost,
        owed: cost === undefined ? undefined : this.owed,
      });
      // Cabe quem fica no limite na média e também quase não perde a batida da tela.
      fits = cost !== undefined && openingFits(settledOf(times, REHEARSAL.warmup), rhythm);
      return cost;
    };
    // Quem manda é o ritmo da tela: na bateria, o navegador pode limitar a 30 quadros.
    // No roteiro de medição com o nível fixo, não há o que testar.
    const rhythm = this.tuner.fixed ? undefined : await this.rhythm();
    const budget = openingBudget(rhythm);
    this.opening.rhythm = rhythm;
    // O show também precisa saber a batida da tela, para notar atraso em tela rápida.
    this.pace.screen = rhythm;
    this.opening.budget = budget;
    // O prazo da subida conta daqui: aparelho que demorou a montar o elenco também é testado.
    const testing = performance.now();
    let step = 1;
    // Sem ritmo medido, mas com quadros chegando, o teste vale com o limite de 60 Hz: sem isto, um
    // aparelho lento ficava com o palpite inicial, sem teste nenhum.
    this.hopeless = budget * REHEARSAL.far;
    let cost = this.testable ? await test(step) : undefined;
    // Coube: tenta o nível de cima inteiro, até não caber ou acabar o prazo.
    while (cost !== undefined && fits) {
      this.tuner.approve();
      if (performance.now() - testing > REHEARSAL.climbFor || !this.tuner.leap()) break;
      cost = await test(++step);
    }
    // Não coube: cede um efeito por vez, até caber ou voltar ao que já tinha cabido.
    while (cost !== undefined && !fits && this.tuner.lower(cost)) {
      if (this.tuner.approved) break;
      cost = await test(++step);
    }
    // Um teste sem medição (a tela parou por mais de um segundo no meio dele) não aprova nada:
    // fica o último nível que coube, e não o que ninguém viu rodar.
    if (cost === undefined && this.testable) this.tuner.retreat();
    this.tuner.settle(cost ?? 0);
    this.configure(this.tuner.current());
    const sustained = this.film?.sustained;
    if (sustained && rhythm !== undefined) {
      report(0.95, 'Testando o aparelho: ensaio longo');
      const times: number[] = [];
      await this.rehearse(sustained, times);
      // Os primeiros quadros ainda esperam a placa acelerar, como no teste curto.
      const settled = times.slice(REHEARSAL.ignored);
      const third = Math.floor(settled.length / 3);
      const mean = (part: number[]) => part.reduce((sum, time) => sum + time, 0) / part.length;
      if (third) {
        this.opening.sustained = [mean(settled.slice(0, third)), mean(settled.slice(-third))];
      }
    }

    this.enlargement = 1;
    this.stage.rehearsing = false;
    // Com semente, o show não pode depender de quantos testes o aparelho precisou: o elenco e
    // as danças recomeçam do zero, com os sorteios deles intactos.
    if (this.random.repeatable) {
      const { timeline, width, height } = this;
      this.choreographer = castShow(this.random, timeline, width, height, this.casting);
    } else this.choreographer.restart();
    this.applySize();
    await this.assemble(
      [...this.choreographer.opening, ...this.choreographer.waiting],
      (done, name) => report(0.9 + 0.1 * done, `Chamando o resto do elenco: ${name}`),
      start + PATIENCE_MILLISECONDS,
    );
    report(1, 'Preparando os objetos');
    await this.prepareObjects();
    await this.warmUp();
    // O primeiro quadro já sai pronto, atrás da tela de carregamento.
    this.draw();
    this.pace.reset();
  }

  /** Monta todos os objetos do cenário e manda para a placa, para nenhum estrear no show. */
  private async prepareObjects(): Promise<void> {
    let since = performance.now();
    for (let shape = this.ambience.prepare(); shape; shape = this.ambience.prepare()) {
      this.renderer.prepareGeometry(shape);
      if (performance.now() - since < ASSEMBLY_MILLISECONDS) continue;
      await breathe();
      since = performance.now();
    }
  }

  /**
   * Ensaia dezenas de trocas de cena com um elenco de mentira, atrás da tela de carregamento.
   * O navegador só otimiza o código depois de rodá-lo: sem isto, as primeiras trocas de cena
   * do show de verdade engasgam, principalmente no celular.
   */
  private async warmUp(): Promise<void> {
    prepareFigures(this.width, this.height);
    await breathe();
    const random = Random.seeded(1);
    // Roteiro próprio: o do show não pode ser gasto nem adiantado pelo ensaio.
    const timeline = new Timeline(random, { styles: [] });
    const rehearsal = new Choreographer(random, timeline, this.width, this.height);
    rehearsal.density = this.choreographer.density;
    rehearsal.restart();
    for (let beat = 0; beat < WARM_UP.beats; beat += WARM_UP.step) {
      rehearsal.groundAt(beat);
      rehearsal.stageAt(beat);
      if (beat % WARM_UP.breatheEvery === WARM_UP.breatheEvery - WARM_UP.step) await breathe();
    }
  }

  /** Monta as malhas que faltam, sem travar a página. Para no meio se passar do prazo. */
  private async assemble(
    cast: number[],
    onProgress: (done: number, name: string) => void,
    deadline = Infinity,
  ): Promise<void> {
    const missing = [...new Set(cast)].filter((species) => !isReady(species));
    const apart = buildsApart();
    // Os ajudantes já começam com todos: cada um monta um por vez.
    if (apart) missing.forEach(prepareSpecies);
    for (const [index, species] of missing.entries()) {
      if (performance.now() > deadline) return;
      onProgress(index / missing.length, CHARACTERS[species].name);
      await breathe();
      let since = performance.now();
      while (!prepareSpecies(species)) {
        // O ajudante pode ter falhado no meio: aí a página assume, uma etapa por vez.
        if (!buildsApart() && performance.now() - since < ASSEMBLY_MILLISECONDS) continue;
        await breathe();
        since = performance.now();
      }
      this.recast(species);
    }
    while (takeArrival() !== undefined);
  }

  /** Tempo entre quadros que a tela permite, sem desenhar nada. */
  private async rhythm(): Promise<number | undefined> {
    // Aba aberta em segundo plano: o teste espera alguém olhar, em vez de ficar sem resposta.
    if (document.visibilityState === 'hidden') {
      await new Promise((resolve) =>
        document.addEventListener('visibilitychange', resolve, { once: true }),
      );
    }
    this.testable = false;
    const times: number[] = [];
    const start = performance.now();
    let last = await nextFrame();
    let beat = Infinity;
    while (last !== undefined) {
      const now = await nextFrame();
      if (now === undefined) return undefined;
      times.push(now - last);
      last = now;
      // O prazo vale mesmo sem todos os quadros: a 200 ms cada, esperar os catorze passaria dele.
      const late = performance.now() - start > REHEARSAL.settle;
      if (times.length < REHEARSAL.idle && !late) continue;
      // A batida é o intervalo curto que se repete: atraso só alonga, nunca encurta. Por isso
      // vale um dos menores entre os últimos, e não a média.
      const recent = times.slice(REHEARSAL.ignored - REHEARSAL.idle).sort((a, b) => a - b);
      beat = recent[recent.length >> 2];
      if (beat <= REHEARSAL.slowest || late) break;
    }
    if (last === undefined) return undefined;
    this.testable = beat <= REHEARSAL.covered;
    return beat > REHEARSAL.slowest ? undefined : beat;
  }

  /**
   * Tempo entre quadros com os ajustes atuais, em milissegundos, medido como no show: um
   * desenho por quadro da tela. Cronometrar a placa de vídeo à força engana, principalmente no
   * celular, onde ela trabalha por blocos. `undefined` se a aba está escondida.
   */
  /** A memória de vídeo já foi devolvida de propósito. */
  private released = false;
  /** Quanto a placa ainda devia no fim do último ensaio, em milissegundos. */
  private owed = 0;
  /** Os quadros chegam: dá para testar, mesmo sem ritmo limpo. */
  private testable = false;
  /** Tempo de quadro, em milissegundos, acima do qual um teste curto já está perdido. */
  private hopeless = Infinity;

  private async rehearse(
    frames = REHEARSAL.frames,
    times: number[] = [],
  ): Promise<number | undefined> {
    await breathe();
    const { density } = this.choreographer;
    this.configure(this.tuner.current());
    // A mesma dança em todos os testes, para o sorteio não parecer ganho ou perda.
    if (this.choreographer.density !== density) this.choreographer.restart(true);
    await this.assemble(this.choreographer.opening, () => undefined);
    this.stage.rehearsing = true;
    // Os primeiros compilam os materiais e não contam. Em placa fraca a compilação fica devendo
    // por centenas de milissegundos: espera a placa terminar, para a dívida não cair na conta
    // do teste e fazer um nível que cabe parecer lento.
    this.draw();
    this.draw();
    this.renderer.drain();
    const start = await nextFrame(REHEARSAL.hitch);
    let last = start;
    while (last !== undefined && start !== undefined) {
      const enough =
        times.length >= frames ||
        (frames === REHEARSAL.frames &&
          times.length >= REHEARSAL.warmup + REHEARSAL.least &&
          last - start > REHEARSAL.milliseconds);
      const lost =
        frames === REHEARSAL.frames &&
        times.length >= REHEARSAL.hopeless &&
        times.slice(-REHEARSAL.hopelessTail).every((time) => time > this.hopeless);
      if (enough || lost) {
        // A página pode ter seguido no ritmo da tela com a placa atrasada: o que ela ainda
        // deve entra na conta, repartido entre os quadros do teste.
        this.draw();
        this.owed = this.renderer.drain();
        const share = this.owed / (times.length + 1);
        for (let index = 0; index < times.length; index++) times[index] += share;
        // O custo do teste perdido é o dos quadros que o encerraram: os rápidos do começo
        // baixariam a média e poderiam segurar o aparelho em um nível lento.
        return typicalOf(times, lost ? times.length - REHEARSAL.hopelessTail : REHEARSAL.warmup);
      }
      this.draw();
      const now = await nextFrame(
        times.length < REHEARSAL.hitchFrames ? REHEARSAL.hitch : REHEARSAL.patience,
      );
      if (now === undefined) return undefined;
      times.push(now - last);
      last = now;
    }
    return undefined;
  }

  /**
   * Com um vídeo sendo gravado, a placa trabalha para dois: um atraso não diz nada sobre o
   * aparelho, e o automático não deve ceder por causa dele.
   */
  set shared(sharing: boolean) {
    if (sharing === this.sharing) return;
    this.sharing = sharing;
    this.pace.reset();
  }

  /** Abre a filmagem, com o elenco e as texturas já prontos. */
  async openFilm(): Promise<void> {
    await this.surfaces;
    surfaceUniforms.uSurfaceFade.value = 1;
    this.choreographer.restart();
    this.applySize();
    this.finishCast(this.choreographer.opening);
  }

  /** Um quadro do filme, no instante do relógio. Demora o que for preciso. */
  shoot(brightness: number): void {
    const cast = [
      ...this.choreographer.waiting,
      ...[...this.models.keys()].map((look) => look.species),
    ];
    this.finishCast(cast);
    trimSpecies(new Set(cast));
    this.renderer.toneMappingExposure = EXPOSURE * brightness;
    this.draw();
  }

  private finishCast(cast: number[]): void {
    for (const species of new Set(cast)) {
      if (isReady(species)) continue;
      finishSpecies(species);
      this.recast(species);
    }
  }

  start(): void {
    // O roteiro de medição tem tamanho fixo e anda no próprio passo.
    if (this.film) return;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas as HTMLCanvasElement);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.resizeObserver?.disconnect();
    cancelAnimationFrame(this.frame);
    this.clearModels();
    clearSpecies();
    clearSurfaces();
    this.pipeline.dispose();
    this.stage.dispose();
    this.floor.dispose();
    this.flatLights?.dispose();
    this.renderer.dispose();
  }

  /** Para o show e devolve a memória de vídeo na hora, sem esperar o navegador. */
  release(): void {
    // Perder o contexto de propósito não é defeito: o aviso de falha não pode aparecer.
    this.released = true;
    this.stop();
    this.renderer.forceContextLoss();
  }

  private readonly tick = (now: number): void => {
    // Com uma malha montada a cada quadro, o tempo não diz nada.
    const verdict = this.sharing ? undefined : this.pace.record(now, this.pending.length > CROWDED);
    if (this.pace.probing) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    if (this.pace.held) {
      this.pace.held = false;
      this.tuner.steady();
    }
    if (verdict === 'slow' && this.tuner.lower(this.pace.typical)) {
      this.configure(this.tuner.current());
    }
    try {
      // Monta aos poucos quem vai entrar, para nenhuma estreia travar o show, e depois refaz
      // quem está em cena com o detalhe de antes. Conta no tempo medido: é trabalho do quadro.
      this.step(now);
    } catch (error) {
      // Sem isto, o show pararia em uma tela preta sem explicação.
      this.fail(error instanceof Error ? error.message : String(error));
      return;
    }
    this.frame = requestAnimationFrame(this.tick);
  };

  private readonly cast: number[] = [];
  private readonly castSet = new Set<number>();

  private prepareCast(): void {
    const { cast, pending } = this;
    cast.length = 0;
    pending.length = 0;
    this.choreographer.collectWaiting(cast);
    for (let index = 0; index < cast.length; index++) {
      if (!isBuilt(cast[index])) pending.push(cast[index]);
    }
    for (const look of this.models.keys()) cast.push(look.species);
    if (buildsApart()) {
      // Montadas fora da página: aqui só se pede o que falta e se recebe o que chegou.
      for (let arrived = takeArrival(); arrived !== undefined; arrived = takeArrival())
        this.recast(arrived);
      let missing = false;
      for (let index = 0; index < cast.length; index++) {
        if (!prepareSpecies(cast[index])) missing = true;
      }
      if (missing) return;
    }
    let next = pending.length ? pending[0] : undefined;
    for (let index = 0; next === undefined && index < cast.length; index++) {
      if (!isReady(cast[index])) next = cast[index];
    }
    if (next !== undefined) {
      if (pending.length || this.drawn % REFRESH_EVERY_FRAMES === 0) {
        if (prepareSpecies(next)) this.recast(next);
      }
      return;
    }
    // O elenco só muda de vez em quando: a limpeza só roda quando ele muda.
    let changed = cast.length !== this.castSet.size;
    for (let index = 0; !changed && index < cast.length; index++) {
      changed = !this.castSet.has(cast[index]);
    }
    if (!changed) return;
    this.castSet.clear();
    for (let index = 0; index < cast.length; index++) this.castSet.add(cast[index]);
    trimSpecies(this.castSet);
  }

  /** Luz de estúdio: principal quente, contraluz fria e reflexos suaves do ambiente. */
  private addLights(): void {
    this.rim.position.set(1, 0.3, -0.8);
    this.key.shadow.radius = 4;
    this.key.shadow.bias = -0.0008;
    this.key.shadow.normalBias = 2;
    this.scene.add(this.key, this.key.target, this.rim, this.sky);
  }

  /** Monta o que depende do nível dos gráficos. Quem está em cena é refeito na hora. */
  private build(): void {
    const { graphics } = this;
    this.clearModels();
    restartSpecies();
    clearAccessories();
    setDetail(graphics.detail);
    setOcclusion(graphics.occlusion);
    prepareAccessories();
    this.pipeline?.dispose();
    this.stage?.dispose();
    this.floor?.dispose();
    this.floor = new StageFloor(
      this.scene,
      graphics.economy || graphics.simple,
      graphics.contact,
      graphics.hdr && graphics.reflections > 0,
      graphics.simple,
    );
    this.floor.hidden = !!this.film?.bare;
    // Em HDR, quem suaviza as bordas é a própria cena, e a tela não importa.
    if (!graphics.hdr && graphics.antialias !== this.antialias) this.replaceCanvas();
    this.flatLights?.dispose();
    this.flatLights = graphics.economy
      ? new FlatLights(this.scene, graphics.spotlights, graphics.bloom)
      : undefined;
    // A gravação de vídeo não encolhe nada: quem poupa memória é só a página.
    const memory = this.film && !this.film.live ? undefined : DEVICE_MEMORY;
    this.cartoon = graphics.economy
      ? new Cartoon(this.renderer, this.scene, graphics, memory)
      : undefined;
    this.ambience.build(graphics, this.cartoon?.ink);
    if (graphics.textures) {
      // Sem os mapas o show continua, só com menos detalhe.
      this.surfaces = loadSurfaces(this.renderer).catch((error) =>
        console.warn('Sem mapas de textura.', error),
      );
    } else clearSurfaces();

    this.renderer.shadowMap.enabled = graphics.shadowSize > 0;
    this.key.castShadow = graphics.shadowSize > 0;
    this.key.shadow.mapSize.setScalar(graphics.shadowSize || 1);
    this.key.shadow.map?.dispose();
    this.key.shadow.map = null;
    this.stage = new StageLights(
      this.scene,
      this.random.fork(3),
      // No desenho em 2D, os holofotes são fachos chapados.
      graphics.economy ? 0 : graphics.spotlights,
      graphics,
    );
    this.pipeline = new Pipeline(
      this.renderer,
      this.scene,
      this.camera,
      this.stage,
      this.mirror,
      [this.stage.back, this.stage.lens, this.ambience.root, this.floor.root],
      graphics,
      { pixelRatio: this.pixelRatio, thorough: !!this.film && !this.film.live },
    );
  }

  /** As malhas da espécie foram trocadas: quem a usa é refeito no próximo quadro. */
  private recast(species: number): void {
    for (const [look, model] of this.models) {
      if (look.species === species) this.dismiss(look, model);
    }
    for (const [look, model] of this.spares) {
      if (look.species === species) this.discard(look, model);
    }
  }

  private discard(look: Look, model: CharacterModel): void {
    model.dispose();
    this.spares.delete(look);
  }

  /**
   * Monta, um por quadro, quem espera fora da tela, e já manda as malhas dele para a placa de
   * vídeo. Quem não vai mais entrar é solto.
   */
  private prepareSpares(): void {
    const { spares, waitingLooks } = this;
    waitingLooks.length = 0;
    this.choreographer.collectWaitingLooks(waitingLooks);
    if (spares.size) {
      for (const [look, model] of spares) {
        if (!waitingLooks.includes(look)) this.discard(look, model);
      }
    }
    for (let index = 0; index < waitingLooks.length && spares.size < SPARE_MODELS; index++) {
      const look = waitingLooks[index];
      if (spares.has(look) || this.models.has(look) || !isReady(look.species)) continue;
      const model = new CharacterModel(look, this.graphics);
      spares.set(look, model);
      // No desenho em 2D, a folha dele é desenhada na estreia, que já é aos poucos.
      if (!this.cartoon) this.renderer.prepare(model.root);
      return;
    }
  }

  private clearModels(): void {
    for (const [look, model] of this.spares) this.discard(look, model);
    for (const [look, model] of this.models) this.dismiss(look, model);
    this.cartoon?.dispose();
    this.cartoon = undefined;
  }

  private dismiss(look: Look, model: CharacterModel): void {
    this.cartoon?.remove(model);
    model.dispose();
    this.models.delete(look);
  }

  private get pixelRatio(): number {
    return this.film ? this.film.pixelRatio : devicePixelRatio || 1;
  }

  /** Tamanho na página; ausente enquanto ela não aparece. */
  private get screenSize(): { width: number; height: number } | undefined {
    const { clientWidth: width, clientHeight: height } = this.canvas as HTMLCanvasElement;
    return width && height ? { width, height } : undefined;
  }

  private resize(): void {
    const { screenSize } = this;
    if (!screenSize) return;
    const { width, height } = screenSize;
    this.width = width;
    this.height = height;
    this.applySize();
    this.choreographer.resize(width, height, this.timeline.beatAt(this.clock.seconds));
    this.draw();
  }

  private applySize(): void {
    const { width, height, camera, renderer, key } = this;
    const ratio = Math.min(
      Math.min(this.pixelRatio, MAX_PIXEL_RATIO) * this.enlargement,
      Math.sqrt(MAX_PIXELS / (width * height)),
    );
    // Com a cena em imagem própria, quem encolhe é ela: a tela fica inteira, e o grão, fino.
    const { buffered } = this.pipeline;
    // No pixelado, cada bloco ocupa um quadrado inteiro de pontos da tela, e quem amplia é a
    // página, sem borrar. A conta usa os pontos de verdade do aparelho, sem os tetos acima: com
    // eles, num celular de densidade 3 os blocos sairiam de tamanhos alternados.
    const device = this.pixelRatio * this.enlargement;
    const blocks = this.graphics.pixelated ? pixelBlocks(Math.min(width, height) * device) : 1;
    renderer.setPixelRatio(
      buffered ? ratio : blocks > 1 ? device / blocks : ratio * this.graphics.scale,
    );
    renderer.setSize(width, height);
    const { style } = this.canvas as Partial<HTMLCanvasElement>;
    if (style) style.imageRendering = blocks > 1 ? 'pixelated' : '';

    const distance = height / 2 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
    camera.aspect = width / height;
    camera.position.z = distance;
    camera.near = distance * 0.3;
    camera.far = distance * 2;
    camera.updateProjectionMatrix();

    const unit = Math.min(width, height);
    key.position.set(-0.36, 0.6, 0.72).multiplyScalar(unit * 2.5);
    Object.assign(key.shadow.camera, {
      left: -width * 0.58,
      right: width * 0.58,
      top: height * 0.75,
      bottom: -height * 0.75,
      near: unit * 0.2,
      far: unit * 2.5 + Math.max(width, height) * 1.2,
    });
    key.shadow.camera.updateProjectionMatrix();
    const pixels = this.pipeline.resize(height, this.graphics.scale);
    this.floor.resize(width, height, pixels);
    this.stage.floorHeight = height / 2 - floorAt(width, height, 0.3);
    this.stage.resize(height, pixels);
  }

  /** Luz geral mais baixa com holofote aceso, e reflexos que passeiam devagar. */
  private updateLights(seconds: number, beat: number): void {
    const { stage, scene } = this;
    const { uSurfaces, uSurfaceFade } = surfaceUniforms;
    // Aparecem aos poucos, sem troca visível.
    if (uSurfaces.value) uSurfaceFade.value = Math.min(1, uSurfaceFade.value + 0.01);
    const calm = this.reducedMotion.matches;
    const cue = this.lightCue;
    cue.share = stage.rehearsing ? 1 : this.backdrop.lights;
    cue.plan = this.direction.plan;
    cue.beat = calm ? 0 : beat;
    cue.accent = calm ? 0 : this.accentAt(beat);
    stage.update(seconds, this.width, this.height, calm, cue);
    const bottom = stage.floorHeight * this.ground - this.height * 0.54 * (1 - this.ground);
    this.flatLights?.update(seconds, this.width, this.height, bottom, cue);
    this.key.intensity = HOUSE.key * stage.houseLight;
    this.rim.intensity = HOUSE.rim * stage.houseLight;
    this.sky.intensity = HOUSE.sky * stage.houseLight;
    const studio = this.graphics.textures ? CINEMATIC_ENVIRONMENT : HOUSE.environment;
    scene.environmentIntensity = studio * stage.houseLight;
    scene.environmentRotation.y = seconds * 0.06;
  }

  /** Sem `shown`, a dança, as luzes e os objetos andam, e nada vai para a tela. */
  private draw(shown = true): void {
    const seconds = this.clock.seconds;
    const beat = this.timeline.beatAt(seconds);
    this.updateBackdrop(seconds, beat);

    // No teste do aparelho o relógio está parado, e o chão ainda nem teria aparecido: ele é
    // medido inteiro, com o reflexo, que é o momento mais pesado.
    this.ground =
      this.stage.rehearsing && this.graphics.floor ? 1 : this.choreographer.groundAt(beat);
    // Quem está mais perto da beira do palco passa na frente.
    const performers = this.choreographer.stageAt(beat);
    // Ordena no lugar: são poucos, e a ordenação pronta copia a lista.
    for (let index = 1; index < performers.length; index++) {
      const performer = performers[index];
      let at = index;
      for (; at > 0 && performers[at - 1].depth < performer.depth; at--) {
        performers[at] = performers[at - 1];
      }
      performers[at] = performer;
    }
    const turn = ++this.turn;
    for (let order = 0; order < performers.length; order++) {
      this.place(performers[order], order, seconds, beat).seenAt = turn;
    }
    // Só procura quem saiu quando alguém saiu.
    if (this.models.size > performers.length) this.dismissGone(turn);
    this.stage.ground = this.ground;
    // Um holofote só para quem tem o destaque; sem ninguém, ele volta ao desenho da dança.
    const cue = this.lightCue;
    cue.follow = 0;
    for (let index = 0; index < performers.length; index++) {
      const performer = performers[index];
      if (!performer.featured) continue;
      cue.focus = (performer.x + performer.pose.dx) / this.width;
      cue.follow = this.reducedMotion.matches ? 0 : this.ground;
    }
    this.updateLights(seconds, beat);
    this.updateFloor(seconds, beat, performers);
    if (!shown) return;
    if (this.cartoon) {
      const before = this.cartoon.drawn;
      this.cartoon.draw();
      this.posed += this.cartoon.drawn - before;
    }
    const load = this.film?.load ?? 1;
    for (let pass = 0; pass < load; pass++) this.pipeline.render(seconds);
    this.drawn++;
  }

  private dismissGone(turn: number): void {
    for (const [look, model] of [...this.models]) {
      if (model.seenAt !== turn) this.dismiss(look, model);
    }
  }

  /** O tempo forte que se ouve, de 0 a 1: é o do bumbo e da caixa desta música. */
  private accentAt(beat: number): number {
    return accentAt(this.timeline.sceneAt(beat), this.timeline.actAt(beat), beat);
  }

  /** Piso, com a luz um pouco mais forte no tempo forte: nunca pisca. */
  private updateFloor(seconds: number, beat: number, performers: Performer[]): void {
    const { width, height, floor, stage } = this;
    const accent = this.accentAt(beat);
    const { feet, floorLight } = this;
    feet.length = Math.min(performers.length, this.footings.length);
    for (let index = 0; index < feet.length; index++) {
      const { x, y, size, pose, look, featured } = performers[index];
      const foot = (feet[index] = this.footings[index]);
      foot.hue = look.hue;
      foot.featured = featured;
      foot.x = x + pose.dx - width / 2;
      foot.y = height / 2 - (y + size / 2);
      foot.size = size;
      foot.lift = Math.max(0, -pose.dy);
    }
    const { glow, pools, discs, marks } = this.backdrop;
    // Com os holofotes desligados nos ajustes, só a luz do próprio piso mostra onde se dança.
    const least = this.graphics.spotlights ? 0 : 0.35;
    floorLight.glow = stage.rehearsing ? 1 : Math.max(least, glow);
    floorLight.pools = stage.rehearsing ? 1 : pools;
    floorLight.discs = stage.rehearsing ? 1 : discs;
    floorLight.marks = stage.rehearsing ? 1 : marks;
    floor.update(seconds, this.ground, accent, stage.pools, feet, floorLight);
  }

  /** Um foco de cada vez: na dança, o fundo se esvazia; na parte calma, os objetos passeiam. */
  private updateBackdrop(seconds: number, beat: number): void {
    const { backdrop, ambience, stage } = this;
    const act = this.timeline.actAt(beat);
    const { level: target } = act;
    // A direção só muda quando a parte da música muda.
    if (act !== this.directed) {
      this.directed = act;
      this.direction = directionOf(this.timeline.sceneAt(beat), act);
    }
    const elapsed = Math.min(LONGEST_FRAME_SECONDS, Math.max(0, seconds - backdrop.at));
    backdrop.at = seconds;
    if (Number.isNaN(backdrop.level)) {
      const { objects, lights, floor } = this.direction;
      Object.assign(backdrop, { level: target, objects, lights, ...floor });
    }
    const refocus = 1 - Math.exp(-elapsed / REFOCUS_SECONDS);
    // No refrão, uma chuva curta de confete, que logo deixa o palco limpo.
    // E, quando alguém tem o destaque, o fundo se esvazia: os olhos vão para ele.
    const objects =
      Math.max(this.direction.objects, burstAt(this.direction, act, beat)) *
      (1 - Math.max(SOLO_CLEARING * this.lightCue.follow, FLOOR_CLEARING * this.ground));
    backdrop.objects += (objects - backdrop.objects) * refocus;
    backdrop.discs += (this.direction.floor.discs - backdrop.discs) * refocus;
    backdrop.marks += (marksAt(this.direction, act, beat) - backdrop.marks) * refocus;
    backdrop.lights += (this.direction.lights - backdrop.lights) * refocus;
    backdrop.glow += (this.direction.floor.glow - backdrop.glow) * refocus;
    backdrop.pools += (this.direction.floor.pools - backdrop.pools) * refocus;
    backdrop.level += (target - backdrop.level) * (1 - Math.exp(-elapsed / BACKDROP.seconds));
    const [slow, fast] = BACKDROP.pace;
    backdrop.seconds += elapsed * (slow + (fast - slow) * backdrop.level);
    ambience.flow = stage.rehearsing ? 1 : backdrop.objects;
    const { musicCue } = this;
    musicCue.beat = beat;
    musicCue.accent = this.accentAt(beat);
    musicCue.part = act.startBeat;
    ambience.update(
      backdrop.seconds,
      this.width,
      this.height,
      this.reducedMotion.matches,
      musicCue,
    );
  }

  private place(
    performer: Performer,
    order: number,
    seconds: number,
    beat: number,
  ): CharacterModel {
    const { look, pose, size } = performer;
    let model = this.models.get(look);
    if (!model) {
      model = this.spares.get(look);
      if (model) this.spares.delete(look);
      else model = new CharacterModel(look, this.graphics);
      this.models.set(look, model);
      // No desenho em 2D, quem entra em cena é o recorte dele.
      if (!this.cartoon) this.scene.add(model.root);
    }
    // Com "reduzir movimento" ligado no aparelho: sem girar e quase sem sair do lugar.
    const calm = this.reducedMotion.matches;
    const reach = calm ? 0.12 : 1;
    const unit = size / 200;
    const time = seconds + look.timeOffset;

    const { root, pivot } = model;
    root.renderOrder = order;
    model.foot = this.height / 2 - (performer.y + size / 2);
    // Balanço leve o tempo todo, para o volume aparecer mesmo com o personagem parado.
    let turnX = 0.09 * Math.sin(time * 0.6);
    let turnY = performer.yaw + 0.24 * Math.sin(time * 0.45) * (1 - 0.6 * this.ground);
    let turnZ = 0;
    if (!calm) {
      turnX += pose.tiltX;
      turnY += pose.tiltY;
      turnZ -= pose.angle;
      if (performer.axis === 'x') turnX += pose.turn;
      else if (performer.axis === 'y') turnY += pose.turn;
      else turnZ -= pose.turn;
    }
    pivot.rotation.set(turnX, turnY, turnZ);
    model.perform(beat, calm);
    root.position.set(
      performer.x + pose.dx * reach - this.width / 2,
      this.height / 2 - (performer.y + pose.dy * reach + size / 2) - model.gap * unit * this.ground,
      0,
    );
    // Metal não amassa; gelatina amassa mais que a coreografia pede.
    const give = model.squash;
    this.squash.set(1 + (pose.scaleX - 1) * give, 1 + (pose.scaleY - 1) * give);
    const expression = this.expressionOf(performer, time);
    if (this.cartoon) {
      const { stance } = this;
      stance.floor = this.height / 2 - (performer.y + size / 2);
      stance.ground = this.ground;
      stance.beat = calm ? 0 : beat;
      stance.trick = model.performed;
      stance.arms = performer.arms;
      stance.expression = expression;
      this.cartoon.place(model, order, unit, this.squash, stance);
      return model;
    }
    root.scale.set(this.squash.x, this.squash.y, this.squash.x).multiplyScalar(unit);
    model.move(seconds, beat, this.choreographer.movement, unit, calm, performer.arms);
    model.express(expression);
    return model;
  }

  private expressionOf(performer: Performer, time: number): Expression {
    // Olhos sorrindo no fim de cada passo, como quem gostou.
    if (performer.progress > 0.86) return 'joy';
    const blink = time % BLINK_EVERY_SECONDS;
    if (blink >= BLINK_SECONDS) return 'open';
    return Math.abs(blink / BLINK_SECONDS - 0.5) < 0.25 ? 'closed' : 'half';
  }
}
