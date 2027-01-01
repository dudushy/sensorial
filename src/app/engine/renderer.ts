import { BufferAttribute, BufferGeometry } from './geometry';
import {
  AdditiveBlending,
  BlendFactor,
  CustomBlending,
  DoubleSide,
  IUniform,
  LitMaterial,
  Material,
  MeshDepthMaterial,
  NoBlending,
  NormalBlending,
  ShaderMaterial,
  ShaderSource,
  Uniforms,
} from './materials';
import { Color, Matrix3, Matrix4, SRGBColorSpace, Vector2, Vector3, Vector4 } from './math';
import {
  Camera,
  DirectionalLight,
  Drawing,
  HemisphereLight,
  InstancedMesh,
  Light,
  LightShadow,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Points,
  Scene,
  SpotLight,
} from './objects';
import { PlaneGeometry } from './primitives';
import {
  LightSetup,
  Variant,
  fragmentPrefix,
  litChunks,
  litSource,
  resolveIncludes,
  vertexPrefix,
} from './shaders';
import {
  DepthTarget,
  HalfFloatType,
  LinearMipmapLinearFilter,
  RenderTarget,
  RepeatWrapping,
  Texture,
} from './textures';

type GL = WebGL2RenderingContext;

const MAX_SPOTS = 8;
/** Lugares fixos dos atributos que todo programa conhece. */
const FIXED_ATTRIBUTES = ['position', 'normal', 'uv', 'color', 'instanceMatrix'];
const INSTANCE_COLOR_SLOT = 8;

/** Um desenho da lista do quadro. */
export interface RenderItem {
  id: number;
  object: Mesh;
  material: Material;
  groupOrder: number;
  renderOrder: number;
  z: number;
}

type Sort = (a: RenderItem, b: RenderItem) => number;

const backToFront: Sort = (a, b) =>
  a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || b.z - a.z || a.id - b.id;

const frontToBack: Sort = (a, b) =>
  a.groupOrder - b.groupOrder ||
  a.renderOrder - b.renderOrder ||
  a.material.id - b.material.id ||
  a.z - b.z ||
  a.id - b.id;

/** Quase tudo já chega em ordem do quadro anterior: a inserção resolve sem gastar memória. */
function sortItems(items: RenderItem[], count: number, order: Sort): void {
  for (let index = 1; index < count; index++) {
    const item = items[index];
    let at = index - 1;
    while (at >= 0 && order(items[at], item) > 0) {
      items[at + 1] = items[at];
      at--;
    }
    items[at + 1] = item;
  }
}

interface BufferState {
  buffer: WebGLBuffer;
  version: number;
  bytes: number;
}

interface GeometryState {
  entries: { name: string; attribute: BufferAttribute; state: BufferState }[];
  index: { attribute: BufferAttribute; state: BufferState; type: number } | null;
  vaos: Map<number, WebGLVertexArrayObject>;
}

interface InstanceState {
  matrix: BufferState;
  color: BufferState | null;
}

interface Slot {
  name: string;
  location: WebGLUniformLocation;
  set: (value: unknown) => void;
}

interface Program {
  id: number;
  handle: WebGLProgram;
  /** Valores que vêm do material, pelo nome. */
  slots: Slot[];
  /** Valores que o motor preenche. */
  own: Record<string, WebGLUniformLocation | undefined>;
  attributes: { name: string; location: number }[];
  /** Unidade de textura de cada sombra de holofote. */
  spotMaps: number[];
  sunMap: number;
  /** Última chamada de `render` em que recebeu as luzes e a câmera. */
  stamp: number;
  material: Material | null;
}

interface Compiled {
  program: Program;
  bindings: { slot: Slot; uniform: IUniform }[];
}

interface MaterialState {
  source: ShaderSource;
  variants: Map<number, Compiled | null>;
  /** Valores do material iluminado, renovados a cada uso. */
  own?: Uniforms;
}

interface TextureState {
  handle: WebGLTexture;
  version: number;
  kind: number;
}

interface TargetState {
  framebuffer: WebGLFramebuffer;
  /** Com várias amostras por pixel, a imagem final é copiada para cá. */
  resolved: WebGLFramebuffer | null;
  dirty: boolean;
}

export interface RendererOptions {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  antialias?: boolean;
  powerPreference?: WebGLPowerPreference;
}

const IDENTITY = new Matrix4();

/** Desenha cenas com WebGL 2. Nenhum quadro cria objetos: tudo o que ele usa já existe. */
export class Renderer implements Drawing {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  private readonly gl: GL;
  readonly shadowMap = { enabled: false, autoUpdate: true, needsUpdate: false };
  /** Multiplica a luz antes da curva que a leva para a tela. */
  toneMappingExposure = 1;
  /** Dá para desenhar em imagens com cores além do branco. */
  readonly floatTargets: boolean;
  readonly maxAnisotropy: number;
  onShaderError?: (reason: string) => void;
  /** Avisa quem mede o quadro de que uma etapa dele começou. */
  onPass?: (
    pass: 'shadow' | 'reflection' | 'scene' | 'resolve' | 'bloom' | 'rays' | 'film',
  ) => void;
  /** Etapa em andamento, para voltar a ela depois das sombras. */
  private pass: 'reflection' | 'scene' = 'scene';
  /** Soma de tudo que foi desenhado; quem lê é que zera. */
  readonly info = { calls: 0, triangles: 0 };

  private readonly anisotropic: EXT_texture_filter_anisotropic | null;
  private readonly loseContext: WEBGL_lose_context | null;
  private pixelRatio = 1;
  private width = 1;
  private height = 1;
  private readonly clearColor = new Color(0, 0, 0);
  private clearAlpha = 1;
  private opaqueSort: Sort = frontToBack;

  private readonly programs = new Map<string, Program>();
  private readonly materials = new Map<Material, MaterialState>();
  private readonly geometries = new Map<BufferGeometry, GeometryState>();
  private readonly instances = new Map<InstancedMesh, InstanceState>();
  private readonly textures = new Map<Texture, TextureState>();
  private readonly targets = new Map<RenderTarget, TargetState>();
  private readonly depths = new Map<DepthTarget, WebGLFramebuffer>();
  private readonly setups = new Map<string, number>();
  private blank?: { flat: WebGLTexture; stack: WebGLTexture; depth: WebGLTexture };

  private target: RenderTarget | null = null;
  private layer = 0;
  private stamp = 0;
  private nextProgram = 1;

  // Estado da placa, para não repetir chamadas.
  private program: Program | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private blendKey = 0;
  private current: WebGLFramebuffer | null = null;
  private depthTest = true;
  private depthWrite = true;
  private culling = 0;
  private offset = false;
  private unit = -1;
  private readonly bound: (WebGLTexture | null)[] = [];

  // Lista do quadro, reaproveitada.
  private readonly opaque: RenderItem[] = [];
  private readonly transparent: RenderItem[] = [];
  private opaqueCount = 0;
  private transparentCount = 0;
  private readonly spots: SpotLight[] = [];
  private readonly suns: DirectionalLight[] = [];
  private hemisphere: HemisphereLight | null = null;
  private setup: LightSetup = { spots: 0, spotShadows: false, sunShadow: false };
  private setupId = 0;

