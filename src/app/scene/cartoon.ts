import { Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector2, RenderTarget } from '../engine';
import type { Renderer } from '../engine';
import type { CharacterModel } from './character-model';
import { EXPRESSIONS, type Expression } from './faces';
import type { Graphics } from '../settings/graphics';
import type { Arms } from './gestures';
import { Ink, cutoutMaterial } from './ink';

/** Meio lado da folha de um personagem, em unidades dele: cabe com chapéu e braços abertos. */
const REACH = 168;
/** Tamanhos possíveis da folha, em pixels: ela tem sempre pelo menos os pixels da tela. */
const SHEETS = [192, 256, 320, 384, 448, 512, 640, 768, 1024];
/**
 * Até este tamanho, a folha pode aparecer bem menor que ela: quem encolhe só troca de folha
 * ao chegar à metade, e abaixo da menor não há outra.
 */
const SHRUNK = SHEETS[0] * 2;
/** Folga para o recorte girado não perder nitidez. */
const CRISP = 1.12;
/** O movimento das partes se repete a cada duas batidas. */
const LOOP_BEATS = 2;

export interface Fluidity {
  /** Quantas direções o corpo pode olhar. */
  views: number;
  /** Desenhos por volta do movimento. */
  loop: number;
  /** De lado, de costas ou com os braços em um gesto, menos já bastam. */
  few: number;
  /** Desenhos do número de cada um, de frente e de costas. */
  trick: { front: number; back: number };
  /** Teto dos desenhos guardados, em pixels de 4 bytes: a memória de uma TV é pouca. */
  pixels: number;
  /** Desenhos novos por quadro, além do primeiro de quem acabou de entrar. */
  fresh: number;
}

const FLUIDITY: Record<Graphics['fluidity'], Fluidity> = {
  low: { views: 8, loop: 6, few: 3, trick: { front: 8, back: 5 }, pixels: 24e6, fresh: 1 },
  medium: { views: 8, loop: 8, few: 4, trick: { front: 12, back: 6 }, pixels: 40e6, fresh: 1 },
  high: { views: 16, loop: 16, few: 8, trick: { front: 24, back: 12 }, pixels: 90e6, fresh: 4 },
};
/** Por personagem. Os desenhos que não se usam há mais tempo dão lugar aos novos. */
const KEPT = { least: 8, most: 120 };
/**
 * Em aparelho de pouca memória (em GB, como o navegador conta), o teto encolhe e cada personagem
 * guarda menos desenhos: o movimento repete mais poses, mas o navegador não fecha. Com o teto
 * cheio, o desenho mais leve ocupava mais memória de vídeo que o Médio em 3D (217 MB contra
 * 27 MB no modo bebê, em 720p), justo nos aparelhos que mais precisam dele.
 *
 * Guardar menos só funciona se a volta do movimento couber no que é guardado: com 3 desenhos e
 * uma volta de 8 poses, toda troca de pose era um desenho novo, para sempre, e numa TV de 1 GB
 * cada um custava de 4 a 12 quadros. Por isso a volta também encolhe (`loop`), a folha tem um
 * tamanho máximo (`sheet`), que deixa caber mais desenhos no mesmo teto, e entra um desenho novo
 * por quadro. O mínimo guardado por personagem (`least`) é a volta e mais dois, para piscar e
 * sorrir não empurrarem uma pose da volta para fora.
 */
export const THRIFT = [
  { memory: 1, share: 0.25, least: 6, loop: 4, sheet: 768 },
  { memory: 2, share: 0.5, least: 8, loop: 6, sheet: 1024 },
];
const thriftOf = (memory?: number) =>
  THRIFT.find((entry) => memory !== undefined && memory <= entry.memory);

