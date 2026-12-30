import type { Scenery } from '../settings/settings';
import type { MusicStyle } from '../music/styles';
import { Random } from '../show/random';
import { Timeline } from '../show/timeline';

export const FRAMES_PER_SECOND = 60;
export const MINUTES = { min: 1, max: 10 } as const;
/** O máximo que o AAC dos navegadores aceita no Windows. */
export const AUDIO_BITRATE = 192_000;
export const SAMPLE_RATE = 48_000;

export interface Format {
  label: string;
  /** Pixels reais por ponto da cena, que tem sempre 1920 × 1080. */
  pixelRatio: number;
  bitrate: number;
  /** H.264 High, no nível que cabe esta resolução a 60 quadros por segundo. */
  codec: string;
}

export const SCENE = { width: 1920, height: 1080 } as const;
export const FORMATS = {
  fullHd: { label: 'Full HD', pixelRatio: 1, bitrate: 40_000_000, codec: 'avc1.64002a' },
  ultraHd: { label: '4K', pixelRatio: 2, bitrate: 100_000_000, codec: 'avc1.640034' },
} as const satisfies Record<string, Format>;
export type FormatName = keyof typeof FORMATS;

export const pixelsOf = ({ pixelRatio }: Format) => ({
  width: SCENE.width * pixelRatio,
  height: SCENE.height * pixelRatio,
});

export const bytesOf = (seconds: number, { bitrate }: Format): number =>
  (seconds * (bitrate + AUDIO_BITRATE)) / 8;

/** Roteiro: a mesma semente dá a mesma partitura para a imagem e para o som. */
export interface Plan {
  seed: number;
  /** Estilos de música do vídeo; vazio é a mistura automática. */
  styles: readonly MusicStyle[];
  /** O que muda no palco; sem isto, o show completo. */
  scenery?: Scenery;
  seconds: number;
  /** A música acaba aqui; daqui em diante, o que ainda soa se apaga até o fim. */
  fadeFrom: number;
}

/** Tempo para o último acorde ecoar depois que a música acaba. */
const TAIL_SECONDS = 1.6;
const OPENING_SECONDS = 0.8;

/** A última música é escrita para acabar junto com o vídeo. */
export const planFilm = (
  minutes: number,
  seed: number,
  styles: readonly MusicStyle[] = [],
  scenery?: Scenery,
): Plan => ({
  seed,
  styles,
  scenery,
  seconds: minutes * 60,
  fadeFrom: minutes * 60 - TAIL_SECONDS,
});

/** Segundos de show por segundo de vídeo. */
export const speedOf = ({ scenery }: Plan): number => scenery?.speed ?? 1;

/** A partitura anda no tempo do show, e o vídeo pode ser mais lento que ele. */
export const timelineOf = (plan: Plan): Timeline =>
  new Timeline(Random.seeded(plan.seed), {
    styles: plan.styles,
    ending: plan.fadeFrom * speedOf(plan),
  });

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Luz do quadro, de 0 a 1: abre do preto e volta para ele. */
export function brightnessAt(seconds: number, plan: Plan): number {
  // O último quadro já é preto.
  const last = plan.seconds - 2 / FRAMES_PER_SECOND;
  return smooth(seconds / OPENING_SECONDS) * smooth((last - seconds) / (last - plan.fadeFrom));
}

/** Queda tolerada no show da tela, e o maior descanso entre dois quadros do vídeo. */
const TOLERATED = 0.93;
const LONGEST_REST = 120;

/**
 * Descanso da gravação entre um quadro e outro, para o show da tela não engasgar. Compara os
 * quadros por segundo dele com os melhores que já fez.
 */
export class Courtesy {
  private best = 0;
  /** Em milissegundos. */
  rest = 8;

  observe(framesPerSecond: number): void {
    // Quase parada, a gravação não atrapalha: se o show segue lento, este é o normal dele agora.
    if (this.rest === LONGEST_REST) this.best = framesPerSecond;
    this.best = Math.max(this.best * 0.998, framesPerSecond);
    this.rest =
      framesPerSecond < this.best * TOLERATED
        ? Math.min(LONGEST_REST, this.rest * 1.5 + 2)
        : Math.max(0, this.rest * 0.9 - 0.3);
  }
}

/** Da página para o worker. O descanso muda durante a gravação. */
export type Order =
  | {
      type: 'record';
      plan: Plan;
      format: FormatName;
      calm: boolean;
      file: string;
      /** 16 bits, com esquerdo e direito intercalados. */
      sound: Int16Array<ArrayBuffer>;
    }
  | { type: 'rest'; milliseconds: number };

/** Do worker para a página. */
export type News =
  { type: 'progress'; share: number } | { type: 'done' } | { type: 'failed'; reason: string };

/** Pasta do vídeo no disco privado do site. */
export const FOLDER = 'videos';
