import {
  AdditiveBlending,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
  Vector4,
} from '../engine';
import type { FloorLight } from '../show/direction';
import { sliceDepth } from './depth';
import { MAX_ACTORS } from './formations';
import { FAR_SIZE, floorAt } from './stage';

/** Onde o chão some no escuro, em profundidades do palco. */
const HORIZON = 1.75;
/** Achatamento de um círculo deitado no chão. */
export const FLATTEN = 0.2;
const MAX_POOLS = 4;
/** Divisões do piso com a luz calculada por vértice: o bastante para uma mancha de luz ficar lisa. */
const GRID = { columns: 96, rows: 32 };
/** Cores da luz própria do palco: vai do turquesa ao rosa e volta, sem passar pelo verde-oliva. */
const HUES = { middle: 0.72, reach: 0.22, seconds: 90 };

/** Luz de um holofote onde ela bate no chão. */
export interface Pool {
  /** Do centro da tela, em pixels. */
  x: number;
  radius: number;
  color: Color;
  power: number;
}

/** Pés de um personagem, em pixels a partir do centro da tela. */
export interface Footing {
  x: number;
  y: number;
  size: number;
  /** Altura do pulo. */
  lift: number;
  /** Matiz dele, em graus, para o disco de luz; `null` em quem é branco, cinza ou preto. */
  hue: number | null;
  /** É o destaque: o disco dele é maior e mais forte. */
  featured: boolean;
}

/** Quanto o piso devolve da imagem de quem dança. */
const REFLECTIVITY = 0.2;

/** Disco de luz sob cada personagem: largura em tamanhos dele, e força. */
const DISC = { width: 1.5, featured: 1.25, power: 0.5, accent: 0.12 };

/**
 * Chão do palco: um piso escuro em perspectiva, que só se vê onde a luz bate e onde os pés fazem
 * sombra. Fica no fundo da profundidade, então quem dança sempre passa na frente.
 */
export class StageFloor {
  readonly root = new Group();
  /** Só no benchmark: o piso existe para o show, mas não é desenhado. */
  hidden = false;
  private readonly geometry = new PlaneGeometry(1, 1);
  private readonly ground: PlaneGeometry;
  private readonly surface: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly shadows: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  /** Um disco de luz por personagem, que anda com ele. */
  private readonly discs: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  private readonly tint = new Color();
  private readonly glow = new Color();
  private readonly matrix = new Matrix4();
  private readonly at = new Vector3();

  constructor(
    private readonly scene: Scene,
    /**
     * Placa fraca: piso liso, com a luz calculada nos vértices de uma grade. O piso cobre quase
     * metade da tela, e em placa de TV a conta feita em cada pixel dele pesa mais que o elenco.
     */
    simple: boolean,
    /** Sombra dos pés. */
    private readonly contact = 1,
    /** Piso encerado, que reflete de leve quem dança. */
    glossy = false,
    /** Manchas dos holofotes no piso liso; o desenho em 2D tem as luzes dele. */
    pools = false,
  ) {
    this.root.renderOrder = -3;
    this.ground = simple ? new PlaneGeometry(1, 1, GRID.columns, GRID.rows) : this.geometry;
    this.surface = new Mesh(
      this.ground,
      simple ? plainFloorMaterial(pools) : floorMaterial(glossy),
    );
    this.shadows = new InstancedMesh(this.geometry, shadowMaterial(), MAX_ACTORS);
    this.shadows.renderOrder = 1;
    this.shadows.visible = contact > 0;
    this.discs = new InstancedMesh(this.geometry, discMaterial(), MAX_ACTORS);
    this.discs.setColorAt(0, this.tint);
    for (const mesh of [this.surface, this.discs, this.shadows]) {
      mesh.frustumCulled = false;
      sliceDepth(mesh, () => 0);
      this.root.add(mesh);
    }
    scene.add(this.root);
  }

  /** Imagem de quem dança, de cabeça para baixo, para o piso refletir. */
  reflect(image: Texture | null): void {
    const { uReflection, uReflectivity } = this.surface.material.uniforms;
    if (!uReflection) return;
    uReflection.value = image;
    uReflectivity.value = image ? REFLECTIVITY : 0;
  }

  /** `pixels` é o tamanho real da imagem. */
  resize(width: number, height: number, pixels: Vector2): void {
    this.surface.material.uniforms['uScreen']?.value.copy(pixels);
    const front = floorAt(width, height, 0),
      back = floorAt(width, height, HORIZON);
    const { surface } = this;
    // Do horizonte até a borda de baixo da tela.
    surface.scale.set(width * 1.02, height - back, 1);
    surface.position.set(0, height / 2 - (back + height) / 2, 0);
    const { uSize, uFront } = surface.material.uniforms;
    uSize.value.set(width, height);
    uFront.value.set(height / 2 - front, height / 2 - floorAt(width, height, 1));
  }