/** As poses do desenho para a fluidez pedida e a memória do aparelho, em GB. */
export function fluidityOf(fluidity: Graphics['fluidity'], memory?: number): Fluidity {
  const full = FLUIDITY[fluidity];
  const thrift = thriftOf(memory);
  if (!thrift) return full;
  const { loop } = thrift;
  return {
    views: Math.min(full.views, 8),
    loop: Math.min(full.loop, loop),
    few: Math.min(full.few, loop),
    trick: { front: Math.min(full.trick.front, loop * 2), back: Math.min(full.trick.back, loop) },
    pixels: full.pixels,
    fresh: 1,
  };
}

/** Força do reflexo no chão. */
const MIRROR = 0.42;

const { PI, abs, atan2, cos, floor, max, min, round, sin } = Math;
const TURN = PI * 2;

/** O que o personagem está fazendo neste instante. */
export interface Acting {
  /** Altura do chão embaixo dele e quanto o chão está em cena. */
  floor: number;
  ground: number;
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
  sheet: RenderTarget;
  size: number;
  /** A folha guarda as versões reduzidas dela. */
  reducible: boolean;
  usedAt: number;
}

interface Puppet {
  model: CharacterModel;
  studio: Scene;
  card: Mesh<PlaneGeometry, ShaderMaterial>;
  /** O reflexo no chão: o mesmo desenho, de cabeça para baixo. */
  mirror?: Mesh<PlaneGeometry, ShaderMaterial>;
  /** Aparece bem menor que a folha. */
  reduced: boolean;
  drawings: Map<string, Drawing>;
  size: number;
  view: number;
  wanted?: Cel;
  /** Resumo em números da pose pedida: muda só quando o desenho muda. */
  pose?: number;
  gesture?: number;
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
  private readonly fluidity: Fluidity;
  /** Teto dos desenhos guardados, em pixels, e o mínimo por personagem, para este aparelho. */
  private readonly pixels: number;
  private readonly least: number;
  /** Maior folha de um personagem neste aparelho. */
  private readonly largest: number;
  private readonly reflections: number;

  constructor(
    private readonly renderer: Renderer,
    private readonly scene: Scene,
    { fluidity, outline, reflections }: Pick<Graphics, 'fluidity' | 'outline' | 'reflections'>,
    /** Memória do aparelho em GB, se o navegador conta. */
    memory?: number,
  ) {
    this.ink = new Ink(renderer, outline);
    const thrift = thriftOf(memory);
    this.fluidity = fluidityOf(fluidity, memory);
    this.largest = thrift?.sheet ?? SHEETS[SHEETS.length - 1];
    this.pixels = this.fluidity.pixels * (thrift?.share ?? 1);
    this.least = thrift?.least ?? KEPT.least;
    this.ink.frugal = !!thrift;
    this.reflections = reflections * 2 * MIRROR;
  }

