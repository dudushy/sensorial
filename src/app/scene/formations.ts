import { Random } from '../show/random';
import { Room } from './moves';

export const MAX_ACTORS = 14;

/** Lugar de uma fruta na tela: centro em repouso, diâmetro e espaço livre. */
export interface Spot {
  x: number;
  y: number;
  size: number;
  room: Room;
}

export interface Formation {
  count: number;
  /**
   * `wrapBeat` é o instante usado para decidir a volta das filas que atravessam a tela.
   * Congelado durante uma transição, impede que a fruta salte de um lado para o outro.
   */
  spotAt(slot: number, beat: number, wrapBeat: number): Spot;
}

type FormationFactory = (width: number, height: number, random: Random) => Formation;

const TURN = Math.PI * 2;
/** Folga entre o contorno da fruta parada e o limite do espaço dela. */
const EDGE = 0.58;

const still = (spots: Spot[]): Formation => ({
  count: spots.length,
  spotAt: (slot) => spots[slot],
});

/** Fileiras alinhadas ou intercaladas. Com poucas frutas grandes, vira dupla ou trio. */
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

/** Roda que gira devagar, às vezes com uma fruta grande no meio. */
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
      const [a, b] = [point(angle), point(angle + TURN / count)];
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

export const FORMATIONS = { rows, curve, ring, parade, drift, scatter, solo };
export type FormationKind = keyof typeof FORMATIONS;
export const FORMATION_KINDS = Object.keys(FORMATIONS) as FormationKind[];
