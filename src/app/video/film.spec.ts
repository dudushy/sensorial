import { Courtesy, FRAMES_PER_SECOND, brightnessAt, planFilm, timelineOf } from './film';

describe('Plano do vídeo', () => {
  for (const minutes of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    it(`de ${minutes} min acaba junto com uma música, sem pressa nem arrasto`, () => {
      for (let seed = 0; seed < 60; seed++) {
        const plan = planFilm(minutes, seed);
        const timeline = timelineOf(plan);
        const last = timeline.sceneAt(timeline.beatAt(plan.fadeFrom - 1));
        expect(last.acts[0].role).toBe('intro');
        expect(last.acts[last.acts.length - 1].role).toBe('outro');
        expect(last.acts.length).toBeGreaterThan(2);
        expect(last.cues[0].act).toBe(last.acts[1]);
        expect(timeline.secondsAt(last.startBeat + last.beats)).toBeCloseTo(plan.fadeFrom, 6);
        for (const { secondsPerBeat } of last.acts) {
          expect(60 / secondsPerBeat).toBeGreaterThan(46);
          expect(60 / secondsPerBeat).toBeLessThan(145);
        }
      }
    });
  }

  it('segue com músicas normais depois do final marcado', () => {
    for (const minutes of [1, 4, 10]) {
      for (let seed = 0; seed < 2000; seed++) {
        const plan = planFilm(minutes, seed * 7919);
        const timeline = timelineOf(plan);
        const last = timeline.sceneAt(timeline.beatAt(plan.fadeFrom - 1));
        const { acts } = timeline.sceneAt(last.startBeat + last.beats);
        expect(60 / acts[0].secondsPerBeat).toBeLessThan(130);
      }
    }
  });

  it('mais lento, também acaba junto com a música', () => {
    const scenery = { density: 0.5, objects: 0, speed: 0.8 };
    for (let seed = 0; seed < 60; seed++) {
      const plan = planFilm(3, seed, ['calm'], scenery);
      const timeline = timelineOf(plan);
      const last = timeline.sceneAt(timeline.beatAt((plan.fadeFrom - 1) * 0.8));
      const end = timeline.secondsAt(last.startBeat + last.beats) / 0.8;
      expect(end).toBeCloseTo(plan.fadeFrom, 6);
    }
  });

  it('abre do preto e termina no preto', () => {
    const plan = planFilm(3, 5);
    expect(brightnessAt(0, plan)).toBe(0);
    expect(brightnessAt(30, plan)).toBe(1);
    expect(brightnessAt(plan.seconds - 1 / FRAMES_PER_SECOND, plan)).toBe(0);
  });
});

describe('Descanso da gravação', () => {
  it('cresce quando o show da tela perde quadros e some quando ele está bem', () => {
    const courtesy = new Courtesy();
    for (let turn = 0; turn < 40; turn++) courtesy.observe(60);
    expect(courtesy.rest).toBe(0);
    for (let turn = 0; turn < 5; turn++) courtesy.observe(45);
    expect(courtesy.rest).toBeGreaterThan(10);
    for (let turn = 0; turn < 60; turn++) courtesy.observe(60);
    expect(courtesy.rest).toBe(0);
  });

  it('não insiste quando descansar não adianta', () => {
    const courtesy = new Courtesy();
    courtesy.observe(60);
    let longest = 0;
    for (let turn = 0; turn < 80; turn++) {
      courtesy.observe(30);
      longest = Math.max(longest, courtesy.rest);
    }
    expect(longest).toBeLessThanOrEqual(120);
    expect(courtesy.rest).toBe(0);
  });
});
