import { Bag, Random } from '../show/random';
import { BEATS_PER_BAR, Timeline } from '../show/timeline';
import { GENRES, Genre } from './genres';

export type Lead =
  'musicBox' | 'flute' | 'xylophone' | 'kalimba' | 'bells' | 'ocarina' | 'whistle' | 'accordion';
export type Backing = 'marimba' | 'harp' | 'softPiano' | 'ukulele' | 'accordion';
export type Percussion = 'shaker' | 'woodblock' | 'drum' | 'clap' | 'triangle';
export type Instrument = Lead | Backing | Percussion | 'bass' | 'pad';

export interface Note {
  instrument: Instrument;
  /** Início e duração em batidas. */
  beat: number;
  beats: number;
  frequency: number;
  volume: number;
}

/** Volume de cada solista, para todos soarem parecidos. */
const LEAD_VOLUME: Record<Lead, number> = {
  musicBox: 0.24,
  flute: 0.13,
  xylophone: 0.24,
  kalimba: 0.26,
  bells: 0.17,
  ocarina: 0.15,
  whistle: 0.11,
  accordion: 0.09,
};
/** O acordeão sustenta a nota: acompanha mais baixo que os outros. */
const BACKING_VOLUME: Partial<Record<Backing, number>> = { accordion: 0.035 };

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** Escala de cinco notas: qualquer combinação soa bem, e é a base de muita cantiga. */
const PENTATONIC = [0, 2, 4, 7, 9];
/** Faixa da melodia, em degraus da pentatônica acima da tônica. */
const MELODY_RANGE = [3, 9] as const;

/** Acordes por grau (0 = tônica), um por compasso. Todas pedem para continuar. */
const PROGRESSIONS = [
  [0, 5, 3, 4],
  [0, 3, 0, 4],
  [0, 2, 3, 4],
  [0, 4, 5, 3],
  [0, 5, 1, 4],
  [5, 3, 0, 4],
  [3, 0, 1, 4],
  [0, 3, 1, 4],
  [0, 3, 5, 4],
  [3, 4, 0, 5],
];
/** Quatro compassos que voltam para casa. */
const ENDINGS = [
  [0, 3, 4, 0],
  [5, 3, 4, 0],
  [3, 4, 0, 0],
  [1, 4, 0, 0],
  [3, 0, 4, 0],
];

const FORMS = ['AABA', 'ABAB', 'AABB', 'ABAC', 'ABA', 'AABC'];

interface Motif {
  rhythm: number[];
  steps: number[];
}

/** Diferença entre a música e a tela que faz a música dar lugar a outra. */
const MAX_MISMATCH = 0.3;
/** Quanto a animação pode mudar de um compasso para o outro. */
const MAX_CHANGE_PER_BAR = 0.15;

/** Sonoridade de uma música inteira. */
interface Style {
  genre: Genre;
  leads: Bag<Lead>;
  backing: Backing;
  swing: number;
  patterns: Bag<Genre['patterns'][number]>;
}

interface Section {
  chords: number[];
  /** Notas da melodia em degraus; `null` é pausa. */
  melody: { beat: number; beats: number; step: number | null }[];
}

interface Arrangement {
  section: Section;
  lead: Lead | null;
  pattern: Genre['patterns'][number];
  harmony: boolean;
  drums: boolean;
  sparkle: boolean;
}

export const frequencyOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Sobe ou desce em oitavas até caber na região. */
const within = (midi: number, low: number): number => low + ((((midi - low) % 12) + 12) % 12);

const pitchOf = (tonic: number, step: number): number =>
  tonic + 12 * Math.floor(step / 5) + PENTATONIC[((step % 5) + 5) % 5];

const chordOf = (degree: number): number[] => [0, 2, 4].map((third) => MAJOR[(degree + third) % 7]);

/**
 * Compositor sem fim: inventa uma música atrás da outra (estilo, motivo, harmonia,
 * forma, tom e instrumentos) e entrega compasso a compasso. O movimento da tela escolhe
 * o estilo e, a cada compasso, quantas camadas tocam.
 */
export class Composer {
  private readonly progressions: Bag<number[]>;
  private readonly forms: Bag<string>;
  private style: Style;
  private tonic: number;
  /** Partes da música atual que ainda não começaram. */
  private parts: (() => Arrangement)[] = [];
  private part?: Arrangement;
  private bar = 0;
  private composedBeat = 0;
  private scene = 0;
  private intensity: number;

