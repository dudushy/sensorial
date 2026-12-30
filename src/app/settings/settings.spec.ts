import { ShowClock } from '../show/timeline';
import { Device, recommend } from './graphics';
import { parseChoices } from './settings';

const desktop: Device = {
  gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)',
  cores: 12,
  memory: 8,
  maxTextureSize: 16384,
  screenPixels: 1920 * 1080,
  mobile: false,
  tv: false,
  reducedMotion: false,
};

describe('ajuste automático', () => {
  it.each<[string, Partial<Device>, string]>([
    ['computador com placa dedicada', {}, 'high'],
    [
      'notebook com vídeo integrado',
      { gpu: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)' },
      'medium',
    ],
    ['navegador que esconde a placa', { gpu: 'WebKit WebGL', memory: undefined }, 'medium'],
    ['celular atual', { gpu: 'Adreno (TM) 740', mobile: true, cores: 8 }, 'medium'],
    ['celular antigo', { gpu: 'Adreno (TM) 506', mobile: true, cores: 8 }, 'low'],
    ['celular básico', { gpu: 'Mali-G52 MC2', mobile: true, cores: 8 }, 'low'],
    ['TV', { gpu: 'Mali-G71', tv: true, cores: 4 }, 'minimal'],
    ['TV que esconde a placa', { gpu: '', tv: true, cores: 4 }, 'minimal'],
    ['sem placa de vídeo', { gpu: 'Google SwiftShader' }, 'minimal'],
    ['placa de ponta medida', { power: 2000 }, 'ultra'],
    [
      'Brave, que inventa placa, núcleos e memória',
      { gpu: 'Brave', power: 1500, cores: 2, memory: 0.5 },
      'ultra',
    ],
    ['placa de ponta em um celular', { power: 9000, cores: 16, mobile: true }, 'medium'],
    ['placa forte rodando devagar', { power: 50 }, 'low'],
    ['placa sem nome, mas rápida', { gpu: '', power: 600 }, 'high'],
    ['placa muito lenta', { gpu: '', power: 8 }, 'minimal'],
    ['pouca memória', { memory: 2 }, 'low'],
  ])('%s', (_, changes, quality) => {
    expect(recommend({ ...desktop, ...changes }).quality).toBe(quality);
  });

  it('aparelho fraco recebe menos elementos, e quem reduz movimento, mais calma', () => {
    const strong = recommend(desktop);
    expect(recommend({ ...desktop, gpu: 'Mali-G52' }).density).toBeLessThan(strong.density);
    expect(recommend({ ...desktop, reducedMotion: true }).speed).toBeLessThan(strong.speed);
  });
});

describe('escolhas guardadas', () => {
  it('lê o que é válido e ignora o resto', () => {
    expect(parseChoices('{"quality":"high","volume":0.4,"speed":99,"density":"x"}')).toEqual({
      quality: 'high',
      volume: 0.4,
    });
    for (const text of [null, '', 'null', '[]', '{quebrado']) {
      expect(parseChoices(text)).toEqual({});
    }
  });
});

describe('velocidade', () => {
  it('muda o ritmo do relógio sem saltar no tempo', () => {
    let now = 1000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const clock = new ShowClock();
    now += 10_000;
    clock.speed = 0.5;
    expect(clock.seconds).toBeCloseTo(10);
    now += 10_000;
    expect(clock.seconds).toBeCloseTo(15);
    clock.pause();
    now += 5000;
    clock.speed = 1;
    expect(clock.seconds).toBeCloseTo(15);
    clock.resume();
    now += 2000;
    expect(clock.seconds).toBeCloseTo(17);
    spy.mockRestore();
  });
});
