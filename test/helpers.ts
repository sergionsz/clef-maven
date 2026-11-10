import { Analyzer } from '../src/audio/analyzer';
import type { NoteEvent } from '../src/audio/stabilizer';
import type { DetectorFrame } from '../src/audio/detector';

export function runPipeline(
  samples: Float32Array,
  sampleRate: number,
  opts: { lowestStringHz?: number; noiseFloorDb?: number; chunk?: number } = {},
): { events: NoteEvent[]; frames: DetectorFrame[] } {
  const a = new Analyzer({
    sampleRate,
    lowestStringHz: opts.lowestStringHz ?? 30.87,
    noiseFloorDb: opts.noiseFloorDb,
  });
  const chunk = opts.chunk ?? 128;
  const events: NoteEvent[] = [];
  const frames: DetectorFrame[] = [];
  for (let i = 0; i < samples.length; i += chunk) {
    const out = a.push(samples.subarray(i, Math.min(samples.length, i + chunk)));
    events.push(...out.events);
    frames.push(...out.frames);
  }
  return { events, frames };
}
