import {
  Bloom,
  Color,
  HalfFloatType,
  LinearMipmapLinearFilter,
  PerspectiveCamera,
  RenderTarget,
  Renderer,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
} from '../engine';
import { Graphics } from '../settings/graphics';
import { wholeDepth } from './depth';
import {
  FilmParts,
  FilmUniforms,
  SHAFT_SCALE,
  filmMaterial,
  lightsMaterial,
  shaftsMaterial,
} from './film';
import { StageLights } from './stage-lights';

/** Só o que passa do branco da tela brilha: reflexos, luzinhas e holofotes. */
const BLOOM = { strength: 0.36, radius: 0.65, threshold: 1.25 };
const CINEMATIC_BLOOM = { strength: 0.3, radius: 0.75, threshold: 1.5 };

/** Com tantos pixels por ponto da tela, metade das amostras já alisa as bordas. */
const DENSE_SCREEN = { ratio: 1.5, samples: 4 };

/** O que muda na gravação de um vídeo, sem pressa. */
export interface PipelineOptions {
  /** Pixels reais por ponto da tela. */
  pixelRatio: number;
  /** Sombras e reflexo refeitos em todos os quadros, e não em quadros alternados. */
  thorough: boolean;
}

/** O reflexo no chão, visto por quem desenha o quadro. */
export interface Mirror {
  /** Há chão em cena para refletir alguém? */
  readonly active: boolean;
  /** Altura da linha em que a imagem se dobra, do centro da tela para cima. */
  readonly line: number;
  /** Põe cada um no lugar em que o reflexo encosta nos pés dele, ou de volta. */
  shift(reflected: boolean): void;
  show(image: Texture | null): void;
}

/** Etapas de um quadro: reflexo do chão, cena em HDR, brilho e conversão para a tela. */
export class Pipeline {
  /** A cena em HDR; sem ela, o desenho vai direto para a tela. */
  private readonly stageImage?: RenderTarget;
  private readonly bloom?: Bloom;
  private readonly shafts?: {
    /** As luzes da cena, já no tamanho dos raios. */
    lights: RenderTarget;
    gather: ShaderMaterial;
    image: RenderTarget;
    material: ShaderMaterial;
  };
  private readonly texel = new Vector2();
  private film?: ShaderMaterial;
  private parts: FilmParts = { bloom: false, rays: false, lens: false, grain: false };
  private readonly filmUniforms: FilmUniforms = {
    tDiffuse: { value: null },
    tBloom: { value: null },
    tShafts: { value: null },
    uBloom: { value: 0 },
    uSunColor: { value: new Color(0) },
    uTime: { value: 0 },
  };
  private readonly sun = new Vector2();
  /** O piso é fosco o bastante para o reflexo caber em uma imagem pequena. */
  private readonly reflectionScale: number;
  private readonly reflection?: RenderTarget;
  private readonly mirrored = new PerspectiveCamera();
  private readonly pixels = new Vector2(1, 1);
  private frame = 0;
  private height = 1;

  constructor(
    private readonly renderer: Renderer,
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    private readonly stage: StageLights,
    private readonly mirror: Mirror,
    /** Partes que o espelho não mostra. */
    private readonly unreflected: { visible: boolean }[],
    graphics: Graphics,
    private readonly options: PipelineOptions,
  ) {
    this.reflectionScale = graphics.reflections;
    if (!graphics.hdr || !renderer.floatTargets) return;

    const dense = options.pixelRatio >= DENSE_SCREEN.ratio;
    const samples = Math.min(graphics.samples, dense ? DENSE_SCREEN.samples : Infinity);
    this.stageImage = new RenderTarget(1, 1, { type: HalfFloatType, samples });
    this.filmUniforms.tDiffuse.value = this.stageImage.texture;
    const { strength, radius, threshold } = graphics.textures ? CINEMATIC_BLOOM : BLOOM;
    if (graphics.bloom) {
      this.bloom = new Bloom(threshold, radius);
      this.filmUniforms.tBloom.value = this.bloom.texture;
      this.filmUniforms.uBloom.value = strength * graphics.bloom;
    }
    if (graphics.rays) {
      const lights = new RenderTarget(1, 1, {
        type: HalfFloatType,
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
      });
      const image = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
      const gather = lightsMaterial(this.texel);
      gather.uniforms['tDiffuse'].value = this.stageImage.texture;
      const material = shaftsMaterial(this.sun);
      material.uniforms['tDiffuse'].value = lights.texture;
      this.shafts = { lights, gather, image, material };
      this.filmUniforms.tShafts.value = image.texture;
    }
    this.parts = {
      bloom: !!this.bloom,
      rays: graphics.rays,
      lens: graphics.lens,
      grain: graphics.grain,
      enlarged: false,
    };
    this.film = filmMaterial(this.filmUniforms, this.parts);

    if (graphics.reflections) {
      this.reflection = new RenderTarget(1, 1, {
        type: HalfFloatType,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
      });
      mirror.show(this.reflection.texture);
    }
  }

