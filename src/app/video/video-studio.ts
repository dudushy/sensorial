import { DestroyRef, Service, computed, inject, signal } from '@angular/core';
import type { MusicStyle } from '../music/styles';
import type { Scenery } from '../settings/settings';
import {
  Courtesy,
  FOLDER,
  FORMATS,
  FRAMES_PER_SECOND,
  FormatName,
  News,
  Order,
  pixelsOf,
  planFilm,
} from './film';
import { recordSoundtrack } from './soundtrack';

/** Parte da barra que fica com a trilha, que é rápida. */
const SOUNDTRACK_SHARE = 0.04;
const OBSERVE_MILLISECONDS = 500;
/** O tempo que falta é estimado pelos últimos segundos, porque o ritmo muda. */
const PACE_WINDOW_MILLISECONDS = 20_000;
const LOCK = 'sensorial-video-';

export type Stage = 'idle' | 'soundtrack' | 'filming' | 'ready' | 'failed';

/** Grava vídeos em segundo plano. Continua com os ajustes fechados e com a aba escondida. */
@Service()
export class VideoStudio {
  readonly stage = signal<Stage>('idle');
  readonly busy = computed(() => ['soundtrack', 'filming'].includes(this.stage()));
  /** De 0 a 1. */
  readonly progress = signal(0);
  /** Segundos até acabar; ausente enquanto não dá para estimar. */
  readonly remaining = signal<number | undefined>(undefined);
  readonly failure = signal('');
  /** Vídeo pronto para baixar. */
  readonly result = signal<{ url: string; name: string; bytes: number } | undefined>(undefined);
  /** Quadros já desenhados pelo show da tela, que tem prioridade. */
  framesOnScreen: () => number | undefined = () => undefined;

  private worker?: Worker;
  private cancelled = new AbortController();
  private observer = 0;
  private release?: () => void;

  constructor() {
    const warn = (event: Event) => {
      if (this.busy()) event.preventDefault();
    };
    addEventListener('beforeunload', warn);
    inject(DestroyRef).onDestroy(() => {
      removeEventListener('beforeunload', warn);
      this.cancel();
    });
  }

  /** Formatos que este navegador consegue gravar; vazio em TVs e navegadores antigos. */
  async formats(): Promise<FormatName[]> {
    if (
      !('VideoEncoder' in window) ||
      !('AudioEncoder' in window) ||
      !('OffscreenCanvas' in window) ||
      !navigator.storage?.getDirectory ||
      !navigator.locks
    ) {
      return [];
    }
    // Um vídeo de uma visita anterior pode ter ficado para trás.
    void this.clean();
    const names = Object.keys(FORMATS) as FormatName[];
    const supported = await Promise.all(
      names.map(async (name) => {
        const { codec, bitrate } = FORMATS[name];
        const size = pixelsOf(FORMATS[name]);
        try {
          const config = { codec, bitrate, ...size, framerate: FRAMES_PER_SECOND };
          return !!(await VideoEncoder.isConfigSupported(config)).supported;
        } catch {
          return false;
        }
      }),
    );
    return names.filter((_, index) => supported[index]);
  }

  async start(
    minutes: number,
    format: FormatName,
    styles: readonly MusicStyle[] = [],
    scenery?: Scenery,
  ): Promise<void> {
    if (this.busy()) return;
    this.discard();
    this.stage.set('soundtrack');
    this.progress.set(0);
    this.remaining.set(undefined);
    this.failure.set('');
    this.cancelled = new AbortController();
    const { signal: cancelled } = this.cancelled;
    this.observe();
    try {
      await this.clean();
      const plan = planFilm(minutes, Math.floor(Math.random() * 2 ** 30), styles, scenery);
      const sound = await recordSoundtrack(
        plan,
        (share) => this.progress.set(share * SOUNDTRACK_SHARE),
        cancelled,
      );
      cancelled.throwIfAborted();
      const file = `${Date.now()}.mp4`;
      await this.hold(file);
      cancelled.throwIfAborted();
      this.stage.set('filming');
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      await this.film({ type: 'record', plan, format, calm, file, sound }, cancelled);
      const video = await (await (await this.folder()).getFileHandle(file)).getFile();
      cancelled.throwIfAborted();
      this.result.set({
        url: URL.createObjectURL(video),
        name: `sensorial-${minutes}min-${pixelsOf(FORMATS[format]).height}p.mp4`,
        bytes: video.size,
      });
      this.progress.set(1);
      this.stage.set('ready');
    } catch (error) {
      if (cancelled.aborted) return;
      console.error('Não foi possível gravar o vídeo.', error);
      this.failure.set(error instanceof Error ? error.message : String(error));
      this.stage.set('failed');
      this.dismiss();
      this.letGo();
      void this.clean();
    } finally {
      if (!cancelled.aborted) this.dismiss();
    }
  }

