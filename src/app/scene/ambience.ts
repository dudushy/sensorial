import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Euler,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshVertexLitMaterial,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderMaterial,
  Vector3,
  ShaderSource,
  RenderTarget,
} from '../engine';
import { Bag, Random } from '../show/random';
import { smooth } from './easing';
import { FRONT_SLOT, sliceDepth } from './depth';
import type { Graphics } from '../settings/graphics';
import { economyToyMaterial } from './economy';
import { Ink, cutoutMaterial } from './ink';
import { detailOf } from './geometry';
import { bakeOcclusion, occlusionDirections } from './occlusion';
import { SURFACES, SURFACE_SHADER, surfaceUniforms } from './surfaces';
import { TOYS, TOY_KINDS, ToyKind } from './toys';

/** Objetos ao fundo e na frente dos personagens. Em tela de pé cabem menos. */
const BACK = { landscape: 48, portrait: 30 };
const FRONT = { landscape: 6, portrait: 4 };
/** Quantos existem para a densidade máxima. */
const CAPACITY = { back: BACK.landscape * 2, front: FRONT.landscape * 2 };
/** Quanto dura cada clima, em segundos. */
const WEATHER_SECONDS = [35, 70] as const;
const LONG_PAUSE_SECONDS = 2;
/** Lado da folha de um objeto no desenho em 2D, em pixels. */
const CUTOUT_PIXELS = { least: 256, most: 448 };
const TURN = Math.PI * 2;

const MODELS = TOY_KINDS.flatMap((kind) => TOYS[kind].models.map((_, model) => ({ kind, model })));

/** O arco-íris inteiro, em matizes de 0 a 1, com passos que o olho vê como iguais. */
const RAINBOW = [0, 0.07, 0.14, 0.33, 0.48, 0.58, 0.72, 0.83, 0.92];
interface Palette {
  saturation: [min: number, max: number];
  lightness: [min: number, max: number];
}
/** Jeitos de colorir: a cada clima muda a saturação e a claridade, nunca a variedade. */
const PALETTES: Palette[] = [
  { saturation: [0.85, 1], lightness: [0.48, 0.58] },
  { saturation: [0.85, 1], lightness: [0.62, 0.7] },
  { saturation: [0.7, 1], lightness: [0.46, 0.7] },
];

/** O que está caindo, subindo e voando em um trecho do show: poucos tipos, para ter um tema. */
/** O que a música está fazendo agora. */
export interface MusicCue {
  beat: number;
  /** Tempo forte, de 0 a 1. */
  accent: number;
  /** Muda quando a música passa para outra parte. */
  part: number;
}

/** Quanto os objetos crescem no tempo forte. */
const BOUNCE = 0.16;

interface Weather {
  kinds: ToyKind[];
  palette: Palette;
  /** Brisa para os lados, em alturas de tela por segundo. */
  wind: number;
  /** A partir daqui, a próxima parte da música já pode trocá-lo. */
  ripe: number;
  until: number;
}

interface Particle {
  /** Lote em que ele é desenhado, e de quando é essa escolha. */
  mesh?: InstancedMesh;
  epoch?: number;
  kind: ToyKind;
  front: boolean;
  /** Posição de 0 a 1; nos que atravessam a tela, a do meio do caminho. */
  x: number;
  y: number;
  speedX: number;
  speedY: number;
  size: number;
  /** Qual dos modelos do tipo: há três nuvens, três folhas... */
  model: number;
  swing: number;
  /** Batidas de um vaivém inteiro, e de que lado ele começa, em voltas. */
  swingBeats: number;
  side: number;
  phase: number;
  tumble: Vector3;
  color: Color;
  bornAt: number;
  life: number;
}

const INSTANCE_VERTEX = `
varying vec3 vTint;
varying vec3 vNormalView;
varying vec3 vPosition;
void main() {
  vTint = instanceColor;
  vPosition = position;
  mat4 toView = modelViewMatrix * instanceMatrix;
  vNormalView = normalize(mat3(toView) * normal);
  gl_Position = projectionMatrix * toView * vec4(position, 1.0);
}`;

