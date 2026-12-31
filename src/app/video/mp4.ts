/**
 * Escritor de arquivos MP4, feito para este projeto: uma faixa de vídeo H.264 e uma de som
 * (AAC ou Opus), com o índice no começo do arquivo, para o vídeo abrir na hora.
 */

/** Onde o arquivo é gravado: pedaços em qualquer posição. */
export type Sink = (data: Uint8Array<ArrayBuffer>, position: number) => void;

/** Pedaço que saiu de um codificador do navegador. */
export interface Packet {
  readonly byteLength: number;
  /** Em microssegundos. */
  readonly timestamp: number;
  readonly duration: number | null;
  readonly type: 'key' | 'delta';
  copyTo(destination: Uint8Array<ArrayBuffer>): void;
}

export interface VideoTrack {
  width: number;
  height: number;
  framesPerSecond: number;
  /** Quadros que o vídeo terá, no máximo: reserva o espaço do índice. */
  frames: number;
}

export interface AudioTrack {
  codec: 'aac' | 'opus';
  channels: number;
  sampleRate: number;
  bitrate: number;
  /** Pacotes de som, no máximo. */
  packets: number;
}

interface Samples {
  sizes: number[];
  /** Números das amostras que começam um trecho que toca sozinho; a primeira é 1. */
  keys: number[];
  /** Momento em que cada amostra aparece, em unidades da faixa. */
  times: number[];
  /** Blocos seguidos no arquivo: posição, primeira amostra e quantas são. */
  chunks: { at: number; count: number }[];
  /** Dados que o decodificador precisa para começar. */
  setup?: Uint8Array;
  color?: VideoColorSpaceInit;
}

const BUFFER_BYTES = 4 * 1024 * 1024;
/** Unidades de tempo por quadro: o tempo do vídeo é contado em quadros exatos. */
const FRAME_TICKS = 1000;
const MOVIE_TICKS = 1000;
/** Amostras que o Opus do navegador gasta antes do som começar. */
const OPUS_PRESKIP = 312;
const IDENTITY = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];

// Montagem das caixas.

type Part = Uint8Array | number[];

const join = (parts: Part[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const u8 = (...values: number[]): number[] => values.map((value) => value & 255);
const u16 = (...values: number[]): number[] =>
  values.flatMap((value) => [(value >> 8) & 255, value & 255]);
const u32 = (...values: number[]): number[] =>
  values.flatMap((value) => [
    Math.floor(value / 0x1000000) & 255,
    (value >> 16) & 255,
    (value >> 8) & 255,
    value & 255,
  ]);
const u64 = (value: number): number[] => [
  ...u32(Math.floor(value / 2 ** 32)),
  ...u32(value % 2 ** 32),
];
const text = (value: string): number[] => [...value].map((letter) => letter.charCodeAt(0));
const zeros = (count: number): number[] => new Array<number>(count).fill(0);

const box = (type: string, ...parts: Part[]): Uint8Array<ArrayBuffer> => {
  const body = join(parts);
  return join([u32(body.length + 8), text(type), body]);
};
/** Caixa com versão e opções no começo. */
const fullBox = (type: string, version: number, flags: number, ...parts: Part[]) =>
  box(type, u8(version), u8(flags >> 16, flags >> 8, flags), ...parts);

/** Junta os valores repetidos: [quantos, valor]. */
function runs(values: number[]): number[] {
  const out: number[] = [];
  for (const value of values) {
    if (out.length && out[out.length - 1] === value) out[out.length - 2]++;
    else out.push(1, value);
  }
  return out;
}

/** Tabela de números de 32 bits, escrita de uma vez: as listas têm dezenas de milhares. */
function table(values: number[]): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  values.forEach((value, index) => view.setUint32(index * 4, value >>> 0));
  return out;
}

/** Descritor do MPEG-4: etiqueta, tamanho em quatro bytes e conteúdo. */
const descriptor = (tag: number, ...parts: Part[]): Uint8Array => {
  const body = join(parts);
  return join([u8(tag, 0x80, 0x80, 0x80, body.length), body]);
};

const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6 };
const TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 };
const MATRIX: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };

