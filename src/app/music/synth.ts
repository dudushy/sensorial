import { Instrument, Note } from './composer';

/** Nota percutida: soma de harmônicos `[múltiplo, volume, segundos de queda]`. */
interface Pluck {
  type: 'pluck';
  wave: OscillatorType;
  partials: [number, number, number][];
  echo: number;
}

/** Nota sustentada, de sopro ou de fundo. */
interface Sustain {
  type: 'sustain';
  wave: OscillatorType;
  attack: number;
  release: number;
  cutoff: number;
  vibrato: number;
  echo: number;
}

/** Chiado filtrado: chocalho e palmas. */
interface Noise {
  type: 'noise';
  frequency: number;
  attack: number;
  decay: number;
}

const VOICES: Record<Instrument, Pluck | Sustain | Noise> = {
  musicBox: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 1, 1.6],
      [3, 0.18, 0.5],
    ],
    echo: 0.35,
  },
  xylophone: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 1, 0.6],
      [4, 0.2, 0.12],
    ],
    echo: 0.25,
  },
  kalimba: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 1, 1.1],
      [2, 0.15, 0.6],
      [5.4, 0.08, 0.08],
    ],
    echo: 0.3,
  },
  bells: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 1, 2.2],
      [2.76, 0.2, 1],
      [5.4, 0.06, 0.4],
    ],
    echo: 0.4,
  },
  marimba: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 1, 0.7],
      [4, 0.18, 0.1],
    ],
    echo: 0.15,
  },
  harp: {
    type: 'pluck',
    wave: 'triangle',
    partials: [[1, 0.9, 1.2]],
    echo: 0.3,
  },
  softPiano: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 0.9, 1.3],
      [2, 0.3, 0.8],
      [3, 0.1, 0.4],
    ],
    echo: 0.2,
  },
  bass: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 1, 1],
      [2, 0.25, 0.5],
    ],
    echo: 0,
  },
  woodblock: {
    type: 'pluck',
    wave: 'sine',
    partials: [[1, 1, 0.09]],
    echo: 0.2,
  },
  flute: {
    type: 'sustain',
    wave: 'triangle',
    attack: 0.07,
    release: 0.18,
    cutoff: 2200,
    vibrato: 3,
    echo: 0.35,
  },
  ocarina: {
    type: 'sustain',
    wave: 'sine',
    attack: 0.05,
    release: 0.15,
    cutoff: 3000,
    vibrato: 4,
    echo: 0.35,
  },
  pad: {
    type: 'sustain',
    wave: 'triangle',
    attack: 0.7,
    release: 1,
    cutoff: 900,
    vibrato: 0,
    echo: 0.2,
  },
  ukulele: {
    type: 'pluck',
    wave: 'triangle',
    partials: [
      [1, 0.9, 0.45],
      [2, 0.25, 0.25],
      [3, 0.12, 0.12],
    ],
    echo: 0.12,
  },
  drum: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 1, 0.24],
      [0.6, 0.7, 0.3],
    ],
    echo: 0,
  },
  triangle: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 1, 0.3],
      [1.6, 0.5, 0.2],
    ],
    echo: 0.1,
  },
  whistle: {
    type: 'sustain',
    wave: 'sine',
    attack: 0.03,
    release: 0.09,
    cutoff: 5000,
    vibrato: 6,
    echo: 0.3,
  },
  accordion: {
    type: 'sustain',
    wave: 'sawtooth',
    attack: 0.04,
    release: 0.08,
    cutoff: 1500,
    vibrato: 2,
    echo: 0.12,
  },
  shaker: { type: 'noise', frequency: 6500, attack: 0.02, decay: 0.07 },
  clap: { type: 'noise', frequency: 1500, attack: 0.004, decay: 0.09 },
};

/** Instrumentos sintetizados na hora: nenhum arquivo de áudio para baixar. */
export class Synth {
  readonly output: GainNode;
  private readonly echo: DelayNode;
  private readonly noise: AudioBuffer;

  constructor(private readonly context: BaseAudioContext) {
    this.output = context.createGain();
    // Segura os picos quando muitas notas caem juntas.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 4;
    this.output.connect(limiter).connect(context.destination);

    // Eco curto e abafado, para dar espaço sem embolar.
    this.echo = context.createDelay(1);
    this.echo.delayTime.value = 0.28;
    const damping = context.createBiquadFilter();
    damping.type = 'lowpass';
    damping.frequency.value = 1800;
    const feedback = context.createGain();
    feedback.gain.value = 0.28;
    this.echo.connect(damping).connect(feedback).connect(this.echo);
    damping.connect(this.output);

    const length = Math.ceil(context.sampleRate * 0.1);
    this.noise = context.createBuffer(1, length, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let index = 0; index < length; index++) samples[index] = Math.random() * 2 - 1;
  }

  play(note: Note, at: number, seconds: number): void {
    const voice = VOICES[note.instrument];
    switch (voice.type) {
      case 'pluck':
        this.pluck(note, voice, at);
        break;
      case 'sustain':
        this.sustain(note, voice, at, seconds);
        break;
      case 'noise':
        this.shake(note, voice, at);
        break;
    }
  }

  private pluck(note: Note, voice: Pluck, at: number): void {
    for (const [multiple, level, decay] of voice.partials) {
      const envelope = this.context.createGain();
      // Ataque rápido, mas sem estalo, e queda natural.
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(note.volume * level, at + 0.008);
      envelope.gain.exponentialRampToValueAtTime(0.0001, at + decay);

      const oscillator = this.context.createOscillator();
      oscillator.type = voice.wave;
      oscillator.frequency.value = note.frequency * multiple;
      oscillator.connect(envelope);
      this.route(envelope, voice.echo);
      oscillator.start(at);
      oscillator.stop(at + decay);
    }
  }

  private sustain(note: Note, voice: Sustain, at: number, seconds: number): void {
    const end = at + seconds;
    const envelope = this.context.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(note.volume, at + Math.min(voice.attack, seconds / 2));
    envelope.gain.setValueAtTime(note.volume, end);
    envelope.gain.linearRampToValueAtTime(0, end + voice.release);

    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = voice.cutoff;

    const oscillator = this.context.createOscillator();
    oscillator.type = voice.wave;
    oscillator.frequency.value = note.frequency;
    oscillator.connect(filter).connect(envelope);
    this.route(envelope, voice.echo);

    if (voice.vibrato) {
      const vibrato = this.context.createOscillator();
      const depth = this.context.createGain();
      vibrato.frequency.value = 4.5;
      depth.gain.value = voice.vibrato;
      vibrato.connect(depth).connect(oscillator.frequency);
      vibrato.start(at + 0.2);
      vibrato.stop(Math.max(end, at + 0.2) + voice.release);
    }
    oscillator.start(at);
    oscillator.stop(end + voice.release);
  }

  private shake(note: Note, voice: Noise, at: number): void {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    const filter = this.context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = voice.frequency;
    const envelope = this.context.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(note.volume, at + voice.attack);
    envelope.gain.linearRampToValueAtTime(0, at + voice.attack + voice.decay);
    source.connect(filter).connect(envelope);
    this.route(envelope, 0);
    source.start(at);
  }

  private route(node: AudioNode, echo: number): void {
    node.connect(this.output);
    if (!echo) return;
    const send = this.context.createGain();
    send.gain.value = echo;
    node.connect(send).connect(this.echo);
  }
}
