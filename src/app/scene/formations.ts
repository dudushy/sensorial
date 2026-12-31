import { Random } from '../show/random';
import { Room } from './moves';

export const MAX_ACTORS = 14;

/** Lugar de um personagem na tela: centro em repouso, diâmetro e espaço livre. */
export interface Spot {
  x: number;
  y: number;
  size: number;
  room: Room;
  /** No palco: para onde olha, em radianos, e a profundidade, de 0 (beira) a 1 (fundo). */
  yaw?: number;
  depth?: number;
}

interface Vector {
  x: number;
  y: number;
}

export interface Formation {
  count: number;
  /** De pé no chão do palco, e não flutuando. */
  grounded?: boolean;
  /** Lugares seguidos formam casais, que dançam espelhados. */
  paired?: boolean;
  /** Quem tem destaque o tempo todo. */
  lead?: number;
  /** De quem é a vez de dançar sozinho; -1 quando é de todos. */
  soloistAt?: (beat: number) => number;
  /**
   * `wrapBeat` é o instante usado para decidir a volta das filas que atravessam a tela.
   * Congelado durante uma transição, impede que o personagem salte de um lado para o outro.
   */
  spotAt(slot: number, beat: number, wrapBeat: number): Spot;
}

type FormationFactory = (width: number, height: number, random: Random) => Formation;

const TURN = Math.PI * 2;
/** Folga entre o contorno do personagem parado e o limite do espaço dele. */
const EDGE = 0.58;

const still = (spots: Spot[]): Formation => ({
  count: spots.length,
  spotAt: (slot) => spots[slot],
});

/** Fileiras alinhadas ou intercaladas. Com poucos personagens grandes, vira dupla ou trio. */
const rows: FormationFactory = (width, height, random) => {
  const portrait = height > width;
  const rowCount = portrait ? random.int(2, 4) : random.int(1, 2);
  const rowHeight = height / rowCount;
  let size = Math.min(rowHeight * random.range(0.42, 0.68), width * 0.42);
  let columns = Math.max(portrait ? 1 : 2, Math.floor(width / (size * random.range(1.25, 1.7))));
  columns = Math.min(columns, Math.floor(MAX_ACTORS / rowCount));
  const cell = width / columns;
  size = Math.min(size, cell * 0.82);
  const staggered = columns > 1 && random.chance(0.5);

  const spots: Spot[] = [];
  for (let row = 0; row < rowCount; row++) {
    const shifted = staggered && row % 2 === 1;
    for (let column = 0; column < columns - (shifted ? 1 : 0); column++) {
      spots.push({
        x: cell * (column + (shifted ? 1 : 0.5)),
        y: rowHeight * (row + 1) - size * EDGE,
        size,
        room: { x: (cell - size) / 2, up: rowHeight - size * EDGE * 2 },
      });
    }
  }
  return still(spots);
};

/** Uma fila em curva: onda que passeia, arco, vale ou diagonal. */
const curve: FormationFactory = (width, height, random) => {
  const size = Math.min(height * random.range(0.24, 0.36), width * 0.3);
  const columns = Math.min(9, Math.max(3, Math.floor(width / (size * random.range(1.15, 1.5)))));
  const cell = width / columns;
  const fitted = Math.min(size, cell * 0.88);
  const reach = height / 2 - fitted * EDGE;
  const amplitude = reach * random.range(0.35, 0.95) * (random.chance(0.5) ? 1 : -1);
  const speed = (TURN / random.range(48, 96)) * (random.chance(0.5) ? 1 : -1);
  const waves = random.range(0.6, 1.4);
  const shape = random.pick<(position: number, beat: number) => number>([
    (position, beat) => Math.sin(position * TURN * waves + beat * speed),
    (position) => 1 - 2 * Math.sin(position * Math.PI),
    (position) => 1 - 4 * Math.abs(position - 0.5),
    (position) => 1 - 2 * position,
  ]);

  return {
    count: columns,
    spotAt: (slot, beat) => {
      const y = height / 2 + amplitude * shape((slot + 0.5) / columns, beat);
      return {
        x: cell * (slot + 0.5),
        y,
        size: fitted,
        room: { x: (cell - fitted) / 2, up: Math.max(0, y - fitted * EDGE) },
      };
    },
  };
};

