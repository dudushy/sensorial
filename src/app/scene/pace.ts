/** Janela de medição: o que vier primeiro, quadros ou tempo. */
const WINDOW = { frames: 60, least: 5, milliseconds: 2000 };
/**
 * Mais que isto entre dois quadros não é lentidão: é aba escondida, ou janela coberta por
 * outra, que o navegador desenha uma vez por segundo e ainda diz que está visível.
 */
const PAUSE_MILLISECONDS = 900;
const SLOW_MILLISECONDS = 24;
const USUAL_RHYTHM = 1000 / 60;

/** Quadros da pausa que mede o ritmo da tela; os primeiros ainda esperam a placa de vídeo. */
const PROBE = { frames: 12, ignored: 4 };
/** Por quanto tempo vale a resposta da pausa. Na bateria, repetir demais seria um engasgo. */
const VALID_MILLISECONDS = { slow: 30_000, limited: 300_000 };
/**
 * Janelas lentas seguidas até o show ser chamado de lento. O automático só desce, e nunca volta
 * a subir durante o show: um engasgo passageiro não pode custar um degrau para sempre.
 */
const SUSTAINED_WINDOWS = 3;

export type Verdict = 'slow' | undefined;

const median = (times: number[]): number => times.sort((a, b) => a - b)[times.length >> 1];

/**
 * Diz se o aparelho dá conta dos quadros. Quadro demorado nem sempre é falta de força: na
 * bateria, muitos navegadores limitam a tela a 30 quadros por segundo, e baixar os gráficos
 * não ajudaria. Na dúvida, o show para de desenhar por alguns quadros e mede o ritmo da tela.
 */
export class Pace {
  /** Tempo do quadro do meio da última janela: um engasgo isolado não conta. */
  typical = 0;
  private last = 0;
  private readonly times: number[] = [];
  /** Tempo entre quadros que a tela permite. */
  private rhythm = USUAL_RHYTHM;
  /** Batida da tela medida na abertura, em milissegundos; ausente se não deu para medir. */
  screen?: number;
  private probe?: number[];
  /** O ritmo veio de uma pausa que ainda vale; sem isso ele é só o palpite de 60 Hz. */
  private measured = false;
  private validUntil = 0;
  /** Janelas lentas seguidas, com o ritmo da tela já medido. */
  private slowWindows = 0;
  /** Uma janela inteira passou sem atraso. Quem lê o aviso o apaga. */
  held = false;

  /** Durante a medição da tela, nada deve ser desenhado. */
  get probing(): boolean {
    return !!this.probe;
  }

  /** Chamar a cada quadro. `loading` é quando o tempo do quadro não diz nada. */
  record(now: number, loading: boolean): Verdict {
    const elapsed = now - this.last;
    this.last = now;
    if (loading || elapsed > PAUSE_MILLISECONDS) {
      this.reset();
      return undefined;
    }
    if (this.probe) {
      this.measureRhythm(now, elapsed);
      return undefined;
    }

    this.times.push(elapsed);
    const total = this.times.reduce((sum, time) => sum + time, 0);
    const enough = this.times.length >= WINDOW.least && total >= WINDOW.milliseconds;
    if (this.times.length < WINDOW.frames && !enough) return undefined;
    this.typical = median(this.times);
    this.times.length = 0;

    if (now >= this.validUntil) {
      this.rhythm = USUAL_RHYTHM;
      this.measured = false;
    }
    if (this.isSlow()) {
      if (now >= this.validUntil) {
        this.probe = [];
        return undefined;
      }
      if (++this.slowWindows < SUSTAINED_WINDOWS) return undefined;
      this.slowWindows = 0;
      return 'slow';
    }
    this.slowWindows = 0;
    this.held = true;
    return undefined;
  }

  /** Recomeça a contar, como depois de mudar os gráficos. O ritmo da tela continua valendo. */
  reset(): void {
    this.times.length = 0;
    this.probe = undefined;
    this.slowWindows = 0;
    this.held = false;
  }

