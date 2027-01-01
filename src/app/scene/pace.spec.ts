import { Pace, Verdict, openingBudget, openingFits } from './pace';

/** Roda o show por alguns segundos: `screen` é o ritmo da tela, `work` o tempo de desenhar. */
function run(pace: Pace, from: number, seconds: number, screen: number, work: number) {
  const verdicts: Verdict[] = [];
  let probed = 0;
  let now = from;
  while (now < from + seconds * 1000) {
    if (pace.probing) probed++;
    // A tela só mostra o quadro no próximo múltiplo do ritmo dela.
    now += pace.probing ? screen : Math.ceil(work / screen) * screen;
    const verdict = pace.record(now, false);
    if (verdict) verdicts.push(verdict);
  }
  return { verdicts, probed, now };
}

describe('ritmo dos quadros', () => {
  it('navegador limitado a 30 quadros por segundo não é aparelho lento', () => {
    const { verdicts, probed } = run(new Pace(), 1000, 120, 33.3, 5);
    expect(verdicts).toEqual([]);
    expect(probed).toBe(12);
  });

  it('aparelho que não dá conta é lento, com ou sem limite', () => {
    expect(run(new Pace(), 1000, 10, 16.7, 30).verdicts).toContain('slow');
    expect(run(new Pace(), 1000, 10, 33.3, 50).verdicts).toContain('slow');
  });

  it('percebe quando o limite começa no meio do show e quando ele acaba', () => {
    const pace = new Pace();
    const plugged = run(pace, 1000, 60, 16.7, 5);
    const battery = run(pace, plugged.now, 60, 33.3, 5);
    expect([...plugged.verdicts, ...battery.verdicts]).not.toContain('slow');
    expect(run(pace, battery.now, 400, 16.7, 30).verdicts).toContain('slow');
  });

  it('janela coberta por outra, a 1 quadro por segundo, não é lentidão', () => {
    const pace = new Pace();
    const covered = run(pace, 1000, 60, 1010, 5);
    const back = run(pace, covered.now, 15, 10, 5);
    expect([...covered.verdicts, ...back.verdicts]).toEqual([]);
  });

  it('atraso que acaba durante a medição da tela não conta', () => {
    const pace = new Pace();
    let now = 1000;
    while (!pace.probing) pace.record((now += 100), false);
    expect(run(pace, now, 15, 10, 5).verdicts).toEqual([]);
  });

  it('com folga, não pede nada: o nível escolhido na abertura fica', () => {
    const pace = new Pace();
    expect(run(pace, 1000, 600, 10, 5).verdicts).toEqual([]);
    expect(pace.held).toBe(true);
  });

  it('um engasgo passageiro não é lentidão: só três janelas lentas seguidas', () => {
    const pace = new Pace();
    let now = 1000;
    /** Janelas inteiras de 60 quadros; os da medição da tela não contam. */
    const feed = (windows: number, step: number) => {
      const verdicts: Verdict[] = [];
      for (let frames = 0; frames < windows * 60;) {
        if (!pace.probing) frames++;
        const verdict = pace.record((now += pace.probing ? 16.7 : step), false);
        if (verdict) verdicts.push(verdict);
      }
      return verdicts;
    };
    pace.record(now, false);
    expect(feed(2, 16.7)).toEqual([]);
    // A primeira janela lenta só mede a tela; as duas seguintes ainda não bastam.
    expect(feed(3, 33.4)).toEqual([]);
    // Voltou ao normal: a contagem recomeça.
    expect(feed(1, 16.7)).toEqual([]);
    expect(feed(2, 33.4)).toEqual([]);
    expect(feed(1, 33.4)).toEqual(['slow']);
  });

  it('ignora a montagem', () => {
    const pace = new Pace();
    for (let now = 0; now < 60_000; now += 100) expect(pace.record(now, true)).toBeUndefined();
    expect(pace.probing).toBe(false);
  });
});

describe('ritmo dos quadros em tela rápida', () => {
  const beat = 1000 / 90;

  it('em 90 Hz, show que perde a batida em todo quadro é lento, se a batida foi medida', () => {
    // 15 ms de desenho: cada quadro leva duas batidas, 22 ms, 45 por segundo.
    const unaware = run(new Pace(), 1000, 60, beat, 15);
    expect(unaware.verdicts).not.toContain('slow');
    const pace = new Pace();
    pace.screen = beat;
    expect(run(pace, 1000, 60, beat, 15).verdicts).toContain('slow');
  });

  it('em 100 e 110 Hz, show a uma batida sim e outra não também é lento', () => {
    for (const hertz of [100, 110]) {
      // 15 ms de desenho: duas batidas por quadro, 20 ms e 18,2 ms, abaixo dos 20,8 ms do palpite.
      const pace = new Pace();
      pace.screen = 1000 / hertz;
      expect(run(pace, 1000, 60, 1000 / hertz, 15).verdicts).toContain('slow');
      const steady = new Pace();
      steady.screen = 1000 / hertz;
      expect(run(steady, 1000, 60, 1000 / hertz, 7).verdicts).toEqual([]);
    }
  });

  it('em 90 Hz, show na batida da tela continua bom', () => {
    const pace = new Pace();
    pace.screen = beat;
    expect(run(pace, 1000, 60, beat, 8).verdicts).toEqual([]);
  });

  it('tela que caiu para 60 Hz depois da abertura não vira aparelho lento', () => {
    const pace = new Pace();
    pace.screen = beat;
    expect(run(pace, 1000, 120, 1000 / 60, 8).verdicts).not.toContain('slow');
  });

  it('em 60 e 120 Hz nada muda', () => {
    for (const hertz of [60, 120]) {
      const known = new Pace();
      known.screen = 1000 / hertz;
      const work = 18;
      expect(run(known, 1000, 60, 1000 / hertz, work).verdicts).toEqual(
        run(new Pace(), 1000, 60, 1000 / hertz, work).verdicts,
      );
    }
  });
});

