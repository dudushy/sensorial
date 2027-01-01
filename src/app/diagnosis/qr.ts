/**
 * QR Code de um texto, com a correção de erros mais leve (L): é lido de uma tela, sem sujeira nem
 * dobra, e assim cabe mais texto em menos quadradinhos. O texto vai em bytes e pode ser seguido
 * de um trecho em modo alfanumérico, que ocupa menos. Feito aqui para o site não depender de
 * mais nada.
 */

/** Bytes de correção por bloco e quantidade de blocos, por versão (1 a 40), no nível L. */
const CORRECTION = [
  7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26,
  28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
];
const BLOCKS = [
  1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15,
  16, 17, 18, 19, 19, 20, 21, 22, 24, 25,
];
const LAST_VERSION = 40;
/** Os dois bits do nível L na faixa de formato. */
const LEVEL_BITS = 1;

/** Quadradinhos que sobram para dados e correção, tirados os desenhos fixos. */
function rawModules(version: number): number {
  let modules = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const marks = Math.floor(version / 7) + 2;
    modules -= (25 * marks - 10) * marks - 55;
    if (version >= 7) modules -= 36;
  }
  return modules;
}

const codewords = (version: number) => Math.floor(rawModules(version) / 8);
const dataCodewords = (version: number) =>
  codewords(version) - CORRECTION[version - 1] * BLOCKS[version - 1];

/** Multiplicação no corpo de 256 elementos do QR Code. */
function multiply(x: number, y: number): number {
  let z = 0;
  for (let bit = 7; bit >= 0; bit--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> bit) & 1) * x;
  }
  return z;
}

/** O polinômio que gera a correção com `degree` bytes. */
export function divisorOf(degree: number): number[] {
  const divisor = new Array<number>(degree).fill(0);
  divisor[degree - 1] = 1;
  let root = 1;
  for (let turn = 0; turn < degree; turn++) {
    for (let index = 0; index < degree; index++) {
      divisor[index] = multiply(divisor[index], root);
      if (index + 1 < degree) divisor[index] ^= divisor[index + 1];
    }
    root = multiply(root, 2);
  }
  return divisor;
}

/** Bytes de correção (Reed-Solomon) de um bloco de dados. */
export function correctionOf(data: readonly number[], divisor: readonly number[]): number[] {
  const rest = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    for (let index = 0; index < rest.length; index++) {
      rest[index] ^= multiply(divisor[index], factor);
    }
  }
  return rest;
}

/** As letras do modo alfanumérico, na ordem dos valores. */
const LETTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
/** Bits do tamanho de um trecho alfanumérico, que crescem com a versão. */
const lettersCount = (version: number) => (version <= 9 ? 9 : version <= 26 ? 11 : 13);

/** Quantas letras em modo alfanumérico cabem em um QR Code da versão, depois de tantos bytes. */
export function lettersRoom(version: number, bytes: number): number {
  const bits =
    dataCodewords(version) * 8 -
    (4 + (version <= 9 ? 8 : 16) + bytes * 8) -
    (4 + lettersCount(version));
  return Math.max(0, Math.floor(bits / 11) * 2 + (bits % 11 >= 6 ? 1 : 0));
}

/**
 * Os bytes do texto e, depois deles, as letras em modo alfanumérico (11 bits a cada duas), com
 * cabeçalho e enchimento, e a menor versão em que cabem.
 */
function pack(bytes: Uint8Array, letters: string): { version: number; data: number[] } {
  const values = Array.from(letters, (letter) => LETTERS.indexOf(letter));
  if (values.indexOf(-1) >= 0) throw new Error('Letra fora do modo alfanumérico.');
  let version = 1;
  const needs = (candidate: number) =>
    4 +
    (candidate <= 9 ? 8 : 16) +
    bytes.length * 8 +
    (values.length
      ? 4 + lettersCount(candidate) + (values.length >> 1) * 11 + (values.length & 1) * 6
      : 0);
  while (version <= LAST_VERSION && needs(version) > dataCodewords(version) * 8) version++;
  if (version > LAST_VERSION) throw new Error('Texto grande demais para um QR Code.');
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let bit = length - 1; bit >= 0; bit--) bits.push((value >>> bit) & 1);
  };
  push(4, 4);
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);
  if (values.length) {
    push(2, 4);
    push(values.length, lettersCount(version));
    for (let index = 0; index + 1 < values.length; index += 2)
      push(values[index] * 45 + values[index + 1], 11);
    if (values.length & 1) push(values[values.length - 1], 6);
  }
  const room = dataCodewords(version) * 8;
  push(0, Math.min(4, room - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) push(pad, 8);
  const data: number[] = [];
  for (let index = 0; index < bits.length; index += 8) {
    let byte = 0;
    for (let bit = 0; bit < 8; bit++) byte = (byte << 1) | bits[index + bit];
    data.push(byte);
  }
  return { version, data };
}

