import { BufferGeometry, Vector3 } from 'three';
import { Random } from '../show/random';
import { Timeline } from '../show/timeline';
import { Choreographer } from './choreographer';
import { FRUITS } from './fruits';
import { createGrowth, grownPoint } from './growth';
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
    expect(sorted[Math.floor(sorted.length * 0.1)]).toBeLessThan(0.3);
    expect(sorted[Math.floor(sorted.length * 0.9)]).toBeGreaterThan(0.75);
    const jumps = levels.slice(1).map((level, index) => Math.abs(level - levels[index]));
    expect(Math.max(...jumps)).toBeLessThan(0.13);
  });

  it('densidade maior põe mais frutas em cena', () => {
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

describe('irregularidades', () => {
  it('cada fruta cresce diferente, sem se deformar demais', () => {
    const random = Random.seeded(3);
    const point = new Vector3(60, 70, 20);
    const results = Array.from({ length: 200 }, () =>
      grownPoint(point.clone(), createGrowth(random)),
    );
    for (const result of results) expect(result.distanceTo(point)).toBeLessThan(25);
    expect(new Set(results.map(({ x }) => x.toFixed(3))).size).toBeGreaterThan(190);
  });
});

describe('oclusão ambiente', () => {
  it('escurece as dobras e nunca clareia', () => {
    let shaded = 0;
    for (const fruit of FRUITS) {
      const detail = fruit.detail();
      const parts = detail ? [fruit.body(), detail] : [fruit.body()];
      const before = parts.map((part) => part.getAttribute('color').array.slice());
      bakeOcclusion(parts, 24);
      let darker = 0;
      parts.forEach((part, which) =>
        part.getAttribute('color').array.forEach((value, index) => {
          const original = before[which][index];
          if (value > original + 1e-4 || value < 0) throw new Error(`cor inválida: ${fruit.name}`);
          if (value < original * 0.97) darker++;
        }),
      );
      if (darker) shaded++;
    }
    expect(shaded).toBeGreaterThan(FRUITS.length * 0.8);
  });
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
    const watermelon = FRUITS.find(({ name }) => name === 'melancia');
    const detail = watermelon?.detail();
    if (!watermelon || !detail) throw new Error('sem melancia');
    const [flesh] = topHeights(watermelon.body());
    const rinds = topHeights(detail);
    expect(rinds).toContain((Number(flesh) - 1.6).toFixed(1));
  });
});
