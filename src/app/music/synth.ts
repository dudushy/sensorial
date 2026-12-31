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

/** Chiado filtrado: chocalho, palmas, pratos e a subida antes do refrão. */
interface Noise {
  type: 'noise';
  filter?: BiquadFilterType;
  frequency: number;
  attack: number;
  decay: number;
  /** Corpo grave junto do chiado: [nota, volume]. */
  body?: [number, number];
  /** Sobe até esta frequência durante a nota inteira. */
  rise?: number;
  echo?: number;
}

/** Tambor eletrônico: um grave que despenca. */
interface Boom {
  type: 'boom';
  /** De quantas vezes a nota ele parte e onde termina. */
  from: number;
  to: number;
  fall: number;
  decay: number;
}

/** Som de sintetizador: ondas somadas passando por um filtro que se mexe. */
interface Electronic {
  type: 'electronic';
  /** `[onda, frequência quando a nota é WAVE_NOTE, volume]`, em hertz inteiros. */
  waves: [wave: 'sine' | 'square' | 'sawtooth', frequency: number, volume: number][];
  attack: number;
  release: number;
  /** O filtro abre em `open` e fecha até `cutoff` em `sweep` segundos. */
  open: number;
  cutoff: number;
  sweep: number;
  resonance: number;
  echo: number;
  /** O filtro oscila no ritmo da nota, até tantos centésimos para cada lado. */
  wobble?: number;
  /** Saturação que engrossa o som. */
  drive?: boolean;
  vibrato?: number;
  /** Abaixa a cada bumbo. */
  pumped?: boolean;
}

/** Vozinha sintética: "ua", cantada por dois filtros que imitam a boca. */
interface Mouth {
  type: 'mouth';
  /** Cada ressonância da boca, do começo ao fim da sílaba. */
  formants: [from: number, to: number, volume: number][];
  echo: number;
}

type Voice = Pluck | Sustain | Noise | Boom | Electronic | Mouth;

