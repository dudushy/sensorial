/**
 * O texto do benchmark escrito só com as letras do modo alfanumérico do QR Code, que gasta 5,5
 * bits por letra em vez de 8. Os trechos que se repetem em toda linha viram duas letras. Com
 * isso o QR Code de uma TV cai para menos da metade dos quadradinhos, e a câmera do celular
 * consegue ler de longe.
 *
 * Das 45 letras do modo alfanumérico ficam de fora o espaço e o `%`, que um leitor de QR Code
 * pode reescrever ao abrir o endereço. Sobram os algarismos, as maiúsculas e `$*+-./:`.
 *
 * - letra minúscula vira maiúscula; algarismo e `+-./:` ficam como estão;
 * - `*` e mais uma letra, ou `$` e uma letra que não é algarismo de base 16, é um trecho de
 *   `WORDS`;
 * - `$` e dois algarismos em base 16 é um byte do texto em UTF-8, para todo o resto.
 */

/** Marca do começo do endereço: nenhum texto escrito aqui começa com dois `$`. */
export const COMPACT_MARK = '$$';

/** Os nomes dos trechos, na ordem de `WORDS`: primeiro os de `*`, depois os de `$`. */
const KEYS = [
  ...Array.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$*+-./:', (letter) => `*${letter}`),
  ...Array.from('GHIJKLMNOPQRSTUVWXYZ*+-./:', (letter) => `$${letter}`),
];
/** Quantos trechos cabem em `WORDS`. */
export const WORD_ROOM = KEYS.length;
const PLAIN = /[0-9a-z+\-./:]/;

/** Os trechos mais repetidos do texto. A ordem dá o nome de cada um: só se acrescenta no fim. */
export const WORDS: readonly string[] = [
  '\n',
  ' | q ',
  ' | js ',
  ' | gpu - | atrasos ',
  '/180 | 1280x720 | tri ',
  '/180 | 1920x1080 | tri ',
  '/180 | ',
  ' | tri ',
  'k | des ',
  ' | vid ',
  ' MB (',
  ') | pag ',
  ' MB',
  ' | dens ',
  ' | obj ',
  ' | esc ',
  ' | fx ',
  ' | abertura ritmo ',
  ' | limite ',
  ' | testes ',
  ' | longo ',
  ':off,',
  'minimal',
  'medium',
  ' bebe',
  ' show',
  '+leve',
  ' | ',
  ' ',
  ',',
  '@',
  '(',
  ')',
  '>',
  '=',
  'SENSORIAL BENCHMARK ',
  'Mozilla/5.0 (',
  ') AppleWebKit/537.36 (KHTML, like Gecko) ',
  'Chrome/',
  ' Safari/537.36',
  'Android ',
  'Linux; ',
  'Version/4.0 ',
  'Mobile',
  ';',
  'fluidity',
  'smoothing',
  'lights',
  'shadows',
  'reflections',
  'bloom',
  'flares',
  'fog',
  'rays',
  'lens',
  'grain',
  'floor',
  ':high',
  ':low',
  ':off',
  'auto',
  'low',
  'high',
  'ultra',
  '+sem-',
  ' | falhou: ',
  ' | poses ',
];

/** Os trechos pela ordem em que são procurados: o mais longo primeiro. */
const SEARCH = WORDS.map((word, index) => ({ word, key: KEYS[index] })).sort(
  (one, other) => other.word.length - one.word.length,
);

const hex = (byte: number) => `$${byte.toString(16).toUpperCase().padStart(2, '0')}`;

/** Escreve as linhas do benchmark no formato curto. */
export function compact(lines: readonly string[]): string {
  const text = lines.join('\n');
  let out = '';
  let index = 0;
  while (index < text.length) {
    const found = SEARCH.find(({ word }) => text.startsWith(word, index));
    if (found) {
      out += found.key;
      index += found.word.length;
      continue;
    }
    const code = text.codePointAt(index)!;
    const letter = String.fromCodePoint(code);
    index += letter.length;
    if (PLAIN.test(letter)) out += letter.toUpperCase();
    else if (code < 0x80) out += hex(code);
    else {
      let bytes: string;
      try {
        bytes = encodeURIComponent(letter);
      } catch {
        // Metade solta de um par de letras: não há como escrever.
        bytes = '%3F';
      }
      out += bytes.replace(/%/g, '$');
    }
  }
  return out;
}

/** Lê o formato curto de volta; `undefined` se o texto não estiver nele. */
export function expand(text: string): string[] | undefined {
  let escaped = '';
  for (let index = 0; index < text.length; index++) {
    const letter = text[index];
    const word = WORDS[KEYS.indexOf(text.slice(index, index + 2))];
    if (word !== undefined) {
      escaped += encodeURIComponent(word);
      index++;
    } else if (letter === '$') {
      const byte = text.slice(index + 1, index + 3);
      if (!/^[0-9A-F]{2}$/.test(byte)) return undefined;
      escaped += `%${byte}`;
      index += 2;
    } else if (/[0-9A-Z+\-./:]/.test(letter)) escaped += letter.toLowerCase();
    else return undefined;
  }
  try {
    // Uma falha pode trazer linha em branco no meio: ela fica, para o texto sair igual.
    const plain = decodeURIComponent(escaped);
    return plain ? plain.split('\n') : [];
  } catch {
    return undefined;
  }
}
