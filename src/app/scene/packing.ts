import { BufferAttribute, BufferGeometry } from '../engine';

/** Malha embalada para viajar entre um ajudante e a página. */
export interface PackedGeometry {
  attributes: {
    name: string;
    array: BufferAttribute['array'];
    itemSize: number;
    normalized: boolean;
  }[];
  index: BufferAttribute['array'] | null;
}

/** Embala uma cópia da malha; `buffers` recebe o que deve ser entregue sem outra cópia. */
export function pack(geometry: BufferGeometry, buffers: ArrayBuffer[]): PackedGeometry {
  // Cópia, e não o original: a peça pode ser de um molde guardado, que não pode sumir.
  const copy = (array: BufferAttribute['array']) => {
    const copied = array.slice();
    buffers.push(copied.buffer as ArrayBuffer);
    return copied;
  };
  return {
    attributes: Object.keys(geometry.attributes).map((name) => {
      const { array, itemSize, normalized } = geometry.attributes[name];
      return { name, array: copy(array), itemSize, normalized };
    }),
    index: geometry.index && copy(geometry.index.array),
  };
}

export function unpack({ attributes, index }: PackedGeometry): BufferGeometry {
  const geometry = new BufferGeometry();
  for (const { name, array, itemSize, normalized } of attributes)
    geometry.setAttribute(name, new BufferAttribute(array, itemSize, normalized));
  if (index) geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}
