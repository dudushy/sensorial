import { Bag, Random } from '../show/random';

type Kind = 'stars' | 'bubbles' | 'petals' | 'hearts' | 'confetti';
const KINDS: Kind[] = ['stars', 'bubbles', 'petals', 'hearts', 'confetti'];

const PARTICLES = 26;
/** Discretas: a atração são as frutas. */
const MAX_OPACITY = 0.38;

interface Particle {
  kind: Kind;
  x: number;
  y: number;
  speedX: number;
  speedY: number;
  size: number;
  spin: number;
  hue: number;
  bornAt: number;
  life: number;
}

const STAR = new Path2D(
  'M0 -1 L0.26 -0.3 L1 -0.26 L0.42 0.2 L0.62 0.92 L0 0.5 L-0.62 0.92 L-0.42 0.2 L-1 -0.26 L-0.26 -0.3 Z',
);
const HEART = new Path2D('M0 0.9 C-1.5 -0.2 -0.8 -1.1 0 -0.45 C0.8 -1.1 1.5 -0.2 0 0.9 Z');
const PETAL = new Path2D('M0 -1 C0.8 -0.5 0.7 0.6 0 1 C-0.7 0.6 -0.8 -0.5 0 -1 Z');

/**
 * Partículas ao fundo. Cada uma nasce e some aos poucos; na troca de cena,
 * só as que nascem depois mudam de tipo, então o clima muda sem corte.
 */
export class Ambience {
  private readonly bag: Bag<Kind>;
  private kind: Kind;
  private hue: number;
  private sceneIndex = 0;
  private readonly particles: Particle[];

  constructor(private readonly random: Random) {
    this.bag = new Bag(random, KINDS);
    this.kind = this.bag.draw();
    this.hue = random.range(0, 360);
    this.particles = Array.from({ length: PARTICLES }, () => {
      const particle = this.create(0);
      particle.bornAt = -random.range(0, particle.life);
      return particle;
    });
  }

  draw(
    context: CanvasRenderingContext2D,
    seconds: number,
    sceneIndex: number,
    width: number,
    height: number,
  ): void {
    if (sceneIndex !== this.sceneIndex) {
      this.sceneIndex = sceneIndex;
      this.kind = this.bag.draw();
      this.hue = this.random.range(0, 360);
    }
    const unit = Math.min(width, height);

    this.particles.forEach((particle, index) => {
      if (seconds > particle.bornAt + particle.life) {
        this.particles[index] = particle = this.create(seconds);
      }
      const age = seconds - particle.bornAt;
      context.save();
      context.translate(
        particle.x * width + particle.speedX * age * unit,
        particle.y * height + particle.speedY * age * unit,
      );
      context.rotate(particle.spin * age);
      context.scale(particle.size * unit, particle.size * unit);
      context.globalAlpha = MAX_OPACITY * Math.sin((Math.PI * age) / particle.life);
      this.paint(context, particle);
      context.restore();
    });
  }

  private create(bornAt: number): Particle {
    const { random, kind } = this;
    const rising = kind === 'bubbles' || kind === 'hearts';
    const speed = kind === 'stars' ? 0 : random.range(0.008, 0.022);
    return {
      kind,
      x: random.range(0, 1),
      y: random.range(0, 1),
      speedX: kind === 'stars' ? 0 : random.range(-0.005, 0.005),
      speedY: rising ? -speed : speed,
      size: random.range(0.006, 0.017),
      spin: kind === 'petals' || kind === 'confetti' ? random.range(-0.4, 0.4) : 0,
      hue: kind === 'confetti' ? random.range(0, 360) : this.hue + random.range(-25, 25),
      bornAt,
      life: random.range(10, 24),
    };
  }

  private paint(context: CanvasRenderingContext2D, { kind, hue }: Particle): void {
    context.fillStyle = `hsl(${hue} 90% 72%)`;
    switch (kind) {
      case 'stars':
        context.fill(STAR);
        break;
      case 'hearts':
        context.fill(HEART);
        break;
      case 'petals':
        context.fill(PETAL);
        break;
      case 'confetti':
        context.fillRect(-0.7, -0.7, 1.4, 1.4);
        break;
      case 'bubbles':
        context.strokeStyle = `hsl(${hue} 90% 78%)`;
        context.lineWidth = 0.2;
        context.beginPath();
        context.arc(0, 0, 1.3, 0, Math.PI * 2);
        context.stroke();
        break;
    }
  }
}
