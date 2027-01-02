import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  Euler,
  Group,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshVertexLitMaterial,
  Object3D,
  OneFactor,
  Quaternion,
  Texture,
  Vector3,
  ZeroFactor,
} from '../engine';
import {
  Slot,
  accessoryGeometry,
  accessoryKeys,
  accessorySkin,
  adoptAccessory,
} from './accessories';
import { sliceDepth } from './depth';
import { EXPRESSIONS, Expression, FACE_REACH, createFaceTexture } from './faces';
import { CHARACTERS, isDark, isEdible } from './cast';
import { Character, Face } from './character';
import { frontRelief } from './geometry';
import { follow, hasArms, swivel, trickNear } from './limbs';
import { Look } from './looks';
import { ArmPose, Motion, addMotion, isShift, motionShadow, trickShare } from './motion';
import { feelOf, visageOf } from './natures';
import { finishOf, occlusionDirections, occlusionSteps } from './occlusion';
import { PackedGeometry, pack, unpack } from './packing';
import { settlePalette } from './palette';
import { FOLIAGE, SkinGraphics, skinMaterial, trimSkin } from './skin';
import { TONES } from './tones';
import { BodyMove, Trick, bodyMove, trickArms, trickOf, trickProgress } from './tricks';

const FACE_CELLS = 28;
/** Distância entre o rosto e a casca, para os dois não disputarem o mesmo pixel. */
const FACE_LIFT = 0.8;
/**
 * Cosseno do ângulo entre a casca e quem olha em que o rosto começa a aparecer e em que já está
 * inteiro: some só a mais de 80 graus, quando o traço já é um risco.
 */
const FACE_EDGE = ['0.05', '0.17'];
/** De um olho só: degrau a partir do qual a malha já é de outra parte do corpo. */
const SPILL = 14;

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
  /** Altura do ponto mais baixo: é onde ele pisa. */
  sole: number;
  armed: boolean;
  /** Detalhe e oclusão com que as malhas foram feitas. */
  finish: string;
}

interface Anchor {
  position: [x: number, y: number, z: number];
  rotation: [x: number, y: number, z: number];
  scale: number;
  /** Parte em que o enfeite se apoia, quando ela sai do lugar no número do personagem. */
  ride?: { root: number[]; way: number[] } | null;
  /** Quanto a armação dos óculos se curva para trás nas pontas. */
  wrap?: number;
  /** Só há corpo para uma gravata-borboleta: a comprida ficaria pendurada no ar. */
  short?: boolean;
}

const species = new Map<number, SpeciesParts>();
const building = new Map<number, Generator<void, SpeciesParts>>();

/** Há malha para estrear, mesmo que de outro nível de detalhe? */
export const isBuilt = (index: number): boolean => species.has(index);

/** A malha já está pronta? Montar na hora da estreia engasga aparelho fraco. */
export const isReady = (index: number): boolean => species.get(index)?.finish === finishOf();

/** Malhas da espécie, montadas uma vez e usadas por todos os personagens dela. */
export function speciesParts(index: number): SpeciesParts {
  for (;;) {
    const parts = species.get(index);
    if (parts) return parts;
    stepSpecies(index);
  }
}

/** Monta agora, de uma vez, com o detalhe atual. Para quem não pode esperar. */
export function finishSpecies(index: number): void {
  while (!isReady(index)) stepSpecies(index);
}

/** Adianta uma etapa da montagem na própria página. Devolve se acabou. */
function stepSpecies(index: number): boolean {
  let steps = building.get(index);
  if (!steps) building.set(index, (steps = buildSpecies(CHARACTERS[index])));
  const { done, value } = steps.next();
  if (!done) return false;
  building.delete(index);
  settle(index, value);
  return true;
}

function settle(index: number, parts: SpeciesParts): void {
  const old = species.get(index);
  if (old) disposeParts(old);
  species.set(index, parts);
}

/**
 * Adianta a montagem e devolve se a malha está pronta. Com ajudantes, ela é feita fora da
 * página, e o show não perde nenhum quadro com isso; sem eles, uma etapa por chamada.
 */
export function prepareSpecies(index: number): boolean {
  if (!buildsApart()) return stepSpecies(index);
  if (isReady(index)) return true;
  const finish = finishOf();
  if (asked.get(index) !== finish) {
    asked.set(index, finish);
    wanted.push(index);
  }
  dispatch();
  return false;
}

