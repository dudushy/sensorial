/**
 * Matemática do motor: vetores, quaternions, matrizes e cores. As matrizes guardam as colunas em
 * sequência, como o WebGL espera. Os métodos mudam o próprio objeto e o devolvem, para o show
 * não criar lixo a cada quadro.
 */

/** Só o que estes tipos leem de um atributo de malha. */
/** Lista de números de qualquer tipo. */
export type NumberArray = Float32Array | Uint32Array | Uint16Array | Uint8Array | Int8Array;

export interface Components {
  getX(index: number): number;
  getY(index: number): number;
  getZ(index: number): number;
  getW(index: number): number;
}

export const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

export class Vector2 {
  constructor(
    public x = 0,
    public y = 0,
  ) {}

  set(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }

  setScalar(value: number): this {
    return this.set(value, value);
  }

  copy({ x, y }: Vector2): this {
    return this.set(x, y);
  }

  clone(): Vector2 {
    return new Vector2(this.x, this.y);
  }

  add({ x, y }: Vector2): this {
    return this.set(this.x + x, this.y + y);
  }

  sub({ x, y }: Vector2): this {
    return this.set(this.x - x, this.y - y);
  }

  addScaledVector({ x, y }: Vector2, scale: number): this {
    return this.set(this.x + x * scale, this.y + y * scale);
  }

  multiplyScalar(scale: number): this {
    return this.set(this.x * scale, this.y * scale);
  }

  divideScalar(scale: number): this {
    return this.multiplyScalar(1 / scale);
  }

  dot({ x, y }: Vector2): number {
    return this.x * x + this.y * y;
  }

  lengthSq(): number {
    return this.x * this.x + this.y * this.y;
  }

  length(): number {
    return Math.hypot(this.x, this.y);
  }

  normalize(): this {
    return this.divideScalar(this.length() || 1);
  }

  distanceTo({ x, y }: Vector2): number {
    return Math.hypot(this.x - x, this.y - y);
  }

  lerp({ x, y }: Vector2, share: number): this {
    return this.set(this.x + (x - this.x) * share, this.y + (y - this.y) * share);
  }

  equals({ x, y }: Vector2): boolean {
    return x === this.x && y === this.y;
  }

  toArray(target: number[] | NumberArray = [], offset = 0): number[] | NumberArray {
    target[offset] = this.x;
    target[offset + 1] = this.y;
    return target;
  }
}

