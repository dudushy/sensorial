import type { ProbeReport } from '../scene/probe';
import type { Preset } from '../settings/graphics';
import {
  DIAGNOSIS_STEPS,
  addressOf,
  deviceLines,
  failureLine,
  lineOf,
  nameOf,
  nextOf,
  parseDiagnosis,
  resumeOf,
  trialOf,
} from './diagnosis';
import { correctionOf, divisorOf, formatBits, qrCode, qrPath } from './qr';

const spread = (average: number) => ({ average, median: average, p99: average * 2, max: 99 });
const REPORT: ProbeReport = {
  seconds: 3,
  frames: 180,
  framesPerSecond: 30,
  frame: spread(33.33),
  script: spread(12.04),
  late: 170,
  drawCalls: 41,
  triangles: 123456,
  poses: 0,
  width: 1920,
  height: 1080,
};
const PRESET: Preset = {
  quality: 'low',
  definition: 'auto',
  scale: 0.65,
  volume: 0.6,
  speed: 1,
  density: 0.4,
  objects: 0.3,
  effects: { smoothing: 'off' },
};
const parse = (address: string) => {
  const url = new URL(address, 'https://sensorial.test');
  return parseDiagnosis(url.searchParams, url.hash);
};

describe('diagnóstico do aparelho', () => {
  it('só existe com o pedido no endereço', () => {
    expect(parse('/')).toBeUndefined();
    expect(parse('/?benchmark')).toEqual({ stage: 'run', step: 0, level: 'auto', lines: [] });
    // O primeiro nome do endereço ainda abre a medição.
    expect(parse('/?diagnostico')).toEqual(parse('/?benchmark'));
  });

  it('começa pelo automático, mede o 2D e o 3D simples nos dois modos e sobe pelo show', () => {
    expect(
      DIAGNOSIS_STEPS.map(({ level, mode, tag }) => `${level} ${mode ?? '-'} ${tag ?? ''}`.trim()),
    ).toEqual([
      'auto -',
      'minimal baby',
      'minimal baby leve',
      'minimal baby leve-serrilhado',
      'light baby leve',
      'light baby',
      'low baby',
      'minimal show leve',
      'minimal show',
      'light show leve',
      'light show leve-sem-chao',
      'light show',
      'light show serrilhado',
      'light show sem-holofote',
      'light show malha-leve',
      'light show pixelado',
      'light baby pixelado',
      'low show',
      'medium baby',
      'high baby',
      'ultra baby',
      'medium show sem-brilho',
      'medium show sem-sombra',
      'medium show',
      'high show',
      'ultra show',
    ]);
    expect(trialOf({ level: 'auto' })).toMatchObject({ quality: undefined, mode: undefined });
    expect(trialOf({ level: 'low', mode: 'baby' })).toMatchObject({ quality: 'low', mode: 'baby' });
    expect(trialOf({ level: 'ultra', mode: 'show' })).toMatchObject({ quality: 'ultra', load: 1 });
  });

  it('leva o que já mediu de uma etapa para a outra, no próprio endereço', () => {
    const lines: string[] = [];
    let address = '/?benchmark';
    for (let step = 0; step < DIAGNOSIS_STEPS.length; step++) {
      const diagnosis = parse(address);
      if (diagnosis?.stage !== 'run') throw new Error('devia estar medindo');
      expect(diagnosis.step).toBe(step);
      expect(diagnosis.lines).toEqual(lines);
      lines.push(lineOf(diagnosis.level, REPORT, PRESET, diagnosis.mode ?? 'show'));
      address = nextOf(step, lines, { milliseconds: 20 });
    }
    expect(parse(address)).toEqual({ stage: 'done', lines });
    expect(lines).toHaveLength(26);
  });

  it('mede de ponta a ponta, e só pula o resto de um modo se o 3D falhar ou quase parar', () => {
    // Nível lento também é medido: 90 ms por quadro não encerra nada.
    for (let step = 0; step < DIAGNOSIS_STEPS.length - 1; step++) {
      expect(parse(nextOf(step, ['a'], { milliseconds: 90 }))).toMatchObject({ step: step + 1 });
    }
    // O automático, o 2D e as variações seguem mesmo falhando.
    for (const step of [0, 1, 2, 3, 4, 7, 8, 9, 10, 12, 13, 14, 15, 16, 21, 22]) {
      expect(parse(nextOf(step, ['a'], 'failed'))).toMatchObject({ stage: 'run', step: step + 1 });
    }
    // O 3D do modo bebê falhou ou quase parou: segue com o show, que começa pelo 2D.
    expect(parse(nextOf(6, ['a'], 'failed'))).toMatchObject({ step: 7, level: 'minimal' });
    expect(parse(nextOf(18, ['a'], { milliseconds: 251 }))).toMatchObject({
      step: 21,
      mode: 'show',
    });
    // O 3D leve também: se nem ele anda, os de cima não têm como andar.
    expect(parse(nextOf(5, ['a'], 'failed'))).toMatchObject({ step: 7, level: 'minimal' });
    // Os pesados vêm depois dos leves dos dois modos: o que um modo já encerrou, as linhas
    // lembram quando a vez dos pesados dele chega.
    const slow = ['low bebe | q 260.5/300/310 | js 3/5/9'];
    expect(parse(nextOf(17, slow, { milliseconds: 20 }))).toMatchObject({ step: 21, mode: 'show' });
    const failed = ['light show | falhou: tempo esgotado'];
    expect(parse(nextOf(11, failed, 'failed'))).toMatchObject({ step: 16, mode: 'baby' });
    expect(parse(nextOf(20, failed, { milliseconds: 20 }))).toEqual({
      stage: 'done',
      lines: failed,
    });
    // Variação, 2D e automático lentos ou com falha não encerram nada, nem lidos das linhas.
    const harmless = [
      'auto=low bebe | q 300/400/500',
      'minimal show | falhou: tempo esgotado',
      'light+leve bebe | q 300/400/500',
    ];
    expect(parse(nextOf(17, harmless, { milliseconds: 20 }))).toMatchObject({ step: 18 });
    expect(parse(nextOf(20, harmless, { milliseconds: 20 }))).toMatchObject({ step: 21 });
    // Etapa medida com a janela escondida não encerra nada, nem na hora nem depois.
    const hidden = [
      'low bebe | q 900/950/990 | janela escondida',
      'low show | falhou: tempo esgotado | janela escondida',
    ];
    expect(parse(nextOf(17, hidden, { milliseconds: 0 }))).toMatchObject({ step: 18 });
    expect(parse(nextOf(20, hidden, { milliseconds: 20 }))).toMatchObject({ step: 21 });
    // O que fechou o navegador encerra o modo dele mesmo sendo 2D ou variação.
    const crashed = ['minimal+leve show | falhou: o navegador fechou nesta etapa'];
    expect(parse(nextOf(20, crashed, { milliseconds: 20 }))).toEqual({
      stage: 'done',
      lines: crashed,
    });
    // No limite, a conta é a do número escrito na linha.
    expect(parse(nextOf(6, ['a'], { milliseconds: 250.04 }))).toMatchObject({ step: 7 });
    expect(parse(nextOf(17, ['low bebe | q 250/300/310'], { milliseconds: 20 }))).toMatchObject({
      step: 18,
    });
    // No fim do show, que é o último, acaba.
    expect(parse(nextOf(17, [...slow, 'a'], 'failed'))).toEqual({
      stage: 'done',
      lines: [...slow, 'a'],
    });
    expect(parse(nextOf(23, ['a'], { milliseconds: 300 }))).toEqual({
      stage: 'done',
      lines: ['a'],
    });
    expect(parse(nextOf(25, ['a'], { milliseconds: 20 }))).toEqual({ stage: 'done', lines: ['a'] });
  });

  it('resume uma etapa em uma linha, com o que o automático escolheu e o teste da abertura', () => {
    expect(lineOf('auto', REPORT, PRESET, 'baby')).toBe(
      'auto=low bebe | q 33.3/66.7/99 | js 12/24.1/99 | gpu - | atrasos 170/180 | 1920x1080 | ' +
        'tri 123k | des 41 | dens 0.4 | obj 0.3 | esc auto:0.65 | fx smoothing:off',
    );
    const opening = {
      rhythm: 11.12,
      budget: 19.17,
      tests: [
        { quality: 'medium' as const, scale: 1, cost: 31.04 },
        { quality: 'low' as const, scale: 0.65, cost: undefined },
      ],
    };
    expect(lineOf('auto', REPORT, PRESET, 'show', opening)).toContain(
      '| abertura ritmo 11.1 | limite 19.2 | testes medium@1:31,low@0.65:?',
    );
    // O que a placa ainda devia no fim de um teste aparece depois do custo.
    const owing = {
      ...opening,
      tests: [{ quality: 'medium' as const, scale: 0.8, cost: 25.4, owed: 561.2 }],
    };
    expect(lineOf('auto', REPORT, PRESET, 'show', owing)).toContain('| testes medium@0.8:25.4+561');
    expect(
      lineOf('auto', REPORT, PRESET, 'show', { ...opening, sustained: [13.31, 30.96] }),
    ).toContain('| testes medium@1:31,low@0.65:? | longo 13.3>31');
    const timed = { ...REPORT, gpu: { ...spread(8), frames: 180 } };
    expect(lineOf('high', timed, PRESET, 'show')).toContain('high show | ');
    expect(lineOf('high', timed, PRESET, 'show')).toContain('| gpu 8/16/99 |');
    expect(failureLine({ level: 'ultra', mode: 'show' }, 'contexto perdido')).toBe(
      'ultra show | falhou: contexto perdido',
    );
    // Uma variação leva o nome dela e os ajustes que mudam.
    expect(trialOf(DIAGNOSIS_STEPS[3]).effects).toMatchObject({ smoothing: 'off', detail: 'low' });
    // Sem o piso, o show é o mesmo da etapa anterior: só o desenho do piso fica de fora.
    expect(trialOf(DIAGNOSIS_STEPS[10])).toMatchObject({
      bare: true,
      effects: trialOf(DIAGNOSIS_STEPS[9]).effects,
    });
    expect(trialOf(DIAGNOSIS_STEPS[9]).bare).toBeUndefined();
    expect(lineOf('minimal', REPORT, PRESET, 'baby', undefined, 'leve')).toContain(
      'minimal+leve bebe | ',
    );
    expect(failureLine({ level: 'auto' }, 'tempo esgotado')).toBe('auto | falhou: tempo esgotado');
    // A memória no fim da etapa: a de vídeo, com as parcelas dela, e a da página.
    const memory = {
      video: 160.6,
      parts: { targets: 146.2, shadows: 0, textures: 10.8, meshes: 3.6 },
      heap: 59.7,
    };
    expect(lineOf('minimal', REPORT, PRESET, 'baby', undefined, undefined, memory)).toContain(
      '| vid 161 MB (146+0+11+4) | pag 60 MB',
    );
    expect(
      lineOf('minimal', REPORT, PRESET, 'baby', undefined, undefined, {
        ...memory,
        heap: undefined,
      }),
    ).not.toContain('pag');
  });

  it('diz o nome de cada etapa para quem olha a tela', () => {
    expect(nameOf(DIAGNOSIS_STEPS[0])).toBe('automático');
    expect(nameOf(DIAGNOSIS_STEPS[2])).toBe('mínimo (2D), leve, modo bebê');
    expect(nameOf(DIAGNOSIS_STEPS[5])).toBe('3D leve, modo bebê');
    expect(nameOf(DIAGNOSIS_STEPS[25])).toBe('ultra, modo show');
  });

  it('retoma depois de o navegador fechar, pulando o resto do modo que o derrubou', () => {
    const now = 1_000_000;
    const saved = (step: number, at = now - 60_000) =>
      JSON.stringify({ step, lines: ['auto=low show | q 11'], at });
    expect(resumeOf(null, now)).toBeUndefined();
    expect(resumeOf('{', now)).toBeUndefined();
    expect(resumeOf(JSON.stringify({ step: 99, lines: [], at: now }), now)).toBeUndefined();
    // Medição de outro dia não é retomada.
    expect(resumeOf(saved(10, now - 31 * 60_000), now)).toBeUndefined();
    // Fechou no 2D do show: anota e segue com o bebê, porque o resto do show seria mais pesado.
    const ended = parse(resumeOf(saved(7), now)!);
    expect(ended).toMatchObject({ stage: 'run', step: 16, mode: 'baby' });
    expect(ended?.lines).toEqual([
      'auto=low show | q 11',
      'minimal+leve show | falhou: o navegador fechou nesta etapa',
    ]);
    // Fechou no Ultra do bebê: segue para o show.
    expect(parse(resumeOf(saved(20), now)!)).toMatchObject({ stage: 'run', step: 21 });
    expect(parse(resumeOf(saved(18), now)!)).toMatchObject({ stage: 'run', step: 21 });
    // Fechou no automático: o roteiro continua inteiro.
    expect(parse(resumeOf(saved(0), now)!)).toMatchObject({ stage: 'run', step: 1 });
    // O navegador reabriu sozinho a etapa que o derrubou: é ela, e não outra, que é pulada.
    expect(parse(resumeOf(saved(20), now, 20)!)).toMatchObject({ stage: 'run', step: 21 });
    expect(resumeOf(saved(19), now, 20)).toBeUndefined();
  });

  it('abre o texto com os dados do aparelho', () => {
    const lines = deviceLines({
      userAgent: 'Mozilla/5.0 (Web0S; Linux/SmartTV)',
      gpu: 'Mali-G52',
      screen: '1920x1080',
      pixelRatio: 1,
      rate: 59.94,
      cores: 4,
      memory: 2,
      maxTextureSize: 4096,
      samples: 4,
      power: 35.4,
      features: ['float'],
      kind: 'tv',
    });
    expect(lines[0]).toBe('SENSORIAL BENCHMARK 4');
    expect(lines).toContain('gpu Mali-G52');
    expect(lines).toContain('tela 1920x1080 @1 | 60 Hz | tv | nucleos 4 | mem 2 GB | forca 35');
    expect(lines).toContain('tex 4096 | amostras 4 | float');
  });

  it('o endereço do QR Code devolve o mesmo texto em outro aparelho', () => {
    const lines = [
      'SENSORIAL DIAG 1',
      'ua Mozilla/5.0 (X11; Linux x86_64; Web0S) 100% "tv" ~ <a> `b`',
      'gpu ANGLE (NVIDIA, RTX 4060) #1 placa de vídeo',
      'auto=ultra | q 10/10.1 | fx lights:off,rays:off',
    ];
    const address = addressOf('ver', lines, 'https://sensorial.test');
    expect(address.startsWith('https://sensorial.test/?benchmark=ver#')).toBe(true);
    expect(parse(address)).toEqual({ stage: 'view', lines });
  });

  it('escreve o texto curto no endereço, para o QR Code caber na câmera', () => {
    const lines = ['auto=high show | q 10/10.2/10.8 | 1704x971', 'low show | gpu -'];
    expect(addressOf('fim', lines)).toBe(
      '/?benchmark=fim#auto=high_show;q_10/10.2/10.8;1704x971~low_show;gpu_-',
    );
  });
});