/** Quem chegou dos ajudantes desde a última pergunta: os personagens dele devem ser refeitos. */
export const takeArrival = (): number | undefined => arrivals.pop();

interface PackedSpecies extends Omit<SpeciesParts, 'body' | 'detail' | 'faces'> {
  body: PackedGeometry;
  detail: PackedGeometry | null;
  faces: PackedGeometry[];
}

/** Pedido a um ajudante. O acabamento vai junto: lá, ele tem o próprio estado. */
export type HelperOrder = { finish: string } & ({ index: number } | { accessory: string });

export type HelperDelivery = { finish: string } & (
  { index: number; parts: PackedSpecies } | { accessory: string; geometry: PackedGeometry }
);

/** Monta a espécie inteira e a embala para viajar entre o ajudante e a página. */
export function packSpecies(index: number): { parts: PackedSpecies; buffers: ArrayBuffer[] } {
  const steps = buildSpecies(CHARACTERS[index]);
  let step = steps.next();
  while (!step.done) step = steps.next();
  const buffers: ArrayBuffer[] = [];
  const { body, detail, faces, ...rest } = step.value;
  return {
    parts: {
      ...rest,
      body: pack(body, buffers),
      detail: detail && pack(detail, buffers),
      faces: faces.map((face) => pack(face, buffers)),
    },
    buffers,
  };
}

/** Pede aos ajudantes todos os acessórios: a primeira montagem de cada um é cara. */
export function prepareAccessories(): void {
  if (!buildsApart()) return;
  wantedAccessories.length = 0;
  wantedAccessories.push(...accessoryKeys());
  dispatch();
}

/** Ajudantes: `undefined` enquanto ninguém pediu nada, `null` se o aparelho não os aceita. */
let helpers: Worker[] | null | undefined;
const idle: Worker[] = [];
/** Fila de quem falta montar, e o acabamento pedido para cada um. */
const wanted: number[] = [];
const asked = new Map<number, string>();
/** Acessórios que faltam: só depois dos personagens, que têm hora para entrar. */
const wantedAccessories: string[] = [];
const arrivals: number[] = [];

/** A montagem acontece fora da página? Dentro de outro ajudante (o do vídeo), não. */
export function buildsApart(): boolean {
  if (helpers === undefined) helpers = hireHelpers();
  return helpers !== null;
}

let mostHelpers = 2;
/** Quantos ajudantes a memória do aparelho permite; zero monta tudo na página. Antes da cena. */
export function limitHelpers(most: number): void {
  mostHelpers = most;
}

function hireHelpers(): Worker[] | null {
  if (typeof Worker === 'undefined' || typeof document === 'undefined' || !mostHelpers) return null;
  try {
    const count = Math.min(mostHelpers, (navigator.hardwareConcurrency || 2) >= 4 ? 2 : 1);
    const hired = Array.from({ length: count }, () => {
      const helper = new Worker(new URL('./species.worker', import.meta.url), { type: 'module' });
      helper.onmessage = ({ data }: MessageEvent<HelperDelivery>) => {
        idle.push(helper);
        receive(data);
        dispatch();
      };
      // Navegador antigo, como o da TV, não carrega o ajudante: a página volta a montar.
      helper.onerror = (event) => {
        // Não é erro do site: o show segue igual, só sem a ajuda.
        event.preventDefault();
        dismissHelpers();
      };
      return helper;
    });
    idle.push(...hired);
    return hired;
  } catch {
    return null;
  }
}

function dismissHelpers(): void {
  for (const helper of helpers ?? []) helper.terminate();
  helpers = null;
  idle.length = wanted.length = wantedAccessories.length = 0;
  asked.clear();
}

function dispatch(): void {
  while (idle.length && wanted.length) {
    const index = wanted.shift()!;
    const finish = asked.get(index);
    if (finish === undefined) continue;
    idle.pop()!.postMessage({ index, finish } satisfies HelperOrder);
  }
  while (idle.length && wantedAccessories.length) {
    const accessory = wantedAccessories.shift()!;
    idle.pop()!.postMessage({ accessory, finish: finishOf() } satisfies HelperOrder);
  }
}

