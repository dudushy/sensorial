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
  AccordionComponent,
  AccordionItemComponent,
  ButtonComponent,
  CardComponent,
  FormFieldComponent,
  SegmentedComponent,
  SegmentedItemComponent,
  SliderComponent,
} from '@shyland-dev/ui';
import { MUSIC_STYLES, MusicStyle, STYLE_KEYS } from '../music/styles';
import { VideoExport } from '../video/video-export';
import {
  DEFINITIONS,
  OPTIONS,
  Option,
  Options,
  QUALITIES,
  Quality,
  applies,
  graphicsOf,
  valuesOf,
} from './graphics';
import { LIMITS, Level, MODES, Settings } from './settings';

const QUALITY_NAMES: Record<Quality, string> = {
  minimal: 'desenho 2D',
  low: 'baixo',
  medium: 'médio',
  high: 'alto',
  ultra: 'ultra',
};
const OPTION_NAMES: Record<Option, string> = {
  lights: 'Holofotes',
  shadows: 'Sombras',
  occlusion: 'Oclusão de ambiente',
  reflections: 'Reflexos',
  bloom: 'Brilho (bloom)',
  flares: 'Clarão na lente',
  fog: 'Neblina e poeira',
  rays: 'Raios de luz',
  detail: 'Detalhe das formas',
  textures: 'Texturas realistas',
  clearcoat: 'Verniz',
  outline: 'Contorno',
  fluidity: 'Fluidez da animação',
  smoothing: 'Bordas lisas',
  lens: 'Lente de cinema',
  grain: 'Grão de filme',
  floor: 'Chão do palco',
};
const VALUE_NAMES: Record<Options[Option], string> = {
  off: 'Não',
  on: 'Sim',
  low: 'Leve',
  medium: 'Médio',
  high: 'Alto',
  ultra: 'Ultra',
};
const nameOf = (value: string): string => VALUE_NAMES[value as Options[Option]];
const SECTIONS: { label: string; options: Option[] }[] = [
  {
    label: 'Luz e palco',
    options: [
      'lights',
      'floor',
      'shadows',
      'occlusion',
      'reflections',
      'bloom',
      'flares',
      'fog',
      'rays',
    ],
  },
  {
    label: 'Personagens e materiais',
    options: ['detail', 'textures', 'clearcoat', 'outline', 'fluidity'],
  },
  { label: 'Imagem e lente', options: ['smoothing', 'lens', 'grain'] },
];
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
  { key: 'density', label: 'Quantidade de personagens' },
  { key: 'objects', label: 'Quantidade de objetos' },
];

@Component({
  imports: [
    AccordionComponent,
    AccordionItemComponent,
    ButtonComponent,
    CardComponent,
    FormFieldComponent,
    SegmentedComponent,
    SegmentedItemComponent,
    SliderComponent,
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
  /** Nome do gênero que está tocando. */
  readonly playing = input.required<() => string>();
  protected readonly song = signal('');
  protected readonly about = computed(() =>
    this.settings.mode() === 'baby'
      ? 'Fundo preto, só os bichinhos e música calma. Abaixo, dá para somar o que quiser.'
      : 'Luzes, palco, objetos em volta e música animada.',
  );
  protected readonly musicLabel = computed(() => {
    if (this.settings.choices().music) return 'Música';
    const kind = this.settings.mode() === 'baby' ? 'calmas' : 'animadas e variadas';
    return `Música: automática (${kind})`;
  });
  protected readonly styles = computed(() => {
    const chosen = this.settings.choices().music ?? [];
    return STYLE_KEYS.map((key) => ({
      key,
      name: MUSIC_STYLES[key],
      chosen: chosen.includes(key),
    }));
  });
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
    const choices = this.settings.choices(),
      current = this.settings.current();
    return LEVELS.map(({ key, label }) => ({
      key,
      label: choices[key] === undefined ? `${label}: automático` : label,
      min: LIMITS[key].min * 100,
      max: LIMITS[key].max * 100,
      value: Math.round(current[key] * 100),
    }));
  });

  /** Só os ajustes que fazem diferença no nível atual. */
  protected readonly sections = computed(() => {
    const { quality } = this.settings.current();
    const chosen = this.settings.choices().effects ?? {},
      active = this.settings.options();
    const graphics = graphicsOf(quality, active);
    return SECTIONS.map(({ label, options }) => ({
      label,
      options: options
        .filter((key) => applies(key, quality))
        .map((key) => {
          const values = valuesOf(key, graphics);
          // Um nível que aqui não existe conta como ligado.
          const shown = (value: string) => (values.includes(value) ? value : 'on');
          const name = OPTION_NAMES[key];
          const automatic = nameOf(shown(active[key])).toLowerCase();
          const choice = chosen[key];
          return {
            key,
            name,
            label: choice === undefined ? `${name}: automático (${automatic})` : name,
            value: choice === undefined ? 'auto' : shown(choice),
            values: values.map((value) => ({ value, label: nameOf(value) })),
          };
        }),
    }));
  });

  protected readonly percent = (value: number): string => `${value}%`;

  constructor() {
    let last: { at: number; frames: number } | undefined;
    const timer = setInterval(() => {
      this.song.set(this.playing()());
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

  protected setMode(value: string | undefined): void {
    const mode = MODES.find((name) => name === value);
    if (mode) this.settings.mode.set(mode);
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

  protected setOption(option: Option, wanted: string | undefined): void {
    // "Sim", numa opção que tem níveis, é o nível médio.
    const level = option === 'smoothing' && wanted === 'on' ? 'medium' : wanted;
    this.settings.adjust(
      option,
      OPTIONS[option].find((value) => value === level),
    );
  }

  protected toggleStyle(style: MusicStyle): void {
    this.settings.toggleStyle(style);
  }

  protected setLevel(key: Level, percent: number): void {
    // O controle também avisa quando o valor muda sozinho, no automático.
    if (percent === Math.round(this.settings.current()[key] * 100)) return;
    this.settings.choose({ [key]: percent / 100 });
  }
}