describe('QR Code', () => {
  it('calcula a correção de erros de um bloco conhecido', () => {
    // Exemplo clássico da versão 1-M: dezesseis bytes de dados e dez de correção.
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(correctionOf(data, divisorOf(10))).toEqual([
      196, 35, 39, 119, 235, 215, 231, 226, 93, 23,
    ]);
  });

  it('escreve a faixa de formato do nível L', () => {
    expect(formatBits(0).toString(2)).toBe('111011111000100');
    expect(formatBits(7).toString(2)).toBe('110100101110110');
  });

  it('cresce com o texto e sempre tem os três quadrados dos cantos', () => {
    const finder = (modules: boolean[][], left: number, top: number) => {
      for (let y = 0; y < 7; y++) {
        for (let x = 0; x < 7; x++) {
          const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
          expect(modules[top + y][left + x]).toBe(ring !== 2);
        }
      }
    };
    let last = 0;
    for (const length of [1, 17, 18, 120, 600, 1500]) {
      const modules = qrCode('a'.repeat(length));
      const size = modules.length;
      expect((size - 17) % 4).toBe(0);
      expect(size).toBeGreaterThanOrEqual(last);
      last = size;
      expect(modules.every((row) => row.length === size)).toBe(true);
      finder(modules, 0, 0);
      finder(modules, size - 7, 0);
      finder(modules, 0, size - 7);
      // A linha pontilhada entre os quadrados e o ponto sempre escuro.
      for (let index = 8; index < size - 8; index++)
        expect(modules[6][index]).toBe(index % 2 === 0);
      expect(modules[size - 8][8]).toBe(true);
    }
    // Dezessete bytes é o que cabe na menor versão; o décimo oitavo pede a seguinte.
    expect(qrCode('a'.repeat(17))).toHaveLength(21);
    expect(qrCode('a'.repeat(18))).toHaveLength(25);
    expect(() => qrCode('a'.repeat(3000))).toThrow();
  });

  it('guarda letras em modo alfanumérico depois dos bytes, em menos espaço', () => {
    // Na menor versão cabem 152 bits: 12 do trecho em bytes vazio, 13 de cabeçalho e 127 de
    // letras, que são 23 letras (11 bits a cada duas e 6 da que sobra).
    expect(qrCode('', 'A'.repeat(23))).toHaveLength(21);
    expect(qrCode('', 'A'.repeat(24))).toHaveLength(25);
    expect(qrCode('a'.repeat(600), 'A1$%*+-./: '.repeat(80)).length).toBeLessThan(
      qrCode('a'.repeat(600) + 'A1$%*+-./: '.repeat(80)).length,
    );
    expect(() => qrCode('', 'a')).toThrow();
    expect(() => qrCode('', '#')).toThrow();
  });

  it('desenha um retângulo por fileira de quadradinhos escuros', () => {
    expect(
      qrPath([
        [true, true, false],
        [false, false, true],
      ]),
    ).toBe('M0 0h2v1h-2zM2 1h1v1h-1z');
  });
});
