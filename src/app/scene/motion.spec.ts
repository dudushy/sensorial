import { Quaternion, Vector3 } from '../engine';
import { CHARACTERS } from './cast';
import { ball, join, setDetail } from './geometry';
import { rig } from './limbs';
import { FEELS, Motion } from './motion';
import { feelOf } from './natures';

/** Anda para o lado, para de repente, e devolve o quanto o corpo ainda balança depois. */
function swayAfterStop(motion: Motion, rest: number): number {
  const place = new Vector3();
  const turn = new Quaternion();
  let widest = 0;
  for (let frame = 0; frame < 60 * (1 + rest) + 40; frame++) {
    if (frame < 60) place.x += 6;
    motion.update(frame / 60, 0, 0, place, turn, false);
    if (frame >= 60 * (1 + rest))
      widest = Math.max(widest, Math.abs(motion.uniforms.uSoft.value.x));
  }
  return widest;
}

describe('física dos materiais', () => {
  const feel = (name: string) => feelOf(CHARACTERS.find((one) => one.name === name)!);

  it('cada um é feito do que parece', () => {
    expect(feel('pudim')).toBe(FEELS.jelly);
    expect(feel('robô')).toBe(FEELS.rigid);
    expect(feel('hambúrguer')).toBe(FEELS.soft);
    expect(feel('melancia').wet).toBeGreaterThan(0);
  });

  it('metal não cede, pão cede e gelatina treme por mais tempo', () => {
    const [metal, bread, jelly] = (['rigid', 'soft', 'jelly'] as const).map((name) => [
      swayAfterStop(new Motion(FEELS[name]), 0),
      swayAfterStop(new Motion(FEELS[name]), 1),
    ]);
    expect(metal).toEqual([0, 0]);
    expect(bread[0]).toBeGreaterThan(0.01);
    expect(jelly[1]).toBeGreaterThan(bread[1] * 3);
  });

  it('com "reduzir movimento", nada balança', () => {
    const motion = new Motion(FEELS.jelly);
    const place = new Vector3();
    for (let frame = 0; frame < 60; frame++) {
      place.x += frame % 20;
      motion.update(frame / 60, frame / 40, 1, place, new Quaternion(), true);
    }
    const { uSoft, uPull, uRipple } = motion.uniforms;
    expect(Math.hypot(uSoft.value.x, uSoft.value.z, uRipple.value.x)).toBe(0);
    expect(Math.max(...uPull.value.map((pull) => pull.length()))).toBe(0);
  });
});

describe('partes que se mexem', () => {
  it('junta peças com e sem articulação, e aceita no máximo duas', () => {
    const arm = () =>
      rig(ball([10, 0, 0], 5, '#ffffff', 8), 'fin', { at: [5, 0, 0], axis: [0, 0, 1] });
    const joined = join(ball([0, 0, 0], 5, '#ffffff', 8), arm());
    const { count } = joined.getAttribute('position');
    expect(joined.getAttribute('swing').count).toBe(count);
    const nested = rig(arm(), 'claw', { at: [0, 0, 0], axis: [0, 0, 1] });
    expect(() => rig(nested, 'leg', { at: [0, 0, 0], axis: [0, 0, 1] })).toThrow();
  });

  it('todo bicho tem alguma parte que não para', () => {
    setDetail(0.45);
    const still = CHARACTERS.slice(-42).flatMap(({ name, body, detail }) =>
      [body(), detail()].some((part) => part?.hasAttribute('swing')) ? [] : [name],
    );
    setDetail(1);
    expect(still).toEqual([]);
  });
});
