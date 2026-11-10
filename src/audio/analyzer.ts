import { Detector, HOP_SIZE, windowSizeFor, type DetectorFrame } from './detector';
import { Stabilizer, type NoteEvent } from './stabilizer';

export interface AnalyzerOptions {
  sampleRate: number;
  lowestStringHz: number;
  noiseFloorDb?: number;
  hopSize?: number;
}

export interface AnalyzerOutput {
  frames: DetectorFrame[];
  events: NoteEvent[];
}

/**
 * Pure audio-to-events pipeline: feed it raw samples in any chunk size, get detector
 * frames (one per hop) and note events. Used by the mic path and by the tests.
 */
export class Analyzer {
  readonly sampleRate: number;
  readonly windowSize: number;
  readonly hopSize: number;
  readonly detector: Detector;
  readonly stabilizer: Stabilizer;

  private ring: Float32Array;
  private window: Float32Array;
  private writePos = 0;
  private filled = 0;
  private sinceHop = 0;
  private samplesSeen = 0;

  constructor(opts: AnalyzerOptions) {
    this.sampleRate = opts.sampleRate;
    this.hopSize = opts.hopSize ?? HOP_SIZE;
    // Size the window for the lowest note we may need to see (B0) so changing
    // tuning never needs a new analyzer; windowSizeFor gives 4096 at 44.1/48 kHz.
    this.windowSize = windowSizeFor(Math.min(opts.lowestStringHz, 30.87), opts.sampleRate);
    this.ring = new Float32Array(this.windowSize);
    this.window = new Float32Array(this.windowSize);
    this.detector = new Detector({
      sampleRate: opts.sampleRate,
      windowSize: this.windowSize,
      lowestStringHz: opts.lowestStringHz,
      noiseFloorDb: opts.noiseFloorDb,
    });
    const msPerSample = 1000 / opts.sampleRate;
    this.stabilizer = new Stabilizer({
      windowMs: this.windowSize * msPerSample,
      hopMs: this.hopSize * msPerSample,
    });
    this.stabilizer.gateDb = this.detector.gateDb;
  }

  set noiseFloorDb(db: number) {
    this.detector.noiseFloorDb = db;
    this.stabilizer.gateDb = this.detector.gateDb;
  }

  get noiseFloorDb(): number {
    return this.detector.noiseFloorDb;
  }

  set lowestStringHz(hz: number) {
    this.detector.lowestStringHz = hz;
  }

  /** Time of a sample index on the stream clock, ms. */
  timeOf(sampleIndex: number): number {
    return (sampleIndex * 1000) / this.sampleRate;
  }

  /**
   * Push samples. `clockOffsetMs` maps the stream clock to another clock
   * (e.g. performance.now) for the frames and events produced by this call.
   */
  push(samples: Float32Array, clockOffsetMs = 0): AnalyzerOutput {
    const out: AnalyzerOutput = { frames: [], events: [] };
    for (let i = 0; i < samples.length; i++) {
      this.ring[this.writePos] = samples[i]!;
      this.writePos = (this.writePos + 1) % this.windowSize;
      if (this.filled < this.windowSize) this.filled++;
      this.samplesSeen++;
      if (++this.sinceHop >= this.hopSize) {
        this.sinceHop = 0;
        if (this.filled < this.windowSize) continue;
        // Unroll the ring into a contiguous, oldest-first window.
        const tail = this.ring.subarray(this.writePos);
        this.window.set(tail, 0);
        this.window.set(this.ring.subarray(0, this.writePos), tail.length);
        const frame = this.detector.analyze(
          this.window,
          this.timeOf(this.samplesSeen) + clockOffsetMs,
          this.hopSize,
        );
        out.frames.push(frame);
        const ev = this.stabilizer.push(frame);
        if (ev) out.events.push(ev);
      }
    }
    return out;
  }
}
