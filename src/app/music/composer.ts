import { Bag, Random } from '../show/random';
import { BEATS_PER_BAR, Timeline } from '../show/timeline';

export const LEADS = ['musicBox', 'flute', 'xylophone', 'kalimba', 'bells', 'ocarina'] as const;
export const BACKINGS = ['marimba', 'harp', 'softPiano'] as const;
type Lead = (typeof LEADS)[number];
type Backing = (typeof BACKINGS)[number];
export type Instrument = Lead | Backing | 'bass' | 'pad' | 'shaker' | 'woodblock';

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
};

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

const RHYTHMS = [
  [1, 1, 1, 1],
  [1, 1, 0.5, 0.5, 1],
  [1.5, 0.5, 1, 1],
  [2, 1, 1],
  [1, 1, 2],
  [0.5, 0.5, 1, 0.5, 0.5, 1],
  [2, 2],
  [1.5, 0.5, 2],
  [1, 0.5, 0.5, 1, 1],
  [0.5, 0.5, 1, 2],
  [1, 2, 1],
  [3, 1],
];

/** Desenhos do acompanhamento: [batida, voz do acorde]. */
const PATTERNS: [number, number][][] = [
  // quebrado nas batidas fracas
  [
    [1, 0],
    [1.5, 1],
    [3, 0],
    [3.5, 1],
  ],
  // sobe
  [
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 1],
  ],
  // caixinha de música
  [
    [0, 0],
    [0.5, 1],
    [1, 2],
    [1.5, 1],
    [2, 0],
    [2.5, 1],
    [3, 2],
    [3.5, 1],
  ],
  // valsa preguiçosa
  [
    [1, 1],
    [1, 2],
    [3, 1],
    [3, 2],
  ],
  // desce
  [
    [0.5, 2],
    [1, 1],
    [1.5, 0],
    [2.5, 2],
    [3, 1],
    [3.5, 0],
  ],
  // bem espaçado
  [
    [0, 0],
    [2, 2],
    [3, 1],
  ],
];

const FORMS = ['AABA', 'ABAB', 'AABB', 'ABAC', 'ABA', 'AABC'];

interface Motif {
  rhythm: number[];
  steps: number[];
}

/** Sonoridade de uma cena inteira. */
interface Style {
  scene: number;
  leads: Bag<Lead>;
  backing: Backing;
  /** Onde cai a segunda metade da batida: 0,5 é reto, 0,67 balança. */
  swing: number;
  percussion: 'none' | 'shaker' | 'woodblock' | 'both';
  padVolume: number;
}

interface Section {
  chords: number[];
  /** Notas da melodia em degraus; `null` é pausa. */
  melody: { beat: number; beats: number; step: number | null }[];
}

interface Arrangement {
  lead: Lead | null;
  harmony: boolean;
  percussion: boolean;
  sparkle: boolean;
}

export const frequencyOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Sobe ou desce em oitavas até caber na região. */
const within = (midi: number, low: number): number => low + ((((midi - low) % 12) + 12) % 12);

const pitchOf = (tonic: number, step: number): number =>
  tonic + 12 * Math.floor(step / 5) + PENTATONIC[((step % 5) + 5) % 5];

const chordOf = (degree: number): number[] => [0, 2, 4].map((third) => MAJOR[(degree + third) % 7]);

/**
 * Compositor sem fim: inventa uma música atrás da outra (motivo, harmonia, forma,
 * tom e instrumentos) e entrega compasso a compasso.
 */
export class Composer {
  private readonly progressions: Bag<number[]>;
  private readonly forms: Bag<string>;
  private style: Style;
  private tonic: number;
  private bars: Note[][] = [];
  private nextBeat = 0;
  private composedBeat = 0;

  constructor(
    private readonly random: Random,
    private readonly timeline: Timeline,
  ) {
    this.progressions = new Bag(random, PROGRESSIONS);
    this.forms = new Bag(random, FORMS);
    this.tonic = random.int(55, 66);
    this.style = this.createStyle(0);
  }

  /** Próximo compasso, com as notas em ordem de início. */
  nextBar(): { beat: number; notes: Note[] } {
    if (!this.bars.length) this.composeSong();
    const beat = this.nextBeat;
    this.nextBeat += BEATS_PER_BAR;
    return { beat, notes: this.bars.shift() ?? [] };
  }

