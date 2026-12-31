import { Bag, Random } from '../show/random';
import { PHRASE_BEATS, TRANSITION_BEATS } from '../show/score';
import type { DanceStyle, Role } from '../show/score';
import type { MusicStyle } from '../music/styles';
import type { Timeline } from '../show/timeline';
import {
  FORMATIONS,
  FORMATION_KINDS,
  Formation,
  FormationKind,
  MAX_ACTORS,
  Spot,
} from './formations';
import { colorClash } from './colors';
import { Look, createLook } from './looks';
import { CHARACTERS, Family, castFor } from './cast';
import { TONES } from './tones';
import { smooth } from './easing';
import type { Arms } from './gestures';
import {
  DANCE_FINALES,
  DANCE_STEPS,
  FAVORITES,
  MOVE_ENERGY,
  Move,
  MoveKind,
  Pose,
  RESTING,
  WATCHING,
  WATCHING_GESTURE,
  armsOf,
  poseOf,
  randomMove,
} from './moves';
import { DANCE_STAGES, STYLE_STAGES, STAGES, StageKind } from './stage';

/** Quantos dançam da parte mais calma de um ninar ao auge de uma festa. */
const CROWD = { fewest: 2, most: MAX_ACTORS };
/** Sorteios até achar uma formação com quase o número de lugares pedido. */
const FORMATION_TRIES = 30;
/** Quem fica entre uma música e outra, quando o palco não pode esvaziar. */
const INTERLUDE_LEVEL = 0.1;
/** Palco cheio, para testar o aparelho. */
const REHEARSAL_LEVEL = 0.75;
/** Partes que explodem: o grupo inteiro abre com o mesmo giro grande. */
const BURSTS: readonly Role[] = ['chorus', 'drop'];

/** Como os personagens combinam os passos entre si. */
const ENSEMBLES = [
  /** Todas iguais. */
  'unison',
  /** A metade direita espelha a esquerda. */
  'mirror',
  /** Vizinhas em sentidos opostos. */
  'partners',
  /** Uma começa depois da outra, na ordem da fila. */
  'canon',
  /** Onda que atravessa a tela. */
  'ripple',
  /** Onda que se abre do centro para fora. */
  'bloom',
  /** Dois grupos, cada um com os próprios passos. */
  'alternate',
  /** Um grupo dança enquanto o outro balança e espera a vez. */
  'callAndResponse',
  /** Cada uma por si. */
  'free',
] as const;
type Ensemble = (typeof ENSEMBLES)[number];
/** No palco, o grupo dança junto: nada de cada um por si. */
const STAGE_ENSEMBLES: readonly Ensemble[] = [
  ...(['unison', 'mirror', 'unison', 'partners', 'canon', 'callAndResponse'] as const),
];

/** Chance de cada dança ser de pé no palco; nas outras, o grupo flutua e dá cambalhotas. */
const STAGE_SHARE: Record<DanceStyle, number> = {
  party: 0.6,
  tango: 0.8,
  waltz: 0.65,
  ballet: 0.65,
};
/** A parte da música também pesa: a explosão pede voo, e a estrofe, passos no chão. */
const STAGE_MOOD: Partial<Record<Role, number>> = {
  verse: 1.25,
  bridge: 1.25,
  drop: 0.6,
  break: 0.6,
  intro: 0.7,
};
/** Chance de o número do palco ser um dos típicos do estilo da música. */
const TYPICAL_STAGE = 0.6;
/**
 * Contraste: quanto a chance muda depois de tantas danças seguidas no chão ou no ar. O show não
 * fica preso em nenhum dos dois.
 */
const AFTER_STAGE = [1, 0.85, 0.4, 0];
const AFTER_FLIGHT = [1, 1, 1.7, 3];

/** Balanço de todos no tempo da música, em fração da altura. */
const GROOVE = 0.05;
/** Antes de o refrão explodir, o grupo se agacha; e estica de uma vez quando ele chega. */
const CROUCH = { depth: 0.13, beats: 4, release: 0.6 };

/**
 * Partes em que o coro sai e o palco fica com um só: a chance de cada uma. É o contraste que faz
 * a volta do grupo ter graça.
 */
const SOLOS: Partial<Record<Role, number>> = { break: 0.6, bridge: 0.45, intro: 0.35 };
/**
 * Entradas e saídas uma a uma: no máximo tantas batidas entre o primeiro e o último, e tantas
 * entre um e o seguinte. O último chega junto com a parte nova da música.
 */
const STAGGER = { most: 8, step: 1.5 };
/** Entre quantas famílias a trupe escolhe as três de cores mais distantes. */
const TROUPE_CHOICES = 8;
/** Chance de alguém do coro vir em outra versão da mesma família: inteiro, cortado, em fatia. */
const VARIANT = 0.25;

