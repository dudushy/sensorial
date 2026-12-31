import { Box3, Matrix3, Matrix4, Quaternion, Sphere, Vector3 } from './math';

export type TypedArray = Float32Array | Uint32Array | Uint16Array | Uint8Array | Int8Array;

/** Um dado por vértice: posição, normal, cor... */
export class BufferAttribute {
  /** Muda a cada alteração, para a placa de vídeo receber a cópia nova. */
  version = 0;
  /** Quantos números do começo estão em uso; sem isto, todos. */
  used?: number;
  /** Diz à placa que o dado muda com frequência. */
  dynamic = false;

  constructor(
    public array: TypedArray,
    readonly itemSize: number,
    readonly normalized = false,
  ) {}

  get count(): number {
    return this.array.length / this.itemSize;
  }

  set needsUpdate(changed: boolean) {
    if (changed) this.version++;
  }

  getX(index: number): number {
    return this.array[index * this.itemSize];
  }

  getY(index: number): number {
    return this.array[index * this.itemSize + 1];
  }

  getZ(index: number): number {
    return this.array[index * this.itemSize + 2];
  }

  getW(index: number): number {
    return this.array[index * this.itemSize + 3];
  }

  getComponent(index: number, component: number): number {
    return this.array[index * this.itemSize + component];
  }

  setX(index: number, x: number): this {
    this.array[index * this.itemSize] = x;
    return this;
  }

  setY(index: number, y: number): this {
    this.array[index * this.itemSize + 1] = y;
    return this;
  }

  setZ(index: number, z: number): this {
    this.array[index * this.itemSize + 2] = z;
    return this;
  }

  setW(index: number, w: number): this {
    this.array[index * this.itemSize + 3] = w;
    return this;
  }

  setXY(index: number, x: number, y: number): this {
    this.array[index * this.itemSize] = x;
    this.array[index * this.itemSize + 1] = y;
    return this;
  }

  setXYZ(index: number, x: number, y: number, z: number): this {
    const at = index * this.itemSize;
    this.array[at] = x;
    this.array[at + 1] = y;
    this.array[at + 2] = z;
    return this;
  }

  setXYZW(index: number, x: number, y: number, z: number, w: number): this {
    this.setXYZ(index, x, y, z);
    this.array[index * this.itemSize + 3] = w;
    return this;
  }

  clone(): BufferAttribute {
    return new BufferAttribute(this.array.slice(), this.itemSize, this.normalized);
  }
}

export class Float32BufferAttribute extends BufferAttribute {
  constructor(values: ArrayLike<number>, itemSize: number) {
    super(new Float32Array(values), itemSize);
  }
}

/** Um dado por cópia da malha, e não por vértice. */
export class InstancedBufferAttribute extends BufferAttribute {}

let nextId = 0;

const POINT = new Vector3(),
  EDGE_A = new Vector3(),
  EDGE_B = new Vector3();
const NORMAL_MATRIX = new Matrix3();
const TRANSFORM = new Matrix4();

/** Malha de triângulos: atributos por vértice e, quase sempre, uma lista de índices. */
export class BufferGeometry {
  readonly id = nextId++;
  readonly attributes: Record<string, BufferAttribute> = {};
  index: BufferAttribute | null = null;
  boundingBox: Box3 | null = null;
  boundingSphere: Sphere | null = null;
  /** Trecho dos índices (ou vértices) que é desenhado. */
  readonly drawRange = { start: 0, count: Infinity };
  /** Quem guarda as cópias da placa de vídeo se inscreve aqui. */
  readonly onDispose = new Set<() => void>();

  getAttribute(name: string): BufferAttribute {
    return this.attributes[name];
  }

  hasAttribute(name: string): boolean {
    return name in this.attributes;
  }

  setAttribute(name: string, attribute: BufferAttribute): this {
    this.attributes[name] = attribute;
    return this;
  }

  deleteAttribute(name: string): this {
    delete this.attributes[name];
    return this;
  }

  getIndex(): BufferAttribute | null {
    return this.index;
  }

  setIndex(index: BufferAttribute | ArrayLike<number> | null): this {
    if (index === null || index instanceof BufferAttribute) this.index = index;
    else {
      let highest = 0;
      for (let at = 0; at < index.length; at++) if (index[at] > highest) highest = index[at];
      const Kind = highest > 65_535 ? Uint32Array : Uint16Array;
      this.index = new BufferAttribute(new Kind(index), 1);
    }
    return this;
  }

  setDrawRange(start: number, count: number): void {
    this.drawRange.start = start;
    this.drawRange.count = count;
  }