  // Luzes já no espaço da câmera, prontas para os programas.
  private readonly light = {
    hemiSky: new Float32Array(3),
    hemiGround: new Float32Array(3),
    hemiUp: new Float32Array(3),
    sunDirection: new Float32Array(6),
    sunColor: new Float32Array(6),
    envLook: new Float32Array(4),
    sunShadowMatrix: new Float32Array(16),
    sunShadowLook: new Float32Array(4),
    spotPosition: new Float32Array(MAX_SPOTS * 3),
    spotDirection: new Float32Array(MAX_SPOTS * 3),
    spotColor: new Float32Array(MAX_SPOTS * 3),
    spotCone: new Float32Array(MAX_SPOTS * 2),
    spotShadowMatrix: new Float32Array(MAX_SPOTS * 16),
    spotShadowLook: new Float32Array(MAX_SPOTS * 4),
  };
  private sunShadow: LightShadow | null = null;

  private readonly viewProjection = new Matrix4();
  private readonly modelView = new Matrix4();
  private readonly normalMatrix = new Matrix3();
  private readonly point = new Vector3();
  private readonly way = new Vector3();
  private readonly cameraPosition = new Float32Array(3);
  private readonly depthMaterial = new MeshDepthMaterial();
  private readonly quad = new Mesh(new PlaneGeometry(2, 2), this.depthMaterial as Material);
  private readonly still = new PerspectiveCamera();

