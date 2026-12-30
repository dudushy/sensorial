import { Bag, Random } from './random';

/** A dança e a música andam em frases de 8 batidas. */
export const PHRASE_BEATS = 8;
export const BEATS_PER_BAR = 4;
/** Quanto dura a caminhada de uma formação para a outra. */
export const TRANSITION_BEATS = 16;

/** Partes de uma música. As de pista têm subida, refrão que explode e respiro. */
export type Role = 'intro' | 'verse' | 'chorus' | 'bridge' | 'build' | 'drop' | 'break' | 'outro';

/** Tipo de dança da música inteira: decide o estilo dela, os passos e as formações. */
export type DanceStyle = 'party' | 'tango' | 'waltz' | 'ballet';

export interface Act {
  role: Role;
  startBeat: number;
  beats: number;
  startSeconds: number;
  secondsPerBeat: number;
  /** Animação desta parte, de 0 a 1: decide quem toca, quantos dançam e com que vigor. */
  level: number;
}

/** Hora de trocar de formação. */
export interface Cue {
  beat: number;
  /** Em que parte a formação nova chega ao lugar; sem ela, todos saem de cena. */
  act?: Act;
}

/** Uma cena é uma música inteira: o elenco entra na introdução e sai no final. */
export interface Scene {
  index: number;
  /** Do ninar (0) à festa (1). */
  energy: number;
  club: boolean;
  dance: DanceStyle;
  /** Contagens de dança por batida: a pista é escrita na metade do andamento que se ouve. */
  pulse: 1 | 2;
  startBeat: number;
  startSeconds: number;
  beats: number;
  acts: Act[];
  cues: Cue[];
}

/**
 * Parte da partitura: `+` no fim é entrada de gente nova. O número é a animação em relação
 * ao auge da música.
 */
type Plan = [role: Role | `${Role}+`, share: number][];

const SONGS: Plan[] = [
  [
    ['verse+', 0.3],
    ['verse', 0.42],
    ['chorus+', 0.62],
    ['verse', 0.55],
    ['chorus+', 0.82],
    ['bridge', 0.5],
    ['chorus+', 1],
    ['chorus', 1],
  ],
  [
    ['verse+', 0.28],
    ['chorus', 0.45],
    ['verse+', 0.55],
    ['chorus', 0.75],
    ['bridge+', 0.62],
    ['bridge', 0.7],
    ['chorus+', 1],
    ['chorus', 0.95],
  ],
  [
    ['verse+', 0.35],
    ['verse', 0.5],
    ['chorus+', 0.75],
    ['bridge', 0.6],
    ['verse', 0.7],
    ['chorus+', 1],
    ['chorus', 0.95],
  ],
];
const CLUB_SONGS: Plan[] = [
  [
    ['verse+', 0.35],
    ['build', 0.6],
    ['drop+', 0.85],
    ['break', 0.35],
    ['build', 0.7],
    ['drop+', 1],
    ['drop', 1],
  ],
  [
    ['verse+', 0.3],
    ['build', 0.5],
    ['drop+', 0.75],
    ['verse', 0.5],
    ['build', 0.65],
    ['drop+', 0.9],
    ['break', 0.4],
    ['build', 0.8],
    ['drop+', 1],
  ],
  [
    ['verse+', 0.3],
    ['verse', 0.45],
    ['build', 0.6],
    ['drop+', 0.85],
    ['drop', 0.9],
    ['break', 0.35],
    ['build', 0.7],
    ['drop+', 1],
  ],
];

const BEATS: Record<Role, number> = {
  intro: TRANSITION_BEATS,
  verse: 32,
  chorus: 32,
  bridge: 32,
  build: 16,
  drop: 32,
  break: 16,
  // Uma frase para o passo final, a caminhada para fora e o último acorde soando.
  outro: 24,
};
/** Frase final antes de o elenco sair. */
const BOW_BEATS = PHRASE_BEATS;

/** Climas das músicas, em rodízio: quase todas animadas, com um respiro de vez em quando. */
const ENERGIES = [0.18, 0.36, 0.5, 0.6, 0.68, 0.74, 0.8, 0.86, 0.92, 0.96, 1];
/** Daqui para cima, pode ser música de pista. */
const CLUB_ENERGY = 0.65;
/** Danças de salão e de teatro: em que climas cabem e com que frequência. */
const SPECIAL_DANCES: { dance: DanceStyle; from: number; to: number; chance: number }[] = [
  { dance: 'waltz', from: 0.3, to: 0.62, chance: 0.4 },
  { dance: 'ballet', from: 0.3, to: 0.7, chance: 0.4 },
  { dance: 'tango', from: 0.55, to: 0.88, chance: 0.3 },
];

/**
 * Batidas por minuto, da música mais calma à mais animada. A pista soa no dobro do que está
 * escrito, e cada batida da valsa é um compasso inteiro de três tempos.
 */
const TEMPO: Record<DanceStyle | 'club', readonly [number, number]> = {
  party: [98, 126],
  club: [66, 75],
  tango: [112, 120],
  waltz: [58, 64],
  ballet: [86, 98],
};
const TEMPO_VARIATION = 1.5;
/** Quanto a música acelera da introdução ao auge. */
const PUSH = { start: 0.95, peak: 1.04, end: 0.88 };

