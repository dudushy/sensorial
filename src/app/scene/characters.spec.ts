import { Box3, BufferGeometry, Group, Mesh, Vector3 } from 'three';
import { ACCESSORIES, accessoryGeometry, createOutfit } from './accessories';
import { GRAPHICS } from '../settings/graphics';
import { Random } from '../show/random';
import {
  CharacterModel,
  clearSpecies,
  isReady,
  prepareSpecies,
  speciesParts,
  trimSpecies,
} from './character-model';
import { CHARACTERS, FAMILIES, castFor } from './cast';
import { setDetail } from './geometry';
import { createLook } from './looks';
import { TOYS, TOY_KINDS } from './toys';

describe('malhas dos personagens', () => {
  it.each(CHARACTERS.map(({ name }, index) => [name, index] as const))(
    '%s é uma malha válida, cabe no palco e tem o rosto na frente',
    (_, index) => {
      const { body, detail, faces, anchors } = speciesParts(index);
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
      for (const { position, rotation, scale } of Object.values(anchors).flat()) {
        for (const value of [...position, ...rotation, scale]) {
          if (!Number.isFinite(value)) throw new Error('acessório sem lugar');
        }
      }
      const centers = faces.map((face) => {
        const position = face.getAttribute('position');
        return new Vector3().fromBufferAttribute(position, Math.floor(position.count / 2));
      });
      const { profile } = CHARACTERS[index];
      // Quem aparece de perfil tem um olho de cada lado do corpo.
      if (profile === undefined) for (const { z } of centers) expect(z).toBeGreaterThan(15);
      else {
        expect(centers).toHaveLength(2);
        expect(centers[0].z).toBeGreaterThan(15);
        expect(centers[0].distanceTo(centers[1])).toBeGreaterThan(12);
      }
      // Leve o bastante para 14 personagens em um celular.
      expect((body.index?.count ?? 0) / 3).toBeLessThan(45_000);
    },
  );

  it.each(Object.values(ACCESSORIES).flat())('acessório %s tem cor e volume', (accessory) => {
    const geometry = accessoryGeometry(accessory);
    geometry.computeBoundingBox();
    expect(geometry.getAttribute('color').count).toBe(geometry.getAttribute('position').count);
    expect(geometry.boundingBox?.getSize(new Vector3()).z).toBeGreaterThan(5);
  });

  it('quem tem um olho só de cada lado aparece com os dois, e visor não leva óculos', () => {
    for (const [index, { name, visage, profile }] of CHARACTERS.entries()) {
      if (visage?.single) expect([name, profile !== undefined]).toEqual([name, true]);
      if (visage?.eyes === 'screen' || visage?.single) {
        expect([name, speciesParts(index).anchors.eyes]).toEqual([name, []]);
      }
    }
  });

  it('quase todo mundo pode usar chapéu, e cada um aparece em várias combinações', () => {
    const hatted = CHARACTERS.filter((_, index) => speciesParts(index).anchors.hat.length);
    expect(hatted.length).toBeGreaterThan(CHARACTERS.length * 0.8);
    const random = Random.seeded(6);
    const outfits = Array.from({ length: 300 }, () => createOutfit(random, 120));
    const combinations = new Set(outfits.map((outfit) => Object.keys(outfit).sort().join()));
    for (const combination of ['', 'eyes', 'hat', 'eyes,hat']) {
      expect(combinations).toContain(combination);
    }
  });

  it('cada personagem é desenhado inteiro antes do próximo', () => {
    // O jsdom não tem canvas 2D, e aqui só interessa a árvore de objetos.
    const context = new Proxy({}, { get: () => () => ({ addColorStop: () => undefined }) });
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context as never);
    vi.stubGlobal('Path2D', function () {
      return context;
    });
    const model = new CharacterModel(createLook(Random.seeded(1), 0), GRAPHICS.high);
    getContext.mockRestore();
    vi.unstubAllGlobals();

    // O three.js usa a ordem do grupo mais próximo: só pode haver um, o da raiz.
    const groups: Group[] = [];
    model.root.traverse((object) => object instanceof Group && groups.push(object));
    expect(groups).toEqual([model.root]);
    // Cada peça na fatia de profundidade do seu personagem, e a casca na fila dos opacos.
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

  it('monta aos poucos e solta o que ninguém usa', () => {
    clearSpecies();
    let steps = 0;
    while (!isReady(0)) {
      prepareSpecies(0);
      steps++;
    }
    expect(steps).toBeGreaterThan(5);
    setDetail(0.45);
    CHARACTERS.slice(0, 40).forEach((_, index) => speciesParts(index));
    trimSpecies(new Set([0, 1]));
    const kept = CHARACTERS.map((_, index) => index).filter(isReady);
    setDetail(1);
    expect(kept.length).toBeLessThan(30);
    expect(kept).toEqual(expect.arrayContaining([1, 39]));
    // Malha de outro nível de detalhe continua servindo, mas pede para ser refeita.
    expect([kept.includes(0), isReady(0), isReady(1)]).toEqual([false, true, false]);
    clearSpecies();
  });

  it('fica bem mais leve no nível mínimo', () => {
    setDetail(GRAPHICS.minimal.detail);
    clearSpecies();
    const count = (part: BufferGeometry | null) => (part?.index?.count ?? 0) / 3;
    const heavy = CHARACTERS.flatMap(({ name }, index) => {
      const { body, detail } = speciesParts(index);
      const triangles = count(body) + count(detail);
      return triangles > 15_000 ? [`${name}: ${triangles}`] : [];
    });
    const heavyToys = TOY_KINDS.flatMap((kind) =>
      TOYS[kind].models.flatMap((build, model) => {
        const triangles = count(build());
        return triangles > 1800 ? [`${kind} ${model + 1}: ${triangles}`] : [];
      }),
    );
    setDetail(1);
    clearSpecies();
    expect(heavy).toEqual([]);
    expect(heavyToys).toEqual([]);
  }, 30_000);
});

describe('elenco', () => {
  it('tem frutas, legumes, doces, comidas, instrumentos, brinquedos e animais, com nomes únicos', () => {
    expect(new Set(FAMILIES.map(({ category }) => category)).size).toBe(7);
    expect(new Set(CHARACTERS.map(({ name }) => name)).size).toBe(CHARACTERS.length);
    expect(FAMILIES.flatMap(({ members }) => members).length).toBe(CHARACTERS.length);
  });

  it('alterna cenas misturadas e temáticas, sempre com gente bastante', () => {
    const random = Random.seeded(4);
    const themes = new Set<number>();
    for (let scene = 0; scene < 200; scene++) {
      const cast = castFor(random);
      expect(cast.length).toBeGreaterThanOrEqual(8);
      themes.add(new Set(cast.map(({ category }) => category)).size);
    }
    expect(Math.min(...themes)).toBe(2);
    expect(Math.max(...themes)).toBeGreaterThan(4);
  });
});
