import type { DetectorFrame } from './detector';

/**
 * Noise floor from frames recorded during silence: the 90th percentile of window
 * RMS, so an occasional click does not drag the gate down.
 */
export function noiseFloorFrom(frames: DetectorFrame[]): number {
  const levels = frames
    .map((f) => f.rmsDb)
    .filter((d) => Number.isFinite(d))
    .sort((a, b) => a - b);
  if (levels.length === 0) return -90;
  const p90 = levels[Math.min(levels.length - 1, Math.floor(levels.length * 0.9))]!;
  return Math.max(-90, p90);
}

export type OpenStringResult = 'ok' | 'octave' | 'wrong' | 'none';

/** Classifies the plucks heard for one open string. All plucks must be right to pass. */
export function judgeOpenString(target: number, heard: number[]): OpenStringResult {
  if (heard.length === 0) return 'none';
  if (heard.every((m) => m === target)) return 'ok';
  if (heard.every((m) => m === target || (m - target) % 12 === 0)) return 'octave';
  return 'wrong';
}
