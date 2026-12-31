import { InstancedMesh, Color } from '../engine';
import { Random } from '../show/random';
import { Timeline } from '../show/timeline';
import { Ambience } from './ambience';
import { CHARACTERS, FAMILIES } from './cast';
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

  it('no show, o palco é de uma trupe: poucos personagens, repetidos e de cores distantes', () => {
    const familyOf = (species: number) =>
      FAMILIES.find(({ members }) => members.includes(species))!.name;
    let [few, twins, colorful, crowded, moments] = [0, 0, 0, 0, 0];
    const seen = new Set<string>();
    for (const seed of [1, 2, 3]) {
      const random = Random.seeded(seed);
      const show = new Choreographer(random, new Timeline(random), 1920, 1080);
      for (let beat = 0; beat < 3000; beat += 4) {
        const performers = show.stageAt(beat);
        if (!performers.length) continue;
        const families = performers.map(({ look }) => familyOf(look.species));
        families.forEach((family) => seen.add(family));
        moments++;
        // Na troca de música, a trupe que sai cruza com a que entra.
        if (new Set(families).size <= 3) few++;
        if (performers.length < 4) continue;
        crowded++;
        if (new Set(families).size < families.length) twins++;
        const hues = performers.map(({ look }) => look.hue);
        const tones = hues.filter((hue) => hue !== null);
        if (variety(tones) + (tones.length < hues.length ? 1 : 0) >= 2) colorful++;
      }
    }
    expect(few / moments).toBeGreaterThan(0.9);
    expect(twins / crowded).toBeGreaterThan(0.95);
    expect(colorful / crowded).toBeGreaterThan(0.85);
    // A cada música, outra trupe: ao longo do show, passa muita gente.
    expect(seen.size).toBeGreaterThan(20);
  });

  it('sem chão, o palco mistura cores e quase nunca repete personagem', () => {
    const counts: number[] = [];
    let [twins, moments] = [0, 0];
    for (const seed of [1, 2, 3]) {
      const random = Random.seeded(seed);
      const show = new Choreographer(random, new Timeline(random), 1920, 1080);
      show.allowFloor(false, 0);
      show.restart();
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
