/** `Object.hasOwn` e `WeakRef` são das funções mais novas que o Angular usa: sem elas, não abre. */
const outdated = !('hasOwn' in Object) || !('at' in Array.prototype) || !('WeakRef' in window);

(outdated ? import('./compat') : Promise.resolve())
  .then(() => import('./bootstrap'))
  .then(({ start }) => start())
  .catch((error: unknown) => {
    // Fora da promessa, chega ao aviso na tela que está no index.html.
    setTimeout(() => {
      throw error;
    });
  });
