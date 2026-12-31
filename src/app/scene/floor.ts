import {
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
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
}

/**
 * Chão do palco: um piso escuro em perspectiva, que só se vê onde a luz bate e onde os pés fazem
 * sombra. Fica no fundo da profundidade, então quem dança sempre passa na frente.
 */
export class StageFloor {
  readonly root = new Group();
  private readonly geometry = new PlaneGeometry(1, 1);
  private readonly surface: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly shadows: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  private readonly glow = new Color();
  private readonly matrix = new Matrix4();
  private readonly at = new Vector3();

  constructor(
    private readonly scene: Scene,
    /** Placa fraca: uma luz só e piso liso. */
    simple: boolean,
    /** Sombra dos pés. */
    private readonly contact = 1,
  ) {
    this.root.renderOrder = -3;
    this.surface = new Mesh(this.geometry, floorMaterial(simple));
    this.shadows = new InstancedMesh(this.geometry, shadowMaterial(), MAX_ACTORS);
    this.shadows.renderOrder = 1;
    this.shadows.visible = contact > 0;
    for (const mesh of [this.surface, this.shadows]) {
      mesh.frustumCulled = false;
      sliceDepth(mesh, () => 0);
      this.root.add(mesh);
    }
    scene.add(this.root);
  }

  resize(width: number, height: number): void {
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
    light: FloorLight,
  ): void {
    this.root.visible = presence > 0.002;
    if (!this.root.visible) return;
    const { uPresence, uGlow, uPools, uColors } = this.surface.material.uniforms;
    uPresence.value = presence;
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

    const { shadows, matrix, at } = this;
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
    this.surface.material.dispose();
    this.shadows.material.dispose();
    this.shadows.dispose();
  }
}

const floorMaterial = (simple: boolean) =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uPresence: { value: 0 },
      uSize: { value: new Vector2(1, 1) },
      /** Altura na tela da beira e do fundo do palco. */
      uFront: { value: new Vector2() },
      uGlow: { value: new Color() },
      uPools: { value: Array.from({ length: MAX_POOLS }, () => new Vector4()) },
      uColors: { value: Array.from({ length: MAX_POOLS }, () => new Color(0)) },
    },
    vertexShader: `
      varying vec2 vAt;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        vAt = at.xy;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      uniform float uPresence;
      uniform vec2 uSize, uFront;
      uniform vec3 uGlow, uColors[${MAX_POOLS}];
      uniform vec4 uPools[${MAX_POOLS}];
      varying vec2 vAt;
      void main() {
        // Da tela para o chão: quanto mais no fundo, menor tudo fica.
        float depth = (vAt.y - uFront.x) / (uFront.y - uFront.x);
        float scale = 1.0 - ${(1 - FAR_SIZE).toFixed(3)} * depth;
        float across = vAt.x / scale;
        float along = (depth - 0.45) * (uFront.y - uFront.x) / ${FLATTEN.toFixed(3)};
        float unit = min(uSize.x, uSize.y);

        // Luz do próprio palco: uma elipse larga no meio.
        vec2 away = vec2(across / (uSize.x * 0.52), along / (unit * 0.8));
        float wide = exp(-dot(away, away) * 1.7);
        vec3 light = uGlow * wide;
        ${
          simple
            ? ''
            : `for (int i = 0; i < ${MAX_POOLS}; i++) {
          vec2 gap = vec2(across - uPools[i].x, along) / uPools[i].z;
          float d = length(gap);
          light += uColors[i] * (smoothstep(1.15, 0.55, d) * 0.42 + exp(-d * d * 1.2) * 0.35);
        }
        // Placas do piso, em xadrez bem discreto, com a emenda polida.
        vec2 tile = vec2(across / (unit * 0.17), log(max(0.08, scale)) * -11.0);
        vec2 width = fwidth(tile) + 0.001;
        vec2 cell = abs(fract(tile) - 0.5);
        vec2 seam = smoothstep(vec2(0.5) - width * 1.6, vec2(0.5) - width * 0.3, cell);
        float check = mod(floor(tile.x) + floor(tile.y), 2.0);
        light *= 0.86 + 0.2 * check + 0.3 * max(seam.x, seam.y);
        // Verniz: a luz se espalha na direção de quem vê.
        light += uGlow * 0.16 * exp(-away.x * away.x * 5.0) * smoothstep(1.2, -0.4, depth);`
        }
        float fade = smoothstep(${HORIZON.toFixed(2)}, 0.95, depth);
        gl_FragColor = vec4(light * fade, uPresence * mix(0.0, 0.94, fade));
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