export class Vector3 {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}

  set(x: number, y: number, z: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }

  setScalar(value: number): this {
    return this.set(value, value, value);
  }

  copy({ x, y, z }: Vector3): this {
    return this.set(x, y, z);
  }

  clone(): Vector3 {
    return new Vector3(this.x, this.y, this.z);
  }

  add({ x, y, z }: Vector3): this {
    return this.set(this.x + x, this.y + y, this.z + z);
  }

  addVectors(a: Vector3, b: Vector3): this {
    return this.set(a.x + b.x, a.y + b.y, a.z + b.z);
  }

  sub({ x, y, z }: Vector3): this {
    return this.set(this.x - x, this.y - y, this.z - z);
  }

  subVectors(a: Vector3, b: Vector3): this {
    return this.set(a.x - b.x, a.y - b.y, a.z - b.z);
  }

  addScalar(value: number): this {
    return this.set(this.x + value, this.y + value, this.z + value);
  }

  addScaledVector({ x, y, z }: Vector3, scale: number): this {
    return this.set(this.x + x * scale, this.y + y * scale, this.z + z * scale);
  }

  multiply({ x, y, z }: Vector3): this {
    return this.set(this.x * x, this.y * y, this.z * z);
  }

  multiplyScalar(scale: number): this {
    return this.set(this.x * scale, this.y * scale, this.z * scale);
  }

  divide({ x, y, z }: Vector3): this {
    return this.set(this.x / x, this.y / y, this.z / z);
  }

  divideScalar(scale: number): this {
    return this.multiplyScalar(1 / scale);
  }

  negate(): this {
    return this.multiplyScalar(-1);
  }

  dot({ x, y, z }: Vector3): number {
    return this.x * x + this.y * y + this.z * z;
  }

  cross(other: Vector3): this {
    return this.crossVectors(this, other);
  }

  crossVectors(a: Vector3, b: Vector3): this {
    return this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  }

  lengthSq(): number {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }

  length(): number {
    return Math.sqrt(this.lengthSq());
  }

  normalize(): this {
    return this.divideScalar(this.length() || 1);
  }

  setLength(length: number): this {
    return this.normalize().multiplyScalar(length);
  }

  clampLength(low: number, high: number): this {
    const length = this.length();
    return this.divideScalar(length || 1).multiplyScalar(clamp(length, low, high));
  }

  distanceTo(other: Vector3): number {
    return Math.sqrt(this.distanceToSquared(other));
  }

  distanceToSquared({ x, y, z }: Vector3): number {
    return (this.x - x) ** 2 + (this.y - y) ** 2 + (this.z - z) ** 2;
  }

  lerp({ x, y, z }: Vector3, share: number): this {
    return this.set(
      this.x + (x - this.x) * share,
      this.y + (y - this.y) * share,
      this.z + (z - this.z) * share,
    );
  }

  lerpVectors(a: Vector3, b: Vector3, share: number): this {
    return this.copy(a).lerp(b, share);
  }

  min({ x, y, z }: Vector3): this {
    return this.set(Math.min(this.x, x), Math.min(this.y, y), Math.min(this.z, z));
  }

  max({ x, y, z }: Vector3): this {
    return this.set(Math.max(this.x, x), Math.max(this.y, y), Math.max(this.z, z));
  }

  /** Espelha em um plano de normal unitária. */
  reflect(normal: Vector3): this {
    return this.addScaledVector(normal, -2 * this.dot(normal));
  }

  equals({ x, y, z }: Vector3): boolean {
    return x === this.x && y === this.y && z === this.z;
  }

  applyQuaternion({ x: qx, y: qy, z: qz, w: qw }: Quaternion): this {
    const { x, y, z } = this;
    const tx = 2 * (qy * z - qz * y);
    const ty = 2 * (qz * x - qx * z);
    const tz = 2 * (qx * y - qy * x);
    return this.set(
      x + qw * tx + qy * tz - qz * ty,
      y + qw * ty + qz * tx - qx * tz,
      z + qw * tz + qx * ty - qy * tx,
    );
  }

  applyEuler(euler: Euler): this {
    return this.applyQuaternion(SCRATCH_QUATERNION.setFromEuler(euler));
  }

  applyAxisAngle(axis: Vector3, angle: number): this {
    return this.applyQuaternion(SCRATCH_QUATERNION.setFromAxisAngle(axis, angle));
  }

  /** Como ponto: com translação e divisão pela perspectiva. */
  applyMatrix4({ elements: e }: Matrix4): this {
    const { x, y, z } = this;
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    return this.set(
      (e[0] * x + e[4] * y + e[8] * z + e[12]) * w,
      (e[1] * x + e[5] * y + e[9] * z + e[13]) * w,
      (e[2] * x + e[6] * y + e[10] * z + e[14]) * w,
    );
  }

  /** Como direção: sem translação, e normalizada. */
  transformDirection({ elements: e }: Matrix4): this {
    const { x, y, z } = this;
    return this.set(
      e[0] * x + e[4] * y + e[8] * z,
      e[1] * x + e[5] * y + e[9] * z,
      e[2] * x + e[6] * y + e[10] * z,
    ).normalize();
  }

  setFromMatrixPosition({ elements: e }: Matrix4): this {
    return this.set(e[12], e[13], e[14]);
  }

  setFromMatrixColumn({ elements: e }: Matrix4, column: number): this {
    return this.set(e[column * 4], e[column * 4 + 1], e[column * 4 + 2]);
  }

  fromBufferAttribute(attribute: Components, index: number): this {
    return this.set(attribute.getX(index), attribute.getY(index), attribute.getZ(index));
  }

  fromArray(source: ArrayLike<number>, offset = 0): this {
    return this.set(source[offset], source[offset + 1], source[offset + 2]);
  }

  toArray<Target extends number[] | NumberArray>(target: Target, offset?: number): Target;
  toArray(): number[];
  toArray(target: number[] | NumberArray = [], offset = 0): number[] | NumberArray {
    target[offset] = this.x;
    target[offset + 1] = this.y;
    target[offset + 2] = this.z;
    return target;
  }
}

export class Vector4 {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
    public w = 1,
  ) {}

  set(x: number, y: number, z: number, w: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    return this;
  }

  copy({ x, y, z, w }: Vector4): this {
    return this.set(x, y, z, w);
  }

  clone(): Vector4 {
    return new Vector4(this.x, this.y, this.z, this.w);
  }

  multiplyScalar(scale: number): this {
    return this.set(this.x * scale, this.y * scale, this.z * scale, this.w * scale);
  }

  toArray(target: number[] | NumberArray = [], offset = 0): number[] | NumberArray {
    target[offset] = this.x;
    target[offset + 1] = this.y;
    target[offset + 2] = this.z;
    target[offset + 3] = this.w;
    return target;
  }
}

export type EulerOrder = 'XYZ' | 'YXZ' | 'ZXY' | 'ZYX' | 'YZX' | 'XZY';

/** Giros em volta dos eixos, em radianos, aplicados na ordem `order`. */
export class Euler {
  /** Avisa quem depende do giro: o objeto da cena atualiza o quaternion dele. */
  onChange?: () => void;

  constructor(
    private ax = 0,
    private ay = 0,
    private az = 0,
    public order: EulerOrder = 'XYZ',
  ) {}

  get x(): number {
    return this.ax;
  }

  set x(value: number) {
    this.ax = value;
    this.onChange?.();
  }

  get y(): number {
    return this.ay;
  }

  set y(value: number) {
    this.ay = value;
    this.onChange?.();
  }

  get z(): number {
    return this.az;
  }

  set z(value: number) {
    this.az = value;
    this.onChange?.();
  }

  set(x: number, y: number, z: number, order: EulerOrder = this.order): this {
    this.ax = x;
    this.ay = y;
    this.az = z;
    this.order = order;
    this.onChange?.();
    return this;
  }

  copy(euler: Euler): this {
    return this.set(euler.x, euler.y, euler.z, euler.order);
  }

  setFromVector3({ x, y, z }: Vector3): this {
    return this.set(x, y, z);
  }

