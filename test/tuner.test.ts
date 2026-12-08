import { describe, expect, it } from 'vitest';
import { concat, pluck, silence } from './synth';
import { runPipeline } from './helpers';
import { readPitch, TunerSmoother, type TunerReading } from '../src/audio/tuner';
import { TUNINGS } from '../src/music/bass';
import { midiToFreq, noteName } from '../src/music/note';
import type { DetectorFrame } from '../src/audio/detector';

const STD4 = TUNINGS.standard4.strings;
const STD5 = TUNINGS.standard5.strings;

function frame(time: number, midi: number | null): DetectorFrame {
  const voiced = midi !== null;
  return {
    time,
    rmsDb: voiced ? -30 : -80,
    hopRmsDb: voiced ? -30 : -80,
    rawFreq: 0,
    clarity: voiced ? 0.95 : 0,
    voiced,
    freq: voiced ? midiToFreq(midi) : null,
    midi,
    octaveCorrected: false,
  };
}

function readings(samples: Float32Array, sr: number, strings = STD4): (TunerReading | null)[] {
  const t = new TunerSmoother(strings);
  return runPipeline(samples, sr).frames.map((f) => t.push(f));
}

describe('readPitch', () => {
  it('measures against the nearest open string', () => {
    expect(readPitch(28.1, STD4)).toEqual({ target: 28, cents: expect.closeTo(10, 6), string: 0 });
    // A whole semitone flat still points at the E string, so the player knows which way to turn.
    expect(readPitch(27, STD4)).toMatchObject({ target: 28, string: 0 });
    expect(readPitch(27, STD4).cents).toBeCloseTo(-100, 6);
    expect(readPitch(34.4, STD4)).toMatchObject({ target: 33, string: 1 });
  });

  it('reads chromatically away from the open strings', () => {
    // C3 (48) is far above the G string (43).
    const r = readPitch(47.8, STD4);
    expect(r).toMatchObject({ target: 48, string: null });
    expect(r.cents).toBeCloseTo(-20, 6);
  });
});

describe('TunerSmoother on synthetic plucks', () => {
  for (const sr of [44100, 48000]) {
    for (const [strings, label] of [
      [STD4, '4-string'],
      [STD5, '5-string'],
    ] as const) {
      it(`reads each open string within 2 cents (${label} @ ${sr} Hz)`, () => {
        strings.forEach((open, i) => {
          for (const cents of [-37, -12, 0, 7, 24]) {
            const tone = pluck({ midi: open, cents, sampleRate: sr, durationMs: 1200 });
            const rs = readings(concat(silence(200, sr), tone), sr, strings);
            const settled = rs.slice(-10).filter((r): r is TunerReading => r !== null);
            const what = `${noteName(open)} ${cents} cents`;
            expect(settled.length, what).toBeGreaterThan(5);
            for (const r of settled) {
              expect(r.string, what).toBe(i);
              expect(r.cents, what).toBeGreaterThan(cents - 2);
              expect(r.cents, what).toBeLessThan(cents + 2);
            }
          }
        });
      });
    }
  }

  it('holds the reading briefly after the note stops, then clears it', () => {
    const sr = 48000;
    const tone = pluck({ midi: 33, sampleRate: sr, durationMs: 800 });
    const rs = readings(concat(tone, silence(1500, sr)), sr);
    const afterNote = Math.ceil((0.8 * sr) / 1024) + 4;
    // Just after the sound stops the reading is still there, marked stale.
    const held = rs.slice(afterNote, afterNote + 8).filter((r) => r !== null);
    expect(held.length).toBeGreaterThan(0);
    expect(held.every((r) => r!.stale)).toBe(true);
    expect(rs.at(-1)).toBeNull();
  });

  it('ignores one or two stray frames at the release instead of holding them', () => {
    // Muting a string often leaves a frame or two of junk, e.g. an octave-high reading.
    for (const stray of [1, 2]) {
      const t = new TunerSmoother(STD4);
      let time = 0;
      const push = (midi: number | null) => t.push(frame((time += 21), midi));
      for (let i = 0; i < 20; i++) push(33.02);
      for (let i = 0; i < stray; i++) push(45);
      const after = [];
      for (let i = 0; i < 20; i++) after.push(push(null));
      for (const r of after.filter((r) => r !== null)) {
        expect(r.string, `${stray} stray frames`).toBe(1);
        expect(r.cents).toBeCloseTo(2, 0);
      }
    }
  });

  it('follows a new note quickly', () => {
    const sr = 48000;
    const rs = readings(
      concat(
        pluck({ midi: 28, sampleRate: sr, durationMs: 600 }),
        pluck({ midi: 38, sampleRate: sr, durationMs: 600, cents: 10 }),
      ),
      sr,
    );
    const last = rs.at(-1)!;
    expect(last.string).toBe(2);
    expect(last.cents).toBeCloseTo(10, 0);
  });
});
