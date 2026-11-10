import { mastery, type ItemStats } from '../stats/item-stats';

/** Display levels for the progress heatmaps. "weak" is learning with accuracy below 60%. */
export type Heat = 'unseen' | 'new' | 'weak' | 'learning' | 'mastered';

export function heatOf(s: ItemStats | undefined, rtTargetMs: number): Heat {
  const m = mastery(s, rtTargetMs);
  if (m === 'learning' && s && s.acc < 0.6) return 'weak';
  return m;
}

/** Accuracy so far, for colouring notes that are still new. */
export function toneOf(s: ItemStats | undefined): 'bad' | 'warn' | 'good' {
  if (!s || s.acc < 0.6) return 'bad';
  return s.acc < 0.9 ? 'warn' : 'good';
}

/** "F#3" -> "F♯3" for display. */
export function prettyKey(key: string): string {
  return key.replace(/^([A-G])#/, '$1♯').replace(/^([A-G])b/, '$1♭');
}

export const HEAT_LABEL: Record<Heat, string> = {
  unseen: 'not practised',
  new: 'new (under 5 tries; ring shows accuracy so far)',
  weak: 'weak',
  learning: 'learning',
  mastered: 'mastered',
};

/** Staff note colour kind for each heat level. */
export const HEAT_STAFF_KIND = {
  unseen: 'ghost',
  new: 'normal',
  weak: 'bad',
  learning: 'warn',
  mastered: 'good',
} as const;

export function describeStats(s: ItemStats | undefined): string {
  if (!s) return 'not practised yet';
  const rt = s.rt !== null ? `, ${(s.rt / 1000).toFixed(1)} s` : '';
  return `${Math.round(s.acc * 100)}% right${rt}, ${s.attempts} ${s.attempts === 1 ? 'try' : 'tries'}`;
}