  /** De uma matriz de rotação pura, sem avisar ninguém. */
  setFromRotationMatrix({ elements: e }: Matrix4, silent = false): this {
    // Só a ordem padrão é usada para ler de volta.
    this.ay = Math.asin(clamp(e[8], -1, 1));
    if (Math.abs(e[8]) < 0.9999999) {
      this.ax = Math.atan2(-e[9], e[10]);
      this.az = Math.atan2(-e[4], e[0]);
    } else {
      this.ax = Math.atan2(e[6], e[5]);
      this.az = 0;
    }
    this.order = 'XYZ';
    if (!silent) this.onChange?.();
    return this;
  }
}

/** Sinal de cada termo cruzado, por ordem dos eixos. */
const EULER_SIGNS: Record<EulerOrder, readonly [number, number, number, number]> = {
  XYZ: [1, -1, 1, -1],
  YXZ: [1, -1, -1, 1],
  ZXY: [-1, 1, 1, -1],
  ZYX: [-1, 1, -1, 1],
  YZX: [1, 1, -1, -1],
  XZY: [-1, -1, 1, 1],
};

export class Quaternion {
  onChange?: () => void;

  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
    public w = 1,
  ) {}

  set(x: number, y: number, z: number, w: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    this.onChange?.();
    return this;
  }

  identity(): this {
    return this.set(0, 0, 0, 1);
  }

  copy({ x, y, z, w }: Quaternion): this {
    return this.set(x, y, z, w);
  }

  clone(): Quaternion {
    return new Quaternion(this.x, this.y, this.z, this.w);
  }

  setFromEuler(euler: Euler, silent = false): this {
    const { x, y, z, order } = euler;
    const c1 = Math.cos(x / 2),
      c2 = Math.cos(y / 2),
      c3 = Math.cos(z / 2);
    const s1 = Math.sin(x / 2),
      s2 = Math.sin(y / 2),
      s3 = Math.sin(z / 2);
    const signs = EULER_SIGNS[order];
    const a = signs[0];
    const b = signs[1];
    const c = signs[2];
    const d = signs[3];
    this.x = s1 * c2 * c3 + a * c1 * s2 * s3;
    this.y = c1 * s2 * c3 + b * s1 * c2 * s3;
    this.z = c1 * c2 * s3 + c * s1 * s2 * c3;
    this.w = c1 * c2 * c3 + d * s1 * s2 * s3;
    if (!silent) this.onChange?.();
    return this;
  }

  /** `axis` tem que ser unitário. */
  setFromAxisAngle({ x, y, z }: Vector3, angle: number): this {
    const sine = Math.sin(angle / 2);
    return this.set(x * sine, y * sine, z * sine, Math.cos(angle / 2));
  }

  /** O giro mais curto que leva `from` até `to`, os dois unitários. */
  setFromUnitVectors(from: Vector3, to: Vector3): this {
    const cosine = from.dot(to) + 1;
    if (cosine < 1e-6) {
      // Opostos: qualquer eixo perpendicular serve.
      if (Math.abs(from.x) > Math.abs(from.z)) this.set(-from.y, from.x, 0, 0);
      else this.set(0, -from.z, from.y, 0);
    } else {
      this.set(
        from.y * to.z - from.z * to.y,
        from.z * to.x - from.x * to.z,
        from.x * to.y - from.y * to.x,
        cosine,
      );
    }
    return this.normalize();
  }

  setFromRotationMatrix({ elements: e }: Matrix4): this {
    const m11 = e[0],
      m12 = e[4],
      m13 = e[8];
    const m21 = e[1],
      m22 = e[5],
      m23 = e[9];
    const m31 = e[2],
      m32 = e[6],
      m33 = e[10];
    const trace = m11 + m22 + m33;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1);
      return this.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
    }
    if (m11 > m22 && m11 > m33) {
      const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
      return this.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
    }
    if (m22 > m33) {
      const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
      return this.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
    }
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    return this.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
  }

  length(): number {
    return Math.hypot(this.x, this.y, this.z, this.w);
  }

  normalize(): this {
    const length = this.length();
    if (!length) return this.identity();
    return this.set(this.x / length, this.y / length, this.z / length, this.w / length);
  }

  /** O giro contrário, para quaternions unitários. */
  invert(): this {
    return this.set(-this.x, -this.y, -this.z, this.w);
  }

  conjugate(): this {
    return this.invert();
  }

  dot({ x, y, z, w }: Quaternion): number {
    return this.x * x + this.y * y + this.z * z + this.w * w;
  }

  multiply(other: Quaternion): this {
    return this.multiplyQuaternions(this, other);
  }

  premultiply(other: Quaternion): this {
    return this.multiplyQuaternions(other, this);
  }

  multiplyQuaternions(a: Quaternion, b: Quaternion): this {
    const { x: ax, y: ay, z: az, w: aw } = a;
    const { x: bx, y: by, z: bz, w: bw } = b;
    return this.set(
      ax * bw + aw * bx + ay * bz - az * by,
      ay * bw + aw * by + az * bx - ax * bz,
      az * bw + aw * bz + ax * by - ay * bx,
      aw * bw - ax * bx - ay * by - az * bz,
    );
  }

  slerp(to: Quaternion, share: number): this {
    if (share <= 0) return this;
    if (share >= 1) return this.copy(to);
    let { x, y, z, w } = to;
    let cosine = this.dot(to);
    if (cosine < 0) {
      x = -x;
      y = -y;
      z = -z;
      w = -w;
      cosine = -cosine;
    }
    if (cosine >= 1) return this;
    const sineSquared = 1 - cosine * cosine;
    if (sineSquared <= Number.EPSILON) {
      const keep = 1 - share;
      this.x = keep * this.x + share * x;
      this.y = keep * this.y + share * y;
      this.z = keep * this.z + share * z;
      this.w = keep * this.w + share * w;
      return this.normalize();
    }
    const sine = Math.sqrt(sineSquared);
    const angle = Math.atan2(sine, cosine);
    const keep = Math.sin((1 - share) * angle) / sine;
    const take = Math.sin(share * angle) / sine;
    return this.set(
      this.x * keep + x * take,
      this.y * keep + y * take,
      this.z * keep + z * take,
      this.w * keep + w * take,
    );
  }

  angleTo(other: Quaternion): number {
    return 2 * Math.acos(Math.abs(clamp(this.dot(other), -1, 1)));
  }

  equals({ x, y, z, w }: Quaternion): boolean {
    return x === this.x && y === this.y && z === this.z && w === this.w;
  }
}

