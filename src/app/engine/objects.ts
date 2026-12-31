import { BufferGeometry, InstancedBufferAttribute } from './geometry';
import type { Material } from './materials';
import { Color, Euler, Matrix4, Quaternion, Vector2, Vector3 } from './math';
import type { DepthTarget } from './textures';

let nextId = 0;

/** Quem desenha passa por aqui antes de cada objeto: serve para trocar um estado da placa. */
export interface Drawing {
  getContext(): WebGL2RenderingContext;
}

/** Um nó da cena: posição, giro e tamanho em relação ao pai. */
export class Object3D {
  readonly id = nextId++;
  name = '';
  parent: Object3D | null = null;
  readonly children: Object3D[] = [];
  readonly position = new Vector3();
  readonly rotation = new Euler();
  readonly quaternion = new Quaternion();
  readonly scale = new Vector3(1, 1, 1);
  /** Em relação ao pai e em relação à cena. */
  readonly matrix = new Matrix4();
  readonly matrixWorld = new Matrix4();
  /** Sem isto, `matrix` é de quem a escreve. */
  matrixAutoUpdate = true;
  visible = true;
  /** Ordem de desenho entre os irmãos; em um `Group`, vale para todos os de dentro. */
  renderOrder = 0;
  /** Nada é cortado pela borda da tela: a cena é do tamanho dela. */
  frustumCulled = true;
  castShadow = false;
  receiveShadow = false;
  onBeforeRender?: (renderer: Drawing) => void;
  readonly isGroup: boolean = false;

  constructor() {
    this.rotation.onChange = () => this.quaternion.setFromEuler(this.rotation, true);
  }

  add(...objects: Object3D[]): this {
    for (const object of objects) {
      object.removeFromParent();
      object.parent = this;
      this.children.push(object);
    }
    return this;
  }

  remove(...objects: Object3D[]): this {
    for (const object of objects) {
      const index = this.children.indexOf(object);
      if (index < 0) continue;
      this.children.splice(index, 1);
      object.parent = null;
    }
    return this;
  }

  removeFromParent(): this {
    this.parent?.remove(this);
    return this;
  }

  clear(): this {
    for (const child of this.children) child.parent = null;
    this.children.length = 0;
    return this;
  }

  traverse(visit: (object: Object3D) => void): void {
    visit(this);
    for (const child of this.children) child.traverse(visit);
  }

  updateMatrix(): void {
    this.matrix.compose(this.position, this.quaternion, this.scale);
  }

  /** Recalcula este nó e todos os de dentro. */
  updateMatrixWorld(): void {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
    else this.matrixWorld.copy(this.matrix);
    const { children } = this;
    for (let index = 0; index < children.length; index++) children[index].updateMatrixWorld();
  }
}

/** Junta objetos; a ordem de desenho do grupo vale para todos os de dentro. */
export class Group extends Object3D {
  override readonly isGroup = true;
}

export class Scene extends Object3D {
  /** Força dos reflexos do estúdio e giro deles em volta do eixo vertical, em radianos. */
  environmentIntensity = 0;
  readonly environmentRotation = { y: 0 };
}

export class Mesh<
  G extends BufferGeometry = BufferGeometry,
  M extends Material = Material,
> extends Object3D {
  /** Na sombra, no lugar do material de profundidade comum: é de quem se deforma. */
  customDepthMaterial?: Material;

  constructor(
    public geometry: G,
    public material: M,
  ) {
    super();
  }
}

/** A mesma malha desenhada muitas vezes em uma chamada só, cada cópia com lugar e cor. */
export class InstancedMesh<
  G extends BufferGeometry = BufferGeometry,
  M extends Material = Material,
> extends Mesh<G, M> {
  readonly instanceMatrix: InstancedBufferAttribute;
  instanceColor: InstancedBufferAttribute | null = null;
  /** Quantas cópias são desenhadas. */
  count: number;
  readonly onDispose = new Set<() => void>();

  constructor(
    geometry: G,
    material: M,
    readonly capacity: number,
  ) {
    super(geometry, material);
    this.count = capacity;
    this.instanceMatrix = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    this.instanceMatrix.dynamic = true;
    for (let index = 0; index < capacity; index++) {
      this.instanceMatrix.array[index * 16] = 1;
      this.instanceMatrix.array[index * 16 + 5] = 1;
      this.instanceMatrix.array[index * 16 + 10] = 1;
      this.instanceMatrix.array[index * 16 + 15] = 1;
    }
  }

  setMatrixAt(index: number, matrix: Matrix4): void {
    this.instanceMatrix.array.set(matrix.elements, index * 16);
  }

  getMatrixAt(index: number, matrix: Matrix4): void {
    matrix.fromArray(this.instanceMatrix.array, index * 16);
  }

  getColorAt(index: number, color: Color): void {
    const array = this.instanceColor?.array;
    if (array) color.setRGB(array[index * 3], array[index * 3 + 1], array[index * 3 + 2]);
  }

  setColorAt(index: number, color: Color): void {
    if (!this.instanceColor) {
      const colors = new Float32Array(this.capacity * 3).fill(1);
      this.instanceColor = new InstancedBufferAttribute(colors, 3);
      this.instanceColor.dynamic = true;
    }
    const { array } = this.instanceColor;
    array[index * 3] = color.r;
    array[index * 3 + 1] = color.g;
    array[index * 3 + 2] = color.b;
  }

  dispose(): void {
    for (const release of this.onDispose) release();
    this.onDispose.clear();
  }
}

