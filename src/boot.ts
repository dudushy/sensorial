/**
 * Tela de carregamento. Ela fica pronta no `index.html`, antes do Angular: em aparelho lento,
 * baixar e abrir o próprio Angular já é boa parte da espera.
 */
interface BootWindow {
  bootProgress?: (fraction: number, detail: string) => void;
}

const FADE_MILLISECONDS = 600;

/** `fraction` vai de 0 a 1; `detail` diz em poucas palavras o que está acontecendo. */
export type Report = (fraction: number, detail: string) => void;

export const reportBoot: Report = (fraction, detail) =>
  (window as BootWindow).bootProgress?.(fraction, detail);

/** Some aos poucos e revela o show. */
export function finishBoot(): void {
  const boot = document.getElementById('boot');
  if (!boot) return;
  try {
    // Abriu: a contagem de tentativas do `index.html` recomeça.
    sessionStorage.removeItem('boot-tries');
  } catch {
    // Navegador sem armazenamento: lá também não há contagem.
  }
  boot.classList.add('boot--done');
  setTimeout(() => boot.remove(), FADE_MILLISECONDS);
}
