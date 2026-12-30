import { Pace, Verdict } from './pace';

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
    expect(verdicts).not.toContain('slow');
    expect(verdicts).toContain('smooth');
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

  it('só chama de folgado depois de um tempo sem atraso, e ignora a montagem', () => {
    expect(run(new Pace(), 1000, 15, 16.7, 5).verdicts).toEqual([]);
    expect(run(new Pace(), 1000, 25, 10, 5).verdicts).toEqual(['smooth']);
    const pace = new Pace();
    for (let now = 0; now < 60_000; now += 100) expect(pace.record(now, true)).toBeUndefined();
    expect(pace.probing).toBe(false);
  });
});