/** Roda que gira devagar, às vezes com um personagem grande no meio. */
const ring: FormationFactory = (width, height, random) => {
  const size = Math.min(width, height) * random.range(0.21, 0.29);
  const room = size * 0.1;
  const radiusX = Math.min(width / 2 - size * 0.62, (height / 2) * random.range(1, 1.9));
  const radiusY = Math.min(height / 2 - size * 0.62, (width / 2) * random.range(1, 1.9));
  const speed = (TURN / random.range(72, 144)) * (random.chance(0.5) ? 1 : -1);
  const point = (angle: number) => ({
    x: width / 2 + Math.cos(angle) * radiusX,
    y: height / 2 + Math.sin(angle) * radiusY,
  });

  /** Menor distância entre vizinhas em qualquer ponto da volta. */
  const closest = (count: number): number => {
    let distance = Infinity;
    for (let step = 0; step < 48; step++) {
      const angle = (step / 48) * TURN;
      const a = point(angle),
        b = point(angle + TURN / count);
      distance = Math.min(distance, Math.hypot(a.x - b.x, a.y - b.y));
    }
    return distance;
  };
  let around = random.int(5, 9);
  while (around > 3 && closest(around) < size + room * 2) around--;

  const free = 2 * (Math.min(radiusX, radiusY) - size / 2 - room);
  const soloSize = Math.min(free * 0.72, Math.min(width, height) * 0.42);
  const hasSolo = soloSize > size * 0.8 && random.chance(0.7);

  return {
    count: around + (hasSolo ? 1 : 0),
    spotAt: (slot, beat) => {
      if (slot === around) {
        const space = (free - soloSize) / 2;
        return {
          x: width / 2,
          y: height / 2,
          size: soloSize,
          room: { x: space * 0.7, up: space * 0.7 },
        };
      }
      const angle = (slot / around) * TURN + beat * speed;
      return { ...point(angle), size, room: { x: room * 0.7, up: room * 0.7 } };
    },
  };
};

/** Filas que atravessam a tela sem parar, na horizontal. */
const parade: FormationFactory = (width, height, random) => {
  const laneCount = height > width * 1.2 ? random.int(2, 3) : random.int(1, 2);
  const laneHeight = height / laneCount;
  const minSpacing = random.range(1.35, 1.8);
  const maxPerLane = Math.floor(MAX_ACTORS / laneCount);
  const size = Math.min(laneHeight * random.range(0.4, 0.62), width * 0.42);
  const perLane = Math.min(maxPerLane, Math.ceil((width + size * 2) / (size * minSpacing)));
  const spacing = Math.max(size * minSpacing, (width + size * 2) / perLane);
  const length = spacing * perLane;
  const speed = size * random.range(0.07, 0.13);
  const firstDirection = random.chance(0.5) ? 1 : -1;
  const alternate = random.chance(0.6);

  return {
    count: perLane * laneCount,
    spotAt: (slot, beat, wrapBeat) => {
      const lane = Math.floor(slot / perLane);
      const start = (slot % perLane) * spacing + lane * spacing * 0.5;
      const laps = Math.floor((start + speed * wrapBeat) / length);
      const position = start + speed * beat - laps * length - size;
      const direction = alternate && lane % 2 ? -firstDirection : firstDirection;
      return {
        x: direction === 1 ? position : width - position,
        y: laneHeight * (lane + 1) - size * EDGE,
        size,
        room: { x: (spacing - size) / 2, up: laneHeight - size * EDGE * 2 },
      };
    },
  };
};