const SCRATCH_QUATERNION = new Quaternion();

export class Matrix3 {
  readonly elements = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  /** A matriz que leva normais: inversa transposta do canto 3×3. */
  getNormalMatrix({ elements: e }: Matrix4): this {
    const a = e[0],
      b = e[1],
      c = e[2];
    const d = e[4],
      f = e[5],
      g = e[6];
    const h = e[8],
      i = e[9],
      j = e[10];
    const x = f * j - g * i,
      y = g * h - d * j,
      z = d * i - f * h;
    const scale = 1 / (a * x + b * y + c * z || 1);
    const out = this.elements;
    out[0] = x * scale;
    out[1] = y * scale;
    out[2] = z * scale;
    out[3] = (c * i - b * j) * scale;
    out[4] = (a * j - c * h) * scale;
    out[5] = (b * h - a * i) * scale;
    out[6] = (b * g - c * f) * scale;
    out[7] = (c * d - a * g) * scale;
    out[8] = (a * f - b * d) * scale;
    return this;
  }
}

export class Matrix4 {
  readonly elements = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  identity(): this {
    this.elements.fill(0);
    this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1;
    return this;
  }

  copy(matrix: Matrix4): this {
    this.elements.set(matrix.elements);
    return this;
  }

  clone(): Matrix4 {
    return new Matrix4().copy(this);
  }

  /** Em ordem de leitura: linha por linha. */
  set(
    n11: number,
    n12: number,
    n13: number,
    n14: number,
    n21: number,
    n22: number,
    n23: number,
    n24: number,
    n31: number,
    n32: number,
    n33: number,
    n34: number,
    n41: number,
    n42: number,
    n43: number,
    n44: number,
  ): this {
    const e = this.elements;
    e[0] = n11;
    e[1] = n21;
    e[2] = n31;
    e[3] = n41;
    e[4] = n12;
    e[5] = n22;
    e[6] = n32;
    e[7] = n42;
    e[8] = n13;
    e[9] = n23;
    e[10] = n33;
    e[11] = n43;
    e[12] = n14;
    e[13] = n24;
    e[14] = n34;
    e[15] = n44;
    return this;
  }

  multiply(other: Matrix4): this {
    return this.multiplyMatrices(this, other);
  }

  premultiply(other: Matrix4): this {
    return this.multiplyMatrices(other, this);
  }

  multiplyMatrices({ elements: a }: Matrix4, { elements: b }: Matrix4): this {
    const a11 = a[0];
    const a21 = a[1];
    const a31 = a[2];
    const a41 = a[3];
    const a12 = a[4];
    const a22 = a[5];
    const a32 = a[6];
    const a42 = a[7];
    const a13 = a[8];
    const a23 = a[9];
    const a33 = a[10];
    const a43 = a[11];
    const a14 = a[12];
    const a24 = a[13];
    const a34 = a[14];
    const a44 = a[15];
    const out = this.elements;
    for (let column = 0; column < 4; column++) {
      const b1 = b[column * 4],
        b2 = b[column * 4 + 1],
        b3 = b[column * 4 + 2],
        b4 = b[column * 4 + 3];
      out[column * 4] = a11 * b1 + a12 * b2 + a13 * b3 + a14 * b4;
      out[column * 4 + 1] = a21 * b1 + a22 * b2 + a23 * b3 + a24 * b4;
      out[column * 4 + 2] = a31 * b1 + a32 * b2 + a33 * b3 + a34 * b4;
      out[column * 4 + 3] = a41 * b1 + a42 * b2 + a43 * b3 + a44 * b4;
    }
    return this;
  }

  makeTranslation(x: number, y: number, z: number): this {
    return this.set(1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1);
  }

  makeScale(x: number, y: number, z: number): this {
    return this.set(x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1);
  }

  makeRotationX(angle: number): this {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    return this.set(1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1);
  }

  makeRotationY(angle: number): this {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    return this.set(c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1);
  }