  /** Põe o recorte no lugar de `model`, depois de `perform`. `unit` é a escala do personagem. */
  place(model: CharacterModel, order: number, unit: number, squash: Vector2, acting: Acting): void {
    const { root, pivot, stature } = model;
    const puppet = this.puppets.get(model) ?? this.adopt(model);
    const pixels = REACH * 2 * unit * this.renderer.getPixelRatio();
    let size = SHEETS[SHEETS.length - 1];
    for (let index = SHEETS.length - 1; index >= 0; index--) {
      if (SHEETS[index] >= pixels * CRISP) size = SHEETS[index];
    }
    // Quem muda um pouco de tamanho no meio da dança não refaz os desenhos.
    // Miniatura desenhada no próprio tamanho sai com o contorno picotado: ela é feita maior e
    // mostrada pela versão reduzida da folha, que já vem lisa.
    if (size === SHEETS[0]) size = SHRUNK;
    if (size > this.largest) size = this.largest;
    if (size > puppet.size || size <= puppet.size / 2) puppet.size = size;
    // Encolhido pelo número ou longe, o recorte mostra a folha reduzida: sem as versões
    // menores dela, serrilha e cintila.
    const shrink = max(abs(pivot.scale.x * squash.x), abs(pivot.scale.y * squash.y)) / stature;
    puppet.reduced = puppet.size <= SHRUNK || shrink < 0.7;
    // Na miniatura, o contorno tem a largura de um pixel e sai picotado mesmo na versão reduzida:
    // quanto menor ela aparece, mais borrada é lida, como os enfeites.
    const small = Math.log2(puppet.size / max(1, pixels * shrink));
    const soft = puppet.reduced ? min(1, max(0, (small - 0.5) * 0.6)) : 0;
    puppet.card.material.uniforms['uSoft'].value = soft;
    if (puppet.mirror) puppet.mirror.material.uniforms['uSoft'].value = soft;

    // Virar o corpo troca de desenho; a folga evita ficar entre dois.
    const { x: pitch, y: yaw, z: roll } = pivot.rotation;
    const { views } = this.fluidity;
    const view = TURN / views;
    if (abs(wrapped(yaw - puppet.view * view)) > view * 0.66) {
      puppet.view = (steps(wrapped(yaw), view) + views) % views;
    }
    this.choose(puppet, acting);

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

    const { mirror } = puppet;
    if (!mirror) return;
    mirror.visible = card.visible && acting.ground > 0.01;
    mirror.material.uniforms['uOpacity'].value = this.reflections * acting.ground;
    mirror.position.set(card.position.x, 2 * acting.floor - card.position.y, 0);
    mirror.rotation.z = -card.rotation.z;
    mirror.scale.set(card.scale.x, -card.scale.y, 1);
  }

  /** Escolhe a folha de cada um e faz as que faltam, poucas por quadro. */
  draw(): void {
    this.frame++;
    let budget = this.fluidity.fresh;
    // Quem chega não espera a vez, mas só um por quadro: vários juntos travavam a tela.
    let arrivals = 1;
    for (let index = 0; index < this.cast.length; index++) {
      const puppet = this.cast[index];
      const { drawings, wanted, card, mirror } = puppet;
      if (!wanted) continue;
      let drawing = drawings.get(wanted.key);
      const missing =
        !drawing || drawing.size !== puppet.size || (puppet.reduced && !drawing.reducible);
      if (missing && (budget > 0 || (!puppet.shown && arrivals > 0))) {
        budget--;
        if (!puppet.shown) arrivals--;
        drawing = this.redraw(puppet, wanted, drawing);
      }
      // Sem a pose pronta, segura a anterior por um instante.
      if (drawing) puppet.shown = drawing;
      if (!puppet.shown) continue;
      puppet.shown.usedAt = this.frame;
      card.material.uniforms['uSheet'].value = puppet.shown.sheet.texture;
      card.visible = true;
      if (mirror) mirror.material.uniforms['uSheet'].value = puppet.shown.sheet.texture;
    }
  }

  remove(model: CharacterModel): void {
    const puppet = this.puppets.get(model);
    if (!puppet) return;
    puppet.card.removeFromParent();
    puppet.card.material.dispose();
    puppet.mirror?.removeFromParent();
    puppet.mirror?.material.dispose();
    for (const { sheet } of puppet.drawings.values()) sheet.dispose();
    this.puppets.delete(model);
    this.cast.splice(this.cast.indexOf(puppet), 1);
  }

  dispose(): void {
    for (const model of [...this.puppets.keys()]) this.remove(model);
    this.plane.dispose();
    this.ink.dispose();
  }

  /** Os mesmos de `puppets`, em lista: percorrer o mapa a cada quadro custaria memória. */
  private readonly cast: Puppet[] = [];

  private adopt(model: CharacterModel): Puppet {
    const puppet = this.createPuppet(model);
    this.puppets.set(model, puppet);
    this.cast.push(puppet);
    return puppet;
  }

