import { Composer, Note } from '../music/composer';
import { Synth } from '../music/synth';
import { Random } from '../show/random';
import { Plan, SAMPLE_RATE, speedOf, timelineOf } from './film';

/** Notas agendadas por vez: todas juntas travariam o áudio do navegador. */
const STEP_SECONDS = 2;
/** Pico final, com uma folga para a compressão não estourar. */
const PEAK = 0.89;
/** Amostras convertidas entre um respiro e outro, para não prender a página. */
const BATCH = 400_000;

const breathe = () => new Promise((resolve) => setTimeout(resolve));

/** Toca a trilha inteira em silêncio, bem mais rápido que o tempo real. */
async function perform(
  plan: Plan,
  onProgress: (share: number) => void,
  cancelled: AbortSignal,
): Promise<AudioBuffer> {
  const { seed, seconds, fadeFrom } = plan;
  const context = new OfflineAudioContext(2, Math.ceil(seconds * SAMPLE_RATE), SAMPLE_RATE);
  const synth = new Synth(context);
  const { gain } = synth.output;
  gain.setValueAtTime(0.8, 0);
  gain.setValueAtTime(0.8, fadeFrom);
  gain.linearRampToValueAtTime(0, seconds);

  const timeline = timelineOf(plan);
  const speed = speedOf(plan);
  const secondsAt = (beat: number) => timeline.secondsAt(beat) / speed;
  const composer = new Composer(Random.seeded(seed + 1), timeline);
  const pending: Note[] = [];
  let composedBeat = 0;
  const schedule = (until: number) => {
    while (secondsAt(composedBeat) < until) {
      const { beat, notes } = composer.nextBar();
      pending.push(...notes);
      composedBeat = beat + 4;
    }
    while (pending.length) {
      const [note] = pending;
      const start = secondsAt(note.beat);
      if (start >= until) return;
      pending.shift();
      if (start >= fadeFrom) continue;
      synth.play(note, start, secondsAt(note.beat + note.beats) - start);
    }
  };

  schedule(STEP_SECONDS * 2);
  return new Promise((resolve, reject) => {
    const next = (at: number) => {
      if (at >= seconds) return;
      context
        .suspend(at)
        .then(() => {
          // Sem retomar, o resto da trilha não é tocado.
          cancelled.throwIfAborted();
          schedule(at + STEP_SECONDS * 2);
          onProgress(at / seconds);
          next(at + STEP_SECONDS);
          return context.resume();
        })
        .catch(reject);
    };
    next(STEP_SECONDS);
    context.startRendering().then(resolve, reject);
  });
}

/** A trilha do vídeo em 16 bits, com os dois canais intercalados e o volume no máximo limpo. */
export async function recordSoundtrack(
  plan: Plan,
  onProgress: (share: number) => void,
  cancelled: AbortSignal,
): Promise<Int16Array<ArrayBuffer>> {
  const buffer = await perform(plan, onProgress, cancelled);
  const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const { length } = buffer;
  let peak = 1e-3;
  for (let start = 0; start < length; start += BATCH) {
    for (const samples of channels) {
      const end = Math.min(length, start + BATCH);
      for (let index = start; index < end; index++) {
        const level = Math.abs(samples[index]);
        if (level > peak) peak = level;
      }
    }
    await breathe();
    cancelled.throwIfAborted();
  }
  const scale = (PEAK / peak) * 0x7fff;
  const sound = new Int16Array(length * 2);
  for (let start = 0; start < length; start += BATCH) {
    const end = Math.min(length, start + BATCH);
    for (let index = start; index < end; index++) {
      sound[index * 2] = channels[0][index] * scale;
      sound[index * 2 + 1] = channels[1][index] * scale;
    }
    await breathe();
    cancelled.throwIfAborted();
  }
  return sound;
}