const VOICES: Record<Instrument, Voice> = {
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
  piano: {
    type: 'pluck',
    wave: 'triangle',
    partials: [
      [1, 0.85, 1.1],
      [2, 0.35, 0.6],
      [4.02, 0.1, 0.2],
    ],
    echo: 0.18,
  },
  epiano: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 0.9, 1.4],
      [2, 0.14, 0.7],
      [7, 0.07, 0.12],
    ],
    echo: 0.3,
  },
  harpsichord: {
    type: 'pluck',
    wave: 'sawtooth',
    partials: [
      [1, 0.6, 0.6],
      [2, 0.35, 0.35],
    ],
    echo: 0.2,
  },
  banjo: {
    type: 'pluck',
    wave: 'sawtooth',
    partials: [
      [1, 0.5, 0.26],
      [3, 0.2, 0.09],
    ],
    echo: 0.1,
  },
  steelDrum: {
    type: 'pluck',
    wave: 'sine',
    partials: [
      [1, 0.9, 0.7],
      [2.01, 0.45, 0.45],
      [3.02, 0.16, 0.2],
    ],
    echo: 0.3,
  },
  clarinet: {
    type: 'electronic',
    waves: [['square', 200, 0.8]],
    attack: 0.03,
    release: 0.09,
    open: 1100,
    cutoff: 1700,
    sweep: 0.2,
    resonance: 0.5,
    echo: 0.28,
    vibrato: 4,
  },
  organ: {
    type: 'electronic',
    waves: [
      ['sine', 100, 0.3],
      ['sine', 200, 0.55],
      ['sine', 400, 0.35],
      ['sine', 600, 0.2],
    ],
    attack: 0.012,
    release: 0.06,
    open: 4500,
    cutoff: 4500,
    sweep: 0,
    resonance: 0,
    echo: 0.2,
    vibrato: 3,
  },
  chip: {
    type: 'electronic',
    waves: [['square', 200, 0.8]],
    attack: 0.004,
    release: 0.03,
    open: 4800,
    cutoff: 4800,
    sweep: 0,
    resonance: 0,
    echo: 0.18,
    vibrato: 3,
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
  strings: {
    type: 'electronic',
    waves: [
      ['sawtooth', 200, 0.5],
      ['sawtooth', 201, 0.4],
      ['sawtooth', 199, 0.4],
    ],
    attack: 0.05,
    release: 0.2,
    open: 1500,
    cutoff: 2300,
    sweep: 0.25,
    resonance: 0.5,
    echo: 0.35,
    vibrato: 6,
  },
  brass: {
    type: 'electronic',
    waves: [
      ['sawtooth', 200, 0.7],
      ['sawtooth', 201, 0.4],
      ['square', 200, 0.15],
    ],
    attack: 0.02,
    release: 0.08,
    open: 3600,
    cutoff: 1500,
    sweep: 0.12,
    resonance: 1,
    echo: 0.2,
    vibrato: 4,
  },
  guitar: {
    type: 'electronic',
    waves: [
      ['sawtooth', 200, 0.6],
      ['square', 199, 0.35],
    ],
    attack: 0.003,
    release: 0.05,
    open: 2600,
    cutoff: 900,
    sweep: 0.12,
    resonance: 1,
    echo: 0.08,
    drive: true,
  },
  shaker: { type: 'noise', frequency: 6500, attack: 0.02, decay: 0.07 },
  clap: { type: 'noise', frequency: 1500, attack: 0.004, decay: 0.09 },
  snap: { type: 'noise', frequency: 2300, attack: 0.002, decay: 0.06, echo: 0.25 },
  snare: {
    type: 'noise',
    frequency: 2400,
    attack: 0.002,
    decay: 0.15,
    body: [1, 1.1],
    echo: 0.1,
  },
  hat: { type: 'noise', filter: 'highpass', frequency: 7500, attack: 0.002, decay: 0.045 },
  openHat: { type: 'noise', filter: 'highpass', frequency: 6500, attack: 0.004, decay: 0.16 },
  crash: {
    type: 'noise',
    filter: 'highpass',
    frequency: 4200,
    attack: 0.006,
    decay: 1.5,
    echo: 0.2,
  },
  riser: { type: 'noise', frequency: 350, attack: 0, decay: 0.05, rise: 3600, echo: 0.2 },
  kick: { type: 'boom', from: 1.7, to: 0.48, fall: 0.07, decay: 0.3 },
  impact: { type: 'boom', from: 1.2, to: 0.36, fall: 0.3, decay: 1.1 },
  sub: {
    type: 'electronic',
    waves: [
      ['sine', 100, 0.8],
      ['sine', 200, 0.35],
    ],
    attack: 0.012,
    release: 0.05,
    open: 400,
    cutoff: 400,
    sweep: 0,
    resonance: 0,
    echo: 0,
    pumped: true,
  },
  synthBass: {
    type: 'electronic',
    waves: [
      ['sawtooth', 199, 0.5],
      ['square', 101, 0.4],
    ],
    attack: 0.006,
    release: 0.05,
    open: 1700,
    cutoff: 380,
    sweep: 0.12,
    resonance: 4,
    echo: 0,
  },
  wobble: {
    type: 'electronic',
    waves: [
      ['sawtooth', 199, 0.45],
      ['sawtooth', 201, 0.45],
      ['square', 100, 0.35],
    ],
    attack: 0.008,
    release: 0.05,
    open: 620,
    cutoff: 620,
    sweep: 0,
    resonance: 6,
    echo: 0,
    wobble: 1700,
    drive: true,
    pumped: true,
  },
  growl: {
    type: 'electronic',
    waves: [
      ['square', 199, 0.4],
      ['sawtooth', 301, 0.25],
      ['sawtooth', 100, 0.45],
    ],
    attack: 0.008,
    release: 0.05,
    open: 800,
    cutoff: 800,
    sweep: 0,
    resonance: 9,
    echo: 0.05,
    wobble: 1500,
    drive: true,
    pumped: true,
  },
  supersaw: {
    type: 'electronic',
    waves: [
      ['sawtooth', 200, 0.6],
      ['sawtooth', 199, 0.5],
      ['sawtooth', 202, 0.5],
      ['sawtooth', 401, 0.2],
    ],
    attack: 0.012,
    release: 0.12,
    open: 3400,
    cutoff: 2100,
    sweep: 0.3,
    resonance: 0.7,
    echo: 0.25,
    pumped: true,
  },
  synthPluck: {
    type: 'electronic',
    waves: [
      ['sawtooth', 199, 0.6],
      ['square', 201, 0.3],
    ],
    attack: 0.004,
    release: 0.12,
    open: 3000,
    cutoff: 420,
    sweep: 0.14,
    resonance: 2,
    echo: 0.35,
  },
  squareLead: {
    type: 'electronic',
    waves: [
      ['square', 199, 0.6],
      ['square', 201, 0.5],
    ],
    attack: 0.012,
    release: 0.09,
    open: 3200,
    cutoff: 2000,
    sweep: 0.2,
    resonance: 1,
    echo: 0.35,
    vibrato: 4,
  },
  vox: {
    type: 'mouth',
    formants: [
      [380, 850, 1],
      [850, 1350, 0.6],
      [2400, 2700, 0.18],
    ],
    echo: 0.35,
  },
};