  /** `movement` diz quanto a tela se mexe agora, de 0 (parada) a 1 (festa). */
  constructor(
    private readonly random: Random,
    private readonly timeline: Timeline,
    private readonly movement: () => number = () => 0.4,
  ) {
    this.progressions = new Bag(random, PROGRESSIONS);
    this.forms = new Bag(random, FORMS);
    this.tonic = random.int(55, 66);
    this.intensity = movement();
    this.style = this.createStyle();
  }

  get genre(): string {
    return this.style.genre.name;
  }

  /** Próximo compasso, com as notas em ordem de início. */
  nextBar(): { beat: number; notes: Note[] } {
    const change = this.movement() - this.intensity;
    this.intensity += Math.max(-MAX_CHANGE_PER_BAR, Math.min(MAX_CHANGE_PER_BAR, change));

    if (!this.part || this.bar >= this.part.section.chords.length) {
      // Cada parte termina em repouso: bom momento para trocar de música sem corte.
      const mismatch = Math.abs(this.movement() - this.style.genre.energy);
      if (!this.parts.length || mismatch > MAX_MISMATCH) this.composeSong();
      this.part = this.parts.shift()?.() as Arrangement;
      this.bar = 0;
    }
    const beat = this.composedBeat;
    const notes = this.arrangeBar(this.part, this.bar++, beat);
    this.composedBeat += BEATS_PER_BAR;
    return { beat, notes };
  }

  /** Sorteia entre os três estilos mais próximos do movimento, sem repetir o anterior. */
  private createStyle(): Style {
    const { random } = this;
    const movement = this.movement();
    const distance = ({ energy }: Genre) => Math.abs(energy - movement);
    const [first, second, third] = GENRES.filter((genre) => genre !== this.style?.genre).sort(
      (a, b) => distance(a) - distance(b),
    );
    const near = [first, first, second, second, third].filter(
      (genre) => genre === first || distance(genre) < MAX_MISMATCH,
    );
    const genre = random.pick(near);
    return {
      genre,
      leads: new Bag(random, random.shuffle(genre.leads).slice(0, 3)),
      backing: random.pick(genre.backings),
      swing: random.pick(genre.swing),
      patterns: new Bag(random, genre.patterns),
    };
  }

  private composeSong(): void {
    const { random } = this;
    this.style = this.createStyle();
    const { index } = this.timeline.sceneAt(this.composedBeat);
    const newScene = index !== this.scene;
    this.scene = index;
    // Muda para um tom vizinho, sempre na região confortável.
    const shift = random.pick(newScene ? [-3, 3, 4, -4, 5] : [0, 2, -2, 5, -5]);
    this.tonic = 55 + ((((this.tonic + shift - 55) % 12) + 12) % 12);

    const { style } = this;
    const pattern = style.patterns.draw();
    const otherPattern = style.patterns.draw();
    // Introdução só com o acompanhamento: emenda uma música na outra.
    const intro = { chords: random.pick(PROGRESSIONS), melody: [] };
    const quiet = { lead: null, harmony: false, sparkle: false };
    // A percussão já entra na introdução das animadas, para a energia não cair.
    const drums = style.genre.energy > 0.55;
    this.parts = [() => ({ section: intro, pattern, drums, ...quiet })];

    const sections = new Map<string, Section>();
    for (const letter of this.forms.draw()) {
      this.parts.push(() => {
        const known = sections.get(letter);
        const section = known ?? this.composeSection(letter === 'A' ? 0 : 1);
        const first = !sections.size;
        sections.set(letter, section);
        return {
          section: known ? this.ornament(section) : section,
          pattern: letter === 'A' ? pattern : otherPattern,
          lead: style.leads.draw(),
          harmony: !!known && random.chance(0.6),
          drums: drums || !first,
          sparkle: random.chance(0.35),
        };
      });
    }
  }

  /** Oito compassos: pergunta, resposta e final na tônica. */
  private composeSection(lift: number): Section {
    const { random } = this;
    const chords = [...this.progressions.draw(), ...random.pick(ENDINGS)];
    const motifs = [this.createMotif(), this.createMotif(), this.createMotif()];
    const plan = random.pick([
      [0, 1, 0, 2, 0, 1, 2],
      [0, 0, 1, 2, 0, 0, 1],
      [0, 1, 2, 1, 0, 1, 2],
      [0, 1, 0, 1, 2, 2, 1],
    ]);
    const start = random.int(4, 6) + lift;

    const melody: Section['melody'] = [];
    plan.forEach((motif, bar) => {
      melody.push(...this.sing(motifs[motif], bar, chords[bar], start));
    });
    // Compasso final: repousa na tônica e respira.
    const last = plan.length * BEATS_PER_BAR;
    melody.push({ beat: last, beats: 3, step: 5 }, { beat: last + 3, beats: 1, step: null });
    return { chords, melody };
  }

