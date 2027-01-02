import type { Effects, Quality } from './graphics';

/** Um ponto de equilíbrio entre beleza e leveza. */
export interface Rung {
  quality: Quality;
  density: number;
  /** Fração da resolução da tela. */
  scale: number;
  /** O que este degrau muda no pacote do nível. */
  effects?: Effects;
}

/** Cada etapa soma uma economia às anteriores. */
const stages = (...steps: Effects[]): Effects[] =>
  steps.map((_, index) => Object.assign({}, ...steps.slice(0, index + 1)) as Effects);

/**
 * O Ultra cede primeiro o que menos se nota, medido em placa dedicada com a tela cheia: metade
 * das amostras das bordas (16% do quadro), depois a resolução interna, que o filme amplia com
 * nitidez (mais 12% e mais 5%), e as malhas mais finas (mais 10%). Texturas, verniz, holofotes,
 * sombras, reflexo, neblina, raios e brilho ficam até o último degrau: só lá saem a neblina e os
 * raios.
 */
const [SMOOTH, COARSER, CHEAPER, CLEAR] = stages(
  { smoothing: 'medium' },
  { detail: 'high' },
  { reflections: 'low', shadows: 'medium' },
  { fog: 'off', rays: 'off' },
);
const HIGH = stages({ shadows: 'low' }, { reflections: 'off' }, { detail: 'medium' });
/**
 * O antisserrilhado da cena em HDR é o que mais pesa em placa fraca, e o que menos falta faz.
 * Depois vai o brilho, antes das sombras: sem ele o Médio dispensa a cena em HDR, que no celular
 * medido pelo benchmark custava mais que todo o resto do nível (31 ms por quadro com brilho,
 * 14,4 ms sem), e lá tirar as sombras não mudou nada (33 ms).
 */
const MEDIUM = stages(
  { smoothing: 'low' },
  { bloom: 'low', lights: 'low' },
  { bloom: 'off' },
  { shadows: 'off' },
);
/**
 * O 3D mais simples: bordas sem alisar, sem holofote e com menos triângulos, mas ainda os
 * personagens de verdade.
 */
const LOW = stages({ smoothing: 'off' }, { lights: 'off' }, { detail: 'low' });
/**
 * O 3D leve, com a luz calculada por vértice: em placa de TV, o que pesa é a conta feita em cada
 * pixel, e sem ela o pixel quase não custa. Por isso ele recomeça na resolução cheia e com as
 * bordas lisas, e só cede nitidez depois de ceder o resto. Primeiro vão as malhas finas, que é o
 * que pesa nele: na TV de 1 GB, o show inteiro andava a 23,7 ms com 60 quadros atrasados em 180,
 * e só com a malha leve a 17 ms com 3. Sem as bordas lisas eram 21,4 ms com 41 atrasados, e sem
 * o holofote 19,9 ms com 29.
 */
const LIGHT = stages({ detail: 'low' }, { smoothing: 'off' }, { lights: 'off' });
/**
 * O pixelado: o 3D leve mais simples, em blocos nítidos, com uma fração dos pontos da tela. É o
 * último 3D antes do desenho: o custo por pixel quase some, e o que sobra é só a geometria.
 */
export const PIXELATED: Effects = { ...LIGHT[LIGHT.length - 1], pixels: 'on' };
/** Os mesmos blocos sem alisar as bordas: o 3D mais barato que existe. */
const ROUGH: Effects = { ...PIXELATED, pixels: 'rough' };
export const BEST_CARTOON: Effects = { fluidity: 'high' };
const [NO_GLOW, SPARSE_CARTOON, LIGHTEST_CARTOON] = stages(
  { reflections: 'off', bloom: 'off' },
  { detail: 'medium' },
  { detail: 'low', fluidity: 'low' },
);

const FEW = 0.5;
const FEWEST = 0.3;
/** Frações da resolução que o 3D usa para continuar em cena em aparelho fraco. */
const SOFT = 0.8;
const SOFTER = 0.65;
/** O mínimo da resolução interna do Ultra: abaixo disto, o nível Alto inteiro fica mais bonito. */
const NEAR = 0.67;
const SOFTEST = 0.5;

