import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import {
  ButtonComponent,
  CardComponent,
  FormFieldComponent,
  SegmentedComponent,
  SegmentedItemComponent,
  SliderComponent,
} from '@shyland-dev/ui';
import { QUALITIES, Quality } from './graphics';
import { LIMITS, Level, Settings } from './settings';

const QUALITY_NAMES: Record<Quality, string> = {
  minimal: 'mínimo',
  low: 'baixo',
  medium: 'médio',
  high: 'alto',
  ultra: 'ultra',
};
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
  ],
  selector: 'sf-settings-panel',
  styleUrl: './settings-panel.scss',
  templateUrl: './settings-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'dialog', 'aria-label': 'Ajustes', '(keydown.escape)': 'closed.emit()' },
})
export class SettingsPanel {
  readonly closed = output();
  protected readonly settings = inject(Settings);
  protected readonly quality = computed(() => this.settings.choices().quality ?? 'auto');
  protected readonly qualityLabel = computed(() =>
    this.quality() === 'auto'
      ? `Gráficos: automático (${QUALITY_NAMES[this.settings.current().quality]})`
      : 'Gráficos',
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

  protected readonly percent = (value: number): string => `${value}%`;

  protected setQuality(value: string | undefined): void {
    const quality = QUALITIES.find((name) => name === value);
    if (quality) this.settings.choose({ quality });
    else this.settings.automate('quality');
  }

  protected setLevel(key: Level, percent: number): void {
    // O controle também avisa quando o valor muda sozinho, no automático.
    if (percent === Math.round(this.settings.current()[key] * 100)) return;
    this.settings.choose({ [key]: percent / 100 });
  }
}
