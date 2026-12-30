import { Random } from '../show/random';
import { ShowClock, Timeline } from '../show/timeline';
import { Ambience } from './ambience';
import { Choreographer, FruitOnStage } from './choreographer';
import { FRUITS, drawAccessory, drawBody, drawFace } from './fruits';
import { FruitLook } from './looks';

/** Folga em volta da fruta no desenho guardado: contorno e enfeite passam do raio 100. */
const SPRITE_RADIUS = 118;
const MAX_PIXEL_RATIO = 2;
/** Em TV 4K, desenha em resolução menor e deixa a tela ampliar: movimento fluido vale mais. */
const MAX_PIXELS = 3_200_000;

const BLINK_EVERY_SECONDS = 5;
const BLINK_SECONDS = 0.35;

interface Sprite {
  canvas: HTMLCanvasElement;
  /** Pixels por unidade do desenho. */
  scale: number;
}

/** Desenha o show no canvas, quadro a quadro. */
export class SceneRenderer {
  private readonly context: CanvasRenderingContext2D;
  private readonly resizeObserver = new ResizeObserver(() => this.resize());
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly ambience: Ambience;
  private readonly choreographer: Choreographer;
  /** Corpo já desenhado de cada fruta; some da memória junto com a aparência. */
  private readonly sprites = new WeakMap<FruitLook, Sprite>();
  private width = 0;
  private height = 0;
  private pixelRatio = 1;
  private frame = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly clock: ShowClock,
    private readonly timeline: Timeline,
    random: Random,
  ) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Este navegador não tem canvas 2D.');
    this.context = context;
    this.width = canvas.clientWidth || innerWidth;
    this.height = canvas.clientHeight || innerHeight;
    this.ambience = new Ambience(random);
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
  }

  private readonly tick = (): void => {
    this.draw();
    this.frame = requestAnimationFrame(this.tick);
  };

  private resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;

    this.width = clientWidth;
    this.height = clientHeight;
    this.pixelRatio = Math.min(
      devicePixelRatio || 1,
      MAX_PIXEL_RATIO,
      Math.sqrt(MAX_PIXELS / (clientWidth * clientHeight)),
    );
    this.canvas.width = Math.round(clientWidth * this.pixelRatio);
    this.canvas.height = Math.round(clientHeight * this.pixelRatio);
    this.choreographer.resize(clientWidth, clientHeight, this.timeline.beatAt(this.clock.seconds));
    this.draw();
  }

  private draw(): void {
    const { context, pixelRatio, width, height } = this;
    const seconds = this.clock.seconds;
    const beat = this.timeline.beatAt(seconds);

    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.fillStyle = '#000000';
    context.fillRect(0, 0, width, height);
    this.ambience.draw(context, seconds, this.timeline.sceneAt(beat).index, width, height);
    for (const fruit of this.choreographer.stageAt(beat)) this.drawFruit(fruit, seconds);
  }

  private drawFruit(fruit: FruitOnStage, seconds: number): void {
    const { context } = this;
    const { look, pose, size } = fruit;
    // Com "reduzir movimento" ligado no aparelho: sem girar e quase sem sair do lugar.
    const calm = this.reducedMotion.matches;
    const reach = calm ? 0.12 : 1;
    const unit = size / 200;
    const sprite = this.spriteFor(look, unit * this.pixelRatio);

    context.save();
    // Achata a partir da base e gira em volta do centro.
    context.translate(fruit.x + pose.dx * reach, fruit.y + pose.dy * reach + size / 2);
    context.scale(unit * pose.scaleX, unit * pose.scaleY);
    context.translate(0, -100);
    if (!calm) context.rotate(pose.angle);
    context.scale(1 + look.stretch, 1 - look.stretch);
    context.drawImage(
      sprite.canvas,
      -SPRITE_RADIUS,
      -SPRITE_RADIUS,
      SPRITE_RADIUS * 2,
      SPRITE_RADIUS * 2,
    );

    const blink = (seconds + look.blinkOffset) % BLINK_EVERY_SECONDS;
    const open = blink < BLINK_SECONDS ? 1 - Math.sin((blink / BLINK_SECONDS) * Math.PI) : 1;
    // Olhos sorrindo no fim de cada passo, como quem gostou.
    const joy = fruit.progress > 0.86;
    for (const face of FRUITS[look.species].faces) drawFace(context, face, look.face, open, joy);
    if (look.accessory === 'glasses') {
      for (const face of FRUITS[look.species].faces) {
        drawAccessory(context, look.accessory, look.accessoryHue, [face.x, face.y], face.scale);
      }
    }
    context.restore();
  }

  private spriteFor(look: FruitLook, scale: number): Sprite {
    const existing = this.sprites.get(look);
    if (existing && existing.scale >= scale * 0.9) return existing;

    // Um pouco maior que o pedido, para não redesenhar a cada quadro enquanto a fruta cresce.
    const target = scale * 1.15;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.ceil(SPRITE_RADIUS * 2 * target);
    const context = canvas.getContext('2d');
    if (context) {
      context.scale(target, target);
      context.translate(SPRITE_RADIUS, SPRITE_RADIUS);
      const fruit = FRUITS[look.species];
      drawBody(context, fruit, look.hueShift, look.lightShift);
      if (look.accessory && look.accessory !== 'glasses') {
        drawAccessory(context, look.accessory, look.accessoryHue, fruit.clip ?? [38, -52], 1);
      }
    }
    const sprite = { canvas, scale: target };
    this.sprites.set(look, sprite);
    return sprite;
  }
}