function receive(delivery: HelperDelivery): void {
  const { finish } = delivery;
  if ('accessory' in delivery) {
    if (finish === finishOf()) adoptAccessory(delivery.accessory, delivery.geometry);
    return;
  }
  const { index, parts } = delivery;
  // O detalhe mudou no caminho, ou ninguém mais quer esta malha.
  if (asked.get(index) !== finish) return;
  asked.delete(index);
  if (finish !== finishOf()) return;
  const { body, detail, faces, ...rest } = parts;
  settle(index, {
    ...rest,
    body: unpack(body),
    detail: detail && unpack(detail),
    faces: faces.map(unpack),
  });
  arrivals.push(index);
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
export function restartSpecies(): void {
  building.clear();
  wanted.length = wantedAccessories.length = 0;
  asked.clear();
}

export function clearSpecies(): void {
  for (const parts of species.values()) disposeParts(parts);
  species.clear();
  restartSpecies();
  arrivals.length = 0;
}

function* buildSpecies(character: Character): Generator<void, SpeciesParts> {
  const finish = finishOf();
  const body = character.body();
  yield;
  const detail = character.detail();
  if (detail)
    settlePalette(detail, isEdible(character) ? (TONES[character.name] ?? null) : undefined);
  yield;
  const parts = detail ? [body, detail] : [body];
  yield* occlusionSteps(parts, occlusionDirections());
  const faces: BufferGeometry[] = [];
  for (const face of character.faces) {
    const geometry = faceGeometry(body, face, character.profile !== undefined);
    const position = geometry.getAttribute('position');
    const center = Math.floor(position.count / 2);
    // Rosto na tampa ou na ervilha que pula vai junto com ela.
    follow(
      geometry,
      trickNear([body], position.getX(center), position.getY(center), position.getZ(center)),
    );
    faces.push(geometry);
    if (character.profile !== undefined) faces.push(otherSide(geometry, character.profile));
    yield;
  }
  yield;
  const anchors = anchorsOf(character, parts);
  // Cada apoio percorre a malha inteira: poucos por etapa, para nenhuma delas engasgar o show.
  let settled = 0;
  for (const anchor of Object.values(anchors).flat()) {
    if (settled++ % 3 === 0) yield;
    anchor.ride = trickNear(parts, ...anchor.position);
  }
  return {
    body,
    detail,
    faces,
    anchors,
    sole: Math.min(...parts.map(lowest)),
    armed: parts.some(hasArms),
    finish,
  };
}

const lowest = (geometry: BufferGeometry): number => {
  const position = geometry.getAttribute('position');
  let low = Infinity;
  for (let index = 0; index < position.count; index++) low = Math.min(low, position.getY(index));
  return low;
};

/** Curva da armação, em poucos tamanhos: cada um é uma malha. */
const MOST_WRAP = 24;
const wrapOf = (drop: number) => Math.min(MOST_WRAP, Math.max(0, Math.round(drop / 6) * 6));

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
  const { rise = 2, single, eyes } = visageOf(character);
  return {
    hat: character.faces.flatMap((face) => {
      // Com mais de um rosto, o chapéu fica perto do dono.
      const highest = character.faces.length > 1 ? face.y + 95 * face.scale : Infinity;
      return hatSeat(face, highest, heightAt, depthAt) ?? [];
    }),
    // De lado só aparece um olho, e os óculos ficariam no vazio.
    eyes: character.faces
      // O visor do robô já é o que ele tem nos olhos.
      .filter(() => !single && eyes !== 'screen')
      .map(({ x, y, scale }): Anchor => {
        const middle = y + rise * scale;
        // Olho saltado, como o do sapo, fica à frente do meio do rosto.
        const depths = [0, -24, 24].map((away) => depthAt(x + away * scale, middle, [parts[0]]));
        const depth = depths[0] > -Infinity ? Math.max(...depths) : -Infinity;
        // A armação acompanha a curva do rosto e as hastes entram na cabeça.
        const edge = Math.min(...[-46, 46].map((away) => depthAt(x + away * scale, middle)));
        const drop = edge > -Infinity ? (depth - edge) / scale : MOST_WRAP;
        return { position: [x, middle, depth], rotation: upright, scale, wrap: wrapOf(drop) };
      })
      // Olho na ponta de haste não tem onde apoiar os óculos.
      .filter(({ position }) => position[2] > -Infinity),
    clip:
      clipDepth > 0
        ? [{ position: [clipX, clipY, clipDepth], rotation: [-0.35, 0.35, -0.45], scale: 1 }]
        : [],
    neck:
      character.neck !== undefined
        ? collarOf(character.neck, depthAt)
        : character.faces.flatMap(({ x, y, scale }): Anchor[] => {
            // Só onde ainda há corpo abaixo do rosto, sem um degrau no meio.
            const below = y - 47 * scale;
            const [face, chest, belly, end] = [y, below, below - 10, below - 28 * scale].map((at) =>
              depthAt(x, at),
            );
            if (
              character.faces.length > 1 ||
              Math.abs(face - chest) > 24 ||
              belly + end === -Infinity
            ) {
              return [];
            }
            const lean = Math.atan2(chest - belly, 10);
            const short = depthAt(x, below - 42 * scale) === -Infinity;
            return [
              { position: [x, below, chest], rotation: [Math.min(0.7, lean), 0, 0], scale, short },
            ];
          }),
  };
}