  applyMatrix4(matrix: Matrix4): this {
    const { position, normal } = this.attributes;
    if (position) {
      for (let index = 0; index < position.count; index++) {
        POINT.fromBufferAttribute(position, index).applyMatrix4(matrix);
        position.setXYZ(index, POINT.x, POINT.y, POINT.z);
      }
      position.needsUpdate = true;
    }
    if (normal) {
      const { elements: e } = NORMAL_MATRIX.getNormalMatrix(matrix);
      for (let index = 0; index < normal.count; index++) {
        const { x, y, z } = POINT.fromBufferAttribute(normal, index);
        POINT.set(
          e[0] * x + e[3] * y + e[6] * z,
          e[1] * x + e[4] * y + e[7] * z,
          e[2] * x + e[5] * y + e[8] * z,
        ).normalize();
        normal.setXYZ(index, POINT.x, POINT.y, POINT.z);
      }
      normal.needsUpdate = true;
    }
    if (this.boundingBox) this.computeBoundingBox();
    if (this.boundingSphere) this.computeBoundingSphere();
    return this;
  }

  applyQuaternion(quaternion: Quaternion): this {
    return this.applyMatrix4(TRANSFORM.makeRotationFromQuaternion(quaternion));
  }

  rotateX(angle: number): this {
    return this.applyMatrix4(TRANSFORM.makeRotationX(angle));
  }

  rotateY(angle: number): this {
    return this.applyMatrix4(TRANSFORM.makeRotationY(angle));
  }

  rotateZ(angle: number): this {
    return this.applyMatrix4(TRANSFORM.makeRotationZ(angle));
  }

  translate(x: number, y: number, z: number): this {
    return this.applyMatrix4(TRANSFORM.makeTranslation(x, y, z));
  }

  scale(x: number, y: number, z: number): this {
    return this.applyMatrix4(TRANSFORM.makeScale(x, y, z));
  }

  /** Gira a malha para o eixo z dela apontar para `target`. */
  lookAt(target: Vector3): this {
    return this.applyMatrix4(
      TRANSFORM.identity().lookAt(target, POINT.set(0, 0, 0), EDGE_A.set(0, 1, 0)),
    );
  }

  computeBoundingBox(): void {
    this.boundingBox ??= new Box3();
    const { position } = this.attributes;
    if (position) this.boundingBox.setFromBufferAttribute(position);
    else this.boundingBox.makeEmpty();
  }

  computeBoundingSphere(): void {
    this.boundingSphere ??= new Sphere();
    const { position } = this.attributes;
    const { center } = this.boundingSphere;
    if (!position) {
      this.boundingSphere.radius = 0;
      return;
    }
    new Box3().setFromBufferAttribute(position).getCenter(center);
    let farthest = 0;
    for (let index = 0; index < position.count; index++) {
      farthest = Math.max(
        farthest,
        center.distanceToSquared(POINT.fromBufferAttribute(position, index)),
      );
    }
    this.boundingSphere.radius = Math.sqrt(farthest);
  }

  /** Normais pela média das faces vizinhas, pesada pela área; sem índice, uma por face. */
  computeVertexNormals(): void {
    const { position } = this.attributes;
    if (!position) return;
    let normal = this.attributes['normal'];
    if (!normal) {
      normal = new BufferAttribute(new Float32Array(position.count * 3), 3);
      this.setAttribute('normal', normal);
    } else normal.array.fill(0);
    const sums = normal.array;
    const faces = this.index?.array;
    const count = faces ? faces.length : position.count;
    for (let face = 0; face < count; face += 3) {
      const [a, b, c] = faces
        ? [faces[face], faces[face + 1], faces[face + 2]]
        : [face, face + 1, face + 2];
      POINT.fromBufferAttribute(position, b);
      EDGE_A.fromBufferAttribute(position, c).sub(POINT);
      EDGE_B.fromBufferAttribute(position, a).sub(POINT);
      EDGE_A.cross(EDGE_B);
      for (const vertex of [a, b, c]) {
        sums[vertex * 3] += EDGE_A.x;
        sums[vertex * 3 + 1] += EDGE_A.y;
        sums[vertex * 3 + 2] += EDGE_A.z;
      }
    }
    for (let index = 0; index < normal.count; index++) {
      POINT.fromBufferAttribute(normal, index).normalize();
      normal.setXYZ(index, POINT.x, POINT.y, POINT.z);
    }
    normal.needsUpdate = true;
  }

  /** Cada triângulo com os próprios vértices. */
  toNonIndexed(): BufferGeometry {
    if (!this.index) return this.clone();
    const faces = this.index.array;
    const result = new BufferGeometry();
    for (const [name, attribute] of Object.entries(this.attributes)) {
      const { itemSize, array } = attribute;
      const Kind = array.constructor as new (length: number) => TypedArray;
      const values = new Kind(faces.length * itemSize);
      for (let at = 0; at < faces.length; at++) {
        for (let item = 0; item < itemSize; item++) {
          values[at * itemSize + item] = array[faces[at] * itemSize + item];
        }
      }
      result.setAttribute(name, new BufferAttribute(values, itemSize, attribute.normalized));
    }
    return result;
  }

  clone(): BufferGeometry {
    const copy = new BufferGeometry();
    for (const [name, attribute] of Object.entries(this.attributes)) {
      copy.setAttribute(name, attribute.clone());
    }
    copy.index = this.index?.clone() ?? null;
    copy.drawRange.start = this.drawRange.start;
    copy.drawRange.count = this.drawRange.count;
    return copy;
  }

