import {
  BoxGeometry,
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { Bag, Random } from '../show/random';
import { heartShape, starShape } from './accessories';
import { slab } from './geometry';

type Kind = 'stars' | 'bubbles' | 'petals' | 'hearts' | 'confetti';
const KINDS: Kind[] = ['stars', 'bubbles', 'petals', 'hearts', 'confetti'];

const PARTICLES = 26;
/** Discretas: a atração são as frutas. */
const MAX_OPACITY = 0.36;

interface Particle {
  mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  x: number;
  y: number;
  speedX: number;
  speedY: number;
  size: number;
  spin: number;
  bornAt: number;
  life: number;
}

/**
 * Partículas ao fundo. Cada uma nasce e some aos poucos; na troca de cena,
 * só as que nascem depois mudam de tipo, então o clima muda sem corte.
 */
export class Ambience {
  readonly root = new Group();
  private readonly shapes: Record<Kind, BufferGeometry> = {
    stars: slab(starShape(1), 0.5, '#ffffff', 0.1),
    hearts: slab(heartShape(0.85), 0.6, '#ffffff', 0.15),
    petals: new SphereGeometry(1, 12, 8).scale(0.55, 1, 0.16),
    confetti: new BoxGeometry(1.3, 1.3, 0.2),
    bubbles: new TorusGeometry(1.2, 0.1, 6, 28),
  };
  private readonly bag: Bag<Kind>;
  private readonly particles: Particle[];
  private kind: Kind;
  private hue: number;
  private sceneIndex = 0;

  constructor(private readonly random: Random) {
    this.root.renderOrder = -1;
    this.bag = new Bag(random, KINDS);
    this.kind = this.bag.draw();
    this.hue = random.range(0, 1);
    this.particles = Array.from({ length: PARTICLES }, () => {
      const material = new MeshBasicMaterial({ transparent: true, depthTest: false });
      const mesh = new Mesh(this.shapes[this.kind], material);
      this.root.add(mesh);
      const particle = { mesh } as Particle;
      this.renew(particle, 0);
      particle.bornAt = -random.range(0, particle.life);
      return particle;
    });
  }

  update(seconds: number, sceneIndex: number, width: number, height: number): void {
    if (sceneIndex !== this.sceneIndex) {
      this.sceneIndex = sceneIndex;
      this.kind = this.bag.draw();
      this.hue = this.random.range(0, 1);
    }
    const unit = Math.min(width, height);

    for (const particle of this.particles) {
      if (seconds > particle.bornAt + particle.life) this.renew(particle, seconds);
      const { mesh, x, y, speedX, speedY, size, spin, bornAt, life } = particle;
      const age = seconds - bornAt;
      mesh.position.set(
        (x - 0.5) * width + speedX * age * unit,
        (y - 0.5) * height + speedY * age * unit,
        0,
      );
      mesh.rotation.set(spin * age, spin * age * 0.7, spin * age * 0.4);
      mesh.scale.setScalar(size * unit);
      mesh.material.opacity = MAX_OPACITY * Math.sin((Math.PI * age) / life);
    }
  }

  private renew(particle: Particle, bornAt: number): void {
    const { random, kind } = this;
    const rising = kind === 'bubbles' || kind === 'hearts';
    const still = kind === 'stars';
    const speed = still ? 0 : random.range(0.008, 0.022);
    const hue = kind === 'confetti' ? random.range(0, 1) : this.hue + random.range(-0.07, 0.07);
    Object.assign(particle, {
      x: random.range(0, 1),
      y: random.range(0, 1),
      speedX: still ? 0 : random.range(-0.005, 0.005),
      speedY: rising ? speed : -speed,
      size: random.range(0.006, 0.017),
      spin: kind === 'bubbles' ? 0 : random.range(-0.4, 0.4),
      bornAt,
      life: random.range(10, 24),
    });
    particle.mesh.geometry = this.shapes[kind];
    particle.mesh.material.color.setHSL(((hue % 1) + 1) % 1, 0.9, 0.7);
  }
}
