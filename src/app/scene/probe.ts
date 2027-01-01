/**
 * Medição do show: tempo entre quadros, tempo de conta na página e tempo da placa de vídeo, no
 * total e por etapa do quadro. Abre com `?medir=<segundos>` no endereço; com `&semente=<número>`,
 * o show vira um roteiro fixo (`trial.ts`), igual em todas as rodadas.
 */

const TIME_ELAPSED = 0x88bf;
const GPU_DISJOINT = 0x8fbb;
/** Medidas da placa esperando resposta ao mesmo tempo: ela responde alguns quadros depois. */
const QUERIES = 512;
/** O show nunca passa muito de 240 quadros por segundo. */
const MOST_FRAMES_PER_SECOND = 480;

/** Etapas de um quadro, na ordem em que acontecem. */
export const PASSES = [
  'shadow',
  'reflection',
  'scene',
  'resolve',
  'bloom',
  'rays',
  'film',
] as const;
export type Pass = (typeof PASSES)[number];

export interface Spread {
  average: number;
  median: number;
  p99: number;
  max: number;
}

/** Uma etapa na placa de vídeo: o tempo dela nos quadros em que rodou. */
export interface PassSpread extends Spread {
  /** Em quantos quadros ela rodou. */
  frames: number;
  /** Média por quadro da rodada, contando os quadros em que não rodou. */
  share: number;
}

export interface ProbeReport {
  seconds: number;
  frames: number;
  framesPerSecond: number;
  /** Milissegundos entre um quadro e o seguinte. */
  frame: Spread;
  /** Milissegundos de conta na página, por quadro. */
  script: Spread;
  /** Milissegundos da placa de vídeo por quadro; falta onde o navegador não deixa medir. */
  gpu?: Spread & { frames: number };
  /** O mesmo, por etapa. */
  passes?: Partial<Record<Pass, PassSpread>>;
  /** Quadros que demoraram mais que 16,7 ms para chegar. */
  late: number;
  drawCalls: number;
  triangles: number;
  /** Poses do desenho em 2D feitas durante a medição: cada uma é um desenho inteiro a mais. */
  poses: number;
  width: number;
  height: number;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

function spreadOf(values: Float32Array, count: number): Spread {
  const sorted = values.slice(0, count).sort();
  let sum = 0;
  for (let index = 0; index < count; index++) sum += sorted[index];
  const at = (share: number) => sorted[Math.min(count - 1, Math.floor(count * share))] ?? 0;
  return {
    average: round(sum / Math.max(1, count)),
    median: round(at(0.5)),
    p99: round(at(0.99)),
    max: round(sorted[count - 1] ?? 0),
  };
}

/** Quadro que perdeu a vez em uma tela de 60 quadros por segundo, com folga para o relógio. */
const LATE_MILLISECONDS = 1000 / 60 + 0.5;

/** Tudo é reservado antes: medir não cria memória durante a rodada. */
export class FrameProbe {
  private readonly room: number;
  private readonly intervals: Float32Array;
  private readonly scripts: Float32Array;
  /** Tempo de cada etapa em cada quadro: uma fila de quadros por etapa. */
  private readonly passes: Float32Array;
  /** Medidas da placa que ainda não voltaram, por quadro; 255 é quadro sem medida boa. */
  private readonly waiting: Uint8Array;
  private readonly calls: Uint32Array;
  private readonly triangles: Uint32Array;
  private readonly poses: Uint8Array;
  private count = 0;
  private last = 0;
  private since = 0;
  private readonly timer: unknown;
  private readonly queries: WebGLQuery[] = [];
  /** Quadro e etapa de cada medida em andamento; -1 é livre. */
  private readonly askedFrame = new Int32Array(QUERIES).fill(-1);
  private readonly askedPass = new Uint8Array(QUERIES);
  /** Medida aberta agora, ou -1. */
  private open = -1;
  private drawing = false;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    seconds: number,
  ) {
    this.room = Math.ceil(seconds * MOST_FRAMES_PER_SECOND);
    this.intervals = new Float32Array(this.room);
    this.scripts = new Float32Array(this.room);
    this.passes = new Float32Array(this.room * PASSES.length);
    this.waiting = new Uint8Array(this.room);
    this.calls = new Uint32Array(this.room);
    this.triangles = new Uint32Array(this.room);
    this.poses = new Uint8Array(this.room);
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (this.timer)
      for (let index = 0; index < QUERIES; index++) this.queries.push(gl.createQuery());
  }

  /** Quadros já medidos. */
  get frames(): number {
    return this.count;
  }

  /** Esquece o quadro anterior: o próximo intervalo não conta, como depois de uma pausa. */
  pause(): void {
    this.last = 0;
  }

  /** Antes de desenhar o quadro. `now` é o tempo que o navegador deu ao quadro. */
  begin(now: number): void {
    if (this.count >= this.room) return;
    // O primeiro quadro depois de uma pausa não tem intervalo: fica fora das contas dele.
    this.intervals[this.count] = this.last ? now - this.last : NaN;
    this.last = now;
    this.drawing = true;
    this.since = performance.now();
  }

