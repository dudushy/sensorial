import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  DialogService,
  DrawerService,
  IconButtonComponent,
  IconComponent,
  ShyOverlayRef,
} from '@shyland-dev/ui';
import { finishBoot, reportBoot } from '../boot';
import {
  DIAGNOSIS_STEPS,
  HIDDEN_MARK,
  PROGRESS_KEY,
  failureLine,
  lineOf,
  StepMemory,
  nameOf,
  nextOf,
  parseDiagnosis,
  resumeOf,
  trialOf,
} from './diagnosis/diagnosis';
import { DiagnosisPanel } from './diagnosis/diagnosis-panel';
import { MusicPlayer } from './music/music-player';
import { limitHelpers } from './scene/character-model';
import { FrameProbe } from './scene/probe';
import { QUALITY_NAMES, SceneRenderer, Tuner } from './scene/scene-renderer';
import { TRIAL_STEP, parseTrial, planTakes, runTrial, scoreOf } from './scene/trial';
import { StillVideo } from './screen/still-video';
import { Preset, renderingOf } from './settings/graphics';
import { BABY, Settings } from './settings/settings';
import { PanelData, SettingsPanel } from './settings/settings-panel';
import { Random } from './show/random';
import { ShowClock } from './show/timeline';
import { VideoExport } from './video/video-export';
import { VideoStudio } from './video/video-studio';

const HIDE_CONTROLS_AFTER_MILLISECONDS = 4000;
/**
 * `?medir=20&espera=5` mede por 20 segundos o show que estiver na tela. Com `&semente=7`, o show
 * vira um roteiro fixo, igual em toda rodada (`trial.ts`), e a medição é dos trechos pesados dele.
 */
const query = new URLSearchParams(location.search);
const MEASURE = {
  seconds: Number(query.get('medir')) || 0,
  settle: Number(query.get('espera') ?? 8),
};
/** `?benchmark` mede o aparelho em etapas e termina em um texto para copiar (`diagnosis.ts`). */
const DIAGNOSIS = parseDiagnosis(query, location.hash);
/**
 * `?benchmark&carga=6` desenha cada quadro seis vezes: simula uma placa fraca em uma forte, para
 * ver o automático ceder sem ter o aparelho na mão. O texto sai marcado, para não se confundir
 * com uma medição de verdade.
 */
const SIMULATED_LOAD = Math.max(1, Math.round(Number(query.get('carga')) || 1));
const TRIAL =
  DIAGNOSIS?.stage === 'run' ? { ...trialOf(DIAGNOSIS), load: SIMULATED_LOAD } : parseTrial(query);
/** O que a tela de carregamento e o aviso dizem enquanto uma etapa do benchmark roda. */
const STEP_LABEL =
  DIAGNOSIS?.stage === 'run'
    ? `Benchmark: etapa ${DIAGNOSIS.step + 1} de ${DIAGNOSIS_STEPS.length} (${nameOf(DIAGNOSIS)})`
    : '';
/**
 * A janela ficou escondida durante a etapa: o navegador para de desenhar, e o tempo medido não
 * diz nada sobre o aparelho.
 */
/** Tempo para o navegador devolver a memória de vídeo de uma etapa antes de abrir a seguinte. */
const RELEASE_MILLISECONDS = 300;

/** Memória no fim de uma etapa do benchmark, em MB. */
function memoryOf(scene: SceneRenderer): StepMemory {
  const megabyte = 2 ** 20;
  const { targets, shadows, textures, meshes } = scene.videoMemory;
  const video = targets + shadows + textures + meshes;
  const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
    ?.usedJSHeapSize;
  return {
    video: video / megabyte,
    parts: {
      targets: targets / megabyte,
      shadows: shadows / megabyte,
      textures: textures / megabyte,
      meshes: meshes / megabyte,
    },
    heap: heap === undefined ? undefined : heap / megabyte,
  };
}

