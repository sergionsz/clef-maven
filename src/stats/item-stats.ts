/**
 * Per-item practice record and the maths on it (pure; no storage here).
 * An item is a written note in Read and play, e.g. "F#3".
 */
import { noteName } from '../music/note';

export const ITEM_STATS_VERSION = 1;
export const EMA_ALPHA = 0.3;
export const DEFAULT_RT_TARGET_MS = 2000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ItemStats {
  version: typeof ITEM_STATS_VERSION;
  attempts: number;
  correct: number;
  octaveSlips: number;
  /** Exponential moving average of correctness (0 to 1). */
  acc: number;
  /** Exponential moving average of response time on correct answers, ms. */
  rt: number | null;
  /** Date.now() of the last attempt. */
  lastSeen: number;
}

export interface AttemptOutcome {
  correct: boolean;
  responseMs: number | null;
  octaveSlip: boolean;
}

const ema = (prev: number, x: number) => EMA_ALPHA * x + (1 - EMA_ALPHA) * prev;

export function updateStats(
  prev: ItemStats | undefined,
  a: AttemptOutcome,
  now: number,
): ItemStats {
  const x = a.correct ? 1 : 0;
  const rtSample = a.correct && a.responseMs !== null ? a.responseMs : null;
  if (!prev) {
    return {
      version: ITEM_STATS_VERSION,
      attempts: 1,
      correct: x,
      octaveSlips: a.octaveSlip ? 1 : 0,
      acc: x,
      rt: rtSample,
      lastSeen: now,
    };
  }
  return {
    version: ITEM_STATS_VERSION,
    attempts: prev.attempts + 1,
    correct: prev.correct + x,
    octaveSlips: prev.octaveSlips + (a.octaveSlip ? 1 : 0),
    acc: ema(prev.acc, x),
    rt: rtSample === null ? prev.rt : prev.rt === null ? rtSample : ema(prev.rt, rtSample),
    lastSeen: now,
  };
}

/** Brings a stored record up to the current schema; null if unusable. */
export function migrateItemStats(raw: unknown): ItemStats | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<ItemStats>;
  if (typeof r.attempts !== 'number' || typeof r.acc !== 'number') return null;
  return {
    version: ITEM_STATS_VERSION,
    attempts: r.attempts,
    correct: r.correct ?? 0,
    octaveSlips: r.octaveSlips ?? 0,
    acc: r.acc,
    rt: typeof r.rt === 'number' ? r.rt : null,
    lastSeen: r.lastSeen ?? 0,
  };
}

export type Mastery = 'unseen' | 'new' | 'learning' | 'mastered';

/** New: fewer than 5 attempts. Mastered: accuracy >= 0.9 and response <= target. */
export function mastery(s: ItemStats | undefined, rtTargetMs = DEFAULT_RT_TARGET_MS): Mastery {
  if (!s || s.attempts === 0) return 'unseen';
  if (s.attempts < 5) return 'new';
  if (s.acc >= 0.9 && s.rt !== null && s.rt <= rtTargetMs) return 'mastered';
  return 'learning';
}

/**
 * Selection weight from the plan:
 * w = 1 + 3(1 - acc) + 2 min(max(rt / rtTarget - 1, 0), 2) + b_new + b_stale,
 * b_new = 2 for an unseen item, b_stale = 0.25 per day since last seen, at most 1.
 */
export function weight(
  s: ItemStats | undefined,
  rtTargetMs = DEFAULT_RT_TARGET_MS,
  now = Date.now(),
): number {
  if (!s || s.attempts === 0) return 1 + 2;
  const accTerm = 3 * (1 - s.acc);
  const rtTerm = s.rt === null ? 0 : 2 * Math.min(Math.max(s.rt / rtTargetMs - 1, 0), 2);
  const stale = Math.min(1, (0.25 * Math.max(0, now - s.lastSeen)) / DAY_MS);
  return 1 + accTerm + rtTerm + stale;
}

/**
 * Storage keys a written pitch can have: one for naturals, two for black keys
 * (e.g. "F#3" and "Gb3"). Merge stats over these, never over duplicates.
 */
export function spellingKeys(written: number): string[] {
  return [...new Set([noteName(written, 'sharp'), noteName(written, 'flat')])];
}

/** Combines records (e.g. F#3 and Gb3, which are the same pitch) for display. */
export function mergeStats(list: (ItemStats | undefined)[]): ItemStats | undefined {
  const xs = list.filter((s): s is ItemStats => !!s && s.attempts > 0);
  if (xs.length === 0) return undefined;
  if (xs.length === 1) return xs[0];
  const n = xs.reduce((t, s) => t + s.attempts, 0);
  const withRt = xs.filter((s) => s.rt !== null);
  const rtN = withRt.reduce((t, s) => t + s.attempts, 0);
  return {
    version: ITEM_STATS_VERSION,
    attempts: n,
    correct: xs.reduce((t, s) => t + s.correct, 0),
    octaveSlips: xs.reduce((t, s) => t + s.octaveSlips, 0),
    acc: xs.reduce((t, s) => t + s.acc * s.attempts, 0) / n,
    rt: rtN ? withRt.reduce((t, s) => t + s.rt! * s.attempts, 0) / rtN : null,
    lastSeen: Math.max(...xs.map((s) => s.lastSeen)),
  };
}

/** Share of the pool that is mastered (0 to 1). */
export function masteredShare(
  keys: readonly string[],
  stats: Record<string, ItemStats>,
  rtTargetMs = DEFAULT_RT_TARGET_MS,
): number {
  if (keys.length === 0) return 0;
  return keys.filter((k) => mastery(stats[k], rtTargetMs) === 'mastered').length / keys.length;
}
