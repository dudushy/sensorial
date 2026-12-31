import type { Random } from './random';
import type { MusicStyle } from '../music/styles';
import { Act, Cue, Request, Scene, LOOKAHEAD_BEATS, Score, wrapUp } from './score';

/** Última de uma lista em ordem que já começou. */
/** Estas consultas rodam várias vezes por quadro: laços simples, sem criar nada. */
const latestAct = (acts: readonly Act[], value: number, bySeconds: boolean): Act => {
  let found = acts[0];
  for (let index = 0; index < acts.length; index++) {
    const act = acts[index];
    if ((bySeconds ? act.startSeconds : act.startBeat) <= value) found = act;
  }
  return found;
};

/** Sequência infinita de cenas, cada uma com a própria música. */
export class Timeline {
  private readonly scenes: Scene[] = [];
  private readonly score: Score;

  constructor(random: Random, request?: Request) {
    this.score = new Score(random, request);
    this.scenes.push(this.score.write(0, 0, 0));
  }

  /**
   * Muda os estilos de música. Se o que toca agora não está entre eles, a música se despede em
   * poucos compassos, com o passo final e o último acorde, e a próxima já é do estilo novo.
   */
  tune(styles: readonly MusicStyle[], seconds: number): void {
    this.score.choose(styles);
    const now = this.beatAt(seconds);
    // Perto do fim, o áudio já agendou o começo da próxima, que então também fica.
    const current = this.sceneAt(now + LOOKAHEAD_BEATS);
    if (!this.score.plays(current.genre)) wrapUp(current, now);
    // As que ainda não começaram são reescritas quando chegar a vez delas.
    this.scenes.splice(this.scenes.indexOf(current) + 1);
  }

  /** Se o que toca está se despedindo para dar lugar a um estilo que a pessoa escolheu. */
  isChanging(seconds: number): boolean {
    return !this.score.plays(this.sceneAt(this.beatAt(seconds)).genre);
  }

  beatAt(seconds: number): number {
    const act = latestAct(this.find(seconds, true).acts, seconds, true);
    return act.startBeat + (seconds - act.startSeconds) / act.secondsPerBeat;
  }

  secondsAt(beat: number): number {
    const act = this.actAt(beat);
    return act.startSeconds + (beat - act.startBeat) * act.secondsPerBeat;
  }

  sceneAt(beat: number): Scene {
    return this.find(beat, false);
  }

  /** Parte da música que está tocando. */
  actAt(beat: number): Act {
    return latestAct(this.sceneAt(beat).acts, beat, false);
  }

  /** Última troca de formação até esta batida, e quando é a próxima. */
  cueAt(beat: number): Cue & { until: number } {
    const { cues } = this.sceneAt(beat);
    let cue = cues[0];
    for (const one of cues) if (one.beat <= beat) cue = one;
    return { ...cue, until: this.untilAt(beat) };
  }

  /** Quando é a próxima troca de formação depois desta batida. */
  untilAt(beat: number): number {
    const { cues, startBeat, beats } = this.sceneAt(beat);
    let found = 0;
    for (let index = 0; index < cues.length; index++) if (cues[index].beat <= beat) found = index;
    return found + 1 < cues.length ? cues[found + 1].beat : startBeat + beats;
  }

  /** Última cena antes da primeira que ainda não começou, criando as que faltarem. */
  private find(value: number, bySeconds: boolean): Scene {
    const { scenes } = this;
    for (;;) {
      for (let index = 0; index < scenes.length; index++) {
        const scene = scenes[index];
        if ((bySeconds ? scene.startSeconds : scene.startBeat) > value) {
          return scenes[index > 0 ? index - 1 : 0];
        }
      }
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