  makeRotationZ(angle: number): this {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    return this.set(c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  }

  makeRotationAxis({ x, y, z }: Vector3, angle: number): this {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const t = 1 - c;
    return this.set(
      t * x * x + c,
      t * x * y - s * z,
      t * x * z + s * y,
      0,
      t * x * y + s * z,
      t * y * y + c,
      t * y * z - s * x,
      0,
      t * x * z - s * y,
      t * y * z + s * x,
      t * z * z + c,
      0,
      0,
      0,
      0,
      1,
    );
  }

  makeRotationFromQuaternion(quaternion: Quaternion): this {
    return this.compose(ORIGIN, quaternion, ONE);
  }

  makeRotationFromEuler(euler: Euler): this {
    return this.makeRotationFromQuaternion(SCRATCH_QUATERNION.setFromEuler(euler));
  }

  /** Posição, giro e escala em uma matriz só. */
  compose(position: Vector3, { x, y, z, w }: Quaternion, scale: Vector3): this {
    const x2 = x + x,
      y2 = y + y,
      z2 = z + z;
    const xx = x * x2,
      xy = x * y2,
      xz = x * z2;
    const yy = y * y2,
      yz = y * z2,
      zz = z * z2;
    const wx = w * x2,
      wy = w * y2,
      wz = w * z2;
    const e = this.elements;
    e[0] = (1 - (yy + zz)) * scale.x;
    e[1] = (xy + wz) * scale.x;
    e[2] = (xz - wy) * scale.x;
    e[3] = 0;
    e[4] = (xy - wz) * scale.y;
    e[5] = (1 - (xx + zz)) * scale.y;
    e[6] = (yz + wx) * scale.y;
    e[7] = 0;
    e[8] = (xz + wy) * scale.z;
    e[9] = (yz - wx) * scale.z;
    e[10] = (1 - (xx + yy)) * scale.z;
    e[11] = 0;
    e[12] = position.x;
    e[13] = position.y;
    e[14] = position.z;
    e[15] = 1;
    return this;
  }

  /** Giro que aponta o eixo z de `eye` para longe de `target`. */
  lookAt(eye: Vector3, target: Vector3, up: Vector3): this {
    const z = LOOK_Z.subVectors(eye, target);
    if (!z.lengthSq()) z.z = 1;
    z.normalize();
    const x = LOOK_X.crossVectors(up, z);
    if (!x.lengthSq()) {
      // Olhando reto para cima ou para baixo.
      if (Math.abs(up.z) === 1) z.x += 1e-4;
      else z.z += 1e-4;
      z.normalize();
      x.crossVectors(up, z);
    }
    x.normalize();
    const y = LOOK_Y.crossVectors(z, x);
    const e = this.elements;
    e[0] = x.x;
    e[1] = x.y;
    e[2] = x.z;
    e[4] = y.x;
    e[5] = y.y;
    e[6] = y.z;
    e[8] = z.x;
    e[9] = z.y;
    e[10] = z.z;
    return this;
  }

  setPosition(at: Vector3 | number, y = 0, z = 0): this {
    const point = typeof at === 'number';
    this.elements[12] = point ? at : at.x;
    this.elements[13] = point ? y : at.y;
    this.elements[14] = point ? z : at.z;
    return this;
  }

  scale({ x, y, z }: Vector3): this {
    const e = this.elements;
    for (let row = 0; row < 4; row++) {
      e[row] *= x;
      e[4 + row] *= y;
      e[8 + row] *= z;
    }
    return this;
  }

  transpose(): this {
    const e = this.elements;
    for (let row = 0; row < 4; row++) {
      for (let column = row + 1; column < 4; column++) {
        const kept = e[column * 4 + row];
        e[column * 4 + row] = e[row * 4 + column];
        e[row * 4 + column] = kept;
      }
    }
    return this;
  }

  determinant(): number {
    const e = this.elements;
    const n11 = e[0];
    const n21 = e[1];
    const n31 = e[2];
    const n41 = e[3];
    const n12 = e[4];
    const n22 = e[5];
    const n32 = e[6];
    const n42 = e[7];
    const n13 = e[8];
    const n23 = e[9];
    const n33 = e[10];
    const n43 = e[11];
    const n14 = e[12];
    const n24 = e[13];
    const n34 = e[14];
    const n44 = e[15];
    return (
      n41 *
        (n14 * n23 * n32 -
          n13 * n24 * n32 -
          n14 * n22 * n33 +
          n12 * n24 * n33 +
          n13 * n22 * n34 -
          n12 * n23 * n34) +
      n42 *
        (n11 * n23 * n34 -
          n11 * n24 * n33 +
          n14 * n21 * n33 -
          n13 * n21 * n34 +
          n13 * n24 * n31 -
          n14 * n23 * n31) +
      n43 *
        (n11 * n24 * n32 -
          n11 * n22 * n34 -
          n14 * n21 * n32 +
          n12 * n21 * n34 +
          n14 * n22 * n31 -
          n12 * n24 * n31) +
      n44 *
        (-n13 * n22 * n31 -
          n11 * n23 * n32 +
          n11 * n22 * n33 +
          n13 * n21 * n32 -
          n12 * n21 * n33 +
          n12 * n23 * n31)
    );
  }

  invert(): this {
    const e = this.elements;
    const n11 = e[0];
    const n21 = e[1];
    const n31 = e[2];
    const n41 = e[3];
    const n12 = e[4];
    const n22 = e[5];
    const n32 = e[6];
    const n42 = e[7];
    const n13 = e[8];
    const n23 = e[9];
    const n33 = e[10];
    const n43 = e[11];
    const n14 = e[12];
    const n24 = e[13];
    const n34 = e[14];
    const n44 = e[15];
    const t11 =
      n23 * n34 * n42 -
      n24 * n33 * n42 +
      n24 * n32 * n43 -
      n22 * n34 * n43 -
      n23 * n32 * n44 +
      n22 * n33 * n44;
    const t12 =
      n14 * n33 * n42 -
      n13 * n34 * n42 -
      n14 * n32 * n43 +
      n12 * n34 * n43 +
      n13 * n32 * n44 -
      n12 * n33 * n44;
    const t13 =
      n13 * n24 * n42 -
      n14 * n23 * n42 +
      n14 * n22 * n43 -
      n12 * n24 * n43 -
      n13 * n22 * n44 +
      n12 * n23 * n44;
    const t14 =
      n14 * n23 * n32 -
      n13 * n24 * n32 -
      n14 * n22 * n33 +
      n12 * n24 * n33 +
      n13 * n22 * n34 -
      n12 * n23 * n34;
    const determinant = n11 * t11 + n21 * t12 + n31 * t13 + n41 * t14;
    if (!determinant) {
      e.fill(0);
      return this;
    }
    const scale = 1 / determinant;
    e[0] = t11 * scale;
    e[1] =
      (n24 * n33 * n41 -
        n23 * n34 * n41 -
        n24 * n31 * n43 +
        n21 * n34 * n43 +
        n23 * n31 * n44 -
        n21 * n33 * n44) *
      scale;
    e[2] =
      (n22 * n34 * n41 -
        n24 * n32 * n41 +
        n24 * n31 * n42 -
        n21 * n34 * n42 -
        n22 * n31 * n44 +
        n21 * n32 * n44) *
      scale;
    e[3] =
      (n23 * n32 * n41 -
        n22 * n33 * n41 -
        n23 * n31 * n42 +
        n21 * n33 * n42 +
        n22 * n31 * n43 -
        n21 * n32 * n43) *
      scale;
    e[4] = t12 * scale;
    e[5] =
      (n13 * n34 * n41 -
        n14 * n33 * n41 +
        n14 * n31 * n43 -
        n11 * n34 * n43 -
        n13 * n31 * n44 +
        n11 * n33 * n44) *
      scale;
    e[6] =
      (n14 * n32 * n41 -
        n12 * n34 * n41 -
        n14 * n31 * n42 +
        n11 * n34 * n42 +
        n12 * n31 * n44 -
        n11 * n32 * n44) *
      scale;
    e[7] =
      (n12 * n33 * n41 -
        n13 * n32 * n41 +
        n13 * n31 * n42 -
        n11 * n33 * n42 -
        n12 * n31 * n43 +
        n11 * n32 * n43) *
      scale;
    e[8] = t13 * scale;
    e[9] =
      (n14 * n23 * n41 -
        n13 * n24 * n41 -
        n14 * n21 * n43 +
        n11 * n24 * n43 +
        n13 * n21 * n44 -
        n11 * n23 * n44) *
      scale;
    e[10] =
      (n12 * n24 * n41 -
        n14 * n22 * n41 +
        n14 * n21 * n42 -
        n11 * n24 * n42 -
        n12 * n21 * n44 +
        n11 * n22 * n44) *
      scale;
    e[11] =
      (n13 * n22 * n41 -
        n12 * n23 * n41 -
        n13 * n21 * n42 +
        n11 * n23 * n42 +
        n12 * n21 * n43 -
        n11 * n22 * n43) *
      scale;
    e[12] = t14 * scale;
    e[13] =
      (n13 * n24 * n31 -
        n14 * n23 * n31 +
        n14 * n21 * n33 -
        n11 * n24 * n33 -
        n13 * n21 * n34 +
        n11 * n23 * n34) *
      scale;
    e[14] =
      (n14 * n22 * n31 -
        n12 * n24 * n31 -
        n14 * n21 * n32 +
        n11 * n24 * n32 +
        n12 * n21 * n34 -
        n11 * n22 * n34) *
      scale;
    e[15] =
      (n12 * n23 * n31 -
        n13 * n22 * n31 +
        n13 * n21 * n32 -
        n11 * n23 * n32 -
        n12 * n21 * n33 +
        n11 * n22 * n33) *
      scale;
    return this;
  }

  /** Perspectiva do WebGL: profundidade de -1 a 1. */
  makePerspective(
    left: number,
    right: number,
    top: number,
    bottom: number,
    near: number,
    far: number,
  ): this {
    return this.set(
      (2 * near) / (right - left),
      0,
      (right + left) / (right - left),
      0,
      0,
      (2 * near) / (top - bottom),
      (top + bottom) / (top - bottom),
      0,
      0,
      0,
      -(far + near) / (far - near),
      (-2 * far * near) / (far - near),
      0,
      0,
      -1,
      0,
    );
  }

  makeOrthographic(
    left: number,
    right: number,
    top: number,
    bottom: number,
    near: number,
    far: number,
  ): this {
    return this.set(
      2 / (right - left),
      0,
      0,
      -(right + left) / (right - left),
      0,
      2 / (top - bottom),
      0,
      -(top + bottom) / (top - bottom),
      0,
      0,
      -2 / (far - near),
      -(far + near) / (far - near),
      0,
      0,
      0,
      1,
    );
  }

  getMaxScaleOnAxis(): number {
    const e = this.elements;
    return Math.sqrt(
      Math.max(
        e[0] * e[0] + e[1] * e[1] + e[2] * e[2],
        e[4] * e[4] + e[5] * e[5] + e[6] * e[6],
        e[8] * e[8] + e[9] * e[9] + e[10] * e[10],
      ),
    );
  }

  fromArray(source: ArrayLike<number>, offset = 0): this {
    for (let index = 0; index < 16; index++) this.elements[index] = source[offset + index];
    return this;
  }

  toArray<Target extends number[] | NumberArray>(target: Target, offset = 0): Target {
    for (let index = 0; index < 16; index++) target[offset + index] = this.elements[index];
    return target;
  }
}

const ORIGIN = new Vector3();
const ONE = new Vector3(1, 1, 1);
const LOOK_X = new Vector3(),
  LOOK_Y = new Vector3(),
  LOOK_Z = new Vector3();

/** Nome do espaço de cor das telas; as contas do motor são em luz linear. */
export const SRGBColorSpace = 'srgb';
export const LinearSRGBColorSpace = 'srgb-linear';
export type ColorSpace = typeof SRGBColorSpace | typeof LinearSRGBColorSpace;

export const toLinear = (value: number): number =>
  value < 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
export const toScreen = (value: number): number =>
  value < 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

export interface HSL {
  h: number;
  s: number;
  l: number;
}

const hueToChannel = (p: number, q: number, turn: number): number => {
  const t = turn < 0 ? turn + 1 : turn > 1 ? turn - 1 : turn;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * 6 * (2 / 3 - t);
  return p;
};

const SCRATCH_HSL: HSL = { h: 0, s: 0, l: 0 };

/** Os 256 tons de um canal já em luz linear: a potência é cara e as malhas pintam por vértice. */
const LINEAR_BYTES = Float64Array.from({ length: 256 }, (_, byte) => toLinear(byte / 255));
/** Textos de cor já lidos. Os modelos repetem as mesmas poucas cores milhares de vezes. */
const STYLES = new Map<string, Color>();
const MOST_STYLES = 4096;

/** Cor em luz linear. Textos (`#rrggbb`, `hsl(...)`, `rgb(...)`) e HSL são sempre de tela. */
export class Color {
  r = 1;
  g = 1;
  b = 1;

