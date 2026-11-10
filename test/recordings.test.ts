/**
 * Real-bass fixtures: WAV clips in test/fixtures/audio/ named
 * <note>_<position>_<input>[_n].wav, e.g. E1_open_phone.wav or A1_E5_interface_2.wav
 * (record them on the #/dev/record page). Each clip should hold one pluck.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { decodeWav } from '../src/audio/wav';
import { noiseFloorFrom } from '../src/audio/calibration';
import { midiToFreq, noteName, parseNoteName } from '../src/music/note';
import { runPipeline } from './helpers';

const DIR = path.join(import.meta.dirname, 'fixtures', 'audio');
const files = fs.existsSync(DIR)
  ? fs.readdirSync(DIR).filter((f) => f.toLowerCase().endsWith('.wav'))
  : [];
const NOISE_LEAD_MS = 250;

describe.skipIf(files.length === 0)('real recordings', () => {
  for (const file of files) {
    it(file, () => {
      const expected = parseNoteName(file.split('_')[0] ?? '');
      expect(expected, `cannot parse a note from ${file}`).not.toBeNull();
      const buf = fs.readFileSync(path.join(DIR, file));
      const { samples, sampleRate } = decodeWav(
        buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
      );
      // Noise floor from the silent lead-in, as calibration would measure it.
      const lead = samples.subarray(0, Math.round((NOISE_LEAD_MS * sampleRate) / 1000));
      const floor = noiseFloorFrom(
        runPipeline(Float32Array.from([...lead, ...lead, ...lead, ...lead]), sampleRate).frames,
      );
      // Assume a 4-string in E unless the clip itself is below E1.
      const lowest = Math.min(midiToFreq(expected!), midiToFreq(28));
      const { events } = runPipeline(samples, sampleRate, {
        noiseFloorDb: floor,
        lowestStringHz: lowest,
      });
      expect(events.length, `${file}: no note detected`).toBeGreaterThan(0);
      const first = events[0]!;
      expect(noteName(first.midi), `${file}`).toBe(noteName(expected!));
      expect(first.detectTime - first.onsetTime, `${file}: latency`).toBeLessThanOrEqual(250);
      for (const e of events)
        expect(noteName(e.midi), `${file}: extra event`).toBe(noteName(expected!));
    });
  }
});
