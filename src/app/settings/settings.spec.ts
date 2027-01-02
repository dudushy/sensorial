import { ShowClock } from '../show/timeline';
import {
  Device,
  OPTIONS,
  OPTION_KEYS,
  QUALITIES,
  applies,
  comfortOf,
  firstGuess,
  graphicsOf,
  isTight,
  renderingOf,
  valuesOf,
} from './graphics';
import { LADDER } from './autopilot';
import { BABY, parseChoices, parseMode, sameDrawing, scaleFor } from './settings';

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

describe('modo', () => {
  it('sem escolha, é o do bebê', () => {
    for (const text of [null, '', 'outro', 'baby']) expect(parseMode(text)).toBe('baby');
    expect(parseMode('show')).toBe('show');
  });

  it('o do bebê não tem luz, chão nem efeito, em nenhum nível', () => {
    for (const quality of QUALITIES) {
      const { hdr, spotlights, shadowSize, reflections, bloom, floor, fog, rays } = renderingOf(
        quality,
        'auto',
        1,
        BABY.effects,
      );
      expect([hdr, floor, fog, rays]).toEqual([false, false, false, false]);
      expect([spotlights, shadowSize, reflections, bloom]).toEqual([0, 0, 0, 0]);
    }
    expect(BABY.objects).toBe(0);
  });
});

describe('estilos de música guardados', () => {
  it('aceita só os que existem, sem repetir, e ignora a lista vazia', () => {
    const read = (music: unknown) => parseChoices(JSON.stringify({ music })).music;
    expect(read(['jazz', 'rock', 'jazz', 'nada'])).toEqual(['rock', 'jazz']);
    expect(read([])).toBeUndefined();
    expect(read('jazz')).toBeUndefined();
  });
});

describe('palpite para o teste da abertura', () => {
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
    ['TV sem medição', { gpu: 'Mali-G71', tv: true, cores: 4 }, 'low'],
    ['TV medida, como qualquer aparelho', { gpu: 'Mali-G71', tv: true, power: 100 }, 'medium'],
    ['TV que esconde a placa', { gpu: '', tv: true, cores: 4 }, 'low'],
    ['sem placa de vídeo', { gpu: 'Google SwiftShader' }, 'minimal'],
    ['placa de ponta medida', { power: 2000 }, 'ultra'],
    [
      'Brave, que inventa placa, núcleos e memória',
      { gpu: 'Brave', power: 1500, cores: 2, memory: 0.5 },
      'ultra',
    ],
    ['placa de ponta em um celular', { power: 9000, cores: 16, mobile: true }, 'high'],
    ['placa boa em um celular', { power: 600, cores: 8, mobile: true }, 'medium'],
    ['placa forte rodando devagar', { power: 50 }, 'low'],
    ['placa sem nome, mas rápida', { gpu: '', power: 600 }, 'high'],
    ['placa lenta', { gpu: '', power: 30 }, 'low'],
    [
      'placa de TV, lenta demais para a luz por pixel',
      { gpu: 'Mali-G31', power: 3, tv: true },
      'light',
    ],
    ['placa muito lenta', { gpu: '', power: 8 }, 'light'],
    ['pouca memória', { memory: 2 }, 'low'],
  ])('%s', (_, changes, quality) => {
    expect(firstGuess({ ...desktop, ...changes })).toBe(quality);
  });

  it.each<[string, Partial<Device>, boolean]>([
    ['TV com 1 GB', { tv: true, memory: 1 }, true],
    ['TV com 2 GB', { tv: true, memory: 2 }, true],
    ['TV que não conta a memória', { tv: true, memory: undefined }, true],
    ['TV com 4 GB', { tv: true, memory: 4 }, false],
    ['Brave, que inventa a memória', { memory: 0.5 }, false],
    ['celular em que o Brave inventa a memória', { mobile: true, memory: 1 }, false],
  ])('pouca memória: %s', (_, changes, tight) => {
    expect(isTight({ ...desktop, ...changes })).toBe(tight);
  });

  it('quem reduz movimento recebe mais calma', () => {
    const calm = comfortOf({ ...desktop, reducedMotion: true });
    expect(calm.speed).toBeLessThan(comfortOf(desktop).speed);
  });
});

describe('definição', () => {
  it('automática e alta suavizam as bordas em todos os níveis', () => {
    for (const quality of QUALITIES) {
      for (const definition of ['auto', 'high'] as const) {
        const { hdr, antialias, samples, scale } = renderingOf(quality, definition);
        expect(hdr ? samples >= 4 : antialias).toBe(true);
        expect(scale).toBe(1);
      }
    }
  });

  it('só a automática aceita perder resolução', () => {
    expect(renderingOf('minimal', 'auto', 0.65).scale).toBe(0.65);
    expect(renderingOf('minimal', 'high', 0.65).scale).toBe(1);
  });

  it('baixa desenha menor e sem antisserrilhado', () => {
    const { antialias, samples, scale } = renderingOf('high', 'low');
    expect([antialias, samples]).toEqual([false, 0]);
    expect(scale).toBeLessThan(1);
  });
});