export class Mp4Writer {
  private readonly buffer = new Uint8Array(BUFFER_BYTES);
  private buffered = 0;
  /** Posição no arquivo do começo do que está em `buffer`. */
  private flushedTo: number;
  private readonly reserveAt: number;
  private readonly reserved: number;
  private readonly dataAt: number;
  private readonly pictures: Samples = { sizes: [], keys: [], times: [], chunks: [] };
  private readonly sound: Samples = { sizes: [], keys: [], times: [], chunks: [] };
  private last?: Samples;
  /** Duração de cada pacote de som, em amostras. */
  private readonly lengths: number[] = [];

  constructor(
    private readonly sink: Sink,
    private readonly video: VideoTrack,
    private readonly audio: AudioTrack,
  ) {
    const start = box(
      'ftyp',
      text('isom'),
      u32(0x200),
      text('isom'),
      text('iso2'),
      text('avc1'),
      text('mp41'),
    );
    // Cabe o índice do vídeo mais longo: tamanhos, tempos e posições de cada amostra.
    const blocks = Math.ceil(video.frames / video.framesPerSecond) * 4 + 16;
    this.reserved = 4096 + video.frames * 16 + audio.packets * 12 + blocks * 40;
    this.reserveAt = start.length;
    this.dataAt = this.reserveAt + this.reserved;
    sink(start, 0);
    sink(join([u32(this.reserved), text('free')]), this.reserveAt);
    // O tamanho de verdade é escrito no fim, em 64 bits: um vídeo em 4K passa de 4 GB.
    sink(join([u32(1), text('mdat'), u64(0)]), this.dataAt);
    this.flushedTo = this.dataAt + 16;
  }

  addVideo(
    packet: Packet,
    setup?: { description?: AllowSharedBufferSource; colorSpace?: VideoColorSpaceInit },
  ): void {
    const { pictures } = this;
    if (setup?.description && !pictures.setup) pictures.setup = bytesOf(setup.description);
    if (setup?.colorSpace && !pictures.color) pictures.color = setup.colorSpace;
    if (packet.type === 'key') pictures.keys.push(pictures.sizes.length + 1);
    const ticks = this.video.framesPerSecond * FRAME_TICKS;
    pictures.times.push(Math.round((packet.timestamp * ticks) / 1e6));
    this.add(pictures, packet);
  }

  addAudio(packet: Packet, setup?: { description?: AllowSharedBufferSource }): void {
    const { sound } = this;
    if (setup?.description && !sound.setup) sound.setup = bytesOf(setup.description);
    const { sampleRate, codec } = this.audio;
    const fallback = codec === 'aac' ? 1024 : sampleRate / 50;
    this.lengths.push(
      packet.duration ? Math.round((packet.duration * sampleRate) / 1e6) : fallback,
    );
    this.add(sound, packet);
  }

  private add(track: Samples, packet: Packet): void {
    const size = packet.byteLength;
    if (this.buffered + size > BUFFER_BYTES) this.flush();
    const at = this.flushedTo + this.buffered;
    if (size > BUFFER_BYTES) {
      // Maior que a memória de passagem: vai direto para o disco.
      const whole = new Uint8Array(size);
      packet.copyTo(whole);
      this.sink(whole, at);
      this.flushedTo += size;
    } else {
      packet.copyTo(this.buffer.subarray(this.buffered, this.buffered + size));
      this.buffered += size;
    }
    track.sizes.push(size);
    if (this.last === track) track.chunks[track.chunks.length - 1].count++;
    else track.chunks.push({ at, count: 1 });
    this.last = track;
  }

  private flush(): void {
    if (!this.buffered) return;
    this.sink(this.buffer.subarray(0, this.buffered), this.flushedTo);
    this.flushedTo += this.buffered;
    this.buffered = 0;
  }

