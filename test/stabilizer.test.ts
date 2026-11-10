import { describe, expect, it } from 'vitest';
import { Stabilizer } from '../src/audio/stabilizer';
import type { DetectorFrame } from '../src/audio/detector';
import { concat, pluck, silence } from './synth';
import { runPipeline } from './helpers';

const HOP = 1024 / 48;
const WIN = 4096 / 48;

/** Frame sequence builder: each step is [hopRmsDb, midi | null]. */
function frames(steps: [number, number | null][]): DetectorFrame[] {
  return steps.map(([db, midi], i) => ({
    time: (i + 1) * HOP,
    rmsDb: db,
    hopRmsDb: db,
    rawFreq: 0,
    clarity: midi === null ? 0 : 0.95,
    voiced: midi !== null,
    freq: null,
    midi,
    octaveCorrected: false,
  }));
}

function run(steps: [number, number | null][]) {
  const s = new Stabilizer({ windowMs: WIN, hopMs: HOP });
  s.gateDb = -50;
  return frames(steps)
    .map((f) => s.push(f))
    .filter((e) => e !== null);
}

const quiet = (n: number): [number, null][] => Array.from({ length: n }, () => [-80, null]);
/** A pluck: level jump, then a slowly decaying voiced note. */
const note = (midi: number, n: number, startDb = -10, jitter = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => [startDb - i * 0.3, midi + (i % 2 ? jitter : -jitter)]);

describe('stabilizer', () => {
  it('emits once for a long ringing note', () => {
    const ev = run([...quiet(5), ...note(40, 120, -10, 0.1)]);
    expect(ev.map((e) => e.midi)).toEqual([40]);
  });

  it('emits again when the same note is plucked again', () => {
    const ev = run([...quiet(5), ...note(40, 30), ...note(40, 30, -2), ...note(40, 30, 6)]);
    // Second pluck at -2 dB after decaying from -10 to -19: a rise of more than 6 dB.
    expect(ev.map((e) => e.midi)).toEqual([40, 40, 40]);
  });

  it('a slide of more than one semitone emits the destination note only once it settles', () => {
    const slide: [number, number][] = Array.from({ length: 8 }, (_, i) => [
      -14,
      40 + (i + 1) * 0.25,
    ]);
    const ev = run([...quiet(5), ...note(40, 20), ...slide, ...note(42, 30, -16)]);
    expect(ev.map((e) => e.midi)).toEqual([40, 42]);
  });

  it('no event without an onset (note already ringing when listening starts)', () => {
    const ev = run(note(40, 60, -10).map(([, m]) => [-10, m] as [number, number]));
    expect(ev).toEqual([]);
  });

  it('a decaying note jumping to its octave harmonic does not emit', () => {
    const ev = run([...quiet(5), ...note(40, 20), ...note(52, 20, -16)]);
    expect(ev.map((e) => e.midi)).toEqual([40]);
  });

  it('frames more than 40 cents off never agree', () => {
    const ev = run([...quiet(5), ...note(40.45, 30)]);
    expect(ev).toEqual([]);
  });

  it('reports onset time from the level jump, not the detection time', () => {
    const [ev] = run([...quiet(10), ...note(40, 30)]);
    expect(ev).toBeDefined();
    expect(ev!.onsetTime).toBeCloseTo(10 * HOP, 5);
    expect(ev!.detectTime).toBeGreaterThan(ev!.onsetTime);
  });
});

describe('stabilizer on audio', () => {
  const sr = 48000;
  it('re-plucking a ringing note emits each time; ringing tail never re-emits', () => {
    const a = pluck({ midi: 28, sampleRate: sr, durationMs: 700 });
    const b = pluck({ midi: 28, sampleRate: sr, durationMs: 1500 });
    const { events } = runPipeline(concat(silence(300, sr), a, b, silence(300, sr)), sr);
    expect(events.map((e) => e.midi)).toEqual([28, 28]);
  });

  it('a sequence of different notes gives one event each, in order', () => {
    const seq = [28, 31, 33, 35, 40, 43];
    const parts = seq.map((m) => pluck({ midi: m, sampleRate: sr, durationMs: 450 }));
    const { events } = runPipeline(concat(silence(300, sr), ...parts, silence(300, sr)), sr);
    expect(events.map((e) => e.midi)).toEqual(seq);
  });
});