/** Papel no elenco: quem tem o destaque, ou um dos dois grupos do coro. */
type Part = 'star' | 0 | 1;

/** Elenco de uma música: poucos personagens, repetidos com pequenas diferenças. */
interface Troupe {
  families: Record<Part, Family>;
  /** A versão que quase todos de cada papel usam. */
  faces: Record<Part, number>;
}

/** Ordem dos passos na coreografia: o refrão volta, e o público reconhece. */
const ROUTINES = ['AABB', 'ABAB', 'ABAC', 'AABA', 'ABCB', 'AABC', 'ABBA'];
/** Quanto a onda demora para atravessar o grupo, em batidas. */
const WAVE_BEATS = 6;

/** Tempo para o movimento medido acompanhar o palco, em batidas. */
const MOVEMENT_SMOOTHING_BEATS = 4;

interface Dance {
  /** Parte da música em que a formação chega ao lugar; sem ela, todos saem de cena. */
  role?: Role;
  formation: Formation;
  kind: FormationKind | StageKind;
  style: DanceStyle;
  width: number;
  height: number;
  startBeat: number;
  endBeat: number;
  ensemble: Ensemble;
  canonStep: number;
  /** Lugares da formação na chegada, para as ondas e os espelhos. */
  spots: Spot[];
  routine: string;
  /** Passos da coreografia, por letra e grupo, sorteados no primeiro uso. */
  steps: Map<string, Move>;
  /** Grupo do coro que dança esta parte, quando ela não pede os dois. */
  chorus: 0 | 1;
}

interface Actor {
  look: Look;
  part: Part;
  /** Quando começa a andar para o lugar novo, depois da troca, e quanto a caminhada dura. */
  delay: number;
  walk: number;
  /** Lugar na dança atual e na anterior; -1 é fora da tela. */
  slot: number;
  previousSlot: number;
  /** Ponto fora da tela por onde entra ou sai. */
  wing: Spot;
  move: Move;
  moveStart: number;
  moveBeats: number;
  offstage: boolean;
  /** O que a cena recebe dele a cada quadro: o mesmo objeto, reescrito. */
  performer?: Performer;
}

export interface Performer {
  look: Look;
  x: number;
  y: number;
  size: number;
  pose: Pose;
  axis: Move['axis'];
  /** Progresso do passo atual, de 0 a 1. */
  progress: number;
  arms: Arms;
  /** Para onde olha, em radianos. */
  yaw: number;
  /** De 0, na beira do palco, a 1, no fundo. */
  depth: number;
  /** É o destaque deste instante: a luz vai atrás dele. */
  featured: boolean;
}

/** Quantos da fila disputam a vaga pela cor. */
const COLOR_CHOICES = 6;

/**
 * Monta o show sem fim: sorteia formação, elenco e passos, e leva os personagens
 * de uma dança para a outra sem corte.
 */
export class Choreographer {
  /** Densidade do palco: multiplica quantos personagens a música pede. */
  density = 1;
  /**
   * Entre uma música e outra ainda fica gente em cena, e o elenco se renova aos poucos. É para
   * quando não há mais nada para ver.
   */
  gapless = false;
  /** Só quem se destaca no preto. */
  /** Se algumas danças são de pé no palco. */
  private staged = true;
  private readonly actors: Actor[] = [];
  private readonly formationBag: Bag<FormationKind>;
  private readonly ensembleBag: Bag<Ensemble>;
  /** Danças seguidas no chão (positivo) ou no ar (negativo). */
  private streak = 0;
  private readonly stageEnsembleBag: Bag<Ensemble>;
  private readonly stageBags: Record<DanceStyle, Bag<StageKind>>;
  private measured?: { movement: number; beat: number };
  /** Famílias da cena que ainda não entraram nesta rodada. */
  private cast: Family[] = [];
  private queue: Family[] = [];
  private troupe!: Troupe;
  /** Danças criadas: os dois grupos do coro se revezam. */
  private dances = 0;
  private current: Dance;
  private previous?: Dance;
  /** Posições congeladas quando a tela gira no meio de uma dança. */
  private snapshot?: Spot[];