let hiddenDuringStep = document.hidden;
if (STEP_LABEL) {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenDuringStep = true;
  });
}
/** O carregamento de uma etapa diz também qual é ela: se travar, dá para ver onde parou. */
const reportStep: typeof reportBoot = STEP_LABEL
  ? (fraction, detail) => reportBoot(fraction, `${STEP_LABEL}. ${detail}`)
  : reportBoot;
/** Uma etapa do diagnóstico que não acaba neste tempo é dada como travada. */
const STEP_PATIENCE_MILLISECONDS = 180_000;
/** Quadros do ensaio longo do benchmark: uns dois segundos a 60 por segundo. */
const SUSTAINED_FRAMES = 120;
const seed = TRIAL ? TRIAL.seed : query.has('semente') ? Number(query.get('semente')) : undefined;
/** Onde a medição deixa o resultado, para quem a rodou ler. */
const results = window as unknown as {
  sensorialReport?: unknown;
  sensorialTrial?: {
    held: boolean;
    takes: unknown;
    shot(): Promise<Blob | null>;
    /** Com a imagem parada, anda até um quadro do show mais adiante. */
    seek?(frame: number): Promise<void>;
  };
};

/** Teclas que o navegador não aceita como permissão, ou que só navegam. */
const IGNORED_KEYS = ['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta'];

@Component({
  imports: [DiagnosisPanel, IconButtonComponent, IconComponent],
  selector: 'sf-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.idle]': '!controlsVisible()',
    '(document:pointerup)': 'wake($event)',
    '(document:pointermove)': 'showControls()',
    '(document:keydown)': 'wakeByKey($event)',
    '(document:focusin)': 'showControls()',
    '(document:visibilitychange)': 'syncWithVisibility()',
    '(document:fullscreenchange)': 'syncFullscreen()',
  },
})
export class App {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('scene');
  private readonly still = viewChild<ElementRef<HTMLVideoElement>>('still');
  private readonly settings = inject(Settings);
  protected readonly studio = inject(VideoStudio);
  private readonly drawers = inject(DrawerService);
  private readonly dialogs = inject(DialogService);
  private readonly random = seed === undefined ? new Random() : Random.seeded(seed);
  private readonly clock = new ShowClock();
  /** No roteiro de medição, o modo pode vir do endereço, sem mexer no que está guardado. */
  private readonly baby =
    ((TRIAL?.quality ? TRIAL.mode : undefined) ?? untracked(this.settings.mode)) === 'baby';
  private readonly score = {
    styles: TRIAL?.quality
      ? this.baby
        ? (['calm'] as const)
        : []
      : untracked(this.settings.styles),
  };
  private readonly timeline = scoreOf(this.random, this.score);
  private readonly music = new MusicPlayer(this.clock, this.timeline, this.random.fork(4));
  private scene?: SceneRenderer;
  private hideTimer = 0;
  /** A etapa do diagnóstico já acabou e a página está de saída. */
  private left = false;
  /** A cena da etapa do benchmark, para soltar a memória dela ao sair. */
  private stepScene?: SceneRenderer;
  private recording?: ShyOverlayRef;
  private wakeLock?: WakeLockSentinel;
  private stillVideo?: StillVideo;

