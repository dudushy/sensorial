/// Grava o vídeo longe da página: outro palco, outra placa de vídeo virtual e outro relógio.
import { SceneRenderer, Tuner } from '../scene/scene-renderer';
import { Preset } from '../settings/graphics';
import { Random } from '../show/random';
import {
  AUDIO_BITRATE,
  FOLDER,
  FORMATS,
  FRAMES_PER_SECOND,
  News,
  Order,
  Plan,
  SAMPLE_RATE,
  SCENE,
  brightnessAt,
  pixelsOf,
  speedOf,
  timelineOf,
} from './film';
import { Mp4Writer } from './mp4';

/** Só existe em workers, e os tipos da página não o conhecem. */
interface DiskFile {
  write(data: Uint8Array<ArrayBuffer>, options: { at: number }): number;
  flush(): void;
  close(): void;
}

const PRESET: Preset = {
  quality: 'ultra',
  definition: 'high',
  scale: 1,
  volume: 1,
  speed: 1,
  density: 0.7,
  objects: 0.7,
};
/** Aqui ninguém cede: cada quadro demora o que precisar. */
const tunerFor = ({ scenery }: Plan): Tuner => {
  const preset = { ...PRESET, ...scenery };
  return {
    current: () => preset,
    lower: () => false,
    raise: () => false,
    steady: () => undefined,
    leap: () => false,
    approve: () => undefined,
    retreat: () => false,
    approved: true,
    settle: () => undefined,
  };
};
const KEY_FRAME_SECONDS = 2;
const AUDIO_PIECE_SECONDS = 1;
/** Pacotes de som por segundo, com folga: o espaço do índice é reservado no começo do arquivo. */
const AUDIO_PACKETS_PER_SECOND = 134;
const REPORT_MILLISECONDS = 400;
/** Quadros esperando no codificador, no máximo: acima disso a gravação espera. */
const QUEUE_FRAMES = 4;

const tell = (news: News) => postMessage(news);

let rest = 0;
const { port1, port2 } = new MessageChannel();
/** Também abre espaço para as ordens da página chegarem. */
const pause = () =>
  new Promise<void>((resolve) => {
    if (rest >= 1) {
      setTimeout(resolve, rest);
      return;
    }
    port1.onmessage = () => resolve();
    port2.postMessage(0);
  });

async function openFile(name: string): Promise<DiskFile> {
  const root = await navigator.storage.getDirectory();
  const folder = await root.getDirectoryHandle(FOLDER, { create: true });
  const handle = await folder.getFileHandle(name, { create: true });
  return (
    handle as unknown as { createSyncAccessHandle(): Promise<DiskFile> }
  ).createSyncAccessHandle();
}