  constructor(
    private readonly random: Random,
    private readonly timeline: Timeline,
    private width: number,
    private height: number,
  ) {
    this.formationBag = new Bag(random, FORMATION_KINDS);
    this.ensembleBag = new Bag(random, ENSEMBLES);
    this.stageEnsembleBag = new Bag(random, STAGE_ENSEMBLES);
    const stages = (style: DanceStyle) => new Bag(random, DANCE_STAGES[style]);
    this.stageBags = {
      party: stages('party'),
      tango: stages('tango'),
      waltz: stages('waltz'),
      ballet: stages('ballet'),
    };
    this.gatherCast();
    this.current = this.createDance(0);
    for (let index = 0; index < MAX_ACTORS; index++) {
      const part: Part = index ? (index % 2 ? 0 : 1) : 'star';
      this.actors.push({
        look: this.drawLook(part),
        part,
        delay: 0,
        walk: TRANSITION_BEATS,
        slot: index < this.current.formation.count ? index : -1,
        previousSlot: -1,
        wing: { x: -width, y: height / 2, size: 1, room: { x: 0, up: 0 } },
        move: randomMove(random),
        moveStart: 0,
        moveBeats: 0,
        offstage: true,
      });
    }
  }

  get formationKind(): FormationKind | StageKind {
    return this.current.kind;
  }

  /** Quanto o chão do palco aparece, de 0 a 1: só quando alguém pisa nele. */
  groundAt(beat: number): number {
    const at = (dance?: Dance) => Number(!!dance?.formation.grounded && dance.formation.count > 0);
    const progress = smooth((beat - this.current.startBeat) / TRANSITION_BEATS);
    // Na despedida o chão fica até o último sair, e some.
    return at(this.previous) * (1 - progress) + at(this.current) * progress;
  }

  /** Quanto o palco se mexe, de 0 a 1, com transição suave. */
  get movement(): number {
    return this.measured?.movement ?? this.timeline.actAt(0).level;
  }

  /** Quem espera fora da tela, para as malhas ficarem prontas antes da estreia. */
  get waiting(): number[] {
    return this.actors.filter(({ offstage }) => offstage).map(({ look }) => look.species);
  }

  /** O mesmo que `waiting`, escrito em uma lista de quem chama. */
  collectWaiting(out: number[]): void {
    for (let index = 0; index < this.actors.length; index++) {
      const actor = this.actors[index];
      if (actor.offstage) out.push(actor.look.species);
    }
  }

  /** Os personagens que esperam fora da tela, com roupa e tudo, para já ficarem montados. */
  collectWaitingLooks(out: Look[]): void {
    for (let index = 0; index < this.actors.length; index++) {
      const actor = this.actors[index];
      if (actor.offstage) out.push(actor.look);
    }
  }

  /** Quem está na primeira formação. */
  get opening(): number[] {
    return this.actors.filter(({ slot }) => slot !== -1).map(({ look }) => look.species);
  }

  /**
   * Recomeça o show com a densidade atual e o mesmo elenco. Só antes de ele começar.
   * Com `crowded`, o palco fica cheio, para medir o aparelho no pior momento.
   */
  restart(crowded = false): void {
    // Os ensaios do teste do aparelho não contam como danças que já passaram.
    this.streak = 0;
    this.current = this.createDance(0, crowded ? REHEARSAL_LEVEL : undefined, crowded);
    this.previous = undefined;
    this.actors.forEach((actor, index) =>
      Object.assign(actor, {
        slot: index < this.current.formation.count ? index : -1,
        previousSlot: -1,
        delay: 0,
        walk: TRANSITION_BEATS,
        moveStart: 0,
        moveBeats: 0,
        offstage: true,
      }),
    );
  }

  /** Liga ou desliga as danças no chão. Quem está nele sai voando na hora. */
  allowFloor(staged: boolean, beat: number): void {
    if (staged === this.staged) return;
    this.staged = staged;
    // Com chão, o elenco é uma trupe; sem ele, cada um é diferente. Quem espera fora já troca.
    for (const actor of this.actors)
      if (actor.offstage) actor.look = this.drawLook(actor.part, actor);
    if (!staged && this.current.formation.grounded) this.nextDance(beat);
  }

  /** Tela cheia só estica as posições; girar o aparelho pede uma formação nova. */
  resize(width: number, height: number, beat: number): void {
    if (!width || !height || (width === this.width && height === this.height)) return;
    const before = this.width / this.height;
    const after = width / height;
    this.width = width;
    this.height = height;
    if (Math.max(before / after, after / before) < 1.3) return;

    const spots = this.actors.map((actor) => this.homeOf(actor, beat));
    this.nextDance(beat);
    this.snapshot = spots;
  }

  private readonly stage: Performer[] = [];