/**
 * O que o automático cede, do primeiro ao último. A música nunca entra na conta. A quantidade
 * de objetos já começa baixa, para sobrar placa de vídeo para a beleza; depois vão os efeitos,
 * um de cada vez, do que menos se nota ao que mais se nota. O Ultra cede resolução interna antes
 * de qualquer efeito e só então desce para o Alto. Do médio para baixo, a imagem perde
 * nitidez antes de perder detalhe: é o que mantém os personagens em 3D em aparelho fraco. Eles só
 * viram desenho em 2D, de novo na resolução cheia, quando nem o 3D mais simples passa.
 */
export const LADDER: readonly Rung[] = [
  { quality: 'ultra', density: FEW, scale: 1 },
  { quality: 'ultra', density: 0.4, scale: 1 },
  ...[1, SOFT, NEAR].map((scale): Rung => ({
    quality: 'ultra',
    density: 0.4,
    scale,
    effects: SMOOTH,
  })),
  ...[COARSER, CHEAPER, CLEAR].map((effects): Rung => ({
    quality: 'ultra',
    density: 0.4,
    scale: NEAR,
    effects,
  })),
  { quality: 'high', density: 0.4, scale: 1 },
  ...HIGH.map((effects): Rung => ({ quality: 'high', density: 0.4, scale: 1, effects })),
  ...[1, SOFT, SOFTER].map((scale): Rung => ({ quality: 'medium', density: 0.4, scale })),
  ...MEDIUM.map((effects): Rung => ({ quality: 'medium', density: 0.4, scale: SOFTER, effects })),
  { quality: 'low', density: 0.4, scale: SOFTER },
  ...LOW.map((effects): Rung => ({ quality: 'low', density: 0.4, scale: SOFTER, effects })),
  { quality: 'low', density: 0.4, scale: SOFTEST, effects: LOW[LOW.length - 1] },
  { quality: 'light', density: 0.4, scale: 1 },
  ...LIGHT.map((effects): Rung => ({ quality: 'light', density: 0.4, scale: 1, effects })),
  ...[SOFT, SOFTER, SOFTEST].map((scale): Rung => ({
    quality: 'light',
    density: 0.4,
    scale,
    effects: LIGHT[LIGHT.length - 1],
  })),
  // Em blocos, a fração da resolução não vale: fica a do degrau de cima só para a escada
  // continuar descendo, e quem desenha usa o tamanho dos blocos.
  { quality: 'light', density: 0.4, scale: SOFTEST, effects: PIXELATED },
  { quality: 'light', density: 0.4, scale: SOFTEST, effects: ROUGH },
  { quality: 'minimal', density: 0.4, scale: 1, effects: BEST_CARTOON },
  { quality: 'minimal', density: 0.4, scale: 1 },
  { quality: 'minimal', density: 0.4, scale: 1, effects: NO_GLOW },
  { quality: 'minimal', density: FEWEST, scale: 1, effects: SPARSE_CARTOON },
  // O desenho nunca fica borrado: quem precisa de menos pontos já passou pelo pixelado.
  { quality: 'minimal', density: FEWEST, scale: 1, effects: LIGHTEST_CARTOON },
];

/**
 * Só acima deste tempo por quadro (menos de 28 por segundo) vale trocar o 3D pelo desenho.
 */
const UNWATCHABLE_MILLISECONDS = 36;

/** Primeiro degrau em 2D; o de cima é o 3D mais simples. */
const FIRST_FLAT = LADDER.findIndex(({ quality }) => quality === 'minimal');
/** Último degrau da escada: o 2D mais leve, na resolução cheia. */
const SHARPEST_FLAT = LADDER.length - 1;
/** Se perder nitidez não encurtar o quadro pelo menos até esta fração, não valeu a pena. */
const WORTHWHILE = 0.85;

