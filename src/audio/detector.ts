import { PitchDetector } from 'pitchy';
import { freqToMidi } from '../music/note';

/** Analysis frequency band (Hz). Covers B0 (30.9) to G4 (392) with margin. */
export const MIN_FREQ = 28;
export const MAX_FREQ = 420;
export const MIN_CLARITY = 0.9;
/** RMS must be this far above the measured noise floor for a frame to count. */
export const GATE_ABOVE_FLOOR_DB = 12;
export const DEFAULT_NOISE_FLOOR_DB = -70;
export const HOP_SIZE = 1024;

/**
 * Octave check. A note that truly sounds at f is also periodic at 2T, so the plan's
 * time-domain test (NSDF at 2T >= 0.9 of NSDF at T) alone would halve every note.
 * We also require energy at the odd multiples of f/2 (f/2, 3f/2, 5f/2) relative to
 * f, 2f, 3f. Measured: pitchy (k = 0.9) only reads an octave high when this ratio
 * is below ~0.05; a note with the string an octave below ringing sympathetically
 * gives ~0.025 at -15 dB and ~0.008 at -20 dB. 0.03 sits between the two cases.
 */
const OCTAVE_NSDF_RATIO = 0.9;
const OCTAVE_ODD_ENERGY_RATIO = 0.03;

export interface DetectorFrame {
  /** Time of the last sample in the window, ms. */
  time: number;
  /** RMS of the whole window, dBFS. */
  rmsDb: number;
  /** RMS of the newest hop only, dBFS (used for onset detection). */
  hopRmsDb: number;
  /** Raw pitchy reading before gating and octave correction (0 if none). */
  rawFreq: number;
  clarity: number;
  /** True if the frame passed the level, clarity and range gates. */
  voiced: boolean;
  /** Corrected frequency, or null when the frame counts as silence. */
  freq: number | null;
  /** Fractional sounding MIDI number, or null. */
  midi: number | null;
  /** True if the octave check halved the raw reading. */
  octaveCorrected: boolean;
}

/** Smallest power of two covering 2.5 periods of the lowest note. */
export function windowSizeFor(lowestHz: number, sampleRate: number): number {
  const need = (2.5 * sampleRate) / lowestHz;
  let n = 1024;
  while (n < need) n *= 2;
  return n;
}

export function rmsDb(x: ArrayLike<number>, start = 0, end = x.length): number {
  let sum = 0;
  for (let i = start; i < end; i++) {
    const v = x[i]!;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / Math.max(1, end - start));
  return rms > 0 ? 20 * Math.log10(rms) : -Infinity;
}

/** Normalised square difference function at one (fractional) lag. */
export function nsdfAt(x: ArrayLike<number>, lag: number): number {
  const lo = Math.floor(lag);
  const frac = lag - lo;
  const a = nsdfInt(x, lo);
  if (frac === 0) return a;
  return a + (nsdfInt(x, lo + 1) - a) * frac;
}

function nsdfInt(x: ArrayLike<number>, lag: number): number {
  const n = x.length - lag;
  if (n <= 0) return 0;
  let r = 0;
  let m = 0;
  for (let i = 0; i < n; i++) {
    const a = x[i]!;
    const b = x[i + lag]!;
    r += a * b;
    m += a * a + b * b;
  }
  return m > 0 ? (2 * r) / m : 0;
}

export interface DetectorOptions {
  sampleRate: number;
  windowSize: number;
  /** Frequency of the lowest open string in the current tuning. */
  lowestStringHz: number;
  noiseFloorDb?: number;
}

export class Detector {
  readonly sampleRate: number;
  readonly windowSize: number;
  lowestStringHz: number;
  noiseFloorDb: number;
  private pitchy: PitchDetector<Float32Array>;
  private hann: Float32Array;

  constructor(opts: DetectorOptions) {
    this.sampleRate = opts.sampleRate;
    this.windowSize = opts.windowSize;
    this.lowestStringHz = opts.lowestStringHz;
    this.noiseFloorDb = opts.noiseFloorDb ?? DEFAULT_NOISE_FLOOR_DB;
    this.pitchy = PitchDetector.forFloat32Array(opts.windowSize);
    this.pitchy.clarityThreshold = MIN_CLARITY;
    this.hann = new Float32Array(opts.windowSize);
    for (let i = 0; i < opts.windowSize; i++) {
      this.hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (opts.windowSize - 1));
    }
  }

  get gateDb(): number {
    return this.noiseFloorDb + GATE_ABOVE_FLOOR_DB;
  }

  analyze(window: Float32Array, time: number, hopSize = HOP_SIZE): DetectorFrame {
    const level = rmsDb(window);
    const hopLevel = rmsDb(window, window.length - hopSize, window.length);
    const frame: DetectorFrame = {
      time,
      rmsDb: level,
      hopRmsDb: hopLevel,
      rawFreq: 0,
      clarity: 0,
      voiced: false,
      freq: null,
      midi: null,
      octaveCorrected: false,
    };
    if (level < this.gateDb) return frame;

    const [f, clarity] = this.pitchy.findPitch(window, this.sampleRate);
    frame.rawFreq = f;
    frame.clarity = clarity;
    if (!(f > 0) || clarity < MIN_CLARITY) return frame;

    let freq = f;
    if (this.shouldHalve(window, f)) {
      freq = f / 2;
      frame.octaveCorrected = true;
    }
    if (freq < MIN_FREQ || freq > MAX_FREQ) return frame;

    frame.voiced = true;
    frame.freq = freq;
    frame.midi = freqToMidi(freq);
    return frame;
  }

  private shouldHalve(x: Float32Array, f: number): boolean {
    const half = f / 2;
    // Allow ~half a semitone of detune below the lowest open string.
    if (half < this.lowestStringHz * 0.97 || half < MIN_FREQ) return false;
    const period = this.sampleRate / f;
    if (2 * period >= x.length * 0.75) return false;
    const n1 = nsdfAt(x, period);
    const n2 = nsdfAt(x, 2 * period);
    if (n2 < OCTAVE_NSDF_RATIO * n1) return false;

    const odd = this.power(x, half) + this.power(x, 3 * half) + this.power(x, 5 * half);
    const even = this.power(x, f) + this.power(x, 2 * f) + this.power(x, 3 * f);
    return even > 0 && odd / even >= OCTAVE_ODD_ENERGY_RATIO;
  }

  /** Goertzel power at one frequency over the Hann-windowed frame. */
  private power(x: Float32Array, freq: number): number {
    if (freq >= this.sampleRate / 2) return 0;
    const w = (2 * Math.PI * freq) / this.sampleRate;
    const coeff = 2 * Math.cos(w);
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < x.length; i++) {
      const s0 = x[i]! * this.hann[i]! + coeff * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    return s1 * s1 + s2 * s2 - coeff * s1 * s2;
  }
}
