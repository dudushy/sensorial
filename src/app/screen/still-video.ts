/** Vídeo preto, sem som, de 5 minutos: 45 KB (`README.md` diz como foi feito). */
export const STILL_VIDEO = 'awake.mp4';

/** Espera antes de tentar de novo depois de uma falha, como a rede que caiu no recomeço. */
export const RETRY_MILLISECONDS = 30_000;

/**
 * Segura o protetor de tela da TV. Nela, um site parado no controle remoto apaga a tela depois de
 * alguns minutos, mesmo com a imagem se mexendo: a LG só abre exceção para vídeo tocando em 100%
 * da janela, a partir do canto, sem transparência nem `transform`. O show é um `canvas` e não
 * conta; por isso um vídeo preto toca atrás dele.
 */
export class StillVideo {
  private wanted = false;
  private retry = 0;

  constructor(private readonly video: HTMLVideoElement) {
    // Sem isto o navegador só toca depois de um toque. O atributo no HTML não vale em elemento
    // criado por script.
    video.muted = true;
    // Recomeça por aqui, e não com `loop`, que volta ao início do arquivo: o servidor não entrega
    // pedaços dele, e recomeçar do zero também zera a contagem do protetor de tela.
    video.addEventListener('ended', () => {
      if (!this.wanted) return;
      video.load();
      this.start();
    });
    // Ninguém mexe no controle durante o show: sem isto, uma falha deixaria a tela apagar.
    video.addEventListener('error', () => {
      clearTimeout(this.retry);
      if (this.wanted) this.retry = window.setTimeout(() => this.play(), RETRY_MILLISECONDS);
    });
  }

  /** Pode ser chamado de novo a qualquer hora: se já estiver tocando, nada muda. */
  play(): void {
    if (this.wanted && !this.video.paused && !this.video.error) return;
    this.wanted = true;
    clearTimeout(this.retry);
    if (!this.video.hasAttribute('src') || this.video.error) this.video.src = STILL_VIDEO;
    this.start();
  }

  /** Para e devolve a memória do decodificador. */
  stop(): void {
    if (!this.wanted) return;
    this.wanted = false;
    clearTimeout(this.retry);
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
  }

  private start(): void {
    // Navegador recusou ou não tem o formato: o show segue, e o próximo toque tenta de novo.
    this.video.play().catch(() => undefined);
  }
}