describe('limite do teste da abertura', () => {
  const frame = (hertz: number) => 1000 / hertz;

  it('é um número inteiro de batidas da tela que ainda dá 60 quadros por segundo', () => {
    // 60 Hz: uma batida, e um quadro em doze pode perdê-la.
    expect(openingBudget(frame(60))).toBeCloseTo(18, 1);
    // 90 Hz: duas batidas já seriam 45 por segundo; tem de caber em uma.
    expect(openingBudget(frame(90))).toBeCloseTo(12, 1);
    expect(openingBudget(frame(75))).toBeCloseTo(14.4, 1);
    // 120 e 144 Hz: duas batidas.
    expect(openingBudget(frame(120))).toBeCloseTo(17.33, 1);
    expect(openingBudget(frame(144))).toBeCloseTo(14.44, 1);
    expect(openingBudget(frame(240))).toBeCloseTo(17, 1);
  });

  it('não se perde com a imprecisão da medição do ritmo', () => {
    expect(openingBudget(16.9)).toBeCloseTo(18.25, 1);
    expect(openingBudget(8.4)).toBeCloseTo(17.47, 1);
    expect(openingBudget(11.3)).toBeCloseTo(12.2, 1);
  });

  it('em tela limitada a 30 por segundo, vale o ritmo dela; sem ritmo, 60 por segundo', () => {
    expect(openingBudget(frame(30))).toBeCloseTo(36, 1);
    expect(openingBudget(undefined)).toBeCloseTo(18, 1);
  });

  it('o celular de 90 Hz medido: o Baixo cabe, e o Médio e o Alto, que o show fazia a 30, não', () => {
    const budget = openingBudget(11.1);
    expect(11.1).toBeLessThanOrEqual(budget);
    // O Médio a 80% da resolução mediu 12,6 ms no teste e o show andou a 23.
    expect(12.6).toBeGreaterThan(budget);
    expect(14.1).toBeGreaterThan(budget);
    expect(17.6).toBeGreaterThan(budget);
  });
});

describe('veredito do teste da abertura', () => {
  const frame = (hertz: number) => 1000 / hertz;
  /** Quinze quadros que contam: `late` deles levam `beats` batidas, os outros uma só. */
  const test = (hertz: number, late: number, beats: number, usual = 1) =>
    Array.from({ length: 15 }, (_, index) => frame(hertz) * (index < late ? beats : usual));

  it('cabe quem anda no ritmo da tela, com um atraso isolado', () => {
    for (const hertz of [60, 90, 100, 120, 144]) {
      expect(openingFits(test(hertz, 0, 2), frame(hertz))).toBe(true);
    }
    expect(openingFits(test(60, 1, 2), frame(60))).toBe(true);
    expect(openingFits(test(90, 1, 2), frame(90))).toBe(true);
    // Em 120 Hz o show anda de duas em duas batidas: isso é caber.
    expect(openingFits(test(120, 0, 2, 2), frame(120))).toBe(true);
    expect(openingFits(test(120, 1, 3, 2), frame(120))).toBe(true);
  });

  it('não cabe quem perde a batida em dois quadros de quinze, como o Médio no celular de 90 Hz', () => {
    expect(openingFits(test(90, 2, 2), frame(90))).toBe(false);
    expect(openingFits(test(60, 2, 2), frame(60))).toBe(false);
  });

  it('em tela de várias batidas, quadro adiantado não compensa quadro atrasado', () => {
    // Oito quadros de três batidas e sete de uma: a média fica abaixo do limite de 17,3 ms.
    const uneven = test(120, 8, 3);
    const mean = uneven.reduce((sum, time) => sum + time, 0) / uneven.length;
    expect(mean).toBeLessThan(openingBudget(frame(120)));
    expect(openingFits(uneven, frame(120))).toBe(false);
  });

  it('a oscilação da hora do quadro em torno da batida não conta como atraso', () => {
    const jittery = Array.from({ length: 15 }, (_, index) => frame(60) + (index % 2 ? 3 : -3));
    expect(openingFits(jittery, frame(60))).toBe(true);
  });

  it('sem ritmo medido, vale a média; sem quadros, não cabe', () => {
    expect(openingFits(test(60, 0, 2), undefined)).toBe(true);
    expect(openingFits(test(30, 0, 2), undefined)).toBe(false);
    expect(openingFits([], frame(60))).toBe(false);
  });
});
