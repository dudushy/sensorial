import { Box3, Vector3 } from 'three';
import { ACCESSORIES, accessoryGeometry } from './accessories';
import { speciesParts } from './fruit-model';
import { FRUITS } from './fruits';

describe('malhas das frutas', () => {
  it.each(FRUITS.map((fruit, index) => [fruit.name, index] as const))(
    '%s é uma malha válida, cabe no palco e tem o rosto na frente',
    (_, index) => {
      const { body, detail, faces, clipDepth } = speciesParts(index);
      const box = new Box3();
      const point = new Vector3();
      for (const geometry of [body, detail, ...faces]) {
        if (!geometry) continue;
        const position = geometry.getAttribute('position');
        for (let vertex = 0; vertex < position.count; vertex++) {
          point.fromBufferAttribute(position, vertex);
          if (!Number.isFinite(point.lengthSq())) throw new Error('vértice inválido');
          box.expandByPoint(point);
        }
      }
      for (const side of [...box.min.toArray(), ...box.max.toArray()]) {
        expect(Math.abs(side)).toBeLessThanOrEqual(112);
      }
      expect(clipDepth).toBeGreaterThan(0);
      for (const face of faces) {
        const center = Math.floor(face.getAttribute('position').count / 2);
        expect(face.getAttribute('position').getZ(center)).toBeGreaterThan(15);
      }
      // Leve o bastante para 14 frutas em uma TV.
      expect((body.index?.count ?? 0) / 3).toBeLessThan(45_000);
    },
  );

  it.each(ACCESSORIES)('enfeite %s tem cor e volume', (accessory) => {
    const geometry = accessoryGeometry(accessory);
    geometry.computeBoundingBox();
    expect(geometry.getAttribute('color').count).toBe(geometry.getAttribute('position').count);
    expect(geometry.boundingBox?.getSize(new Vector3()).z).toBeGreaterThan(5);
  });
});