  private createStyle(scene: number): Style {
    const { random } = this;
    return {
      scene,
      leads: new Bag(random, random.shuffle(LEADS).slice(0, 3)),
      backing: random.pick(BACKINGS),
      swing: random.pick([0.5, 0.5, 0.6, 0.667]),
      percussion: random.pick(['none', 'shaker', 'shaker', 'woodblock', 'both'] as const),
      padVolume: random.range(0.02, 0.04),
    };
  }

  private composeSong(): void {
    const { random } = this;
    const scene = this.timeline.sceneAt(this.composedBeat).index;
    const newScene = scene !== this.style.scene;
    if (newScene) this.style = this.createStyle(scene);
    // Muda para um tom vizinho, sempre na região confortável.
    const shift = random.pick(newScene ? [-3, 3, 4, -4, 5] : [0, 2, -2, 5, -5]);
    this.tonic = 55 + ((((this.tonic + shift - 55) % 12) + 12) % 12);

    const sections = new Map<string, Section>();
    const patterns = new Bag(random, PATTERNS);
    const pattern = patterns.draw();
    const otherPattern = patterns.draw();

    // Introdução só com o acompanhamento: emenda uma música na outra.
    const intro = { chords: random.pick(PROGRESSIONS), melody: [] };
    const quiet = { lead: null, harmony: false, percussion: false, sparkle: false };
    this.arrange(intro, pattern, quiet);

    const seen = new Set<string>();
    for (const letter of this.forms.draw()) {
      let section = sections.get(letter);
      if (!section) {
        section = this.composeSection(letter === 'A' ? 0 : 1);
        sections.set(letter, section);
      }
      const repeated = seen.has(letter);
      seen.add(letter);
      this.arrange(
        repeated ? this.ornament(section) : section,
        letter === 'A' ? pattern : otherPattern,
        {
          lead: this.style.leads.draw(),
          harmony: repeated && random.chance(0.6),
          percussion: seen.size > 1 || repeated,
          sparkle: random.chance(0.35),
        },
      );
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
    const rhythm = this.random.pick(RHYTHMS);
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

  private arrange(section: Section, pattern: [number, number][], options: Arrangement): void {
    const { style, tonic, random } = this;
    const { lead } = options;
    const swing = (beat: number) => {
      const whole = Math.floor(beat);
      return beat - whole === 0.5 ? whole + style.swing : beat;
    };

    section.chords.forEach((degree, bar) => {
      const start = this.composedBeat;
      const notes: Note[] = [];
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
      const [root, third, fifth] = chordOf(degree).map((semitones) => tonic + semitones);
      const voices = [root, third, fifth].map((midi) => within(midi, 57)).sort((a, b) => a - b);

      add('bass', 0, 2, within(root, 43), 0.27);
      if (random.chance(0.75)) add('bass', 2, 1.5, within(random.pick([root, fifth]), 43), 0.2);
      for (const voice of voices) add('pad', 0, BEATS_PER_BAR, voice, style.padVolume);
      for (const [offset, voice] of pattern) {
        const volume = 0.11 * random.range(0.8, 1.1);
        add(style.backing, offset, 0.5, voices[voice], volume);
      }
      if (options.sparkle && bar % 2 === 1) {
        voices.forEach((voice, index) => add('bells', 2 + index * 0.5, 0.5, voice + 24, 0.03));
      }
      if (options.percussion && style.percussion !== 'none') {
        if (style.percussion !== 'woodblock') {
          for (let beat = 0; beat < BEATS_PER_BAR; beat++) {
            add('shaker', beat + 0.5, 0.1, 69, beat % 2 ? 0.022 : 0.014);
          }
        }
        if (style.percussion !== 'shaker') {
          add('woodblock', 1, 0.1, 79, 0.05);
          add('woodblock', 3, 0.1, 76, 0.05);
        }
      }
      if (lead) {
        const barStart = bar * BEATS_PER_BAR;
        for (const { beat, beats, step } of section.melody) {
          if (step === null || beat < barStart || beat >= barStart + BEATS_PER_BAR) continue;
          const volume = LEAD_VOLUME[lead] * random.range(0.9, 1);
          add(lead, beat - barStart, beats, pitchOf(tonic, step), volume);
          if (options.harmony && beats >= 1) {
            add(lead, beat - barStart, beats, pitchOf(tonic, step - 2), volume * 0.4);
          }
        }
      }
      this.bars.push(notes.sort((a, b) => a.beat - b.beat));
      this.composedBeat += BEATS_PER_BAR;
    });
  }
}
