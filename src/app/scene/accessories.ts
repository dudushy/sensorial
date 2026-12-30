import { BufferGeometry, Shape, TorusGeometry } from 'three';
import { ball, finish, join, mix, slab, spike, tube } from './geometry';
import { bakeOcclusion, occlusionDirections } from './occlusion';

export const ACCESSORIES = ['bow', 'flower', 'star', 'heart', 'partyHat', 'glasses'] as const;
export type Accessory = (typeof ACCESSORIES)[number];

/** Cor de partida; cada fruta gira o matiz para a cor do próprio enfeite. */
const BASE = '#ff3d6e';
const LIGHT = '#ff9db5';

export function starShape(radius: number): Shape {
  const shape = new Shape();
  for (let point = 0; point < 10; point++) {
    const angle = Math.PI / 2 + (point * Math.PI) / 5;
    const reach = point % 2 ? radius * 0.52 : radius;
    const [x, y] = [Math.cos(angle) * reach, Math.sin(angle) * reach];
    if (point) shape.lineTo(x, y);
    else shape.moveTo(x, y);
  }
  shape.closePath();
  return shape;
}

export function heartShape(size: number): Shape {
  const shape = new Shape();
  shape.moveTo(0, -size);
  shape.bezierCurveTo(-size * 1.7, size * 0.2, -size * 0.9, size * 1.25, 0, size * 0.5);
  shape.bezierCurveTo(size * 0.9, size * 1.25, size * 1.7, size * 0.2, 0, -size);
  return shape;
}

/** Malhas dos enfeites, com a base na origem e a frente para +z. */
const BUILDERS: Record<Accessory, () => BufferGeometry> = {
  bow: () =>
    join(
      ...[-1, 1].map((side) =>
        ball([side * 18, 0, 4], [18, 15, 8], ({ x }) => mix(BASE, LIGHT, Math.abs(x) / 40)),
      ),
      ball([0, 0, 7], [8, 9, 8], LIGHT),
    ),
  flower: () =>
    join(
      ...Array.from({ length: 5 }, (_, petal) => {
        const angle = (petal / 5) * Math.PI * 2 + Math.PI / 2;
        return ball([Math.cos(angle) * 14, Math.sin(angle) * 14, 4], [11, 11, 6], LIGHT);
      }),
      ball([0, 0, 8], [9, 9, 6], '#ffffff'),
    ),
  star: () => slab(starShape(25), 14, BASE, 4).translate(0, 0, 6),
  heart: () => slab(heartShape(19), 16, BASE, 6).translate(0, 0, 6),
  partyHat: () =>
    join(
      spike([0, -8, -4], [0, 1, 0], 54, 22, 22, (along) =>
        mix(BASE, LIGHT, Math.round(along * 5) % 2),
      ),
      ball([0, 46, -4], 8, '#ffffff'),
    ),
  glasses: () => {
    const lens = (x: number) => {
      const ring = new TorusGeometry(23, 3.6, 10, 36);
      ring.translate(x, 0, 6);
      return finish(ring, BASE);
    };
    return join(
      lens(-29),
      lens(29),
      tube(
        [
          [-7, 2, 7],
          [0, 5, 8],
          [7, 2, 7],
        ],
        3.4,
        BASE,
      ),
    );
  },
};

const cache = new Map<Accessory, BufferGeometry>();

export function clearAccessories(): void {
  for (const geometry of cache.values()) geometry.dispose();
  cache.clear();
}

export function accessoryGeometry(accessory: Accessory): BufferGeometry {
  let geometry = cache.get(accessory);
  if (!geometry) {
    cache.set(accessory, (geometry = BUILDERS[accessory]()));
    bakeOcclusion([geometry], occlusionDirections() / 2);
  }
  return geometry;
}