/** O degrau em que um nível começa. */
const startOf = (quality: Quality): number =>
  LADDER.findIndex((rung) => rung.quality === quality && !rung.effects);

/** Diz se um degrau mudaria algo: o que a pessoa escolheu não muda. */
type Matters = (rung: Rung) => boolean;

/**
 * Anda pela escada conforme o aparelho dá conta ou não. Só o teste da abertura sobe; depois
 * dele, o automático fica onde parou e só desce se o show ficar lento de verdade.
 */
export class Autopilot {
  /** Degrau mais pesado a que o automático sobe: o começo do teto, ou o topo da escada. */
  private highest: number;
  /**
   * Perda de nitidez que ainda não se sabe se valeu a pena: o tempo por quadro e a fração da
   * resolução de antes dela. Só é julgada no fim da sequência, e não a cada passo: a tela anda
   * em degraus de um quadro inteiro, e um passo pequeno pode não aparecer na medição.
   */
  private pending?: { milliseconds: number; scale: number };
  /** Abaixo desta fração da resolução, menos pixels não deixam o show mais rápido aqui. */
  private sharpest = 0;
  /** Degrau que o teste da abertura já viu caber. */
  private proven?: number;
  /**
   * Último degrau que o teste aprovou, mesmo que a aprovação tenha caído por a nitidez ter sido
   * devolvida: é para onde voltar quando um teste não mede nada.
   */
  private safe?: number;
  /** O teste da abertura acabou: daqui em diante nada sobe. */
  private settled = false;

  constructor(
    private position: number,
    highest = 0,
  ) {
    this.highest = highest;
  }

  /** `ceiling` é o nível mais pesado que o aparelho pode usar, se houver um. */
  static startingAt(quality: Quality, ceiling?: Quality): Autopilot {
    return new Autopilot(startOf(quality), ceiling ? startOf(ceiling) : 0);
  }

  /** Preso no pixelado, para aparelho em que nem o 3D leve coube na memória. */
  static sparing(): Autopilot {
    const position = LADDER.findIndex(({ effects }) => effects === PIXELATED);
    return new Autopilot(position, position);
  }

  /** Tira o teto de um fechamento: a pessoa escolheu um nível acima dele. Fica o do aparelho. */
  unbind(ceiling?: Quality): void {
    this.highest = ceiling ? startOf(ceiling) : 0;
  }

  get rung(): Rung {
    return this.at(this.position);
  }

  /** A menor fração da resolução que o 3D usa neste aparelho. */
  get softestSolid(): number {
    return Math.max(SOFTEST, this.sharpest);
  }

  /** O degrau como ele vale neste aparelho. */
  private at(position: number): Rung {
    const rung = LADDER[position];
    return rung.scale >= this.sharpest ? rung : { ...rung, scale: this.sharpest };
  }

  /** Se o degrau muda algo para esta pessoa e neste aparelho. */
  private changes(position: number, matters: Matters): boolean {
    const rung = this.at(position);
    return JSON.stringify(rung) !== JSON.stringify(this.rung) && matters(rung);
  }

