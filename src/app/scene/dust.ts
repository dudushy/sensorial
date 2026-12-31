import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Points,
  ShaderMaterial,
  Vector2,
} from '../engine';
import { Random } from '../show/random';

const COUNT = 420;

/** Poeira iluminada no ar: grãos nítidos e discos grandes e fracos, como fora de foco. */
export function dustMotes(random: Random) {
  const geometry = new BufferGeometry();
  const seeds = Float32Array.from({ length: COUNT * 4 }, () => random.range(0, 1));
  // O three.js conta os pontos por `position`.
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(COUNT * 3), 3));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 4));
  const uniforms = {
    uTime: { value: 0 },
    uSize: { value: new Vector2(1, 1) },
    uPixelRatio: { value: 1 },
  };
  const material = new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms,
    vertexShader: `
      attribute vec4 seed;
      uniform float uTime, uPixelRatio;
      uniform vec2 uSize;
      varying float vLight, vBlur;
      void main() {
        vec2 drift = vec2(seed.z - 0.5, 0.35 + seed.w) * uTime * vec2(0.006, 0.005);
        vec2 at = fract(seed.xy + drift) * 1.1 - 0.55;
        at.x += 0.012 * sin(uTime * 0.3 + seed.w * 40.0);
        vBlur = pow(seed.w, 26.0);
        vLight = (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 0.6 + seed.z * 50.0), 2.0))
          * mix(0.5, 0.045, vBlur) * smoothstep(0.55, 0.45, abs(at.y));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(at * uSize, 0.0, 1.0);
        gl_PointSize = min(uSize.x, uSize.y) * uPixelRatio * mix(0.0022, 0.06, vBlur);
      }`,
    fragmentShader: `
      varying float vLight, vBlur;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float grain = exp(-d * d * 4.0);
        float disc = smoothstep(1.0, 0.88, d) * (0.6 + 0.4 * d);
        gl_FragColor = vec4(vec3(1.0, 0.9, 0.76) * mix(grain, disc, step(0.05, vBlur)) * vLight, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return {
    points,
    update(seconds: number, width: number, height: number): void {
      uniforms.uTime.value = seconds;
      uniforms.uSize.value.set(width, height);
    },
    resize(pixelRatio: number): void {
      uniforms.uPixelRatio.value = pixelRatio;
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