/** Bolha de sabão: quase invisível no meio, com borda furta-cor e um brilho. */
const bubbleMaterial = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: INSTANCE_VERTEX,
    fragmentShader: `
      varying vec3 vTint;
      varying vec3 vNormalView;
      void main() {
        vec3 n = normalize(vNormalView);
        float rim = pow(1.0 - abs(n.z), 1.7);
        vec3 rainbow = 0.55 + 0.45 * cos(6.283 * (n.y * 0.6 + n.x * 0.3 + vec3(0.0, 0.33, 0.67)));
        float shine = smoothstep(0.93, 0.98, dot(n, normalize(vec3(-0.5, 0.6, 0.65))));
        float glint = smoothstep(0.96, 0.99, dot(n, normalize(vec3(0.5, -0.55, 0.65))));
        gl_FragColor = vec4(
          mix(mix(vTint, rainbow, 0.45), vec3(1.0), max(shine, glint * 0.6)),
          clamp(0.07 + rim * 0.8 + shine * 0.9 + glint * 0.35, 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
  });

/** Luzinha de vaga-lume: miolo claro e halo colorido. */
const glowMaterial = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: INSTANCE_VERTEX,
    fragmentShader: `
      varying vec3 vTint;
      varying vec3 vPosition;
      void main() {
        float d = length(vPosition.xy);
        float halo = exp(-d * d * 5.0) * smoothstep(1.0, 0.6, d);
        float core = exp(-d * d * 60.0);
        gl_FragColor = vec4(mix(vTint, vec3(1.0), core * 0.8), halo * 0.65 + core * 0.6);
        // Passa do branco da tela, para o bloom espalhar a luz.
        gl_FragColor.rgb *= 1.8;
        #include <colorspace_fragment>
      }`,
  });

/** Os objetos têm raio perto de 1; os mapas, medidas de personagem. */
const TOY_SCALE = 70;

/** Os mesmos mapas de textura dos personagens. */
function texturize(shader: ShaderSource): void {
  Object.assign(shader.uniforms, surfaceUniforms);
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      attribute float matter;
      flat varying float vMatter;
      varying vec3 vToy, vToyNormal;
      varying mat3 vToyTurn;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vMatter = matter;
      vToy = position * ${TOY_SCALE}.0;
      vToyNormal = normal;
      vToyTurn = normalMatrix * mat3(instanceMatrix);`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      flat varying float vMatter;
      varying vec3 vToy, vToyNormal;
      varying mat3 vToyTurn;
      ${SURFACE_SHADER}`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      int kind = int(max(vMatter, 0.0) + 0.5);
      vec4 feel = SURFACE_FEEL[kind];
      vec3 toyRelief = vec3(0.0);
      float toyWear = 0.5;
      if (uSurfaceFade > 0.0) {
        vec4 map = surfaceMap(vToy, normalize(vToyNormal), kind, toyRelief);
        toyWear = map.z;
        float tone = (map.w - 0.5) * 2.0 * SURFACE_LOOK[kind].z * uSurfaceFade;
        diffuseColor.rgb = surfaceTint(diffuseColor.rgb, tone);
      }`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = feel.x * (0.75 + 0.5 * toyWear);',
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      normal = normalize(normal + mat3(normalize(vToyTurn[0]), normalize(vToyTurn[1]),
        normalize(vToyTurn[2])) * toyRelief * uSurfaceFade);`,
    )
    .replace(
      '#include <lights_physical_fragment>',
      '#include <lights_physical_fragment>\nmaterial.clearcoat = feel.z;',
    );
}

const solidMaterial = (cinematic = false, simple = false) => {
  const base = { vertexColors: true, roughness: 0.38 };
  const material = simple
    ? new MeshVertexLitMaterial(base)
    : cinematic
      ? new MeshPhysicalMaterial({ ...base, clearcoat: 0.8, clearcoatRoughness: 0.08 })
      : new MeshStandardMaterial(base);
  // Cada objeto tem dois tons. A cor, única, serve de semente.
  material.onBeforeCompile = (shader) => {
    if (cinematic) texturize(shader);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      `#include <color_vertex>
        {
          vec3 seed = fract(instanceColor * vec3(37.1, 83.9, 61.7)) * 6.283;
          float tone = 0.5 + 0.5 * sin(dot(position, sin(seed)) * 1.8 + seed.x);
          vColor.rgb *= mix(vec3(1.0), 0.82 + 0.32 * sin(seed + vec3(0.0, 2.1, 4.2)), tone);
        }`,
    );
  };
  return material;
};

/**
 * Objetos que caem, sobem, voam e piscam em volta dos personagens. Os que atravessam a tela
 * nascem e somem fora dela; os outros crescem e encolhem no lugar. Na troca de clima só
 * os que nascem depois mudam, então não há corte.
 */
export class Ambience {
  readonly root = new Group();
  /** Camada que passa na frente dos personagens. */
  readonly front = new Group();
  /** 1 é o normal; vai de 0,25 a 2. */
  density = 1;
  /** Quanto disso aparece agora: na hora da dança, o fundo fica limpo. */
  flow = 1;
  private readonly back = new Group();
  private materials?: Record<'solid' | 'bubble' | 'glow', Material>;
  /** Só no desenho em 2D: a folha de cada modelo, no lugar da malha. */
  private ink?: Ink;
  private readonly cutouts = new Map<string, { sheet: RenderTarget; material: Material }>();
  /** Malhas prontas, por tipo e modelo. As duas camadas usam as mesmas. */
  private readonly shapes = new Map<string, BufferGeometry>();
  private readonly layers = {
    back: new Map<string, InstancedMesh>(),
    front: new Map<string, InstancedMesh>(),
  };
  private readonly bag: Bag<ToyKind>;
  private readonly paletteBag: Bag<Weather['palette']>;
  /** Um saco de cores: antes de repetir uma, saem todas as outras. */
  private readonly hueBag: Bag<number>;
  private readonly particles: Particle[];
  private weather: Weather;
  private music: MusicCue = { beat: 0, accent: 0, part: 0 };
  /** Muda quando os lotes são refeitos: o que cada objeto guardou deixa de valer. */
  private epoch = 0;

  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly euler = new Euler();
  private readonly scale = new Vector3();

  constructor(private readonly random: Random) {
    this.bag = new Bag(random, TOY_KINDS);
    this.paletteBag = new Bag(random, PALETTES);
    this.hueBag = new Bag(random, RAINBOW);
    this.weather = this.createWeather(0);

    this.back.renderOrder = -1;
    this.front.renderOrder = 1000;
    this.root.add(this.back, this.front);
    this.build();

    this.particles = Array.from({ length: CAPACITY.back + CAPACITY.front }, (_, index) => {
      const particle = this.createParticle(index >= CAPACITY.back, 0);
      particle.bornAt = -random.range(0, particle.life);
      return particle;
    });
  }

  /** Monta as malhas no detalhe atual; quem já está voando continua de onde estava. */
  build({ economy, textures, simple }: Partial<Graphics> = {}, ink?: Ink): void {
    this.clear();
    this.ink = ink;
    this.materials = {
      solid: economy ? economyToyMaterial() : solidMaterial(textures, simple),
      bubble: bubbleMaterial(),
      glow: glowMaterial(),
    };
  }

  private shapeOf(kind: ToyKind, model: number): BufferGeometry {
    const key = `${kind} ${model}`;
    let shape = this.shapes.get(key);
    if (!shape) {
      const { models, look = 'solid', surface = 'plastic' } = TOYS[kind];
      shape = models[model]();
      if (this.ink && look !== 'glow') shape = this.flatten(key, shape, look, this.ink);
      this.shapes.set(key, shape);
      if (look === 'solid' && !this.ink) {
        bakeOcclusion([shape], occlusionDirections() / 2);
        // Todos os objetos usam o mesmo programa: o material vai na malha.
        const matter = SURFACES.indexOf(surface);
        const { array } = shape.getAttribute('matter');
        array.forEach((own, index) => (array[index] = own < 0 ? matter : own));
      }
    }
    return shape;
  }

  /** Copia a malha para uma folha e devolve o recorte, que tem dois triângulos. */
  private flatten(
    key: string,
    shape: BufferGeometry,
    look: 'solid' | 'bubble',
    ink: Ink,
  ): BufferGeometry {
    shape.computeBoundingSphere();
    const { center, radius } = shape.boundingSphere!;
    // Sobra papel para o contorno.
    const reach = (center.length() + radius) * 1.1;
    const model = new InstancedMesh(shape, this.materials![look], 1);
    model.setMatrixAt(0, this.matrix.identity());
    model.setColorAt(0, new Color('#ffffff'));
    model.frustumCulled = false;
    const studio = new Scene().add(model);
    const sheet = ink.draw(
      studio,
      reach,
      detailOf() < 1 || ink.frugal ? CUTOUT_PIXELS.least : CUTOUT_PIXELS.most,
      // Eles passam em todos os tamanhos: a folha guarda também as versões menores.
      { outlined: look === 'solid', mipmaps: true },
    );
    this.cutouts.set(key, { sheet, material: cutoutMaterial(sheet.texture, { tinted: true }) });
    model.dispose();
    shape.dispose();
    return new PlaneGeometry(reach * 2, reach * 2);
  }

  /** Lote de um modelo em uma camada, criado na primeira vez em que ele aparece. */
  private meshOf(particle: Particle): InstancedMesh {
    // O lote de cada um fica guardado nele: montar o nome a cada quadro custaria memória.
    if (particle.mesh && particle.epoch === this.epoch) return particle.mesh;
    const { kind, model, front } = particle;
    const layer = this.layers[front ? 'front' : 'back'];
    const key = `${kind} ${model}`;
    let mesh = layer.get(key);
    if (!mesh) {
      const { look = 'solid' } = TOYS[kind];
      const capacity = front ? CAPACITY.front : CAPACITY.back;
      const shape = this.shapeOf(kind, model);
      const material = this.cutouts.get(key)?.material ?? this.materials![look];
      mesh = new InstancedMesh(shape, material, capacity);
      mesh.name = kind;
      mesh.frustumCulled = false;
      mesh.castShadow = look === 'solid';
      mesh.receiveShadow = mesh.castShadow;
      mesh.setColorAt(0, new Color());
      mesh.count = 0;
      // No desenho em 2D, brilho não passa por cima do papel: mancharia o contorno do adesivo.
      const ahead = front && !(this.ink && look === 'glow');
      // Os personagens não escondem quem passa na frente, nem aparecem atrás do fundo.
      sliceDepth(mesh, () => (ahead ? FRONT_SLOT : 0));
      (ahead ? this.front : this.back).add(mesh);
      layer.set(key, mesh);
    }
    particle.mesh = mesh;
    particle.epoch = this.epoch;
    return mesh;
  }

  /**
   * Monta uma malha que ainda falta e a devolve; `undefined` quando todas estão prontas. A
   * abertura chama até acabar; no show, vai uma por quadro, para a troca de nível não engasgar.
   */
  prepare(): BufferGeometry | undefined {
    // Sem objetos em cena, como no modo bebê, nenhum é montado: em 2D, as folhas de todos
    // ocupavam 73 MB de memória de vídeo sem nunca aparecer.
    if (!this.density || this.shapes.size === MODELS.length) return undefined;
    for (let index = 0; index < MODELS.length; index++) {
      const { kind, model } = MODELS[index];
      if (!this.shapes.has(`${kind} ${model}`)) return this.shapeOf(kind, model);
    }
    return undefined;
  }

  private clear(): void {
    for (const layer of [this.layers.back, this.layers.front]) {
      for (const mesh of layer.values()) mesh.dispose();
      layer.clear();
    }
    this.back.clear();
    this.front.clear();
    this.epoch++;
    for (const shape of this.shapes.values()) shape.dispose();
    this.shapes.clear();
    for (const { sheet, material } of this.cutouts.values()) {
      sheet.dispose();
      material.dispose();
    }
    this.cutouts.clear();
    for (const material of Object.values(this.materials ?? {})) material.dispose();
  }

  /** Com `calm`, os objetos só deslizam: sem balançar nem rodopiar. */
  update(
    seconds: number,
    width: number,
    height: number,
    calm = false,
    music: MusicCue = { beat: seconds * 2, accent: 0, part: 0 },
  ): void {
    // Objetos novos chegam com uma parte nova da música, e não no meio de uma frase.
    const turned = music.part !== this.music.part && seconds > this.weather.ripe;
    if (turned || seconds > this.weather.until) this.weather = this.createWeather(seconds);
    this.music = music;
    const shape = width >= height ? 'landscape' : 'portrait';
    this.prepare();
    this.empty(this.back);
    this.empty(this.front);

    for (let index = 0; index < this.particles.length; index++) {
      const { front, bornAt, life } = this.particles[index];
      const late = seconds - bornAt - life;
      if (late > 0) {
        const renewed = this.createParticle(front, seconds);
        // O aparelho ficou suspenso: espalha todos, em vez de juntar na borda.
        if (late > LONG_PAUSE_SECONDS) renewed.bornAt -= this.random.range(0, renewed.life);
        this.particles[index] = renewed;
      }
      const order = front ? index - CAPACITY.back : index;
      const presence = (front ? FRONT : BACK)[shape] * this.density * this.flow - order;
      if (presence <= 0) continue;

      const particle = this.particles[index];
      const mesh = this.meshOf(particle);
      this.place(particle, seconds, width, height, calm, smooth(presence));
      mesh.setMatrixAt(mesh.count, this.matrix);
      mesh.setColorAt(mesh.count, particle.color);
      mesh.count++;
    }

    this.send(this.back);
    this.send(this.front);
  }

  private empty(layer: Group): void {
    const { children } = layer;
    for (let index = 0; index < children.length; index++)
      (children[index] as InstancedMesh).count = 0;
  }

  /** Manda para a placa só os que estão em uso, e não o lote inteiro. */
  private send(layer: Group): void {
    const { children } = layer;
    for (let index = 0; index < children.length; index++) {
      const mesh = children[index] as InstancedMesh;
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      const { instanceMatrix, instanceColor } = mesh;
      instanceMatrix.used = mesh.count * instanceMatrix.itemSize;
      instanceMatrix.needsUpdate = true;
      if (!instanceColor) continue;
      instanceColor.used = mesh.count * instanceColor.itemSize;
      instanceColor.needsUpdate = true;
    }
  }

  /** Calcula em `matrix` onde o objeto está neste instante. */
  private place(
    particle: Particle,
    seconds: number,
    width: number,
    height: number,
    calm: boolean,
    presence: number,
  ): void {
    const { motion, flap, upright } = TOYS[particle.kind];
    const { x, y, speedX, speedY, swing, swingBeats, side, phase } = particle;
    const { tumble, bornAt, life } = particle;
    const { music } = this;
    const unit = Math.min(width, height);
    const age = seconds - bornAt;
    const fromMiddle = age - life / 2;
    // Todos balançam na contagem da dança: metade vai enquanto a outra volta.
    const beat = (music.beat / swingBeats + side) * TURN;
    const sway = calm ? 0 : swing * unit;

    this.position.set(
      (x - 0.5) * width +
        speedX * fromMiddle * (motion === 'cross' ? width : unit) +
        sway * Math.sin(beat),
      (y - 0.5) * height + speedY * fromMiddle * height + sway * 0.35 * Math.cos(beat * 0.7),
      0,
    );

    // Quem entra ou sai com a música cresce ou encolhe, em vez de piscar.
    let size = particle.size * unit * presence * (calm ? 1 : 1 + BOUNCE * music.accent);
    if (motion === 'twinkle' || motion === 'hover') {
      size *= smooth((age / life) * 5) * smooth((1 - age / life) * 5);
      if (motion === 'twinkle' && !calm) {
        // As estrelas se revezam, um grupo em cada tempo.
        size *= 0.78 + 0.22 * Math.cos((music.beat / 4 + side + phase / TURN / 8) * TURN);
      }
    } else {
      // Quem atravessa a tela nasce e some fora dela, mas o reflexo ainda pode estar à vista.
      size *= smooth(age * 2) * smooth((life - age) * 2);
    }
    // Asas batendo: vista de frente, a borboleta fecha e abre.
    const wings = flap && !calm ? 0.62 + 0.38 * Math.sin(age * flap + phase) : 1;
    this.scale.setScalar(size);
    this.scale.x *= wings;
    // Quem voa olha para onde vai.
    const turned = particle.kind === 'flyer' && speedX < 0;

    if (upright) {
      this.euler.set(0, turned ? Math.PI : 0, calm ? 0 : -Math.cos(beat) * 0.22);
    } else if (this.ink) {
      // Papel não vira de lado: gira no plano e, ao cair, mostra a frente e o verso.
      const spin = calm ? 0 : age;
      this.scale.x *= Math.cos(tumble.y * spin * 0.8) * 0.4 + 0.6;
      this.euler.set(0, 0, phase * 2 + tumble.z * spin);
    } else {
      const spin = calm ? 0 : age;
      this.euler.set(phase + tumble.x * spin, tumble.y * spin, phase * 2 + tumble.z * spin);
    }
    this.matrix.compose(this.position, this.rotation.setFromEuler(this.euler), this.scale);
  }

  private createWeather(seconds: number): Weather {
    const { random } = this;
    return {
      kinds: Array.from({ length: random.int(1, 3) }, () => this.bag.draw()),
      palette: this.paletteBag.draw(),
      wind: random.range(-0.012, 0.012),
      ripe: seconds + WEATHER_SECONDS[0] * 0.6,
      until: seconds + random.range(...WEATHER_SECONDS) * 1.5,
    };
  }

  private createParticle(front: boolean, bornAt: number): Particle {
    const { random, weather } = this;
    const kind = random.pick(weather.kinds);
    const { motion, slow = 1, lightness, size: baseSize, flat } = TOYS[kind];
    const size = baseSize * random.range(0.55, 1.35) * (front ? 1.35 : 1);
    // Margem para nascer e sumir inteiro fora da tela, já contando o balanço.
    const travel = 1.12 + size * 5;
    const crossing = random.range(22, 42) * (front ? 0.8 : 1) * slow;
    const speed = travel / crossing;
    const crosses = motion === 'fall' || motion === 'rise' || motion === 'cross';
    // Peças finas não ficam de perfil, onde sumiriam.
    const tumble = flat ? 0 : 0.7;

    return {
      kind,
      front,
      x: motion === 'cross' ? 0.5 : random.range(-0.03, 1.03),
      y: motion === 'fall' || motion === 'rise' ? 0.5 : random.range(0.05, 0.95),
      speedX:
        motion === 'cross'
          ? speed * random.pick([1, -1])
          : weather.wind + random.range(-0.003, 0.003),
      speedY: motion === 'fall' ? -speed : motion === 'rise' ? speed : 0,
      size,
      model: random.int(0, TOYS[kind].models.length - 1),
      swing: random.range(0.012, 0.045),
      swingBeats: random.pick([8, 8, 16]),
      side: random.pick([0, 0.5]),
      phase: flat ? 0 : random.range(0, TURN),
      tumble: new Vector3(
        random.range(-tumble, tumble),
        random.range(-tumble, tumble),
        random.range(-0.35, 0.35),
      ),
      color: new Color().setHSL(
        (this.hueBag.draw() + random.range(-0.025, 0.025) + 1) % 1,
        random.range(...weather.palette.saturation),
        lightness ?? random.range(...weather.palette.lightness),
      ),
      bornAt,
      life: crosses ? crossing : random.range(9, 20),
    };
  }
}
