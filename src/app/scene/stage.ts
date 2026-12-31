import { Random } from '../show/random';
import type { MusicStyle } from '../music/styles';
import type { DanceStyle } from '../show/score';
import { smooth } from './easing';
import type { Formation, Spot } from './formations';

/**
 * Chão do palco. `depth` vai de 0, na beira, a 1, lá no fundo: quem está longe fica mais alto
 * na tela e menor, e é isso que faz o chão ser reconhecido.
 */
const FLOOR = {
  landscape: { front: 0.94, back: 0.74 },
  portrait: { front: 0.8, back: 0.62 },
  /** Tamanho no fundo do palco, em relação à beira. */
  far: 0.7,
};

const { PI, sin, cos, min, max, abs, floor, round, hypot } = Math;
const TURN = PI * 2;
/** Do centro ao topo do chapéu e do centro aos pés, em tamanhos do personagem. */
const HEAD = 0.62;
const FEET = 0.5;

/** Altura do chão na tela, em qualquer profundidade. */
export function floorAt(width: number, height: number, depth: number): number {
  const { front, back } = height > width ? FLOOR.portrait : FLOOR.landscape;
  return height * (front + (back - front) * depth);
}

/** Tamanho de quem está no fundo do palco, em relação à beira. */
export const FAR_SIZE = FLOOR.far;

const shrink = (depth: number) => 1 + (FLOOR.far - 1) * depth;

/** Vira para um lado sem dar as costas à plateia: rosto e barriga continuam à vista. */
const PROFILE = 0.95;

type StageFactory = (
  width: number,
  height: number,
  random: Random,
  /** Quantos a música pede. */
  wanted: number,
) => Formation;

interface Mark {
  x: number;
  depth: number;
  yaw?: number;
  /** Espaço para andar para os lados. */
  slack?: number;
}

/** Lugar de pé no chão. */
function standing(width: number, height: number, size: number, mark: Mark): Spot {
  const { x, depth, yaw = 0, slack = 0 } = mark;
  const scaled = size * shrink(depth);
  const y = floorAt(width, height, depth) - scaled * FEET;
  return {
    x,
    y,
    size: scaled,
    depth,
    yaw,
    room: { x: slack, up: max(0, y - scaled * HEAD) },
  };
}

/** Maior tamanho em que `across` cabem lado a lado, com `gap` de centro a centro. */
const sizeFor = (width: number, height: number, across: number, gap: number, most: number) =>
  min(height * most, (width * 0.94) / (gap * (across - 1) + 1.15), width * 0.5);

const clampCount = (wanted: number, least: number, most: number) =>
  min(most, max(least, round(wanted)));

/** Par que gira em volta do próprio centro, um de frente para o outro. */
function pair(
  centerX: number,
  depth: number,
  angle: number,
  size: number,
  member: number,
  /** Quanto se afastam em profundidade quando um passa pela frente do outro. */
  round = 0.2,
): Mark {
  const side = member ? -1 : 1;
  const x = cos(angle) * side,
    z = sin(angle) * side;
  return {
    x: centerX + x * size * 0.5,
    depth: min(1, max(0, depth + z * round)),
    // Quem está à esquerda olha para a direita, e quem passa por trás vê a plateia.
    yaw: -x * PROFILE,
    slack: size * 0.12,
  };
}

/** Um casal no centro. */
const couple: StageFactory = (width, height, random) => {
  const size = sizeFor(width, height, 2, 0.98, 0.64);
  const spin = (TURN / random.pick([32, 48])) * random.pick([1, -1]);
  return {
    count: 2,
    grounded: true,
    paired: true,
    spotAt: (slot, beat) =>
      standing(width, height, size, pair(width / 2, 0.3, beat * spin, size, slot)),
  };
};

/** Salão: casais que giram cada um no seu canto, uns na beira e outros no fundo. */
const ballroom: StageFactory = (width, height, random, wanted) => {
  const portrait = height > width;
  const pairs = clampCount(wanted / 2, 2, portrait ? 3 : 4);
  const size = min(height * 0.36, width / (portrait ? 2.7 : pairs * 1.2 + 0.7));
  const lane = (width - size * 2.1) / (pairs - 1);
  const spin = (random.pick([1, -1]) * TURN) / random.pick([24, 32]);
  const near = random.int(0, 1);
  return {
    count: pairs * 2,
    grounded: true,
    paired: true,
    spotAt: (slot, beat) => {
      const which = slot >> 1;
      const drift = sin((beat * TURN) / 64);
      const center = portrait
        ? width * (0.5 + (which % 2 ? 0.1 : -0.1) * drift)
        : size * 1.05 + lane * which + drift * size * 0.04;
      const depth = portrait
        ? 0.13 + (0.74 * which) / (pairs - 1)
        : 0.5 + (which % 2 === near ? -0.28 : 0.28);
      return standing(
        width,
        height,
        size,
        pair(center, depth, beat * spin + which, size * shrink(depth), slot % 2, 0.11),
      );
    },
  };
};

