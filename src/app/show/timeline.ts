import type { Random } from './random';
import { Act, Cue, Scene, Score } from './score';

/** Última de uma lista em ordem que já começou. */
const latest = <T>(items: readonly T[], started: (item: T) => boolean): T => {
  let found = items[0];
  for (const item of items) if (started(item)) found = item;
  return found;
};

/** Sequência infinita de cenas, cada uma com a própria música. */
export class Timeline {
  private readonly scenes: Scene[] = [];
  private readonly score: Score;

  constructor(random: Random, mood?: number, ending?: number) {
    this.score = new Score(random, mood, ending);
    this.scenes.push(this.score.write(0, 0, 0));
  }

  beatAt(seconds: number): number {
    const scene = this.find((next) => next.startSeconds > seconds);
    const act = latest(scene.acts, ({ startSeconds }) => startSeconds <= seconds);
    return act.startBeat + (seconds - act.startSeconds) / act.secondsPerBeat;
  }

  secondsAt(beat: number): number {
    const act = this.actAt(beat);
    return act.startSeconds + (beat - act.startBeat) * act.secondsPerBeat;
  }

  sceneAt(beat: number): Scene {
    return this.find((next) => next.startBeat > beat);
  }

  /** Parte da música que está tocando. */
  actAt(beat: number): Act {
    return latest(this.sceneAt(beat).acts, ({ startBeat }) => startBeat <= beat);
  }

  /** Última troca de formação até esta batida, e quando é a próxima. */
  cueAt(beat: number): Cue & { until: number } {
    const { cues, startBeat, beats } = this.sceneAt(beat);
    const cue = latest(cues, (one) => one.beat <= beat);
    return { ...cue, until: cues[cues.indexOf(cue) + 1]?.beat ?? startBeat + beats };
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
    const end = last.acts[last.acts.length - 1];
    this.scenes.push(
      this.score.write(
        last.index + 1,
        last.startBeat + last.beats,
        end.startSeconds + end.beats * end.secondsPerBeat,
      ),
    );
    // Fica horas ligado: guarda só as cenas em volta da atual.
    if (this.scenes.length > 4) this.scenes.shift();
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