/** Colunas que sobem como bolhas ou descem como flocos. */
const drift: FormationFactory = (width, height, random) => {
  const portrait = height > width;
  const columns = portrait ? random.int(2, 3) : random.int(3, 5);
  const cell = width / columns;
  const maxPerColumn = Math.floor(MAX_ACTORS / columns);
  const size = Math.min(cell * random.range(0.6, 0.78), height * 0.34);
  const perColumn = Math.min(maxPerColumn, Math.ceil((height + size * 2) / (size * 1.5)));
  const spacing = Math.max(size * 1.4, (height + size * 2) / perColumn);
  const length = spacing * perColumn;
  const speed = size * random.range(0.06, 0.11);
  const directions = Array.from({ length: columns }, () => (random.chance(0.5) ? 1 : -1));
  if (random.chance(0.5)) directions.fill(directions[0]);
  const offsets = Array.from({ length: columns }, () => random.range(0, length));

  return {
    count: columns * perColumn,
    spotAt: (slot, beat, wrapBeat) => {
      const column = Math.floor(slot / perColumn);
      const start = (slot % perColumn) * spacing + offsets[column];
      const laps = Math.floor((start + speed * wrapBeat) / length);
      const position = start + speed * beat - laps * length - size;
      return {
        x: cell * (column + 0.5),
        y: directions[column] === 1 ? position : height - position,
        size,
        room: { x: (cell - size) / 2, up: (spacing - size) / 2 },
      };
    },
  };
};

/** Espalhadas pela tela, flutuando de leve. */
const scatter: FormationFactory = (width, height, random) => {
  const size = Math.min(width, height) * random.range(0.24, 0.36);
  const goal = random.int(5, 11);
  const margin = size * 0.62;
  const points: { x: number; y: number; phase: number }[] = [];
  for (let attempt = 0; attempt < 400 && points.length < goal; attempt++) {
    const x = random.range(margin, width - margin);
    const y = random.range(margin, height - margin);
    if (points.every((other) => Math.hypot(other.x - x, other.y - y) > size * 1.32)) {
      points.push({ x, y, phase: random.range(0, TURN) });
    }
  }
  const speed = TURN / random.range(24, 40);

  return {
    count: points.length,
    spotAt: (slot, beat) => {
      const { x, y, phase } = points[slot];
      return {
        x: x + Math.sin(beat * speed + phase) * size * 0.06,
        y: y + Math.cos(beat * speed * 0.8 + phase) * size * 0.06,
        size,
        room: { x: size * 0.07, up: size * 0.07 },
      };
    },
  };
};

/** Uma estrela grande no centro e um coro pequeno em volta. */
const solo: FormationFactory = (width, height, random) => {
  const portrait = height > width;
  const [long, short] = portrait ? [height, width] : [width, height];
  const chorusSize = Math.min(short * random.range(0.2, 0.28), long * 0.16);
  const band = chorusSize * 1.3;
  const starSize = Math.min(short * 0.62, (long - band * 2) * 0.72);
  const perSide = random.int(2, Math.max(2, Math.min(3, Math.floor(short / band))));
  const cell = short / perSide;

  const spots: Spot[] = [
    {
      x: width / 2,
      y: portrait ? height / 2 : height - starSize * EDGE - (height - starSize) * 0.2,
      size: starSize,
      room: {
        x: ((portrait ? width : width - band * 2) - starSize) / 2,
        up: portrait
          ? (height - band * 2 - starSize) / 2
          : (height - starSize) * 0.8 - starSize * (EDGE - 0.5),
      },
    },
  ];
  for (const side of [0, 1]) {
    for (let index = 0; index < perSide; index++) {
      const across = cell * (index + 0.5);
      const along = side ? long - band / 2 : band / 2;
      spots.push({
        x: portrait ? across : along,
        y: portrait ? along : across,
        size: chorusSize,
        room: { x: chorusSize * 0.12, up: chorusSize * 0.12 },
      });
    }
  }
  return still(spots);
};