/** Tango: um ou dois casais que atravessam o palco juntos, em passos marcados, e voltam. */
const tango: StageFactory = (width, height, random, wanted) => {
  const pairs = height > width || wanted < 3.5 ? 1 : 2;
  const size = sizeFor(width, height, pairs * 2, 1.12, pairs === 1 ? 0.62 : 0.52);
  const lane = width / pairs;
  const travel = max(0, lane / 2 - size * 1.08);
  const mirrored = random.chance(0.5) ? -1 : 1;
  return {
    count: pairs * 2,
    grounded: true,
    paired: true,
    spotAt: (slot, beat) => {
      const which = slot >> 1;
      // Quatro passos firmes, uma pausa de quatro, e a meia-volta.
      const phase = ((beat % 32) + 32) % 32;
      const steps = (at: number) => {
        const count = min(4, max(0, at));
        return (floor(count) + smooth((count % 1) * 1.6)) / 4;
      };
      const across = steps(phase - 2) - steps(phase - 18);
      const x = (across * 2 - 1) * travel * (which ? -mirrored : mirrored);
      const swap = smooth((phase - 9) / 5) - smooth((phase - 25) / 5);
      return standing(
        width,
        height,
        size,
        pair(lane * (which + 0.5) + x, 0.28 + which * 0.24, PI * swap, size, slot % 2),
      );
    },
  };
};

/** Coro em linha na beira do palco, como em um musical. */
const chorusLine: StageFactory = (width, height, random, wanted) => {
  const portrait = height > width;
  const count = clampCount(wanted, 3, portrait ? 4 : 8);
  const size = sizeFor(width, height, count, 1.12, 0.52);
  const cell = min(size * 1.45, (width - size * 1.15) / max(1, count - 1));
  const bend = random.pick([0, 0.35, 0.5]);
  return {
    count,
    grounded: true,
    spotAt: (slot) => {
      const from = slot - (count - 1) / 2;
      const away = abs(from) / ((count - 1) / 2);
      return standing(width, height, size, {
        x: width / 2 + from * cell,
        depth: 0.15 + bend * away ** 2,
        slack: max(0, cell - size) * 0.5 + size * 0.05,
      });
    },
  };
};

/** Balé: um em destaque na frente e o corpo de baile abrindo em V atrás. */
const corps: StageFactory = (width, height, _random, wanted) => {
  const portrait = height > width;
  const wings = clampCount((wanted - 1) / 2, 1, portrait ? 2 : 4);
  const size = min(height * 0.52, (width * 0.92) / (1.3 + wings * 1.25));
  const cell = (width / 2 - size * 0.55) / wings;
  return {
    count: 1 + wings * 2,
    grounded: true,
    lead: 0,
    spotAt: (slot) => {
      const row = (slot + 1) >> 1;
      const side = slot % 2 ? -1 : 1;
      return standing(width, height, size, {
        x: width / 2 + (row ? side * (size * 0.12 + cell * row) : 0),
        depth: row ? 0.3 + (0.65 * row) / wings : 0,
        yaw: row ? -side * 0.35 : 0,
        slack: size * (row ? 0.1 : 0.4),
      });
    },
  };
};

/** Quantas batidas cada um tem no meio da roda. */
const SOLO_BEATS = 16;

/** Roda aberta: um de cada vez vai ao centro e dança, os outros marcam o tempo. No fim, todos. */
const showcase: StageFactory = (width, height, random, wanted) => {
  const portrait = height > width;
  const count = clampCount(wanted, 3, portrait ? 5 : 9);
  const size = min(height * 0.46, (width * 0.94) / (count * 0.56 + 0.9));
  const reach = width / 2 - size * 0.62;
  const order = random.shuffle([...Array(count).keys()]);
  /** De quem é a vez; depois de dois ou três solos, uma rodada com todos nos lugares. */
  const cycle = random.int(2, 3) + 1;
  const soloist = (turn: number) =>
    ((turn % cycle) + cycle) % cycle === cycle - 1
      ? -1
      : order[(((turn - floor(turn / cycle)) % count) + count) % count];
  return {
    count,
    grounded: true,
    soloistAt: (beat) => soloist(floor(beat / SOLO_BEATS)),
    spotAt: (slot, beat) => {
      const angle = PI * (count === 1 ? 0.5 : slot / (count - 1));
      const home: Mark = {
        x: width / 2 - cos(angle) * reach,
        depth: 0.12 + 0.86 * sin(angle),
        yaw: 0.6 * cos(angle),
        slack: size * 0.06,
      };
      const turn = floor(beat / SOLO_BEATS);
      const at = beat - turn * SOLO_BEATS;
      // Vai ao centro no começo da vez, e sai quando o próximo entra.
      const present =
        (soloist(turn) === slot ? (soloist(turn - 1) === slot ? 1 : smooth(at / 4)) : 0) +
        (soloist(turn - 1) === slot && soloist(turn) !== slot ? 1 - smooth(at / 4) : 0);
      const blend = (from: number, to: number) => from + (to - from) * present;
      return standing(width, height, size * blend(1, 1.12), {
        x: blend(home.x, width / 2),
        depth: blend(home.depth, 0),
        yaw: blend(home.yaw ?? 0, 0),
        slack: size * blend(0.06, 0.55),
      });
    },
  };
};