  /** O navegador só libera som e tela cheia depois do primeiro toque ou tecla. */
  protected readonly started = signal(false);
  /** O show está montado e no ar. */
  protected readonly loaded = signal(false);
  protected readonly musicOn = signal(false);
  /** Motivo de a cena não abrir, como falta de WebGL 2. */
  protected readonly failure = signal('');
  /** Aviso de que o navegador fechou na última visita e o automático ficou mais leve. */
  protected readonly recovery = computed(() => {
    const { crashed } = this.settings;
    const ceiling = this.settings.ceiling();
    if (!crashed || !ceiling) return '';
    if (this.settings.sparing) {
      return 'O site fechou sozinho da última vez. Agora os desenhos aparecem em quadradinhos, que pesam menos.';
    }
    const fell = `Da última vez o navegador fechou com os gráficos ${QUALITY_NAMES[crashed]}.`;
    return crashed === ceiling
      ? `${fell} Eles já são os mais leves.`
      : `${fell} Agora o automático vai até os gráficos ${QUALITY_NAMES[ceiling]}.`;
  });
  protected readonly controlsVisible = signal(true);
  /** Com os ajustes ou a gravação abertos, os botões não se escondem, e o convite sai da frente. */
  protected readonly panels = signal(0);
  /** O navegador sabe gravar vídeo: em TV e navegador antigo, o botão nem aparece. */
  protected readonly canRecord = signal(false);
  protected readonly fullscreen = signal(false);
  private readonly reading = () => this.scene?.reading;
  private readonly playing = () => {
    const { timeline, clock } = this;
    const { label } = timeline.sceneAt(timeline.beatAt(clock.seconds)).genre;
    return timeline.isChanging(clock.seconds) ? `${label}, terminando para trocar…` : label;
  };
  protected readonly canFullscreen = document.fullscreenEnabled;
  protected readonly diagnosis = DIAGNOSIS;
  /** Na TV, só um vídeo segura o protetor de tela. Fora da medição, para não pesar nela. */
  protected readonly needsVideo = this.settings.tv && !TRIAL && !DIAGNOSIS;
  protected readonly stepLabel = STEP_LABEL;

  constructor() {
    this.clock.pause();
    limitHelpers(this.settings.helpers);
    afterNextRender(() => void this.open());

    effect(() => {
      const preset = this.settings.current();
      this.clock.speed = preset.speed;
      this.music.volume = preset.volume;
      this.scene?.configure(preset);
    });

    let styles = untracked(this.settings.styles);
    effect(() => {
      const wanted = this.settings.styles();
      if (wanted === styles) return;
      styles = wanted;
      this.timeline.tune(styles, this.clock.seconds);
    });

    // Sem show na tela, não há o que manter aceso: um aviso parado marcaria a TV.
    effect(() => {
      if (this.failure()) this.stillVideo?.stop();
    });

    this.studio.framesOnScreen = () => this.scene?.reading.frames;
    effect(() => {
      const busy = this.studio.busy();
      if (this.scene) this.scene.shared = busy;
    });
    void this.studio.formats().then((formats) => this.canRecord.set(formats.length > 0));
    // O vídeo ficou pronto com a janela fechada: mostra onde baixar.
    effect(() => {
      if (this.studio.stage() === 'ready') untracked(() => this.openRecording());
    });

    inject(DestroyRef).onDestroy(() => {
      this.scene?.stop();
      clearTimeout(this.hideTimer);
      void this.music.close();
      void this.wakeLock?.release();
      this.stillVideo?.stop();
    });
  }

  private async open(): Promise<void> {
    this.music.prepare(() => this.setMusic(true));
    // O fim do diagnóstico é uma página de texto: não há show para abrir.
    if (DIAGNOSIS && DIAGNOSIS.stage !== 'run') {
      if (DIAGNOSIS.stage === 'done') forget();
      return finishBoot();
    }
    // A medição anterior fechou o navegador no meio: continua depois da etapa que o derrubou.
    if (this.resume()) return;
    try {
      if (TRIAL) {
        // Uma etapa que trave não pode prender o diagnóstico inteiro.
        if (DIAGNOSIS) {
          setTimeout(() => this.leaveStep('failed', 'tempo esgotado'), STEP_PATIENCE_MILLISECONDS);
          // Ninguém toca na tela durante a medição: sem isto, o celular a apagaria no meio.
          void this.keepScreenOn();
        }
        await this.rehearse();
        finishBoot();
        return;
      }
      // Se o navegador fechar carregando este nível, a próxima visita começa abaixo dele. Vem
      // antes de criar a cena, que já reserva memória de vídeo.
      this.settings.watch();
      const scene = this.createScene();
      await scene.load(reportBoot);
      this.scene = scene;
      // Os ajustes podem ter mudado durante o teste.
      scene.configure(this.settings.current());
      this.loaded.set(true);
      if (!document.hidden) this.clock.resume();
      scene.start();
      this.settings.onScreen();
      if (MEASURE.seconds) this.measure(scene);
      if (this.started()) this.setMusic(true);
      void this.keepScreenOn();
    } catch (error) {
      console.error('Não foi possível desenhar a cena.', error);
      const reason = error instanceof Error ? error.message : String(error);
      this.failure.set(reason);
      this.leaveStep('failed', reason);
    }
    finishBoot();
  }

