import { Random } from '../show/random';
import { TRIAL_STEP, castShow, parseTrial, planTakes, scoreOf } from './trial';

const SHOW = { density: 1, objects: 1, floor: true };
const TAKE = Math.round(20 / TRIAL_STEP);

describe('roteiro de medição', () => {
  it('só existe com semente e duração no endereço', () => {
    expect(parseTrial(new URLSearchParams('medir=60'))).toBeUndefined();
    expect(parseTrial(new URLSearchParams('semente=7'))).toBeUndefined();
    const trial = parseTrial(
      new URLSearchParams('medir=60&semente=7&nivel=ultra&modo=bebe&tela=3440x1440&parar=90'),
    )!;
    expect(trial.seconds).toBe(60);
    expect(trial.seed).toBe(7);
    expect(trial.quality).toBe('ultra');
    expect(trial.mode).toBe('baby');
    expect(trial.screen).toEqual({ width: 3440, height: 1440 });
    expect(trial.hold).toBe(90);
  });

  it('separa o sorteio de cada parte do show', () => {
    const one = Random.seeded(7);
    const other = Random.seeded(7);
    // Gastar sorteios em uma parte não muda as outras.
    for (let draw = 0; draw < 50; draw++) one.fork(2).range(0, 1);
    for (let draw = 0; draw < 50; draw++) one.range(0, 1);
    expect(one.fork(1).range(0, 1)).toBe(other.fork(1).range(0, 1));
    expect(one.fork(1).range(0, 1)).not.toBe(one.fork(2).range(0, 1));
    // Sem semente, o show continua sorteado de verdade.
    const loose = new Random();
    expect(loose.fork(1)).toBe(loose);
    expect(loose.repeatable).toBe(false);
    expect(one.repeatable).toBe(true);
  });

  for (const [width, height] of [
    [3440, 1440],
    [1920, 1080],
  ]) {
    it(`repete as mesmas tomadas e a mesma dança em ${width}x${height}`, () => {
      const plan = () => planTakes(Random.seeded(7), width, height, SHOW, 1, TAKE);
      const takes = plan();
      expect(plan()).toEqual(takes);

      const dance = () => {
        const random = Random.seeded(7);
        const timeline = scoreOf(random);
        const show = castShow(random, timeline, width, height, SHOW);
        const seen: number[] = [];
        for (let frame = 0; frame <= takes[0].from + 120; frame++) {
          const performers = show.stageAt(timeline.beatAt(frame * TRIAL_STEP));
          if (frame < takes[0].from) continue;
          for (const { x, y, size } of performers) seen.push(x, y, size);
        }
        return seen;
      };
      const seen = dance();
      expect(seen.length).toBeGreaterThan(0);
      expect(dance()).toEqual(seen);
    });

    it(`pega o chão cheio, o voo com holofotes e a troca de elenco em ${width}x${height}`, () => {
      const takes = planTakes(Random.seeded(7), width, height, SHOW, 1, TAKE);
      expect(takes.map((take) => take.name).sort()).toEqual(['flight', 'floor', 'recast']);
      const named = (name: string) => takes.find((take) => take.name === name)!;
      expect(named('floor').ground).toBeGreaterThanOrEqual(0.99);
      expect(named('floor').crowd).toBeGreaterThanOrEqual(8);
      expect(named('flight').ground).toBeLessThanOrEqual(0.01);
      expect(named('flight').lit).toBe(1);
      expect(named('flight').crowd).toBeGreaterThanOrEqual(8);
      expect(named('recast').entries).toBeGreaterThanOrEqual(4);
      // As tomadas não se sobrepõem e vêm na ordem do show.
      for (let index = 1; index < takes.length; index++)
        expect(takes[index].from).toBeGreaterThanOrEqual(takes[index - 1].from + TAKE);
    });
  }

  it('sem chão, como no modo bebê, mede o palco mais cheio que sobrar', () => {
    const baby = { density: 0.35, objects: 0.5, floor: false };
    const takes = planTakes(Random.seeded(7), 3440, 1440, baby, 0.75, TAKE);
    expect(takes).toHaveLength(3);
    expect(takes.some((take) => take.name === 'floor')).toBe(false);
    for (const take of takes) expect(take.crowd).toBeGreaterThan(0);
  });
});
