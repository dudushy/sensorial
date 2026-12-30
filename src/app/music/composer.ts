import { Bag, Random } from '../show/random';
import { Act, BEATS_PER_BAR } from '../show/score';
import type { Timeline } from '../show/timeline';
import { Club, ClubRole, Drop, createDrop, playClubBar } from './club';
import type { Genre } from './genres';
import { Mode, chordOf, modeOf, semitonesOf } from './mode';
import { THIRD } from './patterns';
import type { Groove } from './variation';

export type Lead =
  | 'musicBox'
  | 'flute'
  | 'xylophone'
  | 'kalimba'
  | 'bells'
  | 'ocarina'
  | 'whistle'
  | 'accordion'
  | 'strings'
  | 'brass'
  | 'piano'
  | 'epiano'
  | 'harpsichord'
  | 'banjo'
  | 'clarinet'
  | 'steelDrum'
  | 'organ'
  | 'guitar'
  | 'chip'
  | 'squareLead'
  | 'synthPluck'
  | 'vox';
export type Backing =
  | 'marimba'
  | 'harp'
  | 'softPiano'
  | 'piano'
  | 'epiano'
  | 'harpsichord'
  | 'banjo'
  | 'steelDrum'
  | 'organ'
  | 'chip'
  | 'ukulele'
  | 'accordion'
  | 'guitar'
  | 'strings'
  | 'synthPluck';
export type Percussion =
  | 'shaker'
  | 'woodblock'
  | 'drum'
  | 'clap'
  | 'triangle'
  | 'kick'
  | 'snare'
  | 'snap'
  | 'hat'
  | 'openHat'
  | 'crash';
/** Sons de pista de dança que não são melodia nem batida. */
export type Electronic = 'sub' | 'synthBass' | 'wobble' | 'growl' | 'supersaw' | 'riser' | 'impact';
export type Instrument = Lead | Backing | Percussion | Electronic | 'bass' | 'pad';

export interface Note {
  instrument: Instrument;
  /** Início e duração em batidas. */
  beat: number;
  beats: number;
  frequency: number;
  volume: number;
  /** Vezes por batida em que o filtro do baixo abre e fecha. */
  wobble?: number;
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
  strings: 0.09,
  brass: 0.07,
  piano: 0.21,
  epiano: 0.22,
  harpsichord: 0.09,
  banjo: 0.15,
  clarinet: 0.11,
  steelDrum: 0.18,
  organ: 0.09,
  guitar: 0.06,
  chip: 0.05,
  squareLead: 0.05,
  synthPluck: 0.1,
  vox: 0.12,
};
/** Sons mais cheios acompanham mais baixo que os outros. */
const BACKING_VOLUME: Partial<Record<Backing, number>> = {
  accordion: 0.035,
  guitar: 0.04,
  strings: 0.035,
  synthPluck: 0.05,
  piano: 0.095,
  epiano: 0.08,
  harpsichord: 0.035,
  banjo: 0.055,
  steelDrum: 0.08,
  organ: 0.03,
  chip: 0.02,
};

/** Desce de degrau em degrau até a tônica, com notas cada vez mais longas. */
const FAREWELL_MELODY: [beat: number, beats: number, above: number][] = [
  [0, 2, 3],
  [2, 2, 2],
  [4, 4, 3],
  [8, 2, 2],
  [10, 2, 1],
  [12, 4, 2],
  [16, 4, 1],
  [20, 4, 0],
];

interface Motif {
  rhythm: number[];
  steps: number[];
}

/** Daqui para cima, a bateria do estilo tem prato e virada. */
const LOUD_GENRE = 0.62;
const FILL = [2.5, 2.75, 3, 3.25, 3.5, 3.75];
const TRIPLE_FILL = [2, 2 + THIRD, 2 + 2 * THIRD, 3, 3 + THIRD, 3 + 2 * THIRD];
/** Quantos ritmos do gênero a melodia de uma música usa: poucos, para ela ter cara própria. */
const RHYTHMS_PER_SONG = 4;
/** Quanto a animação pode mudar de um compasso para o outro. */
const MAX_CHANGE_PER_BAR = 0.15;

/** Sonoridade de uma música inteira. */
interface Style {
  genre: Genre;
  groove: Groove;
  mode: Mode;
  rhythms: number[][];
  leads: Bag<Lead>;
  backing: Backing;
  swing: number;
  patterns: Bag<Genre['patterns'][number]>;
  drop?: Drop;
}

