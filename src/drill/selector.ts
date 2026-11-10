/** Chooses the next item. M4 replaces the plain random selector with an adaptive one. */
export interface Selector<T extends { key: string }> {
  next(pool: readonly T[], recent: readonly string[]): T;
}

/**
 * Uniform random choice. Never repeats the previous item; with six or more items it also
 * skips anything shown in the last three prompts.
 */
export class RandomSelector<T extends { key: string }> implements Selector<T> {
  constructor(private random: () => number = Math.random) {}

  next(pool: readonly T[], recent: readonly string[]): T {
    if (pool.length === 0) throw new Error('Empty pool');
    const avoid = new Set(recent.slice(-(pool.length >= 6 ? 3 : 1)));
    const candidates = pool.length > 1 ? pool.filter((p) => !avoid.has(p.key)) : pool;
    const from = candidates.length > 0 ? candidates : pool;
    return from[Math.floor(this.random() * from.length)]!;
  }
}
