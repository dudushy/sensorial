import { Service, computed, effect, signal, untracked } from '@angular/core';
import {
  DEFINITIONS,
  Definition,
  Effects,
  OPTIONS,
  OPTION_KEYS,
  Option,
  Options,
  Preset,
  QUALITIES,
  Quality,
  comfortOf,
  TIGHT_CEILING,
  firstGuess,
  isTight,
  optionsOf,
  readDevice,
  renderingOf,
} from './graphics';
import { MusicStyle, STYLE_KEYS } from '../music/styles';
import { Autopilot, BEST_CARTOON, Rung } from './autopilot';
import {
  GUARD_BEAT,
  GUARD_KEYS,
  GUARD_MILLISECONDS,
  Recovery,
  TIGHT_GUARD_KEYS,
  above,
  capped,
  markOf,
  recoveryOf,
  tightRecoveryOf,
} from './guard';

/** O do show tem o nome antigo do site, para não perder os ajustes de quem já usava. */
const STORAGE_KEYS = {
  baby: 'sensorial-baby-settings',
  show: 'sensorial-fruits-settings',
} as const;
const MODE_KEY = 'sensorial-mode';

export const LIMITS = {
  volume: { min: 0, max: 1 },
  speed: { min: 0.5, max: 1.25 },
  density: { min: 0.25, max: 2 },
  objects: { min: 0, max: 2 },
} as const;
export type Level = keyof typeof LIMITS;

/**
 * Bebê: fundo preto e só os personagens, poucos e devagar, com música calma. Show: luzes, palco,
 * objetos e música animada. Cada modo guarda os próprios ajustes, então dá para somar ao do bebê
 * só o que quiser.
 */
export const MODES = ['baby', 'show'] as const;
export type Mode = (typeof MODES)[number];

/** Só o que a pessoa mudou; o que falta fica no automático. */
export type Choices = Partial<Omit<Preset, 'scale'>> & {
  /** Estilos de música; sem isto, a mistura animada. */
  music?: MusicStyle[];
};

const MIXED: readonly MusicStyle[] = [];
const SOOTHING: readonly MusicStyle[] = ['calm'];

/** O padrão do modo bebê. A pessoa pode mudar cada item. */
export const BABY = {
  density: 0.5,
  objects: 0,
  /** Em relação ao que o aparelho pede. */
  volume: 0.6,
  speed: 0.8,
  effects: {
    lights: 'off',
    shadows: 'off',
    reflections: 'off',
    bloom: 'off',
    flares: 'off',
    fog: 'off',
    rays: 'off',
    lens: 'off',
    grain: 'off',
    floor: 'off',
  },
} as const satisfies Partial<Preset>;

/** O que um vídeo repete do que está na tela. */
export type Scenery = Pick<Preset, 'density' | 'objects' | 'speed' | 'effects'>;

export const parseMode = (text: string | null): Mode => (text === 'show' ? 'show' : 'baby');

/** Lê as escolhas guardadas, ignorando o que não for válido. */
export function parseChoices(text: string | null): Choices {
  let saved: Record<string, unknown>;
  try {
    saved = Object(JSON.parse(text ?? '{}')) as Record<string, unknown>;
  } catch {
    return {};
  }
  const choices: Choices = {};
  if (QUALITIES.includes(saved['quality'] as Quality)) {
    choices.quality = saved['quality'] as Quality;
  }
  if (DEFINITIONS.includes(saved['definition'] as Definition)) {
    choices.definition = saved['definition'] as Definition;
  }
  const effects: Effects = {};
  for (const option of OPTION_KEYS) {
    const value = (Object(saved['effects']) as Effects)[option];
    if ((OPTIONS[option] as readonly unknown[]).includes(value)) {
      Object.assign(effects, { [option]: value });
    }
  }
  if (Object.keys(effects).length) choices.effects = effects;
  const { music } = saved;
  if (Array.isArray(music)) {
    const styles = STYLE_KEYS.filter((style) => music.includes(style));
    if (styles.length) choices.music = styles;
  }
  for (const level of Object.keys(LIMITS) as Level[]) {
    const value = saved[level];
    const { min, max } = LIMITS[level];
    if (typeof value === 'number' && value >= min && value <= max) choices[level] = value;
  }
  return choices;
}

/** Se um degrau do automático desenha do jeito que a pessoa escolheu: em 3D ou em 2D. */
export const sameDrawing = (chosen: Quality | undefined, quality: Quality): boolean =>
  !chosen || (chosen === 'minimal') === (quality === 'minimal');

