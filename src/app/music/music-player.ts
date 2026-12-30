import { Random } from '../show/random';
import { ShowClock, Timeline } from '../show/timeline';
import { Composer, Note } from './composer';
import { Synth } from './synth';

/** Agenda as notas com folga: o timer do navegador atrasa, o relógio do áudio não. */
const LOOKAHEAD_SECONDS = 1.5;
const TIMER_MILLISECONDS = 250;
const FADE_SECONDS = 1;
/** Diferença tolerada entre o relógio do show e o do áudio antes de realinhar. */
const MAX_DRIFT_SECONDS = 0.06;

/** Atraso entre o relógio do áudio e o alto-falante, quando o navegador o conhece. */
const MAX_DELAY_SECONDS = 0.4;
const delayOf = ({ outputLatency }: AudioContext): number =>
  Math.min(MAX_DELAY_SECONDS, Math.max(0, outputLatency || 0));

/** Toca a música sem fim, na mesma batida da dança. */
export class MusicPlayer {
  private readonly composer: Composer;
  private readonly pending: Note[] = [];
  private context?: AudioContext;
  private synth?: Synth;
  private timer = 0;
  /** Instante do relógio de áudio em que o show começou. */
  private showOrigin = 0;
  private composedBeat = 0;
  private level = 0.8;
  private playing = false;

  constructor(
    private readonly clock: ShowClock,
    private readonly timeline: Timeline,
    random: Random,
  ) {
    this.composer = new Composer(random, timeline);
  }

  /** Prepara o áudio e avisa se o navegador já deixar tocar sem nenhum toque. */
  prepare(onAllowed: () => void): void {
    // No iPhone, toca mesmo com a chave de silencioso ligada.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';

    const context = new AudioContext();
    this.context = context;
    this.synth = new Synth(context);
    this.synth.output.gain.value = 0;
    if (context.state === 'running') onAllowed();
    else {
      context.addEventListener(
        'statechange',
        () => {
          if (context.state === 'running') onAllowed();
        },
        { once: true },
      );
    }
  }

  /** Volume de 0 a 1. */
  set volume(level: number) {
    if (level === this.level) return;
    this.level = level;
    if (this.playing) this.fadeTo(level);
  }

  async play(): Promise<void> {
    if (!this.context) return;
    await this.context.resume();
    this.playing = true;
    this.fadeTo(this.level);
    if (this.timer) return;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), TIMER_MILLISECONDS);
  }

  /** A música segue em silêncio, para voltar junto com a dança. */
  mute(): void {
    this.playing = false;
    this.fadeTo(0);
  }

  async suspend(): Promise<void> {
    await this.context?.suspend();
  }

  async resume(): Promise<void> {
    await this.context?.resume();
  }

  async close(): Promise<void> {
    clearInterval(this.timer);
    await this.context?.close();
  }

  private fadeTo(volume: number): void {
    if (!this.context || !this.synth) return;
    const { gain } = this.synth.output;
    const now = this.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(volume, now, FADE_SECONDS / 3);
  }

  private schedule(): void {
    const { context, synth, timeline, clock } = this;
    if (!context || !synth || context.state !== 'running') return;

    const now = context.currentTime;
    // Com o show mais lento, um segundo dele dura mais no relógio do áudio.
    const { speed } = clock;
    // TV e fone sem fio atrasam o som: ele sai antes, para chegar junto com a dança.
    const origin = now - clock.seconds / speed - delayOf(context);
    if (Math.abs(origin - this.showOrigin) > MAX_DRIFT_SECONDS) this.showOrigin = origin;

    const horizon = now + LOOKAHEAD_SECONDS;
    while (this.showOrigin + timeline.secondsAt(this.composedBeat) / speed < horizon) {
      const { beat, notes } = this.composer.nextBar();
      this.pending.push(...notes);
      this.composedBeat = beat + 4;
    }
    while (this.pending.length) {
      const note = this.pending[0];
      const start = timeline.secondsAt(note.beat);
      const at = this.showOrigin + start / speed;
      if (at > horizon) return;
      this.pending.shift();
      // Notas de antes do primeiro toque já passaram.
      if (at < now) continue;
      synth.play(note, at, (timeline.secondsAt(note.beat + note.beats) - start) / speed);
    }
  }
}
