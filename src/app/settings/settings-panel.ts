import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  ButtonComponent,
  CardComponent,
  FormFieldComponent,
  SegmentedComponent,
  SegmentedItemComponent,
  SliderComponent,
  SwitchComponent,
} from '@shyland-dev/ui';
import { VideoExport } from '../video/video-export';
import { DEFINITIONS, EFFECTS, Effect, QUALITIES, Quality } from './graphics';
import { LIMITS, Level, Settings } from './settings';

const QUALITY_NAMES: Record<Quality, string> = {
  minimal: 'desenho 2D',
  low: 'baixo',
  medium: 'médio',
  high: 'alto',
  ultra: 'ultra',
};
const EFFECT_NAMES: Record<Effect, string> = {
  lights: 'Holofotes',
  shadows: 'Sombras',
  bloom: 'Brilho (bloom)',
  reflections: 'Reflexos',
  textures: 'Texturas realistas',
  cinema: 'Efeitos de cinema',
};
const READ_EVERY_MILLISECONDS = 500;

/** Quadros desenhados desde o começo e tamanho da imagem. */
export interface Reading {
  frames: number;
  width: number;
  height: number;
}

const LEVELS: { key: Level; label: string }[] = [
  { key: 'volume', label: 'Volume' },
  { key: 'speed', label: 'Velocidade' },
  { key: 'density', label: 'Densidade de elementos' },
];

@Component({
  imports: [
    ButtonComponent,
    CardComponent,
    FormFieldComponent,
    SegmentedComponent,
    SegmentedItemComponent,
    SliderComponent,
    SwitchComponent,
    VideoExport,
  ],
  selector: 'sf-settings-panel',
  styleUrl: './settings-panel.scss',
  templateUrl: './settings-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'dialog', 'aria-label': 'Ajustes', '(keydown.escape)': 'closed.emit()' },
})
export class SettingsPanel {
  readonly closed = output();
  readonly reading = input.required<() => Reading | undefined>();
  /** Só é medido com os ajustes abertos. */
  protected readonly performance = signal('Medindo…');
  protected readonly settings = inject(Settings);
  protected readonly quality = computed(() => this.settings.choices().quality ?? 'auto');
  protected readonly qualityLabel = computed(() =>
    this.quality() === 'auto'
      ? `Gráficos: automático (${QUALITY_NAMES[this.settings.current().quality]})`
      : 'Gráficos',
  );
  protected readonly definition = computed(() => this.settings.current().definition);
  protected readonly definitionLabel = computed(() =>
    this.definition() === 'auto'
      ? `Definição: automática (${this.settings.current().scale < 1 ? 'reduzida' : 'alta'})`
      : 'Definição',
  );
  protected readonly levels = computed(() => {
    const [choices, current] = [this.settings.choices(), this.settings.current()];
    return LEVELS.map(({ key, label }) => ({
      key,
      label: choices[key] === undefined ? `${label}: automático` : label,
      min: LIMITS[key].min * 100,
      max: LIMITS[key].max * 100,
      value: Math.round(current[key] * 100),
    }));
  });

  protected readonly effects = computed(() => {
    const [chosen, active] = [this.settings.choices().effects ?? {}, this.settings.effects()];
    return EFFECTS.map((key) => ({
      key,
      label: chosen[key] === undefined ? `${EFFECT_NAMES[key]}: automático` : EFFECT_NAMES[key],
      on: active[key],
      // A parede que reflete só existe onde há luz.
      disabled: key === 'reflections' && !active.lights,
    }));
  });

  protected readonly percent = (value: number): string => `${value}%`;

  constructor() {
    let last: { at: number; frames: number } | undefined;
    const timer = setInterval(() => {
      const reading = this.reading()();
      if (!reading) return;
      const { frames, width, height } = reading;
      const at = performance.now();
      if (last) {
        const rate = Math.round(((frames - last.frames) * 1000) / (at - last.at));
        this.performance.set(`${rate} FPS · ${width} × ${height}`);
      }
      last = { at, frames };
    }, READ_EVERY_MILLISECONDS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected setDefinition(value: string | undefined): void {
    const definition = DEFINITIONS.find((name) => name === value);
    if (definition && definition !== 'auto') this.settings.choose({ definition });
    else this.settings.automate('definition');
  }

  protected setQuality(value: string | undefined): void {
    const quality = QUALITIES.find((name) => name === value);
    if (quality) this.settings.choose({ quality });
    else this.settings.automate('quality');
  }

  protected setEffect(effect: Effect, on: boolean): void {
    if (on !== this.settings.effects()[effect]) this.settings.chooseEffect(effect, on);
  }

  protected setLevel(key: Level, percent: number): void {
    // O controle também avisa quando o valor muda sozinho, no automático.
    if (percent === Math.round(this.settings.current()[key] * 100)) return;
    this.settings.choose({ [key]: percent / 100 });
  }
}