/** O que se repete dentro de uma música: é o que a faz ser reconhecida. */
interface Song {
  verse: Section;
  chorus: Section;
  bridge: Section;
  patterns: [verse: Genre['patterns'][number], chorus: Genre['patterns'][number]];
  /** Solo do refrão, sempre o mesmo. */
  hook: Lead;
  /** Semitons que o último refrão sobe. */
  lift: number;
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
  /** Parte de uma música de pista. */
  role?: ClubRole;
  /** Semitons acima do tom, para o último refrão crescer. */
  lift?: number;
  /** O último compasso é só o acorde final, soando. */
  farewell?: boolean;
}

export const frequencyOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Sobe ou desce em oitavas até caber na região. */
const within = (midi: number, low: number): number => low + ((((midi - low) % 12) + 12) % 12);

/**
 * Compositor sem fim: inventa uma música atrás da outra (estilo, motivo, harmonia,
 * tom e instrumentos) e entrega compasso a compasso. Segue a mesma partitura da dança: uma
 * música por cena, com as partes, a energia e o andamento dela.
 */
export class Composer {
  private style: Style;
  private tonic: number;
  private progressions!: Bag<number[]>;
  private song!: Song;
  private part!: Arrangement;
  private composedBeat = 0;
  private scene = -1;
  private intensity: number;

  constructor(
    private readonly random: Random,
    private readonly timeline: Timeline,
  ) {
    this.tonic = random.int(55, 66);
    this.intensity = timeline.actAt(0).level;
    this.style = this.createStyle(0);
  }

  get genre(): string {
    return this.style.genre.name;
  }

  /** Próximo compasso, com as notas em ordem de início. */
  nextBar(): { beat: number; notes: Note[] } {
    const beat = this.composedBeat;
    const act = this.timeline.actAt(beat);
    const { index } = this.timeline.sceneAt(beat);
    if (index !== this.scene) {
      this.scene = index;
      this.intensity = act.level;
      this.composeSong(beat);
    }
    const change = act.level - this.intensity;
    this.intensity += Math.max(-MAX_CHANGE_PER_BAR, Math.min(MAX_CHANGE_PER_BAR, change));

    const bar = (beat - act.startBeat) / BEATS_PER_BAR;
    if (!bar) this.part = this.arrange(act);
    const notes = this.arrangeBar(this.part, bar, beat);
    this.composedBeat += BEATS_PER_BAR;
    return { beat, notes };
  }

  /** O som da música da cena: o gênero e a batida vêm da partitura, e o resto é sorteado. */
  private createStyle(beat: number): Style {
    const { random } = this;
    const { genre, groove } = this.timeline.sceneAt(beat);
    const mode = modeOf(random.chance(genre.minor ?? 0), genre.diatonic);
    this.progressions = new Bag(random, mode.progressions);
    return {
      genre,
      groove,
      mode,
      rhythms: random.shuffle(genre.rhythms).slice(0, RHYTHMS_PER_SONG),
      leads: new Bag(random, random.shuffle(genre.leads).slice(0, 3)),
      backing: random.pick(genre.backings),
      swing: random.pick(genre.swing),
      patterns: new Bag(random, genre.patterns),
      drop: genre.club && createDrop(genre.club, random),
    };
  }

  private composeSong(beat: number): void {
    const { random } = this;
    this.style = this.createStyle(beat);
    const { style } = this;
    // Tom novo, sempre na região confortável.
    this.tonic = 55 + ((((this.tonic + random.pick([-3, 3, 4, -4, 5]) - 55) % 12) + 12) % 12);

    const chorus = this.composeSection(1);
    if (style.genre.club) {
      // Quatro compassos que se repetem: em pouco tempo dá para cantar junto.
      const half = 4 * BEATS_PER_BAR;
      const loop = chorus.chords.slice(0, 4);
      const phrase = chorus.melody.filter((note) => note.beat < half);
      chorus.chords = [...loop, ...loop];
      chorus.melody = [...phrase, ...phrase.map((note) => ({ ...note, beat: note.beat + half }))];
    }
    this.song = {
      verse: this.composeSection(0),
      chorus,
      bridge: this.composeSection(1),
      patterns: [style.patterns.draw(), style.patterns.draw()],
      hook: style.genre.club ? random.pick(style.genre.club.hooks) : style.leads.draw(),
      lift: random.chance(0.6) ? 2 : 0,
    };
  }