/** Menor distância entre dois personagens da lista. */
const nearest = (points: Vector[]): number => {
  let distance = Infinity;
  points.forEach((a, index) => {
    for (const b of points.slice(index + 1)) {
      distance = Math.min(distance, Math.hypot(a.x - b.x, a.y - b.y));
    }
  });
  return distance;
};

/**
 * Personagens em fila seguindo um desenho fechado. `outline` dá o traço em qualquer escala,
 * com o centro perto de (0, 0) e `y` para baixo; aqui ele é ajustado à tela.
 */
/** Quantos personagens um desenho pode pedir. */
const FIGURE_CROWD = [7, 11] as const;
/** Cada desenho resolve aqui os tamanhos de tela que lhe pedem. */
const solvers: ((width: number, height: number, wanted: number) => unknown)[] = [];

/**
 * Deixa resolvidos os desenhos para este tamanho de tela. A busca de cada um é cara, e o
 * coreógrafo tenta várias formações a cada troca de cena: feita na hora, o show engasga.
 */
export function prepareFigures(width: number, height: number): void {
  for (const solve of solvers) {
    for (let wanted = FIGURE_CROWD[0]; wanted <= FIGURE_CROWD[1]; wanted++)
      solve(width, height, wanted);
  }
}

interface Figure {
  count: number;
  size: number;
  at: (position: number) => Vector;
}

const figure = (
  outline: (turn: number) => Vector,
  maxStretch: number,
  turnable = false,
): FormationFactory => {
  // O resultado só depende da tela e de quantos se quer: fica guardado.
  const solved = new Map<string, Figure>();
  const solve = (width: number, height: number, wanted: number): Figure => {
    const key = `${width} ${height} ${wanted}`;
    let found = solved.get(key);
    if (!found) {
      // A tela mudou de tamanho muitas vezes: os resultados antigos não voltam a servir.
      if (solved.size > 40) solved.clear();
      solved.set(key, (found = fitted(width, height, wanted)));
    }
    return found;
  };
  const fitted = (width: number, height: number, wanted: number): Figure => {
    const steps = 240;
    const raw = Array.from({ length: steps }, (_, step) => outline((step / steps) * TURN));
    const upright = turnable && height > width;
    const points = upright ? raw.map(({ x, y }) => ({ x: y, y: x })) : raw;
    const xs = points.map(({ x }) => x),
      ys = points.map(({ y }) => y);
    const left = Math.min(...xs),
      top = Math.min(...ys);
    const spanX = Math.max(...xs) - left,
      spanY = Math.max(...ys) - top;

    /** Traço ajustado à tela, com a distância percorrida até cada ponto. */
    const fit = (size: number) => {
      const scales = [(width - size * 1.24) / spanX, (height - size * 1.24) / spanY];
      const limit = Math.min(...scales) * maxStretch;
      const [scaleX, scaleY] = scales.map((scale) => Math.min(scale, limit));
      const path = points.map(({ x, y }) => ({
        x: width / 2 + (x - left - spanX / 2) * scaleX,
        y: height / 2 + (y - top - spanY / 2) * scaleY,
      }));
      const lengths = [0];
      path.forEach((point, index) => {
        const next = path[(index + 1) % steps];
        lengths.push(lengths[index] + Math.hypot(next.x - point.x, next.y - point.y));
      });
      return (position: number): Vector => {
        const target = (position - Math.floor(position)) * lengths[steps];
        let low = 0,
          high = steps;
        while (high - low > 1) {
          const middle = (low + high) >> 1;
          if (lengths[middle] <= target) low = middle;
          else high = middle;
        }
        const ratio = (target - lengths[low]) / (lengths[high] - lengths[low] || 1);
        const a = path[low],
          b = path[high % steps];
        return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
      };
    };

    const unit = Math.min(width, height);
    let count = 3,
      size = unit * 0.12,
      at = fit(unit * 0.12);
    // Prefere muitos personagens, para o desenho aparecer; só depois, personagens maiores.
    search: for (let tries = wanted; tries >= 5; tries--) {
      for (let share = 0.24; share >= 0.15; share -= 0.01) {
        const path = fit(unit * share);
        let distance = Infinity;
        for (let phase = 0; phase < 24; phase++) {
          const line = Array.from({ length: tries }, (_, slot) =>
            path((slot + phase / 24) / tries),
          );
          distance = Math.min(distance, nearest(line));
        }
        if (distance < unit * share * 1.2) continue;
        [count, size, at] = [tries, unit * share, path];
        break search;
      }
    }
    return { count, size, at };
  };
  solvers.push(solve);
  return (width, height, random) => {
    const { count, size, at } = solve(width, height, random.int(...FIGURE_CROWD));
    const speed = (random.chance(0.5) ? 1 : -1) / random.range(110, 180);
    const room = { x: size * 0.06, up: size * 0.06 };
    return {
      count,
      spotAt: (slot, beat) => ({ ...at(slot / count + beat * speed), size, room }),
    };
  };
};

