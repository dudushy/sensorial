import {
  Color,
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
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Graphics } from '../settings/graphics';
import { wholeDepth } from './depth';
import { StageLights } from './stage-lights';

/** Só o que passa do branco da tela brilha: reflexos, luzinhas e holofotes. */
const BLOOM = { strength: 0.36, radius: 0.65, threshold: 1.25 };
const CINEMATIC_BLOOM = { strength: 0.3, radius: 0.75, threshold: 1.5 };
/** A parede é fosca o bastante para o reflexo caber em uma imagem pequena. */
const REFLECTION_SCALE = 1 / 3;
const CINEMATIC_REFLECTION_SCALE = 1 / 2;

/** Lente e filme: raios que saem do holofote, cores que se abrem na borda, vinheta e grão. */
const CINEMA = {
  name: 'Cinema',
  uniforms: {
    tDiffuse: { value: null },
    uSun: { value: new Vector2() },
    uSunColor: { value: new Color() },
    uTime: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uSun;
    uniform vec3 uSunColor;
    uniform float uTime;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 away = vUv - 0.5;
      float edge = dot(away, away);
      vec2 spread = away * edge * 0.008;
      vec3 color = vec3(
        texture2D(tDiffuse, vUv - spread).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv + spread).b);

      if (dot(uSunColor, vec3(1.0)) > 0.01) {
        // O começo sorteado por pixel troca faixas por um grão fino.
        vec2 stride = (uSun - vUv) / 24.0;
        vec2 at = vUv + stride * hash(gl_FragCoord.xy);
        vec3 shafts = vec3(0.0);
        float weight = 1.0;
        for (int i = 0; i < 24; i++) {
          shafts += min(max(texture2D(tDiffuse, at).rgb - 0.55, 0.0), 1.5) * weight;
          at += stride;
          weight *= 0.95;
        }
        color += shafts * uSunColor * 0.013;
      }
      color *= 1.0 - 0.5 * smoothstep(0.18, 0.62, edge);
      float grain = hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5;
      color += grain * (0.004 + 0.03 * sqrt(max(color.g, 0.0)) * (1.0 - min(color.g, 1.0)));
      gl_FragColor = vec4(max(color, 0.0), 1.0);
    }`,
};

/** Etapas de um quadro: reflexo da parede, cena em HDR, bloom e conversão para a tela. */
export class Pipeline {
  private readonly composer?: EffectComposer;
  private readonly bloom?: UnrealBloomPass;
  private readonly cinema?: ShaderPass;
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
  ) {
    this.reflectionScale = graphics.cinematic ? CINEMATIC_REFLECTION_SCALE : REFLECTION_SCALE;
    const { extensions } = renderer;
    const floatTargets =
      extensions.has('EXT_color_buffer_float') || extensions.has('EXT_color_buffer_half_float');
    if (!graphics.hdr || !floatTargets) return;

    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: graphics.samples });
    this.composer = new EffectComposer(renderer, target);
    const { strength, radius, threshold } = graphics.cinematic ? CINEMATIC_BLOOM : BLOOM;
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), strength, radius, threshold);
    this.output = new OutputPass();
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.bloom);
    if (graphics.cinematic) this.composer.addPass((this.cinema = new ShaderPass(CINEMA)));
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
    // Sombras e reflexo se revezam: tudo se move devagar, e metade da frequência não se nota.
    const turn = this.frame++;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = turn % 2 === 0;
    wholeDepth(renderer);

    if (reflection && (turn === 0 || turn % 2 === 1)) {
      const hidden = this.unreflected.filter(({ visible }) => visible);
      for (const part of hidden) part.visible = false;
      this.stage.mirror(camera, this.mirrored);
      renderer.setRenderTarget(reflection);
      renderer.render(scene, this.mirrored);
      renderer.setRenderTarget(null);
      for (const part of hidden) part.visible = true;
    }
    if (this.cinema) {
      const { uSun, uSunColor, uTime } = this.cinema.uniforms;
      uSun.value.copy(this.stage.sun.at);
      uSunColor.value.copy(this.stage.sun.color);
      uTime.value = seconds;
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