/** Música mais curta que isto não vale começar perto do fim marcado. */
const SHORTEST_SONG_SECONDS = 100;
/** Parte que entra quando a última música precisa ser mais longa. */
const FILLERS: Plan = [
  ['chorus', 0.6],
  ['verse', 0.5],
];

const between = (low: number, high: number, share: number) => low + (high - low) * share;

const roleOf = (name: string) => name.replace('+', '') as Role;
const paceOf = (role: Role, share: number) =>
  role === 'outro' ? PUSH.end : between(PUSH.start, PUSH.peak, share);

/** Duração da música a uma batida por minuto. */
const lengthOf = (plan: Plan): number =>
  plan.reduce(
    (sum, [name, share]) => sum + (BEATS[roleOf(name)] * 60) / paceOf(roleOf(name), share),
    0,
  );

/** Tira ou repete partes do meio, sem mexer na chegada, no auge e na despedida. */
function fit(plan: Plan, length: number): Plan {
  const [intro, ...middle] = plan;
  const outro = middle.pop() as Plan[number];
  const whole = (): Plan => [intro, ...middle, outro];
  const miss = () => Math.abs(lengthOf(whole()) - length);
  for (;;) {
    const before = miss();
    const old = [...middle];
    if (lengthOf(whole()) < length) middle.splice(1, 0, FILLERS[middle.length % 2]);
    else if (middle.length > 2) middle.splice(1, 1);
    else if (middle.length === 2) {
      // Só o auge, e o elenco chega junto com ele.
      const [name, share] = middle[1];
      middle.splice(0, 2, [`${roleOf(name)}+`, share]);
    } else return whole();
    if (miss() >= before) return [intro, ...old, outro];
  }
}

/** Escreve a partitura que a música e a dança seguem juntas. */
export class Score {
  private readonly energies: Bag<number>;
  private readonly songs: Bag<Plan>;
  private readonly clubSongs: Bag<Plan>;
  private last = NaN;

  constructor(
    private readonly random: Random,
    /** Clima fixo, para quem quer só um. */
    private readonly mood?: number,
    /** Instante em que uma música tem que acabar, para um vídeo ter fim. */
    private readonly ending = Infinity,
  ) {
    this.energies = new Bag(random, ENERGIES);
    this.songs = new Bag(random, SONGS);
    this.clubSongs = new Bag(random, CLUB_SONGS);
  }

  write(index: number, startBeat: number, startSeconds: number): Scene {
    const { random } = this;
    const energy = this.mood ?? this.drawEnergy();
    this.last = energy;
    const dance = this.drawDance(energy);
    const club = dance === 'party' && energy >= CLUB_ENERGY && random.chance(0.55);
    let plan: Plan = [
      ['intro', 0.15],
      ...(club ? this.clubSongs : this.songs).draw(),
      ['outro', 0.2],
    ];
    const peak = between(0.3, 1, energy);
    const floor = peak * 0.4;
    let tempo =
      between(...TEMPO[club ? 'club' : dance], energy) +
      random.range(-TEMPO_VARIATION, TEMPO_VARIATION);

    const left = this.ending - startSeconds;
    // A música depois do fim começa nele, a menos de um arredondamento.
    if (left > 1 && left - lengthOf(plan) / tempo < SHORTEST_SONG_SECONDS) {
      plan = fit(plan, left * tempo);
      tempo = lengthOf(plan) / left;
    }

    const acts: Act[] = [];
    const cues: Cue[] = [{ beat: startBeat }];
    let [beat, seconds] = [startBeat, startSeconds];
    for (const [name, share] of plan) {
      const role = roleOf(name);
      const act: Act = {
        role,
        startBeat: beat,
        beats: BEATS[role],
        startSeconds: seconds,
        secondsPerBeat: 60 / (tempo * paceOf(role, share)),
        level: between(floor, peak, share),
      };
      acts.push(act);
      // Os novos caminham durante o fim da parte anterior e chegam junto com esta.
      if (name.endsWith('+')) {
        if (acts.length === 2) cues[0].act = act;
        else cues.push({ beat: beat - TRANSITION_BEATS, act });
      }
      if (role === 'outro') cues.push({ beat: beat + BOW_BEATS });
      beat += act.beats;
      seconds += act.beats * act.secondsPerBeat;
    }
    const beats = beat - startBeat;
    const pulse = club ? 2 : 1;
    return { index, energy, club, dance, pulse, startBeat, startSeconds, beats, acts, cues };
  }

  private drawDance(energy: number): DanceStyle {
    const { random } = this;
    const special = random
      .shuffle(SPECIAL_DANCES)
      .find(({ from, to, chance }) => energy >= from && energy <= to && random.chance(chance));
    return special?.dance ?? 'party';
  }

  /** Uma música bem diferente da anterior deixa a troca de cena clara. */
  private drawEnergy(): number {
    let energy = this.energies.draw();
    // Quem abre o show não é nem o ninar nem a festa.
    while (Number.isNaN(this.last) && (energy < 0.55 || energy > 0.9))
      energy = this.energies.draw();
    for (let tries = 0; tries < 3 && Math.abs(energy - this.last) < 0.15; tries++) {
      energy = this.energies.draw();
    }
    return energy;
  }
}
