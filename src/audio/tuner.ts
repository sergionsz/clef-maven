import type { DetectorFrame } from './detector';
import type { SoundingMidi } from '../music/note';

/** Within this many cents of the target, the string counts as in tune. */
export const IN_TUNE_CENTS = 3;
/** A heard pitch further than this from every open string is read chromatically. */
const STRING_RANGE_SEMITONES = 2.5;
/** Voiced frames kept for the median (about 130 ms at 48 kHz). */
const HISTORY = 6;
/** A frame this far from the current reading may be a new note... */
const NEW_NOTE_SEMITONES = 0.7;
/**
 * ...but only once this many frames in a row agree on it. Muting a string often leaves
 * a frame or two of junk (fret noise, an octave-high reading) that must not take over.
 */
const NEW_NOTE_FRAMES = 3;
/** The last reading stays up this long after the sound stops, ms. */
const HOLD_MS = 600;

export interface TunerReading {
  /** Smoothed fractional sounding MIDI number. */
  midi: number;
  freq: number;
  /** What the needle measures against: the nearest open string, or the nearest semitone. */
  target: SoundingMidi;
  /** Cents away from the target (may go past ±50 when tuning a string from far off). */
  cents: number;
  /** Index of the open string being tuned (0 = lowest), or null when read chromatically. */
  string: number | null;
  /** True once the sound has stopped and the reading is only being held. */
  stale: boolean;
}

/** Compares a pitch with the open strings of a tuning. */
export function readPitch(
  midi: number,
  strings: readonly SoundingMidi[],
): Pick<TunerReading, 'target' | 'cents' | 'string'> {
  let best = -1;
  let bestDist = Infinity;
  strings.forEach((s, i) => {
    const d = Math.abs(midi - s);
    if (d < bestDist) {
      best = i;
      bestDist = d;
    }
  });
  if (best >= 0 && bestDist <= STRING_RANGE_SEMITONES) {
    const target = strings[best]!;
    return { target, cents: (midi - target) * 100, string: best };
  }
  const target = Math.round(midi) as SoundingMidi;
  return { target, cents: (midi - target) * 100, string: null };
}

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * Turns detector frames into a steady tuner reading: the median of the last few voiced
 * frames (a pluck starts sharp and the frames jitter by a cent or two), held for a moment
 * after the note dies so the needle does not vanish while the player turns the peg.
 */
export class TunerSmoother {
  strings: readonly SoundingMidi[];
  private history: number[] = [];
  /** Frames that disagree with the reading, waiting to prove they are a new note. */
  private candidate: number[] = [];
  private lastVoiced = -Infinity;

  constructor(strings: readonly SoundingMidi[]) {
    this.strings = strings;
  }

  push(frame: DetectorFrame): TunerReading | null {
    if (frame.voiced && frame.midi !== null) {
      this.lastVoiced = frame.time;
      if (
        !this.history.length ||
        Math.abs(frame.midi - median(this.history)) <= NEW_NOTE_SEMITONES
      ) {
        this.history.push(frame.midi);
        if (this.history.length > HISTORY) this.history.shift();
        this.candidate = [];
      } else {
        const c = this.candidate;
        if (c.length && Math.abs(frame.midi - median(c)) > NEW_NOTE_SEMITONES) c.length = 0;
        c.push(frame.midi);
        if (c.length >= NEW_NOTE_FRAMES) {
          this.history = c;
          this.candidate = [];
        }
      }
    } else {
      this.candidate = [];
      if (frame.time - this.lastVoiced > HOLD_MS) this.history = [];
    }
    if (!this.history.length) return null;
    const midi = median(this.history);
    return {
      midi,
      freq: 440 * 2 ** ((midi - 69) / 12),
      ...readPitch(midi, this.strings),
      stale: !frame.voiced,
    };
  }

  reset(): void {
    this.history = [];
    this.candidate = [];
    this.lastVoiced = -Infinity;
  }
}
