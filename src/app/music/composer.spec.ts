import { Random } from '../show/random';
import { BEATS_PER_BAR, Timeline } from '../show/timeline';
import { Composer, LEADS, Note, frequencyOf } from './composer';

function compose(seed: number, bars: number) {
  const random = Random.seeded(seed);
  const composer = new Composer(random, new Timeline(random));
  return Array.from({ length: bars }, () => composer.nextBar());
}

const isLead = (note: Note) => (LEADS as readonly string[]).includes(note.instrument);

/** Melodia de um trecho como texto, para comparar trechos. */
const fingerprint = (bars: { beat: number; notes: Note[] }[]) =>
  bars
    .flatMap(({ beat, notes }) =>
      notes.filter(isLead).map((note) => `${note.beat - beat}:${note.frequency.toFixed(1)}`),
    )
    .join(' ');

describe('compositor', () => {
  it('afina pelo lá de 440 Hz', () => {
    expect(frequencyOf(69)).toBe(440);
  });

  it('entrega compassos seguidos, com notas válidas e em volume baixo', () => {
    compose(1, 2000).forEach(({ beat, notes }, index) => {
      expect(beat).toBe(index * BEATS_PER_BAR);
      expect(notes.length).toBeGreaterThan(0);
      for (const note of notes) {
        if (
          note.beat < beat ||
          note.beat >= beat + BEATS_PER_BAR ||
          !(note.frequency > 90 && note.frequency < 4200) ||
          !(note.volume > 0 && note.volume <= 0.3)
        ) {
          throw new Error(`nota inválida: ${JSON.stringify(note)}`);
        }
      }
    });
  });

  it('não repete música em 10 horas', () => {
    // 11 mil compassos são cerca de 10 h a 74 BPM.
    const bars = compose(2, 11_000);
    const seen = new Set<string>();
    for (let index = 0; index + 36 <= bars.length; index += 36) {
      seen.add(fingerprint(bars.slice(index, index + 36)));
    }
    expect(seen.size).toBe(Math.floor(bars.length / 36));
  });

  it('muda a cada visita', () => {
    expect(fingerprint(compose(3, 40))).not.toBe(fingerprint(compose(4, 40)));
  });
});