/** Nota em que as ondas prontas são gravadas. */
const WAVE_NOTE = 200;
const WAVE_RATE = 22050;
/** Acima disto o filtro cortaria de qualquer jeito. */
const WAVE_LIMIT = 5000;

/** Um segundo de onda, que emenda sem estalo porque toda frequência é inteira. */
function drawWaves(waves: Electronic['waves']): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(WAVE_RATE);
  for (const [wave, frequency, volume] of waves) {
    const harmonics = wave === 'sine' ? 1 : Math.floor(WAVE_LIMIT / frequency);
    for (let harmonic = 1; harmonic <= harmonics; harmonic += wave === 'square' ? 2 : 1) {
      const scale = wave === 'sine' ? 1 : wave === 'square' ? 4 / Math.PI : 2 / Math.PI;
      const level = (volume * scale) / harmonic;
      // Seno por recorrência: sem chamar Math.sin a cada amostra.
      const step = (2 * Math.PI * frequency * harmonic) / WAVE_RATE;
      const twice = 2 * Math.cos(step);
      let before = -Math.sin(step),
        now = 0;
      for (let index = 0; index < WAVE_RATE; index++) {
        samples[index] += now * level;
        [before, now] = [now, twice * now - before];
      }
    }
  }
  return samples;
}

/** Curva da saturação: arredonda os picos, sem aspereza. */
const DRIVE = Float32Array.from({ length: 257 }, (_, index) => Math.tanh((index / 128 - 1) * 2.2));

/** Instrumentos sintetizados na hora: nenhum arquivo de áudio para baixar. */
export class Synth {
  readonly output: GainNode;
  private readonly echo: DelayNode;
  private readonly noise: AudioBuffer;
  /** Por aqui passa o que abaixa a cada bumbo. */
  private readonly pump: GainNode;
  /** Ondas somadas uma vez só: cada nota custa um som, e não um por oscilador. */
  private readonly waves = new Map<Electronic, AudioBuffer>();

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

    this.pump = context.createGain();
    this.pump.connect(this.output);

    const length = Math.ceil(context.sampleRate * 2);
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
        this.shake(note, voice, at, seconds);
        break;
      case 'boom':
        this.boom(note, voice, at);
        break;
      case 'electronic':
        this.electronic(note, voice, at, seconds);
        break;
      case 'mouth':
        this.sing(note, voice, at, seconds);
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

  private shake(note: Note, voice: Noise, at: number, seconds: number): void {
    const { context } = this;
    const hold = voice.rise ? seconds : voice.attack;
    const end = at + hold + voice.decay;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = voice.filter ?? 'bandpass';
    filter.frequency.setValueAtTime(voice.frequency, at);
    if (voice.rise) filter.frequency.exponentialRampToValueAtTime(voice.rise, at + seconds);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(note.volume, at + hold);
    // Pratos somem como sinos; o resto é curto demais para fazer diferença.
    if (voice.decay > 0.1) envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    else envelope.gain.linearRampToValueAtTime(0, end);
    source.connect(filter).connect(envelope);
    this.route(envelope, voice.echo ?? 0);
    source.start(at, Math.random());
    source.stop(end);

    if (!voice.body) return;
    const [multiple, level] = voice.body;
    const tone = context.createOscillator();
    const thump = context.createGain();
    tone.frequency.setValueAtTime(note.frequency * multiple * 1.3, at);
    tone.frequency.exponentialRampToValueAtTime(note.frequency * multiple * 0.8, at + 0.08);
    thump.gain.setValueAtTime(note.volume * level, at);
    thump.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
    tone.connect(thump).connect(this.output);
    tone.start(at);
    tone.stop(at + 0.13);
  }