  constructor(color?: string | number | Color);
  constructor(r: number, g: number, b: number);
  constructor(color?: string | number | Color, g?: number, b?: number) {
    if (g !== undefined && b !== undefined) this.setRGB(color as number, g, b);
    else if (color !== undefined) this.set(color);
  }

  set(color: string | number | Color): this {
    if (color instanceof Color) return this.copy(color);
    return typeof color === 'number' ? this.setHex(color) : this.setStyle(color);
  }

  setHex(hex: number): this {
    this.r = LINEAR_BYTES[(hex >> 16) & 255];
    this.g = LINEAR_BYTES[(hex >> 8) & 255];
    this.b = LINEAR_BYTES[hex & 255];
    return this;
  }

  setRGB(r: number, g: number, b: number, space: ColorSpace = LinearSRGBColorSpace): this {
    const linear = space === LinearSRGBColorSpace;
    this.r = linear ? r : toLinear(r);
    this.g = linear ? g : toLinear(g);
    this.b = linear ? b : toLinear(b);
    return this;
  }

  setScalar(value: number): this {
    return this.setRGB(value, value, value);
  }

  setStyle(style: string): this {
    const known = STYLES.get(style);
    if (known) return this.copy(known);
    this.parseStyle(style);
    if (STYLES.size >= MOST_STYLES) STYLES.clear();
    STYLES.set(style, new Color(this.r, this.g, this.b));
    return this;
  }

