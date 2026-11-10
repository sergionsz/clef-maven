import { describe, expect, it } from 'vitest';
import { decodeWav, encodeWav } from '../src/audio/wav';
import { pluck } from './synth';

describe('wav', () => {
  it('round-trips 16-bit PCM', () => {
    const x = pluck({ midi: 33, sampleRate: 48000, durationMs: 100 });
    const { samples, sampleRate } = decodeWav(encodeWav(x, 48000));
    expect(sampleRate).toBe(48000);
    expect(samples.length).toBe(x.length);
    for (let i = 0; i < x.length; i += 97) expect(samples[i]).toBeCloseTo(x[i]!, 3);
  });
});
