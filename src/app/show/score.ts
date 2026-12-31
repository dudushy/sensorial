import { GENRES, Genre } from '../music/genres';
import { AUTOMATIC, MusicStyle, STYLE_KEYS } from '../music/styles';
import { Groove, createGroove } from '../music/variation';
import { Hits, hitsOf } from './pulse';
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
  genre: Genre;
  /** Batida e baixo só desta música. */
  groove: Groove;
  /** Os tempos fortes que se ouvem: luzes e objetos pulsam neles. */
  hits: Hits;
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
  // Abre já no refrão.
  [
    ['chorus+', 0.5],
    ['verse', 0.45],
    ['verse+', 0.6],
    ['chorus', 0.8],
    ['bridge', 0.5],
    ['verse+', 0.7],
    ['chorus+', 0.95],
    ['chorus', 1],
  ],
  // Cresce sem parar, sem respiro no meio.
  [
    ['verse+', 0.3],
    ['verse+', 0.5],
    ['chorus', 0.65],
    ['verse', 0.7],
    ['chorus+', 0.85],
    ['bridge', 0.8],
    ['chorus+', 1],
  ],
  // Duas pontes, com um tema novo em cada volta.
  [
    ['verse+', 0.4],
    ['chorus+', 0.7],
    ['bridge', 0.5],
    ['chorus', 0.75],
    ['verse+', 0.6],
    ['bridge', 0.45],
    ['chorus+', 0.95],
    ['chorus', 1],
  ],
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
/** O áudio é agendado um pouco antes de tocar: o que já foi não pode mudar. */
export const LOOKAHEAD_BEATS = 10;
/** Frase final antes de o elenco sair. */
const BOW_BEATS = PHRASE_BEATS;
/** Despedida de quem trocou de estilo e está esperando: só o tempo de o elenco sair. */
const SHORT_OUTRO_BEATS = TRANSITION_BEATS;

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

/** O que a pessoa, um vídeo ou um teste pede da partitura. */
export interface Request {
  /** Estilos de música; vazio é a mistura animada. */
  styles?: readonly MusicStyle[];
  /** Clima fixo, do ninar (0) à festa (1). */
  mood?: number;
  /** Instante em que uma música tem que acabar, para um vídeo ter fim. */
  ending?: number;
}

/** Quantos gêneros disputam um clima fixo, e a que distância dele podem estar. */
const NEAR = { count: 8, distance: 0.12 };
/** Quem abre o show não é nem o ninar nem a festa. */
const OPENING = { least: 0.6, most: 0.88, tries: 12 };
const ENERGY_VARIATION = 0.04;

/** Escreve a partitura que a música e a dança seguem juntas. */
export class Score {
  private readonly songs: Bag<Plan>;
  private readonly clubSongs: Bag<Plan>;
  private styles!: Bag<Bag<Genre>>;
  private repertoire!: Set<Genre>;
  private last?: Genre;

  constructor(
    private readonly random: Random,
    private readonly request: Request = {},
  ) {
    this.songs = new Bag(random, SONGS);
    this.clubSongs = new Bag(random, CLUB_SONGS);
    this.choose(request.styles ?? []);
  }

  /** Muda os estilos das próximas músicas. */
  choose(styles: readonly MusicStyle[]): void {
    const { random } = this;
    const allowed = this.genresFor(styles);
    this.repertoire = new Set(allowed);
    // Um rodízio de estilos, e em cada um o dos gêneros: estilo com mais gêneros não toca mais.
    const groups = STYLE_KEYS.map((key) => allowed.filter(({ style }) => style === key));
    this.styles = new Bag(
      random,
      groups.filter(({ length }) => length).map((genres) => new Bag(random, genres)),
    );
  }

  /** Se o gênero está entre os que podem tocar. */
  plays(genre: Genre): boolean {
    return this.repertoire.has(genre);
  }