/** Um ponto por vértice, do tamanho que o shader escolher. */
export class Points<
  G extends BufferGeometry = BufferGeometry,
  M extends Material = Material,
> extends Mesh<G, M> {
  readonly isPoints = true;
}

export class Camera extends Object3D {
  readonly projectionMatrix = new Matrix4();
  /** Da cena para a câmera. */
  readonly matrixWorldInverse = new Matrix4();
  near = 0.1;
  far = 2000;

  updateProjectionMatrix(): void {
    // Cada tipo de câmera sabe a sua.
  }
}

export class PerspectiveCamera extends Camera {
  constructor(
    /** Abertura vertical, em graus. */
    public fov = 50,
    public aspect = 1,
  ) {
    super();
    this.updateProjectionMatrix();
  }

  override updateProjectionMatrix(): void {
    const top = this.near * Math.tan((this.fov * Math.PI) / 360);
    const right = top * this.aspect;
    this.projectionMatrix.makePerspective(-right, right, top, -top, this.near, this.far);
  }

  copy(camera: PerspectiveCamera, _deep = false): this {
    this.fov = camera.fov;
    this.aspect = camera.aspect;
    this.near = camera.near;
    this.far = camera.far;
    this.position.copy(camera.position);
    this.rotation.copy(camera.rotation);
    this.scale.copy(camera.scale);
    this.projectionMatrix.copy(camera.projectionMatrix);
    return this;
  }
}

export class OrthographicCamera extends Camera {
  left = -1;
  right = 1;
  top = 1;
  bottom = -1;

  constructor() {
    super();
    this.updateProjectionMatrix();
  }

  override updateProjectionMatrix(): void {
    const { left, right, top, bottom, near, far } = this;
    this.projectionMatrix.makeOrthographic(left, right, top, bottom, near, far);
  }
}

export class Light extends Object3D {
  readonly color: Color;

  constructor(
    color: string | number = '#ffffff',
    public intensity = 1,
  ) {
    super();
    this.color = new Color(color);
  }

  dispose(): void {
    // Só as luzes com sombra têm o que soltar.
  }
}

/** Luz do céu e do chão: clareia mais quem olha para cima. */
export class HemisphereLight extends Light {
  readonly groundColor: Color;

  constructor(sky: string | number, ground: string | number, intensity = 1) {
    super(sky, intensity);
    this.groundColor = new Color(ground);
    this.position.set(0, 1, 0);
  }
}

/** Sombra de uma luz: o mapa de profundidade visto de onde ela está. */
export class LightShadow<C extends Camera = Camera> {
  readonly mapSize = new Vector2(512, 512);
  /** Largura da penumbra, em pixels do mapa. */
  radius = 1;
  /** Quanto a sombra escurece, de 0 a 1. */
  intensity = 1;
  bias = 0;
  /** Afasta a leitura ao longo da normal: evita a sombra riscada da própria superfície. */
  normalBias = 0;
  /** Desligada, a sombra fica como está. */
  autoUpdate = true;
  /** Mapa na placa de vídeo; `null` pede um novo. */
  map: DepthTarget | null = null;
  /** Da cena para o mapa, em coordenadas de 0 a 1. */
  readonly matrix = new Matrix4();

  constructor(readonly camera: C) {}
}

/** Luz paralela, como a do sol: vem de `position` em direção a `target`. */
export class DirectionalLight extends Light {
  readonly target = new Object3D();
  readonly shadow = new LightShadow(new OrthographicCamera());

  override dispose(): void {
    this.shadow.map?.dispose();
    this.shadow.map = null;
  }
}

/** Holofote: um cone de luz de `position` para `target`. */
export class SpotLight extends Light {
  readonly target = new Object3D();
  readonly shadow = new LightShadow(new PerspectiveCamera(50, 1));

  constructor(
    color: string | number = '#ffffff',
    intensity = 1,
    /** Alcance; 0 é sem limite. */
    public distance = 0,
    /** Meia abertura do cone, em radianos. */
    public angle = Math.PI / 3,
    /** Quanto da borda é penumbra, de 0 a 1. */
    public penumbra = 0,
    /** Queda da luz com a distância; 0 é nenhuma. */
    public decay = 2,
  ) {
    super(color, intensity);
  }

  override dispose(): void {
    this.shadow.map?.dispose();
    this.shadow.map = null;
  }
}
