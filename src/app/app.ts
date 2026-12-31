import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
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
import { MusicPlayer } from './music/music-player';
import { SceneRenderer } from './scene/scene-renderer';
import { Settings } from './settings/settings';
import { PanelData, SettingsPanel } from './settings/settings-panel';
import { Random } from './show/random';
import { ShowClock, Timeline } from './show/timeline';
import { VideoExport } from './video/video-export';
import { VideoStudio } from './video/video-studio';

const HIDE_CONTROLS_AFTER_MILLISECONDS = 4000;
/** Teclas que o navegador não aceita como permissão, ou que só navegam. */
/** `?medir=20&semente=7&espera=5` mede o show por 20 segundos, com o mesmo roteiro sempre. */
const query = new URLSearchParams(location.search);
const MEASURE = {
  seconds: Number(query.get('medir')) || 0,
  settle: Number(query.get('espera') ?? 8),
};
const seed = query.has('semente') ? Number(query.get('semente')) : undefined;

const IGNORED_KEYS = ['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta'];

@Component({
  imports: [IconButtonComponent, IconComponent],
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
  private readonly settings = inject(Settings);
  protected readonly studio = inject(VideoStudio);
  private readonly drawers = inject(DrawerService);
  private readonly dialogs = inject(DialogService);
  private readonly random = seed === undefined ? new Random() : Random.seeded(seed);
  private readonly clock = new ShowClock();
  private readonly timeline = new Timeline(this.random, {
    styles: untracked(this.settings.styles),
  });
  private readonly music = new MusicPlayer(this.clock, this.timeline, this.random);
  private scene?: SceneRenderer;
  private hideTimer = 0;
  private recording?: ShyOverlayRef;
  private wakeLock?: WakeLockSentinel;

  /** O navegador só libera som e tela cheia depois do primeiro toque ou tecla. */
  protected readonly started = signal(false);
  /** O show está montado e no ar. */
  protected readonly loaded = signal(false);
  protected readonly musicOn = signal(false);
  /** Motivo de a cena não abrir, como falta de WebGL 2. */
  protected readonly failure = signal('');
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

  constructor() {
    this.clock.pause();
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
    });
  }

  private async open(): Promise<void> {
    this.music.prepare(() => this.setMusic(true));
    try {
      const scene = this.createScene();
      await scene.load(reportBoot);
      this.scene = scene;
      // Os ajustes podem ter mudado durante o teste.
      scene.configure(this.settings.current());
      this.loaded.set(true);
      if (!document.hidden) this.clock.resume();
      scene.start();
      if (MEASURE.seconds) this.measure(scene);
      if (this.started()) this.setMusic(true);
      void this.keepScreenOn();
    } catch (error) {
      console.error('Não foi possível desenhar a cena.', error);
      this.failure.set(error instanceof Error ? error.message : String(error));
    }
    finishBoot();
  }

  /** Rodada de medição: espera o show assentar e deixa o resultado na página. */
  private measure(scene: SceneRenderer): void {
    setTimeout(() => {
      scene.measure(MEASURE.seconds, (report) => {
        console.info('Medição do show', JSON.stringify(report));
        (window as unknown as { sensorialReport?: unknown }).sensorialReport = report;
      });
    }, MEASURE.settle * 1000);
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
      this.clock.pause();
      void this.music.suspend();
      return;
    }
    if (this.loaded()) this.clock.resume();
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
    if (!('wakeLock' in navigator) || (this.wakeLock && !this.wakeLock.released)) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      // Bateria fraca ou sem permissão: a tela apaga normalmente, e o site segue funcionando.
    }
  }
}
