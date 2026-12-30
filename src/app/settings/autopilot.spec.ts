import { Autopilot, LADDER, Rung } from './autopilot';
import { QUALITIES } from './graphics';

const always = () => true;

describe('piloto automático', () => {
  it('começa com poucos objetos, cede um efeito por vez e só no fim a nitidez', () => {
    expect(LADDER[0].quality).toBe('ultra');
    LADDER.forEach(({ quality, density, scale }, index) => {
      const before = LADDER[index - 1];
      if (!before) return;
      expect(density).toBeLessThanOrEqual(before.density);
      expect(density).toBeLessThan(1);
      expect(QUALITIES.indexOf(quality)).toBeLessThanOrEqual(QUALITIES.indexOf(before.quality));
      if (scale < 1) expect([quality, density]).toEqual(['minimal', 0.3]);
    });
    // Na placa de vídeo boa, os objetos cedem antes de qualquer efeito.
    expect(LADDER[1]).toEqual({ ...LADDER[0], density: LADDER[1].density });
    const looks = LADDER.map(({ quality, effects }) => JSON.stringify([quality, effects]));
    expect(new Set(looks).size).toBe(8);
  });

  it('não perde nitidez enquanto passar de 28 quadros por segundo', () => {
    const pilot = Autopilot.startingAt('ultra');
    while (pilot.lower(33, always));
    expect(pilot.rung).toEqual({ quality: 'minimal', density: 0.3, scale: 1 });
    expect(pilot.lower(60, always)).toBe(true);
    expect(pilot.rung.scale).toBeLessThan(1);
  });

  it('devolve a nitidez se perdê-la não deixou o show mais rápido', () => {
    const useless = Autopilot.startingAt('minimal');
    while (useless.rung.scale === 1) useless.lower(50, always);
    expect(useless.lower(48, always)).toBe(true);
    expect(useless.rung).toEqual({ quality: 'minimal', density: 0.3, scale: 1 });
    expect(useless.lower(50, always)).toBe(false);

    const useful = Autopilot.startingAt('minimal');
    while (useful.rung.scale === 1) useful.lower(60, always);
    expect(useful.lower(42, always)).toBe(true);
    expect(useful.rung.scale).toBe(0.65);
    useful.settle();
    expect(useful.raise(always)).toBe(true);
    expect(useful.rung.scale).toBe(0.8);
  });

  it('pula os degraus que não mudariam nada para quem escolheu os gráficos', () => {
    const pilot = Autopilot.startingAt('high');
    const { density } = pilot.rung;
    const matters = (rung: Rung) => rung.density !== density;
    expect(pilot.lower(30, matters)).toBe(true);
    expect(pilot.rung).toEqual({ quality: 'minimal', density: 0.3, scale: 1 });
  });

  it('durante o show, volta uma vez a cada degrau e não passa do teste da abertura', () => {
    const pilot = Autopilot.startingAt('medium');
    expect(pilot.raise(always)).toBe(true);
    pilot.settle();
    expect(pilot.rung.quality).toBe('high');
    const best = pilot.rung;
    expect(pilot.raise(always)).toBe(false);
    pilot.lower(30, always);
    expect(pilot.raise(always)).toBe(true);
    expect(pilot.rung).toBe(best);
    pilot.lower(30, always);
    expect(pilot.raise(always)).toBe(false);
    expect(pilot.rung.quality).toBe('medium');
  });
});
