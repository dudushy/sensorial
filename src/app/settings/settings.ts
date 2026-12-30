import { Service, computed, effect, signal } from '@angular/core';
import {
  DEFINITIONS,
  Definition,
  Preset,
  QUALITIES,
  Quality,
  comfortOf,
  firstGuess,
  readDevice,
} from './graphics';
import { Autopilot, Rung } from './autopilot';

/** Nome antigo do site, para não perder os ajustes de quem já usava. */
const STORAGE_KEY = 'sensorial-fruits-settings';

export const LIMITS = {
  volume: { min: 0, max: 1 },
  speed: { min: 0.5, max: 1.25 },
  density: { min: 0.25, max: 2 },
} as const;
export type Level = keyof typeof LIMITS;

/** Só o que a pessoa mudou; o que falta fica no automático. */
export type Choices = Partial<Omit<Preset, 'scale'>>;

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
  private readonly automatic = computed<Preset>(() => ({
    ...comfortOf(this.device),
    ...this.rung(),
    definition: 'auto',
  }));
  readonly choices = signal<Choices>(parseChoices(this.read()));
  readonly current = computed<Preset>(() => ({ ...this.automatic(), ...this.choices() }));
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
    const { quality, density, scale } = { ...rung, ...this.choices() };
    const now = this.current();
    return (
      quality !== now.quality ||
      density !== now.density ||
      (scale !== now.scale && now.definition === 'auto')
    );
  };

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