/**
 * A nitidez de um degrau para o nível que a pessoa escolheu. A de um degrau do outro tipo de
 * desenho foi pensada para ele: o 2D escolhido à mão fica inteiro enquanto o automático está
 * nos degraus em 3D, e o 3D escolhido à mão continua na menor nitidez dele depois que o
 * automático passa para os degraus em 2D, em vez de voltar a subir. O mesmo vale para os degraus
 * do 3D leve, que recomeçam na resolução cheia porque pintam cada pixel por muito menos: em
 * outro nível 3D, essa volta só pesaria mais.
 */
export const scaleFor = (
  softestSolid: number,
  { quality, scale }: Rung,
  chosen?: Quality,
): number => {
  if (!chosen || chosen === quality) return scale;
  if (chosen === 'minimal') return quality === 'minimal' ? scale : 1;
  if (quality === 'minimal') return Math.min(scale, softestSolid);
  // O 3D leve escolhido à mão só perde nitidez nos degraus dele, para não a ganhar de volta.
  if (chosen === 'light') return 1;
  return quality === 'light' ? Math.min(scale, softestSolid) : scale;
};

/** Gigabytes de memória até onde o automático não troca o 3D pelo 2D, que gasta mais memória. */
const SCARCE_MEMORY = 1;

const MEASURING =
  typeof location !== 'undefined' && /[?&](benchmark|diagnostico|medir)\b/.test(location.search);

/** Ajustes do show: automáticos pelo aparelho, a menos que a pessoa escolha. */
@Service()
export class Settings {
  private readonly device = readDevice();
  /** TV de pouca memória: a abertura não testa os níveis pesados, e o 2D não é último recurso. */
  private readonly tight = isTight(this.device);
  /** O aparelho é uma TV. */
  readonly tv = this.device.tv;
  private readonly keys = this.tight ? TIGHT_GUARD_KEYS : GUARD_KEYS;
  // O benchmark e o roteiro de medição medem o aparelho como ele é, sem teto de fechamento.
  private readonly recovery: Recovery = MEASURING
    ? {}
    : (this.tight ? tightRecoveryOf : recoveryOf)(
        this.read(this.keys.watch),
        this.read(this.keys.ceiling),
        Date.now(),
      );
  /** O nível que estava na tela quando o navegador fechou, na última visita. */
  readonly crashed = this.recovery.crashed;
  /** O nível mais pesado que o automático usa neste aparelho, depois de um fechamento. */
  readonly ceiling = signal(this.recovery.ceiling);
  /** Nem o 3D leve coube na memória: o automático abre no pixelado. */
  readonly sparing = !!this.recovery.sparing;
  /**
   * Quantos ajudantes podem montar os personagens fora da página. Cada um carrega o próprio
   * código e ocupa uns 30 MB, que fazem falta em TV de pouca memória.
   */
  readonly helpers = this.sparing ? 0 : this.tight ? 1 : 2;
  private watching = false;
  /** O show já carregou: só daí em diante o tempo no ar conta. */
  private shown = false;
  /** A anotação guardada é desta aba. */
  private marked = false;
  private watchTimer?: ReturnType<typeof setTimeout>;
  private beat?: ReturnType<typeof setInterval>;
  private readonly autopilot = this.pilot();
  private readonly rung = signal<Rung>(this.autopilot.rung);
  readonly mode = signal<Mode>(parseMode(this.read(MODE_KEY)));
  private readonly saved = signal<Record<Mode, Choices>>({
    baby: this.within(parseChoices(this.read(STORAGE_KEYS.baby))),
    show: this.within(parseChoices(this.read(STORAGE_KEYS.show))),
  });
  /** As do modo atual. */
  readonly choices = computed<Choices>(() => this.saved()[this.mode()]);
  readonly current = computed<Preset>(() => this.mixed(this.rung()));
  /** O que está valendo de verdade, com o nível, o automático e as escolhas somados. */
  readonly options = computed(() => optionsOf(this.current().quality, this.current().effects));
  readonly styles = computed(
    () => this.choices().music ?? (this.mode() === 'baby' ? SOOTHING : MIXED),
  );
  /** Só no modo bebê; o vídeo do show tem o pacote dele. */
  readonly scenery = computed<Scenery | undefined>(() => {
    if (this.mode() === 'show') return undefined;
    const { density, objects, speed } = this.current();
    // Sem as economias do automático: a gravação não tem pressa.
    return { density, objects, speed, effects: { ...BABY.effects, ...this.choices().effects } };
  });
  readonly allAutomatic = computed(() => !Object.keys(this.choices()).length);

