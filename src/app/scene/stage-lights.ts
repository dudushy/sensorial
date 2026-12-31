import {
  AdditiveBlending,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SpotLight,
  Texture,
  Vector2,
} from '../engine';
import { LampPlace, LightPlan, lampAt } from '../show/direction';
import { Random } from '../show/random';
import { contrastingHue } from './colors';
import { sliceDepth } from './depth';
import { dustMotes } from './dust';
import { smooth } from './easing';
import type { Pool } from './floor';
import { SKIN_NOISE } from './noise';

/** Acende e apaga devagar: nada de piscar na frente de criança. */
const FADE_SECONDS = 3;
const ON_SECONDS = [14, 30] as const;
const OFF_SECONDS = [3, 12] as const;
const INTENSITY = 3.6;
/** Distância da parede do fundo, em menores lados da tela. */
const WALL_DISTANCE = 0.42;
/** Reflexos da lente entre a lâmpada e o lado oposto da tela: posição, raio e força. */
const GHOSTS = [
  [0.38, 0.035, 0.5],
  [0.62, 0.07, 0.3],
  [1.12, 0.045, 0.45],
  [1.38, 0.12, 0.22],
  [1.7, 0.06, 0.35],
] as const;

/** O que a coreografia pede das luzes neste instante. */
export interface LightCue {
  /** Quanto elas seguem a dança, de 0 a 1; no resto, passeia só uma. */
  share: number;
  plan: LightPlan;
  beat: number;
  /** Brilho do tempo forte, de 0 a 1. */
  accent: number;
  /** Onde está o destaque, de 0 a 1 na largura da tela, e quanto um holofote vai atrás dele. */
  focus: number;
  follow: number;
}

/** Holofote que segue o destaque: desce reto sobre ele, mais fechado e forte que os outros. */
const FOLLOW = { radius: 0.24, power: 0.95 };

/** Em quanto tempo o holofote chega ao lugar novo e troca de cor. */
const GLIDE_SECONDS = 0.5;
const RECOLOR_SECONDS = 1.4;
/** De quantas em quantas batidas as cores mudam. */
const COLOR_BEATS = 32;
/** Quanto o tempo forte aumenta a luz: acompanha a batida sem piscar. */
const ACCENT = 0.16;
/** Raio do holofote na dança, em menores lados da tela. */
const SHOW_RADIUS = 0.38;
const LONGEST_STEP_SECONDS = 0.25;

interface Lamp {
  light: SpotLight;
  beam: Mesh<PlaneGeometry, ShaderMaterial>;
  color: Color;
  /** A cor dele nas partes calmas. */
  idleColor: Color;
  /** Matiz, em graus. */
  hue: number;
  /** Posições de 0 a 1 na tela. */
  from: number;
  x: number;
  y: number;
  /** Raio da área iluminada, em menores lados da tela. */
  radius: number;
  drift: number;
  onAt: number;
  offAt: number;
  /** Onde ele está de verdade, a caminho do lugar pedido. */
  now: { from: number; x: number; y: number; radius: number; power: number };
}

const beamMaterial = (foggy: boolean) =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uFrom: { value: new Vector2() },
      uTo: { value: new Vector2() },
      uWidth: { value: new Vector2() },
      uColor: { value: new Color() },
      uDepth: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: `
      uniform vec2 uFrom, uTo, uWidth;
      uniform float uDepth;
      varying vec2 vAt;
      void main() {
        vAt = vec2(position.x * 2.0, position.y + 0.5);
        vec2 along = uTo - uFrom;
        vec2 side = normalize(vec2(-along.y, along.x));
        vec2 at = uFrom + along * vAt.y + side * vAt.x * mix(uWidth.x, uWidth.y, vAt.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(at, uDepth, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vAt;
      ${foggy ? SKIN_NOISE : ''}
      void main() {
        float edge = 1.0 - vAt.x * vAt.x;
        float fade = pow(1.0 - vAt.y, 1.6) * smoothstep(0.0, 0.04, vAt.y);
        ${
          foggy
            ? `// Neblina que atravessa o facho devagar.
        vec3 at = vec3(vAt.x * (0.4 + vAt.y) * 3.0, vAt.y * 6.0 - uTime * 0.12, uTime * 0.07);
        fade *= 0.35 + 1.5 * skinNoise(at) * (0.5 + skinNoise(at * 2.7 + 5.0));`
            : ''
        }
        gl_FragColor = vec4(uColor, edge * edge * fade * 0.2);
        #include <colorspace_fragment>
      }`,
  });

