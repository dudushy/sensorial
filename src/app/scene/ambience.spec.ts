import { InstancedMesh, Matrix4, Vector3 } from '../engine';
import { Random } from '../show/random';
import { Ambience } from './ambience';
import { TOY_KINDS, TOYS } from './toys';

const visible = (ambience: Ambience): InstancedMesh[] => {
  const meshes: InstancedMesh[] = [];
  ambience.root.traverse((object) => {
    if (object instanceof InstancedMesh && object.visible) meshes.push(object);
  });
  return meshes;
};

describe('objetos do ambiente', () => {
  const models = TOY_KINDS.flatMap((kind) =>
    TOYS[kind].models.map((build, model) => [kind, model + 1, build] as const),
  );

  it.each(models)('%s, modelo %i, tem malha leve e tamanho perto de 1', (_, __, build) => {
    const geometry = build();
    geometry.computeBoundingSphere();
    expect(geometry.boundingSphere?.radius).toBeGreaterThan(0.7);
    expect(geometry.boundingSphere?.radius).toBeLessThan(2);
    expect((geometry.index?.count ?? 0) / 3).toBeLessThan(6000);
  });

  it('todo tipo sólido tem pelo menos três modelos diferentes', () => {
    for (const kind of TOY_KINDS) {
      if (TOYS[kind].look === 'glow') continue;
      const shapes = TOYS[kind].models.map((build) =>
        build().getAttribute('position').array.slice(0, 600).join(),
      );
      expect(new Set(shapes).size, kind).toBeGreaterThanOrEqual(3);
    }
  });

  it.each([
    [1920, 1080],
    [390, 844],
  ])('em %ix%i roda 1 hora, muda de clima e usa todos os tipos', (width, height) => {
    const ambience = new Ambience(Random.seeded(width));
    const seen = new Set<string>();
    const matrix = new Matrix4();
    const position = new Vector3();
    for (let seconds = 0; seconds < 3600; seconds += 2) {
      ambience.update(seconds, width, height);
      const meshes = visible(ambience);
      const total = meshes.reduce((sum, mesh) => sum + mesh.count, 0);
      expect(total).toBe(width > height ? 54 : 34);
      for (const mesh of meshes) {
        seen.add(mesh.name);
        mesh.getMatrixAt(0, matrix);
        expect(Number.isFinite(position.setFromMatrixPosition(matrix).lengthSq())).toBe(true);
      }
    }
    expect(seen.size).toBe(TOY_KINDS.length);
  });

  it('ninguém aparece nem some de repente dentro da tela', () => {
    const [width, height] = [1920, 1080];
    const ambience = new Ambience(Random.seeded(5));
    const matrix = new Matrix4();
    const position = new Vector3();
    const snapshot = () =>
      visible(ambience).flatMap((mesh) =>
        Array.from({ length: mesh.count }, (_, index) => {
          mesh.getMatrixAt(index, matrix);
          position.setFromMatrixPosition(matrix);
          const inside = Math.abs(position.x) < width / 2 && Math.abs(position.y) < height / 2;
          const size = new Vector3().setFromMatrixColumn(matrix, 1).length();
          return { kind: mesh.name, x: position.x, y: position.y, inside, size };
        }),
      );
    let before = snapshot();
    for (let seconds = 0; seconds < 400; seconds += 0.1) {
      ambience.update(seconds, width, height);
      const now = snapshot();
      if (seconds) {
        for (const [from, to] of [
          [before, now],
          [now, before],
        ]) {
          for (const toy of from) {
            if (!toy.inside || toy.size < 3) continue;
            const same = to.some(
              ({ kind, x, y }) => kind === toy.kind && Math.hypot(x - toy.x, y - toy.y) < 25,
            );
            if (!same) throw new Error(`${toy.kind} apareceu ou sumiu em ${seconds} s`);
          }
        }
      }
      before = now;
    }
  });
});
