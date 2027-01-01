import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  AccordionComponent,
  AccordionItemComponent,
  ButtonComponent,
  DrawerComponent,
  FormFieldComponent,
  SHY_OVERLAY_DATA,
  SegmentedComponent,
  SegmentedItemComponent,
  ShyOverlayRef,
  SliderComponent,
  TabComponent,
  TabsComponent,
} from '@shyland-dev/ui';
import { MUSIC_STYLES, MusicStyle, STYLE_KEYS } from '../music/styles';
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
  light: '3D leve',
  low: 'baixo',
  medium: 'médio',
  high: 'alto',
  ultra: 'ultra',
};
const OPTION_NAMES: Record<Option, string> = {
  lights: 'Holofotes',
  shadows: 'Sombras',
  occlusion: 'Sombras de contato',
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
  pixels: 'Pixelado',
};
const VALUE_NAMES: Record<Options[Option], string> = {
  off: 'Não',
  on: 'Sim',
  low: 'Leve',
  medium: 'Médio',
  high: 'Alto',
  ultra: 'Ultra',
  rough: 'Serrilhado',
};
/** No pixelado, "sim" não diz qual dos dois: o ligado é o de bordas suaves. */
const nameOf = (value: string, key?: Option): string =>
  key === 'pixels' && value === 'on' ? 'Suave' : VALUE_NAMES[value as Options[Option]];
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
  { label: 'Imagem e lente', options: ['pixels', 'smoothing', 'lens', 'grain'] },
];
/**
 * O que não muda nada em blocos: as bordas são as do próprio ajuste, e o que pede a cena em HDR
 * (brilho, raios, lente e grão) fica de fora.
 */
const BLOCKLESS: readonly Option[] = ['smoothing', 'bloom', 'rays', 'lens', 'grain'];
const READ_EVERY_MILLISECONDS = 500;

/** Quadros desenhados desde o começo e tamanho da imagem. */
export interface Reading {
  frames: number;
  width: number;
  height: number;
}

/** O que o painel lê do show enquanto está aberto. */
export interface PanelData {
  reading: () => Reading | undefined;
  /** Nome do gênero que está tocando. */
  playing: () => string;
}

const LEVEL_NAMES: Record<Level, string> = {
  volume: 'Volume',
  speed: 'Velocidade',
  density: 'Quantidade de personagens',
  objects: 'Quantidade de objetos',
};
const TABS = ['music', 'quality', 'effects'] as const;

@Component({
  imports: [
    AccordionComponent,
    AccordionItemComponent,
    ButtonComponent,
    DrawerComponent,
    FormFieldComponent,
    NgTemplateOutlet,
    SegmentedComponent,
    SegmentedItemComponent,
    SliderComponent,
    TabComponent,
    TabsComponent,
  ],
  selector: 'sf-settings-panel',
  styleUrl: './settings-panel.scss',
  templateUrl: './settings-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPanel {
  protected readonly ref = inject(ShyOverlayRef);
  private readonly data = inject(SHY_OVERLAY_DATA) as PanelData;
  /** A ordem das abas é a das prioridades do automático: música, qualidade e efeitos. */
  protected readonly tab = signal<(typeof TABS)[number]>('music');
  protected readonly sceneLevels = ['density', 'objects', 'speed'] as const;
  protected readonly song = signal('');
  protected readonly about = computed(() =>
    this.settings.mode() === 'baby'
      ? 'Fundo preto, só os bichinhos e música calma.'
      : 'Luzes, palco, objetos e música animada.',
  );
  protected readonly musicStatus = computed(() => {
    const chosen = this.settings.choices().music;
    if (chosen) return chosen.length === 1 ? '1 escolhido' : `${chosen.length} escolhidos`;
    return `Automático: ${this.settings.mode() === 'baby' ? 'calmas' : 'animadas e variadas'}`;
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
  protected readonly qualityStatus = computed(() =>
    this.quality() === 'auto'
      ? `Automático: ${QUALITY_NAMES[this.settings.current().quality]}`
      : 'Escolhido por você',
  );
  protected readonly definition = computed(() => this.settings.current().definition);
  protected readonly definitionStatus = computed(() => {
    // No pixelado, quem decide o tamanho da imagem são os blocos.
    if (graphicsOf(this.settings.current().quality, this.settings.options()).pixelated)
      return 'Não vale no pixelado';
    return this.definition() === 'auto'
      ? `Automático: ${this.settings.current().scale < 1 ? 'reduzida' : 'alta'}`
      : 'Escolhido por você';
  });
  protected readonly levels = computed(() => {
    const choices = this.settings.choices(),
      current = this.settings.current();
    const level = (key: Level) => {
      const chosen = choices[key] !== undefined;
      return {
        key,
        name: LEVEL_NAMES[key],
        chosen,
        label: chosen ? LEVEL_NAMES[key] : `${LEVEL_NAMES[key]} (automático)`,
        min: LIMITS[key].min * 100,
        max: LIMITS[key].max * 100,
        value: Math.round(current[key] * 100),
      };
    };
    return {
      volume: level('volume'),
      speed: level('speed'),
      density: level('density'),
      objects: level('objects'),
    };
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
        .filter((key) => applies(key, quality) && !(graphics.pixelated && BLOCKLESS.includes(key)))
        .map((key) => {
          // No pixelado, ligado é o mais leve: na tela, o "não" vem antes, como nos outros ajustes.
          const listed = valuesOf(key, graphics);
          const values = key === 'pixels' ? [...listed].reverse() : listed;
          // Um nível que aqui não existe conta como ligado.
          const shown = (value: string) => (values.includes(value) ? value : 'on');
          const name = OPTION_NAMES[key];
          const automatic = nameOf(shown(active[key]), key).toLowerCase();
          const choice = chosen[key];
          return {
            key,
            name,
            status: choice === undefined ? `Automático: ${automatic}` : 'Escolhido por você',
            value: choice === undefined ? 'auto' : shown(choice),
            values: values.map((value) => ({ value, label: nameOf(value, key) })),
          };
        }),
    }));
  });

  protected readonly percent = (value: number): string => `${value}%`;

  constructor() {
    let last: { at: number; frames: number } | undefined;
    const timer = setInterval(() => {
      this.song.set(this.data.playing());
      const reading = this.data.reading();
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
