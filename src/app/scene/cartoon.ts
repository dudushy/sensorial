import { Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';
import type { WebGLRenderer } from 'three';
import type { CharacterModel } from './character-model';
import type { Expression } from './faces';
import type { Arms } from './gestures';
import { Ink, cutoutMaterial } from './ink';

/** Meio lado da folha de um personagem, em unidades dele: cabe com chapéu e braços abertos. */
const REACH = 168;
/** Tamanhos possíveis da folha, em pixels. */
const SHEETS = [192, 256, 320];
/** Quantas direções o corpo pode olhar. */
const VIEWS = 8;
/** O movimento das partes se repete a cada duas batidas, em tantos desenhos. */
const LOOP_BEATS = 2;
const LOOP_FRAMES = 6;
/** De lado, de costas ou com os braços em um gesto, menos desenhos já bastam. */
const FEW_FRAMES = 3;
/** O piscar é curto demais para se notar o resto. */
const BLINK_FRAMES = 1;
const TRICK_FRAMES = { front: 8, back: 5 };
/**
 * Desenhos guardados por personagem; os que não se usam há mais tempo dão lugar aos novos. O total
 * tem um teto, em pixels (4 bytes cada um), porque a memória de uma TV é pouca.
 */
const KEPT = { least: 12, most: 90, pixels: 24e6 };
/** Desenhos novos por quadro, além do primeiro de quem acabou de entrar. */
const NEW_PER_FRAME = 1;

const { PI, abs, atan2, cos, floor, max, min, round, sin } = Math;
const TURN = PI * 2;

/** O que o personagem está fazendo neste instante. */
export interface Acting {
  beat: number;
  /** Quanto o número dele andou, de 0 a 1. */
  trick: number;
  arms: Arms;
  expression: Expression;
}

/** Uma pose que pode ser desenhada: dois instantes parecidos dão a mesma. */
interface Cel {
  key: string;
  yaw: number;
  beat: number;
  trick: number;
  arms: Arms;
  expression: Expression;
}

interface Drawing {
  sheet: WebGLRenderTarget;
  size: number;
  usedAt: number;
}

interface Puppet {
  model: CharacterModel;
  studio: Scene;
  card: Mesh<PlaneGeometry, ShaderMaterial>;
  drawings: Map<string, Drawing>;
  size: number;
  view: number;
  wanted?: Cel;
  shown?: Drawing;
}

/** Ângulo entre -π e π. */
const wrapped = (angle: number) => atan2(sin(angle), cos(angle));
const steps = (value: number, size: number) => round(value / size);

/**
 * Desenho animado: cada personagem é um recorte plano que a placa de vídeo só move, gira e
 * achata, seguindo a mesma coreografia do 3D. Cada pose é desenhada uma vez, guardada e
 * reaproveitada, como nos desenhos feitos à mão: passados os primeiros compassos, não há malha
 * nenhuma para desenhar.
 */
export class Cartoon {
  private readonly puppets = new Map<CharacterModel, Puppet>();
  private readonly plane = new PlaneGeometry(1, 1);
  private frame = 0;
  /** Desenhos feitos desde o começo, para medir. */
  drawn = 0;
  readonly ink: Ink;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
  ) {
    this.ink = new Ink(renderer);
  }

  /** Põe o recorte no lugar de `model`, depois de `perform`. `unit` é a escala do personagem. */
  place(model: CharacterModel, order: number, unit: number, squash: Vector2, acting: Acting): void {
    const { root, pivot, stature } = model;
    let puppet = this.puppets.get(model);
    if (!puppet) this.puppets.set(model, (puppet = this.createPuppet(model)));
    const pixels = REACH * 2 * unit * this.renderer.getPixelRatio();
    const size = SHEETS.find((side) => side >= pixels * 0.95) ?? SHEETS[SHEETS.length - 1];
    // Quem muda um pouco de tamanho no meio da dança não refaz os desenhos.
    if (size > puppet.size || size < puppet.size / 2) puppet.size = size;

    // Virar o corpo troca de desenho; a folga evita ficar entre dois.
    const { x: pitch, y: yaw, z: roll } = pivot.rotation;
    const view = TURN / VIEWS;
    if (abs(wrapped(yaw - puppet.view * view)) > view * 0.66) {
      puppet.view = (steps(wrapped(yaw), view) + VIEWS) % VIEWS;
    }
    puppet.wanted = this.celOf(puppet, acting);

    const { card } = puppet;
    const side = REACH * 2 * unit;
    // Papel não vira para a frente: a cambalhota inteira vira uma volta no plano.
    const tumble = wrapped(pitch) * min(1, max(0, abs(pitch) - 0.5) / 0.6);
    card.rotation.z = roll + tumble;
    card.position.set(
      root.position.x + pivot.position.x * unit * squash.x,
      root.position.y + pivot.position.y * unit * squash.y,
      0,
    );
    card.scale.set(
      (side * squash.x * pivot.scale.x) / stature,
      (side * squash.y * pivot.scale.y) / stature,
      1,
    );
    card.renderOrder = order;
  }

  /** Escolhe a folha de cada um e faz as que faltam, poucas por quadro. */
  draw(): void {
    this.frame++;
    let budget = NEW_PER_FRAME;
    for (const puppet of this.puppets.values()) {
      const { drawings, wanted, card } = puppet;
      if (!wanted) continue;
      let drawing = drawings.get(wanted.key);
      const missing = !drawing || drawing.size !== puppet.size;
      if (missing && (budget > 0 || !puppet.shown)) {
        if (puppet.shown) budget--;
        drawing = this.redraw(puppet, wanted, drawing);
      }
      // Sem a pose pronta, segura a anterior por um instante.
      if (drawing) puppet.shown = drawing;
      if (!puppet.shown) continue;
      puppet.shown.usedAt = this.frame;
      card.material.uniforms['uSheet'].value = puppet.shown.sheet.texture;
      card.visible = true;
    }
  }

  remove(model: CharacterModel): void {
    const puppet = this.puppets.get(model);
    if (!puppet) return;
    puppet.card.removeFromParent();
    puppet.card.material.dispose();
    for (const { sheet } of puppet.drawings.values()) sheet.dispose();
    this.puppets.delete(model);
  }

  dispose(): void {
    for (const model of [...this.puppets.keys()]) this.remove(model);
    this.plane.dispose();
    this.ink.dispose();
  }

  private createPuppet(model: CharacterModel): Puppet {
    const studio = new Scene();
    studio.add(model.root);
    const card = new Mesh(this.plane, cutoutMaterial(null));
    card.frustumCulled = false;
    card.visible = false;
    this.scene.add(card);
    return { model, studio, card, drawings: new Map(), size: 0, view: 0 };
  }

  private celOf({ model, view }: Puppet, { beat, trick, arms, expression }: Acting): Cel {
    const yaw = (view * TURN) / VIEWS;
    const facing = min(view, VIEWS - view) <= 1;
    if (trick > 0) {
      const count = facing ? TRICK_FRAMES.front : TRICK_FRAMES.back;
      const step = min(count - 1, floor(trick * count));
      const at = (step + 0.5) / count;
      const key = `${view} t${step}`;
      return { key, yaw, beat: step / 2, trick: at, arms, expression: 'open' };
    }
    const pose = arms.map(({ raise, reach, bend, curl }) => ({
      raise: steps(raise, 0.4) * 0.4,
      reach: steps(reach, 0.5) * 0.5,
      bend: steps(bend, 0.6) * 0.6,
      curl: steps(curl, 0.7) * 0.7,
    })) as unknown as Arms;
    const gesture = model.armed
      ? pose
          .map(({ raise, reach, bend, curl }) =>
            [raise, reach, bend, curl].map((value) => value.toFixed(1)).join(),
          )
          .join('/')
      : '';
    // Piscar e sorrir só aparecem de frente; de costas o rosto não importa.
    const look = facing && expression !== 'half' ? expression : 'open';
    const gesturing = model.armed && pose.some(({ raise }) => raise > 0.5);
    const lively = facing && look === 'open' && !gesturing;
    const frames = look === 'closed' ? BLINK_FRAMES : lively ? LOOP_FRAMES : FEW_FRAMES;
    const phase = floor((beat / LOOP_BEATS) * frames) % frames;
    const key = `${view} ${phase}/${frames} ${gesture} ${look}`;
    return {
      key,
      yaw,
      beat: (phase / frames) * LOOP_BEATS,
      trick: 0,
      arms: pose,
      expression: look,
    };
  }

  private redraw(puppet: Puppet, cel: Cel, old?: Drawing): Drawing {
    const { model, studio, drawings, size } = puppet;
    const { root } = model;
    root.position.set(0, 0, 0);
    root.scale.setScalar(1);
    model.strike(cel.yaw, cel.beat, cel.trick, cel.arms);
    model.express(cel.expression);

    let sheet = old?.size === size ? old.sheet : undefined;
    if (old && !sheet) old.sheet.dispose();
    const share = floor(KEPT.pixels / (size * size * this.puppets.size));
    const kept = max(KEPT.least, min(KEPT.most, share));
    while (!old && drawings.size >= kept) {
      // A folha mais esquecida é apagada e serve para a nova.
      const [key, last] = [...drawings].reduce((a, b) => (b[1].usedAt < a[1].usedAt ? b : a));
      drawings.delete(key);
      if (last.size === size && !sheet) ({ sheet } = last);
      else last.sheet.dispose();
      if (puppet.shown === last) puppet.shown = undefined;
    }
    const drawing: Drawing = {
      sheet: this.ink.draw(studio, REACH, size, { middle: 100, sheet }),
      size,
      usedAt: this.frame,
    };
    drawings.set(cel.key, drawing);
    this.drawn++;
    return drawing;
  }
}