  /** Quem toca o quê em cada parte. O último refrão é o mais cheio, e pode subir de tom. */
  private arrange({ role, level, startBeat, beats }: Act): Arrangement {
    const { random, style, song } = this;
    const { verse, chorus, bridge, patterns, hook, lift } = song;
    const { acts } = this.timeline.sceneAt(startBeat);
    const place = acts.findIndex((act) => act.startBeat === startBeat);
    const known = acts.slice(0, place).some((act) => act.role === role);
    const last = place === acts.length - 2;
    const loud = level > 0.5;
    const quiet = { lead: null, harmony: false, drums: false, sparkle: false };
    const sung = (section: Section) => (known ? this.ornament(section) : section);

    switch (role) {
      case 'intro':
        // Só o acompanhamento, enquanto os primeiros chegam. Nas animadas, já com a batida.
        return {
          ...quiet,
          section: { chords: random.pick(style.mode.progressions), melody: [] },
          pattern: patterns[0],
          drums: style.genre.energy > 0.55,
        };
      case 'build':
        return {
          ...quiet,
          section: { chords: random.pick(style.mode.rising), melody: [] },
          pattern: patterns[0],
          role,
        };
      case 'drop':
        return {
          ...quiet,
          section: chorus,
          pattern: patterns[1],
          lead: hook,
          harmony: known,
          role,
          lift: last ? lift : 0,
        };
      case 'break': {
        const half = 4 * BEATS_PER_BAR;
        return {
          ...quiet,
          section: {
            chords: chorus.chords.slice(0, 4),
            melody: chorus.melody.filter(({ beat }) => beat < half),
          },
          pattern: patterns[1],
          lead: style.leads.draw(),
          sparkle: true,
          role,
        };
      }
      case 'outro':
        return {
          ...quiet,
          section: this.composeFarewell(beats),
          pattern: patterns[0],
          lead: hook,
          farewell: true,
        };
      default:
        return {
          section: sung(role === 'chorus' ? chorus : role === 'bridge' ? bridge : verse),
          pattern: patterns[role === 'verse' ? 0 : 1],
          lead: role === 'chorus' ? hook : style.leads.draw(),
          harmony: role === 'chorus' && (known || loud),
          drums: true,
          sparkle: random.chance(0.4),
          role: style.genre.club && 'verse',
          lift: role === 'chorus' && last ? lift : 0,
        };
    }
  }

  /** Oito compassos: pergunta, resposta e final na tônica. */
  private composeSection(lift: number): Section {
    const { random } = this;
    const { mode } = this.style;
    const home = mode.scale.length;
    const chords = [...this.progressions.draw(), ...random.pick(mode.endings)];
    const motifs = [this.createMotif(), this.createMotif(), this.createMotif()];
    const plan = random.pick([
      [0, 1, 0, 2, 0, 1, 2],
      [0, 0, 1, 2, 0, 0, 1],
      [0, 1, 2, 1, 0, 1, 2],
      [0, 1, 0, 1, 2, 2, 1],
    ]);
    const start = random.int(home - 1, home + 1) + lift;

    const melody: Section['melody'] = [];
    plan.forEach((motif, bar) => {
      melody.push(...this.sing(motifs[motif], bar, chords[bar], start));
    });
    // Compasso final: repousa na tônica e respira.
    const last = plan.length * BEATS_PER_BAR;
    melody.push({ beat: last, beats: 3, step: home }, { beat: last + 3, beats: 1, step: null });
    return { chords, melody };
  }

  private createMotif(): Motif {
    const rhythm = this.random.pick(this.style.rhythms);
    return { rhythm, steps: rhythm.map(() => this.random.pick([-2, -1, -1, 0, 1, 1, 2])) };
  }

  /** Canta um motivo sobre um acorde: tempos fortes caem em notas do acorde. */
  private sing(motif: Motif, bar: number, degree: number, start: number): Section['melody'] {
    const [low, high] = this.style.mode.range;
    let step = start;
    let beat = bar * BEATS_PER_BAR;

    return motif.rhythm.map((beats, index) => {
      if (index) step += motif.steps[index];
      // Rebate nas bordas em vez de sair da região.
      if (step > high) step = high * 2 - step;
      if (step < low) step = low * 2 - step;
      const strong = (beat % BEATS_PER_BAR) % 2 === 0;
      if (strong) step = this.settle(step, degree);
      const note = { beat, beats, step };
      beat += beats;
      return note;
    });
  }

  /** A nota do acorde mais próxima deste degrau, dentro da região. */
  private settle(step: number, degree: number): number {
    const { mode } = this.style;
    const [low, high] = mode.range;
    const chord = chordOf(mode, degree);
    return (
      [step, step - 1, step + 1, step - 2, step + 2].find(
        (other) =>
          other >= low && other <= high && chord.includes(semitonesOf(mode, other, degree) % 12),
      ) ?? step
    );
  }

  /** A despedida: a mesma descida, apoiada nos acordes de cada tom. A curta é só o fim dela. */
  private composeFarewell(length: number): Section {
    const { mode } = this.style;
    const chords = this.random.pick(mode.farewells);
    const home = mode.scale.length;
    const melody = FAREWELL_MELODY.map(([beat, beats, above]) => {
      const step = home + Math.round((above * home) / 5);
      return { beat, beats, step: this.settle(step, chords[Math.floor(beat / BEATS_PER_BAR)]) };
    });
    const skipped = chords.length * BEATS_PER_BAR - length;
    return {
      chords: chords.slice(skipped / BEATS_PER_BAR),
      melody: melody
        .filter(({ beat }) => beat >= skipped)
        .map((note) => ({ ...note, beat: note.beat - skipped })),
    };
  }