  private genresFor(styles: readonly MusicStyle[]): Genre[] {
    const { mood } = this.request;
    if (mood !== undefined) {
      const away = ({ energy }: Genre) => Math.abs(energy - mood);
      const sorted = [...GENRES].sort((a, b) => away(a) - away(b)).slice(0, NEAR.count);
      return sorted.filter((genre, index) => !index || away(genre) < NEAR.distance);
    }
    if (styles.length) return GENRES.filter(({ style }) => styles.includes(style));
    return GENRES.filter(({ energy }) => energy >= AUTOMATIC.least && energy <= AUTOMATIC.most);
  }

  write(index: number, startBeat: number, startSeconds: number): Scene {
    const { random } = this;
    const genre = this.drawGenre();
    const spread = random.range(-ENERGY_VARIATION, ENERGY_VARIATION);
    const energy = this.request.mood ?? Math.min(1, Math.max(0, genre.energy + spread));
    const dance = genre.dance ?? 'party';
    const club = !!genre.club;
    let plan: Plan = [
      ['intro', 0.15],
      ...(club ? this.clubSongs : this.songs).draw(),
      ['outro', 0.2],
    ];
    const peak = between(0.3, 1, energy);
    const floor = peak * 0.4;
    let tempo = random.range(...genre.tempo);

    const left = (this.request.ending ?? Infinity) - startSeconds;
    // A música depois do fim começa nele, a menos de um arredondamento.
    if (left > 1 && left - lengthOf(plan) / tempo < SHORTEST_SONG_SECONDS) {
      // Entre os andamentos do gênero, o que precisa de menos ajuste para acabar na hora.
      const whole = plan;
      const [low, high] = genre.tempo;
      const fits = [tempo, low, between(low, high, 0.5), high].map((wanted) => {
        const fitted = fit(whole, left * wanted);
        const needed = lengthOf(fitted) / left;
        const miss = Math.max(low / needed, needed / high, 1);
        return { fitted, needed, miss };
      });
      const best = fits.reduce((one, other) => (other.miss < one.miss ? other : one));
      plan = best.fitted;
      tempo = best.needed;
    }

    const acts: Act[] = [];
    const cues: Cue[] = [{ beat: startBeat }];
    let beat = startBeat,
      seconds = startSeconds;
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
    const groove = createGroove(genre, random);
    const hits = hitsOf(genre, groove);
    return {
      ...{ index, genre, groove, hits, energy, club, dance, pulse },
      ...{ startBeat, startSeconds, beats, acts, cues },
    };
  }

  private drawGenre(): Genre {
    let genre = this.styles.draw().draw();
    const { least, most, tries } = OPENING;
    const wrong = () =>
      this.last ? genre === this.last : genre.energy < least || genre.energy > most;
    if (this.request.mood === undefined) {
      for (let turn = 0; turn < tries && wrong(); turn++) genre = this.styles.draw().draw();
    }
    this.last = genre;
    return genre;
  }
}

/**
 * Encerra uma música antes da hora: a parte atual acaba em `beat`, e dali o elenco se despede
 * em uma versão curta do final. `now` é a batida que se ouve: as deixas que já passaram ficam.
 */
export function wrapUp(scene: Scene, now: number): void {
  const heard = Math.max(now, scene.startBeat);
  const cues = scene.cues.filter((cue) => cue.beat <= heard);
  const arriving = cues[cues.length - 1].act;
  // Já estão saindo.
  if (!arriving) return;
  const phrases = Math.ceil((now + LOOKAHEAD_BEATS - scene.startBeat) / PHRASE_BEATS);
  // Quem está a caminho chega ao lugar antes de se despedir.
  const beat = Math.max(
    scene.startBeat + phrases * PHRASE_BEATS,
    arriving.startBeat + PHRASE_BEATS,
  );
  const outro = scene.acts[scene.acts.length - 1];
  if (beat >= outro.startBeat) return;
  const acts = scene.acts.filter((act) => act.startBeat < beat);
  const last = acts[acts.length - 1];
  last.beats = beat - last.startBeat;
  Object.assign(outro, {
    startBeat: beat,
    beats: SHORT_OUTRO_BEATS,
    secondsPerBeat: last.secondsPerBeat,
    startSeconds: last.startSeconds + last.beats * last.secondsPerBeat,
  });
  scene.acts = [...acts, outro];
  scene.cues = [...cues, { beat }];
  scene.beats = beat + outro.beats - scene.startBeat;
}