  /**
   * Guarda no aparelho a etapa que vai rodar. Se já havia uma medição parada no meio, vai para
   * a etapa seguinte à que fechou o navegador e devolve `true`.
   */
  private resume(): boolean {
    if (DIAGNOSIS?.stage !== 'run') return false;
    const { step, lines } = DIAGNOSIS;
    try {
      const fresh = step === 0 && !lines.length;
      const address = resumeOf(
        localStorage.getItem(PROGRESS_KEY),
        Date.now(),
        fresh ? undefined : step,
      );
      if (address) {
        this.left = true;
        reportBoot(0, 'Benchmark: continuando de onde o navegador fechou…');
        location.replace(address);
        return true;
      }
      localStorage.setItem(PROGRESS_KEY, JSON.stringify({ step, lines, at: Date.now() }));
    } catch {
      // Sem armazenamento, a medição roda igual; só não dá para retomar.
    }
    return false;
  }

  /** Fim de uma etapa do diagnóstico: guarda a linha dela no endereço e abre a próxima. */
  private leaveStep(outcome: { milliseconds: number } | 'failed', line: string): void {
    if (DIAGNOSIS?.stage !== 'run' || this.left) return;
    this.left = true;
    const result = outcome === 'failed' ? failureLine(DIAGNOSIS, line) : line;
    const measured = SIMULATED_LOAD > 1 ? `${result} | carga ${SIMULATED_LOAD}` : result;
    const lines = [
      ...DIAGNOSIS.lines,
      hiddenDuringStep ? `${measured} | ${HIDDEN_MARK}` : measured,
    ];
    // Com a janela escondida, nem a lentidão nem a falha são do aparelho: não pula o resto do
    // modo por elas.
    const fair = hiddenDuringStep ? { milliseconds: 0 } : outcome;
    const next = nextOf(DIAGNOSIS.step, lines, fair);
    // Solta a memória de vídeo antes de carregar a etapa seguinte: em TV de 1 GB, a página nova
    // começava a montar o show com a anterior ainda ocupando a placa, e o navegador fechava.
    try {
      this.stepScene?.release();
    } catch {
      // Uma cena que falhou no meio pode não ter o que soltar.
    }
    // A carga simulada vale para o roteiro inteiro.
    const address = SIMULATED_LOAD > 1 ? next.replace('#', `&carga=${SIMULATED_LOAD}#`) : next;
    setTimeout(() => location.replace(address), RELEASE_MILLISECONDS);
  }

  /** Rodada de medição: espera o show assentar e deixa o resultado na página. */
  private measure(scene: SceneRenderer): void {
    setTimeout(() => {
      const probe = new FrameProbe(scene.context, MEASURE.seconds);
      scene.watch(probe);
      setTimeout(() => {
        scene.watch();
        // As últimas respostas da placa de vídeo chegam alguns quadros depois.
        setTimeout(() => {
          if (!probe.settled) console.warn('Faltaram respostas da placa de vídeo.');
          this.publish(probe.report(), scene);
        }, 500);
      }, MEASURE.seconds * 1000);
    }, MEASURE.settle * 1000);
  }

  private publish(report: object, scene: SceneRenderer): void {
    const memory = scene.videoMemory;
    const megabytes = Object.fromEntries(
      Object.entries(memory).map(([part, bytes]) => [part, Math.round(bytes / 2 ** 20)]),
    );
    results.sensorialReport = { ...report, videoMemory: megabytes };
    console.info('Medição do show', JSON.stringify(results.sensorialReport));
  }

