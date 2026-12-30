import {
  LinearMipmapLinearFilter,
  RepeatWrapping,
  ShaderMaterial,
  WebGLArrayRenderTarget,
  WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SURFACES } from './surfaces';

const SIDE = 1024;

/**
 * Cada camada guarda um material que se repete sem emenda: vermelho e verde são a inclinação
 * do relevo; azul, a rugosidade; alfa, o claro e escuro. Nos três últimos, 0,5 é neutro.
 */
const FRAGMENT = `
precision highp float;
uniform int uKind;
varying vec2 vUv;

vec2 hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
/** Ruído que se repete a cada período. */
float noise(vec2 uv, vec2 period) {
  vec2 p = uv * period, i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(
    mix(hash2(mod(i, period)).x, hash2(mod(i + e.yx, period)).x, f.x),
    mix(hash2(mod(i + e.xy, period)).x, hash2(mod(i + e.yy, period)).x, f.x), f.y);
}
float fbm(vec2 uv, vec2 period) {
  float sum = 0.0, weight = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += noise(uv + float(i) * 0.137, period) * weight;
    period *= 2.0;
    weight *= 0.5;
  }
  return sum / 0.97;
}
/** Células: distância ao centro mais próximo, ao segundo, e um sorteio da célula. */
vec3 cells(vec2 uv, vec2 period) {
  vec2 p = uv * period, i = floor(p), f = fract(p);
  vec3 best = vec3(9.0, 9.0, 0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 at = vec2(x, y);
    vec2 h = hash2(mod(i + at, period) + 7.0);
    float d = length(at + 0.12 + h * 0.76 - f);
    if (d < best.x) best = vec3(d, best.x, h.y);
    else if (d < best.y) best.y = d;
  }
  return best;
}
/** Bolhas de ar: 1 na superfície, 0 no fundo. */
float holes(vec2 uv, float period, float size) {
  vec3 c = cells(uv, vec2(period));
  float r = size * (0.35 + 0.65 * c.z);
  return smoothstep(r * 0.35, r, c.x);
}

/** x: altura; y: rugosidade; z: claro e escuro. */
vec3 surface(vec2 uv) {
  vec3 look;
  float soft = fbm(uv, vec2(4.0));
  float fine = fbm(uv, vec2(40.0));
  if (uKind == 0) {
    // Casca de cítrico: poros fundos de tamanhos diferentes.
    vec3 c = cells(uv, vec2(26.0));
    float pit = smoothstep(0.08, 0.32 + 0.2 * c.z, c.x);
    float small = holes(uv, 61.0, 0.4);
    look = vec3(pit * 0.75 + small * 0.12 + soft * 0.4, 0.5 + (soft - 0.5) * 0.4 - (1.0 - pit) * 0.15,
      0.34 + pit * 0.2 + (soft - 0.5) * 0.3);
  } else if (uKind == 1) {
    // Casca encerada: pontinhos claros, riscos leves e manchas de brilho.
    vec3 c = cells(uv, vec2(17.0));
    float dot_ = (1.0 - smoothstep(0.05, 0.13, c.x)) * step(0.35, c.z);
    float stripe = noise(uv, vec2(70.0, 5.0));
    look = vec3(soft * 0.5 + dot_ * 0.2 + fine * 0.08, 0.4 + soft * 0.35 + dot_ * 0.3,
      0.5 + dot_ * 0.32 + (stripe - 0.5) * 0.24 + (soft - 0.5) * 0.35);
  } else if (uKind == 2) {
    // Polpa: gominhos compridos e cheios de suco, com película entre eles.
    vec2 bent = uv + vec2(noise(uv, vec2(6.0)), noise(uv + 0.5, vec2(6.0))) * 0.05;
    vec3 c = cells(bent, vec2(26.0, 11.0));
    float skin = 1.0 - smoothstep(0.0, 0.2, c.y - c.x);
    look = vec3((1.0 - c.x) * 0.55 - skin * 0.25 + fine * 0.12, 0.25 + skin * 0.35 + fine * 0.1,
      0.42 + skin * 0.2 + c.z * 0.14 + (soft - 0.5) * 0.25);
  } else if (uKind == 3) {
    // Casca grossa: fibras, rachaduras e terra nas dobras.
    float ridge = 1.0 - abs(fbm(uv, vec2(9.0)) * 2.0 - 1.0);
    float fiber = noise(uv + soft * 0.02, vec2(90.0, 9.0));
    vec3 c = cells(uv, vec2(12.0));
    float eye = 1.0 - smoothstep(0.03, 0.14, c.x);
    look = vec3(ridge * 0.6 + fiber * 0.2 + fine * 0.25 - eye * 0.3, 0.55 + fine * 0.3,
      0.3 + ridge * 0.2 + fiber * 0.12 - eye * 0.15 + soft * 0.1);
  } else if (uKind == 4) {
    // Miolo: bolhas grandes, médias e minúsculas.
    float h = holes(uv, 13.0, 0.42) * holes(uv + 0.31, 29.0, 0.42) * holes(uv + 0.63, 63.0, 0.4);
    look = vec3(h * 0.8 + fine * 0.3, 0.65 + fine * 0.2, 0.22 + h * 0.3 + (soft - 0.5) * 0.2);
  } else if (uKind == 5) {
    // Crosta assada: bolhinhas, rachas e farinha.
    vec3 c = cells(uv + (soft - 0.5) * 0.06, vec2(9.0));
    float crack = 1.0 - smoothstep(0.0, 0.07, c.y - c.x);
    float grit = holes(uv, 47.0, 0.5);
    look = vec3(soft * 0.8 + fine * 0.4 + grit * 0.12 - crack * 0.3, 0.55 + fine * 0.35,
      0.32 + soft * 0.3 + (fine - 0.5) * 0.3 - crack * 0.14);
  } else if (uKind == 6) {
    // Madeira: veios que ondulam e poros compridos.
    float wave = fbm(uv, vec2(3.0, 1.0));
    float grain = 0.5 + 0.5 * sin((uv.x * 14.0 + wave * 2.6) * 6.28318);
    float line = noise(uv + wave * 0.02, vec2(120.0, 4.0));
    float pore = smoothstep(0.72, 0.9, noise(uv, vec2(150.0, 14.0)));
    look = vec3(grain * 0.3 + line * 0.25 - pore * 0.4, 0.45 + line * 0.25 + pore * 0.2,
      0.3 + pow(grain, 0.6) * 0.24 + (line - 0.5) * 0.24 - pore * 0.2 + (soft - 0.5) * 0.2);
  } else if (uKind == 7) {
    // Metal escovado, com marcas de uso.
    float brush = noise(uv, vec2(6.0, 220.0)) * 0.6 + noise(uv, vec2(14.0, 330.0)) * 0.4;
    float worn = smoothstep(0.5, 0.75, soft);
    look = vec3(brush * 0.5, 0.3 + brush * 0.25 + worn * 0.4, 0.44 + brush * 0.1 - worn * 0.08);
  } else if (uKind == 8) {
    // Plástico e verniz: ondulação do molde, riscos finos e marcas de dedo.
    float a = noise(uv, vec2(5.0, 170.0)), b = noise(uv, vec2(170.0, 5.0));
    float scratch = max(smoothstep(0.9, 0.98, a), smoothstep(0.92, 0.99, b));
    look = vec3(fbm(uv, vec2(24.0)) * 0.6 - scratch * 0.3, 0.32 + soft * 0.4 + scratch * 0.3,
      0.48 + (soft - 0.5) * 0.2 + scratch * 0.1);
  } else if (uKind == 9) {
    // Pelúcia: tufos com fios em várias direções.
    vec2 comb = vec2(noise(uv, vec2(9.0)), noise(uv + 0.37, vec2(9.0))) * 0.11;
    float hair = noise(uv + comb, vec2(150.0, 22.0)) * 0.6 + noise(uv - comb, vec2(24.0, 140.0)) * 0.4;
    vec3 c = cells(uv + comb * 0.4, vec2(20.0));
    look = vec3(hair * 0.6 + (1.0 - c.x) * 0.45, 0.8, 0.12 + hair * 0.42 + (1.0 - c.x) * 0.28);
  } else if (uKind == 10) {
    // Creme: ondas de espátula e bolhinhas de ar.
    float swirl = 0.5 + 0.5 * sin((uv.y * 7.0 + fbm(uv, vec2(3.0)) * 2.4) * 6.28318);
    float air = holes(uv, 34.0, 0.2);
    look = vec3(swirl * 0.35 + soft * 0.5 + air * 0.2, 0.42 + soft * 0.25, 0.4 + air * 0.08 + swirl * 0.06);
  } else if (uKind == 11) {
    // Couro: grãos arredondados separados por sulcos.
    vec3 c = cells(uv, vec2(24.0));
    float groove = smoothstep(0.02, 0.25, c.y - c.x);
    look = vec3(groove * 0.7 + (1.0 - c.x) * 0.3 + fine * 0.1, 0.7 - groove * 0.25, 0.26 + groove * 0.24);
  } else if (uKind == 12) {
    // Folha: nervuras em rede.
    vec3 big = cells(uv, vec2(7.0)), net = cells(uv, vec2(26.0));
    float vein = max(1.0 - smoothstep(0.0, 0.1, big.y - big.x),
      0.5 * (1.0 - smoothstep(0.0, 0.12, net.y - net.x)));
    look = vec3((1.0 - net.x) * 0.3 - vein * 0.35, 0.4 + vein * 0.2 + soft * 0.15,
      0.44 + vein * 0.24 + (soft - 0.5) * 0.35);
  } else if (uKind == 14) {
    // Maçã: riscos finos do cabinho à base, pontinhos claros e manchas de sol.
    float stripe = noise(uv, vec2(52.0, 2.0)) * 0.6 + noise(uv, vec2(130.0, 4.0)) * 0.4;
    vec3 c = cells(uv, vec2(21.0));
    float speck = (1.0 - smoothstep(0.05, 0.13, c.x)) * step(0.4, c.z);
    look = vec3(soft * 0.4 + speck * 0.25 + stripe * 0.12, 0.35 + soft * 0.35 + speck * 0.3,
      0.46 + (stripe - 0.5) * 0.75 + speck * 0.4 + (soft - 0.5) * 0.45);
  } else if (uKind == 15) {
    // Fibra de coco: fios compridos, soltos e embaraçados.
    vec2 bent = uv + vec2(fbm(uv, vec2(6.0)) - 0.5, 0.0) * 0.06;
    float strand = noise(bent, vec2(120.0, 5.0)) * 0.6 + noise(bent + 0.3, vec2(230.0, 9.0)) * 0.4;
    float gap = smoothstep(0.35, 0.6, noise(bent, vec2(46.0, 3.0)));
    look = vec3(strand * 0.9 + gap * 0.35, 0.8,
      0.02 + strand * 0.42 + gap * 0.2 + (soft - 0.5) * 0.25);
  } else if (uKind == 16) {
    // Casca lisa e grossa: manchas irregulares, pintinhas e sulcos rasos.
    vec3 c = cells(uv + (soft - 0.5) * 0.08, vec2(34.0));
    float speck = 1.0 - smoothstep(0.08, 0.24, c.x);
    float cloud = fbm(uv + 0.4, vec2(9.0, 4.0));
    float ridge = noise(uv, vec2(44.0, 2.0));
    look = vec3(soft * 0.5 + ridge * 0.2 - speck * 0.12, 0.4 + cloud * 0.4,
      0.48 + (cloud - 0.5) * 1.1 + (ridge - 0.5) * 0.3 + speck * (c.z - 0.45) * 0.45);
  } else if (uKind == 17) {
    // Cabinho: casca de galho, com rachas compridas e nós.
    float ridge = 1.0 - abs(noise(uv + soft * 0.05, vec2(26.0, 5.0)) * 2.0 - 1.0);
    float knot = 1.0 - smoothstep(0.05, 0.25, cells(uv, vec2(5.0)).x);
    look = vec3(ridge * 0.7 + fine * 0.3 + knot * 0.2, 0.7 + fine * 0.2,
      0.2 + ridge * 0.45 + (fine - 0.5) * 0.3 - knot * 0.15);
  } else if (uKind == 18) {
    // Chocolate: ondas do molde, bolhinhas e o esbranquiçado da manteiga de cacau.
    float swirl = fbm(uv + soft * 0.2, vec2(5.0));
    float air = holes(uv, 30.0, 0.16);
    look = vec3(swirl * 0.7 + air * 0.25, 0.3 + swirl * 0.4,
      0.36 + smoothstep(0.45, 0.8, swirl) * 0.14 + air * 0.08);
  } else if (uKind == 19) {
    // Papel: fibras e vincos de quem já foi amassado.
    float crease = abs(fbm(uv, vec2(5.0)) - 0.5) + abs(fbm(uv + 0.3, vec2(8.0)) - 0.5) * 0.6;
    float fold = smoothstep(0.0, 0.07, crease);
    float fiber = noise(uv + soft * 0.03, vec2(90.0, 24.0));
    look = vec3(fold * 0.4 + soft * 0.8 + fiber * 0.12, 0.7 + fiber * 0.2,
      0.36 + fold * 0.14 + (fiber - 0.5) * 0.2 + (soft - 0.5) * 0.2);
  } else if (uKind == 20) {
    // Carne grelhada: grãos juntos, gordura e pontos tostados.
    vec3 c = cells(uv + (fine - 0.5) * 0.03, vec2(17.0));
    float grain = smoothstep(0.0, 0.3, c.y - c.x);
    float char_ = smoothstep(0.5, 0.68, soft);
    look = vec3(grain * 0.5 + (1.0 - c.x) * 0.35 + fine * 0.25, 0.35 + fine * 0.4,
      0.28 + grain * 0.2 + (c.z - 0.5) * 0.35 - char_ * 0.25 + (fine - 0.5) * 0.25);
  } else if (uKind == 21) {
    // Penugem: pelinhos curtos sobre manchas suaves.
    vec2 comb = vec2(noise(uv, vec2(7.0)), noise(uv + 0.6, vec2(7.0))) * 0.08;
    float hair = noise(uv + comb, vec2(170.0, 60.0));
    look = vec3(hair * 0.5 + soft * 0.4, 0.8,
      0.42 + (hair - 0.5) * 0.4 + (soft - 0.5) * 0.9 + (fine - 0.5) * 0.25);
  } else if (uKind == 22) {
    // Pelo: fios longos que descem em mechas, com a raiz mais escura.
    vec2 comb = vec2(fbm(uv, vec2(5.0)) - 0.5, 0.0) * 0.16;
    vec3 lock = cells(uv + comb, vec2(15.0, 6.0));
    float hair = noise(uv + comb, vec2(150.0, 9.0)) * 0.6 + noise(uv + comb + 0.4, vec2(250.0, 16.0)) * 0.4;
    float tuft = 1.0 - smoothstep(0.1, 0.75, lock.x);
    look = vec3(hair * 0.7 + tuft * 0.45, 0.8,
      0.16 + hair * 0.42 + tuft * 0.2 + (lock.z - 0.5) * 0.12 + (soft - 0.5) * 0.2);
  } else if (uKind == 23) {
    // Escamas: placas grandes e pequenas com sulco fundo.
    vec3 big = cells(uv, vec2(15.0));
    float groove = smoothstep(0.02, 0.2, big.y - big.x);
    look = vec3(groove * 0.8 + (1.0 - big.x) * 0.35 + fine * 0.08, 0.62 - groove * 0.25,
      0.2 + groove * 0.28 + (big.z - 0.5) * 0.24 + (soft - 0.5) * 0.25);
  } else if (uKind == 24) {
    // Penas: camadas que se cobrem, com a haste no meio.
    vec2 at = uv * vec2(12.0, 16.0);
    at.x += mod(floor(at.y), 2.0) * 0.5;
    vec2 f = fract(at);
    float tip = f.y - 0.42 + 0.9 * (f.x - 0.5) * (f.x - 0.5) * 2.0;
    float over = smoothstep(-0.02, 0.05, tip);
    float barb = noise(uv + vec2(0.0, abs(f.x - 0.5) * 0.05), vec2(48.0, 220.0));
    float shaft = 1.0 - smoothstep(0.0, 0.07, abs(f.x - 0.5));
    look = vec3(over * 0.5 + f.y * 0.35 + barb * 0.16 + shaft * 0.12, 0.7,
      0.24 + over * 0.2 + f.y * 0.14 + (barb - 0.5) * 0.3 + shaft * 0.08 + (soft - 0.5) * 0.2);
  } else {
    // Tecido: trama por cima e por baixo.
    vec2 at = uv * 22.0, id = floor(at), f = fract(at) - 0.5;
    bool over = mod(id.x + id.y, 2.0) < 0.5;
    vec2 g = over ? f : f.yx;
    float thread = sqrt(max(0.0, 1.0 - g.x * g.x * 4.4)) * (0.75 + 0.25 * cos(g.y * 6.28318));
    float strand = noise(uv, over ? vec2(260.0, 44.0) : vec2(44.0, 260.0));
    look = vec3(thread * 0.7 + strand * 0.15, 0.75, 0.24 + thread * 0.24 + (strand - 0.5) * 0.12);
  }
  return look;
}

void main() {
  vec3 here = surface(vUv);
  float e = 1.0 / ${SIDE}.0;
  // Largura do degrau: relevo com a mesma força em qualquer resolução.
  vec2 slope = vec2(
    surface(vUv + vec2(e, 0.0)).x - surface(vUv - vec2(e, 0.0)).x,
    surface(vUv + vec2(0.0, e)).x - surface(vUv - vec2(0.0, e)).x) / (e * 2.0) * 0.024;
  slope /= sqrt(1.0 + dot(slope, slope));
  gl_FragColor = clamp(vec4(0.5 - slope * 0.5, here.yz), 0.0, 1.0);
}`;