  /**
   * Estado do palco em uma batida. Deve ser chamado com o tempo sempre avançando. A lista e os
   * itens dela são reaproveitados: valem até a próxima chamada.
   */
  stageAt(beat: number): Performer[] {
    // A pessoa trocou o estilo da música: esta dança acaba antes do previsto.
    const until = this.timeline.untilAt(this.current.startBeat);
    if (until < this.current.endBeat) this.current.endBeat = Math.max(until, beat);
    while (beat >= this.current.endBeat) this.nextDance(this.current.endBeat);

    const { stage } = this;
    stage.length = 0;
    const ground = this.groundAt(beat);
    const groove = this.grooveAt(beat);
    const { formation, startBeat } = this.current;
    // O destaque só vale no chão, e depois de todos chegarem.
    const settled = !!formation.grounded && beat >= startBeat + TRANSITION_BEATS;
    const soloist = settled ? (formation.soloistAt?.(beat) ?? formation.lead ?? -1) : -1;
    let energy = 0;
    for (let index = 0; index < this.actors.length; index++) {
      const actor = this.actors[index];
      while (beat >= actor.moveStart + actor.moveBeats) this.nextMove(actor);
      const home = this.homeOf(actor, beat);
      const offstage = this.isOffstage(home);
      if (offstage) {
        // Troca escondida: quem volta é sempre outro.
        if (!actor.offstage) actor.look = this.drawLook(actor.part, actor);
      } else {
        energy += MOVE_ENERGY[actor.move.kind] * (0.6 + 0.4 * actor.move.amount);
        const progress = (beat - actor.moveStart) / actor.moveBeats;
        // Quem está no chão tem os pés no lugar marcado, seja do tamanho que for.
        const size = home.size * actor.look.scale;
        const { pulse } = this.timeline.sceneAt(actor.moveStart);
        const counts = Math.max(4, Math.round(actor.moveBeats * pulse));
        const pose = poseOf(actor.move, progress, home.room, size, counts);
        pose.scaleX *= 1 + groove * 0.5;
        pose.scaleY *= 1 - groove;
        // No chão, o corpo se inclina a partir dos pés, e não da barriga.
        pose.dx += ground * Math.sin(pose.angle) * size * 0.36;
        const arms = armsOf(actor.move, progress, counts);
        const y = home.y + ((home.size - size) / 2) * ground;
        const performer = (actor.performer ??= {
          look: actor.look,
          x: 0,
          y: 0.5,
          size: 0.5,
          pose,
          axis: actor.move.axis,
          progress: 0.5,
          arms,
          yaw: 0.5,
          depth: 0.5,
          featured: false,
        });
        performer.look = actor.look;
        performer.x = home.x;
        performer.y = y;
        performer.size = size;
        performer.pose = pose;
        performer.axis = actor.move.axis;
        performer.progress = progress;
        performer.arms = arms;
        performer.yaw = home.yaw ?? 0;
        performer.depth = home.depth ?? 0;
        performer.featured = actor.slot !== -1 && actor.slot === soloist;
        stage.push(performer);
      }
      actor.offstage = offstage;
    }
    this.measure(energy, stage.length, beat);
    return stage;
  }

  /** Quanto o grupo está agachado: um pouco em cada tempo forte, e muito antes do refrão. */
  private grooveAt(beat: number): number {
    const { timeline } = this;
    const act = timeline.actAt(beat);
    const { pulse } = timeline.sceneAt(beat);
    const bob = (0.5 + 0.5 * Math.cos(2 * Math.PI * beat * pulse)) * GROOVE * act.level;
    const { depth, beats, release } = CROUCH;
    const into = beat - act.startBeat;
    if (act.role === 'build') return bob + depth * smooth((into - act.beats + beats) / beats);
    if (act.role === 'drop' && timeline.actAt(act.startBeat - 1).role === 'build') {
      return bob + depth * (1 - smooth(into / release));
    }
    return bob;
  }

  private measure(energy: number, count: number, beat: number): void {
    // Com mais personagens em cena, os mesmos passos agitam mais a tela.
    const crowd = 0.8 + 0.2 * Math.min(1, count / 8);
    const raw = count ? (energy / count) * crowd : 0;
    const movement = Math.min(1, Math.max(0, (raw - 0.25) / 0.55));
    const before = (this.measured ??= { movement, beat });
    const weight = 1 - Math.exp((before.beat - beat) / MOVEMENT_SMOOTHING_BEATS);
    before.movement += (movement - before.movement) * Math.max(0, weight);
    before.beat = beat;
  }

  /** A cena acabou: quem espera fora já é da próxima, e quem sai volta como outro. */
  private renewCast(): void {
    this.gatherCast();
    for (const actor of this.actors) {
      if (actor.offstage) actor.look = this.drawLook(actor.part, actor);
    }
  }

