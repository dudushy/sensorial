import {
  NeutralToneMapping,
  DirectionalLight,
  HemisphereLight,
  PMREMGenerator,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Random } from '../show/random';
import { ShowClock, Timeline } from '../show/timeline';
import { Ambience } from './ambience';
import { Choreographer, FruitOnStage } from './choreographer';
import { Expression } from './faces';
import { FruitModel, speciesParts } from './fruit-model';
import { FRUITS } from './fruits';
import { FruitLook } from './looks';

const FIELD_OF_VIEW = 24;
const MAX_PIXEL_RATIO = 2;
/** Em TV 4K, desenha em resolução menor e deixa a tela ampliar: movimento fluido vale mais. */
const MAX_PIXELS = 2_600_000;

/** Aparelho lento: a cada janela de quadros abaixo do aceitável, reduz a resolução. */
const QUALITY = { frames: 90, slowMilliseconds: 26, step: 0.8, min: 0.45 };

const BLINK_EVERY_SECONDS = 5;
const BLINK_SECONDS = 0.35;

/** Desenha o show em 3D, quadro a quadro. Uma unidade da cena vale um pixel da tela. */
export class SceneRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW);
  private readonly resizeObserver = new ResizeObserver(() => this.resize());
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly ambience: Ambience;
  private readonly choreographer: Choreographer;
  private readonly models = new Map<FruitLook, FruitModel>();
  private width: number;
  private height: number;
  private frame = 0;
  private quality = 1;
  private windowStart = 0;
  private windowFrames = 0;
  private warmed = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly clock: ShowClock,
    private readonly timeline: Timeline,
    random: Random,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor('#000000');
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.addLights();

    this.width = canvas.clientWidth || innerWidth;
    this.height = canvas.clientHeight || innerHeight;
    this.ambience = new Ambience(random);
    this.scene.add(this.ambience.root);
    this.choreographer = new Choreographer(random, timeline, this.width, this.height);
  }

  start(): void {
    this.resizeObserver.observe(this.canvas);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.resizeObserver.disconnect();
    cancelAnimationFrame(this.frame);
    for (const model of this.models.values()) model.dispose();
    this.renderer.dispose();
  }

  private readonly tick = (now: number): void => {
    this.adaptQuality(now);
    this.draw();
    // Monta uma espécie por vez, para nenhuma estreia travar o show.
    if (this.warmed < FRUITS.length && this.windowFrames % 12 === 0) speciesParts(this.warmed++);
    this.frame = requestAnimationFrame(this.tick);
  };

  /** Luz de estúdio: principal quente, contraluz fria e reflexos suaves do ambiente. */
  private addLights(): void {
    const generator = new PMREMGenerator(this.renderer);
    this.scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.4;
    generator.dispose();

    const key = new DirectionalLight('#fff4e0', 1.9);
    key.position.set(-0.6, 1, 1.2);
    const rim = new DirectionalLight('#9db8ff', 1.6);
    rim.position.set(1, 0.3, -0.8);
    this.scene.add(key, rim, new HemisphereLight('#ffffff', '#6a5a80', 0.7));
  }

  private adaptQuality(now: number): void {
    // Aba voltou de uma pausa: a janela antiga não diz nada sobre o aparelho.
    if (!this.windowStart || now - this.windowStart > QUALITY.frames * 200) {
      this.windowStart = now;
      this.windowFrames = 0;
    }
    if (++this.windowFrames < QUALITY.frames) return;
    const average = (now - this.windowStart) / this.windowFrames;
    if (average > QUALITY.slowMilliseconds && this.quality > QUALITY.min) {
      this.quality = Math.max(QUALITY.min, this.quality * QUALITY.step);
      this.applySize();
    }
    this.windowStart = now;
    this.windowFrames = 0;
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
    const { width, height, camera, renderer } = this;
    const ratio = Math.min(
      devicePixelRatio || 1,
      MAX_PIXEL_RATIO,
      Math.sqrt(MAX_PIXELS / (width * height)),
    );
    renderer.setPixelRatio(ratio * this.quality);
    renderer.setSize(width, height, false);

    const distance = height / 2 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
    camera.aspect = width / height;
    camera.position.z = distance;
    camera.near = distance * 0.3;
    camera.far = distance * 2;
    camera.updateProjectionMatrix();
  }

  private draw(): void {
    const seconds = this.clock.seconds;
    const beat = this.timeline.beatAt(seconds);
    this.ambience.update(seconds, this.width, this.height, this.reducedMotion.matches);

    const gone = new Set(this.models.keys());
    this.choreographer.stageAt(beat).forEach((fruit, order) => {
      gone.delete(fruit.look);
      this.place(fruit, order, seconds);
    });
    for (const look of gone) {
      this.models.get(look)?.dispose();
      this.models.delete(look);
    }
    this.renderer.render(this.scene, this.camera);
  }

  private place(fruit: FruitOnStage, order: number, seconds: number): void {
    const { look, pose, size } = fruit;
    let model = this.models.get(look);
    if (!model) {
      model = new FruitModel(look, this.renderer);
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
      fruit.x + pose.dx * reach - this.width / 2,
      this.height / 2 - (fruit.y + pose.dy * reach + size / 2),
      0,
    );
    root.scale.set(unit * pose.scaleX, unit * pose.scaleY, unit * pose.scaleX);
    pivot.scale.set(1 + look.stretch, 1 - look.stretch, 1 + look.stretch);

    // Balanço leve o tempo todo, para o volume aparecer mesmo com a fruta parada.
    const rotation = { x: 0.09 * Math.sin(time * 0.6), y: 0.24 * Math.sin(time * 0.45), z: 0 };
    if (!calm) {
      rotation.x += pose.tiltX;
      rotation.y += pose.tiltY;
      rotation.z -= pose.angle;
      rotation[fruit.axis] += fruit.axis === 'z' ? -pose.turn : pose.turn;
    }
    pivot.rotation.set(rotation.x, rotation.y, rotation.z);
    model.express(this.expressionOf(fruit, time));
  }

  private expressionOf(fruit: FruitOnStage, time: number): Expression {
    // Olhos sorrindo no fim de cada passo, como quem gostou.
    if (fruit.progress > 0.86) return 'joy';
    const blink = time % BLINK_EVERY_SECONDS;
    if (blink >= BLINK_SECONDS) return 'open';
    return Math.abs(blink / BLINK_SECONDS - 0.5) < 0.25 ? 'closed' : 'half';
  }
}
