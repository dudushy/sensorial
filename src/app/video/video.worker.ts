/// Grava o vídeo longe da página: outro palco, outra placa de vídeo virtual e outro relógio.
import {
  AudioSample,
  AudioSampleSource,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  StreamTargetChunk,
  getFirstEncodableAudioCodec,
} from 'mediabunny';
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
    settle: () => undefined,
  };
};
const KEY_FRAME_SECONDS = 2;
const AUDIO_PIECE_SECONDS = 1;
/** Pacotes de som por segundo, com folga: o espaço do índice é reservado no começo do arquivo. */
const AUDIO_PACKETS_PER_SECOND = 134;
const REPORT_MILLISECONDS = 400;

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
  const output = new Output({
    // O índice fica no começo: o vídeo abre na hora, até pela internet.
    format: new Mp4OutputFormat({ fastStart: 'reserve' }),
    target: new StreamTarget(
      new WritableStream<StreamTargetChunk>({
        write({ data, position }) {
          // Não dá para saber antes: o Brave informa sempre 2 GB livres, e aceita mais.
          let written = 0;
          try {
            written = file.write(data, { at: position });
          } catch (error) {
            console.error('Falha ao gravar no disco.', error);
          }
          if (written < data.byteLength) throw new Error('Falta espaço livre no disco.');
        },
      }),
      { chunked: true },
    ),
  });
  const video = new CanvasSource(canvas, {
    codec: 'avc',
    fullCodecString: format.codec,
    bitrate: format.bitrate,
    bitrateMode: 'variable',
    latencyMode: 'quality',
    keyFrameInterval: KEY_FRAME_SECONDS,
  });
  const frames = Math.round(plan.seconds * FRAMES_PER_SECOND);
  output.addVideoTrack(video, { frameRate: FRAMES_PER_SECOND, maximumPacketCount: frames });
  const quality = { numberOfChannels: 2, sampleRate: SAMPLE_RATE, bitrate: AUDIO_BITRATE };
  // AAC toca em tudo; onde o navegador não sabe fazer AAC, Opus.
  const codec =
    (await getFirstEncodableAudioCodec(['aac'], quality)) ??
    (await getFirstEncodableAudioCodec(['opus'], quality));
  if (!codec) throw new Error('Este navegador não grava som.');
  const audio = new AudioSampleSource({ codec, bitrate: AUDIO_BITRATE });
  output.addAudioTrack(audio, {
    maximumPacketCount: Math.ceil((plan.seconds + 1) * AUDIO_PACKETS_PER_SECOND),
  });
  await output.start();

  const piece = SAMPLE_RATE * AUDIO_PIECE_SECONDS * 2;
  let heard = 0;
  let reported = 0;
  for (let frame = 0; frame < frames; frame++) {
    const seconds = frame / FRAMES_PER_SECOND;
    while (heard < sound.length && heard / 2 / SAMPLE_RATE <= seconds) {
      const sample = new AudioSample({
        data: sound.subarray(heard, heard + piece),
        format: 's16',
        numberOfChannels: 2,
        sampleRate: SAMPLE_RATE,
        timestamp: heard / 2 / SAMPLE_RATE,
      });
      await audio.add(sample);
      sample.close();
      heard += piece;
    }
    clock.seconds = seconds * speedOf(plan);
    scene.shoot(brightnessAt(seconds, plan));
    if (failure) throw new Error(failure);
    // Espera quando o codificador está cheio.
    await video.add(seconds, 1 / FRAMES_PER_SECOND);
    if (performance.now() - reported > REPORT_MILLISECONDS) {
      reported = performance.now();
      tell({ type: 'progress', share: frame / frames });
    }
    await pause();
  }
  await output.finalize();
  file.flush();
  file.close();
  tell({ type: 'done' });
}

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