/** Quadrilha: duas filas frente a frente, que se aproximam, cumprimentam e recuam. */
const squareDance: StageFactory = (width, height, _random, wanted) => {
  const portrait = height > width;
  const rows = clampCount(wanted / 2, 2, portrait ? 3 : 4);
  const size = min(height * 0.42, width * (portrait ? 0.3 : 0.23));
  const far = min(width / 2 - size * 0.7, size * 2.1);
  return {
    count: rows * 2,
    grounded: true,
    paired: true,
    spotAt: (slot, beat) => {
      const row = slot >> 1;
      const side = slot % 2 ? 1 : -1;
      const phase = ((beat % 16) + 16) % 16;
      const close = smooth(phase / 4) - smooth((phase - 8) / 4);
      const depth = rows === 1 ? 0 : row / (rows - 1);
      const gap = far + (size * 0.55 - far) * close;
      return standing(width, height, size, {
        // Quem está no fundo fica um pouco para fora, para todos aparecerem.
        x: width / 2 + side * (gap + depth * size * 0.25),
        depth,
        yaw: -side * PROFILE * 0.9,
        slack: size * 0.08,
      });
    },
  };
};

/** Trenzinho: em fila, um atrás do outro, em volta do palco. */
const conga: StageFactory = (width, height, random, wanted) => {
  const portrait = height > width;
  const count = clampCount(wanted, 3, portrait ? 6 : 10);
  const size = min(height * 0.38, width / (portrait ? 3 : 4.6));
  const reach = width / 2 - size * 0.62;
  const way = random.pick([1, -1]);
  const speed = TURN / 72;
  // Fila curta anda junta; a longa dá a volta inteira.
  const spacing = min(TURN / count, (size * 1.15) / max(size, hypot(reach, size) * 0.72));
  return {
    count,
    grounded: true,
    spotAt: (slot, beat) => {
      const angle = way * (beat * speed - slot * spacing);
      return standing(width, height, size, {
        x: width / 2 + sin(angle) * reach,
        depth: 0.5 - 0.46 * cos(angle),
        yaw: way * cos(angle) * PROFILE,
        slack: size * 0.05,
      });
    },
  };
};

/** Grupo de dança: duas ou três fileiras intercaladas, todos no mesmo passo. */
const troupe: StageFactory = (width, height, random, wanted) => {
  const portrait = height > width;
  const count = clampCount(wanted, 4, portrait ? 7 : 12);
  const rows = portrait || count > 9 ? 3 : 2;
  const front = Math.ceil((count + (rows - 1) / 2) / rows);
  const size = min(height * 0.43, (width * 0.94) / (front * 1.12 + 0.3));
  const cell = min(size * 1.6, (width * 0.94) / (front + 0.25));
  const places: { row: number; at: number; across: number }[] = [];
  for (let row = 0, left = count; left > 0; row++) {
    const across = min(left, row % 2 ? front - 1 || 1 : front);
    for (let at = 0; at < across; at++) places.push({ row, at, across });
    left -= across;
  }
  const last = max(1, places[places.length - 1].row);
  // Fileiras alinhadas cruzam se abrindo para os lados; intercaladas, uma pelos vãos da outra.
  const aligned = places[0].across % 2 === places[places.length - 1].across % 2;
  const swap = random.chance(0.6) && (last === 1 || aligned);
  const aside = aligned ? 0.2 : 0;
  return {
    count,
    grounded: true,
    spotAt: (slot, beat) => {
      const { row, at, across } = places[slot];
      // As fileiras passam uma pela outra: ninguém fica sempre escondido.
      const phase = ((beat % 64) + 64) % 64;
      const trade = swap ? smooth((phase - 24) / 6) - smooth((phase - 56) / 6) : 0;
      const depth = row / last;
      return standing(width, height, size, {
        x:
          width / 2 +
          (at - (across - 1) / 2) * cell +
          Math.sign(1 - 2 * depth) * aside * cell * sin(PI * trade),
        depth: 0.05 + 0.9 * (depth + (1 - 2 * depth) * trade),
        slack: size * 0.18,
      });
    },
  };
};

