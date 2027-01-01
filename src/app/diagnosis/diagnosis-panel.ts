import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { ButtonComponent } from '@shyland-dev/ui';
import { readDevice } from '../settings/graphics';
import { readDetails } from './device-details';
import {
  CODE_VERSION,
  DeviceFacts,
  PARTS_KEY,
  PROGRESS_KEY,
  addPart,
  codePartsOf,
  deviceLines,
  joinParts,
  partOf,
} from './diagnosis';
import { lettersRoom, qrCode, qrPath } from './qr';

/** Funções opcionais da placa de vídeo que o show usa, e o nome curto de cada uma. */
const FEATURES: readonly [string, string][] = [
  ['EXT_color_buffer_float', 'float'],
  ['EXT_color_buffer_half_float', 'meio-float'],
  ['OES_texture_float_linear', 'float-linear'],
  ['EXT_disjoint_timer_query_webgl2', 'relogio'],
  ['KHR_parallel_shader_compile', 'paralelo'],
  ['EXT_texture_filter_anisotropic', 'aniso'],
];
/** Quadros contados para saber a frequência da tela. */
const RATE_FRAMES = 40;

/** Mediana do tempo entre os quadros da tela, em quadros por segundo. */
function measureRate(): Promise<number> {
  return new Promise((resolve) => {
    const gaps: number[] = [];
    let last = 0;
    const tick = (now: number) => {
      if (last) gaps.push(now - last);
      last = now;
      if (gaps.length < RATE_FRAMES) return requestAnimationFrame(tick);
      gaps.sort((one, other) => one - other);
      return resolve(1000 / gaps[gaps.length >> 1]);
    };
    requestAnimationFrame(tick);
  });
}

async function readFacts(): Promise<DeviceFacts> {
  const device = readDevice();
  const gl = document.createElement('canvas').getContext('webgl2');
  const features = gl
    ? FEATURES.filter(([name]) => gl.getExtension(name)).map(([, short]) => short)
    : ['sem-webgl2'];
  const samples = gl ? Number(gl.getParameter(gl.MAX_SAMPLES)) : 0;
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return {
    userAgent: navigator.userAgent,
    gpu: device.gpu,
    screen: `${screen.width}x${screen.height}`,
    pixelRatio: devicePixelRatio || 1,
    rate: await measureRate(),
    cores: device.cores,
    memory: device.memory,
    maxTextureSize: device.maxTextureSize,
    samples,
    power: device.power,
    features,
    kind: device.tv ? 'tv' : device.mobile ? 'celular' : 'computador',
    details: await readDetails().catch(() => []),
  };
}

/**
 * Fim do diagnóstico: o texto com os dados do aparelho e de cada etapa, um botão para copiá-lo
 * e um QR Code que abre o mesmo texto em outro aparelho, para TV e para quem não tem teclado.
 */
@Component({
  selector: 'app-diagnosis-panel',
  imports: [ButtonComponent],
  templateUrl: './diagnosis-panel.html',
  styleUrl: './diagnosis-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiagnosisPanel {
  /** O que as etapas mediram; aberto pelo QR Code, o texto inteiro. */
  readonly lines = input.required<readonly string[]>();
  /** Aberto em outro aparelho: só mostra, sem ler nada deste. */
  readonly viewing = input(false);

  private readonly facts = signal<DeviceFacts | undefined>(undefined);
  protected readonly copied = signal<'no' | 'yes' | 'failed'>('no');

  /** Qual dos QR Codes está na tela, a partir de zero. */
  protected readonly page = signal(0);

  /** Aberto por um QR Code que é parte de um texto maior: o que já foi lido neste aparelho. */
  private readonly gathered = computed(() => {
    const part = this.viewing() ? partOf(this.lines()) : undefined;
    if (!part) return undefined;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(PARTS_KEY);
    } catch {
      // Sem armazenamento, cada leitura mostra só a parte dela.
    }
    const parts = addPart(saved, part);
    let kept = true;
    try {
      localStorage.setItem(PARTS_KEY, JSON.stringify(parts));
    } catch {
      kept = false;
    }
    return { part: part.part, total: part.total, kept, ...joinParts(parts) };
  });
  /** O que dizer a quem está lendo as partes: quantas são e quais faltam. */
  protected readonly reading = computed(() => {
    const gathered = this.gathered();
    if (!gathered) return undefined;
    const { part, total, missing, kept } = gathered;
    return { part, total, kept, missing: missing.join(', ') };
  });

  protected readonly ready = computed(() => this.viewing() || !!this.facts());
  private readonly all = computed(() => {
    const facts = this.facts();
    const gathered = this.gathered();
    if (gathered) return gathered.lines;
    return this.viewing() || !facts ? [...this.lines()] : [...deviceLines(facts), ...this.lines()];
  });
  protected readonly text = computed(() => this.all().join('\n'));
  /** Os QR Codes do texto: um só se couber, ou vários pequenos, um de cada vez na tela. */
  protected readonly codes = computed(() => {
    if (this.viewing() || !this.ready()) return [];
    try {
      const start = `${location.origin}/?benchmark=ver#`;
      const room = lettersRoom(CODE_VERSION, new TextEncoder().encode(start).length);
      return codePartsOf(this.all(), location.origin, room).map((address) => {
        const modules = qrCode(...address);
        return { size: modules.length, path: qrPath(modules) };
      });
    } catch {
      // Texto grande demais: fica só o botão de copiar.
      return [];
    }
  });
  protected readonly code = computed(() => {
    const codes = this.codes();
    return codes[Math.min(this.page(), codes.length - 1)];
  });

  constructor() {
    // Espera a página abrir: ler o aparelho gasta um instante da placa de vídeo.
    setTimeout(() => {
      if (this.viewing()) {
        // O leitor de QR Code pode abrir a parte seguinte nesta mesma aba: só muda o que vem
        // depois do `#`, e a página não recarregaria sozinha.
        addEventListener('hashchange', () => location.reload());
        return;
      }
      void readFacts().then((facts) => this.facts.set(facts));
    });
  }

  protected async copy(area: HTMLTextAreaElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.text());
      this.copied.set('yes');
    } catch {
      // Navegador antigo ou sem permissão: copia pela seleção.
      area.select();
      this.copied.set(document.execCommand('copy') ? 'yes' : 'failed');
    }
  }

  protected turn(by: number): void {
    // Dá a volta: nenhum botão se apaga, e o foco do controle remoto não se perde.
    const count = this.codes().length;
    this.page.update((page) => (page + by + count) % count);
  }

  protected again(): void {
    try {
      localStorage.removeItem(PROGRESS_KEY);
    } catch {
      // Sem armazenamento, nada foi guardado.
    }
    location.assign('/?benchmark');
  }

  protected leave(): void {
    location.assign('/');
  }
}