  /** Repetição nunca é igual: divide algumas notas e passa pela vizinha. */
  private ornament(section: Section): Section {
    const { genre, mode } = this.style;
    const [low, high] = mode.range;
    // Na valsa e na jiga, a batida se divide em três, e não em duas.
    const split = genre.triple ? 2 / 3 : 0.5;
    return {
      chords: section.chords,
      melody: section.melody.flatMap((note) => {
        if (note.step === null || note.beats !== 1 || !this.random.chance(0.3)) return [note];
        const neighbor = Math.min(high, Math.max(low, note.step + this.random.pick([-1, 1])));
        return [
          { ...note, beats: split },
          { beat: note.beat + split, beats: 1 - split, step: neighbor },
        ];
      }),
    };
  }

  private arrangeBar(part: Arrangement, bar: number, start: number): Note[] {
    const { style, random, intensity } = this;
    const { genre, groove, mode, backing } = style;
    const { section, lead, role } = part;
    const tonic = this.tonic + (part.lift ?? 0);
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
      wobble?: number,
    ) => {
      const beat = start + swing(offset);
      notes.push({ instrument, beat, beats, frequency: frequencyOf(midi), volume, wobble });
    };

    const degree = section.chords[bar];
    const chord = chordOf(mode, degree).map((semitones) => tonic + semitones);
    const colors = genre.rich
      ? chordOf(mode, degree, true).map((semitones) => tonic + semitones)
      : chord;
    const voices = colors.map((midi) => within(midi, 57)).sort((a, b) => a - b);

    if (part.farewell && bar === section.chords.length - 1) {
      // Último acorde, arpejado como caixinha de música, que fica soando.
      add('bass', 0, 4, within(chord[0], 43), 0.24);
      voices.forEach((voice, index) => {
        add('pad', 0, 6, voice, genre.pad * 1.3);
        add('bells', index * 0.5, 4, voice + 12, 0.06);
      });
    } else if (genre.club && style.drop && role) {
      // A oitava do baixo entra como quarta nota, para os saltos.
      const low = chord.map((midi) => within(midi, 43));
      const bars = section.chords.length;
      const { club } = genre;
      const { drop } = style;
      low.push(low[0] + 12);
      playClubBar({ club, role, drop, bar, bars, low, voices, random, add });
    }
    // Na subida e no refrão, o baixo é o da pista.
    const plainBass = role !== 'build' && role !== 'drop';
    for (const [beat, beats, voice, from = 0] of plainBass ? groove.bass[bar % 2] : []) {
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
      for (const [instrument, beats, midi, volume, from] of bar % 4 === 3
        ? groove.turn
        : groove.drums) {
        // Cada camada entra e sai aos poucos, conforme o movimento.
        const presence = Math.min(1, (intensity - from) / 0.15);
        if (presence <= 0) continue;
        for (const beat of beats) {
          const accent = Number.isInteger(beat) ? 1 : 0.75;
          add(instrument, beat, 0.1, midi, volume * accent * presence * random.range(0.85, 1));
        }
      }
    }
    // Prato na entrada de cada parte agitada e virada de bateria antes da próxima.
    if (part.drums && !genre.club && genre.energy > LOUD_GENRE && intensity > 0.45) {
      if (!bar && part.lead) add('crash', 0, 3, 96, 0.035 * intensity);
      if (part.lead && bar === section.chords.length - 1) {
        (genre.triple ? TRIPLE_FILL : FILL).forEach((beat, index) => {
          add(
            index % 3 === 2 ? 'drum' : 'snare',
            beat,
            0.2,
            index % 3 === 2 ? 48 : 57,
            0.05 + index * 0.014,
          );
        });
      }
    }
    const answering = role === 'drop' && genre.club?.answers && bar % 2 === 0;
    if (lead && !answering) {
      const barStart = bar * BEATS_PER_BAR;
      for (const { beat, beats, step } of section.melody) {
        if (step === null || beat < barStart || beat >= barStart + BEATS_PER_BAR) continue;
        const volume = LEAD_VOLUME[lead] * random.range(0.9, 1);
        add(lead, beat - barStart, beats, tonic + semitonesOf(mode, step, degree), volume);
        if (part.harmony && beats >= 1) {
          add(
            lead,
            beat - barStart,
            beats,
            tonic + semitonesOf(mode, step - 2, degree),
            volume * 0.4,
          );
        }
      }
    }
    return notes.sort((a, b) => a.beat - b.beat);
  }
}
