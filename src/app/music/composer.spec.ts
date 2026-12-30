import { Random } from '../show/random';
import { BEATS_PER_BAR } from '../show/score';
import { Timeline } from '../show/timeline';
import { Composer, Note, frequencyOf } from './composer';
import { GENRES } from './genres';
import { chordOf, modeOf, semitonesOf } from './mode';
import { MusicStyle, STYLE_KEYS } from './styles';

function compose(seed: number, bars: number, mood?: number, styles?: MusicStyle[]) {
  const random = Random.seeded(seed);
  const composer = new Composer(random, new Timeline(random, { mood, styles }));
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
      const { index, energy, genre } = timeline.sceneAt(composer.nextBar().beat);
      songs.set(index, (songs.get(index) ?? new Set()).add(composer.genre));
      expect(composer.genre).toBe(genre.name);
      expect(Math.abs(genre.energy - energy)).toBeLessThan(0.06);
    }
    expect([...songs.values()].filter(({ size }) => size > 1)).toEqual([]);
  });

  it('cresce com a cena: o auge tem mais notas que a chegada, e o fim é um acorde só', () => {
    const random = Random.seeded(12);
    const timeline = new Timeline(random, { mood: 0.7 });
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
    const bars = compose(8, 6000, undefined, ['electronic']).map(({ notes }) => notes);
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
    const composer = new Composer(random, new Timeline(random, { styles: STYLE_KEYS }));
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

  it('todo gênero tem compassos inteiros, vozes que existem e o próprio andamento', () => {
    const sum = (beats: number[]) => beats.reduce((total, one) => total + one, 0);
    const names = new Set(GENRES.map(({ name }) => name));
    expect(names.size).toBe(GENRES.length);
    for (const { name, rhythms, bass, drums, patterns, tempo, club } of GENRES) {
      for (const rhythm of rhythms) expect([name, sum(rhythm)]).toEqual([name, expect.closeTo(4)]);
      const starts = [
        ...bass.map(([beat]) => beat),
        ...drums.flatMap(([, beats]) => beats),
        ...patterns.flat().map(([beat]) => beat),
        ...(club?.riffs.flat().map(([beat]) => beat) ?? []),
      ];
      expect([name, starts.every((beat) => beat >= 0 && beat < 4)]).toEqual([name, true]);
      const voices = [...bass.map(([, , voice]) => voice), ...patterns.flat().map(([, v]) => v)];
      expect([name, voices.every((voice) => voice >= 0 && voice <= 2)]).toEqual([name, true]);
      // Do jeito que se ouve: a pista soa no dobro, e a valsa conta três por batida.
      expect(tempo[0]).toBeLessThan(tempo[1]);
      expect(tempo[0] * (club ? 2 : 1)).toBeGreaterThanOrEqual(55);
    }
  });

  it('cada estilo tem vários gêneros, e só toca os dele', () => {
    for (const style of STYLE_KEYS) {
      const own = GENRES.filter((genre) => genre.style === style);
      expect([style, own.length >= 4]).toEqual([style, true]);
      const timeline = new Timeline(Random.seeded(3), { styles: [style] });
      const heard: string[] = [];
      for (let beat = 0; heard.length < own.length * 2;) {
        const scene = timeline.sceneAt(beat);
        expect(scene.genre.style).toBe(style);
        heard.push(scene.genre.name);
        beat = scene.startBeat + scene.beats;
      }
      // Todos tocam antes de um voltar, e nunca duas vezes seguidas.
      expect(new Set(heard).size).toBe(own.length);
      expect(heard.some((name, index) => name === heard[index - 1])).toBe(false);
    }
  });

  it('no automático não há música parada nem pista no talo', () => {
    const timeline = new Timeline(Random.seeded(4));
    const styles = new Set<string>();
    for (let beat = 0, count = 0; count < 80; count++) {
      const { genre, acts, startBeat, beats, pulse } = timeline.sceneAt(beat);
      styles.add(genre.style);
      expect(genre.energy).toBeGreaterThanOrEqual(0.55);
      expect(genre.energy).toBeLessThanOrEqual(0.9);
      const heard = (60 / acts[1].secondsPerBeat) * pulse * (genre.dance === 'waltz' ? 3 : 1);
      expect(heard).toBeGreaterThan(90);
      beat = startBeat + beats;
    }
    expect(styles.size).toBeGreaterThanOrEqual(10);
  });

  it('duas músicas do mesmo gênero têm melodia, batida e baixo diferentes', () => {
    const only = GENRES.filter(({ style }) => style === 'rock');
    const seen = new Map<string, Set<string>>();
    let songs = 0;
    const timeline = new Timeline(Random.seeded(31), { styles: ['rock'] });
    for (let beat = 0; songs < only.length * 12; songs++) {
      const { genre, groove, startBeat, beats } = timeline.sceneAt(beat);
      const known = seen.get(genre.name) ?? new Set();
      seen.set(genre.name, known.add(JSON.stringify(groove)));
      beat = startBeat + beats;
    }
    for (const grooves of seen.values()) expect(grooves.size).toBeGreaterThanOrEqual(11);
  });

  it('no tom menor, a dominante usa a sensível e a melodia nunca bate com ela', () => {
    const mode = modeOf(true);
    expect(chordOf(mode, 4)).toEqual([7, 11, 2]);
    for (let step = 0; step < 12; step++) {
      expect(semitonesOf(mode, step, 4) % 12).not.toBe(10);
    }
    const heard = new Set<boolean>();
    for (let seed = 0; seed < 40; seed++) {
      const random = Random.seeded(seed);
      heard.add(modeOf(random.chance(0.5)).minor);
    }
    expect(heard.size).toBe(2);
  });

  it('muda a cada visita', () => {
    expect(fingerprint(compose(3, 40))).not.toBe(fingerprint(compose(4, 40)));
  });
});