  private gatherCast(): void {
    const { random } = this;
    this.cast = castFor(random);
    this.queue = [];
    // Poucos personagens, mas de cores bem diferentes: o palco continua colorido.
    const choices = random.shuffle([...this.cast]).slice(0, TROUPE_CHOICES);
    const toneOf = ({ members: [species] }: Family) => TONES[CHARACTERS[species].name] ?? null;
    const picked: Family[] = [];
    for (let part = 0; part < 3; part++) {
      const clash = (family: Family) =>
        picked.reduce((sum, other) => sum + colorClash(toneOf(family), toneOf(other)), 0);
      const left = choices.filter((family) => !picked.includes(family));
      if (!left.length) break;
      picked.push(left.reduce((one, other) => (clash(other) < clash(one) ? other : one)));
    }
    const [star, first = star, second = first] = picked;
    const families: Troupe['families'] = { star, 0: first, 1: second };
    const face = (family: Family) => random.pick(family.members);
    this.troupe = { families, faces: { star: face(star), 0: face(first), 1: face(second) } };
  }

  /** Alguém da trupe: o mesmo personagem dos colegas, com outra roupa, outro tom e outro tamanho. */
  private troupeLook(part: Part): Look {
    const { random, troupe } = this;
    const varied = part !== 'star' && random.chance(VARIANT);
    const species = varied ? random.pick(troupe.families[part].members) : troupe.faces[part];
    return createLook(random, species);
  }

  /**
   * O próximo da fila, em uma das versões: inteiro, cortado, descascado... Entre os primeiros,
   * entra o de cor mais diferente de quem já está no palco.
   */
  private drawLook(part: Part, leaving?: Actor): Look {
    const { random } = this;
    if (this.staged) return this.troupeLook(part);
    if (this.queue.length < COLOR_CHOICES) {
      const waiting = new Set(this.queue);
      const again = this.cast.filter((family) => !waiting.has(family));
      this.queue.push(...random.shuffle(again));
    }
    const others = this.actors.filter((actor) => actor !== leaving);
    const crowded = (look: Look) =>
      others.reduce(
        (sum, { look: other, slot }) =>
          sum + colorClash(look.hue, other.hue) * (slot < 0 ? 0.3 : 1),
        0,
      );
    const choices = this.queue.slice(0, COLOR_CHOICES).map((family) => {
      const look = createLook(random, random.pick(family.members));
      // Repetir alguém que já está em cena é pior que repetir a cor.
      const twins = others.filter(({ look: { species } }) => family.members.includes(species));
      const twin = twins.reduce((sum, { slot }) => sum + (slot < 0 ? 15 : 20), 0);
      return { family, look, clash: crowded(look) + twin };
    });
    const best = choices.reduce((one, other) => (other.clash < one.clash ? other : one));
    this.queue.splice(this.queue.indexOf(best.family), 1);
    return best.look;
  }

  private createDance(startBeat: number, crowd?: number, rehearsal = false): Dance {
    const { act, until } = this.timeline.cueAt(startBeat);
    const arrival = startBeat + TRANSITION_BEATS;
    const { dance: style, genre } = this.timeline.sceneAt(startBeat);
    const { kind, formation } = this.createFormation(
      style,
      crowd ?? act?.level ?? (this.gapless ? INTERLUDE_LEVEL : undefined),
      act?.role,
      genre.style,
      rehearsal,
    );
    return {
      role: act?.role,
      kind,
      style,
      formation,
      spots: Array.from({ length: formation.count }, (_, slot) =>
        formation.spotAt(slot, arrival, arrival),
      ),
      routine: this.random.pick(ROUTINES),
      width: this.width,
      height: this.height,
      startBeat,
      endBeat: until,
      ensemble: (formation.grounded ? this.stageEnsembleBag : this.ensembleBag).draw(),
      canonStep: this.random.pick([0.5, 1, 2, 3]),
      steps: new Map(),
      chorus: this.dances++ % 2 ? 1 : 0,
    };
  }

