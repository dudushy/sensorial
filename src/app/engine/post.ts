import { NoBlending, ShaderMaterial, Uniforms } from './materials';
import { Vector2 } from './math';
import type { Renderer } from './renderer';
import { HalfFloatType, RenderTarget, Texture } from './textures';

/** Vértices de um passo que cobre a imagem inteira. */
export const SCREEN_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Material de um efeito de imagem inteira: sem profundidade e sem mistura. */
export const screenMaterial = (
  uniforms: Uniforms,
  fragmentShader: string,
  toneMapped = false,
): ShaderMaterial =>
  new ShaderMaterial({
    uniforms,
    vertexShader: SCREEN_VERTEX,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    toneMapped,
  });

/** Treze leituras que valem por um borrão de 6×6 pixels: reduz sem cintilar. */
const SHRINK = `
uniform sampler2D tSource;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 read(float x, float y) { return texture2D(tSource, vUv + vec2(x, y) * uTexel).rgb; }
`;

const TAPS = `
  vec3 a = read(-2.0, 2.0), b = read(0.0, 2.0), c = read(2.0, 2.0);
  vec3 d = read(-2.0, 0.0), e = read(0.0, 0.0), f = read(2.0, 0.0);
  vec3 g = read(-2.0, -2.0), h = read(0.0, -2.0), i = read(2.0, -2.0);
  vec3 j = read(-1.0, 1.0), k = read(1.0, 1.0), l = read(-1.0, -1.0), m = read(1.0, -1.0);
`;

const LEVELS = 5;

/**
 * Brilho em volta do que passa do branco: a imagem é reduzida cinco vezes, e as reduções são
 * somadas de volta, da menor para a maior. Custa pouco, porque quase todo o trabalho é feito
 * em imagens pequenas.
 */
export class Bloom {
  private readonly down = Array.from({ length: LEVELS }, () => this.createTarget());
  private readonly up = Array.from({ length: LEVELS - 1 }, () => this.createTarget());
  private readonly texel = new Vector2();
  private readonly weights: number[];
  private readonly first = screenMaterial(
    { tSource: { value: null }, uTexel: { value: this.texel }, uThreshold: { value: 1 } },
    `${SHRINK}
    uniform float uThreshold;
    float luma(vec3 color) { return dot(color, vec3(0.2126, 0.7152, 0.0722)); }
    /** Um ponto muito forte sozinho pesa menos: sem isto ele pisca quando se move. */
    vec3 tame(vec3 p, vec3 q, vec3 r, vec3 s) {
      vec3 sum = p + q + r + s;
      return sum / (4.0 + luma(sum) * 0.25);
    }
    void main() {
      ${TAPS}
      vec3 color = tame(j, k, l, m) * 0.5
        + (tame(a, b, d, e) + tame(b, c, e, f) + tame(d, e, g, h) + tame(e, f, h, i)) * 0.125;
      float light = luma(color);
      // Entra aos poucos em volta do limite, em vez de ligar de uma vez.
      float pass = smoothstep(uThreshold * 0.8, uThreshold * 1.25, light);
      gl_FragColor = vec4(color * pass, 1.0);
    }`,
  );
  private readonly shrink = screenMaterial(
    { tSource: { value: null }, uTexel: { value: this.texel } },
    `${SHRINK}
    void main() {
      ${TAPS}
      gl_FragColor = vec4((j + k + l + m) * 0.125 + e * 0.125
        + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625, 1.0);
    }`,
  );
  private readonly grow = screenMaterial(
    {
      tSource: { value: null },
      tSharp: { value: null },
      uTexel: { value: this.texel },
      uWeights: { value: new Vector2() },
    },
    `${SHRINK}
    uniform sampler2D tSharp;
    uniform vec2 uWeights;
    void main() {
      vec3 soft = read(0.0, 0.0) * 4.0
        + (read(-1.0, 0.0) + read(1.0, 0.0) + read(0.0, -1.0) + read(0.0, 1.0)) * 2.0
        + read(-1.0, -1.0) + read(1.0, -1.0) + read(-1.0, 1.0) + read(1.0, 1.0);
      gl_FragColor = vec4(soft / 16.0 * uWeights.y + texture2D(tSharp, vUv).rgb * uWeights.x, 1.0);
    }`,
  );

  constructor(
    /** A partir de quanta luz o brilho aparece; 1 é o branco da tela. */
    private readonly threshold: number,
    /** 0 concentra o brilho perto da luz; 1 espalha. */
    radius: number,
  ) {
    this.weights = [1, 0.8, 0.6, 0.4, 0.2].map((share) => share + (1.2 - 2 * share) * radius);
  }

  /** A imagem com o brilho, para somar à cena. */
  get texture(): Texture {
    return this.up[0].texture;
  }

  private createTarget(): RenderTarget {
    return new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  }

  /** Tamanho da cena, em pixels: o brilho começa na metade. */
  setSize(width: number, height: number): void {
    for (let level = 0; level < LEVELS; level++) {
      const [wide, tall] = [
        Math.max(1, Math.round(width / 2 ** (level + 1))),
        Math.max(1, Math.round(height / 2 ** (level + 1))),
      ];
      this.down[level].setSize(wide, tall);
      if (level < LEVELS - 1) this.up[level].setSize(wide, tall);
    }
  }

  render(renderer: Renderer, scene: Texture, width: number, height: number): void {
    const { down, up, weights, texel } = this;
    let source = scene;
    for (let level = 0; level < LEVELS; level++) {
      const material = level ? this.shrink : this.first;
      material.uniforms['tSource'].value = source;
      if (!level) material.uniforms['uThreshold'].value = this.threshold;
      texel.set(1 / width, 1 / height);
      renderer.setRenderTarget(down[level]);
      renderer.drawQuad(material);
      source = down[level].texture;
      width = down[level].width;
      height = down[level].height;
    }
    const { tSource, tSharp, uWeights } = this.grow.uniforms;
    for (let level = LEVELS - 2; level >= 0; level--) {
      const last = level === LEVELS - 2;
      const below = last ? down[level + 1] : up[level + 1];
      tSource.value = below.texture;
      tSharp.value = down[level].texture;
      texel.set(1 / below.width, 1 / below.height);
      (uWeights.value as Vector2).set(weights[level], last ? weights[level + 1] : 1);
      renderer.setRenderTarget(up[level]);
      renderer.drawQuad(this.grow);
    }
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    for (const target of [...this.down, ...this.up]) target.dispose();
    for (const material of [this.first, this.shrink, this.grow]) material.dispose();
  }
}
