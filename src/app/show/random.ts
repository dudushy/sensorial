/** Sorteios do show. Nos testes a fonte é uma semente fixa; no site, `Math.random`. */
export class Random {
  constructor(private readonly source: () => number = Math.random) {}

  /** Mesma semente, mesma sequência (algoritmo mulberry32). */
  static seeded(seed: number): Random {
    let state = seed;
    return new Random(() => {
      state = (state + 0x6d2b79f5) | 0;
      let value = Math.imul(state ^ (state >>> 15), 1 | state);
      value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    });
  }

  range(min: number, max: number): number {
    return min + this.source() * (max - min);
  }

  /** Inteiro entre `min` e `max`, incluindo os dois. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  chance(probability: number): boolean {
    return this.source() < probability;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.source() * items.length)];
  }

  shuffle<T>(items: readonly T[]): T[] {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index--) {
      const other = this.int(0, index);
      [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
  }
}

/** Sorteia sem repetir até todos saírem, e nunca o mesmo duas vezes seguidas. */
export class Bag<T> {
  private remaining: T[] = [];
  private last?: T;

  constructor(
    private readonly random: Random,
    private readonly items: readonly T[],
  ) {}

  draw(): T {
    if (!this.remaining.length) {
      this.remaining = this.random.shuffle(this.items);
      if (this.items.length > 1 && this.remaining.at(-1) === this.last) this.remaining.reverse();
    }
    this.last = this.remaining.pop() as T;
    return this.last;
  }
}