  private createMotif(): Motif {
    const rhythm = this.random.pick(this.style.genre.rhythms);
    return { rhythm, steps: rhythm.map(() => this.random.pick([-2, -1, -1, 0, 1, 1, 2])) };
  }

  /** Canta um motivo sobre um acorde: tempos fortes caem em notas do acorde. */
  private sing(motif: Motif, bar: number, degree: number, start: number): Section['melody'] {
    const [low, high] = MELODY_RANGE;
    const chord = chordOf(degree);
    const belongs = (step: number) => chord.includes(PENTATONIC[((step % 5) + 5) % 5]);
    let step = start;
    let beat = bar * BEATS_PER_BAR;

    return motif.rhythm.map((beats, index) => {
      if (index) step += motif.steps[index];
      // Rebate nas bordas em vez de sair da região.
      if (step > high) step = high * 2 - step;
      if (step < low) step = low * 2 - step;
      const strong = (beat % BEATS_PER_BAR) % 2 === 0;
      if (strong && !belongs(step)) {
        const candidates = [step - 1, step + 1, step - 2, step + 2];
        step = candidates.find((other) => other >= low && other <= high && belongs(other)) ?? step;
      }
      const note = { beat, beats, step };
      beat += beats;
      return note;
    });
  }

  /** Repetição nunca é igual: divide algumas notas e passa pela vizinha. */
  private ornament(section: Section): Section {
    const [low, high] = MELODY_RANGE;
    return {
      chords: section.chords,
      melody: section.melody.flatMap((note) => {
        if (note.step === null || note.beats !== 1 || !this.random.chance(0.3)) return [note];
        const neighbor = Math.min(high, Math.max(low, note.step + this.random.pick([-1, 1])));
        return [
          { ...note, beats: 0.5 },
          { beat: note.beat + 0.5, beats: 0.5, step: neighbor },
        ];
      }),
    };
  }

  private arrangeBar(part: Arrangement, bar: number, start: number): Note[] {
    const { style, tonic, random, intensity } = this;
    const { genre, backing } = style;
    const { section, lead } = part;
    const notes: Note[] = [];
    const swing = (beat: number) => {
      const whole = Math.floor(beat);
      return beat - whole === 0.5 ? whole + style.swing : beat;
    };
    const add = (
      instrument: Instrument,
      offset: number,
      beats: number,
      midi: number,
      volume: number,
    ) => {
      const beat = start + swing(offset);
      notes.push({ instrument, beat, beats, frequency: frequencyOf(midi), volume });
    };

    const chord = chordOf(section.chords[bar]).map((semitones) => tonic + semitones);
    const voices = chord.map((midi) => within(midi, 57)).sort((a, b) => a - b);

    for (const [beat, beats, voice, from = 0] of genre.bass) {
      if (intensity < from) continue;
      add('bass', beat, beats, within(chord[voice], 43), beat ? 0.2 : 0.26);
    }
    for (const voice of voices) add('pad', 0, BEATS_PER_BAR, voice, genre.pad);
    const strum = BACKING_VOLUME[backing] ?? 0.1;
    for (const [beat, voice, from = 0] of part.pattern) {
      if (intensity >= from) add(backing, beat, 0.4, voices[voice], strum * random.range(0.8, 1.1));
    }
    if (part.sparkle && bar % 2 === 1) {
      voices.forEach((voice, index) => add('bells', 2 + index * 0.5, 0.5, voice + 24, 0.03));
    }
    if (part.drums) {
      for (const [instrument, beats, midi, volume, from] of genre.drums) {
        // Cada camada entra e sai aos poucos, conforme o movimento.
        const presence = Math.min(1, (intensity - from) / 0.15);
        if (presence <= 0) continue;
        for (const beat of beats) {
          const accent = Number.isInteger(beat) ? 1 : 0.75;
          add(instrument, beat, 0.1, midi, volume * accent * presence * random.range(0.85, 1));
        }
      }
    }
    if (lead) {
      const barStart = bar * BEATS_PER_BAR;
      for (const { beat, beats, step } of section.melody) {
        if (step === null || beat < barStart || beat >= barStart + BEATS_PER_BAR) continue;
        const volume = LEAD_VOLUME[lead] * random.range(0.9, 1);
        add(lead, beat - barStart, beats, pitchOf(tonic, step), volume);
        if (part.harmony && beats >= 1) {
          add(lead, beat - barStart, beats, pitchOf(tonic, step - 2), volume * 0.4);
        }
      }
    }
    return notes.sort((a, b) => a.beat - b.beat);
  }
}