  dispose(): void {
    for (const release of this.onDispose) release();
    this.onDispose.clear();
  }
}

/** Junta malhas com os mesmos atributos em uma só. */
export function mergeGeometries(parts: BufferGeometry[]): BufferGeometry | null {
  const [first] = parts;
  if (!first) return null;
  const names = Object.keys(first.attributes);
  const indexed = !!first.index;
  for (const part of parts) {
    if (!!part.index !== indexed) return null;
    const own = Object.keys(part.attributes);
    if (own.length !== names.length || names.some((name) => !(name in part.attributes))) {
      return null;
    }
  }
  const merged = new BufferGeometry();
  for (const name of names) {
    const { itemSize, normalized, array } = first.attributes[name];
    const total = parts.reduce((sum, part) => sum + part.attributes[name].array.length, 0);
    const Kind = array.constructor as new (length: number) => TypedArray;
    const values = new Kind(total);
    let offset = 0;
    for (const part of parts) {
      const source = part.attributes[name];
      if (source.itemSize !== itemSize) return null;
      values.set(source.array, offset);
      offset += source.array.length;
    }
    merged.setAttribute(name, new BufferAttribute(values, itemSize, normalized));
  }
  if (indexed) {
    const total = parts.reduce((sum, part) => sum + (part.index as BufferAttribute).count, 0);
    const vertices = parts.reduce((sum, part) => sum + part.attributes['position'].count, 0);
    const faces = vertices > 65_535 ? new Uint32Array(total) : new Uint16Array(total);
    let offset = 0,
      base = 0;
    for (const part of parts) {
      const source = (part.index as BufferAttribute).array;
      for (let at = 0; at < source.length; at++) faces[offset + at] = source[at] + base;
      offset += source.length;
      base += part.attributes['position'].count;
    }
    merged.index = new BufferAttribute(faces, 1);
  }
  return merged;
}

/** Une os vértices iguais em todos os atributos, e devolve a malha com índices. */
export function mergeVertices(geometry: BufferGeometry, tolerance = 1e-4): BufferGeometry {
  const shift = 10 ** Math.log10(1 / Math.max(tolerance, Number.EPSILON));
  const names = Object.keys(geometry.attributes);
  const sources = names.map((name) => geometry.attributes[name]);
  const faces = geometry.index?.array;
  const count = faces ? faces.length : geometry.attributes['position'].count;
  // Cada vértice vira uma linha de inteiros (os valores arredondados) e a tabela acha quem tem
  // a mesma linha. Montar um texto por vértice, como antes, travava a estreia do personagem.
  const total = geometry.attributes['position'].count;
  let width = 0;
  for (const { itemSize } of sources) width += itemSize;
  const rows = new Int32Array(total * width);
  let column = 0;
  for (const { array, itemSize } of sources) {
    for (let vertex = 0; vertex < total; vertex++) {
      for (let item = 0; item < itemSize; item++) {
        rows[vertex * width + column + item] = ~~(array[vertex * itemSize + item] * shift);
      }
    }
    column += itemSize;
  }
  let room = 16;
  while (room < total * 2) room *= 2;
  /** Em cada casa, o lugar de um vértice guardado, mais um. */
  const table = new Int32Array(room);
  const placeOf = new Int32Array(total).fill(-1);
  const kept: number[] = [];
  const indices = new Uint32Array(count);
  for (let at = 0; at < count; at++) {
    const vertex = faces ? faces[at] : at;
    let place = placeOf[vertex];
    if (place < 0) {
      const row = vertex * width;
      let hash = 0;
      for (let item = 0; item < width; item++)
        hash = Math.imul(hash ^ rows[row + item], 0x9e3779b1);
      let slot = (hash ^ (hash >>> 15)) & (room - 1);
      for (;;) {
        const held = table[slot];
        if (!held) {
          place = kept.length;
          table[slot] = place + 1;
          kept.push(vertex);
          break;
        }
        const other = kept[held - 1] * width;
        let same = true;
        for (let item = 0; same && item < width; item++) {
          same = rows[row + item] === rows[other + item];
        }
        if (same) {
          place = held - 1;
          break;
        }
        slot = (slot + 1) & (room - 1);
      }
      placeOf[vertex] = place;
    }
    indices[at] = place;
  }
  const result = new BufferGeometry();
  names.forEach((name, order) => {
    const { array, itemSize, normalized } = sources[order];
    const Kind = array.constructor as new (length: number) => TypedArray;
    const values = new Kind(kept.length * itemSize);
    kept.forEach((vertex, place) => {
      for (let item = 0; item < itemSize; item++) {
        values[place * itemSize + item] = array[vertex * itemSize + item];
      }
    });
    result.setAttribute(name, new BufferAttribute(values, itemSize, normalized));
  });
  result.setIndex(indices);
  return result;
}
