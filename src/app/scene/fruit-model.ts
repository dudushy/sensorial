import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Texture,
  WebGLRenderer,
} from 'three';
import { accessoryGeometry } from './accessories';
import { EXPRESSIONS, Expression, FACE_REACH, createFaceTexture } from './faces';
import { FRUITS, Face, Fruit } from './fruits';
import { frontRelief } from './geometry';
import { FruitLook } from './looks';
import { FOLIAGE, PLAIN, skinMaterial } from './skin';

const FACE_CELLS = 28;
/** Distância entre o rosto e a casca, para os dois não disputarem o mesmo pixel. */
const FACE_LIFT = 0.8;

interface SpeciesParts {
  body: BufferGeometry;
  detail: BufferGeometry | null;
  faces: BufferGeometry[];
  /** Profundidade da casca onde vai o enfeite. */
  clipDepth: number;
  glasses: { x: number; y: number; z: number; scale: number }[];
}

const species = new Map<number, SpeciesParts>();

/** Malhas da espécie, montadas uma vez e usadas por todas as frutas dela. */
export function speciesParts(index: number): SpeciesParts {
  let parts = species.get(index);
  if (!parts) species.set(index, (parts = buildSpecies(FRUITS[index])));
  return parts;
}

function buildSpecies(fruit: Fruit): SpeciesParts {
  const body = fruit.body();
  const depthAt = (x: number, y: number) =>
    frontRelief(body, { x, y, halfWidth: 4, halfHeight: 4 }, 2)(1, 1);
  const [clipX, clipY] = fruit.clip;
  return {
    body,
    detail: fruit.detail(),
    faces: fruit.faces.map((face) => faceGeometry(body, face)),
    clipDepth: depthAt(clipX, clipY),
    glasses: fruit.faces.map(({ x, y, scale }) => ({ x, y, scale, z: depthAt(x, y) })),
  };
}

/** Adesivo com o relevo da casca, onde a textura do rosto é aplicada. */
function faceGeometry(body: BufferGeometry, face: Face): BufferGeometry {
  const reach = FACE_REACH * 0.96;
  const half = reach * face.scale;
  const region = { x: face.x, y: face.y, halfWidth: half, halfHeight: half };
  const relief = frontRelief(body, region, FACE_CELLS);
  const side = FACE_CELLS + 1;
  const positions = new Float32Array(side * side * 3);
  const uvs = new Float32Array(side * side * 2);
  const indices: number[] = [];

  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const [u, v] = [(column / FACE_CELLS) * 2 - 1, (row / FACE_CELLS) * 2 - 1];
      const vertex = row * side + column;
      positions.set(
        [face.x + u * half, face.y + v * half, relief(column, row) + FACE_LIFT],
        vertex * 3,
      );
      uvs.set([(u * 0.96 + 1) / 2, (v * 0.96 + 1) / 2], vertex * 2);
      if (row < FACE_CELLS && column < FACE_CELLS) {
        indices.push(vertex, vertex + 1, vertex + side);
        indices.push(vertex + 1, vertex + side + 1, vertex + side);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const foliageMaterial = skinMaterial(FOLIAGE);

/** Uma fruta pronta para dançar. `root` fica no chão; `pivot`, no centro dos giros. */
export class FruitModel {
  readonly root = new Group();
  /** Não é um `Group`: um grupo aqui dentro anularia a ordem de desenho de `root`. */
  readonly pivot = new Object3D();
  private readonly texture: Texture;
  private readonly materials: Material[] = [];

  constructor(look: FruitLook, renderer: WebGLRenderer) {
    const fruit = FRUITS[look.species];
    const parts = speciesParts(look.species);
    this.root.add(this.pivot);
    this.pivot.position.y = 100;

    const { hueShift: hue, brightness, dew } = look;
    const body = this.add(parts.body, skinMaterial(fruit.skin, { hue, brightness, dew }), 0);
    // Fruta que passa na frente de outra não pode atravessar a malha dela.
    body.onBeforeRender = () => renderer.clearDepth();
    if (parts.detail) this.pivot.add(this.mesh(parts.detail, foliageMaterial, 1));

    this.texture = createFaceTexture(look.face);
    const faceMaterial = new MeshStandardMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      roughness: 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (const face of parts.faces) this.add(face, faceMaterial, 2);

    if (look.accessory) {
      const geometry = accessoryGeometry(look.accessory);
      const material = skinMaterial(PLAIN, { hue: look.accessoryHue });
      if (look.accessory === 'glasses') {
        for (const { x, y, z, scale } of parts.glasses) {
          const glasses = this.add(geometry, material, 3);
          glasses.position.set(x, y + 2 * scale, z);
          glasses.scale.setScalar(scale);
        }
      } else {
        const accessory = this.add(geometry, material, 3);
        const [x, y] = fruit.clip;
        accessory.position.set(x, y, parts.clipDepth);
        accessory.rotation.set(-0.35, 0.35, -0.45);
      }
    }
    this.root.traverse((object) => (object.frustumCulled = false));
  }

  express(expression: Expression): void {
    this.texture.offset.x = EXPRESSIONS.indexOf(expression) / EXPRESSIONS.length;
  }

  /** As malhas são da espécie e continuam em uso; só o que é desta fruta sai da memória. */
  dispose(): void {
    this.root.removeFromParent();
    this.texture.dispose();
    for (const material of this.materials) material.dispose();
  }

  private add(geometry: BufferGeometry, material: Material, order: number): Mesh {
    if (!this.materials.includes(material)) this.materials.push(material);
    const mesh = this.mesh(geometry, material, order);
    this.pivot.add(mesh);
    return mesh;
  }

  private mesh(geometry: BufferGeometry, material: Material, order: number): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = order;
    return mesh;
  }
}
