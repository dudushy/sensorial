import {
  Color,
  HalfFloatType,
  NoBlending,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

/** Os raios são um borrão comprido: um nono dos pixels basta. */
const SHAFT_SCALE = 1 / 3;

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

const material = (uniforms: ShaderMaterial['uniforms'], fragmentShader: string) =>
  new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  });

/** Lente e filme: raios que saem do holofote, cores que se abrem na borda, vinheta e grão. */
export class CinemaPass extends Pass {
  /** Holofote mais forte: posição de 0 a 1 na tela e cor. */
  readonly sun = { at: new Vector2(), color: new Color(0) };
  seconds = 0;
  private readonly target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    depthBuffer: false,
  });
  private readonly shafts = new FullScreenQuad(
    material(
      { tDiffuse: { value: null }, uSun: { value: this.sun.at } },
      `
      uniform sampler2D tDiffuse;
      uniform vec2 uSun;
      varying vec2 vUv;
      void main() {
        // O começo muda de pixel em pixel, em ordem, e a ampliação junta os vizinhos: sem faixas.
        vec2 cell = mod(floor(gl_FragCoord.xy), 2.0);
        vec2 stride = (uSun - vUv) / 24.0;
        vec2 at = vUv + stride * (0.125 + 0.25 * (cell.x + 2.0 * abs(cell.x - cell.y)));
        vec3 light = vec3(0.0);
        float weight = 1.0;
        for (int i = 0; i < 24; i++) {
          light += min(max(texture2D(tDiffuse, at).rgb - 0.55, 0.0), 1.5) * weight;
          at += stride;
          weight *= 0.95;
        }
        gl_FragColor = vec4(light, 1.0);
      }`,
    ),
  );
  private readonly film: FullScreenQuad;

  constructor(private readonly parts: { rays: boolean; lens: boolean; grain: boolean }) {
    super();
    this.film = new FullScreenQuad(this.filmMaterial());
  }

  private filmMaterial(): ShaderMaterial {
    const { rays, lens, grain } = this.parts;
    return material(
      {
        tDiffuse: { value: null },
        tShafts: { value: this.target.texture },
        uSunColor: { value: this.sun.color },
        uTime: { value: 0 },
      },
      `
      uniform sampler2D tDiffuse, tShafts;
      uniform vec3 uSunColor;
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 away = vUv - 0.5;
        float edge = dot(away, away);
        vec2 spread = away * edge * ${lens ? '0.008' : '0.0'};
        vec3 color = vec3(
          texture2D(tDiffuse, vUv - spread).r,
          texture2D(tDiffuse, vUv).g,
          texture2D(tDiffuse, vUv + spread).b);
        ${
          rays
            ? `// Quatro vizinhos: a média desfaz a alternância de pixel em pixel dos raios.
        vec2 near = 0.5 / vec2(textureSize(tShafts, 0));
        vec3 shafts = texture2D(tShafts, vUv + near).rgb + texture2D(tShafts, vUv - near).rgb
          + texture2D(tShafts, vUv + vec2(near.x, -near.y)).rgb
          + texture2D(tShafts, vUv + vec2(-near.x, near.y)).rgb;
        color += shafts * uSunColor * 0.00325;`
            : ''
        }
        ${lens ? 'color *= 1.0 - 0.5 * smoothstep(0.18, 0.62, edge);' : ''}
        ${
          grain
            ? `float grain = hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5;
        color += grain * (0.004 + 0.03 * sqrt(max(color.g, 0.0)) * (1.0 - min(color.g, 1.0)));`
            : ''
        }
        gl_FragColor = vec4(max(color, 0.0), 1.0);
      }`,
    );
  }

  override setSize(width: number, height: number): void {
    this.target.setSize(Math.ceil(width * SHAFT_SCALE), Math.ceil(height * SHAFT_SCALE));
  }

  override render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget,
  ): void {
    const film = (this.film.material as ShaderMaterial).uniforms;
    const { color } = this.sun;
    // Tudo apagado: não há raio para calcular, e a cor zero já esconde o último.
    if (this.parts.rays && color.r + color.g + color.b > 0.01) {
      (this.shafts.material as ShaderMaterial).uniforms['tDiffuse'].value = readBuffer.texture;
      renderer.setRenderTarget(this.target);
      this.shafts.render(renderer);
    }
    film['tDiffuse'].value = readBuffer.texture;
    film['uTime'].value = this.seconds;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.film.render(renderer);
  }

  override dispose(): void {
    for (const quad of [this.shafts, this.film]) {
      quad.material.dispose();
      quad.dispose();
    }
    this.target.dispose();
  }
}
