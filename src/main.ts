import { reportBoot } from './boot';

/** `Object.hasOwn` e `WeakRef` são das funções mais novas que o Angular usa: sem elas, não abre. */
const outdated = !('hasOwn' in Object) || !('at' in Array.prototype) || !('WeakRef' in window);

reportBoot(0.05, 'Preparando o navegador');
(outdated ? import('./compat') : Promise.resolve())
  .then(() => {
    // O navegador não conta quanto falta baixar: a barra anda devagar até a próxima etapa.
    reportBoot(0.25, 'Baixando o show');
    return import('./bootstrap');
  })
  .then(({ start }) => {
    reportBoot(0.3, 'Abrindo o palco');
    return start();
  })
  .catch((error: unknown) => {
    // Fora da promessa, chega ao aviso na tela que está no index.html.
    setTimeout(() => {
      throw error;
    });
  });
