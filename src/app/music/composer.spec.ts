import { Random } from '../show/random';
import { BEATS_PER_BAR, Timeline } from '../show/timeline';
import { Composer, Note, frequencyOf } from './composer';
import { GENRES } from './genres';

function compose(seed: number, bars: number, movement?: () => number) {
  const random = Random.seeded(seed);
  const composer = new Composer(random, new Timeline(random), movement);
  return Array.from({ length: bars }, () => composer.nextBar());
}

const LEADS = new Set<string>(GENRES.flatMap(({ leads }) => leads));
const isLead = (note: Note) => LEADS.has(note.instrument);
const PERCUSSION = [
  ...['shaker', 'woodblock', 'drum', 'clap', 'triangle'],
  ...['kick', 'snare', 'snap', 'hat', 'openHat', 'crash'],
];

const average = (bars: { notes: Note[] }[], accept: (note: Note) => boolean) =>
  bars.reduce((sum, { notes }) => sum + notes.filter(accept).length, 0) / bars.length;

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
    let bar = 0;
    compose(1, 4000, () => 0.5 + 0.5 * Math.sin(bar++ / 40)).forEach(({ beat, notes }, index) => {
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

  it('fica mais animado quanto mais a tela se mexe', () => {
    const isPercussion = (note: Note) => PERCUSSION.includes(note.instrument);
    const levels = [0, 0.35, 0.65, 1].map((movement) => compose(5, 400, () => movement));
    const [still, calm, lively, busy] = levels.map((bars) => average(bars, () => true));
    expect(still).toBeLessThan(calm);
    // De certo ponto em diante é tudo animado: muda o estilo, não o número de notas.
    expect(Math.min(lively, busy)).toBeGreaterThan(calm * 1.5);
    expect(busy).toBeGreaterThan(still * 2);
    expect(average(levels[0], isPercussion)).toBe(0);
    expect(average(levels[3], isPercussion)).toBeGreaterThan(8);
  });

  it('troca de música em poucos compassos quando o movimento muda', () => {
    const random = Random.seeded(6);
    let movement = 0.05;
    const composer = new Composer(random, new Timeline(random), () => movement);
    const energy = () => GENRES.find(({ name }) => name === composer.genre)?.energy ?? NaN;
    for (let bar = 0; bar < 21; bar++) composer.nextBar();
    expect(energy()).toBeLessThan(0.4);
    movement = 0.95;
    for (let bar = 0; bar < 9; bar++) composer.nextBar();
    expect(energy()).toBeGreaterThan(0.6);
  });

  it('na pista, a subida sempre termina no refrão, com grave e batida cheia', () => {
    const bars = compose(8, 3000, () => 1).map(({ notes }) => notes);
    const has = (notes: Note[], ...names: string[]) =>
      names.every((name) => notes.some(({ instrument }) => instrument === name));
    const builds = bars.flatMap((notes, index) => (has(notes, 'riser') ? [index] : []));
    expect(builds.length).toBeGreaterThan(50);
    for (const start of builds.filter((index) => index + 4 < bars.length)) {
      const first = bars[start + 4];
      expect(has(first, 'impact', 'kick', 'sub', 'supersaw')).toBe(true);
      // Um instante de silêncio antes, para o refrão surpreender.
      const last = bars[start + 3].filter(({ instrument }) => instrument === 'kick');
      expect(Math.max(...last.map(({ beat }) => beat % BEATS_PER_BAR))).toBeLessThan(3);
    }
    const wobbles = new Set(bars.flatMap((notes) => notes.map(({ wobble }) => wobble)));
    expect(wobbles.size).toBeGreaterThan(4);
  });

  it('usa todos os estilos', () => {
    const random = Random.seeded(7);
    let bar = 0;
    const composer = new Composer(random, new Timeline(random), () => (bar / 60) % 1);
    const used = new Set<string>();
    for (; bar < 6000; bar++) {
      composer.nextBar();
      used.add(composer.genre);
    }
    expect(used.size).toBe(GENRES.length);
  });

  it('muda a cada visita', () => {
    expect(fingerprint(compose(3, 40))).not.toBe(fingerprint(compose(4, 40)));
  });
});