describe('ajustes dos gráficos', () => {
  it('cada um muda sozinho, em qualquer nível em que faz diferença', () => {
    for (const quality of QUALITIES) {
      for (const option of OPTION_KEYS.filter((key) => applies(key, quality))) {
        const looks = OPTIONS[option].map((value) =>
          JSON.stringify(renderingOf(quality, 'high', 1, { [option]: value })),
        );
        // O verniz faz parte das texturas realistas: com elas, está sempre ligado.
        const same = quality === 'ultra' && option === 'clearcoat';
        expect([quality, option, new Set(looks).size]).toEqual([
          quality,
          option,
          same ? 1 : valuesOf(option, renderingOf(quality, 'high')).length,
        ]);
      }
    }
  });

  it('desligar tudo dispensa o HDR, e ligar um efeito de luz o traz de volta', () => {
    const off = Object.fromEntries(
      OPTION_KEYS.filter((key) => (OPTIONS[key] as readonly string[]).includes('off')).map(
        (key) => [key, 'off'],
      ),
    );
    const bare = renderingOf('ultra', 'high', 1, off);
    expect([bare.hdr, bare.spotlights, bare.shadowSize, bare.occlusion]).toEqual([false, 0, 0, 0]);
    expect(renderingOf('low', 'high', 1, { bloom: 'low' }).hdr).toBe(true);
  });

  it('sem chão não há onde refletir, mas o desenho em 2D cuida do próprio reflexo', () => {
    expect(renderingOf('ultra', 'high', 1, { floor: 'off' }).reflections).toBe(0);
    expect(renderingOf('minimal', 'high', 1, { floor: 'off' }).reflections).toBeGreaterThan(0);
  });

  it('o desenho em 2D não usa nada do 3D', () => {
    const solid = OPTION_KEYS.filter((key) => !applies(key, 'minimal'));
    const all = Object.fromEntries(solid.map((key) => [key, 'on']));
    expect(renderingOf('minimal', 'high', 1, all)).toEqual(renderingOf('minimal', 'high'));
  });
});

describe('nível escolhido pela pessoa', () => {
  it('o 3D leve não escurece o chão por uma escolha antiga de sombras, que ele não mostra', () => {
    const plain = { occlusion: 'off', shadows: 'high' } as const;
    expect(graphicsOf('light', plain).contact).toBe(
      graphicsOf('light', { occlusion: 'off', shadows: 'off' }).contact,
    );
    expect(graphicsOf('low', plain).contact).toBeGreaterThan(graphicsOf('light', plain).contact);
  });

  it('um nível 3D escolhido à mão nunca ganha nitidez de volta enquanto o automático desce', () => {
    for (const chosen of ['light', 'low', 'medium', 'high'] as const) {
      const from = LADDER.findIndex(({ quality }) => quality === 'high');
      const scales = LADDER.slice(from).map((rung) => scaleFor(0.5, rung, chosen));
      scales.forEach((scale, index) => expect(scale).toBeLessThanOrEqual(scales[index - 1] ?? 1));
      expect(scales[scales.length - 1]).toBe(0.5);
    }
    // O 3D leve escolhido à mão usa os degraus dele, e o 2D fica inteiro até chegar aos dele.
    const light = LADDER.find(({ quality }) => quality === 'light')!;
    expect(scaleFor(0.5, light, 'light')).toBe(1);
    expect(scaleFor(0.5, { ...light, quality: 'low', scale: 0.5 }, 'light')).toBe(1);
    expect(scaleFor(0.5, { ...light, scale: 0.65 }, 'minimal')).toBe(1);
    expect(scaleFor(0.5, light)).toBe(1);
  });

  it('o automático só usa os degraus do mesmo tipo de desenho: 3D com 3D, 2D com 2D', () => {
    for (const quality of QUALITIES) expect(sameDrawing(undefined, quality)).toBe(true);
    for (const chosen of ['low', 'medium', 'high', 'ultra'] as const) {
      expect(sameDrawing(chosen, 'minimal')).toBe(false);
      expect(sameDrawing(chosen, 'low')).toBe(true);
      expect(sameDrawing(chosen, 'ultra')).toBe(true);
    }
    expect(sameDrawing('minimal', 'minimal')).toBe(true);
    expect(sameDrawing('minimal', 'low')).toBe(false);
  });
});

describe('escolhas guardadas', () => {
  it('lê o que é válido e ignora o resto', () => {
    expect(
      parseChoices('{"quality":"high","definition":"high","volume":0.4,"speed":99,"density":"x"}'),
    ).toEqual({
      quality: 'high',
      definition: 'high',
      volume: 0.4,
    });
    expect(parseChoices('{"definition":"4k"}')).toEqual({});
    expect(
      parseChoices('{"effects":{"bloom":"off","shadows":"sim","fumaça":"on","fog":true}}'),
    ).toEqual({
      effects: { bloom: 'off' },
    });
    expect(parseChoices('{"effects":7}')).toEqual({});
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