/** Brilhos da lente: `core` é o clarão da lâmpada; sem ele, um disco com borda suave. */
const lensMaterial = (core: boolean) =>
  new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: `
      varying vec2 vAt;
      varying vec3 vTint;
      void main() {
        vAt = position.xy;
        vTint = instanceColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: core
      ? `
      varying vec2 vAt;
      varying vec3 vTint;
      void main() {
        float d = length(vAt);
        float halo = exp(-d * d * 14.0) * 0.9 + exp(-d * 5.0) * 0.35;
        float streak = exp(-abs(vAt.y) * 60.0) * exp(-abs(vAt.x) * 3.5) * 0.6;
        float rays = pow(abs(cos(atan(vAt.y, vAt.x) * 4.0)), 24.0) * exp(-d * 7.0) * 0.5;
        gl_FragColor = vec4(vTint * (halo + streak + rays) * smoothstep(1.0, 0.7, d), 1.0);
        #include <colorspace_fragment>
      }`
      : `
      varying vec2 vAt;
      varying vec3 vTint;
      void main() {
        float d = length(vAt);
        float disc = smoothstep(1.0, 0.86, d) * (0.25 + 0.75 * smoothstep(0.2, 0.95, d));
        gl_FragColor = vec4(vTint * disc, 1.0);
        #include <colorspace_fragment>
      }`,
  });

/**
 * Palco: holofotes que acendem em partes da tela e uma parede preta laqueada, que só
 * aparece onde há luz. É nela que caem as sombras e os reflexos dos personagens.
 */
export class StageLights {
  /** Fachos e parede ficam atrás dos personagens; os brilhos da lente, na frente de tudo. */
  readonly back = new Group();
  readonly lens = new Group();
  readonly wall: Mesh<PlaneGeometry, MeshLambertMaterial>;
  private readonly lamps: Lamp[] = [];
  private readonly flares: InstancedMesh;
  private readonly ghosts: InstancedMesh;
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly quad = new PlaneGeometry(2, 2);
  private readonly wallUniforms = {
    uReflection: { value: null as Texture | null },
    uReflectivity: { value: 0 },
    uScreen: { value: new Vector2(1, 1) },
  };
  private readonly matrix = new Matrix4();
  private readonly tint = new Color();
  private brightest = 0;
  /** Holofote mais forte, para os raios de luz: posição de 0 a 1 na tela e cor. */
  readonly sun = { at: new Vector2(0.5, 1), color: new Color(0) };
  private readonly dust?: ReturnType<typeof dustMotes>;
  /** Onde cada holofote bate no chão. */
  readonly pools: Pool[] = [];
  /** Quanto o chão está em cena, de 0 a 1: os fachos descem até ele. */
  ground = 0;
  /** Altura do chão, do centro da tela para cima. */
  floorHeight = 0;
  private readonly wanted = new Color();
  private last = NaN;
  /** Tudo aceso: o teste da abertura mede o momento mais pesado do show. */
  rehearsing = false;

  constructor(
    private readonly scene: Scene,
    private readonly random: Random,
    count: number,
    shadowSize: number,
    { fog = false, flares = true } = {},
  ) {
    this.back.renderOrder = -2;
    this.lens.renderOrder = 2000;

    this.wall = new Mesh(this.plane, this.wallMaterial());
    this.wall.receiveShadow = true;
    this.wall.frustumCulled = false;
    this.back.add(this.wall);
    sliceDepth(this.wall, () => 0);
    // Sem holofote não há o que mostrar: nem gasta uma tela inteira de pixels.
    this.back.visible = this.lens.visible = count > 0;

    for (let index = 0; index < count; index++) {
      const light = new SpotLight('#ffffff', 0, 0, 0.3, 0.75, 0);
      light.castShadow = shadowSize > 0;
      light.shadow.mapSize.setScalar(shadowSize || 1);
      light.shadow.radius = 6;
      light.shadow.intensity = 0.72;
      light.shadow.bias = -0.0008;
      light.shadow.normalBias = 1.5;
      const beam = new Mesh(this.plane, beamMaterial(fog));
      beam.frustumCulled = false;
      sliceDepth(beam, () => 0);
      this.back.add(beam);
      scene.add(light, light.target);
      const lamp = { light, beam, color: new Color(), idleColor: new Color() } as Lamp;
      this.aim(lamp, 1);
      lamp.now = { from: lamp.from, x: lamp.x, y: lamp.y, radius: lamp.radius, power: 0 };
      lamp.color.copy(lamp.idleColor);
      this.lamps.push(lamp);
      this.pools.push({ x: 0, radius: 1, color: lamp.color, power: 0 });
    }

    this.flares = new InstancedMesh(this.quad, lensMaterial(true), count);
    this.ghosts = new InstancedMesh(this.quad, lensMaterial(false), count * GHOSTS.length);
    for (const mesh of [this.flares, this.ghosts]) {
      mesh.frustumCulled = false;
      mesh.setColorAt(0, this.tint);
      this.lens.add(mesh);
    }
    this.flares.visible = this.ghosts.visible = flares;
    if (fog) {
      this.dust = dustMotes(random);
      this.lens.add(this.dust.points);
    }
    scene.add(this.back, this.lens);
  }

  /** Luz geral do palco: baixa um pouco quando um holofote acende. */
  get houseLight(): number {
    return 1 - 0.28 * this.brightest;
  }

  update(seconds: number, width: number, height: number, calm: boolean, cue: LightCue): void {
    const unit = Math.min(width, height);
    const jump = Number.isNaN(this.last);
    const elapsed = jump ? 0 : Math.min(LONGEST_STEP_SECONDS, Math.max(0, seconds - this.last));
    this.last = seconds;
    const glide = jump ? 1 : 1 - Math.exp(-elapsed / GLIDE_SECONDS);
    const recolor = jump ? 1 : 1 - Math.exp(-elapsed / RECOLOR_SECONDS);
    const { share, plan, beat, accent } = cue;
    this.brightest = 0;
    this.sun.color.setScalar(0);
    this.dust?.update(seconds, width, height);
    const place = this.place;
    for (let index = 0; index < this.lamps.length; index++) {
      const lamp = this.lamps[index];
      if (seconds > lamp.offAt + FADE_SECONDS) {
        this.aim(lamp, seconds + this.random.range(OFF_SECONDS[0], OFF_SECONDS[1]));
      }
      // Na parte calma, um só passeia; na dança, cada um tem o seu lugar no desenho.
      const idle = index
        ? 0
        : 0.8 *
          smooth((seconds - lamp.onAt) / FADE_SECONDS) *
          (1 - smooth((seconds - lamp.offAt) / FADE_SECONDS));
      lampAt(plan, calm ? 0 : beat, index, this.lamps.length, place);
      const { now } = lamp;
      // O primeiro larga o desenho da dança para seguir quem tem o destaque.
      const follow = index ? 0 : cue.follow;
      const toward = (plain: number, followed: number) => plain + (followed - plain) * follow;
      const power = idle + (place.power - idle) * share;
      // Cada valor vai do passeio para o desenho da dança, e chega aos poucos.
      now.x += (toward(lamp.x + (place.x - lamp.x) * share, cue.focus) - now.x) * glide;
      now.y += (lamp.y + (0.52 - lamp.y) * share - now.y) * glide;
      now.from +=
        (toward(lamp.from + (place.from - lamp.from) * share, cue.focus) - now.from) * glide;
      now.radius +=
        (toward(lamp.radius + (SHOW_RADIUS - lamp.radius) * share, FOLLOW.radius) - now.radius) *
        glide;
      now.power += (toward(power, Math.max(power, FOLLOW.power)) - now.power) * glide;
      // As cores giram juntas pelo arco-íris, sempre distantes umas das outras.
      const turn = Math.floor(beat / COLOR_BEATS) * 0.382 + index / this.lamps.length;
      this.wanted.setHSL(((turn % 1) + 1) % 1, 0.9, 0.65).lerp(lamp.idleColor, 1 - share);
      lamp.color.lerp(this.wanted, recolor);
      const shown = this.rehearsing
        ? 1
        : now.power < 0.004
          ? 0
          : now.power * (1 + ACCENT * accent * Math.max(share, follow));
      if (shown > this.brightest) {
        this.brightest = shown;
        this.sun.at.set(now.from, 0.99);
        this.sun.color.copy(lamp.color).multiplyScalar(shown);
      }
      const roaming = calm ? 0 : (1 - share) * (1 - follow);
      this.placeLamp(lamp, shown, seconds, width, height, roaming);
      const pool = this.pools[index];
      pool.x = lamp.light.target.position.x;
      pool.radius = unit * now.radius;
      pool.power = shown;
      this.placeLens(lamp, index, shown, unit, width, height);
    }
    this.flares.instanceMatrix.needsUpdate = true;
    if (this.flares.instanceColor) this.flares.instanceColor.needsUpdate = true;
    this.ghosts.instanceMatrix.needsUpdate = true;
    if (this.ghosts.instanceColor) this.ghosts.instanceColor.needsUpdate = true;
  }

  private put(mesh: InstancedMesh, at: number, scale: number, x: number, y: number): void {
    this.matrix.makeScale(scale, scale, 1).setPosition(x, y, 0);
    mesh.setMatrixAt(at, this.matrix);
    mesh.setColorAt(at, this.tint);
  }

  resize(width: number, height: number, cameraDistance: number, pixels: Vector2): void {
    const unit = Math.min(width, height);
    const depth = unit * WALL_DISTANCE;
    const scale = ((cameraDistance + depth) / cameraDistance) * 1.05;
    this.wall.position.z = -depth;
    this.wall.scale.set(width * scale, height * scale, 1);
    this.wallUniforms.uScreen.value.copy(pixels);
    this.dust?.resize(pixels.y / height);
    for (const { light } of this.lamps) {
      light.shadow.camera.near = unit * 0.3;
      light.shadow.camera.far = unit * 6;
      light.shadow.camera.updateProjectionMatrix();
    }
  }

  reflect(texture: Texture | null): void {
    this.wallUniforms.uReflection.value = texture;
    this.wallUniforms.uReflectivity.value = texture ? 0.42 : 0;
  }

  /** Posiciona a câmera que vê o palco pelo outro lado do espelho da parede. */
  mirror(camera: PerspectiveCamera, mirrored: PerspectiveCamera): void {
    mirrored.copy(camera);
    mirrored.position.z = 2 * this.wall.position.z - camera.position.z;
    mirrored.rotation.set(0, Math.PI, 0);
    mirrored.updateMatrixWorld();
  }

  dispose(): void {
    this.back.removeFromParent();
    this.lens.removeFromParent();
    this.dust?.dispose();
    this.plane.dispose();
    this.quad.dispose();
    this.wall.material.dispose();
    for (const { light, beam } of this.lamps) {
      this.scene.remove(light, light.target);
      light.dispose();
      beam.material.dispose();
    }
    for (const mesh of [this.flares, this.ghosts]) {
      (mesh.material as ShaderMaterial).dispose();
      mesh.dispose();
    }
  }

  private readonly place: LampPlace = { x: 0, from: 0, power: 0 };

  private aim(lamp: Lamp, onAt: number): void {
    const { random } = this;
    lamp.from = random.range(0.05, 0.95);
    lamp.x = random.range(0.18, 0.82);
    lamp.y = random.range(0.3, 0.75);
    lamp.radius = random.range(0.26, 0.42);
    lamp.drift = random.range(0, Math.PI * 2);
    lamp.onAt = onAt;
    lamp.offAt = onAt + random.range(...ON_SECONDS);
    // Cada holofote de uma cor bem diferente das outras.
    const others = this.lamps.filter((other) => other !== lamp).map(({ hue }) => hue);
    lamp.hue = contrastingHue(random, others);
    lamp.idleColor.setHSL(lamp.hue / 360, 0.9, random.range(0.6, 0.7));
  }

  private placeLamp(
    lamp: Lamp,
    power: number,
    seconds: number,
    width: number,
    height: number,
    /** Quanto ele passeia sozinho, de 0 a 1. */
    roaming: number,
  ): void {
    const { light, beam, color, drift } = lamp;
    const { from, x, y, radius } = lamp.now;
    const unit = Math.min(width, height);
    const wander = unit * 0.09 * roaming;
    const targetX = (x - 0.5) * width + wander * Math.sin(seconds * 0.17 + drift);
    const floating = (0.5 - y) * height + wander * Math.sin(seconds * 0.13 + drift * 2);
    const standing = this.floorHeight + height * 0.12;
    const targetY = floating + (standing - floating) * this.ground;
    const lampX = (from - 0.5) * width;

    light.position.set(lampX, height / 2 + unit * 0.3, unit * 1.2);
    light.target.position.set(targetX, targetY, 0);
    const distance = light.position.distanceTo(light.target.position);
    light.angle = Math.atan((unit * radius) / distance);
    light.color.copy(color);
    light.intensity = INTENSITY * power;
    // Apagada, não gasta tempo desenhando sombra.
    light.shadow.autoUpdate = power > 0;

    beam.visible = power > 0;
    const { uFrom, uTo, uWidth, uColor, uDepth, uTime } = beam.material.uniforms;
    uFrom.value.set(lampX, height * 0.52);
    uTo.value.set(targetX, targetY);
    uWidth.value.set(unit * 0.015, unit * radius);
    uColor.value.copy(color).multiplyScalar(power);
    uDepth.value = -unit * 0.1;
    uTime.value = seconds;
  }

  private placeLens(
    lamp: Lamp,
    index: number,
    power: number,
    unit: number,
    width: number,
    height: number,
  ): void {
    const { color } = lamp;
    const x = (lamp.now.from - 0.5) * width;
    const y = height * 0.49;
    this.tint.copy(color).multiplyScalar(power * 0.75);
    this.put(this.flares, index, unit * 0.32, x, y);
    for (let ghost = 0; ghost < GHOSTS.length; ghost++) {
      const part = GHOSTS[ghost];
      this.tint
        .copy(color)
        .offsetHSL(ghost * 0.09 - 0.18, 0, 0)
        .multiplyScalar(power * part[2] * 0.075);
      const at = 1 - part[0];
      this.put(this.ghosts, index * GHOSTS.length + ghost, unit * part[1], x * at, y * at);
    }
  }

  /** Parede que só responde aos holofotes: a luz geral e o ambiente não chegam nela. */
  private wallMaterial(): MeshLambertMaterial {
    const material = new MeshLambertMaterial({ color: '#6b6480', depthWrite: false });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.wallUniforms);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uReflection;
          uniform float uReflectivity;
          uniform vec2 uScreen;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `if (uReflectivity > 0.0) {
            vec2 at = gl_FragCoord.xy / uScreen;
            at.x = 1.0 - at.x;
            vec3 seen = vec3(0.0);
            for (int i = 0; i < 8; i++) {
              float turn = float(i) * 2.4;
              vec2 offset = vec2(cos(turn), sin(turn)) * sqrt(float(i) + 0.5) * 0.0035;
              offset.x *= uScreen.y / uScreen.x;
              seen += textureLod(uReflection, at + offset, 1.5).rgb;
            }
            outgoingLight += min(seen / 8.0, vec3(1.2)) * uReflectivity;
          }
          // Ruído mínimo, para o degradê escuro não formar faixas.
          // Sem seno: ele repetia o desenho a cada poucos pixels e o grão virava uma grade.
          vec3 mote = fract(vec3(gl_FragCoord.xyx) * 0.1031);
          mote += dot(mote, mote.yzx + 33.33);
          float grain = fract((mote.x + mote.y) * mote.z);
          outgoingLight *= 0.97 + 0.06 * grain;
          #include <opaque_fragment>`,
        );
    };
    return material;
  }
}