/** Gravata no pescoço marcado, encostada no peito e inclinada como ele. */
function collarOf(
  neck: NonNullable<Character['neck']> | null,
  depthAt: (x: number, y: number) => number,
): Anchor[] {
  if (!neck) return [];
  const [x, y, scale = 0.86] = neck;
  const chest = depthAt(x, y),
    belly = depthAt(x, y - 10);
  if (chest === -Infinity) return [];
  const lean = belly === -Infinity ? 0 : Math.atan2(chest - belly, 10);
  return [
    { position: [x, y, chest], rotation: [Math.min(0.7, Math.max(-0.5, lean)), 0, 0], scale },
  ];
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
    const left = heightAt(at - 16, 0),
      right = heightAt(at + 16, 0);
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
function faceGeometry(body: BufferGeometry, face: Face, single: boolean): BufferGeometry {
  const reach = FACE_REACH * 0.96;
  const half = reach * face.scale;
  const region = { x: face.x, y: face.y, halfWidth: half, halfHeight: half };
  const relief = frontRelief(body, region, FACE_CELLS);
  const side = FACE_CELLS + 1;
  const middle = relief(FACE_CELLS / 2, FACE_CELLS / 2);
  /** Olho em calombo não escorre para a cabeça que está lá atrás. */
  const spills = (row: number, column: number) =>
    single && Math.abs(relief(column, row) - middle) > SPILL;
  const positions = new Float32Array(side * side * 3);
  const uvs = new Float32Array(side * side * 2);
  const indices: number[] = [];

  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const u = (column / FACE_CELLS) * 2 - 1,
        v = (row / FACE_CELLS) * 2 - 1;
      const vertex = row * side + column;
      positions.set(
        [face.x + u * half, face.y + v * half, relief(column, row) + FACE_LIFT],
        vertex * 3,
      );
      uvs.set([(u * 0.96 + 1) / 2, (v * 0.96 + 1) / 2], vertex * 2);
      if (row < FACE_CELLS && column < FACE_CELLS && !spills(row, column)) {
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

/** O mesmo rosto, no outro lado de um corpo simétrico que está virado em `turned`. */
function otherSide(face: BufferGeometry, turned: number): BufferGeometry {
  const geometry = swivel(face.clone(), -turned).scale(1, 1, -1);
  const { array } = geometry.index!;
  for (let at = 0; at < array.length; at += 3) {
    [array[at], array[at + 1]] = [array[at + 1], array[at]];
  }
  geometry.computeVertexNormals();
  return swivel(geometry, turned);
}

/** Um personagem pronto para dançar. `root` fica no chão; `pivot`, no centro dos giros. */
export class CharacterModel {
  readonly root = new Group();
  /** Último quadro em que esteve em cena. */
  seenAt = 0;
  /** Altura dos pés, do centro da tela para cima. */
  foot = 0;
  private readonly body: BodyMove = {
    x: 0,
    y: 0,
    wide: 1,
    tall: 1,
    tiltX: 0,
    tiltY: 0,
    tiltZ: 0,
    lively: 0,
  };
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
  private readonly back = new Quaternion();
  private readonly shift = new Vector3();
  private readonly hinge = new Vector3();
  private readonly tilt = new Euler();
  private readonly rigid = new Matrix4();
  private readonly step = new Matrix4();
  private readonly sole: number;
  /** Se tem braços. */
  readonly armed: boolean;
  private readonly trick: Trick;
  /** De quem é a vez de se exibir: cada um faz o seu número em uma hora. */
  private readonly turn: number;
  private progress = 0;
  private lively = 0;
  private fit = 1;

  constructor(look: Look, graphics: SkinGraphics) {
    const character = CHARACTERS[look.species];
    const parts = speciesParts(look.species);
    this.sole = parts.sole;
    this.armed = parts.armed;
    this.trick = trickOf(character);
    this.turn = Math.floor(look.timeOffset);
    this.root.add(this.pivot);
    this.pivot.position.y = 100;

    const { hueShift: hue, brightness, dew, markings } = look;
    const feel = feelOf(character);
    this.motion = new Motion(feel);
    const motion = this.motion.uniforms;
    const { wet } = feel;
    const rim = isDark(look.species) ? 1 : 0;
    if (!graphics.economy) this.materials.push((this.shadow = motionShadow(motion)));
    this.add(
      parts.body,
      skinMaterial(character.skin, { hue, brightness, dew, wet, motion, graphics, markings, rim }),
      0,
    );
    if (parts.detail) {
      this.add(
        parts.detail,
        skinMaterial(character.clean || character.trim ? trimSkin(character.trim) : FOLIAGE, {
          hue,
          brightness,
          motion,
          graphics,
          markings,
          rim,
        }),
        1,
      );
    }

    this.texture = createFaceTexture(look.face, graphics.detail < 1 ? 384 : 512);
    const decal = {
      map: this.texture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    };
    const faceMaterial = graphics.economy
      ? new MeshBasicMaterial({
          ...decal,
          toneMapped: false,
          // A transparência do desenho guarda a profundidade do corpo: o rosto não mexe nela.
          blending: CustomBlending,
          blendSrcAlpha: ZeroFactor,
          blendDstAlpha: OneFactor,
        })
      : // Fosco: um reflexo forte em cima do traço apagaria o rosto.
        new (graphics.simple ? MeshVertexLitMaterial : MeshStandardMaterial)({
          ...decal,
          roughness: 0.7,
        });
    if (look.face.visage.eyes === 'screen' && !(faceMaterial instanceof MeshBasicMaterial)) {
      // Tela acesa: brilha até no escuro.
      faceMaterial.emissive.set('#ffffff');
      faceMaterial.emissiveMap = this.texture;
    }
    // O rosto é um adesivo sobre a pele, e se deforma junto com ela.
    faceMaterial.onBeforeCompile = (shader) => {
      addMotion(shader, motion);
      // O rosto fica até sair de vista de verdade: só some o pedaço que já está de perfil para
      // quem olha, onde o adesivo, que fica um pouco acima da casca, apareceria solto na beirada.
      // Apagar o rosto inteiro pelo lado para onde o corpo olha fazia ele sumir cedo, a uns 55
      // graus, e até de frente: a conta não via a torção da carne, o giro da cabeça nem a
      // perspectiva de quem dança no canto da tela.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        gl_FragColor.a *= smoothstep(${FACE_EDGE[0]}, ${FACE_EDGE[1]}, abs(dot(normalize(vNormal), normalize(vViewPosition))));`,
      );
      if (!graphics.economy) return;
      // O desenho já sai nas cores da tela, como a casca.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <colorspace_fragment>',
        'gl_FragColor = sRGBTransferOETF(gl_FragColor);',
      );
    };
    for (const face of parts.faces) this.add(face, faceMaterial, 2).castShadow = false;

    for (const slot of Object.keys(look.outfit) as Slot[]) {
      const piece = look.outfit[slot];
      const anchors = parts.anchors[slot];
      if (!piece || !anchors.length) continue;
      const material = skinMaterial(accessorySkin(piece.kind), { hue: piece.hue, graphics });
      for (const anchor of anchors) {
        const kind = anchor.short ? 'bowTie' : piece.kind;
        const mesh = this.add(accessoryGeometry(kind, anchor.wrap), material, 3);
        mesh.customDepthMaterial = undefined;
        mesh.matrixAutoUpdate = false;
        this.worn.push({ mesh, anchor });
      }
      // O conjunto continua cabendo no lugar que era só do corpo.
      if (slot === 'hat') this.fit = HAT_FIT;
    }
    this.pivot.scale.setScalar(this.fit);

    this.dress();
    this.root.traverse((object) => (object.frustumCulled = false));
  }

  /** Do chão de `root` até a parte mais baixa do corpo: os baixinhos não encostam sozinhos. */
  get gap(): number {
    return 100 + this.sole * this.pivot.scale.y;
  }

  /**
   * O número do personagem, por cima da dança. Chamado com `pivot` já girado pelo passo, e antes
   * de `gap` e `move`.
   */
  perform(beat: number, calm: boolean): void {
    const { pivot, trick, fit } = this;
    this.progress = calm ? 0 : trickProgress(trick, beat, this.turn);
    const move = bodyMove(trick, this.progress, this.body);
    this.lively = move.lively;
    pivot.position.set(move.x, 100 + move.y, 0);
    pivot.scale.set(fit * move.wide, fit * move.tall, fit * move.wide);
    if (this.progress > 0) {
      pivot.rotation.x += move.tiltX;
      pivot.rotation.y += move.tiltY;
      pivot.rotation.z += move.tiltZ;
    }
  }

  /** Tamanho do corpo em repouso. */
  get stature(): number {
    return this.fit;
  }

  /** Quanto do número já foi feito, de 0 a 1. */
  get performed(): number {
    return this.progress;
  }

  /** Assume uma pose parada, virada para `yaw`: é a que o desenho em 2D copia. */
  strike(yaw: number, beat: number, trick: number, arms: readonly ArmPose[]): void {
    const { pivot, motion } = this;
    pivot.position.set(0, 100, 0);
    pivot.scale.setScalar(this.fit);
    pivot.rotation.set(0.05, yaw, 0);
    motion.hold(
      beat,
      trickArms(this.trick, trick, arms),
      trick,
      bodyMove(this.trick, trick).lively,
    );
    this.dress();
  }

  /** Quanto o corpo achata e estica nos passos: metal quase nada, gelatina muito. */
  get squash(): number {
    return this.motion.feel.squash;
  }

  /** Balança a carne e as partes soltas. Depois de `root` e `pivot` estarem no lugar. `unit` é a
   * escala do personagem, sem os achatamentos do passo. */
  move(
    seconds: number,
    beat: number,
    vigor: number,
    unit: number,
    calm: boolean,
    arms?: readonly ArmPose[],
  ): void {
    const { root, pivot, motion, at } = this;
    at.copy(root.position).divideScalar(unit);
    const { progress, trick, lively } = this;
    const pose = arms && trickArms(trick, progress, arms);
    motion.update(seconds, beat, vigor, at, pivot.quaternion, calm, pose, progress, lively);
    this.dress();
  }

  /** Leva os enfeites para onde a carne foi. */
  private dress(): void {
    const { uSoft, uTrick } = this.motion.uniforms;
    const { x: leanX, z: leanZ, w: wring } = uSoft.value;
    // O passo achata o corpo, até no meio de um giro. O enfeite é duro: desfaz o achatamento e
    // guarda só o tamanho, senão os óculos ficariam tortos.
    const { rigid, step, pivot, root } = this;
    const tall = root.scale.y,
      wide = root.scale.x;
    const size = Math.sqrt(tall * wide * pivot.scale.x * pivot.scale.y);
    this.back.copy(pivot.quaternion).invert();
    rigid
      .makeScale(1 / pivot.scale.x, 1 / pivot.scale.y, 1 / pivot.scale.z)
      .multiply(step.makeRotationFromQuaternion(this.back))
      .multiply(step.makeScale(size / wide, size / tall, size / wide))
      .multiply(step.makeRotationFromQuaternion(pivot.quaternion));
    for (let index = 0; index < this.worn.length; index++) {
      const { mesh, anchor } = this.worn[index];
      const { position, rotation, ride, scale } = anchor;
      const height = position[1] / 100;
      const slope = Math.max(0, height * 0.5 + 0.5);
      mesh.position.set(position[0], position[1], position[2]);
      let tip = 0;
      if (ride) {
        const { way, root: base } = ride;
        const kind = way[3];
        const share = trickShare(kind, uTrick.value.x, uTrick.value.y) * base[3];
        this.shift.set(way[0], way[1], way[2]).multiplyScalar(share);
        if (isShift(kind)) mesh.position.add(this.shift);
        else {
          tip = this.shift.x;
          mesh.position.sub(this.hinge.set(base[0], base[1], base[2]));
          mesh.position.applyEuler(this.tilt.setFromVector3(this.shift)).add(this.hinge);
        }
      }
      this.motion.carry(mesh.position);
      mesh.rotation.set(
        rotation[0] + leanZ * slope + tip,
        rotation[1] + wring * height,
        rotation[2] - leanX * slope,
      );
      mesh.matrix
        .copy(rigid)
        .multiply(step.makeRotationFromEuler(mesh.rotation))
        .scale(this.shift.setScalar(scale))
        .setPosition(mesh.position);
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