  private isSlow(): boolean {
    // O palpite de 60 Hz não segura o limite da tela rápida: em 100 Hz, um show a 20 ms (um
    // quadro sim e outro não atrasado) ficava abaixo dos 20,8 ms do palpite e nunca era medido.
    const allowed = this.measured ? this.rhythm * 1.25 : 0;
    return this.typical > Math.max(this.slowFrom(), allowed);
  }

  /**
   * Tempo do quadro a partir do qual o show está lento. Em tela mais rápida que 60 Hz, perder a
   * batida que ainda dá 60 quadros por segundo já conta: em 90 Hz, um show a 22 ms (45 por
   * segundo, um quadro sim e outro não atrasado) passava por bom.
   */
  private slowFrom(): number {
    const { screen } = this;
    if (screen === undefined || screen >= USUAL_RHYTHM) return SLOW_MILLISECONDS;
    const beats = Math.max(1, Math.floor(USUAL_RHYTHM / screen + 0.1));
    return Math.min(SLOW_MILLISECONDS, screen * (beats + 0.5));
  }

  /** Se for lentidão mesmo, a próxima janela confirma: o atraso pode ter acabado agora. */
  private measureRhythm(now: number, elapsed: number): void {
    const probe = this.probe!;
    probe.push(elapsed);
    if (probe.length < PROBE.frames) return;
    this.probe = undefined;
    this.rhythm = median(probe.slice(PROBE.ignored));
    this.measured = true;
    this.validUntil = now + VALID_MILLISECONDS[this.isSlow() ? 'slow' : 'limited'];
  }
}

/**
 * Fração dos quadros do teste da abertura que pode perder a batida da tela: um em doze, além do
 * pior, que o teste já descarta. Com 15%, o Médio passou a 12,6 ms em um celular de 90 Hz (um
 * quadro atrasado em cada sete) e o show, sustentado, andou a 23 ms: quem já perde batidas em um
 * teste de meio segundo perde muito mais depois.
 */
const OPENING_LATE = 0.08;

/**
 * Tempo por quadro, em milissegundos, que um nível precisa caber no teste da abertura para dar
 * 60 quadros por segundo nesta tela. A tela só mostra um quadro a cada batida dela, então o
 * limite é um número inteiro de batidas: em 60 Hz, uma (16,7 ms); em 120 Hz, duas; em 90 Hz,
 * uma só, de 11,1 ms, porque duas já seriam 45 por segundo. Sem isto, um nível de 17 ms passava
 * no teste em um celular de 90 Hz e o show andava a 30. Tela mais lenta que 60 Hz, como a que o
 * navegador limita na bateria, vale o ritmo dela.
 */
export function openingBudget(rhythm: number | undefined): number {
  if (rhythm === undefined) return USUAL_RHYTHM * (1 + OPENING_LATE);
  const beats = Math.max(1, Math.floor(USUAL_RHYTHM / rhythm + 0.1));
  return rhythm * (beats + OPENING_LATE);
}

/**
 * Diz se um teste da abertura coube. `settled` são os tempos entre quadros que contam, já sem os
 * primeiros e sem o pior. A média sozinha engana em tela de várias batidas: em 120 Hz, quadros
 * adiantados, de uma batida, compensam os que levam três, e um teste com metade dos quadros
 * atrasados passaria. Por isso os atrasados também são contados, um a um.
 */
export function openingFits(settled: readonly number[], rhythm: number | undefined): boolean {
  if (!settled.length) return false;
  const mean = settled.reduce((sum, time) => sum + time, 0) / settled.length;
  if (mean > openingBudget(rhythm)) return false;
  if (rhythm === undefined) return true;
  const beats = Math.max(1, Math.floor(USUAL_RHYTHM / rhythm + 0.1));
  // Meia batida de folga: a hora do quadro oscila um pouco em torno da batida.
  const deadline = rhythm * (beats + 0.5);
  const late = settled.filter((time) => time > deadline).length;
  return late <= Math.floor(settled.length * OPENING_LATE + 1e-9);
}
