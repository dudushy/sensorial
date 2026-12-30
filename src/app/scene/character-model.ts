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
import { Slot, accessoryGeometry, accessorySkin } from './accessories';
import { sliceDepth } from './depth';
import { EXPRESSIONS, Expression, FACE_REACH, createFaceTexture } from './faces';
import { CHARACTERS } from './cast';
import { Character, Face } from './character';
import { detailOf, frontRelief } from './geometry';
import { Look } from './looks';
import { Motion, STILL, addMotion, motionShadow } from './motion';
import { feelOf, visageOf } from './natures';
import { occlusionDirections, occlusionSteps } from './occlusion';
import { FOLIAGE, SkinGraphics, skinMaterial, trimSkin } from './skin';

const FACE_CELLS = 28;
/** Distância entre o rosto e a casca, para os dois não disputarem o mesmo pixel. */
const FACE_LIFT = 0.8;

/** Tamanho de quem usa chapéu. */
const HAT_FIT = 0.9;

/** O que fica guardado além de quem está em uso. */
const SPARE_SPECIES = 26;

interface SpeciesParts {
  body: BufferGeometry;
  detail: BufferGeometry | null;
  faces: BufferGeometry[];
  /** Onde encaixa cada tipo de acessório. Vazio quando o formato não permite. */
  anchors: Record<Slot, Anchor[]>;
  /** Detalhe com que as malhas foram feitas. */
  fineness: number;
}

interface Anchor {
  position: [x: number, y: number, z: number];
  rotation: [x: number, y: number, z: number];
  scale: number;
}

const species = new Map<number, SpeciesParts>();
const building = new Map<number, Generator<void, SpeciesParts>>();

/** Há malha para estrear, mesmo que de outro nível de detalhe? */
export const isBuilt = (index: number): boolean => species.has(index);

/** A malha já está pronta? Montar na hora da estreia engasga aparelho fraco. */
export const isReady = (index: number): boolean => species.get(index)?.fineness === detailOf();

/** Malhas da espécie, montadas uma vez e usadas por todos os personagens dela. */
export function speciesParts(index: number): SpeciesParts {
  for (;;) {
    const parts = species.get(index);
    if (parts) return parts;
    prepareSpecies(index);
  }
}

/** Adianta uma etapa da montagem. Devolve se acabou: quem usava as malhas velhas deve trocar. */
export function prepareSpecies(index: number): boolean {
  let steps = building.get(index);
  if (!steps) building.set(index, (steps = buildSpecies(CHARACTERS[index])));
  const { done, value } = steps.next();
  if (!done) return false;
  const old = species.get(index);
  if (old) disposeParts(old);
  species.set(index, value);
  building.delete(index);
  return true;
}

const disposeParts = ({ body, detail, faces }: SpeciesParts): void => {
  for (const geometry of [body, detail, ...faces]) geometry?.dispose();
};

/** Solta as malhas mais antigas que ninguém usa: o elenco é grande demais para guardar todo. */
export function trimSpecies(used: Set<number>): void {
  for (const [index, parts] of species) {
    if (species.size <= SPARE_SPECIES) return;
    if (used.has(index)) continue;
    disposeParts(parts);
    species.delete(index);
  }
}

/** O nível de detalhe mudou: as malhas prontas servem até as novas chegarem. */
export const restartSpecies = (): void => building.clear();

export function clearSpecies(): void {
  for (const parts of species.values()) disposeParts(parts);
  species.clear();
  building.clear();
}

function* buildSpecies(character: Character): Generator<void, SpeciesParts> {
  const fineness = detailOf();
  const body = character.body();
  yield;
  const detail = character.detail();
  yield;
  const parts = detail ? [body, detail] : [body];
  yield* occlusionSteps(parts, occlusionDirections());
  const faces: BufferGeometry[] = [];
  for (const face of character.faces) {
    faces.push(faceGeometry(body, face));
    yield;
  }
  return {
    body,
    detail,
    faces,
    anchors: anchorsOf(character, parts),
    fineness,
  };
}

/** Lado da grade usada para achar o topo, e a distância entre os pontos dela. */
const TOP_CELLS = 28;
const TOP_REACH = 112;
const TOP_STEP = (TOP_REACH * 2) / TOP_CELLS;

