import { Matrix4, Vector2, Vector3, clamp } from './math';

type Point = Vector2 | Vector3;

const ARC_LENGTH_DIVISIONS = 200;

/** Linha no espaço, percorrida de 0 a 1. */
export abstract class Curve<P extends Point> {
  private lengths?: number[];

  /** Ponto no parâmetro `t`, que não anda a passo constante. */
  abstract getPoint(t: number): P;

  /** Ponto na fração `u` do comprimento. */
  getPointAt(u: number): P {
    return this.getPoint(this.getUtoTmapping(u));
  }

  getPoints(divisions = 5): P[] {
    return Array.from({ length: divisions + 1 }, (_, index) => this.getPoint(index / divisions));
  }

  getLength(): number {
    const lengths = this.getLengths();
    return lengths[lengths.length - 1];
  }

  /** Comprimento acumulado em passos iguais de `t`. */
  getLengths(): number[] {
    if (this.lengths) return this.lengths;
    const lengths = [0];
    let last = this.getPoint(0);
    let sum = 0;
    for (let step = 1; step <= ARC_LENGTH_DIVISIONS; step++) {
      const point = this.getPoint(step / ARC_LENGTH_DIVISIONS);
      sum += (point as Vector3).distanceTo(last as Vector3);
      lengths.push(sum);
      last = point;
    }
    return (this.lengths = lengths);
  }

  getUtoTmapping(u: number): number {
    const lengths = this.getLengths();
    const last = lengths.length - 1;
    const target = u * lengths[last];
    let low = 0,
      high = last;
    while (low <= high) {
      const middle = Math.floor(low + (high - low) / 2);
      const gap = lengths[middle] - target;
      if (gap < 0) low = middle + 1;
      else if (gap > 0) high = middle - 1;
      else return middle / last;
    }
    const index = high;
    const span = lengths[index + 1] - lengths[index];
    return (index + (target - lengths[index]) / span) / last;
  }

  /** Direção da linha, unitária. */
  getTangent(t: number): P {
    const delta = 1e-4;
    const from = this.getPoint(Math.max(0, t - delta));
    const to = this.getPoint(Math.min(1, t + delta));
    return (to as Vector3).sub(from as Vector3).normalize() as P;
  }

  getTangentAt(u: number): P {
    return this.getTangent(this.getUtoTmapping(u));
  }
}

/** Trilhos de um tubo: direção, e dois eixos de lado que giram o mínimo de um ponto ao outro. */
export function framesOf(
  curve: Curve<Vector3>,
  segments: number,
): { tangents: Vector3[]; normals: Vector3[]; binormals: Vector3[] } {
  const tangents = Array.from({ length: segments + 1 }, (_, index) =>
    curve.getTangentAt(index / segments),
  );
  // Começa pelo eixo em que a linha menos anda.
  const [first] = tangents;
  const x = Math.abs(first.x),
    y = Math.abs(first.y),
    z = Math.abs(first.z);
  const axis = new Vector3();
  let least = Number.MAX_VALUE;
  if (x <= least) {
    least = x;
    axis.set(1, 0, 0);
  }
  if (y <= least) {
    least = y;
    axis.set(0, 1, 0);
  }
  if (z <= least) axis.set(0, 0, 1);
  const side = new Vector3().crossVectors(first, axis).normalize();
  const normals = [new Vector3().crossVectors(first, side)];
  const binormals = [new Vector3().crossVectors(first, normals[0])];
  const turn = new Matrix4();
  for (let index = 1; index <= segments; index++) {
    const normal = normals[index - 1].clone();
    side.crossVectors(tangents[index - 1], tangents[index]);
    if (side.length() > Number.EPSILON) {
      side.normalize();
      const angle = Math.acos(clamp(tangents[index - 1].dot(tangents[index]), -1, 1));
      normal.applyMatrix4(turn.makeRotationAxis(side, angle));
    }
    normals.push(normal);
    binormals.push(new Vector3().crossVectors(tangents[index], normal));
  }
  return { tangents, normals, binormals };
}

/** Um trecho de curva suave entre `b` e `c`, com velocidades dadas nas pontas. */
const cubic = (from: number, to: number, startSpeed: number, endSpeed: number, t: number) =>
  from +
  startSpeed * t +
  (-3 * from + 3 * to - 2 * startSpeed - endSpeed) * t * t +
  (2 * from - 2 * to + startSpeed + endSpeed) * t * t * t;

