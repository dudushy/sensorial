import { Composer } from '../music/composer';
import { Random } from './random';
import { accentAt } from './pulse';
import { Timeline } from './timeline';

describe('troca de estilo com a música tocando', () => {
  /** Ouve um show em que a pessoa troca o estilo em `at` segundos. */
  const listen = (seed: number, at: number) => {
    const random = Random.seeded(seed);
    const timeline = new Timeline(random, { styles: ['electronic'] });
    const composer = new Composer(random, timeline);
    let composed = 0;
    const compose = (until: number) => {
      while (timeline.secondsAt(composed) < until) composed = composer.nextBar().beat + 4;
    };
    // O áudio anda um segundo e meio na frente, com o show no ritmo mais rápido.
    for (let seconds = 0; seconds <= at; seconds += 0.25) compose(seconds + 1.5 * 1.25);
    timeline.tune(['classical'], at);
    return { timeline, composer, composed };
  };

  it('a música atual se despede inteira e em pouco tempo, em qualquer instante', () => {
    const waits: number[] = [];
    for (let at = 0; at < 420; at += 3.7) {
      const { timeline, composer, composed } = listen(at * 10, at);
      // O que o áudio já agendou não pode ter mudado de lugar.
      expect(timeline.secondsAt(composed)).toBeGreaterThan(at);
      let scene = timeline.sceneAt(timeline.beatAt(at));
      for (let turn = 0; turn < 2 && scene.genre.style !== 'classical'; turn++) {
        const [last] = scene.acts.slice(-1);
        expect(last.role).toBe('outro');
        let [beat, seconds] = [scene.startBeat, scene.startSeconds];
        for (const act of scene.acts) {
          expect(act.startBeat).toBe(beat);
          expect(act.startSeconds).toBeCloseTo(seconds, 6);
          expect(act.beats % 8).toBe(0);
          expect(act.beats).toBeGreaterThan(0);
          beat += act.beats;
          seconds += act.beats * act.secondsPerBeat;
        }
        expect(scene.startBeat + scene.beats).toBe(beat);
        const [bow] = scene.cues.slice(-1);
        const cut = last.beats === 16;
        expect(bow).toEqual({ beat: last.startBeat + (cut ? 0 : 8) });
        expect(seconds - at).toBeLessThan(cut ? 50 : 75);
        waits.push(seconds - at);
        scene = timeline.sceneAt(beat);
      }
      expect(scene.genre.style).toBe('classical');
      for (let bar = 0; bar < 40; bar++) composer.nextBar();
    }
    waits.sort((one, other) => one - other);
    // A pista, em meio andamento, é o caso mais demorado.
    expect(waits[Math.floor(waits.length / 2)]).toBeLessThan(28);
  });

  it('incluir um estilo não interrompe o que toca', () => {
    const timeline = new Timeline(Random.seeded(2), { styles: ['jazz'] });
    const { beats, genre } = timeline.sceneAt(0);
    timeline.tune(['jazz', 'folk'], 60);
    expect(timeline.sceneAt(0)).toMatchObject({ beats, genre });
  });
});

describe('tempo forte', () => {
  it('cai no bumbo ou na caixa que se ouve, menos de três vezes por segundo', () => {
    const random = Random.seeded(15);
    const timeline = new Timeline(random, { styles: ['brazil', 'electronic', 'rock', 'folk'] });
    const composer = new Composer(random, timeline);
    let [strong, matched] = [0, 0];
    for (let bar = 0; bar < 3000; bar++) {
      const { beat, notes } = composer.nextBar();
      const { hits } = timeline.sceneAt(beat);
      const act = timeline.actAt(beat);
      if (act.level < 0.6 || !['verse', 'chorus', 'drop'].includes(act.role)) continue;
      const into = (beat - act.startBeat) / 4;
      const list = act.role === 'drop' ? hits.drop : into % 4 === 3 ? hits.turn : hits.usual;
      list.forEach((hit, index) => {
        const next = list[index + 1] ?? list[0] + 4;
        expect((next - hit) * act.secondsPerBeat).toBeGreaterThan(1 / 3);
        strong++;
        const struck = notes.some(
          (note) =>
            ['kick', 'drum', 'snare', 'clap'].includes(note.instrument) &&
            Math.abs(note.beat - beat - hit) < 0.18,
        );
        if (struck) matched++;
      });
    }
    expect(matched / strong).toBeGreaterThan(0.97);
  });

  it('sobe com a batida e nunca passa de 1', () => {
    const timeline = new Timeline(Random.seeded(3));
    for (let beat = 0; beat < 2000; beat += 0.05) {
      const accent = accentAt(timeline.sceneAt(beat), timeline.actAt(beat), beat);
      expect(accent).toBeGreaterThanOrEqual(0);
      expect(accent).toBeLessThanOrEqual(1);
    }
  });
});
