import { Color, ShaderMaterial, Texture, Vector2, screenMaterial } from '../engine';

/** Os raios são um borrão comprido: um nono dos pixels basta. */
export const SHAFT_SCALE = 1 / 3;

/** O que o último passo faz com a imagem, além de levá-la para as cores da tela. */
export interface FilmParts {
  bloom: boolean;
  rays: boolean;
  lens: boolean;
  grain: boolean;
  /** A cena é menor que a tela: a ampliação devolve a nitidez das bordas. */
  enlarged?: boolean;
}

/** Quanto do contraste entre vizinhos a ampliação devolve. */
const SHARPNESS = 0.6;

/**
 * O que brilha na cena, reduzido ao tamanho dos raios: cada ponto junta os nove pixels que
 * cobre. Lida direto da cena inteira, uma luz pequena viraria uma fila de pontos no raio.
 */
export const lightsMaterial = (texel: Vector2): ShaderMaterial =>
  screenMaterial(
    { tDiffuse: { value: null }, uTexel: { value: texel } },
    `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexel;
    varying vec2 vUv;
    vec3 lit(float x, float y) {
      return min(max(texture2D(tDiffuse, vUv + vec2(x, y) * uTexel).rgb - 0.55, 0.0), 1.5);
    }
    void main() {
      gl_FragColor = vec4((lit(-1.0, -1.0) + lit(0.0, -1.0) + lit(1.0, -1.0)
        + lit(-1.0, 0.0) + lit(0.0, 0.0) + lit(1.0, 0.0)
        + lit(-1.0, 1.0) + lit(0.0, 1.0) + lit(1.0, 1.0)) / 9.0, 1.0);
    }`,
  );

/** Raios que saem do holofote mais forte, em `uSun`, de 0 a 1 na tela. */
export const shaftsMaterial = (sun: Vector2): ShaderMaterial =>
  screenMaterial(
    { tDiffuse: { value: null }, uSun: { value: sun } },
    `
    uniform sampler2D tDiffuse;
    uniform vec2 uSun;
    varying vec2 vUv;
    void main() {
      // O começo muda de pixel em pixel, em ordem, e a ampliação junta os vizinhos: sem faixas.
      vec2 cell = mod(floor(gl_FragCoord.xy), 2.0);
      vec2 stride = (uSun - vUv) / 24.0;
      // Cada leitura cobre o passo até a seguinte: longe do holofote, uma luz pequena não
      // vira uma fila de pontos.
      float wide = log2(max(1.0, length(stride * vec2(textureSize(tDiffuse, 0))) * 0.5));
      vec2 at = vUv + stride * (0.125 + 0.25 * (cell.x + 2.0 * abs(cell.x - cell.y)));
      vec3 light = vec3(0.0);
      float weight = 1.0;
      for (int i = 0; i < 24; i++) {
        light += textureLod(tDiffuse, at, wide).rgb * weight;
        at += stride;
        weight *= 0.95;
      }
      gl_FragColor = vec4(light, 1.0);
    }`,
  );

export interface FilmUniforms {
  tDiffuse: { value: Texture | null };
  tBloom: { value: Texture | null };
  tShafts: { value: Texture | null };
  uBloom: { value: number };
  uSunColor: { value: Color };
  uTime: { value: number };
}

/**
 * Último passo: soma o brilho, passa pela lente e pelo filme (raios, cores que se abrem na
 * borda, vinheta e grão) e converte o HDR para as cores da tela. Tudo em uma leitura da imagem.
 */
export const filmMaterial = (
  uniforms: FilmUniforms,
  { bloom, rays, lens, grain, enlarged }: FilmParts,
): ShaderMaterial =>
  screenMaterial(
    { ...uniforms },
    `
    uniform sampler2D tDiffuse, tBloom, tShafts;
    uniform vec3 uSunColor;
    uniform float uBloom, uTime;
    varying vec2 vUv;
    float hash(vec2 p) {
      // A conta com seno repetia o desenho a cada poucos pixels e o grão virava uma grade.
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    void main() {
      vec2 away = vUv - 0.5;
      float edge = dot(away, away);
      ${
        lens
          ? `vec2 spread = away * edge * 0.004;
      vec3 color = vec3(
        texture2D(tDiffuse, vUv - spread).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv + spread).b);`
          : 'vec3 color = texture2D(tDiffuse, vUv).rgb;'
      }
      ${
        enlarged
          ? `// Realça o que o ponto tem de diferente dos quatro vizinhos da cena, sem passar do
      // mais claro nem do mais escuro deles: a borda volta a ser nítida e não ganha contorno.
      vec2 texel = 1.0 / vec2(textureSize(tDiffuse, 0));
      vec3 here = texture2D(tDiffuse, vUv).rgb;
      vec3 north = texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb;
      vec3 south = texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;
      vec3 east = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb;
      vec3 west = texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb;
      vec3 low = min(here, min(min(north, south), min(east, west)));
      vec3 top = max(here, max(max(north, south), max(east, west)));
      vec3 sharp = here + (here - (north + south + east + west) * 0.25) * ${SHARPNESS.toFixed(2)};
      color += clamp(sharp, low, top) - here;`
          : ''
      }
      ${bloom ? 'color += texture2D(tBloom, vUv).rgb * uBloom;' : ''}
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
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // Menos que um degrau de cor, sorteado por pixel: os degradês escuros não formam faixas.
      gl_FragColor.rgb += (hash(gl_FragCoord.xy + 17.0) - 0.5) / 255.0;
    }`,
    true,
  );