function anchorsOf(character: Character, parts: BufferGeometry[]): Record<Slot, Anchor[]> {
  const depthAt = (x: number, y: number, pieces = parts) =>
    Math.max(
      ...pieces.map((part) =>
        frontRelief(part, { x, y, halfWidth: 4, halfHeight: 4 }, 2, -Infinity)(1, 1),
      ),
    );
  const upright: Anchor['rotation'] = [0, 0, 0];
  const [clipX, clipY] = character.clip;
  const clipDepth = depthAt(clipX, clipY);
  const heightAt = topOf(parts);
  const { rise = 2, single } = visageOf(character);
  return {
    hat: character.faces.flatMap((face) => {
      // Com mais de um rosto, o chapéu fica perto do dono.
      const highest = character.faces.length > 1 ? face.y + 95 * face.scale : Infinity;
      return hatSeat(face, highest, heightAt, depthAt) ?? [];
    }),
    // De lado só aparece um olho, e os óculos ficariam no vazio.
    eyes: character.faces
      .filter(() => !single)
      .map(({ x, y, scale }): Anchor => ({
        position: [x, y + rise * scale, depthAt(x, y + rise * scale, [parts[0]])],
        rotation: upright,
        scale,
      }))
      // Olho na ponta de haste não tem onde apoiar os óculos.
      .filter(({ position }) => position[2] > -Infinity),
    clip:
      clipDepth > 0
        ? [{ position: [clipX, clipY, clipDepth], rotation: [-0.35, 0.35, -0.45], scale: 1 }]
        : [],
    // Só onde ainda há corpo abaixo do rosto, sem um degrau no meio.
    neck: character.faces.flatMap(({ x, y, scale }): Anchor[] => {
      const below = y - 47 * scale;
      const [face, chest, belly, end] = [y, below, below - 10, below - 28 * scale].map((at) =>
        depthAt(x, at),
      );
      if (character.faces.length > 1 || Math.abs(face - chest) > 24 || belly + end === -Infinity) {
        return [];
      }
      const lean = Math.atan2(chest - belly, 10);
      return [{ position: [x, below, chest], rotation: [Math.min(0.7, lean), 0, 0], scale }];
    }),
  };
}

/** Altura do topo da malha em cada ponto, vista de cima. */
function topOf(parts: BufferGeometry[]): (x: number, z: number) => number {
  const region = { x: 0, y: 0, halfWidth: TOP_REACH, halfHeight: TOP_REACH };
  const reliefs = parts.map((part) => {
    const above = new BufferGeometry();
    above.setAttribute('position', part.getAttribute('position').clone());
    above.setIndex(part.index);
    above.rotateX(Math.PI / 2);
    return frontRelief(above, region, TOP_CELLS, -Infinity);
  });
  const cell = (value: number) =>
    Math.min(TOP_CELLS, Math.max(0, Math.round((value + TOP_REACH) / TOP_STEP)));
  return (x, z) => Math.max(...reliefs.map((relief) => relief(cell(x), cell(-z))));
}

