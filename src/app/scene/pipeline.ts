import {
  HalfFloatType,
  LinearMipmapLinearFilter,
  PerspectiveCamera,
  Scene,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Graphics } from '../settings/graphics';
import { CinemaPass } from './cinema';
import { wholeDepth } from './depth';
import { StageLights } from './stage-lights';

/** Só o que passa do branco da tela brilha: reflexos, luzinhas e holofotes. */
const BLOOM = { strength: 0.36, radius: 0.65, threshold: 1.25 };
const CINEMATIC_BLOOM = { strength: 0.3, radius: 0.75, threshold: 1.5 };
/** A parede é fosca o bastante para o reflexo caber em uma imagem pequena. */
const REFLECTION_SCALE = 1 / 3;
const CINEMATIC_REFLECTION_SCALE = 1 / 2;

/** Com tantos pixels por ponto da tela, metade das amostras já alisa as bordas. */
const DENSE_SCREEN = { ratio: 1.5, samples: 4 };

/** O que muda na gravação de um vídeo, sem pressa. */
export interface PipelineOptions {
  /** Pixels reais por ponto da tela. */
  pixelRatio: number;
  /** Sombras e reflexo refeitos em todos os quadros, e não em quadros alternados. */
  thorough: boolean;
}

/** Etapas de um quadro: reflexo da parede, cena em HDR, bloom e conversão para a tela. */
export class Pipeline {
  private readonly composer?: EffectComposer;
  private readonly bloom?: UnrealBloomPass;
  private readonly cinema?: CinemaPass;
  private readonly output?: OutputPass;
  private readonly reflectionScale: number;
  private readonly reflection?: WebGLRenderTarget;
  private readonly mirrored = new PerspectiveCamera();
  private readonly pixels = new Vector2();
  private frame = 0;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    private readonly stage: StageLights,
    /** Partes que o espelho não mostra. */
    private readonly unreflected: { visible: boolean }[],
    graphics: Graphics,
    private readonly options: PipelineOptions,
  ) {
    this.reflectionScale = graphics.cinematic ? CINEMATIC_REFLECTION_SCALE : REFLECTION_SCALE;
    const { extensions } = renderer;
    const floatTargets =
      extensions.has('EXT_color_buffer_float') || extensions.has('EXT_color_buffer_half_float');
    if (!graphics.hdr || !floatTargets) return;

    const dense = options.pixelRatio >= DENSE_SCREEN.ratio;
    const samples = Math.min(graphics.samples, dense ? DENSE_SCREEN.samples : Infinity);
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples });
    this.composer = new EffectComposer(renderer, target);
    const { strength, radius, threshold } = graphics.cinematic ? CINEMATIC_BLOOM : BLOOM;
    if (graphics.bloom) {
      const bloom = new UnrealBloomPass(new Vector2(1, 1), strength, radius, threshold);
      // O brilho é um borrão: metade da resolução não se nota e custa um quarto.
      const setSize = bloom.setSize.bind(bloom);
      bloom.setSize = (width, height) => setSize(width / 2, height / 2);
      this.bloom = bloom;
    }
    this.output = new OutputPass();
    this.composer.addPass(new RenderPass(scene, camera));
    if (this.bloom) this.composer.addPass(this.bloom);
    if (graphics.cinematic) this.composer.addPass((this.cinema = new CinemaPass()));
    this.composer.addPass(this.output);

    if (graphics.reflections) {
      this.reflection = new WebGLRenderTarget(1, 1, {
        type: HalfFloatType,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
      });
      stage.reflect(this.reflection.texture);
    }
  }

  /** Chamar depois de mudar o tamanho do `renderer`. */
  resize(width: number, height: number): void {
    this.frame = 0;
    const { renderer, composer, reflection, pixels } = this;
    renderer.getDrawingBufferSize(pixels);
    composer?.setPixelRatio(renderer.getPixelRatio());
    composer?.setSize(width, height);
    reflection?.setSize(
      Math.ceil(pixels.x * this.reflectionScale),
      Math.ceil(pixels.y * this.reflectionScale),
    );
  }

  render(seconds: number): void {
    const { renderer, scene, camera, composer, reflection } = this;
    const { thorough } = this.options;
    // Sombras e reflexo se revezam: tudo se move devagar, e metade da frequência não se nota.
    const turn = this.frame++;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = thorough || turn % 2 === 0;
    wholeDepth(renderer);

    if (reflection && (thorough || turn === 0 || turn % 2 === 1)) {
      const hidden = this.unreflected.filter(({ visible }) => visible);
      for (const part of hidden) part.visible = false;
      this.stage.mirror(camera, this.mirrored);
      renderer.setRenderTarget(reflection);
      renderer.render(scene, this.mirrored);
      renderer.setRenderTarget(null);
      for (const part of hidden) part.visible = true;
    }
    if (this.cinema) {
      this.cinema.sun.at.copy(this.stage.sun.at);
      this.cinema.sun.color.copy(this.stage.sun.color);
      this.cinema.seconds = seconds;
    }
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  dispose(): void {
    this.stage.reflect(null);
    this.reflection?.dispose();
    this.bloom?.dispose();
    this.cinema?.dispose();
    this.output?.dispose();
    this.composer?.dispose();
  }
}