/** Na gravação de vídeo, sem página, não há quadro da tela para esperar. */
const nextFrame = () =>
  new Promise((resolve) => {
    if (typeof document === 'undefined') setTimeout(resolve);
    else requestAnimationFrame(resolve);
  });

/** Uma camada por quadro, para o show não engasgar. Devolve nada se alguém desistiu no meio. */
export async function drawSurfaces(
  renderer: WebGLRenderer,
  wanted: () => boolean,
): Promise<WebGLArrayRenderTarget | undefined> {
  const target = new WebGLArrayRenderTarget(SIDE, SIDE, SURFACES.length, {
    depthBuffer: false,
    generateMipmaps: false,
    minFilter: LinearMipmapLinearFilter,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const material = new ShaderMaterial({
    uniforms: { uKind: { value: 0 } },
    vertexShader:
      'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  let complete = true;
  for (let layer = 0; layer < SURFACES.length; layer++) {
    await nextFrame();
    if (!(complete = wanted())) break;
    material.uniforms['uKind'].value = layer;
    // As versões reduzidas são feitas uma vez só, com todas as camadas prontas.
    target.texture.generateMipmaps = layer === SURFACES.length - 1;
    renderer.setRenderTarget(target, layer);
    quad.render(renderer);
    renderer.setRenderTarget(null);
  }
  quad.dispose();
  material.dispose();
  if (complete) return target;
  target.dispose();
  return undefined;
}
