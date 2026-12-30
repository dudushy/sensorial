import {
  NeutralToneMapping,
  DirectionalLight,
  HemisphereLight,
  PMREMGenerator,
  PerspectiveCamera,
  Scene,
  Vector2,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Definition, Preset, Quality, Rendering, renderingOf } from '../settings/graphics';
import { Random } from '../show/random';
import { ShowClock, Timeline } from '../show/timeline';
import { Ambience } from './ambience';
import { Choreographer, Performer } from './choreographer';
import { Expression } from './faces';
import { clearAccessories } from './accessories';
import {
  CharacterModel,
  clearSpecies,
  isReady,
  prepareSpecies,
  trimSpecies,
} from './character-model';
import { setDetail } from './geometry';
import { Look } from './looks';
import { Pace } from './pace';
import { Pipeline } from './pipeline';
import { clearSurfaces, loadSurfaces, surfaceUniforms } from './surfaces';
import { StageLights } from './stage-lights';

const FIELD_OF_VIEW = 24;

/** Aparelho lento: a cada janela de quadros abaixo do aceitável, reduz a resolução. */
const QUALITY = { step: [0.6, 0.85], min: 0.45 } as const;
/** Abaixo desta resolução, é melhor descer o nível dos gráficos. */
const LOWER_LEVEL_BELOW = 0.7;

/** Luz geral, antes de os holofotes a baixarem. */
const HOUSE = { key: 1.9, rim: 1.6, sky: 0.7, environment: 0.4 };
/** No nível de cinema, mais reflexos do estúdio na casca. */
const CINEMATIC_ENVIRONMENT = 0.6;

/** Com mais que isto por montar, é o começo do show, e os quadros ainda não contam. */
const CROWDED = 4;

const BLINK_EVERY_SECONDS = 5;
const BLINK_SECONDS = 0.35;