  /** `presence` é quanto o chão aparece, e `accent`, o brilho do tempo forte, de 0 a 1. */
  update(
    seconds: number,
    presence: number,
    accent: number,
    pools: readonly Pool[],
    feet: readonly Footing[],
    /** `marks` são as luzinhas do piso, de 0 a 1. */
    light: FloorLight & { marks: number },
  ): void {
    this.root.visible = !this.hidden && presence > 0.002;
    if (!this.root.visible) return;
    const { uPresence, uGlow, uPools, uColors, uMarks } = this.surface.material.uniforms;
    uPresence.value = presence;
    if (uMarks) uMarks.value = light.marks;
    this.glow.setHSL(
      HUES.middle + HUES.reach * Math.sin((seconds / HUES.seconds) * Math.PI * 2),
      0.75,
      0.52,
    );
    uGlow.value.copy(this.glow).multiplyScalar((0.42 + 0.16 * accent) * light.glow);
    for (let index = 0; index < MAX_POOLS; index++) {
      const pool = pools[index];
      (uColors.value[index] as Color).set(0);
      if (!pool) continue;
      uPools.value[index].set(pool.x, 0, pool.radius, 0);
      uColors.value[index]
        .copy(pool.color)
        .multiplyScalar(pool.power * (0.75 + 0.2 * accent) * light.pools);
    }

    const { shadows, discs, matrix, at, tint } = this;
    discs.count = Math.min(MAX_ACTORS, feet.length);
    discs.visible = light.discs > 0.01;
    const power = presence * light.discs * (DISC.power + DISC.accent * accent);
    for (let index = 0; discs.visible && index < discs.count; index++) {
      const { x, y, size, hue, featured } = feet[index];
      const wide = size * DISC.width * (featured ? DISC.featured : 1);
      matrix.makeScale(wide, wide * FLATTEN, 1);
      discs.setMatrixAt(index, matrix.setPosition(at.set(x, y, 0)));
      if (hue === null) tint.setHSL(0, 0, 0.75);
      else tint.setHSL(hue / 360, 0.9, 0.56);
      discs.setColorAt(index, tint.multiplyScalar(power * (featured ? DISC.featured : 1)));
    }
    discs.instanceMatrix.needsUpdate = true;
    if (discs.instanceColor) discs.instanceColor.needsUpdate = true;
    shadows.count = Math.min(MAX_ACTORS, feet.length);
    const { uPresence: shade } = shadows.material.uniforms;
    shade.value = presence * this.contact;
    for (let index = 0; index < shadows.count; index++) {
      const { x, y, size, lift } = feet[index];
      // Quanto mais alto o pulo, menor e mais fraca a sombra.
      const near = 1 / (1 + (lift / size) * 2.4);
      matrix.makeScale(size * 1.05 * near, size * 1.05 * FLATTEN * near, near);
      shadows.setMatrixAt(index, matrix.setPosition(at.set(x, y, 0)));
    }
    shadows.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.root);
    this.geometry.dispose();
    this.ground.dispose();
    this.surface.material.dispose();
    this.shadows.material.dispose();
    this.shadows.dispose();
    this.discs.material.dispose();
    this.discs.dispose();
  }
}

/** Da tela para o chão: quanto mais no fundo, menor tudo fica. */
const ground = (at: string) => `
        float depth = (${at}.y - uFront.x) / (uFront.y - uFront.x);
        float scale = 1.0 - ${(1 - FAR_SIZE).toFixed(3)} * depth;
        float across = ${at}.x / scale;
        float along = (depth - 0.45) * (uFront.y - uFront.x) / ${FLATTEN.toFixed(3)};
        float unit = min(uSize.x, uSize.y);

        // Luz do próprio palco: uma elipse larga no meio.
        vec2 away = vec2(across / (uSize.x * 0.52), along / (unit * 0.8));
        float wide = exp(-dot(away, away) * 1.7);
        vec3 light = uGlow * wide;`;

const POOLS = `for (int i = 0; i < ${MAX_POOLS}; i++) {
          // Mancha apagada tem raio zero: o vértice do meio do piso dividiria zero por zero.
          vec2 gap = vec2(across - uPools[i].x, along) / max(uPools[i].z, 1.0);
          float d = length(gap);
          light += uColors[i] * (smoothstep(1.15, 0.55, d) * 0.42 + exp(-d * d * 1.2) * 0.35);
        }`;

const FADE = `float fade = smoothstep(${HORIZON.toFixed(2)}, 0.95, depth);`;

const lightUniforms = () => ({
  uPresence: { value: 0 },
  uSize: { value: new Vector2(1, 1) },
  /** Altura na tela da beira e do fundo do palco. */
  uFront: { value: new Vector2() },
  uGlow: { value: new Color() },
  uPools: { value: Array.from({ length: MAX_POOLS }, () => new Vector4()) },
  uColors: { value: Array.from({ length: MAX_POOLS }, () => new Color(0)) },
});

