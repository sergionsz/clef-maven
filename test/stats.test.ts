import { describe, expect, it } from 'vitest';
import {
  mastery,
  masteredShare,
  mergeStats,
  spellingKeys,
  migrateItemStats,
  updateStats,
  weight,
  type ItemStats,
} from '../src/stats/item-stats';
import { AdaptiveSelector } from '../src/drill/selector';
import { parseImport, EXPORT_FORMAT } from '../src/stats/store';
import { rng } from './synth';

const DAY = 24 * 3600 * 1000;
const NOW = 1_800_000_000_000;

function rec(o: Partial<ItemStats> = {}): ItemStats {
  return {
    version: 1,
    attempts: 10,
    correct: 10,
    octaveSlips: 0,
    acc: 1,
    rt: 1000,
    lastSeen: NOW,
    ...o,
  };
}

describe('item stats', () => {
  it('first attempt sets the averages; later ones use an EMA with alpha 0.3', () => {
    let s = updateStats(undefined, { correct: true, responseMs: 1000, octaveSlip: false }, NOW);
    expect(s).toMatchObject({ attempts: 1, correct: 1, acc: 1, rt: 1000 });
    s = updateStats(s, { correct: false, responseMs: null, octaveSlip: false }, NOW + 1);
    expect(s.acc).toBeCloseTo(0.7, 10);
    expect(s.rt).toBe(1000); // misses do not move response time
    s = updateStats(s, { correct: true, responseMs: 2000, octaveSlip: true }, NOW + 2);
    expect(s.acc).toBeCloseTo(0.3 + 0.7 * 0.7, 10);
    expect(s.rt).toBeCloseTo(0.3 * 2000 + 0.7 * 1000, 10);
    expect(s).toMatchObject({ attempts: 3, correct: 2, octaveSlips: 1, lastSeen: NOW + 2 });
  });

  it('mastery levels', () => {
    expect(mastery(undefined)).toBe('unseen');
    expect(mastery(rec({ attempts: 4 }))).toBe('new');
    expect(mastery(rec())).toBe('mastered');
    expect(mastery(rec({ acc: 0.89 }))).toBe('learning');
    expect(mastery(rec({ rt: 2500 }))).toBe('learning');
    expect(mastery(rec({ rt: 2500 }), 3000)).toBe('mastered');
    expect(mastery(rec({ rt: null }))).toBe('learning');
  });

  it('weights follow the formula', () => {
    expect(weight(undefined, 2000, NOW)).toBe(3); // 1 + b_new
    expect(weight(rec(), 2000, NOW)).toBe(1);
    expect(weight(rec({ acc: 0 }), 2000, NOW)).toBe(4);
    expect(weight(rec({ rt: 3000 }), 2000, NOW)).toBe(2); // 2 * (1.5 - 1)
    expect(weight(rec({ rt: 10_000 }), 2000, NOW)).toBe(5); // rt term capped at 2 * 2
    expect(weight(rec({ lastSeen: NOW - 2 * DAY }), 2000, NOW)).toBeCloseTo(1.5);
    expect(weight(rec({ lastSeen: NOW - 30 * DAY }), 2000, NOW)).toBe(2); // stale capped at 1
  });

  it('merges spellings of one pitch, weighted by attempts', () => {
    const m = mergeStats([
      rec({ attempts: 3, acc: 0, rt: null }),
      rec({ attempts: 1, acc: 1, rt: 800 }),
      undefined,
    ]);
    expect(m).toMatchObject({ attempts: 4, acc: 0.25, rt: 800 });
    expect(mergeStats([undefined])).toBeUndefined();
  });

  it('spelling keys: one for naturals, two for black keys', () => {
    expect(spellingKeys(55)).toEqual(['G3']);
    expect(spellingKeys(54)).toEqual(['F#3', 'Gb3']);
  });

  it('mastered share of a pool', () => {
    expect(masteredShare(['a', 'b', 'c', 'd'], { a: rec(), b: rec(), c: rec({ acc: 0.5 }) })).toBe(
      0.5,
    );
  });

  it('migration rejects junk and fills missing fields', () => {
    expect(migrateItemStats(null)).toBeNull();
    expect(migrateItemStats({ foo: 1 })).toBeNull();
    expect(migrateItemStats({ attempts: 2, acc: 0.5 })).toMatchObject({
      version: 1,
      correct: 0,
      rt: null,
    });
  });
});

describe('adaptive selector', () => {
  const pool = ['strong', 'weak', 'slow', 'unseen', 'stale', 'ok'].map((key) => ({ key }));
  const stats: Record<string, ItemStats> = {
    strong: rec(),
    weak: rec({ acc: 0.2 }),
    slow: rec({ rt: 4000 }),
    stale: rec({ lastSeen: NOW - 4 * DAY }),
    ok: rec({ acc: 0.8, rt: 1500 }),
  };

  it('pick rates match the weights within 5% (10,000 seeded draws)', () => {
    const sel = new AdaptiveSelector(stats, 2000, rng(99), () => NOW);
    const w = sel.weights(pool);
    const total = w.reduce((a, b) => a + b, 0);
    const counts = new Map<string, number>();
    const N = 10_000;
    for (let i = 0; i < N; i++) {
      const k = sel.next(pool, []).key;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    pool.forEach((p, i) => {
      const expected = w[i]! / total;
      const got = (counts.get(p.key) ?? 0) / N;
      expect(Math.abs(got - expected) / expected, p.key).toBeLessThan(0.05);
    });
  });

  it('weak and unseen items come up more often than mastered ones', () => {
    const sel = new AdaptiveSelector(stats, 2000, rng(5), () => NOW);
    const counts = new Map<string, number>();
    const recent: string[] = [];
    for (let i = 0; i < 10_000; i++) {
      const k = sel.next(pool, recent).key;
      expect(recent.slice(-3)).not.toContain(k);
      recent.push(k);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const c = (k: string) => counts.get(k) ?? 0;
    for (const k of ['weak', 'slow', 'unseen', 'stale'])
      expect(c(k), k).toBeGreaterThan(c('strong'));
    expect(c('weak')).toBeGreaterThan(c('ok'));
  });

  it('reads stats live', () => {
    const live: Record<string, ItemStats> = {};
    const two = [{ key: 'a' }, { key: 'b' }];
    const sel = new AdaptiveSelector(
      live,
      2000,
      () => 0.999,
      () => NOW,
    );
    expect(sel.weights(two)).toEqual([3, 3]);
    live.a = rec({ acc: 0 });
    expect(sel.weights(two)).toEqual([4, 3]);
  });
});

describe('import parsing', () => {
  it('rejects other files and keeps only valid stats', () => {
    expect(parseImport('nope')).toMatchObject({ ok: false });
    expect(parseImport('{"a":1}')).toMatchObject({ ok: false });
    const res = parseImport(
      JSON.stringify({
        format: EXPORT_FORMAT,
        settings: { tuning: 'standard5' },
        sessions: [],
        stats: { 'stats:v1:read:E2': rec(), 'stats:v1:read:bad': { x: 1 }, other: rec() },
      }),
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(Object.keys(res.data.stats)).toEqual(['stats:v1:read:E2']);
      expect(res.data.settings.tuning).toBe('standard5');
      expect(res.data.settings.modes.read.fretMax).toBe(4);
    }
  });
});
