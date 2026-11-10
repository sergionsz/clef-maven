import type { Attempt } from './engine';

export interface ResultSummary<T> {
  total: number;
  correct: number;
  accuracy: number;
  /** Median response time of correct answers, ms (null if none). */
  medianMs: number | null;
  /** Up to five slowest correct answers, slowest first. */
  slowest: { item: T; responseMs: number }[];
  missed: T[];
  octaveSlips: number;
  /** Wrong notes that were the right letter in the wrong octave. */
  octaveErrors: number;
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function summarize<T extends { targets: readonly number[] }>(
  attempts: Attempt<T>[],
): ResultSummary<T> {
  const correct = attempts.filter((a) => a.result === 'correct');
  const times = correct.map((a) => a.responseMs ?? 0);
  return {
    total: attempts.length,
    correct: correct.length,
    accuracy: attempts.length ? correct.length / attempts.length : 0,
    medianMs: median(times),
    slowest: correct
      .map((a) => ({ item: a.item, responseMs: a.responseMs ?? 0 }))
      .sort((a, b) => b.responseMs - a.responseMs)
      .slice(0, 5),
    missed: attempts.filter((a) => a.result === 'missed').map((a) => a.item),
    octaveSlips: attempts.filter((a) => a.octaveSlip).length,
    octaveErrors: attempts.reduce(
      (n, a) =>
        n + a.wrong.filter((w) => a.item.targets.some((t) => w !== t && (w - t) % 12 === 0)).length,
      0,
    ),
  };
}
