import { Autopilot, LADDER, Rung } from './autopilot';

const always = () => true;

describe('piloto automático', () => {
  it('cede os efeitos, depois os objetos e só no fim a nitidez', () => {
    const order = LADDER.map(({ quality, density, scale }) =>
      scale < 1 ? 'nitidez' : quality === 'minimal' && density < 1 ? 'objetos' : 'efeitos',
    );
    expect([...new Set(order)]).toEqual(['efeitos', 'objetos', 'nitidez']);
    expect(order.lastIndexOf('efeitos')).toBeLessThan(order.indexOf('objetos'));
    expect(order.lastIndexOf('objetos')).toBeLessThan(order.indexOf('nitidez'));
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
    const matters = (rung: Rung) => rung.density !== density && rung.quality === 'minimal';
    expect(pilot.lower(30, matters)).toBe(true);
    expect(pilot.rung.density).toBe(1);
  });

  it('durante o show, volta uma vez a cada degrau e não passa do teste da abertura', () => {
    const pilot = Autopilot.startingAt('medium');
    expect(pilot.raise(always)).toBe(true);
    pilot.settle();
    expect(pilot.rung.quality).toBe('high');
    expect(pilot.raise(always)).toBe(false);
    pilot.lower(30, always);
    expect(pilot.raise(always)).toBe(true);
    pilot.lower(30, always);
    expect(pilot.raise(always)).toBe(false);
    expect(pilot.rung.quality).toBe('medium');
  });
});