  /** Formação com os lugares que a parte da música pede. Sem parte, é a saída: ninguém fica. */
  private createFormation(
    style: DanceStyle,
    level?: number,
    role?: Role,
    music?: MusicStyle,
    /** O teste do aparelho é sempre no chão, que é onde há reflexo: o momento mais pesado. */
    rehearsal = false,
  ): { kind: FormationKind | StageKind; formation: Formation } {
    const { density, formationBag, random } = this;
    const create = (kind: FormationKind) => ({
      kind,
      formation: FORMATIONS[kind](this.width, this.height, random),
    });
    if (level === undefined) {
      const { kind, formation } = this.current;
      return { kind, formation: { ...formation, count: 0 } };
    }
    // Aparelho fraco: menos gente em cena é o que mais alivia, sem perder nitidez.
    const { fewest, most } = CROWD;
    const wanted = Math.min(most, Math.max(fewest, (fewest + (most - fewest) * level) * density));
    const past = this.streak > 0 ? AFTER_STAGE : AFTER_FLIGHT;
    const contrast = past[Math.min(past.length - 1, Math.abs(this.streak))];
    const share = this.staged ? STAGE_SHARE[style] : 0;
    if (share && contrast && !rehearsal && role && random.chance(SOLOS[role] ?? 0)) {
      this.streak = Math.max(0, this.streak) + 1;
      return { kind: 'spotlight', formation: STAGES.spotlight(this.width, this.height, random, 1) };
    }
    const grounded =
      (rehearsal && share > 0) ||
      random.chance(share * ((role && STAGE_MOOD[role]) ?? 1) * contrast);
    this.streak = grounded ? Math.max(0, this.streak) + 1 : Math.min(0, this.streak) - 1;
    if (grounded) {
      const typical = style === 'party' && music && STYLE_STAGES[music];
      const kind =
        typical && random.chance(TYPICAL_STAGE)
          ? random.pick(typical)
          : this.stageBags[style].draw();
      return { kind, formation: STAGES[kind](this.width, this.height, random, wanted) };
    }
    // Uma pessoa a mais só passa se o aparelho aguenta.
    const miss = ({ formation: { count } }: { formation: Formation }) =>
      count > wanted ? (count - wanted) * (density < 1 ? 3 : 1) : wanted - count;
    let best = create(formationBag.draw());
    for (let tries = 0; tries < FORMATION_TRIES && miss(best) > 2; tries++) {
      const option = create(formationBag.draw());
      if (miss(option) < miss(best)) best = option;
    }
    return best;
  }

  private nextDance(beat: number): void {
    const before = this.actors.map((actor) => this.homeOf(actor, beat));
    // Troca no meio da caminhada: cada um sai de onde está, e não do lugar que não alcançou.
    const walking = this.previous && beat < this.current.startBeat + TRANSITION_BEATS;
    this.previous = this.current;
    this.snapshot = walking ? before : undefined;
    this.current = this.createDance(beat);
    // A despedida é a única dança sem parte.
    if (!this.current.role) this.renewCast();

    const arrival = beat + TRANSITION_BEATS;
    const free = new Set(this.actors.keys());
    for (const actor of this.actors) {
      actor.previousSlot = actor.slot;
      actor.slot = -1;
    }
    // Cada lugar chama o personagem mais próximo, mas às vezes prefere um de fora.
    const slots = this.random.shuffle([...Array(this.current.formation.count).keys()]);
    for (const slot of slots) {
      const spot = this.spotIn(this.current, slot, arrival, arrival);
      const wantsNew = this.random.chance(0.3);
      const wanted = this.partFor(this.current, slot);
      let best = -1;
      let bestCost = Infinity;
      for (const index of free) {
        const from = before[index];
        const outside = this.isOffstage(from);
        // Papel trocado custa mais que buscar alguém fora da tela.
        const miscast = wanted === undefined || this.actors[index].part === wanted ? 0 : 1;
        const cost =
          (outside
            ? (wantsNew ? 0 : this.width + this.height) + index * 1e-3
            : Math.hypot(from.x - spot.x, from.y - spot.y)) +
          miscast * 3 * (this.width + this.height);
        if (cost < bestCost) [best, bestCost] = [index, cost];
      }
      free.delete(best);
      const actor = this.actors[best];
      actor.slot = slot;
      if (actor.previousSlot === -1) actor.wing = this.wingFor(spot);
    }
    for (const index of free) {
      const actor = this.actors[index];
      if (actor.previousSlot !== -1) actor.wing = this.wingFor(before[index]);
    }
    this.stagger(before, arrival);
  }

  /** O papel que um lugar pede; no modo sem chão, nenhum: cada um é diferente. */
  private partFor(dance: Dance, slot: number): Part | undefined {
    if (!this.staged) return undefined;
    const { formation, ensemble } = dance;
    if (slot === (formation.lead ?? 0)) return 'star';
    const divided = ensemble === 'alternate' || ensemble === 'callAndResponse';
    return formation.paired || divided ? (slot % 2 ? 1 : 0) : dance.chorus;
  }

  /**
   * Quem entra e quem sai vai um de cada vez, em fila: primeiro entra quem anda mais, e primeiro
   * sai quem está mais perto da coxia.
   */
  private stagger(before: Spot[], arrival: number): void {
    const far = (from: Spot, to: Spot) => Math.hypot(from.x - to.x, from.y - to.y);
    const entering: { actor: Actor; distance: number }[] = [];
    const leaving: { actor: Actor; distance: number }[] = [];
    this.actors.forEach((actor, index) => {
      actor.delay = 0;
      actor.walk = TRANSITION_BEATS;
      if (this.snapshot || (actor.slot === -1) === (actor.previousSlot === -1)) return;
      if (actor.slot === -1) leaving.push({ actor, distance: far(before[index], actor.wing) });
      else {
        const spot = this.spotIn(this.current, actor.slot, arrival, arrival);
        entering.push({ actor, distance: -far(actor.wing, spot) });
      }
    });
    for (const line of [entering, leaving]) {
      if (line.length < 2) continue;
      line.sort((one, other) => one.distance - other.distance);
      const spread = Math.min(STAGGER.most, STAGGER.step * (line.length - 1));
      line.forEach(({ actor }, order) => {
        actor.delay = (spread * order) / (line.length - 1);
        actor.walk = TRANSITION_BEATS - spread;
      });
    }
  }