  constructor() {
    if (this.crashed) {
      try {
        // Guardado como 2D, que é o degrau abaixo do 3D leve: quem lê troca pelo pixelado.
        const ceiling = this.sparing ? 'minimal' : this.recovery.ceiling!;
        localStorage.setItem(this.keys.ceiling, ceiling);
        localStorage.removeItem(this.keys.watch);
      } catch {
        // Sem armazenamento, o teto vale só para esta visita.
      }
    }
    // Voltar ao automático ou trocar de modo também muda o nível na tela.
    effect(() => {
      void this.current().quality;
      untracked(() => this.arm());
    });
    effect(() => {
      const mode = this.mode(),
        saved = this.saved();
      try {
        localStorage.setItem(MODE_KEY, mode);
        for (const key of MODES) {
          localStorage.setItem(STORAGE_KEYS[key], JSON.stringify(saved[key]));
        }
      } catch {
        // Navegação privada ou sem espaço: os ajustes valem só para esta visita.
      }
    });
  }

  /** O automático, com o começo e o teto que este aparelho permite. */
  private pilot(): Autopilot {
    const guess = firstGuess(this.device);
    const { ceiling } = this.recovery;
    if (!this.tight) return Autopilot.startingAt(capped(guess, ceiling), ceiling);
    // Sem placa de vídeo não há 3D, nem pixelado: fica no 2D, sem testar o 3D que já fechou.
    if (this.sparing) {
      return guess === 'minimal' ? Autopilot.startingAt(guess, guess) : Autopilot.sparing();
    }
    // Começa pelo que menos gasta, e só sobe até onde a memória deixa.
    return Autopilot.startingAt(capped(guess, 'light'), capped(TIGHT_CEILING, ceiling));
  }

  private change(update: (current: Choices) => Choices): void {
    const mode = this.mode();
    this.saved.update((saved) => ({ ...saved, [mode]: update(saved[mode]) }));
  }

  choose(choices: Choices): void {
    // Quem escolhe um nível acima do teto sabe o que quer: o teto sai, e volta se fechar de novo.
    if (choices.quality && above(choices.quality, this.ceiling())) {
      this.ceiling.set(undefined);
      this.autopilot.unbind(this.tight ? TIGHT_CEILING : undefined);
      try {
        localStorage.removeItem(this.keys.ceiling);
      } catch {
        // Sem armazenamento não havia teto guardado.
      }
    }
    this.change((current) => ({ ...current, ...choices }));
    this.arm();
  }

  /**
   * Começa a vigiar: anota o nível que vai para a tela, para a visita seguinte saber se o
   * navegador fechou com ele. Chamar ao carregar o show e quando a página volta a aparecer.
   */
  watch(): void {
    if (MEASURING) return;
    this.watching = true;
    this.arm();
  }

  /** O show carregou e está na tela: o tempo no ar começa a contar daqui. */
  onScreen(): void {
    this.shown = true;
    this.arm();
  }

  /** A página voltou a aparecer: o nível na tela volta a ser vigiado, se a vigia já começou. */
  wake(): void {
    this.arm();
  }

  /** O show ficou no ar, ou a página saiu de vista: o nível atual não é mais suspeito. */
  rest(): void {
    clearTimeout(this.watchTimer);
    clearInterval(this.beat);
    // A anotação de outra aba não é desta para apagar.
    if (!this.marked) return;
    this.marked = false;
    try {
      localStorage.removeItem(this.keys.watch);
    } catch {
      // Sem armazenamento não há o que apagar.
    }
  }

  private arm(): void {
    // Com a página escondida, fechar o navegador não é culpa dos gráficos.
    if (!this.watching || document.hidden) return;
    clearTimeout(this.watchTimer);
    clearInterval(this.beat);
    const mark = () => {
      try {
        localStorage.setItem(this.keys.watch, markOf(this.current().quality, Date.now()));
        this.marked = true;
      } catch {
        // Sem armazenamento não há vigia.
      }
    };
    mark();
    this.beat = setInterval(mark, GUARD_BEAT.every);
    // Enquanto carrega, a anotação fica: carregar não é tempo no ar.
    if (this.shown) this.watchTimer = setTimeout(() => this.rest(), GUARD_MILLISECONDS);
  }

  /** Tira das escolhas guardadas o nível que passa do teto: foi ele, ou um acima, que fechou. */
  private within(choices: Choices): Choices {
    // Fechou até no 3D leve: nenhum nível escolhido à mão cabe, nem o 2D. Só na visita logo depois do
    // fechamento: o que a pessoa escolher daí em diante fica, até fechar de novo.
    const failed = this.sparing && !!this.crashed;
    const fits = !failed && !above(choices.quality ?? 'minimal', this.recovery.ceiling);
    if (!choices.quality || fits) return choices;
    const { quality: _, ...others } = choices;
    return others;
  }

