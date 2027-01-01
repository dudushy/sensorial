import { describe, expect, it } from 'vitest';
import { THRIFT, fluidityOf } from './cartoon';

describe('poses do desenho em 2D', () => {
  it('não muda em aparelho com memória de sobra ou que não conta a memória', () => {
    for (const fluidity of ['low', 'medium', 'high'] as const) {
      expect(fluidityOf(fluidity, 4)).toBe(fluidityOf(fluidity));
      expect(fluidityOf(fluidity, 8)).toBe(fluidityOf(fluidity));
    }
    expect(fluidityOf('high').loop).toBe(16);
  });

  it('com pouca memória, a volta do movimento cabe nos desenhos guardados', () => {
    for (const fluidity of ['low', 'medium', 'high'] as const) {
      const full = fluidityOf(fluidity);
      const one = fluidityOf(fluidity, 1);
      const two = fluidityOf(fluidity, 2);
      expect(one.loop).toBeLessThanOrEqual(4);
      expect(two.loop).toBeLessThanOrEqual(6);
      for (const thrifty of [one, two]) {
        expect(thrifty.few).toBeLessThanOrEqual(thrifty.loop);
        expect(thrifty.trick.front).toBeLessThanOrEqual(full.trick.front);
        expect(thrifty.views).toBe(8);
        // Um desenho novo por quadro: quatro de uma vez travavam a TV.
        expect(thrifty.fresh).toBe(1);
        expect(thrifty.pixels).toBe(full.pixels);
      }
    }
    expect(fluidityOf('high', 0.5)).toEqual(fluidityOf('high', 1));
  });

  it('guarda por personagem a volta inteira e mais duas poses, para piscar e sorrir', () => {
    for (const { least, loop } of THRIFT) expect(least).toBeGreaterThanOrEqual(loop + 2);
  });
});
