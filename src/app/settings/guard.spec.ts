import { above, capped, recoveryOf } from './guard';

describe('vigia de fechamento', () => {
  it('sem anotação, não há fechamento e o teto guardado continua', () => {
    expect(recoveryOf(null, null)).toEqual({ ceiling: undefined });
    expect(recoveryOf(null, 'medium')).toEqual({ ceiling: 'medium' });
  });

  it('um fechamento põe o teto um nível abaixo do que fechou', () => {
    expect(recoveryOf('ultra', null)).toEqual({ crashed: 'ultra', ceiling: 'high' });
    expect(recoveryOf('low', null)).toEqual({ crashed: 'low', ceiling: 'minimal' });
  });

  it('o mais leve não tem para onde descer', () => {
    expect(recoveryOf('minimal', null)).toEqual({ crashed: 'minimal', ceiling: 'minimal' });
  });

  it('um fechamento novo nunca sobe o teto', () => {
    expect(recoveryOf('ultra', 'low')).toEqual({ crashed: 'ultra', ceiling: 'low' });
    expect(recoveryOf('medium', 'high')).toEqual({ crashed: 'medium', ceiling: 'low' });
  });

  it('ignora o que não for um nível', () => {
    expect(recoveryOf('{"x":1}', 'enorme')).toEqual({ ceiling: undefined });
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
