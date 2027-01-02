import { above, capped, markOf, recoveryOf, tightRecoveryOf } from './guard';

const NOW = 1_000_000;
/** Anotação de um minuto atrás: de um navegador que fechou. */
const OLD = (quality: Parameters<typeof markOf>[0]) => markOf(quality, NOW - 60_000);

describe('vigia de fechamento', () => {
  it('sem anotação, não há fechamento e o teto guardado continua', () => {
    expect(recoveryOf(null, null, NOW)).toEqual({ ceiling: undefined });
    expect(recoveryOf(null, 'medium', NOW)).toEqual({ ceiling: 'medium' });
  });

  it('um fechamento põe o teto um nível abaixo do que fechou', () => {
    expect(recoveryOf(OLD('ultra'), null, NOW)).toEqual({ crashed: 'ultra', ceiling: 'high' });
    expect(recoveryOf(OLD('low'), null, NOW)).toEqual({ crashed: 'low', ceiling: 'light' });
    expect(recoveryOf(OLD('light'), null, NOW)).toEqual({ crashed: 'light', ceiling: 'minimal' });
  });

  it('o mais leve não tem para onde descer', () => {
    expect(recoveryOf(OLD('minimal'), null, NOW)).toEqual({
      crashed: 'minimal',
      ceiling: 'minimal',
    });
  });

  it('em TV de pouca memória, abaixo do 3D leve vem o pixelado, e nunca o 2D, que gasta mais', () => {
    const sparing = { ceiling: 'light', sparing: true };
    expect(tightRecoveryOf(OLD('low'), null, NOW)).toEqual({ crashed: 'low', ceiling: 'light' });
    expect(tightRecoveryOf(OLD('light'), null, NOW)).toEqual({ crashed: 'light', ...sparing });
    // O 2D escolhido à mão também fechou, e a visita seguinte continua poupando.
    expect(tightRecoveryOf(OLD('minimal'), null, NOW)).toEqual({ crashed: 'minimal', ...sparing });
    expect(tightRecoveryOf(null, 'minimal', NOW)).toEqual(sparing);
    expect(tightRecoveryOf(OLD('light'), 'minimal', NOW)).toEqual({ crashed: 'light', ...sparing });
    expect(tightRecoveryOf(OLD('ultra'), null, NOW)).toEqual({ crashed: 'ultra', ceiling: 'low' });
    expect(tightRecoveryOf(null, null, NOW)).toEqual({ ceiling: undefined });
  });

  it('um fechamento novo nunca sobe o teto', () => {
    expect(recoveryOf(OLD('ultra'), 'low', NOW)).toEqual({ crashed: 'ultra', ceiling: 'low' });
    expect(recoveryOf(OLD('medium'), 'high', NOW)).toEqual({ crashed: 'medium', ceiling: 'low' });
  });

  it('anotação renovada há pouco é de outra aba aberta, e não de um fechamento', () => {
    expect(recoveryOf(markOf('ultra', NOW - 2000), null, NOW)).toEqual({ ceiling: undefined });
    expect(recoveryOf(markOf('ultra', NOW - 7000), null, NOW)).toEqual({
      crashed: 'ultra',
      ceiling: 'high',
    });
    // Sem hora, como em uma anotação estragada, vale como fechamento.
    expect(recoveryOf('ultra', null, NOW)).toEqual({ crashed: 'ultra', ceiling: 'high' });
  });

  it('ignora o que não for um nível', () => {
    expect(recoveryOf('{"x":1}', 'enorme', NOW)).toEqual({ ceiling: undefined });
  });

  it('o teto segura o palpite do aparelho e diz o que passa dele', () => {
    expect(capped('ultra', 'medium')).toBe('medium');
    expect(capped('low', 'medium')).toBe('low');
    expect(capped('ultra', undefined)).toBe('ultra');
    expect(above('high', 'medium')).toBe(true);
    expect(above('medium', 'medium')).toBe(false);
    expect(above('ultra', undefined)).toBe(false);
  });
});
