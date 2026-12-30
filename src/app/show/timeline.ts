import { Random } from './random';

/** A dança e a música andam em frases de 8 batidas. */
export const PHRASE_BEATS = 8;
export const BEATS_PER_BAR = 4;

const SCENE_MINUTES = [5, 10] as const;
const TEMPO = { min: 66, max: 84, maxChange: 5 };
/** Cenas começam junto com um bloco de 8 compassos. */
const BLOCK_BEATS = 32;

export interface Scene {
  index: number;
  startBeat: number;
  startSeconds: number;
  beats: number;
  secondsPerBeat: number;
}

/** Sequência infinita de cenas, cada uma com duração e andamento próprios. */
export class Timeline {
  private scenes: Scene[] = [];
  private tempo: number;

  constructor(private readonly random: Random) {
    this.tempo = random.range(TEMPO.min, TEMPO.max);
    this.scenes.push(this.createScene(0, 0, 0));
  }

  beatAt(seconds: number): number {
    const scene = this.find((next) => next.startSeconds > seconds);
    return scene.startBeat + (seconds - scene.startSeconds) / scene.secondsPerBeat;
  }

  secondsAt(beat: number): number {
    const scene = this.sceneAt(beat);
    return scene.startSeconds + (beat - scene.startBeat) * scene.secondsPerBeat;
  }

  sceneAt(beat: number): Scene {
    return this.find((next) => next.startBeat > beat);
  }

  /** Última cena antes da primeira que ainda não começou, criando as que faltarem. */
  private find(isAhead: (scene: Scene) => boolean): Scene {
    for (;;) {
      const ahead = this.scenes.findIndex(isAhead);
      if (ahead > 0) return this.scenes[ahead - 1];
      if (ahead === 0) return this.scenes[0];
      this.append();
    }
  }

  private append(): void {
    const last = this.scenes[this.scenes.length - 1];
    const change = this.random.range(-TEMPO.maxChange, TEMPO.maxChange);
    this.tempo = Math.min(TEMPO.max, Math.max(TEMPO.min, this.tempo + change));
    this.scenes.push(
      this.createScene(
        last.index + 1,
        last.startBeat + last.beats,
        last.startSeconds + last.beats * last.secondsPerBeat,
      ),
    );
    // Fica horas ligado: guarda só as cenas em volta da atual.
    if (this.scenes.length > 4) this.scenes.shift();
  }

  private createScene(index: number, startBeat: number, startSeconds: number): Scene {
    const minutes = this.random.range(...SCENE_MINUTES);
    // Arredonda para dentro dos limites de duração.
    const blocks = Math.min(
      Math.floor((SCENE_MINUTES[1] * this.tempo) / BLOCK_BEATS),
      Math.ceil((minutes * this.tempo) / BLOCK_BEATS),
    );
    return {
      index,
      startBeat,
      startSeconds,
      beats: blocks * BLOCK_BEATS,
      secondsPerBeat: 60 / this.tempo,
    };
  }
}

/** Relógio do show em segundos. Pausa com a aba escondida e pode andar mais devagar. */
export class ShowClock {
  private origin = performance.now();
  /** Segundos de show já passados em `origin`. */
  private elapsed = 0;
  private rate = 1;
  private pausedAt?: number;

  get seconds(): number {
    const now = this.pausedAt ?? performance.now();
    return this.elapsed + ((now - this.origin) / 1000) * this.rate;
  }

  get speed(): number {
    return this.rate;
  }

  /** Muda o ritmo a partir de agora, sem saltar no tempo. */
  set speed(rate: number) {
    if (rate === this.rate) return;
    this.elapsed = this.seconds;
    this.origin = this.pausedAt ?? performance.now();
    this.rate = rate;
  }

  pause(): void {
    this.pausedAt ??= performance.now();
  }

  resume(): void {
    if (this.pausedAt === undefined) return;
    this.origin += performance.now() - this.pausedAt;
    this.pausedAt = undefined;
  }
}
