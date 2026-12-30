import { Service, computed, effect, signal } from '@angular/core';
import {
  AutomaticQuality,
  DEFINITIONS,
  Definition,
  Preset,
  QUALITIES,
  Quality,
  readDevice,
  recommend,
} from './graphics';

/** Nome antigo do site, para não perder os ajustes de quem já usava. */
const STORAGE_KEY = 'sensorial-fruits-settings';

export const LIMITS = {
  volume: { min: 0, max: 1 },
  speed: { min: 0.5, max: 1.25 },
  density: { min: 0.25, max: 2 },
} as const;
export type Level = keyof typeof LIMITS;

/** Só o que a pessoa mudou; o que falta fica no automático. */
export type Choices = Partial<Preset>;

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
  private readonly automaticQuality = new AutomaticQuality(this.device);
  private readonly automatic = signal<Preset>(recommend(this.device));
  readonly choices = signal<Choices>(parseChoices(this.read()));
  readonly current = computed<Preset>(() => ({ ...this.automatic(), ...this.choices() }));
  readonly allAutomatic = computed(() => !Object.keys(this.choices()).length);

  constructor() {
    // Para entender, pelo console, por que o automático escolheu um nível.
    console.info('Gráficos automáticos:', this.automatic().quality, this.device);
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
  automate(...keys: (keyof Preset)[]): void {
    this.choices.update((current) => {
      const next = { ...current };
      for (const key of keys.length ? keys : (Object.keys(next) as (keyof Preset)[])) {
        delete next[key];
      }
      return next;
    });
  }

  /**
   * O aparelho não deu conta: o automático desce um nível. Devolve se desceu; a escolha
   * da pessoa não muda.
   */
  lowerAutomaticQuality(): boolean {
    return !this.choices().quality && this.automaticQuality.lower() && this.applyAutomatic();
  }

  /** O aparelho está com folga: o automático sobe um nível, se ainda puder. */
  raiseAutomaticQuality(): boolean {
    return !this.choices().quality && this.automaticQuality.raise() && this.applyAutomatic();
  }

  private applyAutomatic(): true {
    this.automatic.set(recommend(this.device, this.automaticQuality.quality));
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