  /**
   * Cede alguma coisa. Devolve se mudou. Com `solidOnly`, o 3D não vira desenho em 2D, por mais
   * lento que esteja. É para aparelho de pouca memória: o 2D guarda os recortes em folhas e gasta
   * o triplo da memória de vídeo do 3D leve, e na TV de 1 GB ele fechou o navegador e, quando
   * rodou, foi mais lento que o 3D leve.
   */
  lower(milliseconds: number, matters: Matters, solidOnly = false): boolean {
    // Muito longe de caber, pula um degrau: são muitos, e cada um custa um teste. Mas nunca o
    // último de um tipo de desenho, que é a última chance dele.
    const last = this.position < FIRST_FLAT ? FIRST_FLAT - 1 : SHARPEST_FLAT;
    const far = milliseconds > UNWATCHABLE_MILLISECONDS && this.position + 2 <= last;
    let next = this.position + (far ? 2 : 1);
    while (next < LADDER.length && !this.changes(next, matters)) next++;
    const before = this.rung;
    const after = next < LADDER.length ? this.at(next) : undefined;
    // Vale mesmo que algo mais mude junto: se o conjunto não ajudou, os pixels também não.
    const softer =
      !!after &&
      after.scale < before.scale &&
      (after.quality === 'minimal') === (before.quality === 'minimal');

    // Só acima deste tempo vale trocar o 3D pelo desenho.
    const costly = next === FIRST_FLAT || next > SHARPEST_FLAT;
    const flatter = this.position < FIRST_FLAT && next >= FIRST_FLAT;
    const blocked = (costly && milliseconds <= UNWATCHABLE_MILLISECONDS) || (solidOnly && flatter);
    const { pending } = this;
    // A sequência acaba quando o próximo passo não é de nitidez, ou não vai ser dado.
    if (pending && (!softer || blocked)) {
      this.pending = undefined;
      if (milliseconds > pending.milliseconds * WORTHWHILE) {
        if (this.settled) {
          // Durante o show nada volta a subir, nem a nitidez: ela só para de ser cedida.
          this.sharpest = before.scale;
        } else {
          // O gargalo não são os pixels: devolve a nitidez e não mexe mais nela. O que já tinha
          // cabido com menos pixels precisa ser testado de novo.
          this.sharpest = pending.scale;
          this.proven = undefined;
          return true;
        }
      }
    }
    if (!after) return false;
    if (this.proven !== undefined && next >= this.proven) {
      // Daqui para baixo já foi testado: não precisa descer mais que isto.
      this.position = this.proven;
      return true;
    }
    const flat = this.proven ?? this.safe;
    if (solidOnly && flatter && flat !== undefined && flat >= FIRST_FLAT) {
      // Quem começou no 2D, sem placa de vídeo, e subiu no teste volta ao 2D que coube: lá ele
      // já rodou. A aprovação pode ter caído no caminho, com a nitidez devolvida.
      this.position = this.proven = flat;
      return true;
    }
    if (blocked) return false;
    // No Ultra a nitidez não é julgada: se não adiantar, o próximo passo é o Alto, que já volta
    // à resolução cheia, e o veredito não pode tirar a nitidez dos níveis de baixo.
    if (softer && before.quality !== 'ultra')
      this.pending ??= { milliseconds, scale: before.scale };
    this.position = next;
    return true;
  }

  /** O degrau atual coube no teste da abertura. */
  approve(): void {
    this.proven = this.position;
    this.safe = this.position;
    this.pending = undefined;
  }

  /**
   * O show passou um tempo sem atraso com o degrau atual: a última perda de nitidez valeu, e
   * uma lentidão que vier depois é outra história.
   */
  steady(): void {
    this.pending = undefined;
  }

  /** Está em um degrau que o teste já aprovou? */
  get approved(): boolean {
    return this.position === this.proven;
  }

  /**
   * O teste da abertura não conseguiu medir o degrau atual: volta ao último que ele viu caber.
   * Devolve se mudou.
   */
  retreat(): boolean {
    const target = this.proven ?? this.safe;
    if (target === undefined || this.position === target) return false;
    this.position = target;
    this.pending = undefined;
    return true;
  }

  /** Pula para o começo do nível de cima, para o teste da abertura não ir degrau por degrau. */
  leap(matters: Matters): boolean {
    for (let next = this.position - 1; next >= this.highest; next--) {
      if (LADDER[next - 1]?.quality === LADDER[next].quality) continue;
      if (!this.changes(next, matters)) continue;
      this.position = next;
      return true;
    }
    return false;
  }

  /**
   * Acabou o teste da abertura, e o degrau está escolhido. Durante o show ele não sobe mais: cada
   * troca refaz os materiais, e em aparelho fraco a subida virava gargalo e descia de novo.
   */
  settle(): void {
    this.proven = undefined;
    this.safe = undefined;
    this.pending = undefined;
    this.settled = true;
  }
}