  /**
   * A cena é desenhada em uma imagem própria, que pode ser menor que a tela: o último passo a
   * amplia, e o grão e a conversão de cores continuam do tamanho da tela.
   */
  get buffered(): boolean {
    return !!this.stageImage && !!this.film;
  }

  /**
   * Chamar depois de mudar o tamanho do `renderer`. `height` é a altura da cena, e `scale`, a
   * fração da tela em que ela é desenhada. Devolve o tamanho da cena, em pixels.
   */
  resize(height: number, scale = 1): Vector2 {
    this.height = height;
    this.frame = 0;
    const { renderer, reflection, pixels } = this;
    renderer.getDrawingBufferSize(pixels);
    if (this.buffered && scale < 1) {
      pixels.set(Math.ceil(pixels.x * scale), Math.ceil(pixels.y * scale));
    }
    this.sharpen(this.buffered && scale < 1);
    this.stageImage?.setSize(pixels.x, pixels.y);
    this.bloom?.setSize(pixels.x, pixels.y);
    this.texel.set(1 / pixels.x, 1 / pixels.y);
    const wide = Math.ceil(pixels.x * SHAFT_SCALE),
      tall = Math.ceil(pixels.y * SHAFT_SCALE);
    this.shafts?.lights.setSize(wide, tall);
    this.shafts?.image.setSize(wide, tall);
    reflection?.setSize(
      Math.ceil(pixels.x * this.reflectionScale),
      Math.ceil(pixels.y * this.reflectionScale),
    );
    return pixels;
  }

  /** Troca o último passo pelo que amplia a cena com nitidez, ou de volta. */
  private sharpen(enlarged: boolean): void {
    if (!this.film || enlarged === this.parts.enlarged) return;
    this.parts.enlarged = enlarged;
    this.film.dispose();
    this.film = filmMaterial(this.filmUniforms, this.parts);
  }

  render(seconds: number): void {
    const { renderer, scene, camera, reflection, stageImage, film, pixels } = this;
    const { thorough } = this.options;
    // Sombras e reflexo se revezam: tudo se move devagar, e metade da frequência não se nota.
    const turn = this.frame++;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = thorough || turn % 2 === 0;
    wholeDepth(renderer);

    if (reflection && this.mirror.active && (thorough || turn === 0 || turn % 2 === 1)) {
      const { unreflected, mirror, mirrored } = this;
      // Quem já estava escondido continua assim depois.
      let hidden = 0;
      for (let index = 0; index < unreflected.length; index++) {
        if (!unreflected[index].visible) continue;
        hidden |= 1 << index;
        unreflected[index].visible = false;
      }
      // De cabeça para baixo na própria projeção: a luz continua vindo de cima.
      mirrored.copy(camera);
      const { elements } = mirrored.projectionMatrix;
      const line = (4 * mirror.line) / this.height;
      for (let column = 0; column < 16; column += 4) {
        elements[column + 1] = line * elements[column + 3] - elements[column + 1];
      }
      const { needsUpdate } = renderer.shadowMap;
      renderer.shadowMap.needsUpdate = false;
      mirror.shift(true);
      const gl = renderer.getContext();
      gl.frontFace(gl.CW);
      renderer.setRenderTarget(reflection);
      renderer.render(scene, mirrored, 'reflection');
      renderer.setRenderTarget(null);
      gl.frontFace(gl.CCW);
      mirror.shift(false);
      renderer.shadowMap.needsUpdate = needsUpdate;
      for (let index = 0; index < unreflected.length; index++) {
        if (hidden & (1 << index)) unreflected[index].visible = true;
      }
    }
    if (!stageImage || !film) {
      renderer.render(scene, camera);
      return;
    }
    renderer.setRenderTarget(stageImage);
    renderer.render(scene, camera);
    // Junta as amostras da cena aqui, para quem mede ver esse custo separado do brilho.
    renderer.onPass?.('resolve');
    renderer.setRenderTarget(null);
    renderer.onPass?.('bloom');
    this.bloom?.render(renderer, stageImage.texture, pixels.x, pixels.y);
    const { color } = this.stage.sun;
    this.filmUniforms.uSunColor.value.copy(color);
    this.filmUniforms.uTime.value = seconds;
    // Tudo apagado: não há raio para calcular, e a cor zero já esconde o último.
    if (this.shafts && color.r + color.g + color.b > 0.01) {
      renderer.onPass?.('rays');
      this.sun.copy(this.stage.sun.at);
      renderer.setRenderTarget(this.shafts.lights);
      renderer.drawQuad(this.shafts.gather);
      renderer.setRenderTarget(this.shafts.image);
      renderer.drawQuad(this.shafts.material);
    }
    renderer.onPass?.('film');
    renderer.setRenderTarget(null);
    renderer.drawQuad(film);
  }

  dispose(): void {
    this.mirror.show(null);
    this.reflection?.dispose();
    this.bloom?.dispose();
    this.shafts?.lights.dispose();
    this.shafts?.gather.dispose();
    this.shafts?.image.dispose();
    this.shafts?.material.dispose();
    this.film?.dispose();
    this.stageImage?.dispose();
  }
}
