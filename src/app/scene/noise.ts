/** Ruído suave de 0 a 1. */
export const SKIN_NOISE = `
float skinHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float skinNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(
    mix(mix(skinHash(i), skinHash(i + e.yxx), f.x),
        mix(skinHash(i + e.xyx), skinHash(i + e.yyx), f.x), f.y),
    mix(mix(skinHash(i + e.xxy), skinHash(i + e.yxy), f.x),
        mix(skinHash(i + e.xyy), skinHash(i + e.yyy), f.x), f.y),
    f.z);
}
`;