async function record(order: Extract<Order, { type: 'record' }>): Promise<void> {
  const { plan, sound, calm } = order;
  const format = FORMATS[order.format];
  const { width, height } = pixelsOf(format);
  const canvas = new OffscreenCanvas(width, height);
  const clock = { seconds: 0 };
  let failure = '';
  const scene = new SceneRenderer(
    canvas,
    clock,
    timelineOf(plan),
    Random.seeded(plan.seed + 2),
    tunerFor(plan),
    (reason) => (failure = reason),
    { ...SCENE, pixelRatio: format.pixelRatio, calm },
  );
  await scene.openFilm();

  const file = await openFile(order.file);
  const frames = Math.round(plan.seconds * FRAMES_PER_SECOND);
  const quality = { numberOfChannels: 2, sampleRate: SAMPLE_RATE, bitrate: AUDIO_BITRATE };
  // AAC toca em tudo; onde o navegador não sabe fazer AAC, Opus.
  const codec = await audioCodec(quality);
  // O índice fica no começo: o vídeo abre na hora, até pela internet.
  const writer = new Mp4Writer(
    (data, position) => {
      // Não dá para saber antes: o Brave informa sempre 2 GB livres, e aceita mais.
      let written = 0;
      try {
        written = file.write(data, { at: position });
      } catch (error) {
        console.error('Falha ao gravar no disco.', error);
      }
      if (written < data.byteLength) throw new Error('Falta espaço livre no disco.');
    },
    { width, height, framesPerSecond: FRAMES_PER_SECOND, frames },
    {
      codec,
      channels: 2,
      sampleRate: SAMPLE_RATE,
      bitrate: AUDIO_BITRATE,
      packets: Math.ceil((plan.seconds + 1) * AUDIO_PACKETS_PER_SECOND),
    },
  );
  const fail = (error: unknown) => {
    failure ||= error instanceof Error ? error.message : String(error);
  };
  const video = new VideoEncoder({
    output: (packet, metadata) => {
      try {
        writer.addVideo(packet, metadata?.decoderConfig);
      } catch (error) {
        fail(error);
      }
    },
    error: fail,
  });
  video.configure({
    codec: format.codec,
    width,
    height,
    bitrate: format.bitrate,
    bitrateMode: 'variable',
    latencyMode: 'quality',
    framerate: FRAMES_PER_SECOND,
    avc: { format: 'avc' },
  });
  const audio = new AudioEncoder({
    output: (packet, metadata) => {
      try {
        writer.addAudio(packet, metadata?.decoderConfig);
      } catch (error) {
        fail(error);
      }
    },
    error: fail,
  });
  audio.configure({ codec: codec === 'aac' ? AAC : 'opus', ...quality });

  const piece = SAMPLE_RATE * AUDIO_PIECE_SECONDS * 2;
  const keyEvery = KEY_FRAME_SECONDS * FRAMES_PER_SECOND;
  const frameMicroseconds = 1e6 / FRAMES_PER_SECOND;
  let heard = 0;
  let reported = 0;
  for (let frame = 0; frame < frames; frame++) {
    const seconds = frame / FRAMES_PER_SECOND;
    while (heard < sound.length && heard / 2 / SAMPLE_RATE <= seconds) {
      const data = sound.subarray(heard, heard + piece);
      const sample = new AudioData({
        data,
        format: 's16',
        numberOfChannels: 2,
        numberOfFrames: data.length / 2,
        sampleRate: SAMPLE_RATE,
        timestamp: Math.round((heard / 2 / SAMPLE_RATE) * 1e6),
      });
      audio.encode(sample);
      sample.close();
      heard += piece;
    }
    clock.seconds = seconds * speedOf(plan);
    scene.shoot(brightnessAt(seconds, plan));
    if (failure) throw new Error(failure);
    const picture = new VideoFrame(canvas, {
      timestamp: Math.round(frame * frameMicroseconds),
      duration: Math.round(frameMicroseconds),
    });
    video.encode(picture, { keyFrame: frame % keyEvery === 0 });
    picture.close();
    // Espera quando o codificador está cheio.
    while (video.encodeQueueSize > QUEUE_FRAMES && !failure) await emptied(video);
    if (performance.now() - reported > REPORT_MILLISECONDS) {
      reported = performance.now();
      tell({ type: 'progress', share: frame / frames });
    }
    await pause();
  }
  await video.flush();
  await audio.flush();
  video.close();
  audio.close();
  if (failure) throw new Error(failure);
  writer.finalize();
  file.flush();
  file.close();
  tell({ type: 'done' });
}

const AAC = 'mp4a.40.2';

async function audioCodec(quality: {
  numberOfChannels: number;
  sampleRate: number;
  bitrate: number;
}): Promise<'aac' | 'opus'> {
  const can = async (codec: string) => {
    try {
      return (await AudioEncoder.isConfigSupported({ codec, ...quality })).supported === true;
    } catch {
      return false;
    }
  };
  if (await can(AAC)) return 'aac';
  if (await can('opus')) return 'opus';
  throw new Error('Este navegador não grava som.');
}

/** Espera o codificador entregar um quadro. */
const emptied = (encoder: VideoEncoder) =>
  new Promise<void>((resolve) => {
    encoder.addEventListener('dequeue', () => resolve(), { once: true });
  });

addEventListener('message', ({ data }: MessageEvent<Order>) => {
  if (data.type === 'rest') {
    rest = data.milliseconds;
    return;
  }
  record(data).catch((error: unknown) => {
    console.error('Falha ao gravar o vídeo.', error);
    tell({ type: 'failed', reason: error instanceof Error ? error.message : String(error) });
  });
});