  /**
   * Roteiro de medição: o show com semente, passo de tempo fixo e, se pedido, nível e tamanho
   * fixos. Não toca música nem guarda ajustes.
   */
  private async rehearse(): Promise<void> {
    const trial = TRIAL!;
    const { settings } = this;
    const clock = { seconds: 0 };
    const preset: Preset | undefined = trial.quality && {
      quality: trial.quality,
      definition: trial.scale < 1 ? 'auto' : 'high',
      scale: trial.scale,
      volume: 0,
      speed: this.baby ? BABY.speed : 1,
      density: this.baby ? BABY.density : trial.density,
      objects: this.baby ? BABY.objects : trial.density,
      effects: { ...(this.baby && BABY.effects), ...trial.effects },
    };
    const fixed: Tuner | undefined = preset && {
      current: () => preset,
      lower: () => false,
      steady: () => undefined,
      leap: () => false,
      approve: () => undefined,
      retreat: () => false,
      approved: true,
      settle: () => undefined,
      fixed: true,
    };
    const canvas = this.canvas().nativeElement;
    const { width, height } = trial.screen ?? {
      width: canvas.clientWidth,
      height: canvas.clientHeight,
    };
    const scene = new SceneRenderer(
      canvas,
      clock,
      this.timeline,
      this.random,
      fixed ?? settings,
      (reason) => {
        this.failure.set(reason);
        this.leaveStep('failed', reason);
      },
      {
        width,
        height,
        pixelRatio: trial.screen ? 1 : devicePixelRatio || 1,
        calm: false,
        live: true,
        load: trial.load,
        bare: trial.bare,
        // No automático do benchmark, um ensaio longo mostra se o teste curto engana.
        sustained: DIAGNOSIS?.stage === 'run' && !fixed ? SUSTAINED_FRAMES : undefined,
      },
    );
    this.stepScene = scene;
    await scene.load(reportStep);
    this.loaded.set(true);
    const chosen = fixed ? preset! : settings.current();
    const { quality, definition, scale, effects, density, objects, speed } = chosen;
    const { floor } = renderingOf(quality, definition, scale, effects);
    const takes = planTakes(
      this.random,
      width,
      height,
      { density, objects, floor },
      speed,
      Math.round(trial.seconds / 3 / TRIAL_STEP),
      this.score,
      trial.horizon,
    );
    console.info('Roteiro de medição', JSON.stringify(takes));
    const state: NonNullable<typeof results.sensorialTrial> = {
      held: false,
      takes,
      shot: () => scene.snapshot(),
    };
    results.sensorialTrial = state;
    const held = (seek: (frame: number) => Promise<void>) => {
      state.held = true;
      state.seek = seek;
    };
    runTrial(scene, clock, takes, speed, trial, held)
      .then((report) => {
        this.publish({ ...report, preset: chosen, load: trial.load }, scene);
        if (DIAGNOSIS?.stage !== 'run') return;
        const mode = this.baby ? 'baby' : 'show';
        this.leaveStep(
          { milliseconds: report.frame.average },
          lineOf(
            DIAGNOSIS.level,
            report,
            chosen,
            mode,
            fixed ? undefined : scene.opening,
            DIAGNOSIS.tag,
            memoryOf(scene),
          ),
        );
      })
      .catch((error: unknown) => {
        // Sem isto, um erro no meio da medição deixaria a tela parada sem explicação.
        console.error('A medição parou.', error);
        const reason = error instanceof Error ? error.message : String(error);
        this.failure.set(reason);
        this.leaveStep('failed', reason);
      });
  }

  private createScene(): SceneRenderer {
    return new SceneRenderer(
      this.canvas().nativeElement,
      this.clock,
      this.timeline,
      this.random,
      this.settings,
      (reason) => this.failure.set(reason),
    );
  }

  protected wakeByKey(event: KeyboardEvent): void {
    if (!IGNORED_KEYS.includes(event.key)) this.wake(event);
  }

