import { BufferGeometry } from '../engine';
import { ACCESSORIES, accessoryGeometry, clearAccessories } from './accessories';
import { CHARACTERS } from './cast';
import { box, setDetail, tube } from './geometry';
import { hollowness, loosePieces } from './solid';
import { TOYS, TOY_KINDS } from './toys';

/** Até aqui é arredondamento da medição, não um buraco. */
const TOLERANCE = 0.001;

/** Gotas de chuva, luas e anéis de planeta: soltos de propósito. */
const LOOSE_TOYS = ['sparkle 3', 'cloud 4', 'planet 1', 'planet 4'];

const models: [string, () => (BufferGeometry | null)[]][] = [
  ...CHARACTERS.map(({ name, body, detail }): [string, () => (BufferGeometry | null)[]] => [
    name,
    () => [body(), detail()],
  ]),
  ...Object.values(ACCESSORIES)
    .flat()
    .map((kind): [string, () => BufferGeometry[]] => [kind, () => [accessoryGeometry(kind)]]),
  ...TOY_KINDS.flatMap((kind) =>
    TOYS[kind].models.map((build, model): [string, () => BufferGeometry[]] => [
      `${kind} ${model + 1}`,
      () => [build()],
    ]),
  ),
];

describe('objetos maciços', () => {
  afterEach(() => {
    setDetail(1);
    clearAccessories();
  });

  it('a medição acusa uma malha aberta', () => {
    const open = box([40, 40, 40], '#ffffff', 2);
    const faces = Array.from(open.index?.array ?? []);
    expect(hollowness([open])).toBe(0);
    open.setIndex(faces.slice(0, faces.length / 2));
    expect(hollowness([open])).toBeGreaterThan(0.1);
    const ends = tube(
      [
        [0, -30, 0],
        [0, 30, 0],
      ],
      10,
      '#ffffff',
    );
    expect(hollowness([ends])).toBe(0);
  });

  it('a medição acusa uma peça solta', () => {
    const [low, high] = [0, 30].map((y) => box([20, 20, 20], '#ffffff', 2).translate(0, y, 0));
    expect(loosePieces([low, high])).toEqual(['0, 30, 0']);
    expect(loosePieces([low, high.translate(0, -12, 0)])).toEqual([]);
  });

  it('nenhum tem peça flutuando longe do corpo', () => {
    const loose = models.flatMap(([name, build]) => {
      if (LOOSE_TOYS.includes(name)) return [];
      const parts = build().filter((part) => part !== null);
      // Objetos do cenário têm raio 1; personagens, 100.
      const small = parts.every((part) => {
        part.computeBoundingSphere();
        return (part.boundingSphere?.radius ?? 0) < 3;
      });
      if (small) for (const part of parts) part.scale(90, 90, 90);
      const pieces = loosePieces(parts);
      return pieces.length ? [`${name}: ${pieces.join(' | ')}`] : [];
    });
    clearAccessories();
    expect(loose).toEqual([]);
  }, 60_000);

  it.each([0.45, 1])(
    'nenhum tem vão de renderização no nível de detalhe %s',
    (detail) => {
      setDetail(detail);
      clearAccessories();
      const hollow = models.flatMap(([name, build]) => {
        const share = hollowness(build().filter((part) => part !== null));
        return share > TOLERANCE ? [`${name}: ${(share * 100).toFixed(2)}%`] : [];
      });
      expect(hollow).toEqual([]);
    },
    120_000,
  );
});