const { cos, sin } = Math;
/** Contorno a partir do raio em cada ângulo, começando no alto. */
const petals = (radius: (turn: number) => number) => (turn: number) => ({
  x: sin(turn) * radius(turn),
  y: -cos(turn) * radius(turn),
});

const heart = figure(
  (turn) => ({
    x: 16 * sin(turn) ** 3,
    y: -(13 * cos(turn) - 5 * cos(turn * 2) - 2 * cos(turn * 3) - cos(turn * 4)),
  }),
  1.45,
);
const infinity = figure((turn) => ({ x: 2 * sin(turn), y: sin(turn * 2) }), 1.8, true);
const star = figure(
  petals((turn) => 1 + 0.3 * cos(turn * 5)),
  1.5,
);
const clover = figure(
  petals((turn) => 1 + 0.32 * cos(turn * 4)),
  1.6,
);

/** Duas rodas, uma dentro da outra, girando em sentidos opostos. */
const carousel: FormationFactory = (width, height, random) => {
  const size = Math.min(width, height) * random.range(0.155, 0.18);
  const outerX = Math.min(width / 2 - size * 0.62, (height / 2) * random.range(1, 1.7));
  const outerY = Math.min(height / 2 - size * 0.62, (width / 2) * random.range(1, 1.7));
  const inner = Math.min(outerX, outerY) - size * 1.25;
  const speed = (TURN / random.range(80, 150)) * (random.chance(0.5) ? 1 : -1);
  const outerAt = (angle: number) => ({
    x: width / 2 + cos(angle) * outerX,
    y: height / 2 + sin(angle) * outerY,
  });
  const innerAt = (angle: number) => ({
    x: width / 2 + cos(angle) * inner,
    y: height / 2 + sin(angle) * inner,
  });
  const fits = (at: (angle: number) => Vector, count: number) =>
    Array.from({ length: 24 }, (_, phase) =>
      nearest(Array.from({ length: count }, (_, slot) => at(((slot + phase / 24) / count) * TURN))),
    ).every((distance) => distance >= size * 1.18);
  let outerCount = random.int(7, 9);
  while (outerCount > 4 && !fits(outerAt, outerCount)) outerCount--;
  let innerCount = random.int(3, 5);
  while (innerCount > 2 && !fits(innerAt, innerCount)) innerCount--;

  return {
    count: outerCount + innerCount,
    spotAt: (slot, beat) => {
      const point =
        slot < outerCount
          ? outerAt((slot / outerCount) * TURN + beat * speed)
          : innerAt(((slot - outerCount) / innerCount) * TURN - beat * speed);
      return { ...point, size, room: { x: size * 0.06, up: size * 0.06 } };
    },
  };
};