/** Desenha o show em 3D, quadro a quadro. Uma unidade da cena vale um pixel da tela. */
export class SceneRenderer {
  private renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW);
  private readonly resizeObserver = new ResizeObserver(() => this.resize());
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly ambience: Ambience;
  private readonly choreographer: Choreographer;
  private readonly models = new Map<Look, CharacterModel>();
  private width: number;
  private height: number;
  private frame = 0;
  private readonly key = new DirectionalLight('#fff4e0');
  private readonly rim = new DirectionalLight('#9db8ff');
  private readonly sky = new HemisphereLight('#ffffff', '#6a5a80');
  private stage!: StageLights;
  private pipeline!: Pipeline;
  private level: Quality;
  private definition: Definition;
  private graphics: Rendering;
  /** Se a tela atual tem antisserrilhado; só dá para escolher ao criá-la. */
  private antialias: boolean;
  /** Fração da resolução, reduzida quando os quadros atrasam. */
  private quality = 1;
  private retriedResolution = false;
  private readonly pace = new Pace();
  private drawn = 0;
  /** Quem espera para entrar e ainda não tem malha. */
  private pending: number[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private readonly clock: ShowClock,
    private readonly timeline: Timeline,
    private readonly random: Random,
    preset: Preset,
    /** Quadros lentos: devolve se o nível dos gráficos vai baixar. */
    private readonly onSlow: () => boolean,
    /** Quadros com folga: o nível dos gráficos pode subir. */
    private readonly onSmooth: () => void,
    /** Defeito que deixaria a tela preta: quem chama mostra o motivo. */
    private readonly onFailure: (reason: string) => void,
  ) {
    this.level = preset.quality;
    this.definition = preset.definition;
    this.graphics = renderingOf(this.level, this.definition);
    this.antialias = this.graphics.antialias;
    this.renderer = this.createRenderer();
    this.addLights();

    this.width = canvas.clientWidth || innerWidth;
    this.height = canvas.clientHeight || innerHeight;
    this.ambience = new Ambience(random);
    this.scene.add(this.ambience.root);
    this.choreographer = new Choreographer(random, timeline, this.width, this.height);
    this.build();
    this.configure(preset);
  }

  private createRenderer(): WebGLRenderer {
    const { canvas, antialias } = this;
    const renderer = new WebGLRenderer({
      canvas,
      antialias,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor('#000000');
    renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      const logs = [vertex, fragment].map((shader) => gl.getShaderInfoLog(shader));
      const reason = [...logs, gl.getProgramInfoLog(program)].filter(Boolean).join(' ');
      this.fail(`Shader: ${reason || `erro ${gl.getError()}`}`);
    };
    canvas.addEventListener('webglcontextlost', () => {
      // Uma tela que já foi trocada pode parar em paz.
      if (canvas === this.canvas) this.fail('A placa de vídeo parou.');
    });
    canvas.addEventListener('webglcontextrestored', () => this.onFailure(''));
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 0.95;
    return renderer;
  }

  /** Troca a tela por outra, com ou sem antisserrilhado. A dança continua de onde estava. */
  private replaceCanvas(): void {
    const { canvas, renderer } = this;
    this.antialias = this.graphics.antialias;
    this.canvas = canvas.cloneNode() as HTMLCanvasElement;
    this.scene.environment?.dispose();
    this.scene.environment = null;
    renderer.dispose();
    renderer.forceContextLoss();
    this.renderer = this.createRenderer();
    canvas.replaceWith(this.canvas);
    this.resizeObserver.disconnect();
    this.resizeObserver.observe(this.canvas);
  }

  /** Quadros desenhados até agora e tamanho real da imagem, para os ajustes. */
  get reading(): { frames: number; width: number; height: number } {
    const { width, height } = this.canvas;
    return { frames: this.drawn, width, height };
  }

  private fail(reason: string): void {
    console.error('Falha ao desenhar a cena.', reason);
    this.onFailure(reason.slice(0, 300));
  }

  /** Quanto o palco se mexe agora, de 0 a 1. A música acompanha. */
  get movement(): number {
    return this.choreographer.movement;
  }

  /** Aplica os ajustes sem interromper a dança. */
  configure({ quality, definition, density }: Preset): void {
    this.ambience.density = density;
    this.choreographer.density = density;
    if (quality === this.level && definition === this.definition) return;
    this.level = quality;
    this.definition = definition;
    this.graphics = renderingOf(quality, definition);
    this.quality = 1;
    this.retriedResolution = false;
    this.pace.reset();
    this.build();
    this.applySize();
  }

  start(): void {
    this.resizeObserver.observe(this.canvas);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.resizeObserver.disconnect();
    cancelAnimationFrame(this.frame);
    this.clearModels();
    clearSurfaces();
    this.pipeline.dispose();
    this.stage.dispose();
    this.renderer.dispose();
  }

  private readonly tick = (now: number): void => {
    // Com uma malha montada a cada quadro, o tempo não diz nada.
    const verdict = this.pace.record(now, this.pending.length > CROWDED);
    if (this.pace.probing) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    if (verdict === 'slow') this.slowDown();
    if (verdict === 'smooth') this.speedUp();
    try {
      this.draw();
    } catch (error) {
      // Sem isto, o show pararia em uma tela preta sem explicação.
      this.fail(error instanceof Error ? error.message : String(error));
      return;
    }
    // Monta aos poucos quem vai entrar, para nenhuma estreia travar o show.
    const { waiting } = this.choreographer;
    this.pending = waiting.filter((species) => !isReady(species));
    if (this.pending.length) prepareSpecies(this.pending[0]);
    else trimSpecies(new Set([...waiting, ...[...this.models.keys()].map((look) => look.species)]));
    this.frame = requestAnimationFrame(this.tick);
  };

  /** Luz de estúdio: principal quente, contraluz fria e reflexos suaves do ambiente. */
  private addLights(): void {
    this.rim.position.set(1, 0.3, -0.8);
    this.key.shadow.radius = 4;
    this.key.shadow.bias = -0.0008;
    this.key.shadow.normalBias = 2;
    this.scene.add(this.key, this.key.target, this.rim, this.sky);
  }

  private addEnvironment(): void {
    const generator = new PMREMGenerator(this.renderer);
    this.scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    generator.dispose();
  }

  /** Monta o que depende do nível dos gráficos. Quem está em cena é refeito na hora. */
  private build(): void {
    const { graphics } = this;
    this.clearModels();
    clearSpecies();
    clearAccessories();
    setDetail(graphics.detail);
    this.pipeline?.dispose();
    this.stage?.dispose();
    // Em HDR, quem suaviza as bordas é a própria cena, e a tela não importa.
    if (!graphics.hdr && graphics.antialias !== this.antialias) this.replaceCanvas();
    this.ambience.build(graphics);
    if (graphics.cinematic) {
      // Sem os mapas o show continua, só com menos detalhe.
      loadSurfaces(this.renderer).catch((error) => console.warn('Sem mapas de textura.', error));
    } else clearSurfaces();
    if (!graphics.economy && !this.scene.environment) this.addEnvironment();

    this.renderer.shadowMap.enabled = graphics.shadowSize > 0;
    this.key.castShadow = graphics.shadowSize > 0;
    this.key.shadow.mapSize.setScalar(graphics.shadowSize || 1);
    this.key.shadow.map?.dispose();
    this.key.shadow.map = null;
    this.stage = new StageLights(
      this.scene,
      this.random,
      graphics.spotlights,
      graphics.shadowSize,
      graphics.cinematic,
    );
    this.pipeline = new Pipeline(
      this.renderer,
      this.scene,
      this.camera,
      this.stage,
      [this.stage.back, this.stage.lens, this.ambience.front],
      graphics,
    );
  }

  private clearModels(): void {
    for (const model of this.models.values()) model.dispose();
    this.models.clear();
  }

  /** Quadros atrasados: primeiro cai a resolução, depois o nível, se estiver no automático. */
  private slowDown(): void {
    const { adaptive } = this.graphics;
    if ((!adaptive || this.quality < LOWER_LEVEL_BELOW) && this.onSlow()) return;
    if (!adaptive || this.quality <= QUALITY.min) return;
    // Quanto mais atrasado, maior o corte: não espera várias rodadas travado.
    const [least, most] = QUALITY.step;
    const step = Math.min(most, Math.max(least, Math.sqrt(16.7 / this.pace.typical)));
    this.quality = Math.max(QUALITY.min, this.quality * step);
    this.applySize();
  }

  /** Folga por um bom tempo: devolve a resolução, uma vez por nível, e depois sobe o nível. */
  private speedUp(): void {
    if (this.quality === 1) {
      this.onSmooth();
      return;
    }
    // Na TV, o corte é o que mantém o show fluido.
    if (this.retriedResolution || this.graphics.economy) return;
    this.retriedResolution = true;
    this.quality = 1;
    this.applySize();
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    this.width = clientWidth;
    this.height = clientHeight;
    this.applySize();
    this.choreographer.resize(clientWidth, clientHeight, this.timeline.beatAt(this.clock.seconds));
    this.draw();
  }

  private applySize(): void {
    const { width, height, camera, renderer, key } = this;
    const { maxPixels, maxPixelRatio, scale } = this.graphics;
    const ratio = Math.min(
      devicePixelRatio || 1,
      maxPixelRatio,
      Math.sqrt(maxPixels / (width * height)),
    );
    renderer.setPixelRatio(ratio * scale * this.quality);
    renderer.setSize(width, height, false);

    const distance = height / 2 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
    camera.aspect = width / height;
    camera.position.z = distance;
    camera.near = distance * 0.3;
    camera.far = distance * 2;
    camera.updateProjectionMatrix();

    const unit = Math.min(width, height);
    key.position.set(-0.36, 0.6, 0.72).multiplyScalar(unit * 2.5);
    Object.assign(key.shadow.camera, {
      left: -width * 0.58,
      right: width * 0.58,
      top: height * 0.75,
      bottom: -height * 0.75,
      near: unit * 0.2,
      far: unit * 2.5 + Math.max(width, height) * 1.2,
    });
    key.shadow.camera.updateProjectionMatrix();
    this.pipeline.resize(width, height);
    this.stage.resize(width, height, distance, renderer.getDrawingBufferSize(new Vector2()));
  }

  /** Luz geral mais baixa com holofote aceso, e reflexos que passeiam devagar. */
  private updateLights(seconds: number): void {
    const { stage, scene } = this;
    const { uSurfaces, uSurfaceFade } = surfaceUniforms;
    // Aparecem aos poucos, sem troca visível.
    if (uSurfaces.value) uSurfaceFade.value = Math.min(1, uSurfaceFade.value + 0.01);
    stage.update(seconds, this.width, this.height, this.reducedMotion.matches);
    this.key.intensity = HOUSE.key * stage.houseLight;
    this.rim.intensity = HOUSE.rim * stage.houseLight;
    this.sky.intensity = HOUSE.sky * stage.houseLight;
    const studio = this.graphics.cinematic ? CINEMATIC_ENVIRONMENT : HOUSE.environment;
    scene.environmentIntensity = studio * stage.houseLight;
    scene.environmentRotation.y = seconds * 0.06;
  }

  private draw(): void {
    const seconds = this.clock.seconds;
    const beat = this.timeline.beatAt(seconds);
    this.ambience.update(seconds, this.width, this.height, this.reducedMotion.matches);

    const gone = new Set(this.models.keys());
    this.choreographer.stageAt(beat).forEach((performer, order) => {
      gone.delete(performer.look);
      this.place(performer, order, seconds);
    });
    for (const look of gone) {
      this.models.get(look)?.dispose();
      this.models.delete(look);
    }
    this.updateLights(seconds);
    this.pipeline.render(seconds);
    this.drawn++;
  }

  private place(performer: Performer, order: number, seconds: number): void {
    const { look, pose, size } = performer;
    let model = this.models.get(look);
    if (!model) {
      model = new CharacterModel(look, this.graphics);
      this.models.set(look, model);
      this.scene.add(model.root);
    }
    // Com "reduzir movimento" ligado no aparelho: sem girar e quase sem sair do lugar.
    const calm = this.reducedMotion.matches;
    const reach = calm ? 0.12 : 1;
    const unit = size / 200;
    const time = seconds + look.timeOffset;

    const { root, pivot } = model;
    root.renderOrder = order;
    root.position.set(
      performer.x + pose.dx * reach - this.width / 2,
      this.height / 2 - (performer.y + pose.dy * reach + size / 2),
      0,
    );
    root.scale.set(unit * pose.scaleX, unit * pose.scaleY, unit * pose.scaleX);
    // Balanço leve o tempo todo, para o volume aparecer mesmo com o personagem parado.
    const rotation = { x: 0.09 * Math.sin(time * 0.6), y: 0.24 * Math.sin(time * 0.45), z: 0 };
    if (!calm) {
      rotation.x += pose.tiltX;
      rotation.y += pose.tiltY;
      rotation.z -= pose.angle;
      rotation[performer.axis] += performer.axis === 'z' ? -pose.turn : pose.turn;
    }
    pivot.rotation.set(rotation.x, rotation.y, rotation.z);
    model.express(this.expressionOf(performer, time));
  }

  private expressionOf(performer: Performer, time: number): Expression {
    // Olhos sorrindo no fim de cada passo, como quem gostou.
    if (performer.progress > 0.86) return 'joy';
    const blink = time % BLINK_EVERY_SECONDS;
    if (blink >= BLINK_SECONDS) return 'open';
    return Math.abs(blink / BLINK_SECONDS - 0.5) < 0.25 ? 'closed' : 'half';
  }
}