  protected wake(event: Event): void {
    this.showControls();
    // Medindo ou mostrando o diagnóstico, não há show para começar.
    if (TRIAL || DIAGNOSIS) return;
    this.playStillVideo();
    // Os botões e os painéis têm a própria ação; tocar fora de um painel só o fecha.
    if (event.target instanceof Element && event.target.closest('button, dialog')) return;
    if (this.started()) return;
    if (this.canFullscreen && !this.fullscreen()) void this.enterFullscreen();
    this.setMusic(true);
  }

  protected toggleMusic(): void {
    this.setMusic(!this.musicOn());
  }

  /** No celular em pé, os ajustes sobem de baixo e o show continua visível em cima. */
  protected openSettings(): void {
    const portrait = matchMedia('(orientation: portrait)').matches;
    this.track(
      this.drawers.open(SettingsPanel, {
        side: portrait ? 'bottom' : 'end',
        dragToClose: true,
        showHandle: portrait,
        paneClass: 'sf-settings-pane',
        data: { reading: this.reading, playing: this.playing } satisfies PanelData,
      }),
    );
  }

  protected openRecording(): void {
    if (this.recording) return;
    const portrait = matchMedia('(orientation: portrait)').matches;
    const opened = this.dialogs.open(VideoExport, { presentation: portrait ? 'sheet' : 'center' });
    this.recording = opened;
    void opened.closed.then(() => (this.recording = undefined));
    this.track(opened);
  }

  private track(panel: ShyOverlayRef): void {
    this.panels.update((open) => open + 1);
    this.showControls();
    void panel.closed.then(() => {
      this.panels.update((open) => open - 1);
      this.showControls();
    });
  }

  protected toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void this.enterFullscreen();
  }

  protected syncFullscreen(): void {
    this.fullscreen.set(!!document.fullscreenElement);
  }

  protected showControls(): void {
    this.controlsVisible.set(true);
    clearTimeout(this.hideTimer);
    if (!this.started() || this.panels()) return;
    this.hideTimer = window.setTimeout(
      () => this.controlsVisible.set(false),
      HIDE_CONTROLS_AFTER_MILLISECONDS,
    );
  }

  protected syncWithVisibility(): void {
    if (document.hidden) {
      // Fechar o navegador com a página escondida não é culpa dos gráficos.
      this.settings.rest();
      this.clock.pause();
      void this.music.suspend();
      this.stillVideo?.stop();
      return;
    }
    if (this.loaded()) this.clock.resume();
    this.settings.wake();
    if (this.started()) void this.music.resume();
    void this.keepScreenOn();
  }

  private setMusic(on: boolean): void {
    this.started.set(true);
    this.musicOn.set(on);
    this.showControls();
    if (!on) {
      this.music.mute();
      return;
    }
    if (!this.loaded()) {
      // Tocou durante o carregamento: o navegador já libera o som, e a música entra com o show.
      void this.music.resume();
      return;
    }
    this.music.play().catch((error: unknown) => {
      console.error('Não foi possível tocar a música.', error);
      this.musicOn.set(false);
    });
  }

  private async enterFullscreen(): Promise<void> {
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      // Navegador recusou: o show continua na janela, e o botão permite tentar de novo.
    }
  }

  private async keepScreenOn(): Promise<void> {
    this.playStillVideo();
    if (!('wakeLock' in navigator) || (this.wakeLock && !this.wakeLock.released)) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      // Bateria fraca ou sem permissão: a tela apaga normalmente, e o site segue funcionando.
    }
  }

  private playStillVideo(): void {
    const video = this.still()?.nativeElement;
    // Durante o carregamento a memória da TV está no limite: o vídeo espera o show entrar.
    if (!video || !this.loaded() || this.failure() || document.hidden) return;
    this.stillVideo ??= new StillVideo(video);
    this.stillVideo.play();
  }
}

/** O benchmark terminou: não há mais o que retomar. */
function forget(): void {
  try {
    localStorage.removeItem(PROGRESS_KEY);
  } catch {
    // Sem armazenamento, nada foi guardado.
  }
}