/** Catavento: braços de dois personagens girando em volta de um no centro. */
const pinwheel: FormationFactory = (width, height, random) => {
  const arms = random.int(3, 6);
  const size = Math.min(width, height) * random.range(0.155, 0.175);
  const stretch = random.range(1, 1.7);
  const longest = 2 * 1.26 * size;
  const scaleX = Math.min(stretch, (width / 2 - size * 0.6) / longest);
  const scaleY = Math.min(stretch, (height / 2 - size * 0.6) / longest);
  const speed = (TURN / random.range(80, 150)) * (random.chance(0.5) ? 1 : -1);
  const bend = random.range(-0.35, 0.35);
  return {
    count: 1 + arms * 2,
    spotAt: (slot, beat) => {
      const room = { x: size * 0.06, up: size * 0.06 };
      if (!slot) return { x: width / 2, y: height / 2, size, room };
      const ring = slot > arms ? 2 : 1;
      const angle = ((slot - 1) / arms) * TURN + (ring - 1) * bend + beat * speed;
      return {
        x: width / 2 + cos(angle) * ring * 1.26 * size * scaleX,
        y: height / 2 + sin(angle) * ring * 1.26 * size * scaleY,
        size,
        room,
      };
    },
  };
};

/** Pares bem juntos, um girando em volta do outro, como em uma valsa. */
const waltz: FormationFactory = (width, height, random) => {
  const portrait = height > width;
  const long = random.int(2, 4),
    short = random.int(1, 2);
  const [columns, rowCount] = portrait ? [short, long] : [long, short];
  const cellX = width / columns,
    cellY = height / rowCount;
  const size = Math.min(cellX, cellY) * random.range(0.34, 0.4);
  const turns = TURN / random.range(28, 44);
  const checkered = random.chance(0.6);
  return {
    count: Math.min(MAX_ACTORS, columns * rowCount * 2),
    spotAt: (slot, beat) => {
      const pair = slot >> 1;
      const column = pair % columns,
        row = Math.floor(pair / columns);
      const direction = checkered && (column + row) % 2 ? -1 : 1;
      const angle = direction * beat * turns + (slot % 2) * Math.PI + pair * 0.8;
      return {
        x: cellX * (column + 0.5) + cos(angle) * size * 0.6,
        y: cellY * (row + 0.5) + sin(angle) * size * 0.6,
        size,
        room: { x: size * 0.05, up: size * 0.05 },
      };
    },
  };
};

/** Pirâmide de circo: uma em cima, duas no meio, três embaixo. Às vezes, de ponta-cabeça. */
const pyramid: FormationFactory = (width, height, random) => {
  const levels = height > width * 1.3 ? 3 : random.int(3, 4);
  const flipped = random.chance(0.3);
  const rowHeight = height / levels;
  const size = Math.min(rowHeight * 0.78, (width / levels) * 0.8);
  const cell = Math.min(width / levels, size * random.range(1.3, 2.2));
  const spots: Spot[] = [];
  for (let row = 0; row < levels; row++) {
    const members = flipped ? levels - row : row + 1;
    for (let column = 0; column < members; column++) {
      spots.push({
        x: width / 2 + (column - (members - 1) / 2) * cell,
        y: rowHeight * (row + 1) - size * EDGE,
        size,
        room: { x: (cell - size) / 2, up: rowHeight - size * EDGE * 2 },
      });
    }
  }
  return still(spots);
};

export const FORMATIONS = {
  rows,
  curve,
  ring,
  parade,
  drift,
  scatter,
  solo,
  heart,
  infinity,
  star,
  clover,
  carousel,
  pinwheel,
  waltz,
  pyramid,
};
export type FormationKind = keyof typeof FORMATIONS;
export const FORMATION_KINDS = Object.keys(FORMATIONS) as FormationKind[];
