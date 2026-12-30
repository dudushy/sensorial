import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Texture,
  Vector3,
} from 'three';
import { accessoryGeometry } from './accessories';
import { sliceDepth } from './depth';
import { EXPRESSIONS, Expression, FACE_REACH, createFaceTexture } from './faces';
import { FRUITS, Face, Fruit } from './fruits';
import { frontRelief } from './geometry';
import { growVertices, growthShadowMaterial, growthUniforms, grownPoint } from './growth';
import { FruitLook } from './looks';
import { bakeOcclusion, occlusionDirections } from './occlusion';
import { FOLIAGE, PLAIN, SkinGraphics, skinMaterial } from './skin';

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

/** Esquece as malhas prontas: o nível de detalhe mudou. */
export function clearSpecies(): void {
  for (const { body, detail, faces } of species.values()) {
    for (const geometry of [body, detail, ...faces]) geometry?.dispose();
  }
  species.clear();
}

function buildSpecies(fruit: Fruit): SpeciesParts {
  const body = fruit.body();
  const depthAt = (x: number, y: number) =>
    frontRelief(body, { x, y, halfWidth: 4, halfHeight: 4 }, 2)(1, 1);
  const [clipX, clipY] = fruit.clip;
  const detail = fruit.detail();
  bakeOcclusion(detail ? [body, detail] : [body], occlusionDirections());
  return {
    body,
    detail,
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

/** Uma fruta pronta para dançar. `root` fica no chão; `pivot`, no centro dos giros. */
export class FruitModel {
  readonly root = new Group();
  /** Não é um `Group`: um grupo aqui dentro anularia a ordem de desenho de `root`. */
  readonly pivot = new Object3D();
  private readonly texture: Texture;
  private readonly materials: Material[] = [];

  constructor(look: FruitLook, graphics: SkinGraphics) {
    const fruit = FRUITS[look.species];
    const parts = speciesParts(look.species);
    this.root.add(this.pivot);
    this.pivot.position.y = 100;

    const { hueShift: hue, brightness, dew, growth } = look;
    const shape = growthUniforms(growth);
    const shadow = growthShadowMaterial(shape);
    this.materials.push(shadow);
    const body = this.add(
      parts.body,
      skinMaterial(fruit.skin, { hue, brightness, dew, graphics, growth }),
      0,
    );
    body.customDepthMaterial = shadow;
    if (parts.detail) {
      const detail = this.add(parts.detail, skinMaterial(FOLIAGE, { graphics, growth }), 1);
      detail.customDepthMaterial = shadow;
    }

    this.texture = createFaceTexture(look.face, graphics.economy ? 192 : 384);
    if (graphics.economy) this.texture.anisotropy = 1;
    const decal = {
      map: this.texture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    };
    const faceMaterial = graphics.economy
      ? new MeshBasicMaterial({ ...decal, toneMapped: false })
      : new MeshStandardMaterial({ ...decal, roughness: 0.25 });
    faceMaterial.onBeforeCompile = (shader) => growVertices(shader, shape);
    faceMaterial.customProgramCacheKey = () => 'face';
    for (const face of parts.faces) this.add(face, faceMaterial, 2).castShadow = false;

    if (look.accessory) {
      const geometry = accessoryGeometry(look.accessory);
      const material = skinMaterial(PLAIN, { hue: look.accessoryHue, graphics });
      if (look.accessory === 'glasses') {
        for (const { x, y, z, scale } of parts.glasses) {
          const glasses = this.add(geometry, material, 3);
          glasses.position.copy(grownPoint(new Vector3(x, y + 2 * scale, z), growth));
          glasses.scale.setScalar(scale);
        }
      } else {
        const accessory = this.add(geometry, material, 3);
        const [x, y] = fruit.clip;
        accessory.position.copy(grownPoint(new Vector3(x, y, parts.clipDepth), growth));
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
    sliceDepth(mesh, () => this.root.renderOrder + 1);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}