  /** Fecha o arquivo: escreve o índice no espaço reservado. */
  finalize(): void {
    this.flush();
    const end = this.flushedTo;
    this.sink(join([u64(end - this.dataAt)]), this.dataAt + 8);
    const index = this.index();
    const spare = this.reserved - index.length;
    if (spare >= 8) {
      this.sink(index, this.reserveAt);
      this.sink(join([u32(spare), text('free')]), this.reserveAt + index.length);
    } else {
      // Não coube: o índice vai para o fim, e o arquivo continua válido.
      this.sink(index, end);
    }
  }

  private index(): Uint8Array<ArrayBuffer> {
    const { video, audio, pictures, sound } = this;
    const videoTicks = video.framesPerSecond * FRAME_TICKS;
    const frames = pictures.sizes.length;
    // O codificador pode entregar fora da ordem de exibição: a diferença vai em uma tabela.
    const late = pictures.times.map((time, index) => time - index * FRAME_TICKS);
    const earliest = late.reduce((least, value) => Math.min(least, value), 0);
    const shifts = late.map((value) => value - earliest);
    const reordered = shifts.some((value) => value !== 0);
    const heard = this.lengths.reduce((sum, length) => sum + length, 0);
    const seconds = Math.max(frames / video.framesPerSecond, heard / audio.sampleRate);

    const videoTrack = this.track({
      id: 1,
      samples: pictures,
      ticks: videoTicks,
      duration: frames * FRAME_TICKS,
      handler: 'vide',
      size: [video.width, video.height],
      header: fullBox('vmhd', 0, 1, u16(0, 0, 0, 0)),
      entry: this.pictureEntry(),
      times: fullBox('stts', 0, 0, u32(1, frames, FRAME_TICKS)),
      extra: [
        ...(reordered
          ? [fullBox('ctts', 0, 0, u32(runs(shifts).length / 2), table(runs(shifts)))]
          : []),
        fullBox('stss', 0, 0, u32(pictures.keys.length), table(pictures.keys)),
      ],
      // O primeiro quadro aparece no instante zero, mesmo com a tabela de atrasos.
      skip: -earliest,
    });
    const lengths = runs(this.lengths);
    const audioTrack = this.track({
      id: 2,
      samples: sound,
      ticks: audio.sampleRate,
      duration: heard,
      handler: 'soun',
      size: [0, 0],
      header: fullBox('smhd', 0, 0, u16(0, 0)),
      entry: this.soundEntry(),
      times: fullBox('stts', 0, 0, u32(lengths.length / 2), table(lengths)),
      extra: [],
      skip: audio.codec === 'opus' ? OPUS_PRESKIP : 0,
    });
    return box(
      'moov',
      fullBox(
        'mvhd',
        0,
        0,
        u32(0, 0, MOVIE_TICKS, Math.round(seconds * MOVIE_TICKS), 0x10000),
        u16(0x100, 0),
        u32(0, 0),
        u32(...IDENTITY),
        zeros(24),
        u32(3),
      ),
      videoTrack,
      audioTrack,
    );
  }

