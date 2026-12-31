import {
  AdditiveBlending,
  Color,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector4,
} from '../engine';
import { LampPlace, LightPlan, lampAt } from '../show/direction';
import { FLATTEN } from './floor';

/** Até onde vão o halo e a borda, em vezes a meia largura do facho. */
const SPREAD = 1.7;
/** De quantas em quantas batidas as cores mudam, e quanto o tempo forte aumenta a luz. */
const COLOR_BEATS = 32;
const ACCENT = 0.16;
const GLIDE_SECONDS = 0.5;
const LONGEST_STEP_SECONDS = 0.25;

interface Beam {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  x: number;
  from: number;
  power: number;
  color: Color;
}

/**
 * Holofotes do desenho em 2D: fachos chapados, de borda dura, que seguem o mesmo plano dos
 * holofotes de verdade. Cada um é um trapézio com uma cor só.
 */
export class FlatLights {
  private readonly plane = new PlaneGeometry(2, 1, 1, 2);
  private readonly beams: Beam[];
  private readonly wanted = new Color();
  private last = NaN;

  constructor(
    private readonly scene: Scene,
    count: number,
    /** Halo em volta da luz, de 0 a 1. */
    glow: number,
  ) {
    this.beams = Array.from({ length: count }, (_, index) => {
      const mesh = new Mesh(this.plane, beamMaterial(glow));
      mesh.frustumCulled = false;
      mesh.renderOrder = -10 + index;
      scene.add(mesh);
      return { mesh, x: 0.5, from: 0.5, power: 0, color: new Color() };
    });
  }

  update(
    seconds: number,
    width: number,
    height: number,
    /** Onde os fachos terminam, do centro da tela para cima. */
    bottom: number,
    cue: {
      share: number;
      plan: LightPlan;
      beat: number;
      accent: number;
      focus: number;
      follow: number;
    },
  ): void {
    const jump = Number.isNaN(this.last);
    const elapsed = Math.min(LONGEST_STEP_SECONDS, Math.max(0, seconds - this.last || 0));
    this.last = seconds;
    const glide = jump ? 1 : 1 - Math.exp(-elapsed / GLIDE_SECONDS);
    const { share, plan, beat, accent } = cue;
    const place = this.place;
    for (let index = 0; index < this.beams.length; index++) {
      const beam = this.beams[index];
      lampAt(plan, beat, index, this.beams.length, place);
      // O primeiro desce reto sobre quem tem o destaque.
      const follow = index ? 0 : cue.follow;
      const power = place.power * share;
      beam.x += (place.x + (cue.focus - place.x) * follow - beam.x) * glide;
      beam.from += (place.from + (cue.focus - place.from) * follow - beam.from) * glide;
      beam.power += (power + (Math.max(power, 0.95) - power) * follow - beam.power) * glide;
      const turn = Math.floor(beat / COLOR_BEATS) * 0.382 + index / this.beams.length;
      beam.color.lerp(this.wanted.setHSL(turn % 1, 1, 0.5), jump ? 1 : glide * 0.4);
      const { mesh } = beam;
      mesh.visible = beam.power > 0.01;
      const { uEnds, uReach, uColor } = mesh.material.uniforms;
      uEnds.value.set((beam.from - 0.5) * width, height * 0.52, (beam.x - 0.5) * width, bottom);
      uReach.value.set(Math.min(width, height) * 0.27, Math.min(width, height) * 0.27 * FLATTEN);
      uColor.value.copy(beam.color).multiplyScalar(beam.power * (0.2 * (1 + ACCENT * accent)));
    }
  }

  private readonly place: LampPlace = { x: 0, from: 0, power: 0 };

  dispose(): void {
    for (const { mesh } of this.beams) {
      this.scene.remove(mesh);
      mesh.material.dispose();
    }
    this.plane.dispose();
  }
}

const beamMaterial = (glow: number) =>
  new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      /** Começo e fim do facho. */
      uEnds: { value: new Vector4() },
      /** Meia largura e meia altura da mancha de luz no fim do facho. */
      uReach: { value: new Vector2(1, 1) },
      uColor: { value: new Color() },
    },
    vertexShader: `
      uniform vec4 uEnds;
      uniform vec2 uReach;
      varying vec2 vAt;
      void main() {
        // A fileira do meio fica no fim do facho; a última, depois dele, onde a mancha é redonda.
        float along = position.y < 0.0 ? 1.0 : 1.0 - position.y * 2.0;
        vAt = mix(uEnds.xy, uEnds.zw, along);
        vAt.x += position.x * uReach.x * mix(0.2, 1.0, along) * ${SPREAD.toFixed(2)};
        vAt.y += min(position.y, 0.0) * 2.0 * uReach.y * ${SPREAD.toFixed(2)};
        gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform vec4 uEnds;
      uniform vec2 uReach;
      uniform vec3 uColor;
      varying vec2 vAt;
      void main() {
        float height = uEnds.y - uEnds.w;
        float along = (uEnds.y - vAt.y) / height;
        float inside = clamp(along, 0.0, 1.0);
        // Distância do meio do facho: 1 é a borda.
        float across = (vAt.x - mix(uEnds.x, uEnds.z, inside)) / (uReach.x * mix(0.06, 1.0, inside));
        float d = length(vec2(across, max(0.0, along - 1.0) * height / uReach.y));
        // Mais claro no meio, com a borda macia: onde os fachos se cruzam, nada fica chapado.
        float soft = 0.05 + 0.12 * inside + fwidth(d);
        float light = (1.0 - smoothstep(1.0 - soft, 1.0 + soft, d)) * (1.0 - 0.6 * min(1.0, d * d));
        ${
          glow
            ? `float halo = max(0.0, 1.0 - max(0.0, d - 1.0) / ${(SPREAD - 1).toFixed(2)});
        light = max(light, halo * halo * ${(glow * 0.3).toFixed(3)});`
            : ''
        }
        gl_FragColor = vec4(uColor * (1.1 - 0.72 * inside) * light, 1.0);
        #include <colorspace_fragment>
        // Menos que um degrau de cor, sorteado por pixel: o degradê escuro não forma faixas.
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      }`,
  });
