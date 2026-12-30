import { Random } from './random';
import { LightPlan, directionOf, lampAt } from './direction';
import { Timeline } from './timeline';

describe('direção de cena', () => {
  it('cada parte tem um foco só: ou objetos, ou luzes na coreografia', () => {
    const timeline = new Timeline(Random.seeded(4));
    const plans = new Set<LightPlan>();
    let [calm, danced, beat] = [0, 0, 0];
    for (let count = 0; count < 400; count++) {
      const act = timeline.actAt(beat);
      const direction = directionOf(timeline.sceneAt(beat), act);
      plans.add(direction.plan);
      if (direction.lights > 0) {
        danced++;
        expect(direction.objects).toBeLessThanOrEqual(0.3);
      } else {
        calm++;
        expect(direction.objects).toBeGreaterThan(0.5);
      }
      beat = act.startBeat + act.beats;
    }
    expect(calm).toBeGreaterThan(80);
    expect(danced).toBeGreaterThan(120);
    expect(plans.size).toBe(6);
  });

  it('o chão nem sempre está aceso', () => {
    const timeline = new Timeline(Random.seeded(8));
    const glows: number[] = [];
    for (let beat = 0, count = 0; count < 400; count++) {
      const act = timeline.actAt(beat);
      glows.push(directionOf(timeline.sceneAt(beat), act).floor.glow);
      beat = act.startBeat + act.beats;
    }
    const share = (test: (glow: number) => boolean) => glows.filter(test).length / glows.length;
    expect(share((glow) => glow === 0)).toBeGreaterThan(0.4);
    expect(share((glow) => glow === 1)).toBeGreaterThan(0.05);
    expect(share((glow) => glow === 1)).toBeLessThan(0.35);
  });

  it('a música de ninar é sempre calma', () => {
    const timeline = new Timeline(Random.seeded(5), { mood: 0.05 });
    for (let beat = 0; beat < 2000; beat += 8) {
      const { lights } = directionOf(timeline.sceneAt(beat), timeline.actAt(beat));
      expect(lights).toBe(0);
    }
  });

  it('nenhuma luz pisca nem sai do palco', () => {
    for (const plan of ['drift', 'sweep', 'cross', 'chase', 'breathe', 'solo'] as const) {
      for (const count of [1, 2, 3, 4]) {
        for (let index = 0; index < count; index++) {
          let before = lampAt(plan, 0, index, count).power;
          for (let beat = 0; beat < 64; beat += 0.25) {
            const { x, from, power } = lampAt(plan, beat, index, count);
            for (const place of [x, from]) {
              expect(place).toBeGreaterThan(0.02);
              expect(place).toBeLessThan(0.98);
            }
            expect(power).toBeLessThanOrEqual(1);
            // Um quarto de batida nunca muda mais que um quinto da luz.
            expect(Math.abs(power - before)).toBeLessThan(0.2);
            before = power;
          }
        }
      }
    }
  });
});
