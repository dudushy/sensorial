import { CHARACTERS } from './cast';
import { FIRST_TRICK, LIMB_NAMES, FIRST_LIMB, lifted } from './limbs';
import { ball, setDetail } from './geometry';
import { trickShare } from './motion';
import { bodyMove, trickArms, trickOf, trickProgress } from './tricks';

const REST = bodyMove({}, 0);

describe('número de cada personagem', () => {
  it('começa e termina no lugar, sem tranco no meio', () => {
    for (const character of CHARACTERS) {
      const trick = trickOf(character);
      let last = { ...REST };
      // Uma conferência por personagem: uma por passo deixava o teste lento demais.
      let jump = 0;
      let thinnest = 1;
      let widest = 1;
      for (let step = 1; step <= 600; step++) {
        const move = bodyMove(trick, step / 600);
        jump = Math.max(jump, Math.abs(move.x - last.x), Math.abs(move.y - last.y));
        thinnest = Math.min(thinnest, move.wide, move.tall);
        widest = Math.max(widest, move.wide, move.tall);
        last = { ...move };
      }
      expect(jump).toBeLessThan(3);
      expect(thinnest).toBeGreaterThan(0.6);
      expect(widest).toBeLessThan(1.4);
      expect(Math.hypot(last.x, last.y)).toBeLessThan(0.01);
      expect(last.wide).toBeCloseTo(1);
      // Só sobram voltas inteiras.
      for (const tilt of [last.tiltX, last.tiltY, last.tiltZ])
        expect(Math.cos(tilt)).toBeCloseTo(1);
    }
  });

  it('é variado, e nem todos se exibem ao mesmo tempo', () => {
    const tricks = CHARACTERS.map((character) => JSON.stringify(trickOf(character)));
    expect(new Set(tricks).size).toBeGreaterThan(90);
    const busy = (beat: number) =>
      [0, 1, 2, 3].filter((turn) => trickProgress({}, beat, turn) > 0).length;
    for (let beat = 0; beat < 32; beat += 0.5) expect(busy(beat)).toBeLessThan(3);
  });

  it('as partes voltam ao lugar no fim', () => {
    for (let kind = FIRST_TRICK; kind < LIMB_NAMES.length + FIRST_LIMB; kind++) {
      for (const phase of [0, 0.4, 0.98]) {
        expect(trickShare(kind + phase, 0, 3.3)).toBe(0);
        const end = trickShare(kind + phase, 0.99999, 3.3);
        // Quem gira termina em uma volta inteira.
        expect(LIMB_NAMES[kind - FIRST_LIMB] === 'whirl' ? 1 - end : end).toBeCloseTo(0, 3);
      }
    }
    const kinds = lifted(ball([0, 0, 0], 5, '#ffffff', 8), [0, 9, 0]).getAttribute('swing');
    expect(kinds.getW(0)).toBeGreaterThanOrEqual(FIRST_TRICK);
  });

  it('o macaco sacode a banana e volta ao passo da dança', () => {
    const dance = [0, 1].map(() => ({ raise: 0.2, reach: 0, bend: 0, curl: 0 }));
    const monkey = trickOf(CHARACTERS.find(({ name }) => name === 'macaco')!);
    expect(trickArms(monkey, 0, dance)).toBe(dance);
    expect(trickArms(monkey, 0.5, dance)[0].raise).toBeGreaterThan(1.4);
    setDetail(1);
  });
});