/** Assento do chapéu: o ponto mais plano perto do alto da cabeça, inclinado como ela. */
function hatSeat(
  { x, y, scale }: Face,
  highest: number,
  heightAt: (x: number, z: number) => number,
  depthAt: (x: number, y: number) => number,
): Anchor | null {
  for (const shift of [0, -8, 8, -16, 16, -24, 24, -32, 32]) {
    const at = x + shift;
    const [left, right] = [heightAt(at - 16, 0), heightAt(at + 16, 0)];
    const sides = [left, right, heightAt(at, 8), heightAt(at, -8)];
    const lean = Math.atan2(right - left, 32);
    const seat = (left + right) / 2;
    // Um cabinho cabe dentro do chapéu; uma coroa de folhas, não.
    const inside = heightAt(at, 0) - seat;
    if (sides.includes(-Infinity) || Math.abs(lean) > 0.55 || inside > 36 || inside < -8) continue;
    if (seat < y + 24 * scale || seat > highest) continue;
    // Atrás de um braço de violão ou de uma chaminé, o chapéu sumiria.
    if (depthAt(at, seat + 20) > 20) continue;
    return {
      position: [at, seat + Math.min(4, Math.max(0, inside)), 0],
      rotation: [-0.08, 0, lean - 0.08 * Math.sign(shift || 1)],
      scale: Math.min(1.05, Math.max(0.55, scale * 1.1)),
    };
  }
  return null;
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

/** Um personagem pronto para dançar. `root` fica no chão; `pivot`, no centro dos giros. */
export class CharacterModel {
  readonly root = new Group();
  /** Não é um `Group`: um grupo aqui dentro anularia a ordem de desenho de `root`. */
  readonly pivot = new Object3D();
  private readonly texture: Texture;
  private readonly materials: Material[] = [];
  private readonly motion: Motion;
  /** Sombra das malhas que se deformam. */
  private readonly shadow?: Material;
  /** Enfeites, que acompanham o corpo sem se deformar. */
  private readonly worn: { mesh: Mesh; anchor: Anchor }[] = [];
  private readonly at = new Vector3();

  constructor(look: Look, graphics: SkinGraphics) {
    const character = CHARACTERS[look.species];
    const parts = speciesParts(look.species);
    this.root.add(this.pivot);
    this.pivot.position.y = 100;

    const { hueShift: hue, brightness, dew, markings } = look;
    const feel = feelOf(character);
    this.motion = new Motion(feel);
    const motion = this.motion.uniforms;
    const { wet } = feel;
    if (!graphics.economy) this.materials.push((this.shadow = motionShadow(motion)));
    this.add(
      parts.body,
      skinMaterial(character.skin, { hue, brightness, dew, wet, motion, graphics, markings }),
      0,
    );
    if (parts.detail) {
      this.add(
        parts.detail,
        skinMaterial(character.clean || character.trim ? trimSkin(character.trim) : FOLIAGE, {
          motion,
          graphics,
          markings,
        }),
        1,
      );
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
    if (look.face.visage.eyes === 'screen' && faceMaterial instanceof MeshStandardMaterial) {
      // Tela acesa: brilha até no escuro.
      faceMaterial.emissive.set('#ffffff');
      faceMaterial.emissiveMap = this.texture;
    }
    // O rosto é um adesivo sobre a pele, e se deforma junto com ela.
    faceMaterial.onBeforeCompile = (shader) => addMotion(shader, motion);
    faceMaterial.customProgramCacheKey = () => 'face';
    for (const face of parts.faces) this.add(face, faceMaterial, 2).castShadow = false;

    for (const slot of Object.keys(look.outfit) as Slot[]) {
      const piece = look.outfit[slot];
      const anchors = parts.anchors[slot];
      if (!piece || !anchors.length) continue;
      const material = skinMaterial(accessorySkin(piece.kind), { hue: piece.hue, graphics });
      for (const anchor of anchors) {
        const mesh = this.add(accessoryGeometry(piece.kind), material, 3);
        mesh.customDepthMaterial = undefined;
        mesh.scale.setScalar(anchor.scale);
        this.worn.push({ mesh, anchor });
      }
      // O conjunto continua cabendo no lugar que era só do corpo.
      if (slot === 'hat') this.pivot.scale.setScalar(HAT_FIT);
    }

    this.dress();
    this.root.traverse((object) => (object.frustumCulled = false));
  }

  /** Quanto o corpo achata e estica nos passos: metal quase nada, gelatina muito. */
  get squash(): number {
    return this.motion.feel.squash;
  }

  /** Balança a carne e as partes soltas. Depois de `root` e `pivot` estarem no lugar. `unit` é a
   * escala do personagem, sem os achatamentos do passo. */
  move(seconds: number, beat: number, vigor: number, unit: number, calm: boolean): void {
    const { root, pivot, motion, at } = this;
    at.copy(root.position).divideScalar(unit);
    motion.update(seconds, beat, vigor, at, pivot.quaternion, calm);
    this.dress();
  }

  /** Leva os enfeites para onde a carne foi. */
  private dress(): void {
    const { x: leanX, z: leanZ, w: wring } = this.motion.uniforms.uSoft.value;
    for (const {
      mesh,
      anchor: { position, rotation },
    } of this.worn) {
      const height = position[1] / 100;
      const slope = Math.max(0, height * 0.5 + 0.5);
      this.motion.carry(mesh.position.set(...position));
      mesh.rotation.set(
        rotation[0] + leanZ * slope,
        rotation[1] + wring * height,
        rotation[2] - leanX * slope,
      );
    }
  }

  express(expression: Expression): void {
    this.texture.offset.x = EXPRESSIONS.indexOf(expression) / EXPRESSIONS.length;
  }

  /** As malhas são da espécie e continuam em uso; só o que é deste personagem sai da memória. */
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
    mesh.customDepthMaterial = this.shadow;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}