/**
 * Solo: o coro sai pelas coxias e quem fica toma o palco inteiro, de um lado para o outro e da
 * beira até o fundo. Os giros ficam por conta dos passos.
 */
const spotlight: StageFactory = (width, height, random) => {
  const size = min(height * 0.58, width * 0.5);
  const reach = max(0, width / 2 - size * 0.75) * 0.8;
  const way = random.pick([1, -1]);
  return {
    count: 1,
    grounded: true,
    lead: 0,
    spotAt: (_slot, beat) => {
      const across = (beat * TURN) / 64;
      return standing(width, height, size, {
        x: width / 2 + way * reach * sin(across),
        depth: 0.3 - 0.26 * cos((beat * TURN) / 48),
        // Olha para onde anda, sem dar as costas.
        yaw: way * 0.5 * cos(across),
        slack: size * 0.3,
      });
    },
  };
};

/** Quantas batidas o desfile leva para ir e voltar, e o destaque, para costurar o grupo. */
const PARADE = { beats: 64, weave: 32, front: 0.22, back: 0.78 };

/**
 * Desfile: o grupo anda junto, em duas fileiras, de um lado do palco ao outro. Quem tem o
 * destaque costura por dentro dele, da frente para o fundo e de volta, sempre pelos vãos.
 */
const parade: StageFactory = (width, height, random, wanted) => {
  const portrait = height > width;
  const chorus = clampCount(wanted - 1, 3, portrait ? 4 : 7);
  const front = Math.ceil(chorus / 2);
  const size = min(height * 0.4, (width * 0.6) / (front * 1.2 + 0.2));
  const cell = size * 1.2;
  const block = (front - 1) * cell + size * 1.3;
  const travel = max(0, (width - block) / 2);
  const way = random.pick([1, -1]);
  /** Onde há vão em uma fileira: no meio, se ela é par; meio lugar ao lado, se é ímpar. */
  const gap = (across: number) => (across % 2 ? cell / 2 : 0);
  return {
    count: chorus + 1,
    grounded: true,
    lead: 0,
    spotAt: (slot, beat) => {
      const turn = (beat * TURN) / PARADE.beats;
      const center = width / 2 + way * travel * sin(turn);
      // Todos olham para onde o grupo vai.
      const yaw = way * 0.55 * cos(turn);
      if (!slot) {
        const depth = 0.5 - 0.5 * cos((beat * TURN) / PARADE.weave);
        const through = smooth((depth - PARADE.front) / (PARADE.back - PARADE.front));
        return standing(width, height, size, {
          x: center + gap(front) + (gap(chorus - front) - gap(front)) * through,
          depth,
          yaw,
          slack: size * 0.05,
        });
      }
      const place = slot - 1;
      const behind = place >= front;
      const across = behind ? chorus - front : front;
      return standing(width, height, size, {
        x: center + ((behind ? place - front : place) - (across - 1) / 2) * cell,
        depth: behind ? PARADE.back : PARADE.front,
        yaw,
        slack: size * 0.08,
      });
    },
  };
};

export const STAGES = {
  spotlight,
  parade,
  couple,
  ballroom,
  tango,
  chorusLine,
  corps,
  showcase,
  squareDance,
  conga,
  troupe,
};
export type StageKind = keyof typeof STAGES;
export const STAGE_KINDS = Object.keys(STAGES) as StageKind[];

/** Números que combinam com cada estilo de música, quando a dança é a de festa. */
export const STYLE_STAGES: Partial<Record<MusicStyle, readonly StageKind[]>> = {
  brazil: ['conga', 'troupe', 'squareDance'],
  latin: ['conga', 'showcase', 'parade'],
  jazz: ['chorusLine', 'showcase'],
  folk: ['squareDance', 'squareDance', 'troupe'],
  rock: ['showcase', 'troupe', 'parade'],
  pop: ['troupe', 'parade', 'showcase', 'chorusLine'],
  electronic: ['showcase', 'troupe', 'parade'],
  classical: ['chorusLine', 'troupe'],
};

/** Formações no chão que combinam com cada dança. */
export const DANCE_STAGES: Record<DanceStyle, readonly StageKind[]> = {
  party: ['chorusLine', 'showcase', 'parade', 'squareDance', 'conga', 'troupe', 'parade'],
  tango: ['tango', 'couple', 'tango', 'ballroom', 'showcase'],
  waltz: ['ballroom', 'couple', 'ballroom', 'corps'],
  ballet: ['corps', 'showcase', 'chorusLine', 'corps', 'parade'],
};
