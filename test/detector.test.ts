import { describe, expect, it } from 'vitest';
import { addNoise, concat, highPass, pluck, rms, silence, thump } from './synth';
import { runPipeline } from './helpers';
import { noteName } from '../src/music/note';

const RATES = [44100, 48000];
const MIDIS = Array.from({ length: 67 - 23 + 1 }, (_, i) => 23 + i);
const LEAD_MS = 300;
const MAX_LATENCY_MS = 250;

interface Variant {
  name: string;
  cents?: number;
  fundamentalDb?: number;
  oddDb?: number;
  snrDb?: number;
  /** Phone-mic model: high-pass cutoff and number of 12 dB/oct stages. */
  highPass?: [number, number];
}

const VARIANTS: Variant[] = [
  { name: 'clean' },
  { name: 'weak fundamental (-20 dB vs 2nd harmonic)', fundamentalDb: -20 },
  { name: 'white noise at 20 dB SNR', snrDb: 20 },
  { name: '+30 cents', cents: 30 },
  { name: '-30 cents', cents: -30 },
  { name: 'phone mic model (24 dB/oct high-pass at 150 Hz)', highPass: [150, 2] },
  { name: 'odd harmonics -20 dB (MPM alone reads an octave high)', oddDb: -20 },
];

function check(midi: number, sr: number, v: Variant) {
  const tone = pluck({
    midi,
    sampleRate: sr,
    cents: v.cents,
    fundamentalDb: v.fundamentalDb,
    oddDb: v.oddDb,
  });
  let signal = concat(silence(LEAD_MS, sr), tone, silence(200, sr));
  let noiseFloorDb: number | undefined;
  if (v.snrDb !== undefined) {
    const noiseRms = rms(tone) / 10 ** (v.snrDb / 20);
    addNoise(signal, noiseRms, midi);
    noiseFloorDb = 20 * Math.log10(noiseRms); // what calibration would measure
  }
  if (v.highPass) signal = highPass(signal, sr, v.highPass[0], v.highPass[1]);
  const { events } = runPipeline(signal, sr, { noiseFloorDb });
  const label = `${noteName(midi)} (${midi}) @${sr} ${v.name}`;
  expect(events.length, `${label}: expected one event`).toBe(1);
  const ev = events[0]!;
  expect(ev.midi, `${label}: got ${noteName(ev.midi)}`).toBe(midi);
  expect(ev.detectTime - LEAD_MS, `${label}: latency`).toBeLessThanOrEqual(MAX_LATENCY_MS);
}

describe('detector on synthetic plucks, MIDI 23 to 67', () => {
  for (const sr of RATES) {
    for (const v of VARIANTS) {
      it(`${v.name} @ ${sr} Hz`, () => {
        for (const midi of MIDIS) check(midi, sr, v);
      });
    }
  }
});

describe('octave check does not halve real notes', () => {
  // Fretting E2 often sets the open E1 string ringing sympathetically.
  for (const sr of RATES) {
    it(`note with the string an octave below ringing at -20 dB @ ${sr}`, () => {
      for (const low of [23, 28, 33, 38]) {
        const high = low + 12;
        const main = pluck({ midi: high, sampleRate: sr, amplitude: 0.3 });
        const symp = pluck({ midi: low, sampleRate: sr, amplitude: 0.03, durationMs: 500 });
        const mix = main.map((v, i) => v + symp[i]!);
        const { events } = runPipeline(concat(silence(LEAD_MS, sr), mix, silence(200, sr)), sr);
        expect(events.map((e) => e.midi)).toEqual([high]);
      }
    });
  }
});

describe('detector stays silent', () => {
  for (const sr of RATES) {
    it(`digital silence @ ${sr}`, () => {
      expect(runPipeline(silence(2000, sr), sr).events).toEqual([]);
    });
    it(`noise only @ ${sr}`, () => {
      const x = addNoise(silence(2000, sr), 0.01);
      expect(runPipeline(x, sr, { noiseFloorDb: -40 }).events).toEqual([]);
    });
    it(`muted string thump @ ${sr}`, () => {
      const x = concat(silence(300, sr), thump(sr), silence(300, sr));
      expect(runPipeline(x, sr).events).toEqual([]);
    });
  }
});
