import { mastery, weight, type ItemStats } from '../stats/item-stats';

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

/**
 * Course selection: about 4 in 10 prompts are the level's new item; the rest are earlier
 * items on a spaced schedule. Each review item has an interval in prompts that doubles when
 * answered right and drops to 1 when missed; items not yet shown this session are due at once,
 * weighted by their history (wrong, slow and stale items first). Never repeats the previous
 * prompt unless it is the only one.
 */
export class SpacedSelector<T extends { key: string }> implements Selector<T> {
  private count = 0;
  private lastShown = new Map<string, number>();
  private interval = new Map<string, number>();

  constructor(
    private stats: Record<string, ItemStats>,
    private rtTargetMs: number,
    /** Key of the item being learned now (changes when the course advances). */
    private newKey: () => string | null,
    private random: () => number = Math.random,
    /** Chance of the new item when it was not the previous prompt (gives ~41% overall). */
    private newShare = 0.7,
    private now: () => number = Date.now,
  ) {}

  private startInterval(key: string): number {
    const m = mastery(this.stats[key], this.rtTargetMs);
    return m === 'mastered' ? 6 : m === 'learning' ? 2 : 1;
  }

  /** Current interval of an item, in prompts. */
  intervalOf(key: string): number {
    return this.interval.get(key) ?? this.startInterval(key);
  }

  /** Report an answer so the item's interval grows or resets. */
  result(key: string, correct: boolean): void {
    this.interval.set(key, correct ? Math.min(64, this.intervalOf(key) * 2) : 1);
  }

  next(pool: readonly T[], recent: readonly string[]): T {
    if (pool.length === 0) throw new Error('Empty pool');
    this.count++;
    const previous = recent[recent.length - 1];
    const candidates = pool.length > 1 ? pool.filter((p) => p.key !== previous) : [...pool];
    const pick = (x: T) => {
      this.lastShown.set(x.key, this.count);
      return x;
    };
    const fresh = candidates.find((p) => p.key === this.newKey());
    const reviews = candidates.filter((p) => p.key !== this.newKey());
    if (fresh && (reviews.length === 0 || this.random() < this.newShare)) return pick(fresh);
    if (reviews.length === 0) return pick(candidates[0]!);

    const now = this.now();
    const w = (p: T) => weight(this.stats[p.key], this.rtTargetMs, now);
    // How overdue each item is: 1 = exactly due. Not shown this session = due, by weight.
    const due = (p: T) => {
      const last = this.lastShown.get(p.key);
      return last === undefined ? 1 + w(p) : (this.count - last) / this.intervalOf(p.key);
    };
    const ready = reviews.filter((p) => due(p) >= 1);
    if (ready.length === 0) {
      return pick(reviews.reduce((a, b) => (due(b) > due(a) ? b : a)));
    }
    const scores = ready.map((p) => due(p) * w(p));
    let r = this.random() * scores.reduce((a, b) => a + b, 0);
    for (let i = 0; i < ready.length; i++) {
      r -= scores[i]!;
      if (r < 0) return pick(ready[i]!);
    }
    return pick(ready[ready.length - 1]!);
  }
}