  /** Começa uma etapa do quadro: a anterior acaba aqui. */
  readonly enter = (pass: Pass): void => {
    if (!this.drawing || !this.timer) return;
    const { gl, askedFrame } = this;
    this.close();
    for (let index = 0; index < QUERIES; index++) {
      if (askedFrame[index] >= 0) continue;
      gl.beginQuery(TIME_ELAPSED, this.queries[index]);
      askedFrame[index] = this.count;
      this.askedPass[index] = PASSES.indexOf(pass);
      this.waiting[this.count]++;
      this.open = index;
      return;
    }
    // Sem medida livre, o quadro ficaria com uma etapa a menos: não conta.
    this.waiting[this.count] = 255;
  };

  private close(): void {
    if (this.open < 0) return;
    this.gl.endQuery(TIME_ELAPSED);
    this.open = -1;
  }

  /** Depois de desenhar. */
  end(calls: number, triangles: number, poses = 0): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.close();
    this.scripts[this.count] = performance.now() - this.since;
    this.calls[this.count] = calls;
    this.triangles[this.count] = triangles;
    this.poses[this.count] = poses;
    this.count++;
    if (this.timer) this.collect();
  }

  private collect(): void {
    const { gl, askedFrame, waiting } = this;
    const broken = gl.getParameter(GPU_DISJOINT) as boolean;
    for (let index = 0; index < QUERIES; index++) {
      const frame = askedFrame[index];
      if (frame < 0 || index === this.open) continue;
      const query = this.queries[index];
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) continue;
      const nanoseconds = gl.getQueryParameter(query, gl.QUERY_RESULT) as number;
      askedFrame[index] = -1;
      if (broken) waiting[frame] = 255;
      if (waiting[frame] === 255) continue;
      this.passes[this.askedPass[index] * this.room + frame] += nanoseconds / 1e6;
      waiting[frame]--;
    }
  }

  /** As últimas respostas da placa demoram alguns quadros: quem chama espera por elas. */
  get settled(): boolean {
    if (this.timer) this.collect();
    for (let index = 0; index < QUERIES; index++) if (this.askedFrame[index] >= 0) return false;
    return true;
  }

  /** Resumo dos quadros de `from` até antes de `to`. */
  report(from = 0, to = this.count): ProbeReport {
    const { gl, room } = this;
    const count = Math.max(0, Math.min(to, this.count) - from);
    const picked = new Float32Array(count);
    let timed = 0;
    let elapsed = 0;
    let late = 0;
    let calls = 0;
    let triangles = 0;
    let poses = 0;
    for (let index = 0; index < count; index++) {
      calls += this.calls[from + index];
      triangles += this.triangles[from + index];
      poses += this.poses[from + index];
      const interval = this.intervals[from + index];
      if (Number.isNaN(interval)) continue;
      picked[timed++] = interval;
      elapsed += interval;
      if (interval > LATE_MILLISECONDS) late++;
    }
    const report: ProbeReport = {
      seconds: Math.round(elapsed / 10) / 100,
      frames: count,
      framesPerSecond: Math.round((timed / Math.max(1, elapsed)) * 10000) / 10,
      frame: spreadOf(picked, timed),
      script: spreadOf(this.scripts.subarray(from, from + count), count),
      late,
      drawCalls: Math.round(calls / Math.max(1, count)),
      triangles: Math.round(triangles / Math.max(1, count)),
      poses,
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
    };
    if (!this.timer) return report;

    let measured = 0;
    for (let index = 0; index < count; index++) {
      if (this.waiting[from + index] !== 0) continue;
      let total = 0;
      for (let pass = 0; pass < PASSES.length; pass++)
        total += this.passes[pass * room + from + index];
      picked[measured++] = total;
    }
    if (!measured) return report;
    report.gpu = { ...spreadOf(picked, measured), frames: measured };
    report.passes = {};
    PASSES.forEach((pass, at) => {
      let ran = 0;
      let sum = 0;
      for (let index = 0; index < count; index++) {
        if (this.waiting[from + index] !== 0) continue;
        const time = this.passes[at * room + from + index];
        if (time <= 0) continue;
        picked[ran++] = time;
        sum += time;
      }
      if (ran)
        report.passes![pass] = {
          ...spreadOf(picked, ran),
          frames: ran,
          share: round(sum / measured),
        };
    });
    return report;
  }

  /** Cada quadro, para olhar um por um: intervalo, página, placa e triângulos desenhados. */
  series(
    from = 0,
    to = this.count,
  ): { frame: number[]; script: number[]; gpu: number[]; triangles: number[] } {
    const frame: number[] = [];
    const script: number[] = [];
    const gpu: number[] = [];
    const triangles: number[] = [];
    for (let index = from; index < Math.min(to, this.count); index++) {
      frame.push(round(this.intervals[index]));
      script.push(round(this.scripts[index]));
      let total = 0;
      for (let pass = 0; pass < PASSES.length; pass++)
        total += this.passes[pass * this.room + index];
      gpu.push(this.waiting[index] === 0 ? round(total) : -1);
      triangles.push(this.triangles[index]);
    }
    return { frame, script, gpu, triangles };
  }

  dispose(): void {
    this.close();
    for (const query of this.queries) this.gl.deleteQuery(query);
    this.queries.length = 0;
  }
}
