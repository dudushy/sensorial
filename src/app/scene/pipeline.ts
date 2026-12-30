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
import { wholeDepth } from './depth';
import { StageLights } from './stage-lights';

/** Só o que passa do branco da tela brilha: reflexos, luzinhas e holofotes. */
const BLOOM = { strength: 0.42, radius: 0.65, threshold: 1 };
/** A parede é fosca o bastante para o reflexo caber em uma imagem pequena. */
const REFLECTION_SCALE = 1 / 3;

/** Etapas de um quadro: reflexo da parede, cena em HDR, bloom e conversão para a tela. */
export class Pipeline {
  private readonly composer?: EffectComposer;
  private readonly bloom?: UnrealBloomPass;
  private readonly output?: OutputPass;
  private readonly reflection?: WebGLRenderTarget;
  private readonly mirrored = new PerspectiveCamera();
  private readonly pixels = new Vector2();

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    private readonly stage: StageLights,
    /** Partes que o espelho não mostra. */
    private readonly unreflected: { visible: boolean }[],
    graphics: Graphics,
  ) {
    const { extensions } = renderer;
    const floatTargets =
      extensions.has('EXT_color_buffer_float') || extensions.has('EXT_color_buffer_half_float');
    if (!graphics.hdr || !floatTargets) return;

    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: graphics.samples });
    this.composer = new EffectComposer(renderer, target);
    this.bloom = new UnrealBloomPass(
      new Vector2(1, 1),
      BLOOM.strength,
      BLOOM.radius,
      BLOOM.threshold,
    );
    this.output = new OutputPass();
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.bloom);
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
    const { renderer, composer, reflection, pixels } = this;
    renderer.getDrawingBufferSize(pixels);
    composer?.setPixelRatio(renderer.getPixelRatio());
    composer?.setSize(width, height);
    reflection?.setSize(
      Math.ceil(pixels.x * REFLECTION_SCALE),
      Math.ceil(pixels.y * REFLECTION_SCALE),
    );
  }

  render(): void {
    const { renderer, scene, camera, composer, reflection } = this;
    // As sombras são desenhadas uma vez por quadro, na primeira passada.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    wholeDepth(renderer);

    if (reflection) {
      const hidden = this.unreflected.filter(({ visible }) => visible);
      for (const part of hidden) part.visible = false;
      this.stage.mirror(camera, this.mirrored);
      renderer.setRenderTarget(reflection);
      renderer.render(scene, this.mirrored);
      renderer.setRenderTarget(null);
      for (const part of hidden) part.visible = true;
    }
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  dispose(): void {
    this.stage.reflect(null);
    this.reflection?.dispose();
    this.bloom?.dispose();
    this.output?.dispose();
    this.composer?.dispose();
  }
}
