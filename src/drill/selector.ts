import { weight, type ItemStats } from '../stats/item-stats';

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

/**
 * Weighted random choice (see `weight` in stats/item-stats.ts): wrong, slow, unseen and
 * stale items come up more often. Same repeat rules as RandomSelector. Reads the stats
 * object live, so updates during a session take effect on the next prompt.
 */
export class AdaptiveSelector<T extends { key: string }> implements Selector<T> {
  constructor(
    private stats: Record<string, ItemStats>,
    private rtTargetMs: number,
    private random: () => number = Math.random,
    private now: () => number = Date.now,
  ) {}

  /** Selection weight of every item, for display and tests. */
  weights(pool: readonly T[]): number[] {
    const now = this.now();
    return pool.map((p) => weight(this.stats[p.key], this.rtTargetMs, now));
  }

  next(pool: readonly T[], recent: readonly string[]): T {
    if (pool.length === 0) throw new Error('Empty pool');
    const avoid = new Set(recent.slice(-(pool.length >= 6 ? 3 : 1)));
    const candidates = pool.length > 1 ? pool.filter((p) => !avoid.has(p.key)) : pool;
    const from = candidates.length > 0 ? candidates : pool;
    const w = this.weights(from);
    let r = this.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < from.length; i++) {
      r -= w[i]!;
      if (r < 0) return from[i]!;
    }
    return from[from.length - 1]!;
  }
}
