import { Random } from '../show/random';
import { BEATS_PER_BAR } from '../show/score';
import { Timeline } from '../show/timeline';
import { Composer, Note, frequencyOf } from './composer';
import { GENRES } from './genres';

function compose(seed: number, bars: number, mood?: number) {
  const random = Random.seeded(seed);
  const composer = new Composer(random, new Timeline(random, mood));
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
    compose(1, 4000).forEach(({ beat, notes }, index) => {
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

  it('fica mais animado quanto mais animada é a cena', () => {
    const isPercussion = (note: Note) => PERCUSSION.includes(note.instrument);
    const levels = [0.05, 0.38, 0.66, 1].map((mood) => compose(5, 600, mood));
    const [still, calm, lively, busy] = levels.map((bars) => average(bars, () => true));
    expect(still).toBeLessThan(calm);
    // De certo ponto em diante é tudo animado: muda o estilo, não o número de notas.
    expect(Math.min(lively, busy)).toBeGreaterThan(calm * 1.1);
    expect(busy).toBeGreaterThan(still * 2);
    expect(average(levels[0], isPercussion)).toBe(0);
    expect(average(levels[3], isPercussion)).toBeGreaterThan(8);
  });

  it('cada cena tem uma música do começo ao fim, com a energia dela', () => {
    const random = Random.seeded(6);
    const timeline = new Timeline(random);
    const composer = new Composer(random, timeline);
    const songs = new Map<number, Set<string>>();
    for (let bar = 0; bar < 4000; bar++) {
      const { index, energy } = timeline.sceneAt(composer.nextBar().beat);
      songs.set(index, (songs.get(index) ?? new Set()).add(composer.genre));
      const genre = GENRES.find(({ name }) => name === composer.genre);
      expect(Math.abs((genre?.energy ?? NaN) - energy)).toBeLessThan(0.35);
    }
    expect([...songs.values()].filter(({ size }) => size > 1)).toEqual([]);
  });

  it('cresce com a cena: o auge tem mais notas que a chegada, e o fim é um acorde só', () => {
    const random = Random.seeded(12);
    const timeline = new Timeline(random, 0.7);
    const composer = new Composer(random, timeline);
    let [arrival, peak] = [0, 0];
    for (let bar = 0; bar < 2000; bar++) {
      const { beat, notes } = composer.nextBar();
      const { acts, startBeat, beats } = timeline.sceneAt(beat);
      const act = timeline.actAt(beat);
      if (act === acts[0]) arrival += notes.length / act.beats;
      if (act === acts[acts.length - 2]) peak += notes.length / act.beats;
      if (beat === startBeat + beats - BEATS_PER_BAR) {
        expect(
          notes.some(
            ({ instrument }) => PERCUSSION.includes(instrument) && instrument !== 'triangle',
          ),
        ).toBe(false);
      }
    }
    expect(peak).toBeGreaterThan(arrival * 1.3);
  });

  it('na pista, a subida sempre termina no refrão, com grave e batida cheia', () => {
    const bars = compose(8, 6000, 1).map(({ notes }) => notes);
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
    const composer = new Composer(random, new Timeline(random));
    const used = new Set<string>();
    for (let bar = 0; bar < 20_000; bar++) {
      composer.nextBar();
      used.add(composer.genre);
    }
    expect(GENRES.map(({ name }) => name).filter((name) => !used.has(name))).toEqual([]);
  });

  it('toca o ritmo da dança: tango no tango, valsa em três na valsa', () => {
    const random = Random.seeded(21);
    const timeline = new Timeline(random);
    const composer = new Composer(random, timeline);
    const danced = new Set<string>();
    for (let bar = 0; bar < 5000; bar++) {
      const { beat, notes } = composer.nextBar();
      const { dance } = timeline.sceneAt(beat);
      danced.add(dance);
      const genre = GENRES.find(({ name }) => name === composer.genre);
      expect(genre?.dance ?? 'party').toBe(dance);
      if (dance !== 'waltz') continue;
      // Na valsa, tudo cai em terços: nada no meio da batida.
      for (const note of notes.filter(({ instrument }) => instrument !== 'bells')) {
        const third = ((note.beat % 1) * 3) % 1;
        expect(Math.min(third, 1 - third)).toBeLessThan(0.01);
      }
    }
    expect(danced.size).toBe(4);
  });

  it('muda a cada visita', () => {
    expect(fingerprint(compose(3, 40))).not.toBe(fingerprint(compose(4, 40)));
  });
});