/** Curva suave que passa por todos os pontos, sem laços nem pontas (centrípeta). */
export class CatmullRomCurve3 extends Curve<Vector3> {
  constructor(
    readonly points: Vector3[],
    /** O fim emenda no começo. */
    readonly closed = false,
  ) {
    super();
  }

  getPoint(t: number): Vector3 {
    const { points, closed } = this;
    const count = points.length;
    const at = (count - (closed ? 0 : 1)) * t;
    let index = Math.floor(at);
    let weight = at - index;
    if (closed) {
      if (index <= 0) index += (Math.floor(Math.abs(index) / count) + 1) * count;
    } else if (weight === 0 && index === count - 1) {
      index = count - 2;
      weight = 1;
    }
    // Antes do começo e depois do fim, um ponto inventado na mesma direção.
    const before =
      closed || index > 0
        ? points[(index - 1) % count]
        : points[0].clone().sub(points[1]).add(points[0]);
    const from = points[index % count],
      to = points[(index + 1) % count];
    const after =
      closed || index + 2 < count
        ? points[(index + 2) % count]
        : points[count - 1]
            .clone()
            .sub(points[count - 2])
            .add(points[count - 1]);
    let before_ = Math.pow(before.distanceToSquared(from), 0.25);
    let span = Math.pow(from.distanceToSquared(to), 0.25);
    let after_ = Math.pow(to.distanceToSquared(after), 0.25);
    if (span < 1e-4) span = 1;
    if (before_ < 1e-4) before_ = span;
    if (after_ < 1e-4) after_ = span;
    const axis = (a: number, b: number, c: number, d: number) => {
      const start = ((b - a) / before_ - (c - a) / (before_ + span) + (c - b) / span) * span;
      const end = ((c - b) / span - (d - b) / (span + after_) + (d - c) / after_) * span;
      return cubic(b, c, start, end, weight);
    };
    return new Vector3(
      axis(before.x, from.x, to.x, after.x),
      axis(before.y, from.y, to.y, after.y),
      axis(before.z, from.z, to.z, after.z),
    );
  }
}

/** Curva suave pelos pontos, no plano. */
export class SplineCurve extends Curve<Vector2> {
  constructor(readonly points: Vector2[]) {
    super();
  }

  getPoint(t: number): Vector2 {
    const { points } = this;
    const last = points.length - 1;
    const at = last * t;
    const index = Math.floor(at);
    const weight = at - index;
    const before = points[index === 0 ? index : index - 1];
    const from = points[index];
    const to = points[index > last - 1 ? last : index + 1];
    const after = points[index > last - 2 ? last : index + 2];
    const axis = (a: number, b: number, c: number, d: number) =>
      cubic(b, c, (c - a) * 0.5, (d - b) * 0.5, weight);
    return new Vector2(
      axis(before.x, from.x, to.x, after.x),
      axis(before.y, from.y, to.y, after.y),
    );
  }
}

class LineCurve extends Curve<Vector2> {
  constructor(
    readonly from: Vector2,
    readonly to: Vector2,
  ) {
    super();
  }

  getPoint(t: number): Vector2 {
    return t === 1 ? this.to.clone() : this.from.clone().lerp(this.to, t);
  }
}

class EllipseCurve extends Curve<Vector2> {
  constructor(
    private readonly x: number,
    private readonly y: number,
    private readonly radiusX: number,
    private readonly radiusY: number,
    private readonly start: number,
    private readonly end: number,
    private readonly clockwise: boolean,
    private readonly rotation: number,
  ) {
    super();
  }

  getPoint(t: number): Vector2 {
    const turn = Math.PI * 2;
    let delta = this.end - this.start;
    const same = Math.abs(delta) < Number.EPSILON;
    while (delta < 0) delta += turn;
    while (delta > turn) delta -= turn;
    if (delta < Number.EPSILON) delta = same ? 0 : turn;
    if (this.clockwise && !same) delta = delta === turn ? -turn : delta - turn;
    const angle = this.start + t * delta;
    let x = this.x + this.radiusX * Math.cos(angle);
    let y = this.y + this.radiusY * Math.sin(angle);
    if (this.rotation) {
      const cos = Math.cos(this.rotation),
        sin = Math.sin(this.rotation);
      const dx = x - this.x,
        dy = y - this.y;
      x = dx * cos - dy * sin + this.x;
      y = dx * sin + dy * cos + this.y;
    }
    return new Vector2(x, y);
  }
}