/** O piso liso: toda a luz sai pronta do vértice, e o pixel só recebe a cor. */
const plainFloorMaterial = (pools: boolean) =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: lightUniforms(),
    vertexShader: `
      uniform float uPresence;
      uniform vec2 uSize, uFront;
      uniform vec3 uGlow, uColors[${MAX_POOLS}];
      uniform vec4 uPools[${MAX_POOLS}];
      varying vec4 vLight;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        ${ground('at')}
        ${pools ? POOLS : ''}
        ${FADE}
        light *= fade;
        #ifdef SCREEN_OUTPUT
        // As cores da tela, com a mesma curva que o pixel usaria.
        light = mix(pow(max(light, 0.0), vec3(0.41666)) * 1.055 - 0.055, light * 12.92,
          vec3(lessThanEqual(light, vec3(0.0031308))));
        #endif
        vLight = vec4(light, uPresence * mix(0.0, 0.94, fade));
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      varying vec4 vLight;
      void main() {
        gl_FragColor = vLight;
      }`,
  });

const floorMaterial = (glossy: boolean) =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...lightUniforms(),
      uMarks: { value: 0 },
      uReflection: { value: null as Texture | null },
      uReflectivity: { value: 0 },
      uScreen: { value: new Vector2(1, 1) },
    },
    vertexShader: `
      varying vec2 vAt;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        vAt = at.xy;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      uniform float uPresence, uMarks;
      uniform vec2 uSize, uFront;
      uniform vec3 uGlow, uColors[${MAX_POOLS}];
      uniform vec4 uPools[${MAX_POOLS}];
      varying vec2 vAt;
      ${glossy ? 'uniform sampler2D uReflection; uniform float uReflectivity; uniform vec2 uScreen;' : ''}
      void main() {
        ${ground('vAt')}
        ${POOLS}
        // Placas do piso, em xadrez bem discreto, com a emenda polida.
        vec2 tile = vec2(across / (unit * 0.17), log(max(0.08, scale)) * -11.0);
        vec2 width = fwidth(tile) + 0.001;
        vec2 cell = abs(fract(tile) - 0.5);
        vec2 seam = smoothstep(vec2(0.5) - width * 1.6, vec2(0.5) - width * 0.3, cell);
        float check = mod(floor(tile.x) + floor(tile.y), 2.0);
        light *= 0.86 + 0.2 * check + 0.3 * max(seam.x, seam.y);
        // Verniz: a luz se espalha na direção de quem vê.
        light += uGlow * 0.16 * exp(-away.x * away.x * 5.0) * smoothstep(1.2, -0.4, depth);
        if (uMarks > 0.0) {
          // Luzinhas embutidas no piso: cada uma acende na sua vez, devagar, e fica acesa.
          vec2 mark = vec2(across / (unit * 0.085), log(max(0.08, scale)) * -22.0);
          vec2 which = floor(mark);
          float turn = fract(sin(dot(which, vec2(12.9898, 78.233))) * 43758.5453);
          vec2 inside = abs(fract(mark) - 0.5);
          vec2 blur = fwidth(mark);
          float dash = smoothstep(0.32, 0.26, inside.x) * smoothstep(0.13, 0.06, inside.y);
          float lit = smoothstep(turn, turn + 0.15, uMarks * 0.62);
          vec3 tone = 0.55 + 0.45 * cos(6.2832 * (turn * 3.0 + vec3(0.0, 0.33, 0.67)));
          // Lá no fundo elas ficam menores que um pixel: somem, em vez de cintilar.
          light += tone * dash * lit * 0.42 * smoothstep(0.6, 0.2, max(blur.x, blur.y));
        }
        ${
          glossy
            ? `if (uReflectivity > 0.0) {
          // Borrado mais na vertical, como em piso encerado.
          vec2 at = gl_FragCoord.xy / uScreen;
          vec3 seen = vec3(0.0);
          for (int i = -2; i <= 2; i++) {
            seen += textureLod(uReflection, at + vec2(0.0, float(i) * 0.006), 1.5).rgb;
          }
          light += min(seen / 5.0, vec3(1.0)) * uReflectivity;
        }`
            : ''
        }
        ${FADE}
        gl_FragColor = vec4(light * fade, uPresence * mix(0.0, 0.94, fade));
        #include <colorspace_fragment>
      }`,
  });

/** Disco de luz com a borda mais forte que o miolo, como um aro aceso deitado no chão. */
const discMaterial = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: `
      varying vec2 vAt;
      varying vec3 vTint;
      void main() {
        vAt = position.xy * 2.0;
        vTint = instanceColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vAt;
      varying vec3 vTint;
      void main() {
        float d = length(vAt);
        float disc = smoothstep(1.0, 0.8, d) * (0.3 + 0.7 * smoothstep(0.3, 0.92, d));
        gl_FragColor = vec4(vTint * disc, 1.0);
        #include <colorspace_fragment>
      }`,
  });

const shadowMaterial = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uPresence: { value: 0 } },
    vertexShader: `
      varying vec2 vAt;
      varying float vNear;
      void main() {
        vAt = position.xy * 2.0;
        vNear = instanceMatrix[2][2];
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uPresence;
      varying vec2 vAt;
      varying float vNear;
      void main() {
        float soft = smoothstep(1.0, 0.15, length(vAt));
        gl_FragColor = vec4(0.0, 0.0, 0.0, soft * 0.85 * vNear * uPresence);
      }`,
  });