  private boom(note: Note, voice: Boom, at: number): void {
    const { context } = this;
    const oscillator = context.createOscillator();
    oscillator.frequency.setValueAtTime(note.frequency * voice.from, at);
    oscillator.frequency.exponentialRampToValueAtTime(note.frequency * voice.to, at + voice.fall);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(note.volume, at + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + voice.decay);
    oscillator.connect(envelope).connect(this.output);
    oscillator.start(at);
    oscillator.stop(at + voice.decay);

    // O resto dá lugar ao bumbo e volta: é o que faz a música respirar.
    const { gain } = this.pump;
    gain.setTargetAtTime(0.35, at, 0.008);
    gain.setTargetAtTime(1, at + 0.06, 0.08);
  }

  private electronic(note: Note, voice: Electronic, at: number, seconds: number): void {
    const { context } = this;
    const end = at + seconds;
    const stop = end + voice.release;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(note.volume, at + voice.attack);
    envelope.gain.setValueAtTime(note.volume, Math.max(end, at + voice.attack));
    envelope.gain.linearRampToValueAtTime(0, stop);

    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = voice.resonance;
    filter.frequency.setValueAtTime(voice.open, at);
    if (voice.sweep) filter.frequency.setTargetAtTime(voice.cutoff, at, voice.sweep);

    const source = context.createBufferSource();
    source.buffer = this.wavesOf(voice);
    source.loop = true;
    source.playbackRate.value = note.frequency / WAVE_NOTE;
    source.connect(filter);

    if (voice.wobble && note.wobble) {
      // Começa fechado e abre: cada nota diz "uáu".
      const wave = context.createOscillator();
      const depth = context.createGain();
      wave.frequency.value = (note.wobble * note.beats) / seconds;
      depth.gain.value = voice.wobble;
      const quarter = 0.25 / wave.frequency.value;
      filter.detune.setValueAtTime(-voice.wobble, at);
      filter.detune.linearRampToValueAtTime(0, at + quarter);
      wave.connect(depth).connect(filter.detune);
      wave.start(at + quarter);
      wave.stop(stop);
    }
    if (voice.vibrato && seconds > 0.3) {
      const vibrato = context.createOscillator();
      const depth = context.createGain();
      vibrato.frequency.value = 5.5;
      depth.gain.value = voice.vibrato / WAVE_NOTE;
      vibrato.connect(depth).connect(source.playbackRate);
      vibrato.start(at + 0.2);
      vibrato.stop(stop);
    }

    if (voice.drive) {
      const shaper = context.createWaveShaper();
      shaper.curve = DRIVE;
      filter.connect(shaper).connect(envelope);
    } else {
      filter.connect(envelope);
    }
    this.route(envelope, voice.echo, voice.pumped ? this.pump : this.output);
    // Cada nota começa num ponto da onda, para acordes não soarem como um bloco só.
    source.start(at, Math.random());
    source.stop(stop);
  }

  private wavesOf(voice: Electronic): AudioBuffer {
    let buffer = this.waves.get(voice);
    if (!buffer) {
      buffer = this.context.createBuffer(1, WAVE_RATE, WAVE_RATE);
      buffer.copyToChannel(drawWaves(voice.waves), 0);
      this.waves.set(voice, buffer);
    }
    return buffer;
  }

  private sing(note: Note, voice: Mouth, at: number, seconds: number): void {
    const { context } = this;
    const end = at + seconds * 0.9;
    const stop = end + 0.09;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(note.volume, at + 0.025);
    envelope.gain.setValueAtTime(note.volume, Math.max(end, at + 0.025));
    envelope.gain.linearRampToValueAtTime(0, stop);

    const throat = context.createOscillator();
    throat.type = 'sawtooth';
    // Chega na nota de baixo para cima, como quem canta.
    throat.frequency.setValueAtTime(note.frequency * 0.94, at);
    throat.frequency.exponentialRampToValueAtTime(note.frequency, at + 0.05);
    const opening = at + Math.min(0.16, seconds * 0.5);
    for (const [from, to, level] of voice.formants) {
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 5;
      filter.frequency.setValueAtTime(from, at);
      filter.frequency.exponentialRampToValueAtTime(to, opening);
      const mix = context.createGain();
      mix.gain.value = level * 1.6;
      throat.connect(filter).connect(mix).connect(envelope);
    }
    this.route(envelope, voice.echo);
    throat.start(at);
    throat.stop(stop);
  }

  private route(node: AudioNode, echo: number, target: AudioNode = this.output): void {
    node.connect(target);
    if (!echo) return;
    const send = this.context.createGain();
    send.gain.value = echo;
    node.connect(send).connect(this.echo);
  }
}
