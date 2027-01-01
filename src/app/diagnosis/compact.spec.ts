import { describe, expect, it } from 'vitest';
import { COMPACT_MARK, WORDS, WORD_ROOM, compact, expand } from './compact';
import { addressOf, codeAddressOf, parseDiagnosis } from './diagnosis';
import { qrCode } from './qr';

/** O benchmark de uma TV de verdade (Mali-G31, 1 GB), como saiu dela. */
const TV = [
  'SENSORIAL BENCHMARK 3',
  'ua Mozilla/5.0 (Linux; Android 11; Smart TV Build/AR2101; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/157.0.8103.52 Mobile Safari/537.36',
  'gpu Mali-G31',
  'tela 962x541 @1.3 | 60 Hz | tv | nucleos 4 | mem 1 GB | forca 3',
  'tex 4096 | amostras 4 | float',
  'auto=minimal bebe | q 59.4/366.8/383.2 | js 3.3/12.3/24 | gpu - | atrasos 44/180 | 1280x720 | tri 6k | des 3 | vid 163 MB (144+0+11+8) | pag 10 MB | dens 0.5 | obj 0 | esc auto:1 | fx fluidity:high,lights:off,shadows:off,reflections:off,bloom:off,flares:off,fog:off,rays:off,lens:off,grain:off,floor:off | abertura ritmo 16.6 | limite 17.9 | testes low@0.65:100.5+2432,low@0.65:68.4+1380,low@0.5:40.6+982,minimal@1:16.9+6 | longo 16.7>16.7',
  'minimal bebe | q 38.8/216.6/383.4 | js 2.8/10.3/13.8 | gpu - | atrasos 25/180 | 1280x720 | tri 3k | des 3 | vid 84 MB (69+0+11+4) | pag 10 MB',
  'minimal+leve bebe | q 30.9/200/216.7 | js 2.3/5.9/7.7 | gpu - | atrasos 22/180 | 1280x720 | tri 1k | des 2 | vid 68 MB (61+0+6+1) | pag 10 MB',
  'minimal+leve-serrilhado bebe | q 31/200/200 | js 2.5/6.3/7.3 | gpu - | atrasos 19/180 | 1280x720 | tri 1k | des 2 | vid 68 MB (61+0+6+1) | pag 10 MB',
  'low bebe | q 116/266.7/283.3 | js 3.3/7.8/10.1 | gpu - | atrasos 118/180 | 1280x720 | tri 31k | des 7 | vid 24 MB (0+0+18+6) | pag 10 MB',
  'medium bebe | q 147.6/350/383.4 | js 3.1/6.5/7.9 | gpu - | atrasos 125/180 | 1280x720 | tri 31k | des 7 | vid 24 MB (0+0+18+6) | pag 10 MB',
  'high bebe | q 171.8/300.1/316.7 | js 3/8.3/9.1 | gpu - | atrasos 138/180 | 1280x720 | tri 46k | des 7 | vid 41 MB (0+0+32+9) | pag 10 MB',
  'ultra bebe | falhou: o navegador fechou nesta etapa',
  'minimal+leve show | q 31.9/133.4/216.6 | js 5/14.6/218.6 | gpu - | atrasos 58/180 | 1280x720 | tri 4k | des 12 | vid 77 MB (60+0+15+2) | pag 10 MB',
  'minimal show | q 34.5/100/133.4 | js 4.6/17.7/83.5 | gpu - | atrasos 64/180 | 1280x720 | tri 15k | des 15 | vid 107 MB (73+0+27+8) | pag 10 MB',
  'low show | q 119.4/300/366.6 | js 4.8/15.5/18.5 | gpu - | atrasos 108/180 | 1280x720 | tri 128k | des 23 | vid 35 MB (0+0+27+8) | pag 10 MB',
  'medium+sem-brilho show | q 213.6/450.1/650 | js 5.3/16/18.4 | gpu - | atrasos 173/180 | 1280x720 | tri 189k | des 31 | vid 39 MB (0+4+27+8) | pag 10 MB',
  'medium+sem-sombra show | q 216.2/266.7/466.6 | js 5.8/15.4/22.8 | gpu - | atrasos 176/180 | 1280x720 | tri 128k | des 34 | vid 89 MB (54+0+27+8) | pag 10 MB',
  'medium show | q 269.8/516.6/583.4 | js 5.6/16.5/22.4 | gpu - | atrasos 175/180 | 1280x720 | tri 189k | des 41 | vid 93 MB (54+4+27+8) | pag 10 MB',
];

describe('formato curto do benchmark', () => {
  it('volta ao mesmo texto', () => {
    expect(expand(compact(TV))).toEqual(TV);
    const odd = ['Ação | 100% _~;#"<>` $* 😀', 'ABC xyz 0.5/7+1-2:3'];
    expect(expand(compact(odd))).toEqual(odd);
    // Linha em branco no meio de uma falha não some.
    const failure = ['low show | falhou: Shader: error\n\nsecond error', 'fim'];
    expect(expand(compact(failure))!.join('\n')).toBe(failure.join('\n'));
    expect(expand('')).toEqual([]);
  });

  it('só usa letras que o QR Code guarda em modo alfanumérico e o endereço aceita', () => {
    expect(compact(TV)).toMatch(/^[0-9A-Z$*+\-./:]+$/);
    expect(compact(['Ação | 100% _~ 😀'])).toMatch(/^[0-9A-Z$*+\-./:]+$/);
  });

  it('tem um nome de duas letras para cada trecho, sem repetir', () => {
    expect(WORDS.length).toBeLessThanOrEqual(WORD_ROOM);
    expect(new Set(WORDS).size).toBe(WORDS.length);
  });

  it('recusa o que não está no formato', () => {
    expect(expand('abc')).toBeUndefined();
    expect(expand('A$0G')).toBeUndefined();
    expect(expand('A$1')).toBeUndefined();
    expect(expand('A* ')).toBeUndefined();
    expect(expand('A*')).toBeUndefined();
  });

  it('deixa o QR Code de uma TV com menos da metade dos quadradinhos', () => {
    const address = codeAddressOf(TV, 'https://sensorial.dudushy.dev');
    const size = qrCode(...address).length;
    const before = qrCode(addressOf('ver', TV, 'https://sensorial.dudushy.dev')).length;
    expect(size).toBeLessThanOrEqual(105);
    expect(size * size).toBeLessThan((before * before) / 2);
  });

  it('abre no outro aparelho com o texto inteiro', () => {
    const [start, letters] = codeAddressOf(TV, 'https://sensorial.test');
    expect(letters.startsWith(COMPACT_MARK)).toBe(true);
    const url = new URL(start + letters);
    expect(parseDiagnosis(url.searchParams, url.hash)).toEqual({ stage: 'view', lines: TV });
    // Um leitor que reescreva o endereço com `%` não muda o texto.
    const rewritten = `#${encodeURIComponent(letters).replace(/\*/g, '%2A')}`;
    expect(rewritten).not.toContain('$');
    expect(parseDiagnosis(url.searchParams, rewritten)).toEqual({ stage: 'view', lines: TV });
  });
});