  private parseStyle(style: string): this {
    if (style[0] === '#') {
      const digits = style.slice(1);
      const full =
        digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits;
      return this.setHex(parseInt(full.slice(0, 6), 16));
    }
    const parts = /^(rgb|hsl)a?\(([^)]*)\)/.exec(style);
    if (!parts) throw new Error(`Cor desconhecida: ${style}`);
    const values = parts[2].split(/[\s,/]+/).filter(Boolean);
    const share = (text: string, whole: number) =>
      text.endsWith('%') ? parseFloat(text) / 100 : parseFloat(text) / whole;
    if (parts[1] === 'rgb') {
      const [r, g, b] = values.map((value) => clamp(share(value, 255), 0, 1));
      return this.setRGB(r, g, b, SRGBColorSpace);
    }
    return this.setHSL(parseFloat(values[0]) / 360, share(values[1], 1), share(values[2], 1));
  }

  /** Matiz, saturação e luz de 0 a 1, como na tela. */
  setHSL(h: number, s: number, l: number): this {
    const hue = ((h % 1) + 1) % 1;
    const saturation = clamp(s, 0, 1),
      light = clamp(l, 0, 1);
    if (!saturation) return this.setRGB(light, light, light, SRGBColorSpace);
    const q = light <= 0.5 ? light * (1 + saturation) : light + saturation - light * saturation;
    const p = 2 * light - q;
    return this.setRGB(
      hueToChannel(p, q, hue + 1 / 3),
      hueToChannel(p, q, hue),
      hueToChannel(p, q, hue - 1 / 3),
      SRGBColorSpace,
    );
  }

