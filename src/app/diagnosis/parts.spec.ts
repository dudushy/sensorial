import { describe, expect, it } from 'vitest';
import { cpuScore } from './device-details';
import {
  CODE_VERSION,
  DIAGNOSIS_STEPS,
  addPart,
  codePartsOf,
  deviceLines,
  joinParts,
  parseDiagnosis,
  partOf,
} from './diagnosis';
import { lettersRoom, qrCode } from './qr';

const ORIGIN = 'https://sensorial.dudushy.dev';
const START = `${ORIGIN}/?benchmark=ver#`;
const ROOM = lettersRoom(CODE_VERSION, START.length);

/** Um benchmark inteiro, do tamanho do de uma TV: os dados do aparelho e uma linha por etapa. */
const DEVICE = deviceLines({
  userAgent:
    'Mozilla/5.0 (Linux; Android 11; Smart TV Build/AR2101; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/157.0.8103.52 Mobile Safari/537.36',
  gpu: 'Mali-G31',
  screen: '962x541',
  pixelRatio: 1.33,
  rate: 60,
  cores: 4,
  memory: 1,
  maxTextureSize: 4096,
  samples: 4,
  power: 3,
  features: ['float'],
  kind: 'tv',
  details: [
    {
      name: 'sis',
      fields: [
        ['plat', 'android'],
        ['modelo', 'smart tv'],
        ['versao', undefined],
        ['economia', false],
        ['toque', 5],
      ],
    },
    {
      name: 'janela',
      fields: [
        ['', '962x541'],
        ['cor', 24],
        ['deitada', true],
      ],
    },
    { name: 'som', fields: [['', undefined]] },
  ],
});
const FULL = [
  ...DEVICE,
  ...DIAGNOSIS_STEPS.map(
    ({ level, mode, tag }) =>
      `${level}${tag ? `+${tag}` : ''} ${mode === 'show' ? 'show' : 'bebe'} | q 116/266.7/283.3 | js 3.3/7.8/10.1 | gpu - | atrasos 118/180 | 1280x720 | tri 31k | des 7 | vid 24 MB (0+0+18+6) | pag 10 MB`,
  ),
];

/** Abre um endereço de QR Code como o outro aparelho abriria. */
const open = ([start, letters]: [string, string]) => {
  const url = new URL(start + letters);
  const diagnosis = parseDiagnosis(url.searchParams, url.hash);
  return partOf(diagnosis!.lines)!;
};

describe('detalhes do aparelho', () => {
  it('escreve cada linha com os campos que existem, e pula a linha vazia', () => {
    expect(DEVICE[0]).toBe('SENSORIAL BENCHMARK 4');
    expect(DEVICE).toContain('sis plat android | modelo smart tv | toque 5');
    expect(DEVICE).toContain('janela 962x541 | cor 24 | deitada');
    expect(DEVICE.some((line) => line.startsWith('som'))).toBe(false);
  });

  it('a nota do processador é a melhor das vezes, em milissegundos', () => {
    // Relógio de mentira: cada vez demora menos que a anterior.
    const times = [0, 9, 10, 13, 20, 28];
    let call = 0;
    expect(cpuScore(() => times[call++])).toBe(3);
  });
});

describe('QR Code em partes', () => {
  it('o quanto cabe em um QR Code é exato: uma letra a mais já pede um maior', () => {
    const size = CODE_VERSION * 4 + 17;
    expect(qrCode(START, 'A'.repeat(ROOM)).length).toBe(size);
    expect(qrCode(START, 'A'.repeat(ROOM + 1)).length).toBeGreaterThan(size);
  });

  it('um benchmark inteiro vira poucos QR Codes, nenhum maior que 77 quadradinhos', () => {
    const parts = codePartsOf(FULL, ORIGIN, ROOM);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.length).toBeLessThanOrEqual(5);
    for (const address of parts) expect(qrCode(...address).length).toBeLessThanOrEqual(77);
  });

  it('texto que cabe em um QR Code continua sendo um só, sem cabeçalho', () => {
    const parts = codePartsOf(FULL.slice(0, 3), ORIGIN, ROOM);
    expect(parts).toHaveLength(1);
    const url = new URL(parts[0][0] + parts[0][1]);
    expect(parseDiagnosis(url.searchParams, url.hash)).toEqual({
      stage: 'view',
      lines: FULL.slice(0, 3),
    });
  });

  it('lidas em qualquer ordem, as partes devolvem o texto inteiro', () => {
    const parts = codePartsOf(FULL, ORIGIN, ROOM).map(open);
    let saved: string | null = null;
    for (const part of [...parts].reverse()) {
      const kept = addPart(saved, part);
      saved = JSON.stringify(kept);
    }
    const { lines, missing } = joinParts(JSON.parse(saved!));
    expect(missing).toEqual([]);
    expect(lines).toEqual(FULL);
  });

  it('enquanto falta uma parte, diz qual é e mostra o resto', () => {
    const parts = codePartsOf(FULL, ORIGIN, ROOM).map(open);
    const kept = addPart(JSON.stringify(addPart(null, parts[0])), parts[2]);
    const { lines, missing } = joinParts(kept);
    expect(missing).toContain(2);
    expect(lines[0]).toBe(FULL[0]);
    expect(lines).toContain(`[falta ler o QR Code 2 de ${parts.length}]`);
  });

  it('parte de outra medição não se mistura com as guardadas', () => {
    const one = codePartsOf(FULL, ORIGIN, ROOM).map(open);
    const other = codePartsOf([...FULL, 'outra medição'], ORIGIN, ROOM).map(open);
    expect(other[0].name).not.toBe(one[0].name);
    const kept = addPart(JSON.stringify(addPart(null, one[0])), other[1]);
    expect(Object.keys(kept.pieces)).toEqual(['2']);
    // E o que estava guardado e não dá para ler é como se não houvesse.
    expect(Object.keys(addPart('{', one[0]).pieces)).toEqual(['1']);
  });

  it('uma linha maior que um QR Code é cortada no meio e volta inteira', () => {
    const long = ['SENSORIAL BENCHMARK 4', `ua ${'abc def '.repeat(200)}fim`, 'gpu x'];
    const parts = codePartsOf(long, ORIGIN, ROOM).map(open);
    let kept = addPart(null, parts[0]);
    for (const part of parts.slice(1)) kept = addPart(JSON.stringify(kept), part);
    expect(joinParts(kept).lines).toEqual(long);
  });

  it('texto comum não é confundido com uma parte', () => {
    expect(partOf(FULL)).toBeUndefined();
    expect(partOf(['parte 3/2 abcd', 'x'])).toBeUndefined();
    expect(partOf([])).toBeUndefined();
  });
});
