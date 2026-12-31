/**
 * Medição do show em uma rodada com roteiro fixo: tempo entre quadros, tempo de conta na página,
 * e tempo da placa de vídeo. Abre com `?medir=<segundos>` no endereço.
 */

const TIME_ELAPSED = 0x88bf;
const GPU_DISJOINT = 0x8fbb;
/** Medidas da placa esperando resposta ao mesmo tempo: ela responde alguns quadros depois. */
const QUERIES = 8;
/** O show nunca passa muito de 240 quadros por segundo. */
const MOST_FRAMES_PER_SECOND = 480;

export interface Spread {
  average: number;
  median: number;
  p99: number;
  max: number;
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
  drawCalls: number;
  triangles: number;
  width: number;
  height: number;
}

function spreadOf(values: Float32Array, count: number): Spread {
  const sorted = values.slice(0, count).sort();
  let sum = 0;
  for (let index = 0; index < count; index++) sum += sorted[index];
  const at = (share: number) => sorted[Math.min(count - 1, Math.floor(count * share))] ?? 0;
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return {
    average: round(sum / Math.max(1, count)),
    median: round(at(0.5)),
    p99: round(at(0.99)),
    max: round(sorted[count - 1] ?? 0),
  };
}

/** Tudo é reservado antes: medir não cria memória durante a rodada. */
export class FrameProbe {
  private readonly intervals: Float32Array;
  private readonly scripts: Float32Array;
  private readonly gpus: Float32Array;
  private count = 0;
  private gpuCount = 0;
  private last = 0;
  private started = 0;
  private since = 0;
  private readonly timer: unknown;
  private readonly queries: WebGLQuery[] = [];
  private readonly busy = new Uint8Array(QUERIES);
  /** Medida aberta neste quadro, ou -1. */
  private open = -1;
  private finished = false;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly seconds: number,
    private readonly onDone: (report: ProbeReport) => void,
  ) {
    const room = Math.ceil(seconds * MOST_FRAMES_PER_SECOND);
    this.intervals = new Float32Array(room);
    this.scripts = new Float32Array(room);
    this.gpus = new Float32Array(room);
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (this.timer)
      for (let index = 0; index < QUERIES; index++) this.queries.push(gl.createQuery());
  }

  /** Antes de desenhar o quadro. `now` é o tempo que o navegador deu ao quadro. */
  begin(now: number): void {
    if (this.finished) return;
    if (this.last) {
      if (this.count < this.intervals.length) this.intervals[this.count] = now - this.last;
    } else this.started = now;
    this.last = now;
    if (this.timer) {
      for (let index = 0; index < QUERIES; index++) {
        if (this.busy[index]) continue;
        this.gl.beginQuery(TIME_ELAPSED, this.queries[index]);
        this.open = index;
        break;
      }
    }
    this.since = performance.now();
  }

  /** Depois de desenhar. */
  end(calls: number, triangles: number): void {
    if (this.finished) return;
    const { gl } = this;
    const spent = performance.now() - this.since;
    if (this.open >= 0) {
      gl.endQuery(TIME_ELAPSED);
      this.busy[this.open] = 1;
      this.open = -1;
    }
    if (this.timer) this.collect();
    if (this.last === this.started) return;
    if (this.count < this.scripts.length) this.scripts[this.count++] = spent;
    if (this.last - this.started >= this.seconds * 1000) this.finish(calls, triangles);
  }

  private collect(): void {
    const { gl } = this;
    const broken = gl.getParameter(GPU_DISJOINT) as boolean;
    for (let index = 0; index < QUERIES; index++) {
      if (!this.busy[index]) continue;
      const query = this.queries[index];
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) continue;
      const nanoseconds = gl.getQueryParameter(query, gl.QUERY_RESULT) as number;
      this.busy[index] = 0;
      if (!broken && this.gpuCount < this.gpus.length)
        this.gpus[this.gpuCount++] = nanoseconds / 1e6;
    }
  }

  private finish(drawCalls: number, triangles: number): void {
    this.finished = true;
    const { gl, count } = this;
    const elapsed = (this.last - this.started) / 1000;
    const report: ProbeReport = {
      seconds: Math.round(elapsed * 100) / 100,
      frames: count,
      framesPerSecond: Math.round((count / elapsed) * 10) / 10,
      frame: spreadOf(this.intervals, count),
      script: spreadOf(this.scripts, count),
      drawCalls,
      triangles: Math.round(triangles),
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
    };
    if (this.gpuCount)
      report.gpu = { ...spreadOf(this.gpus, this.gpuCount), frames: this.gpuCount };
    for (const query of this.queries) gl.deleteQuery(query);
    this.onDone(report);
  }
}
