import { Box3, Group, Mesh, Vector3 } from 'three';
import { ACCESSORIES, accessoryGeometry } from './accessories';
import { GRAPHICS, QUALITIES } from '../settings/graphics';
import { Random } from '../show/random';
import { FruitModel, clearSpecies, speciesParts } from './fruit-model';
import { FRUITS } from './fruits';
import { setDetail } from './geometry';
import { createLook } from './looks';
import { TOYS, TOY_KINDS } from './toys';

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

  it('cada fruta é desenhada inteira antes da próxima', () => {
    // O jsdom não tem canvas 2D, e aqui só interessa a árvore de objetos.
    const context = new Proxy({}, { get: () => () => ({ addColorStop: () => undefined }) });
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context as never);
    vi.stubGlobal('Path2D', function () {
      return context;
    });
    const model = new FruitModel(createLook(Random.seeded(1), 0), GRAPHICS.high);
    getContext.mockRestore();
    vi.unstubAllGlobals();

    // O three.js usa a ordem do grupo mais próximo: só pode haver um, o da raiz.
    const groups: Group[] = [];
    model.root.traverse((object) => object instanceof Group && groups.push(object));
    expect(groups).toEqual([model.root]);
    // Cada peça na fatia de profundidade da sua fruta, e a casca na fila dos opacos.
    model.root.renderOrder = 3;
    const ranges = new Set<string>();
    const renderer = {
      getContext: () => ({
        depthRange: (near: number, far: number) => ranges.add(`${near} ${far}`),
      }),
    };
    model.root.traverse((object) => {
      if (object instanceof Mesh) (object.onBeforeRender as (r: unknown) => void)(renderer);
    });
    expect(ranges.size).toBe(1);
  });

  it('fica bem mais leve no nível mínimo', () => {
    const triangles = QUALITIES.map((quality) => {
      setDetail(GRAPHICS[quality].detail);
      clearSpecies();
      const fruits = FRUITS.flatMap((_, index) => {
        const { body, detail } = speciesParts(index);
        return [body, detail].map((part) => (part?.index?.count ?? 0) / 3);
      });
      const toys = TOY_KINDS.map((kind) => (TOYS[kind].build?.().index?.count ?? 0) / 3);
      return { fruits: Math.max(...fruits), toys: Math.max(...toys) };
    });
    setDetail(1);
    clearSpecies();
    expect(triangles[0].fruits).toBeLessThan(12_000);
    expect(triangles[0].toys).toBeLessThan(1500);
  });
});