  /** Ponto fora da tela mais perto de um lugar. */
  private wingFor(spot: Spot): Spot {
    const { width, height } = this;
    const x = Math.min(width, Math.max(0, spot.x));
    const y = Math.min(height, Math.max(0, spot.y));
    const outside = spot.size * 0.9;
    const exits = [
      { distance: x, x: -outside, y },
      { distance: width - x, x: width + outside, y },
      // Do palco se sai andando, pelas coxias.
      ...(spot.depth === undefined
        ? [
            { distance: y, x, y: -outside },
            { distance: height - y, x, y: height + outside },
          ]
        : []),
    ].sort((a, b) => a.distance - b.distance);
    const [{ x: exitX, y: exitY }] = exits;
    return { ...spot, x: exitX, y: exitY, room: { x: 0, up: 0 } };
  }

  private isOffstage({ x, y, size }: Spot): boolean {
    const margin = size * 0.75;
    return x < -margin || x > this.width + margin || y < -margin || y > this.height + margin;
  }

  private spotIn(dance: Dance, slot: number, beat: number, wrapBeat: number): Spot {
    const spot = dance.formation.spotAt(slot, beat, wrapBeat);
    const scaleX = this.width / dance.width;
    const scaleY = this.height / dance.height;
    if (scaleX === 1 && scaleY === 1) return spot;
    return {
      ...spot,
      x: spot.x * scaleX,
      y: spot.y * scaleY,
      size: spot.size * Math.min(scaleX, scaleY),
      room: { x: spot.room.x * scaleX, up: spot.room.up * scaleY },
    };
  }

  /** Lugar de repouso do personagem, já com a caminhada entre as formações. */
  private homeOf(actor: Actor, beat: number): Spot {
    const { startBeat } = this.current;
    const arrival = startBeat + TRANSITION_BEATS;
    const to =
      actor.slot === -1
        ? actor.wing
        : this.spotIn(
            this.current,
            actor.slot,
            beat,
            this.previous ? Math.max(beat, arrival) : beat,
          );
    if (!this.previous || beat >= arrival) return to;

    const from =
      this.snapshot?.[this.actors.indexOf(actor)] ??
      (actor.previousSlot === -1
        ? actor.wing
        : this.spotIn(this.previous, actor.previousSlot, beat, startBeat));
    const progress = smooth((beat - startBeat - actor.delay) / actor.walk);
    const blend = (a: number, b: number) => a + (b - a) * progress;
    return {
      x: blend(from.x, to.x),
      y: blend(from.y, to.y),
      size: blend(from.size, to.size),
      yaw: blend(from.yaw ?? 0, to.yaw ?? 0),
      depth: blend(from.depth ?? to.depth ?? 0, to.depth ?? from.depth ?? 0),
      room: { x: blend(from.room.x, to.room.x), up: blend(from.room.up, to.room.up) },
    };
  }

  private nextMove(actor: Actor): void {
    const dance = this.current;
    const slot = Math.max(0, actor.slot);
    const start = actor.moveStart + actor.moveBeats;
    // Alonga um pouco o passo para entrar no tempo do grupo, em vez de pular a contagem.
    const offset = this.offsetFor(dance, slot);
    const wait = (((offset - start) % PHRASE_BEATS) + PHRASE_BEATS) % PHRASE_BEATS;

    actor.move = this.stepFor(dance, actor, slot, Math.round((start - offset) / PHRASE_BEATS));
    actor.moveStart = start;
    actor.moveBeats = PHRASE_BEATS + wait;
  }

  private offsetFor(dance: Dance, slot: number): number {
    switch (dance.ensemble) {
      case 'canon':
        // Quem espera a vez de solar, ou dança em par, não pode entrar depois.
        if (dance.formation.paired || dance.formation.soloistAt) return 0;
        return (slot * dance.canonStep) % PHRASE_BEATS;
      case 'ripple':
        return Math.min(1, Math.max(0, (dance.spots[slot]?.x ?? 0) / dance.width)) * WAVE_BEATS;
      case 'bloom': {
        const { x, y } = dance.spots[slot] ?? { x: 0, y: 0 };
        const halfX = dance.width / 2,
          halfY = dance.height / 2;
        return (
          Math.min(1, Math.hypot(x - halfX, y - halfY) / Math.hypot(halfX, halfY)) * WAVE_BEATS
        );
      }
      case 'alternate':
        return (slot % 2) * (PHRASE_BEATS / 2);
      case 'free':
        return (slot * 3) % PHRASE_BEATS;
      default:
        return 0;
    }
  }

