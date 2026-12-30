import {
  AdditiveBlending,
  Color,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector4,
} from 'three';
import { LightPlan, lampAt } from '../show/direction';
import { FLATTEN } from './floor';

const BEAMS = 3;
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
  private readonly plane = new PlaneGeometry(1, 1, 1, 2);
  private readonly beams: Beam[];
  private readonly wanted = new Color();
  private last = NaN;

  constructor(private readonly scene: Scene) {
    this.beams = Array.from({ length: BEAMS }, (_, index) => {
      const mesh = new Mesh(this.plane, beamMaterial());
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
    cue: { share: number; plan: LightPlan; beat: number; accent: number },
  ): void {
    const jump = Number.isNaN(this.last);
    const elapsed = Math.min(LONGEST_STEP_SECONDS, Math.max(0, seconds - this.last || 0));
    this.last = seconds;
    const glide = jump ? 1 : 1 - Math.exp(-elapsed / GLIDE_SECONDS);
    const { share, plan, beat, accent } = cue;
    this.beams.forEach((beam, index) => {
      const place = lampAt(plan, beat, index, BEAMS);
      beam.x += (place.x - beam.x) * glide;
      beam.from += (place.from - beam.from) * glide;
      beam.power += (place.power * share - beam.power) * glide;
      const turn = Math.floor(beat / COLOR_BEATS) * 0.382 + index / BEAMS;
      beam.color.lerp(this.wanted.setHSL(turn % 1, 1, 0.5), jump ? 1 : glide * 0.4);
      const { mesh } = beam;
      mesh.visible = beam.power > 0.01;
      const { uEnds, uReach, uColor } = mesh.material.uniforms;
      uEnds.value.set((beam.from - 0.5) * width, height * 0.52, (beam.x - 0.5) * width, bottom);
      uReach.value.set(Math.min(width, height) * 0.27, Math.min(width, height) * 0.27 * FLATTEN);
      uColor.value.copy(beam.color).multiplyScalar(beam.power * (0.2 * (1 + ACCENT * accent)));
    });
  }

  dispose(): void {
    for (const { mesh } of this.beams) {
      this.scene.remove(mesh);
      mesh.material.dispose();
    }
    this.plane.dispose();
  }
}

const beamMaterial = () =>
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
      varying float vAlong;
      varying vec2 vSpot;
      void main() {
        // A fileira do meio fica no fim do facho; a última, depois dele, onde a mancha é redonda.
        float height = uEnds.y - uEnds.w;
        vAlong = 1.0 - position.y * 2.0 * (position.y < 0.0 ? uReach.y / height : 1.0);
        vec2 at = mix(uEnds.xy, uEnds.zw, vAlong);
        float wide = mix(0.06, 1.0, min(vAlong, 1.0));
        at.x = mix(uEnds.x, uEnds.z, min(vAlong, 1.0)) + position.x * 2.0 * uReach.x * wide;
        vSpot = vec2(position.x * 2.0, max(0.0, vAlong - 1.0) * height / uReach.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vAlong;
      varying vec2 vSpot;
      void main() {
        if (vAlong > 1.0 && dot(vSpot, vSpot) > 1.0) discard;
        gl_FragColor = vec4(uColor * (1.0 - 0.55 * vAlong), 1.0);
        #include <colorspace_fragment>
      }`,
  });