  /** Muda um ajuste dos gráficos; sem valor, ele volta para o automático. */
  adjust<Key extends Option>(option: Key, value?: Options[Key]): void {
    this.change(({ effects, ...others }) => {
      const next: Effects = { ...effects };
      if (value === undefined) delete next[option];
      else next[option] = value;
      return Object.keys(next).length ? { ...others, effects: next } : others;
    });
  }

  /** Põe ou tira um estilo de música. Sem nenhum, volta para a mistura automática. */
  toggleStyle(style: MusicStyle): void {
    const chosen = this.choices().music ?? MIXED;
    const music = STYLE_KEYS.filter((key) => (key === style) !== chosen.includes(key));
    if (music.length) this.choose({ music });
    else this.automate('music');
  }

  /** Volta um ajuste, ou todos, para o automático. */
  automate(...keys: (keyof Choices)[]): void {
    this.change((current) => {
      const next = { ...current };
      for (const key of keys.length ? keys : (Object.keys(next) as (keyof Choices)[])) {
        delete next[key];
      }
      return next;
    });
  }

  /**
   * O aparelho não deu conta, com este tempo por quadro: o automático cede alguma coisa.
   * Devolve se mudou; o que a pessoa escolheu continua como está.
   */
  lower(milliseconds: number): boolean {
    // Quem escolheu o 2D à mão já está nele: aí o automático pode deixá-lo mais leve.
    const solidOnly =
      (this.tight || (this.device.memory ?? Infinity) <= SCARCE_MEMORY) &&
      this.choices().quality !== 'minimal';
    return this.autopilot.lower(milliseconds, this.matters, solidOnly) && this.climbed();
  }

  /** O show andou sem atraso com os ajustes atuais. */
  steady(): void {
    this.autopilot.steady();
  }

  /** O teste da abertura viu que os ajustes atuais cabem. */
  approve(): void {
    this.autopilot.approve();
  }

  /** Os ajustes atuais já foram aprovados pelo teste? */
  get approved(): boolean {
    return this.autopilot.approved;
  }

  /** O teste não mediu os ajustes atuais: volta aos últimos aprovados. */
  retreat(): boolean {
    return this.autopilot.retreat() && this.climbed();
  }

  /** Sobe um nível inteiro, para o teste da abertura. */
  leap(): boolean {
    return this.autopilot.leap(this.matters) && this.climbed();
  }

  /** Fim do teste da abertura, com o tempo por quadro que ele mediu. */
  settle(milliseconds: number): void {
    this.autopilot.settle();
    // Para entender, pelo console, por que o automático escolheu isto.
    const { gpu, power } = this.device;
    console.info(
      `Automático: ${JSON.stringify(this.rung())}, ${milliseconds.toFixed(1)} ms por quadro, ` +
        `placa "${gpu}", força ${Math.round(power ?? 0)}`,
    );
  }

  private readonly matters = (rung: Rung): boolean => {
    const visible = ({ quality, definition, scale, density, objects, effects }: Preset) =>
      JSON.stringify([density, objects, renderingOf(quality, definition, scale, effects)]);
    return visible(this.mixed(rung)) !== visible(this.current());
  };

  /** As escolhas da pessoa por cima do que o automático decidiu. */
  private mixed(rung: Rung): Preset {
    const { music: _, ...choices } = this.choices();
    const { volume, speed } = comfortOf(this.device);
    const baby = this.mode() === 'baby';
    return {
      volume: volume * (baby ? BABY.volume : 1),
      speed: Math.min(speed, baby ? BABY.speed : 1),
      definition: 'auto',
      ...rung,
      scale: scaleFor(this.autopilot.softestSolid, rung, choices.quality),
      objects: rung.density,
      ...(baby && { density: BABY.density, objects: BABY.objects }),
      ...choices,
      effects: {
        ...this.tuned(rung, choices.quality),
        ...(baby && BABY.effects),
        ...choices.effects,
      },
    };
  }

  /** O que o automático muda no nível. Quem escolhe um nível 3D o recebe inteiro. */
  private tuned(rung: Rung, chosen?: Quality): Effects | undefined {
    if (!chosen || (chosen === 'minimal' && rung.quality === chosen)) return rung.effects;
    // Aparelho que aguenta 3D desenha o 2D com todas as poses.
    return chosen === 'minimal' ? BEST_CARTOON : undefined;
  }

  private climbed(): true {
    this.rung.set(this.autopilot.rung);
    this.arm();
    return true;
  }

  private read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
}