  cancel(): void {
    if (!this.busy()) return;
    this.cancelled.abort(new Error('Gravação cancelada.'));
    this.dismiss();
    this.stage.set('idle');
    this.letGo();
    void this.clean();
  }

  /** Esquece o vídeo pronto e libera o espaço no disco. */
  discard(): void {
    const result = this.result();
    if (result) URL.revokeObjectURL(result.url);
    this.result.set(undefined);
    this.stage.set('idle');
    this.letGo();
  }

  private film(order: Order & { type: 'record' }, cancelled: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./video.worker', import.meta.url), { type: 'module' });
      this.worker = worker;
      const history: { at: number; share: number }[] = [];
      cancelled.addEventListener('abort', () => reject(cancelled.reason as Error));
      worker.onerror = ({ message }) => reject(new Error(message || 'A gravação parou.'));
      worker.onmessage = ({ data }: MessageEvent<News>) => {
        if (data.type === 'done') resolve();
        else if (data.type === 'failed') reject(new Error(data.reason));
        else {
          const { share } = data;
          this.progress.set(SOUNDTRACK_SHARE + share * (1 - SOUNDTRACK_SHARE));
          const at = performance.now();
          history.push({ at, share });
          while (at - history[0].at > PACE_WINDOW_MILLISECONDS) history.shift();
          const [first] = history;
          if (at - first.at < 3000 || share <= first.share) return;
          this.remaining.set(((1 - share) * (at - first.at)) / (share - first.share) / 1000);
        }
      };
      worker.postMessage(order, [order.sound.buffer]);
    });
  }

  /** Regula o descanso da gravação pelo show da tela; com a aba escondida, ela corre solta. */
  private observe(): void {
    const courtesy = new Courtesy();
    let last: { at: number; frames: number } | undefined;
    this.observer = window.setInterval(() => {
      const frames = this.framesOnScreen();
      const at = performance.now();
      if (document.hidden || frames === undefined) {
        last = undefined;
        this.send(0);
        return;
      }
      if (last) courtesy.observe(((frames - last.frames) * 1000) / (at - last.at));
      last = { at, frames };
      this.send(courtesy.rest);
    }, OBSERVE_MILLISECONDS);
  }

  private send(milliseconds: number): void {
    this.worker?.postMessage({ type: 'rest', milliseconds } satisfies Order);
  }

  private dismiss(): void {
    clearInterval(this.observer);
    this.worker?.terminate();
    this.worker = undefined;
  }

  private async folder(): Promise<FileSystemDirectoryHandle> {
    const root = await navigator.storage.getDirectory();
    return root.getDirectoryHandle(FOLDER, { create: true });
  }

  /** Marca o arquivo como em uso, para outra aba do site não o apagar. */
  private hold(file: string): Promise<void> {
    return new Promise((held, reject) => {
      navigator.locks
        .request(LOCK + file, () => {
          held();
          return new Promise<void>((resolve) => (this.release = resolve));
        })
        .catch(reject);
    });
  }

  private letGo(): void {
    this.release?.();
    this.release = undefined;
  }

  /** Apaga vídeos antigos que nenhuma aba está usando. */
  async clean(): Promise<void> {
    try {
      const folder = await this.folder();
      const names: string[] = [];
      const { keys } = folder as unknown as { keys(): AsyncIterable<string> };
      for await (const name of keys.call(folder)) names.push(name);
      for (const name of names) {
        await navigator.locks.request(LOCK + name, { ifAvailable: true }, async (lock) => {
          if (lock) await folder.removeEntry(name);
        });
      }
    } catch (error) {
      // O arquivo pode demorar a ser solto; a próxima gravação tenta de novo.
      console.warn('Não foi possível apagar vídeos antigos.', error);
    }
  }
}