class BezierCurve extends Curve<Vector2> {
  /** Três pontos de controle fazem uma curva quadrática; quatro, cúbica. */
  constructor(private readonly controls: Vector2[]) {
    super();
  }

  getPoint(t: number): Vector2 {
    const k = 1 - t;
    const weights =
      this.controls.length === 3
        ? [k * k, 2 * k * t, t * t]
        : [k * k * k, 3 * k * k * t, 3 * k * t * t, t * t * t];
    const point = new Vector2();
    this.controls.forEach((control, index) => point.addScaledVector(control, weights[index]));
    return point;
  }
}

/** Contorno feito de retas, arcos e curvas, como o de uma caneta. */
export class Path {
  readonly curves: Curve<Vector2>[] = [];
  readonly currentPoint = new Vector2();
  autoClose = false;

  /** Com pontos, o contorno já nasce ligando um ao outro por retas. */
  constructor(points?: Vector2[]) {
    if (!points?.length) return;
    this.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length; index++)
      this.lineTo(points[index].x, points[index].y);
  }

  moveTo(x: number, y: number): this {
    this.currentPoint.set(x, y);
    return this;
  }

  lineTo(x: number, y: number): this {
    this.curves.push(new LineCurve(this.currentPoint.clone(), new Vector2(x, y)));
    this.currentPoint.set(x, y);
    return this;
  }

  quadraticCurveTo(cx: number, cy: number, x: number, y: number): this {
    this.curves.push(
      new BezierCurve([this.currentPoint.clone(), new Vector2(cx, cy), new Vector2(x, y)]),
    );
    this.currentPoint.set(x, y);
    return this;
  }

  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): this {
    this.curves.push(
      new BezierCurve([
        this.currentPoint.clone(),
        new Vector2(c1x, c1y),
        new Vector2(c2x, c2y),
        new Vector2(x, y),
      ]),
    );
    this.currentPoint.set(x, y);
    return this;
  }

  /** Arco com o centro medido a partir de onde a caneta está. */
  arc(x: number, y: number, radius: number, start: number, end: number, clockwise = false): this {
    const { x: fromX, y: fromY } = this.currentPoint;
    return this.absarc(x + fromX, y + fromY, radius, start, end, clockwise);
  }

  absarc(
    x: number,
    y: number,
    radius: number,
    start: number,
    end: number,
    clockwise = false,
  ): this {
    return this.absellipse(x, y, radius, radius, start, end, clockwise);
  }

  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    start: number,
    end: number,
    clockwise = false,
    rotation = 0,
  ): this {
    const { x: fromX, y: fromY } = this.currentPoint;
    return this.absellipse(x + fromX, y + fromY, radiusX, radiusY, start, end, clockwise, rotation);
  }

  absellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    start: number,
    end: number,
    clockwise = false,
    rotation = 0,
  ): this {
    const curve = new EllipseCurve(x, y, radiusX, radiusY, start, end, clockwise, rotation);
    if (this.curves.length) {
      // Liga o fim do trecho anterior ao começo do arco.
      const first = curve.getPoint(0);
      if (!first.equals(this.currentPoint)) this.lineTo(first.x, first.y);
    }
    this.curves.push(curve);
    this.currentPoint.copy(curve.getPoint(1));
    return this;
  }

  closePath(): this {
    const first = this.curves[0]?.getPoint(0);
    if (first && !first.equals(this.currentPoint)) this.lineTo(first.x, first.y);
    return this;
  }

  getPoints(divisions = 12): Vector2[] {
    const points: Vector2[] = [];
    for (const curve of this.curves) {
      const resolution =
        curve instanceof EllipseCurve ? divisions * 2 : curve instanceof LineCurve ? 1 : divisions;
      for (const point of curve.getPoints(resolution)) {
        const last = points[points.length - 1];
        if (!last || !last.equals(point)) points.push(point);
      }
    }
    if (this.autoClose && points.length > 1 && !points[points.length - 1].equals(points[0])) {
      points.push(points[0]);
    }
    return points;
  }
}

/** Contorno fechado, que pode ter buracos. */
export class Shape extends Path {
  readonly holes: Path[] = [];

  extractPoints(divisions: number): { shape: Vector2[]; holes: Vector2[][] } {
    return {
      shape: this.getPoints(divisions),
      holes: this.holes.map((hole) => hole.getPoints(divisions)),
    };
  }
}
