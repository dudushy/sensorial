import { BufferGeometry, Vector3 } from '../engine';
import { Random } from '../show/random';
import { Timeline } from '../show/timeline';
import { Choreographer } from './choreographer';
import { CHARACTERS } from './cast';
import { setDetail } from './geometry';
import { createMarkings } from './markings';
import { bakeOcclusion } from './occlusion';

function show(seed: number, density = 1) {
  const random = Random.seeded(seed);
  const choreographer = new Choreographer(random, new Timeline(random), 1920, 1080);
  choreographer.density = density;
  return choreographer;
}

describe('movimento do palco', () => {
  it('alterna danças calmas e agitadas, sem saltos', () => {
    const choreographer = show(1);
    const levels: number[] = [];
    for (let beat = 0; beat < 4000; beat += 0.5) {
      choreographer.stageAt(beat);
      levels.push(choreographer.movement);
    }
    const sorted = [...levels].sort((a, b) => a - b);
    expect(sorted[0]).toBeGreaterThanOrEqual(0);
    expect(sorted[sorted.length - 1]).toBeLessThanOrEqual(1);
    // A mistura automática é animada: mesmo a parte mais calma tem dança.
    expect(sorted[Math.floor(sorted.length * 0.1)]).toBeLessThan(0.42);
    expect(sorted[Math.floor(sorted.length * 0.9)]).toBeGreaterThan(0.75);
    const jumps = levels.slice(1).map((level, index) => Math.abs(level - levels[index]));
    expect(Math.max(...jumps)).toBeLessThan(0.13);
  });

  it('densidade maior põe mais personagens em cena', () => {
    const [few, normal, many] = [0.5, 1, 2].map((density) => {
      const choreographer = show(2, density);
      let total = 0;
      for (let beat = 0; beat < 4000; beat += 4) total += choreographer.stageAt(beat).length;
      return total;
    });
    expect(few).toBeLessThan(normal);
    expect(normal).toBeLessThan(many);
  });
});

describe('marcas da casca', () => {
  it('variam em quem amadurece e só mudam a textura do resto', () => {
    const random = Random.seeded(3);
    const natural = Array.from({ length: 200 }, () => createMarkings(random));
    expect(
      new Set(natural.map(({ blushStrength }) => blushStrength.toFixed(3))).size,
    ).toBeGreaterThan(100);
    const clean = Array.from({ length: 50 }, () => createMarkings(random, true));
    for (const { blemishes, blushStrength } of clean) expect(blemishes + blushStrength).toBe(0);
  });
});

describe('oclusão ambiente', () => {
  it('escurece as dobras e nunca clareia', () => {
    // Malhas mais leves: o cálculo é o mesmo, e são todos os personagens.
    setDetail(0.5);
    let shaded = 0;
    for (const character of CHARACTERS) {
      const detail = character.detail();
      const parts = detail ? [character.body(), detail] : [character.body()];
      const before = parts.map((part) => part.getAttribute('color').array.slice());
      bakeOcclusion(parts, 24);
      let darker = 0;
      parts.forEach((part, which) =>
        part.getAttribute('color').array.forEach((value, index) => {
          const original = before[which][index];
          if (value > original + 1e-4 || value < 0)
            throw new Error(`cor inválida: ${character.name}`);
          if (value < original * 0.97) darker++;
        }),
      );
      if (darker) shaded++;
    }
    setDetail(1);
    expect(shaded).toBeGreaterThan(CHARACTERS.length * 0.8);
  }, 20_000);
});

describe('melancia', () => {
  /** Alturas dos triângulos virados para cima. */
  function topHeights(geometry: BufferGeometry): Set<string> {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const position = flat.getAttribute('position');
    const heights = new Set<string>();
    for (let index = 0; index < position.count; index += 3) {
      const [a, b, c] = [0, 1, 2].map((corner) =>
        new Vector3().fromBufferAttribute(position, index + corner),
      );
      const normal = b.sub(a).cross(c.sub(a));
      if (normal.length() > 1 && normal.normalize().y > 0.999) heights.add(a.y.toFixed(1));
    }
    return heights;
  }

  it('a parte branca fica abaixo da polpa e da casca, sem dividir o mesmo plano', () => {
    const watermelon = CHARACTERS.find(({ name }) => name === 'melancia');
    const detail = watermelon?.detail();
    if (!watermelon || !detail) throw new Error('sem melancia');
    const [flesh] = topHeights(watermelon.body());
    const rinds = topHeights(detail);
    expect(rinds).toContain((Number(flesh) - 1.6).toFixed(1));
  });
});
