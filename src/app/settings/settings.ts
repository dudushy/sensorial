import { Service, computed, effect, signal } from '@angular/core';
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
  firstGuess,
  optionsOf,
  readDevice,
  renderingOf,
} from './graphics';
import { MusicStyle, STYLE_KEYS } from '../music/styles';
import { Autopilot, BEST_CARTOON, Rung } from './autopilot';

/** Nome antigo do site, para não perder os ajustes de quem já usava. */
const STORAGE_KEY = 'sensorial-fruits-settings';

export const LIMITS = {
  volume: { min: 0, max: 1 },
  speed: { min: 0.5, max: 1.25 },
  density: { min: 0.25, max: 2 },
  objects: { min: 0, max: 2 },
} as const;
export type Level = keyof typeof LIMITS;

/** Só o que a pessoa mudou; o que falta fica no automático. */
export type Choices = Partial<Omit<Preset, 'scale'>> & {
  /** Estilos de música; sem isto, a mistura animada. */
  music?: MusicStyle[];
};

const MIXED: readonly MusicStyle[] = [];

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

/** Ajustes do show: automáticos pelo aparelho, a menos que a pessoa escolha. */
@Service()
export class Settings {
  private readonly device = readDevice();
  private readonly autopilot = Autopilot.startingAt(firstGuess(this.device));
  private readonly rung = signal<Rung>(this.autopilot.rung);
  readonly choices = signal<Choices>(parseChoices(this.read()));
  readonly current = computed<Preset>(() => this.mixed(this.rung()));
  /** O que está valendo de verdade, com o nível, o automático e as escolhas somados. */
  readonly options = computed(() => optionsOf(this.current().quality, this.current().effects));
  readonly styles = computed(() => this.choices().music ?? MIXED);
  readonly allAutomatic = computed(() => !Object.keys(this.choices()).length);

  constructor() {
    effect(() => {
      const text = JSON.stringify(this.choices());
      try {
        localStorage.setItem(STORAGE_KEY, text);
      } catch {
        // Navegação privada ou sem espaço: os ajustes valem só para esta visita.
      }
    });
  }

  choose(choices: Choices): void {
    this.choices.update((current) => ({ ...current, ...choices }));
  }

  /** Muda um ajuste dos gráficos; sem valor, ele volta para o automático. */
  adjust<Key extends Option>(option: Key, value?: Options[Key]): void {
    this.choices.update(({ effects, ...others }) => {
      const next: Effects = { ...effects };
      if (value === undefined) delete next[option];
      else next[option] = value;
      return Object.keys(next).length ? { ...others, effects: next } : others;
    });
  }

  /** Põe ou tira um estilo de música. Sem nenhum, volta para a mistura automática. */
  toggleStyle(style: MusicStyle): void {
    const chosen = this.styles();
    const music = STYLE_KEYS.filter((key) => (key === style) !== chosen.includes(key));
    if (music.length) this.choose({ music });
    else this.automate('music');
  }

  /** Volta um ajuste, ou todos, para o automático. */
  automate(...keys: (keyof Choices)[]): void {
    this.choices.update((current) => {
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
    return this.autopilot.lower(milliseconds, this.matters) && this.climbed();
  }

  /** O aparelho está com folga: o automático recupera alguma coisa, se ainda puder. */
  raise(): boolean {
    return this.autopilot.raise(this.matters) && this.climbed();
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
    return {
      ...comfortOf(this.device),
      definition: 'auto',
      ...rung,
      objects: rung.density,
      ...choices,
      effects: { ...this.tuned(rung, choices.quality), ...choices.effects },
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
    return true;
  }

  private read(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }
}