/** Divide os dados em blocos, soma a correção de cada um e intercala tudo. */
function interleave(version: number, data: readonly number[]): number[] {
  const blocks = BLOCKS[version - 1];
  const correction = CORRECTION[version - 1];
  const total = codewords(version);
  const shortBlocks = blocks - (total % blocks);
  const shortLength = Math.floor(total / blocks);
  const divisor = divisorOf(correction);
  const parts: number[][] = [];
  for (let block = 0, at = 0; block < blocks; block++) {
    const length = shortLength - correction + (block < shortBlocks ? 0 : 1);
    const piece = data.slice(at, at + length);
    at += length;
    const check = correctionOf(piece, divisor);
    // Bloco curto ganha uma casa vazia, pulada na hora de intercalar.
    if (block < shortBlocks) piece.push(0);
    parts.push(piece.concat(check));
  }
  const result: number[] = [];
  for (let index = 0; index < parts[0].length; index++) {
    for (let block = 0; block < blocks; block++) {
      if (index === shortLength - correction && block < shortBlocks) continue;
      result.push(parts[block][index]);
    }
  }
  return result;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Os quinze bits da faixa de formato: nível, máscara e a correção deles. */
export function formatBits(mask: number): number {
  const data = (LEVEL_BITS << 3) | mask;
  let rest = data;
  for (let turn = 0; turn < 10; turn++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
  return ((data << 10) | rest) ^ 0x5412;
}

/** Quanto o desenho atrapalha a leitura: fileiras iguais, blocos cheios e cor desequilibrada. */
function penaltyOf(modules: boolean[][]): number {
  const size = modules.length;
  let penalty = 0;
  let dark = 0;
  for (let line = 0; line < size; line++) {
    for (const across of [true, false]) {
      let run = 1;
      for (let index = 1; index < size; index++) {
        const here = across ? modules[line][index] : modules[index][line];
        const before = across ? modules[line][index - 1] : modules[index - 1][line];
        if (here !== before) run = 1;
        else if (++run === 5) penalty += 3;
        else if (run > 5) penalty++;
      }
    }
    for (let x = 0; x < size; x++) {
      if (modules[line][x]) dark++;
      if (line + 1 >= size || x + 1 >= size) continue;
      const color = modules[line][x];
      if (
        color === modules[line][x + 1] &&
        color === modules[line + 1][x] &&
        color === modules[line + 1][x + 1]
      ) {
        penalty += 3;
      }
    }
  }
  return penalty + Math.floor(Math.abs((dark * 20) / (size * size) - 10)) * 10;
}

/**
 * Os quadradinhos do QR Code de `text` seguido de `letters`: `true` é escuro. Linhas de cima
 * para baixo. `letters` só aceita as letras do modo alfanumérico, e ocupa menos por isso.
 */
export function qrCode(text: string, letters = ''): boolean[][] {
  const { version, data } = pack(new TextEncoder().encode(text), letters);
  const stream = interleave(version, data);
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => {
    modules[y][x] = dark;
    fixed[y][x] = true;
  };

  for (let index = 0; index < size; index++) {
    set(6, index, index % 2 === 0);
    set(index, 6, index % 2 === 0);
  }
  for (const [centerX, centerY] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = centerX + dx,
          y = centerY + dy;
        if (x < 0 || x >= size || y < 0 || y >= size) continue;
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, ring !== 2 && ring !== 4);
      }
    }
  }
  if (version >= 2) {
    const marks = Math.floor(version / 7) + 2;
    const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (marks * 2 - 2)) * 2;
    const places = [6];
    for (let place = size - 7; places.length < marks; place -= step) places.splice(1, 0, place);
    places.forEach((y, row) =>
      places.forEach((x, column) => {
        const last = marks - 1;
        // Os três cantos já têm os quadrados grandes.
        if ((row === 0 && (column === 0 || column === last)) || (row === last && column === 0)) {
          return;
        }
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }),
    );
  }
  const drawFormat = (mask: number) => {
    const bits = formatBits(mask);
    const bit = (index: number) => ((bits >>> index) & 1) !== 0;
    for (let index = 0; index <= 5; index++) set(8, index, bit(index));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let index = 9; index < 15; index++) set(14 - index, 8, bit(index));
    for (let index = 0; index < 8; index++) set(size - 1 - index, 8, bit(index));
    for (let index = 8; index < 15; index++) set(8, size - 15 + index, bit(index));
    set(8, size - 8, true);
  };
  drawFormat(0);
  if (version >= 7) {
    let rest = version;
    for (let turn = 0; turn < 12; turn++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let index = 0; index < 18; index++) {
      const dark = ((bits >>> index) & 1) !== 0;
      const a = size - 11 + (index % 3),
        b = Math.floor(index / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }

  // Os dados sobem e descem em colunas de dois, da direita para a esquerda.
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < size; vertical++) {
      for (let side = 0; side < 2; side++) {
        const x = right - side;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vertical : vertical;
        if (fixed[y][x] || index >= stream.length * 8) continue;
        modules[y][x] = ((stream[index >>> 3] >>> (7 - (index & 7))) & 1) !== 0;
        index++;
      }
    }
  }

  const flip = (mask: number) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!fixed[y][x] && MASKS[mask](x, y)) modules[y][x] = !modules[y][x];
      }
    }
  };
  let best = 0;
  let least = Infinity;
  for (let mask = 0; mask < MASKS.length; mask++) {
    flip(mask);
    drawFormat(mask);
    const penalty = penaltyOf(modules);
    if (penalty < least) {
      least = penalty;
      best = mask;
    }
    flip(mask);
  }
  flip(best);
  drawFormat(best);
  return modules;
}

/** O desenho em um caminho de SVG, com um quadradinho por unidade. */
export function qrPath(modules: readonly (readonly boolean[])[]): string {
  let path = '';
  modules.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let end = x;
      while (end + 1 < row.length && row[end + 1]) end++;
      path += `M${x} ${y}h${end - x + 1}v1h-${end - x + 1}z`;
      x = end;
    }
  });
  return path;
}
