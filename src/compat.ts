/** Funções que faltam em navegadores antigos, como os das TVs. Só eles baixam este arquivo. */
import 'core-js/stable';

/** Sem `WeakRef` não há como imitar a coleta: guarda a referência comum. */
class StrongRef<T extends WeakKey> {
  constructor(private readonly target: T) {}

  deref(): T {
    return this.target;
  }
}

class IdleRegistry {
  register(): void {}

  unregister(): boolean {
    return false;
  }
}

const scope = window as unknown as Record<string, unknown>;
scope['WeakRef'] ??= StrongRef;
scope['FinalizationRegistry'] ??= IdleRegistry;
