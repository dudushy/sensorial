/** `Object.hasOwn` e `WeakRef` são das funções mais novas que o Angular usa: sem elas, não abre. */
const outdated = !('hasOwn' in Object) || !('at' in Array.prototype) || !('WeakRef' in window);

/** Etapa da abertura, para o aviso do index.html. */
const enter = (stage: string) => {
  (window as Window & { bootStage?: string }).bootStage = stage;
};

enter('compatibilidade');
(outdated ? import('./compat') : Promise.resolve())
  .then(() => {
    enter('download');
    return import('./bootstrap');
  })
  .then(({ start }) => {
    enter('montagem');
    return start();
  })
  .then(() => document.getElementById('boot')?.remove())
  .catch((error: unknown) => {
    // Fora da promessa, chega ao aviso na tela que está no index.html.
    setTimeout(() => {
      throw error;
    });
  });
