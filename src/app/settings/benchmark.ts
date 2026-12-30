/**
 * Mede a placa de vídeo com um cálculo pesado em uma imagem fora da tela. Leva até um
 * terço de segundo, uma vez, e pega o que o nome não conta: economia de energia, placa
 * integrada em uso, navegador que esconde o modelo.
 */

const SIDE = 512;
const LOOPS = 64;
/** Contas por pixel em cada volta do laço, por alto. Só a proporção importa. */
const OPERATIONS = 12;
/**
 * Placa parada demora a acelerar: insiste e fica com a melhor marca. Uma RTX 4060 em repouso
 * passa quase 200 ms marcando um décimo da força que tem.
 */
export const PATIENCE = { brief: 70, long: 300 } as const;
/** Uma rodada mais curta que isto erra muito; mais longa, desperdiça o tempo. */
const ROUND_MILLISECONDS = 8;
const MOST_DRAWS = 1024;

const VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0);
}`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform float uSeed;
out vec4 color;
void main() {
  vec4 v = vec4(gl_FragCoord.xy / ${SIDE}.0, uSeed, 1.0);
  for (int i = 0; i < ${LOOPS}; i++) v = fract(v.yzwx * v * 1.37 + v.wxyz * 0.73 + 0.11);
  color = v;
}`;

/**
 * Força aproximada, em bilhões de contas por segundo; `undefined` se não deu para medir.
 * Para antes do prazo se a marca já chegou a `enough`.
 */
export function measurePower(
  gl: WebGL2RenderingContext,
  milliseconds: number,
  enough: number,
): number | undefined {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return undefined;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return undefined;

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SIDE, SIDE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.viewport(0, 0, SIDE, SIDE);
  gl.useProgram(program);
  const seed = gl.getUniformLocation(program, 'uSeed');
  const pixel = new Uint8Array(4);
  const time = (draws: number): number => {
    const start = performance.now();
    for (let draw = 0; draw < draws; draw++) {
      gl.uniform1f(seed, (draw + 1) / (draws + 1));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    // Ler um pixel obriga a placa a terminar tudo.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return performance.now() - start;
  };

  // A primeira vez inclui a compilação e não conta.
  time(1);
  const work = (SIDE * SIDE * LOOPS * OPERATIONS) / 1e6;
  const start = performance.now();
  let draws = 1;
  let best = 0;
  do {
    const elapsed = time(draws);
    if (elapsed > 0) best = Math.max(best, (draws * work) / elapsed);
    if (elapsed < ROUND_MILLISECONDS) draws = Math.min(MOST_DRAWS, draws * 2);
  } while (best < enough && performance.now() - start < milliseconds);
  return best && !gl.isContextLost() ? best : undefined;
}