  private stepFor(dance: Dance, actor: Actor, slot: number, phrase: number): Move {
    const { random } = this;
    const { ensemble, routine } = dance;
    const beat = Math.max(0, phrase * PHRASE_BEATS);
    const vigor = this.timeline.actAt(beat).level;

    // Contagem dentro da dança. A última frase é o final: um giro grande, todas juntas.
    const count = Math.max(0, phrase - Math.round(dance.startBeat / PHRASE_BEATS));
    const total = Math.round((dance.endBeat - dance.startBeat) / PHRASE_BEATS);
    const arrived = count * PHRASE_BEATS === TRANSITION_BEATS;
    const burst = arrived && !!dance.role && BURSTS.includes(dance.role);
    const finale = burst || count >= total - 1;
    if (dance.formation.grounded && actor.slot !== -1) {
      return this.stageStep(dance, slot, phrase, count, finale, vigor);
    }
    if (actor.slot === -1 || (ensemble === 'free' && !finale)) {
      return randomMove(random, undefined, vigor);
    }

    const divided = ensemble === 'alternate' || ensemble === 'callAndResponse';
    const group = divided && !finale ? slot % 2 : 0;
    const waiting = ensemble === 'callAndResponse' && !finale && count % 2 !== group;
    // Na pergunta e resposta, cada grupo só avança na coreografia quando é a vez dele.
    const turn = ensemble === 'callAndResponse' ? count >> 1 : count;
    const letter = finale ? 'finale' : waiting ? 'waiting' : routine[turn % routine.length];

    // O passo volta, mas muda quando a música cresce ou respira.
    const key = `${letter}:${letter === 'waiting' ? count : group}:${Math.round(vigor * 4)}`;
    let step = dance.steps.get(key);
    if (!step) {
      step = randomMove(random, finale ? FAVORITES : waiting ? RESTING : undefined, vigor);
      if (finale) step.amount = 1;
      dance.steps.set(key, step);
    }

    const onRight = (dance.spots[slot]?.x ?? 0) > dance.width / 2;
    const reversed = [
      ensemble === 'mirror' && onRight,
      ensemble === 'partners' && slot % 2 === 1,
      // Quem foi para a esquerda volta pela direita na repetição.
      turn % 2 === 1,
    ].filter(Boolean).length;
    return reversed % 2 ? turned(step) : step;
  }

  /** Passo de quem está no palco: solos, casais espelhados e o grupo junto no final. */
  private stageStep(
    dance: Dance,
    slot: number,
    phrase: number,
    count: number,
    finale: boolean,
    vigor: number,
  ): Move {
    const { formation, ensemble, routine, style } = dance;
    const soloist = formation.soloistAt?.(phrase * PHRASE_BEATS) ?? -1;
    const watching = !finale && soloist !== -1 && soloist !== slot;
    const answering = ensemble === 'callAndResponse' && !formation.soloistAt && !formation.paired;
    const waiting = !finale && answering && count % 2 !== slot % 2;
    const special = !finale && (soloist === slot || formation.lead === slot);

    const letter = finale
      ? 'finale'
      : watching || waiting
        ? 'watching'
        : `${special ? 'solo' : ''}${routine[(answering ? count >> 1 : count) % routine.length]}`;
    // O solo de cada um é diferente do dos outros.
    const key = `${letter}:${soloist === slot ? slot : ''}:${Math.round(vigor * 4)}`;
    let step = dance.steps.get(key);
    if (!step) {
      const kinds: readonly MoveKind[] = finale
        ? DANCE_FINALES[style]
        : letter === 'watching' && style === 'party'
          ? WATCHING
          : DANCE_STEPS[style];
      step = randomMove(this.random, kinds, special ? 1 : vigor);
      if (finale || special) step.amount = 1;
      if (watching && style === 'party') step.gesture = WATCHING_GESTURE;
      dance.steps.set(key, step);
    }
    const onRight = (dance.spots[slot]?.x ?? 0) > dance.width / 2 + 1;
    const mirrored = formation.paired
      ? slot % 2 === 1
      : (ensemble === 'mirror' && onRight) || (ensemble === 'partners' && slot % 2 === 1);
    return mirrored !== (count % 2 === 1) ? turned(step) : step;
  }
}

/** O mesmo passo para o outro lado. */
const turned = (step: Move): Move => ({ ...step, direction: step.direction === 1 ? -1 : 1 });
