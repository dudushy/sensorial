import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  ButtonComponent,
  FormFieldComponent,
  ProgressComponent,
  SegmentedComponent,
  SegmentedItemComponent,
  SliderComponent,
} from '@shyland-dev/ui';
import { Settings } from '../settings/settings';
import { FORMATS, FormatName, MINUTES, bytesOf } from './film';
import { VideoStudio } from './video-studio';

const gigabytes = (bytes: number): string =>
  bytes < 1e9
    ? `${Math.round(bytes / 1e6)} MB`
    : `${(bytes / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB`;

/** Tempo que falta, sem precisão que a estimativa não tem. */
const waiting = (seconds: number): string =>
  seconds < 60 ? 'menos de 1 minuto' : `cerca de ${Math.round(seconds / 60)} min`;

/** Parte dos ajustes que grava um vídeo do show. Some onde o navegador não sabe gravar. */
@Component({
  imports: [
    ButtonComponent,
    FormFieldComponent,
    ProgressComponent,
    SegmentedComponent,
    SegmentedItemComponent,
    SliderComponent,
  ],
  selector: 'sf-video-export',
  styleUrl: './video-export.scss',
  templateUrl: './video-export.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VideoExport {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly settings = inject(Settings);
  protected readonly studio = inject(VideoStudio);
  protected readonly limits = MINUTES;
  protected readonly minutes = signal(3);
  protected readonly format = signal<FormatName>('fullHd');
  protected readonly formats = signal<{ name: FormatName; label: string }[]>([]);
  protected readonly size = computed(() =>
    gigabytes(bytesOf(this.minutes() * 60, FORMATS[this.format()])),
  );
  protected readonly resultSize = computed(() => gigabytes(this.studio.result()?.bytes ?? 0));
  protected readonly percent = computed(() => Math.floor(this.studio.progress() * 100));
  protected readonly status = computed(() => {
    if (this.studio.stage() === 'soundtrack') return 'Gravando a música…';
    const remaining = this.studio.remaining();
    return remaining === undefined
      ? 'Preparando a filmagem…'
      : `Filmando: ${this.percent()}%, falta ${waiting(remaining)}`;
  });

  protected readonly inMinutes = (value: number): string => `${value} min`;

  constructor() {
    void this.studio.formats().then((names) => {
      this.formats.set(names.map((name) => ({ name, label: FORMATS[name].label })));
      if (names.length && !names.includes(this.format())) this.format.set(names[0]);
      // Quem volta com o vídeo pronto quer o botão de baixar, que fica no fim do painel.
      if (!this.studio.result()) return;
      afterNextRender(() => this.host.nativeElement.scrollIntoView({ block: 'end' }), {
        injector: this.injector,
      });
    });
  }

  protected setFormat(value: string | undefined): void {
    const found = this.formats().find(({ name }) => name === value);
    if (found) this.format.set(found.name);
  }

  protected record(): void {
    const { styles, scenery } = this.settings;
    void this.studio.start(this.minutes(), this.format(), styles(), scenery());
  }
}