  /**
   * Escolhe a pose do instante. Quase sempre é a mesma do quadro anterior: dois números dizem
   * se algo mudou, e só então o nome da pose é montado de novo.
   */
  private choose(puppet: Puppet, acting: Acting): void {
    const { views, loop, few, trick: tricks } = this.fluidity;
    const { view, model } = puppet;
    const { beat, trick, arms, expression } = acting;
    const facing = min(view, views - view) / views <= 0.13;
    let pose = 0;
    let gesture = 0;
    if (trick > 0) {
      const count = facing ? tricks.front : tricks.back;
      pose = -1 - (view * 1024 + min(count - 1, floor(trick * count)));
    } else {
      let gesturing = false;
      for (let side = 0; side < arms.length; side++) {
        const arm = arms[side];
        const raise = steps(arm.raise, 0.4);
        if (raise * 0.4 > 0.5) gesturing = true;
        gesture = gesture * 16 + ((raise + 8) & 15);
        gesture = gesture * 16 + ((steps(arm.reach, 0.5) + 8) & 15);
        gesture = gesture * 16 + ((steps(arm.bend, 0.6) + 8) & 15);
        gesture = gesture * 16 + ((steps(arm.curl, 0.7) + 8) & 15);
      }
      if (!model.armed) gesturing = false;
      const look = facing && expression !== 'half' ? expression : 'open';
      const lively = facing && look === 'open' && !gesturing;
      const frames = look === 'closed' ? 1 : lively ? loop : few;
      const phase = floor((beat / LOOP_BEATS) * frames) % frames;
      pose = ((view * 256 + phase) * 256 + frames) * 4 + EXPRESSIONS.indexOf(look);
    }
    if (puppet.wanted && puppet.pose === pose && puppet.gesture === gesture) return;
    puppet.pose = pose;
    puppet.gesture = gesture;
    puppet.wanted = this.celOf(puppet, acting);
  }

  private createPuppet(model: CharacterModel): Puppet {
    const studio = new Scene();
    studio.add(model.root);
    const cutout = (mirrored: boolean) => {
      const mesh = new Mesh(this.plane, cutoutMaterial(null, { mirrored }));
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.scene.add(mesh);
      return mesh;
    };
    const card = cutout(false);
    const mirror = this.reflections ? cutout(true) : undefined;
    // Por cima do chão e da luz, por baixo de quem dança.
    if (mirror) mirror.renderOrder = -5;
    return { model, studio, card, mirror, drawings: new Map(), size: 0, reduced: false, view: 0 };
  }

  private celOf({ model, view }: Puppet, { beat, trick, arms, expression }: Acting): Cel {
    const { views, loop, few, trick: tricks } = this.fluidity;
    const yaw = (view * TURN) / views;
    const facing = min(view, views - view) / views <= 0.13;
    if (trick > 0) {
      const count = facing ? tricks.front : tricks.back;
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
    const frames = look === 'closed' ? 1 : lively ? loop : few;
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
    const { model, studio, drawings, size, reduced } = puppet;
    const { root } = model;
    root.position.set(0, 0, 0);
    root.scale.setScalar(1);
    model.strike(cel.yaw, cel.beat, cel.trick, cel.arms);
    model.express(cel.expression);

    const fits = (drawing: Drawing) => drawing.size === size && drawing.reducible === reduced;
    let sheet = old && fits(old) ? old.sheet : undefined;
    if (old && !sheet) old.sheet.dispose();
    const share = floor(this.pixels / (size * size * this.puppets.size));
    const kept = max(this.least, min(KEPT.most, share));
    while (!old && drawings.size >= kept) {
      // A folha mais esquecida é apagada e serve para a nova.
      const [key, last] = [...drawings].reduce((a, b) => (b[1].usedAt < a[1].usedAt ? b : a));
      drawings.delete(key);
      if (fits(last) && !sheet) ({ sheet } = last);
      else last.sheet.dispose();
      if (puppet.shown === last) puppet.shown = undefined;
    }
    const drawing: Drawing = {
      sheet: this.ink.draw(studio, REACH, size, { middle: 100, sheet, mipmaps: reduced }),
      size,
      reducible: reduced,
      usedAt: this.frame,
    };
    drawings.set(cel.key, drawing);
    this.drawn++;
    return drawing;
  }
}