  constructor({ canvas, antialias = false, powerPreference = 'default' }: RendererOptions) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias,
      depth: true,
      stencil: false,
      powerPreference,
    }) as GL | null;
    if (!gl) throw new Error('Este aparelho não tem WebGL 2.');
    this.gl = gl;
    this.floatTargets =
      !!gl.getExtension('EXT_color_buffer_float') ||
      !!gl.getExtension('EXT_color_buffer_half_float');
    this.anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
    this.maxAnisotropy = this.anisotropic
      ? (gl.getParameter(this.anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number)
      : 1;
    this.loseContext = gl.getExtension('WEBGL_lose_context');
    this.still.projectionMatrix.identity();
    canvas.addEventListener('webglcontextrestored', () => this.forget());
    this.reset();
  }

  getContext(): GL {
    return this.gl;
  }

  // Tamanho e fundo.

  setPixelRatio(ratio: number): void {
    this.pixelRatio = ratio;
    this.setSize(this.width, this.height);
  }

  getPixelRatio(): number {
    return this.pixelRatio;
  }

  /** Tamanho em pontos da tela; os pixels são isto vezes `pixelRatio`. */
  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    const wide = Math.floor(width * this.pixelRatio),
      tall = Math.floor(height * this.pixelRatio);
    if (this.canvas.width !== wide) this.canvas.width = wide;
    if (this.canvas.height !== tall) this.canvas.height = tall;
  }

  getDrawingBufferSize(target: Vector2): Vector2 {
    return target.set(this.canvas.width, this.canvas.height);
  }

  setClearColor(color: string | number | Color, alpha = 1): void {
    this.clearColor.set(color);
    this.clearAlpha = alpha;
  }

  getClearColor(target: Color): Color {
    return target.copy(this.clearColor);
  }

  getClearAlpha(): number {
    return this.clearAlpha;
  }

  setOpaqueSort(order: Sort): void {
    this.opaqueSort = order;
  }

  /** Para onde vai o próximo desenho: uma imagem, uma camada dela ou, com `null`, a tela. */
  setRenderTarget(target: RenderTarget | null, layer = 0): void {
    if (this.target && this.target !== target) this.finish(this.target);
    this.target = target;
    this.layer = layer;
  }

  // Desenho.

  /** `pass` diz a quem mede se isto é a cena ou o reflexo dela. */
  render(scene: Object3D, camera: Camera, pass: 'reflection' | 'scene' = 'scene'): void {
    const { gl } = this;
    this.pass = pass;
    this.onPass?.(pass);
    this.stamp++;
    scene.updateMatrixWorld();
    if (!camera.parent) camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    this.opaqueCount = this.transparentCount = 0;
    this.spots.length = this.suns.length = 0;
    this.hemisphere = null;
    this.collect(scene, 0);
    sortItems(this.opaque, this.opaqueCount, this.opaqueSort);
    sortItems(this.transparent, this.transparentCount, backToFront);

    this.prepareLights(scene, camera);
    if (this.shadowMap.enabled && (this.shadowMap.autoUpdate || this.shadowMap.needsUpdate)) {
      this.onPass?.('shadow');
      if (this.drawShadows()) this.shadowMap.needsUpdate = false;
      this.onPass?.(this.pass);
    }

    this.stamp++;
    this.bindTarget();
    gl.depthRange(0, 1);
    this.setDepth(true, true);
    gl.clearColor(this.clearColor.r, this.clearColor.g, this.clearColor.b, this.clearAlpha);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (let index = 0; index < this.opaqueCount; index++) this.draw(this.opaque[index], camera);
    for (let index = 0; index < this.transparentCount; index++) {
      this.draw(this.transparent[index], camera);
    }
    gl.depthRange(0, 1);
    this.markDirty();
  }

  /** Cobre a imagem inteira com `material`: é o passo de um efeito. Não limpa nem usa luzes. */
  drawQuad(material: Material): void {
    this.stamp++;
    this.bindTarget();
    this.gl.depthRange(0, 1);
    this.quad.material = material;
    this.drawMesh(this.quad, material, this.still, IDENTITY, this.still.projectionMatrix, false);
    this.markDirty();
  }

  private collect(object: Object3D, groupOrder: number): void {
    if (!object.visible) return;
    if (object.isGroup) groupOrder = object.renderOrder;
    if (object instanceof Mesh) {
      const transparent = object.material.transparent;
      const list = transparent ? this.transparent : this.opaque;
      const at = transparent ? this.transparentCount++ : this.opaqueCount++;
      const item = (list[at] ??= {} as RenderItem);
      const e = object.matrixWorld.elements;
      this.point.set(e[12], e[13], e[14]).applyMatrix4(this.viewProjection);
      item.id = object.id;
      item.object = object;
      item.material = object.material;
      item.groupOrder = groupOrder;
      item.renderOrder = object.renderOrder;
      item.z = this.point.z;
    } else if (object instanceof SpotLight) {
      if (this.spots.length < MAX_SPOTS) this.spots.push(object);
    } else if (object instanceof DirectionalLight) {
      if (this.suns.length < 2) this.suns.push(object);
    } else if (object instanceof HemisphereLight) this.hemisphere = object;
    const { children } = object;
    for (let index = 0; index < children.length; index++) this.collect(children[index], groupOrder);
  }

  private putColor(out: Float32Array, at: number, { r, g, b }: Color, power: number): void {
    out[at] = r * power;
    out[at + 1] = g * power;
    out[at + 2] = b * power;
  }

  /** De onde a luz vem, no espaço da câmera. */
  private putWay(
    out: Float32Array,
    at: number,
    source: Object3D,
    target: Object3D,
    view: Matrix4,
  ): void {
    this.point.setFromMatrixPosition(target.matrixWorld);
    this.way.setFromMatrixPosition(source.matrixWorld).sub(this.point).transformDirection(view);
    this.way.toArray(out, at);
  }

  private prepareLights(scene: Object3D, camera: Camera): void {
    const { light, spots, suns, hemisphere, way, point } = this;
    const view = camera.matrixWorldInverse;
    const shadows = this.shadowMap.enabled;
    let spotShadows = false;
    for (let index = 0; index < spots.length; index++) {
      if (shadows && spots[index].castShadow) spotShadows = true;
    }
    const sunShadow = shadows && suns.length > 0 && suns[0].castShadow;
    if (
      spots.length !== this.setup.spots ||
      spotShadows !== this.setup.spotShadows ||
      sunShadow !== this.setup.sunShadow ||
      !this.setupId
    ) {
      this.setup = { spots: spots.length, spotShadows, sunShadow };
      const key = `${spots.length} ${spotShadows} ${sunShadow}`;
      let id = this.setups.get(key);
      if (!id) this.setups.set(key, (id = this.setups.size + 1));
      this.setupId = id;
    }

    light.hemiSky.fill(0);
    light.hemiGround.fill(0);
    if (hemisphere) {
      this.putColor(light.hemiSky, 0, hemisphere.color, hemisphere.intensity);
      this.putColor(light.hemiGround, 0, hemisphere.groundColor, hemisphere.intensity);
      way.set(0, 1, 0).transformDirection(view).toArray(light.hemiUp);
    }
    light.sunColor.fill(0);
    for (let index = 0; index < suns.length; index++) {
      const sun = suns[index];
      this.putColor(light.sunColor, index * 3, sun.color, sun.intensity);
      this.putWay(light.sunDirection, index * 3, sun, sun.target, view);
    }
    this.sunShadow = sunShadow ? suns[0].shadow : null;

    const studio = scene instanceof Scene ? scene : null;
    const turn = studio ? studio.environmentRotation.y : 0;
    light.envLook[0] = Math.cos(turn);
    light.envLook[1] = Math.sin(turn);
    light.envLook[2] = studio ? studio.environmentIntensity : 0;

    for (let index = 0; index < spots.length; index++) {
      const spot = spots[index];
      this.putColor(light.spotColor, index * 3, spot.color, spot.intensity);
      point.setFromMatrixPosition(spot.matrixWorld).applyMatrix4(view);
      point.toArray(light.spotPosition, index * 3);
      this.putWay(light.spotDirection, index * 3, spot, spot.target, view);
      light.spotCone[index * 2] = Math.cos(spot.angle);
      light.spotCone[index * 2 + 1] = Math.cos(spot.angle * (1 - spot.penumbra));
    }
  }

  /** Refaz os mapas de sombra das luzes acesas. Devolve se havia alguma luz com sombra. */
  private drawShadows(): boolean {
    const { gl, light, spots, suns } = this;
    let any = false;
    const sun = this.setup.sunShadow ? suns[0] : null;
    if (sun) {
      any = true;
      const { shadow } = sun;
      shadow.camera.position.setFromMatrixPosition(sun.matrixWorld);
      this.aim(shadow.camera, sun.target);
      this.fillShadow(shadow, light.sunShadowMatrix, 0, light.sunShadowLook, 0);
      if (shadow.autoUpdate) this.drawShadow(shadow);
    }
    if (this.setup.spotShadows) {
      for (let index = 0; index < spots.length; index++) {
        const spot = spots[index];
        if (!spot.castShadow) continue;
        any = true;
        const { shadow } = spot;
        const camera = shadow.camera as PerspectiveCamera;
        const fov = (spot.angle * 360) / Math.PI;
        if (camera.fov !== fov) {
          camera.fov = fov;
          camera.updateProjectionMatrix();
        }
        camera.position.setFromMatrixPosition(spot.matrixWorld);
        this.aim(camera, spot.target);
        this.fillShadow(
          shadow,
          light.spotShadowMatrix,
          index * 16,
          light.spotShadowLook,
          index * 4,
        );
        if (shadow.autoUpdate) this.drawShadow(shadow);
      }
    }
    if (any) {
      gl.cullFace(gl.BACK);
      this.culling = gl.BACK;
    }
    return any;
  }

  private aim(camera: Camera, target: Object3D): void {
    this.point.setFromMatrixPosition(target.matrixWorld);
    camera.matrixWorld.lookAt(camera.position, this.point, UP).setPosition(camera.position);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  }

  private fillShadow(
    shadow: LightShadow,
    matrix: Float32Array,
    at: number,
    look: Float32Array,
    lookAt: number,
  ): void {
    const { camera } = shadow;
    shadow.matrix.copy(HALF).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    matrix.set(shadow.matrix.elements, at);
    look[lookAt] = shadow.bias;
    look[lookAt + 1] = shadow.normalBias;
    look[lookAt + 2] = shadow.radius / shadow.mapSize.x;
    look[lookAt + 3] = shadow.intensity;
  }

  private drawShadow(shadow: LightShadow): void {
    const { gl } = this;
    const size = shadow.mapSize.x;
    if (shadow.map && shadow.map.size !== size) {
      shadow.map.dispose();
      shadow.map = null;
    }
    shadow.map ??= new DepthTarget(size);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.depthOf(shadow.map));
    gl.viewport(0, 0, size, size);
    gl.depthRange(0, 1);
    this.setDepth(true, true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.stamp++;
    this.current = this.depthOf(shadow.map);
    this.castShadows(this.opaque, this.opaqueCount, shadow.camera);
    this.castShadows(this.transparent, this.transparentCount, shadow.camera);
  }

  private castShadows(items: RenderItem[], count: number, camera: Camera): void {
    for (let index = 0; index < count; index++) {
      const { object } = items[index];
      if (!object.castShadow) continue;
      const material = object.customDepthMaterial ?? this.depthMaterial;
      this.drawMesh(
        object,
        material,
        camera,
        camera.matrixWorldInverse,
        camera.projectionMatrix,
        true,
      );
    }
  }

  private draw(item: RenderItem, camera: Camera): void {
    const { object } = item;
    object.onBeforeRender?.(this);
    this.drawMesh(
      object,
      item.material,
      camera,
      camera.matrixWorldInverse,
      camera.projectionMatrix,
      false,
    );
  }

  private drawMesh(
    object: Mesh,
    material: Material,
    camera: Camera,
    view: Matrix4,
    projection: Matrix4,
    shadow: boolean,
  ): void {
    const { gl } = this;
    const instanced = object instanceof InstancedMesh ? object : null;
    if (instanced && instanced.count <= 0) return;
    const compiled = this.compiledOf(material, instanced, shadow);
    if (!compiled) return;
    const { program } = compiled;
    if (this.program !== program) {
      gl.useProgram(program.handle);
      this.program = program;
    }
    const { own } = program;
    if (program.stamp !== this.stamp) {
      program.stamp = this.stamp;
      program.material = null;
      this.uploadFrame(program, camera, view, projection);
    }
    // As texturas ficam nas unidades, que são de todos os programas: o mesmo material só
    // dispensa a carga se nada mais foi desenhado desde a vez dele. Sem isto, o enfeite da
    // frente saía com a folha do último personagem.
    if (program.material !== material || this.applied !== material) {
      program.material = material;
      this.applied = material;
      const state = this.materials.get(material);
      if (state?.own) this.refresh(material as LitMaterial, state.own);
      const { bindings } = compiled;
      for (let index = 0; index < bindings.length; index++) {
        bindings[index].slot.set(bindings[index].uniform.value);
      }
    }
    if (own['modelMatrix']) {
      gl.uniformMatrix4fv(own['modelMatrix'], false, object.matrixWorld.elements);
    }
    this.modelView.multiplyMatrices(view, object.matrixWorld);
    if (own['modelViewMatrix']) {
      gl.uniformMatrix4fv(own['modelViewMatrix'], false, this.modelView.elements);
    }
    if (own['normalMatrix']) {
      this.normalMatrix.getNormalMatrix(this.modelView);
      gl.uniformMatrix3fv(own['normalMatrix'], false, this.normalMatrix.elements);
    }

    if (shadow) {
      this.setBlend(material, true);
      this.setDepth(true, true);
      this.setCulling(material.side === DoubleSide ? 0 : gl.FRONT);
      this.setOffset(material, true);
    } else {
      this.setBlend(material, false);
      this.setDepth(material.depthTest, material.depthWrite);
      this.setCulling(material.side === DoubleSide ? 0 : gl.BACK);
      this.setOffset(material, false);
    }

    const { geometry } = object;
    const state = this.geometryOf(geometry);
    const instances = instanced ? this.instancesOf(instanced) : null;
    const key = program.id * 1048576 + (instanced ? instanced.id + 1 : 0);
    let vao = state.vaos.get(key);
    if (!vao) state.vaos.set(key, (vao = this.createVao(program, state, instances)));
    if (this.vao !== vao) {
      gl.bindVertexArray(vao);
      this.vao = vao;
    }

    const { index } = state;
    const total = index ? index.attribute.count : geometry.attributes['position'].count;
    const start = Math.min(geometry.drawRange.start, total);
    const count = Math.min(geometry.drawRange.count, total - start);
    const mode = object instanceof Points ? gl.POINTS : gl.TRIANGLES;
    this.info.calls++;
    this.info.triangles += (count / 3) * (instanced ? instanced.count : 1);
    if (index) {
      const bytes = index.type === gl.UNSIGNED_INT ? 4 : 2;
      if (instanced) {
        gl.drawElementsInstanced(mode, count, index.type, start * bytes, instanced.count);
      } else gl.drawElements(mode, count, index.type, start * bytes);
    } else if (instanced) gl.drawArraysInstanced(mode, start, count, instanced.count);
    else gl.drawArrays(mode, start, count);
  }

  /** Câmera e luzes: uma vez por programa em cada desenho de cena. */
  private uploadFrame(program: Program, camera: Camera, view: Matrix4, projection: Matrix4): void {
    const { gl, light } = this;
    const { own } = program;
    if (own['projectionMatrix']) {
      gl.uniformMatrix4fv(own['projectionMatrix'], false, projection.elements);
    }
    if (own['viewMatrix']) gl.uniformMatrix4fv(own['viewMatrix'], false, view.elements);
    if (own['cameraPosition']) {
      this.point.setFromMatrixPosition(camera.matrixWorld).toArray(this.cameraPosition);
      gl.uniform3fv(own['cameraPosition'], this.cameraPosition);
    }
    if (own['toneMappingExposure']) {
      gl.uniform1f(own['toneMappingExposure'], this.toneMappingExposure);
    }
    if (own['hemiSky']) gl.uniform3fv(own['hemiSky'], light.hemiSky);
    if (own['hemiGround']) gl.uniform3fv(own['hemiGround'], light.hemiGround);
    if (own['hemiUp']) gl.uniform3fv(own['hemiUp'], light.hemiUp);
    if (own['sunDirection']) gl.uniform3fv(own['sunDirection'], light.sunDirection);
    if (own['sunColor']) gl.uniform3fv(own['sunColor'], light.sunColor);
    if (own['envLook']) gl.uniform4fv(own['envLook'], light.envLook);
    if (own['sunShadowMatrix']) {
      gl.uniformMatrix4fv(own['sunShadowMatrix'], false, light.sunShadowMatrix);
    }
    if (own['sunShadowLook']) gl.uniform4fv(own['sunShadowLook'], light.sunShadowLook);
    if (program.sunMap >= 0) this.bindDepth(program.sunMap, this.sunShadow?.map ?? null);
    const count = this.setup.spots;
    if (own['spotPosition']) gl.uniform3fv(own['spotPosition'], light.spotPosition, 0, count * 3);
    if (own['spotDirection']) {
      gl.uniform3fv(own['spotDirection'], light.spotDirection, 0, count * 3);
    }
    if (own['spotColor']) gl.uniform3fv(own['spotColor'], light.spotColor, 0, count * 3);
    if (own['spotCone']) gl.uniform2fv(own['spotCone'], light.spotCone, 0, count * 2);
    if (own['spotShadowMatrix']) {
      gl.uniformMatrix4fv(own['spotShadowMatrix'], false, light.spotShadowMatrix, 0, count * 16);
    }
    if (own['spotShadowLook']) {
      gl.uniform4fv(own['spotShadowLook'], light.spotShadowLook, 0, count * 4);
    }
    for (let index = 0; index < program.spotMaps.length; index++) {
      this.bindDepth(program.spotMaps[index], this.spots[index]?.shadow.map ?? null);
    }
  }

  // Estado.

  private setDepth(test: boolean, write: boolean): void {
    const { gl } = this;
    if (test !== this.depthTest) {
      if (test) gl.enable(gl.DEPTH_TEST);
      else gl.disable(gl.DEPTH_TEST);
      this.depthTest = test;
    }
    if (write !== this.depthWrite) {
      gl.depthMask(write);
      this.depthWrite = write;
    }
  }

  private setCulling(face: number): void {
    const { gl } = this;
    if (face === this.culling) return;
    if (!face) gl.disable(gl.CULL_FACE);
    else {
      if (!this.culling) gl.enable(gl.CULL_FACE);
      gl.cullFace(face);
    }
    this.culling = face;
  }

  private setOffset(material: Material, shadow: boolean): void {
    const { gl } = this;
    const wanted = material.polygonOffset && !shadow;
    if (wanted) {
      if (!this.offset) gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(material.polygonOffsetFactor, material.polygonOffsetUnits);
    } else if (this.offset) gl.disable(gl.POLYGON_OFFSET_FILL);
    this.offset = wanted;
  }

  private setBlend(material: Material, off: boolean): void {
    const { gl } = this;
    const { blending } = material;
    const none =
      off || blending === NoBlending || (blending === NormalBlending && !material.transparent);
    const key = none
      ? 0
      : blending === CustomBlending
        ? 4 +
          this.factor(material.blendSrc) * 1e9 +
          this.factor(material.blendDst) * 1e6 +
          this.factor(material.blendSrcAlpha ?? material.blendSrc) * 1e3 +
          this.factor(material.blendDstAlpha ?? material.blendDst)
        : blending === AdditiveBlending
          ? 2
          : 1;
    if (key === this.blendKey) return;
    if (none) gl.disable(gl.BLEND);
    else {
      if (!this.blendKey) gl.enable(gl.BLEND);
      if (blending === AdditiveBlending) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      else if (blending === CustomBlending) {
        gl.blendFuncSeparate(
          this.factor(material.blendSrc),
          this.factor(material.blendDst),
          this.factor(material.blendSrcAlpha ?? material.blendSrc),
          this.factor(material.blendDstAlpha ?? material.blendDst),
        );
      } else {
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
    }
    this.blendKey = key;
  }

  private factor(name: BlendFactor): number {
    const { gl } = this;
    return name === 'zero'
      ? gl.ZERO
      : name === 'one'
        ? gl.ONE
        : name === 'alpha'
          ? gl.SRC_ALPHA
          : gl.ONE_MINUS_SRC_ALPHA;
  }

  private reset(): void {
    const { gl } = this;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    this.depthTest = this.depthWrite = true;
    this.culling = gl.BACK;
    this.blendKey = 0;
    this.offset = false;
    this.program = null;
    this.vao = null;
    this.unit = -1;
    this.bound.length = 0;
  }

  /** A placa perdeu tudo: o que estava nela é refeito quando for usado de novo. */
  private forget(): void {
    for (const store of [
      this.programs,
      this.materials,
      this.geometries,
      this.instances,
      this.textures,
      this.targets,
      this.depths,
    ]) {
      store.clear();
    }
    this.blank = undefined;
    this.reset();
  }

  // Programas.

  private compiledOf(
    material: Material,
    instanced: InstancedMesh | null,
    shadow: boolean,
  ): Compiled | null {
    const state = this.materials.get(material) ?? this.adopt(material);
    const lit = material instanceof LitMaterial && material.shading !== 'depth';
    const screen = !this.target && !shadow;
    const key =
      (instanced ? 1 : 0) |
      (instanced?.instanceColor ? 2 : 0) |
      (screen ? 4 : 0) |
      ((lit && material.shading !== 'basic' ? this.setupId : 0) << 3);
    const compiled = state.variants.get(key);
    if (compiled !== undefined) return compiled;
    const made = this.compile(material, state, {
      ...this.setup,
      instanced: !!instanced,
      instanceColors: !!instanced?.instanceColor,
      vertexColors: material.vertexColors,
      screen,
      toneMapped: material.toneMapped,
    });
    state.variants.set(key, made);
    return made;
  }

  /** Funções quentes não têm funções dentro: cada chamada criaria o contexto delas. */
  private adopt(material: Material): MaterialState {
    const state = this.sourceOf(material);
    this.materials.set(material, state);
    material.onDispose.add(() => this.materials.delete(material));
    return state;
  }

  private sourceOf(material: Material): MaterialState {
    if (material instanceof ShaderMaterial) {
      const { uniforms, vertexShader, fragmentShader } = material;
      return { source: { uniforms, vertexShader, fragmentShader }, variants: new Map() };
    }
    const lit = material as LitMaterial;
    const own: Uniforms = {
      diffuse: { value: lit.color },
      opacity: { value: 1 },
      roughness: { value: 1 },
      metalness: { value: 0 },
      emissive: { value: lit.emissive },
      clearcoat: { value: 0 },
      clearcoatRoughness: { value: 0 },
      map: { value: null },
      emissiveMap: { value: null },
      mapTransform: { value: lit.mapTransform },
    };
    const source: ShaderSource = { uniforms: { ...own }, ...litSource(lit.shading) };
    material.onBeforeCompile?.(source);
    return { source, variants: new Map(), own };
  }

  private refresh(material: LitMaterial, own: Uniforms): void {
    own['roughness'].value = material.roughness;
    own['metalness'].value = material.metalness;
    own['clearcoat'].value = material.clearcoat;
    own['clearcoatRoughness'].value = material.clearcoatRoughness;
    own['map'].value = material.map;
    own['emissiveMap'].value = material.emissiveMap;
    const { map } = material;
    if (map) {
      const e = material.mapTransform.elements;
      e[0] = map.repeat.x;
      e[4] = map.repeat.y;
      e[6] = map.offset.x;
      e[7] = map.offset.y;
    }
  }

  private compile(material: Material, state: MaterialState, variant: Variant): Compiled | null {
    const { source } = state;
    let vertex = source.vertexShader,
      fragment = source.fragmentShader;
    let extra = '';
    if (material instanceof LitMaterial) {
      const { defines, chunks } = litChunks(material.shading, variant, {
        map: !!material.map,
        emissiveMap: !!material.emissiveMap,
        clearcoat: 'varnished' in material,
      });
      extra = defines;
      vertex = resolveIncludes(vertex, chunks);
      fragment = resolveIncludes(fragment, chunks);
    } else {
      vertex = resolveIncludes(vertex);
      fragment = resolveIncludes(fragment);
    }
    vertex = `${vertexPrefix(variant)}${extra}${vertex}`;
    fragment = `${fragmentPrefix(variant)}${extra}${fragment}`;
    const key = `${vertex}\u0000${fragment}`;
    let program = this.programs.get(key);
    if (program === undefined) {
      const linked = this.link(vertex, fragment);
      if (!linked) return null;
      this.programs.set(key, (program = linked));
    }
    const bindings: Compiled['bindings'] = [];
    for (const slot of program.slots) {
      const uniform = source.uniforms[slot.name];
      if (uniform) bindings.push({ slot, uniform });
    }
    return { program, bindings };
  }

  private link(vertex: string, fragment: string): Program | null {
    const { gl } = this;
    const shader = (type: number, code: string) => {
      const handle = gl.createShader(type)!;
      gl.shaderSource(handle, code);
      gl.compileShader(handle);
      return handle;
    };
    const vs = shader(gl.VERTEX_SHADER, vertex),
      fs = shader(gl.FRAGMENT_SHADER, fragment);
    const handle = gl.createProgram()!;
    gl.attachShader(handle, vs);
    gl.attachShader(handle, fs);
    FIXED_ATTRIBUTES.forEach((name, index) => gl.bindAttribLocation(handle, index, name));
    gl.bindAttribLocation(handle, INSTANCE_COLOR_SLOT, 'instanceColor');
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const logs = [gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(handle)];
      // Placa de TV às vezes não diz o motivo: pelo menos fica qual dos dois não compilou.
      const stages = [
        gl.getShaderParameter(vs, gl.COMPILE_STATUS) ? '' : 'vértice',
        gl.getShaderParameter(fs, gl.COMPILE_STATUS) ? '' : 'pixel',
      ].filter(Boolean);
      const where = stages.length ? `[${stages.join(' e ')}] ` : '';
      const reason = where + (logs.filter(Boolean).join(' ') || `erro ${gl.getError()}`);
      if (this.onShaderError) this.onShaderError(reason);
      else console.error(reason);
      return null;
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    gl.useProgram(handle);
    this.program = null;

    const program: Program = {
      id: this.nextProgram++,
      handle,
      slots: [],
      own: {},
      attributes: [],
      spotMaps: [],
      sunMap: -1,
      stamp: 0,
      material: null,
    };
    const attributes = gl.getProgramParameter(handle, gl.ACTIVE_ATTRIBUTES) as number;
    for (let index = 0; index < attributes; index++) {
      const { name } = gl.getActiveAttrib(handle, index)!;
      program.attributes.push({ name, location: gl.getAttribLocation(handle, name) });
    }
    let unit = 0;
    const uniforms = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) as number;
    for (let index = 0; index < uniforms; index++) {
      const info = gl.getActiveUniform(handle, index)!;
      const name = info.name.replace(/\[0\]$/, '');
      const location = gl.getUniformLocation(handle, info.name)!;
      const sampler =
        info.type === gl.SAMPLER_2D ||
        info.type === gl.SAMPLER_2D_ARRAY ||
        info.type === gl.SAMPLER_2D_SHADOW;
      if (sampler) gl.uniform1i(location, unit);
      const spot = /^spotShadowMap(\d+)$/.exec(name);
      if (spot) program.spotMaps[Number(spot[1])] = unit++;
      else if (name === 'sunShadowMap') program.sunMap = unit++;
      else if (OWN_UNIFORMS.has(name)) program.own[name] = location;
      else
        program.slots.push({
          name,
          location,
          set: this.setterOf(info, location, sampler ? unit++ : 0),
        });
    }
    return program;
  }

  /** Quem leva um valor do material para a placa, conforme o tipo que o shader espera. */
  private setterOf(
    info: WebGLActiveInfo,
    location: WebGLUniformLocation,
    unit: number,
  ): Slot['set'] {
    const { gl } = this;
    const { type, size } = info;
    if (type === gl.SAMPLER_2D || type === gl.SAMPLER_2D_ARRAY) {
      const kind = type === gl.SAMPLER_2D ? gl.TEXTURE_2D : gl.TEXTURE_2D_ARRAY;
      return (value) => this.bindTexture(unit, value as Texture | null, kind);
    }
    if (type === gl.FLOAT && size === 1) return (value) => gl.uniform1f(location, value as number);
    if (type === gl.INT || type === gl.BOOL) {
      return (value) => gl.uniform1i(location, Number(value));
    }
    if (type === gl.FLOAT_MAT4) {
      return (value) => gl.uniformMatrix4fv(location, false, (value as Matrix4).elements);
    }
    if (type === gl.FLOAT_MAT3) {
      return (value) => gl.uniformMatrix3fv(location, false, (value as Matrix3).elements);
    }
    const width =
      type === gl.FLOAT ? 1 : type === gl.FLOAT_VEC2 ? 2 : type === gl.FLOAT_VEC3 ? 3 : 4;
    const flat = new Float32Array(width * size);
    const send =
      width === 1
        ? () => gl.uniform1fv(location, flat)
        : width === 2
          ? () => gl.uniform2fv(location, flat)
          : width === 3
            ? () => gl.uniform3fv(location, flat)
            : () => gl.uniform4fv(location, flat);
    // Cada leitura abaixo vê sempre a mesma classe: lida de qualquer jeito, um número com
    // vírgula vira um objeto novo a cada vez.
    if (size === 1 && width === 3) {
      return (value) => {
        if (value instanceof Color) {
          flat[0] = value.r;
          flat[1] = value.g;
          flat[2] = value.b;
        } else if (value instanceof Vector3) {
          flat[0] = value.x;
          flat[1] = value.y;
          flat[2] = value.z;
        } else flatten(value, flat, 0, width);
        gl.uniform3fv(location, flat);
      };
    }
    if (size === 1 && width === 2) {
      return (value) => {
        if (value instanceof Vector2) {
          flat[0] = value.x;
          flat[1] = value.y;
        } else flatten(value, flat, 0, width);
        gl.uniform2fv(location, flat);
      };
    }
    if (size === 1 && width === 4) {
      return (value) => {
        if (value instanceof Vector4) {
          flat[0] = value.x;
          flat[1] = value.y;
          flat[2] = value.z;
          flat[3] = value.w;
        } else flatten(value, flat, 0, width);
        gl.uniform4fv(location, flat);
      };
    }
    if (width === 4) {
      return (value) => {
        const list = value as unknown[];
        for (let index = 0; index < size; index++) {
          const item = list[index];
          if (item instanceof Vector4) {
            flat[index * 4] = item.x;
            flat[index * 4 + 1] = item.y;
            flat[index * 4 + 2] = item.z;
            flat[index * 4 + 3] = item.w;
          } else flatten(item, flat, index * 4, 4);
        }
        gl.uniform4fv(location, flat);
      };
    }
    if (width === 3) {
      return (value) => {
        const list = value as unknown[];
        for (let index = 0; index < size; index++) {
          const item = list[index];
          if (item instanceof Vector3) {
            flat[index * 3] = item.x;
            flat[index * 3 + 1] = item.y;
            flat[index * 3 + 2] = item.z;
          } else if (item instanceof Color) {
            flat[index * 3] = item.r;
            flat[index * 3 + 1] = item.g;
            flat[index * 3 + 2] = item.b;
          } else flatten(item, flat, index * 3, 3);
        }
        gl.uniform3fv(location, flat);
      };
    }
    return (value) => {
      const list = value as unknown[];
      for (let index = 0; index < size; index++) flatten(list[index], flat, index * width, width);
      send();
    };
  }

  // Malhas.

  private bufferOf(attribute: BufferAttribute, kind: number): BufferState {
    const { gl } = this;
    const state: BufferState = { buffer: gl.createBuffer()!, version: -1, bytes: 0 };
    this.upload(attribute, state, kind);
    return state;
  }

  private upload(attribute: BufferAttribute, state: BufferState, kind: number): void {
    const { gl } = this;
    if (kind === gl.ELEMENT_ARRAY_BUFFER) {
      gl.bindVertexArray(null);
      this.vao = null;
    }
    gl.bindBuffer(kind, state.buffer);
    const { array } = attribute;
    if (state.bytes !== array.byteLength) {
      gl.bufferData(kind, array, attribute.dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      state.bytes = array.byteLength;
    } else {
      const used = Math.min(attribute.used ?? array.length, array.length);
      gl.bufferSubData(kind, 0, array, 0, used);
    }
    state.version = attribute.version;
  }

  private createGeometry(geometry: BufferGeometry): GeometryState {
    const { gl } = this;
    const created: GeometryState = { entries: [], index: null, vaos: new Map() };
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      created.entries.push({ name, attribute, state: this.bufferOf(attribute, gl.ARRAY_BUFFER) });
    }
    const { index } = geometry;
    if (index) {
      created.index = {
        attribute: index,
        state: this.bufferOf(index, gl.ELEMENT_ARRAY_BUFFER),
        type: index.array instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      };
    }
    this.geometries.set(geometry, created);
    geometry.onDispose.add(() => {
      for (const entry of created.entries) gl.deleteBuffer(entry.state.buffer);
      if (created.index) gl.deleteBuffer(created.index.state.buffer);
      for (const vao of created.vaos.values()) gl.deleteVertexArray(vao);
      if (this.vao && [...created.vaos.values()].includes(this.vao)) this.vao = null;
      this.geometries.delete(geometry);
    });
    return created;
  }

  private geometryOf(geometry: BufferGeometry): GeometryState {
    const { gl } = this;
    const state = this.geometries.get(geometry);
    if (!state) return this.createGeometry(geometry);
    const { entries } = state;
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      if (entry.state.version !== entry.attribute.version) {
        this.upload(entry.attribute, entry.state, gl.ARRAY_BUFFER);
      }
    }
    return state;
  }

  /**
   * Manda para a placa de vídeo as malhas e a textura de quem ainda vai entrar em cena. Sem
   * isto, a cópia acontece no primeiro quadro em que ele aparece, e esse quadro atrasa.
   */
  prepare(object: Object3D): void {
    const { gl } = this;
    object.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      this.geometryOf(child.geometry);
      const map = (child.material as { map?: Texture | null }).map;
      if (map?.image) {
        this.bindTexture(0, map, gl.TEXTURE_2D);
        // A unidade 0 mudou de dono: o próximo desenho reaplica as texturas do material dele.
        this.applied = null;
      }
    });
  }

  /** O mesmo, para uma malha que ainda não está em nenhum objeto. */
  prepareGeometry(geometry: BufferGeometry): void {
    this.geometryOf(geometry);
  }

  private createInstances(mesh: InstancedMesh): InstanceState {
    const { gl } = this;
    const created: InstanceState = {
      matrix: this.bufferOf(mesh.instanceMatrix, gl.ARRAY_BUFFER),
      color: mesh.instanceColor ? this.bufferOf(mesh.instanceColor, gl.ARRAY_BUFFER) : null,
    };
    this.instances.set(mesh, created);
    mesh.onDispose.add(() => {
      gl.deleteBuffer(created.matrix.buffer);
      if (created.color) gl.deleteBuffer(created.color.buffer);
      this.instances.delete(mesh);
    });
    return created;
  }

  private instancesOf(mesh: InstancedMesh): InstanceState {
    const { gl } = this;
    const state = this.instances.get(mesh);
    if (!state) return this.createInstances(mesh);
    if (state.matrix.version !== mesh.instanceMatrix.version) {
      this.upload(mesh.instanceMatrix, state.matrix, gl.ARRAY_BUFFER);
    }
    if (state.color && mesh.instanceColor && state.color.version !== mesh.instanceColor.version) {
      this.upload(mesh.instanceColor, state.color, gl.ARRAY_BUFFER);
    }
    return state;
  }

  private createVao(
    program: Program,
    state: GeometryState,
    instances: InstanceState | null,
  ): WebGLVertexArrayObject {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    this.vao = vao;
    for (const { name, location } of program.attributes) {
      if (name === 'instanceMatrix' && instances) {
        gl.bindBuffer(gl.ARRAY_BUFFER, instances.matrix.buffer);
        for (let column = 0; column < 4; column++) {
          gl.enableVertexAttribArray(location + column);
          gl.vertexAttribPointer(location + column, 4, gl.FLOAT, false, 64, column * 16);
          gl.vertexAttribDivisor(location + column, 1);
        }
        continue;
      }
      if (name === 'instanceColor' && instances?.color) {
        gl.bindBuffer(gl.ARRAY_BUFFER, instances.color.buffer);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(location, 1);
        continue;
      }
      const entry = state.entries.find((candidate) => candidate.name === name);
      // Sem o atributo na malha, o shader recebe zero.
      if (!entry) continue;
      const { array, itemSize, normalized } = entry.attribute;
      const type =
        array instanceof Float32Array
          ? gl.FLOAT
          : array instanceof Uint8Array
            ? gl.UNSIGNED_BYTE
            : array instanceof Int8Array
              ? gl.BYTE
              : array instanceof Uint16Array
                ? gl.UNSIGNED_SHORT
                : gl.UNSIGNED_INT;
      gl.bindBuffer(gl.ARRAY_BUFFER, entry.state.buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, itemSize, type, normalized, 0, 0);
    }
    if (state.index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.index.state.buffer);
    return vao;
  }

  // Texturas e imagens de destino.

  /** Material do último desenho, o único cujas texturas ainda estão nas unidades. */
  private applied: Material | null = null;

  private activate(unit: number): void {
    if (this.unit === unit) return;
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.unit = unit;
  }

  private bind(unit: number, kind: number, handle: WebGLTexture): void {
    if (this.bound[unit] === handle) return;
    this.activate(unit);
    this.gl.bindTexture(kind, handle);
    this.bound[unit] = handle;
  }

  private blanks(): NonNullable<Renderer['blank']> {
    if (this.blank) return this.blank;
    const { gl } = this;
    const white = new Uint8Array([255, 255, 255, 255]);
    this.activate(0);
    this.bound[0] = null;
    this.applied = null;
    const flat = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, flat);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, white);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    const stack = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, stack);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, white);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    const depth = this.createDepthTexture(1);
    return (this.blank = { flat, stack, depth });
  }

  private bindTexture(unit: number, texture: Texture | null, kind: number): void {
    const { gl } = this;
    if (!texture) {
      const { flat, stack } = this.blanks();
      this.bind(unit, kind, kind === gl.TEXTURE_2D ? flat : stack);
      return;
    }
    let state = this.textures.get(texture);
    if (!state && texture.target) {
      const target = texture.target;
      this.targetOf(target);
      state = this.textures.get(texture);
    }
    if (texture.target && texture.target !== this.target) this.finish(texture.target);
    if (!state) {
      if (!texture.image) {
        const { flat, stack } = this.blanks();
        this.bind(unit, kind, kind === gl.TEXTURE_2D ? flat : stack);
        return;
      }
      state = this.createTexture(texture);
    }
    this.bind(unit, state.kind, state.handle);
    if (texture.image && state.version !== texture.version) {
      this.activate(unit);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      const format = texture.colorSpace === SRGBColorSpace ? gl.SRGB8_ALPHA8 : gl.RGBA8;
      gl.texImage2D(gl.TEXTURE_2D, 0, format, gl.RGBA, gl.UNSIGNED_BYTE, texture.image);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      this.setLook(texture, gl.TEXTURE_2D);
      if (texture.generateMipmaps) gl.generateMipmap(gl.TEXTURE_2D);
      state.version = texture.version;
    }
  }

  private createTexture(texture: Texture): TextureState {
    const { gl } = this;
    const created: TextureState = {
      handle: gl.createTexture()!,
      version: -1,
      kind: gl.TEXTURE_2D,
    };
    this.textures.set(texture, created);
    texture.onDispose.add(() => {
      gl.deleteTexture(created.handle);
      this.textures.delete(texture);
      this.unbind(created.handle);
    });
    return created;
  }

  private unbind(handle: WebGLTexture): void {
    for (let unit = 0; unit < this.bound.length; unit++) {
      if (this.bound[unit] === handle) this.bound[unit] = null;
    }
  }

  private setLook(texture: Texture, kind: number): void {
    const { gl } = this;
    const mipmaps = texture.minFilter === LinearMipmapLinearFilter;
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = (mode: string) => (mode === RepeatWrapping ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, wrap(texture.wrapS));
    gl.texParameteri(kind, gl.TEXTURE_WRAP_T, wrap(texture.wrapT));
    if (this.anisotropic && texture.anisotropy > 1) {
      gl.texParameterf(
        kind,
        this.anisotropic.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(texture.anisotropy, this.maxAnisotropy),
      );
    }
  }

  private createDepthTexture(size: number): WebGLTexture {
    const { gl } = this;
    const handle = gl.createTexture()!;
    this.activate(0);
    this.bound[0] = null;
    this.applied = null;
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    return handle;
  }

  private depthOf(target: DepthTarget): WebGLFramebuffer {
    return this.depths.get(target) ?? this.createDepth(target);
  }

  private createDepth(target: DepthTarget): WebGLFramebuffer {
    const { gl } = this;
    const handle = this.createDepthTexture(target.size);
    const created = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, created);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, handle, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    this.depths.set(target, created);
    this.textures.set(target.texture, { handle, version: 0, kind: gl.TEXTURE_2D });
    target.onDispose.add(() => {
      gl.deleteFramebuffer(created);
      gl.deleteTexture(handle);
      this.unbind(handle);
      this.depths.delete(target);
      this.textures.delete(target.texture);
    });
    return created;
  }

  private bindDepth(unit: number, target: DepthTarget | null): void {
    const state = target && this.textures.get(target.texture);
    this.bind(unit, this.gl.TEXTURE_2D, state ? state.handle : this.blanks().depth);
  }

  private targetOf(target: RenderTarget): TargetState {
    return this.targets.get(target) ?? this.createTarget(target);
  }

  private createTarget(target: RenderTarget): TargetState {
    const { gl } = this;
    const { width, height, texture } = target;
    const half = target.type === HalfFloatType;
    const format = half ? gl.RGBA16F : gl.RGBA8;
    const type = half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const layers = texture.layers;
    const kind = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    const handle = gl.createTexture()!;
    this.activate(0);
    this.bound[0] = null;
    this.applied = null;
    gl.bindTexture(kind, handle);
    if (layers) gl.texImage3D(kind, 0, format, width, height, layers, 0, gl.RGBA, type, null);
    else gl.texImage2D(kind, 0, format, width, height, 0, gl.RGBA, type, null);
    this.setLook(texture, kind);
    // Até as versões reduzidas existirem, a leitura usa só a imagem inteira.
    if (texture.minFilter === LinearMipmapLinearFilter) {
      gl.texParameteri(kind, gl.TEXTURE_MAX_LEVEL, 0);
    }

    const buffers: WebGLRenderbuffer[] = [];
    const samples = Math.min(target.samples, gl.getParameter(gl.MAX_SAMPLES) as number);
    const storage = (attachment: number, internal: number) => {
      const buffer = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      if (samples)
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, internal, width, height);
      else gl.renderbufferStorage(gl.RENDERBUFFER, internal, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, buffer);
      buffers.push(buffer);
    };
    const attach = () => {
      if (layers) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, handle, 0, 0);
      else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, kind, handle, 0);
    };
    const framebuffer = gl.createFramebuffer()!;
    let resolved: WebGLFramebuffer | null = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    if (samples) {
      storage(gl.COLOR_ATTACHMENT0, format);
      if (target.depthBuffer) storage(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24);
      resolved = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, resolved);
      attach();
    } else {
      attach();
      if (target.depthBuffer) storage(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24);
    }
    // Uma imagem lida antes de ser desenhada nasce no meio de outro desenho, que continua.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.current);
    const state: TargetState = { framebuffer, resolved, dirty: false };
    this.targets.set(target, state);
    this.textures.set(texture, { handle, version: 0, kind });
    target.onDispose.add(() => {
      gl.deleteFramebuffer(framebuffer);
      if (resolved) gl.deleteFramebuffer(resolved);
      for (const buffer of buffers) gl.deleteRenderbuffer(buffer);
      gl.deleteTexture(handle);
      this.unbind(handle);
      this.targets.delete(target);
      this.textures.delete(texture);
      if (this.target === target) this.target = null;
    });
    return state;
  }

  /**
   * Espera a placa terminar tudo o que já foi pedido e devolve quanto esperou, em milissegundos.
   * Os pedidos de desenho só entram em uma fila: em celular, a página segue no ritmo da tela
   * enquanto a placa fica para trás, e só isto mostra o atraso dela. Ler um pixel obriga a
   * placa a terminar. Não é para o show: trava a página enquanto espera.
   */
  drain(): number {
    const { gl } = this;
    const start = performance.now();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.drained);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.current);
    return performance.now() - start;
  }
  private readonly drained = new Uint8Array(4);

  private bindTarget(): void {
    const { gl, target } = this;
    if (!target) {
      this.current = null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      return;
    }
    const state = this.targetOf(target);
    this.current = state.framebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, state.framebuffer);
    if (target.texture.layers) {
      const { handle } = this.textures.get(target.texture)!;
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, handle, 0, this.layer);
    }
    gl.viewport(0, 0, target.width, target.height);
  }

  private markDirty(): void {
    if (!this.target) return;
    const state = this.targets.get(this.target);
    if (state) state.dirty = true;
  }

  /** Fecha uma imagem depois de desenhar nela: junta as amostras e faz as versões reduzidas. */
  private finish(target: RenderTarget): void {
    const { gl } = this;
    const state = this.targets.get(target);
    if (!state?.dirty) return;
    state.dirty = false;
    const { width, height, texture } = target;
    if (state.resolved) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, state.framebuffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, state.resolved);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.current);
    }
    if (texture.generateMipmaps) {
      const { handle, kind } = this.textures.get(texture)!;
      this.activate(0);
      this.bound[0] = null;
      this.applied = null;
      gl.bindTexture(kind, handle);
      gl.texParameteri(kind, gl.TEXTURE_MAX_LEVEL, 1000);
      gl.generateMipmap(kind);
    }
  }

  /**
   * Memória de vídeo em uso, em bytes, pelas contas do motor: o que cada imagem, textura e
   * malha ocupa sem compressão. A placa pode gastar menos; serve para comparar duas versões.
   */
  memory(): Record<'targets' | 'shadows' | 'textures' | 'meshes', number> {
    const { gl } = this;
    const most = gl.getParameter(gl.MAX_SAMPLES) as number;
    let targets = 0;
    for (const target of this.targets.keys()) {
      const { width, height, texture } = target;
      const pixels = width * height * (texture.layers || 1);
      const color = target.type === HalfFloatType ? 8 : 4;
      const samples = Math.min(target.samples, most);
      const reduced = texture.minFilter === LinearMipmapLinearFilter ? 4 / 3 : 1;
      targets += pixels * color * reduced;
      if (samples) targets += pixels * color * samples;
      if (target.depthBuffer) targets += pixels * 4 * (samples || 1);
    }
    let shadows = 0;
    for (const { size } of this.depths.keys()) shadows += size * size * 4;
    let textures = 0;
    for (const texture of this.textures.keys()) {
      const image = texture.image as { width: number; height: number } | null | undefined;
      if (!image || texture.target) continue;
      textures += image.width * image.height * 4 * (texture.generateMipmaps ? 4 / 3 : 1);
    }
    let meshes = 0;
    for (const { entries, index } of this.geometries.values()) {
      for (const entry of entries) meshes += entry.state.bytes;
      if (index) meshes += index.state.bytes;
    }
    return { targets, shadows, textures, meshes };
  }

  dispose(): void {
    const release = (holder: { onDispose: Set<() => void> }) => {
      for (const free of holder.onDispose) free();
      holder.onDispose.clear();
    };
    for (const store of [
      this.geometries,
      this.instances,
      this.textures,
      this.targets,
      this.depths,
    ]) {
      for (const holder of [...store.keys()]) release(holder);
    }
    for (const { handle } of this.programs.values()) this.gl.deleteProgram(handle);
    this.programs.clear();
    this.materials.clear();
  }

  forceContextLoss(): void {
    this.loseContext?.loseContext();
  }
}

