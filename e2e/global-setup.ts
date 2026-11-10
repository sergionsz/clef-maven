import fs from 'node:fs';
import path from 'node:path';
import { encodeWav } from '../src/audio/wav';
import { concat, pluck, silence } from '../test/synth';

export const FAKE_WAV = path.join(import.meta.dirname, '.tmp', 'a1-plucks.wav');

/** Writes the WAV that Chrome's fake microphone plays (loops): A1 plucks with gaps. */
export default function globalSetup() {
  const sr = 48000;
  const parts = [];
  for (let i = 0; i < 4; i++) {
    parts.push(silence(500, sr), pluck({ midi: 33, sampleRate: sr, durationMs: 900, seed: i }));
  }
  fs.mkdirSync(path.dirname(FAKE_WAV), { recursive: true });
  fs.writeFileSync(FAKE_WAV, Buffer.from(encodeWav(concat(...parts), sr)));
}
