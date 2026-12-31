import { InstancedMesh, Color } from '../engine';
import { Random } from '../show/random';
import { Timeline } from '../show/timeline';
import { Ambience } from './ambience';
import { CHARACTERS } from './cast';
import { Choreographer } from './choreographer';
import { contrastingHue, dominantHue, hueDistance } from './colors';
import { setDetail } from './geometry';
import { TONES } from './tones';

/** Em quantas das 8 fatias do círculo de cores há alguém. */
const variety = (hues: number[]) => new Set(hues.map((hue) => Math.floor(hue / 45) % 8)).size;

describe('cores', () => {
  it('a tabela de tons acompanha os personagens', () => {
    setDetail(0.45);
    const wrong = CHARACTERS.flatMap(({ name, body, detail }) => {
      const hue = dominantHue([body(), detail()]);
      const listed = TONES[name];
      const same =
        hue === null || listed === null || listed === undefined
          ? hue === listed
          : hueDistance(hue, listed) <= 10;
      return same ? [] : [`${name}: ${hue}`];
    });
    setDetail(1);
    expect(wrong).toEqual([]);
    expect(Object.keys(TONES).length).toBe(CHARACTERS.length);
  }, 20_000);

  it('os enfeites têm sempre o arco-íris inteiro', () => {
    const ambience = new Ambience(Random.seeded(3));
    const color = new Color();
    for (let seconds = 0; seconds < 1800; seconds += 20) {
      ambience.update(seconds, 1920, 1080);
      const hues: number[] = [];
      ambience.root.traverse((object) => {
        if (!(object instanceof InstancedMesh) || !object.visible) return;
        for (let index = 0; index < object.count; index++) {
          object.getColorAt(index, color);
          hues.push(color.getHSL({ h: 0, s: 0, l: 0 }).h * 360);
        }
      });
      expect(variety(hues)).toBeGreaterThanOrEqual(7);
    }
  });

  it('o palco mistura cores e quase nunca repete personagem', () => {
    const counts: number[] = [];
    let [twins, moments] = [0, 0];
    for (const seed of [1, 2, 3]) {
      const random = Random.seeded(seed);
      const show = new Choreographer(random, new Timeline(random), 1920, 1080);
      for (let beat = 0; beat < 3000; beat += 4) {
        const performers = show.stageAt(beat);
        const species = performers.map(({ look }) => look.species);
        if (new Set(species).size < species.length) twins++;
        moments++;
        const stage = performers.map(({ look }) => look.hue);
        if (stage.length < 6) continue;
        // Os neutros (panda, ovelha) contam como mais uma cor.
        const hues = stage.filter((hue) => hue !== null);
        counts.push(variety(hues) + (hues.length < stage.length ? 1 : 0));
      }
    }
    expect(twins / moments).toBeLessThan(0.05);
    counts.sort((a, b) => a - b);
    expect(counts[Math.floor(counts.length * 0.05)]).toBeGreaterThanOrEqual(3);
    expect(counts[Math.floor(counts.length / 2)]).toBeGreaterThanOrEqual(5);
  });

  it('cada holofote foge da cor dos outros', () => {
    const random = Random.seeded(9);
    for (let round = 0; round < 200; round++) {
      const hues: number[] = [];
      for (let lamp = 0; lamp < 4; lamp++) {
        const hue = contrastingHue(random, hues);
        for (const other of hues) expect(hueDistance(hue, other)).toBeGreaterThan(25);
        hues.push(hue);
      }
    }
  });
});