  getHSL<Target extends HSL>(target: Target, space: ColorSpace = SRGBColorSpace): Target {
    const screen = space === SRGBColorSpace;
    const r = screen ? toScreen(this.r) : this.r;
    const g = screen ? toScreen(this.g) : this.g;
    const b = screen ? toScreen(this.b) : this.b;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    const light = (min + max) / 2;
    let hue = 0,
      saturation = 0;
    if (min !== max) {
      const delta = max - min;
      saturation = light <= 0.5 ? delta / (max + min) : delta / (2 - max - min);
      if (max === r) hue = (g - b) / delta + (g < b ? 6 : 0);
      else if (max === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
      hue /= 6;
    }
    target.h = hue;
    target.s = saturation;
    target.l = light;
    return target;
  }

  getRGB<Target extends { r: number; g: number; b: number }>(
    target: Target,
    space: ColorSpace = LinearSRGBColorSpace,
  ): Target {
    const screen = space === SRGBColorSpace;
    target.r = screen ? toScreen(this.r) : this.r;
    target.g = screen ? toScreen(this.g) : this.g;
    target.b = screen ? toScreen(this.b) : this.b;
    return target;
  }

  getHex(): number {
    const byte = (value: number) => Math.round(clamp(toScreen(value), 0, 1) * 255);
    return (byte(this.r) << 16) | (byte(this.g) << 8) | byte(this.b);
  }

  getHexString(): string {
    return this.getHex().toString(16).padStart(6, '0');
  }

  getStyle(): string {
    const byte = (value: number) => Math.round(clamp(toScreen(value), 0, 1) * 255);
    return `rgb(${byte(this.r)},${byte(this.g)},${byte(this.b)})`;
  }

  offsetHSL(h: number, s: number, l: number): this {
    const { h: hue, s: saturation, l: light } = this.getHSL(SCRATCH_HSL);
    return this.setHSL(hue + h, saturation + s, light + l);
  }

  copy({ r, g, b }: Color): this {
    this.r = r;
    this.g = g;
    this.b = b;
    return this;
  }

  clone(): Color {
    return new Color().copy(this);
  }

  add({ r, g, b }: Color): this {
    this.r += r;
    this.g += g;
    this.b += b;
    return this;
  }

  multiply({ r, g, b }: Color): this {
    this.r *= r;
    this.g *= g;
    this.b *= b;
    return this;
  }

  multiplyScalar(scale: number): this {
    this.r *= scale;
    this.g *= scale;
    this.b *= scale;
    return this;
  }

  lerp({ r, g, b }: Color, share: number): this {
    this.r += (r - this.r) * share;
    this.g += (g - this.g) * share;
    this.b += (b - this.b) * share;
    return this;
  }

  lerpColors(from: Color, to: Color, share: number): this {
    return this.copy(from).lerp(to, share);
  }

  equals({ r, g, b }: Color): boolean {
    return r === this.r && g === this.g && b === this.b;
  }

  fromBufferAttribute(attribute: Components, index: number): this {
    this.r = attribute.getX(index);
    this.g = attribute.getY(index);
    this.b = attribute.getZ(index);
    return this;
  }

  fromArray(source: ArrayLike<number>, offset = 0): this {
    this.r = source[offset];
    this.g = source[offset + 1];
    this.b = source[offset + 2];
    return this;
  }

  toArray<Target extends number[] | NumberArray>(target: Target, offset?: number): Target;
  toArray(): number[];
  toArray(target: number[] | NumberArray = [], offset = 0): number[] | NumberArray {
    target[offset] = this.r;
    target[offset + 1] = this.g;
    target[offset + 2] = this.b;
    return target;
  }
}

/** Caixa alinhada aos eixos. */
export class Box3 {
  readonly min = new Vector3(Infinity, Infinity, Infinity);
  readonly max = new Vector3(-Infinity, -Infinity, -Infinity);

  makeEmpty(): this {
    this.min.setScalar(Infinity);
    this.max.setScalar(-Infinity);
    return this;
  }

  isEmpty(): boolean {
    return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z;
  }

  expandByPoint(point: Vector3): this {
    this.min.min(point);
    this.max.max(point);
    return this;
  }

  setFromBufferAttribute(attribute: Components & { count: number }): this {
    this.makeEmpty();
    for (let index = 0; index < attribute.count; index++) {
      this.expandByPoint(BOX_POINT.fromBufferAttribute(attribute, index));
    }
    return this;
  }

  union(box: Box3): this {
    this.min.min(box.min);
    this.max.max(box.max);
    return this;
  }

  getSize(target: Vector3): Vector3 {
    return this.isEmpty() ? target.set(0, 0, 0) : target.subVectors(this.max, this.min);
  }

  getCenter(target: Vector3): Vector3 {
    return this.isEmpty()
      ? target.set(0, 0, 0)
      : target.addVectors(this.min, this.max).multiplyScalar(0.5);
  }

  copy(box: Box3): this {
    this.min.copy(box.min);
    this.max.copy(box.max);
    return this;
  }
}

const BOX_POINT = new Vector3();

export class Sphere {
  readonly center = new Vector3();
  radius = -1;
}
