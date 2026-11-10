import { midiToFreq } from '../src/music/note';

/** Deterministic PRNG (mulberry32) so tests are reproducible. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PluckOptions {
  midi: number;
  sampleRate: number;
  durationMs?: number;
  cents?: number;
  /** Level of the fundamental relative to the 2nd harmonic, dB (e.g. -20). Default: natural 1/n. */
  fundamentalDb?: number;
  /** Extra gain on odd harmonics (1, 3, 5, 7), dB. Makes the tone read an octave high in MPM. */
  oddDb?: number;
  amplitude?: number;
  seed?: number;
}

/** Plucked-string-like tone: harmonics 1 to 8, fast attack, exponential decay (higher harmonics faster). */
export function pluck(o: PluckOptions): Float32Array {
  const sr = o.sampleRate;
  const n = Math.round(((o.durationMs ?? 500) * sr) / 1000);
  const f0 = midiToFreq(o.midi) * 2 ** ((o.cents ?? 0) / 1200);
  const rand = rng(o.seed ?? o.midi);
  const amps: number[] = [];
  for (let h = 1; h <= 8; h++) amps.push(1 / h);
  if (o.fundamentalDb !== undefined) amps[0] = amps[1]! * 10 ** (o.fundamentalDb / 20);
  if (o.oddDb !== undefined) for (let h = 1; h <= 8; h += 2) amps[h - 1]! *= 10 ** (o.oddDb / 20);
  const phases = amps.map(() => rand() * 2 * Math.PI);
  const out = new Float32Array(n);
  const attack = 0.003 * sr;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0;
    for (let h = 1; h <= 8; h++) {
      const f = f0 * h;
      if (f >= sr / 2) break;
      const decay = Math.exp(-t * (1.5 + 0.6 * h));
      v += amps[h - 1]! * decay * Math.sin(2 * Math.PI * f * t + phases[h - 1]!);
    }
    out[i] = v * Math.min(1, i / attack);
  }
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const gain = (o.amplitude ?? 0.3) / peak;
  for (let i = 0; i < n; i++) out[i]! *= gain;
  return out;
}

export function silence(ms: number, sampleRate: number): Float32Array {
  return new Float32Array(Math.round((ms * sampleRate) / 1000));
}

export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function rms(x: Float32Array): number {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / x.length);
}

/** Adds white noise of the given RMS in place. */
export function addNoise(x: Float32Array, noiseRms: number, seed = 7): Float32Array {
  const rand = rng(seed);
  // Uniform noise in [-a, a] has RMS a / sqrt(3).
  const a = noiseRms * Math.sqrt(3);
  for (let i = 0; i < x.length; i++) x[i]! += (rand() * 2 - 1) * a;
  return x;
}

/** Muted-string thump: a heavily damped low sine plus a short noise burst. */
export function thump(sampleRate: number, seed = 3): Float32Array {
  const n = Math.round(0.3 * sampleRate);
  const rand = rng(seed);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    out[i] =
      0.4 * Math.exp(-t / 0.012) * Math.sin(2 * Math.PI * 55 * t) +
      0.2 * Math.exp(-t / 0.004) * (rand() * 2 - 1);
  }
  return out;
}

/**
 * Crude phone-mic model: a cascade of 2nd-order Butterworth high-pass filters
 * (12 dB/octave each) at `cutoffHz`.
 */
export function highPass(
  x: Float32Array,
  sampleRate: number,
  cutoffHz: number,
  stages = 1,
): Float32Array {
  let y = Float32Array.from(x);
  for (let s = 0; s < stages; s++) {
    const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
    const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
    const cos = Math.cos(w0);
    const a0 = 1 + alpha;
    const b0 = (1 + cos) / 2 / a0;
    const b1 = -(1 + cos) / a0;
    const b2 = b0;
    const a1 = (-2 * cos) / a0;
    const a2 = (1 - alpha) / a0;
    const out = new Float32Array(y.length);
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const x0 = y[i]!;
      const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      out[i] = y0;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
    }
    y = out;
  }
  return y;
}