const UP = new Vector3(0, 1, 0);
/** De -1 a 1 para 0 a 1: é como o mapa de sombra é lido. */
const HALF = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

const OWN_UNIFORMS = new Set([
  'modelMatrix',
  'modelViewMatrix',
  'projectionMatrix',
  'viewMatrix',
  'normalMatrix',
  'cameraPosition',
  'toneMappingExposure',
  'hemiSky',
  'hemiGround',
  'hemiUp',
  'sunDirection',
  'sunColor',
  'envLook',
  'sunShadowMatrix',
  'sunShadowLook',
  'spotPosition',
  'spotDirection',
  'spotColor',
  'spotCone',
  'spotShadowMatrix',
  'spotShadowLook',
]);

interface Parts {
  x?: number;
  y?: number;
  z?: number;
  w?: number;
  r?: number;
  g?: number;
  b?: number;
}

/** Escreve em `out` um número, uma lista, um vetor ou uma cor. */
function flatten(value: unknown, out: Float32Array, at: number, width: number): void {
  if (typeof value === 'number') {
    out[at] = value;
    return;
  }
  if (Array.isArray(value) || value instanceof Float32Array) {
    for (let index = 0; index < width; index++) out[at + index] = value[index] as number;
    return;
  }
  const parts = value as Parts;
  if (parts.r !== undefined) {
    out[at] = parts.r;
    out[at + 1] = parts.g!;
    out[at + 2] = parts.b!;
    return;
  }
  out[at] = parts.x!;
  out[at + 1] = parts.y!;
  if (width > 2) out[at + 2] = parts.z!;
  if (width > 3) out[at + 3] = parts.w!;
}