  private track(parts: {
    id: number;
    samples: Samples;
    ticks: number;
    duration: number;
    handler: 'vide' | 'soun';
    size: [number, number];
    header: Uint8Array;
    entry: Uint8Array;
    times: Uint8Array;
    extra: Uint8Array[];
    skip: number;
  }): Uint8Array {
    const { id, samples, ticks, duration, handler, size, skip } = parts;
    const shown = Math.round((duration / ticks) * MOVIE_TICKS);
    const sound = handler === 'soun';
    // Blocos de mesmo tamanho seguidos ocupam uma linha só.
    const groups: number[] = [];
    samples.chunks.forEach(({ count }, index) => {
      if (index && samples.chunks[index - 1].count === count) return;
      groups.push(index + 1, count, 1);
    });
    const places = new Uint8Array(samples.chunks.length * 8);
    const view = new DataView(places.buffer);
    samples.chunks.forEach(({ at }, index) => {
      view.setUint32(index * 8, Math.floor(at / 2 ** 32));
      view.setUint32(index * 8 + 4, at % 2 ** 32);
    });
    return box(
      'trak',
      fullBox(
        'tkhd',
        0,
        3,
        u32(0, 0, id, 0, shown, 0, 0),
        u16(0, 0, sound ? 0x100 : 0, 0),
        u32(...IDENTITY),
        u32(size[0] * 0x10000, size[1] * 0x10000),
      ),
      ...(skip ? [box('edts', fullBox('elst', 0, 0, u32(1, shown, skip), u16(1, 0)))] : []),
      box(
        'mdia',
        fullBox('mdhd', 0, 0, u32(0, 0, ticks, duration), u16(0x55c4, 0)),
        fullBox(
          'hdlr',
          0,
          0,
          u32(0),
          text(handler),
          zeros(12),
          text(sound ? 'Som' : 'Imagem'),
          u8(0),
        ),
        box(
          'minf',
          parts.header,
          box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1))),
          box(
            'stbl',
            fullBox('stsd', 0, 0, u32(1), parts.entry),
            parts.times,
            ...parts.extra,
            fullBox('stsc', 0, 0, u32(groups.length / 3), table(groups)),
            fullBox('stsz', 0, 0, u32(0, samples.sizes.length), table(samples.sizes)),
            fullBox('co64', 0, 0, u32(samples.chunks.length), places),
          ),
        ),
      ),
    );
  }

  private pictureEntry(): Uint8Array {
    const { width, height } = this.video;
    const { setup, color } = this.pictures;
    if (!setup) throw new Error('O codificador de vídeo não informou a configuração.');
    const colors =
      color?.primaries && color.transfer && color.matrix
        ? [
            box(
              'colr',
              text('nclx'),
              u16(
                PRIMARIES[color.primaries] ?? 2,
                TRANSFER[color.transfer] ?? 2,
                MATRIX[color.matrix] ?? 2,
              ),
              u8(color.fullRange ? 0x80 : 0),
            ),
          ]
        : [];
    return box(
      'avc1',
      zeros(6),
      u16(1),
      zeros(16),
      u16(width, height),
      u32(0x480000, 0x480000, 0),
      u16(1),
      zeros(32),
      u16(0x18, 0xffff),
      box('avcC', setup),
      ...colors,
    );
  }

  private soundEntry(): Uint8Array {
    const { codec, channels, sampleRate, bitrate } = this.audio;
    const { setup } = this.sound;
    const common = [zeros(6), u16(1), zeros(8), u16(channels, 16, 0, 0), u32(sampleRate * 0x10000)];
    if (codec === 'opus') {
      // Quando o codificador manda o cabeçalho do Opus, o atraso inicial vem dele.
      const head =
        setup && setup.length >= 19 ? new DataView(setup.buffer, setup.byteOffset) : null;
      const skip = head ? head.getUint16(10, true) : OPUS_PRESKIP;
      return box(
        'Opus',
        ...common,
        box('dOps', u8(0, channels), u16(skip), u32(sampleRate), u16(0), u8(0)),
      );
    }
    if (!setup) throw new Error('O codificador de som não informou a configuração.');
    return box(
      'mp4a',
      ...common,
      fullBox(
        'esds',
        0,
        0,
        descriptor(
          3,
          u16(1),
          u8(0),
          descriptor(4, u8(0x40, 0x15), u8(0, 0, 0), u32(bitrate, bitrate), descriptor(5, setup)),
          descriptor(6, u8(2)),
        ),
      ),
    );
  }
}

function bytesOf(source: AllowSharedBufferSource): Uint8Array {
  const view = ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    : new Uint8Array(source);
  return view.slice();
}
