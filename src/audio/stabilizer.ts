import { sounding, type SoundingMidi } from '../music/note';
import type { DetectorFrame } from './detector';

export interface NoteEvent {
  midi: SoundingMidi;
  /** Deviation from the semitone, cents. */
  cents: number;
  /** Estimated pluck time, ms. Response time is measured to this. */
  onsetTime: number;
  /** When the event was emitted, ms. */
  detectTime: number;
}

export interface StabilizerOptions {
  /** Duration of one analysis window, ms. */
  windowMs: number;
  /** Duration of one hop, ms. */
  hopMs: number;
  transientSkipMs?: number;
  onsetRiseDb?: number;
  pitchJumpSemitones?: number;
  agreeFrames?: number;
  agreeCents?: number;
  /** Max spread (max - min) of the agreeing frames, cents. Rejects notes passed through in a slide. */
  maxSpreadCents?: number;
}

/** Ignore further level onsets this soon after one (a single attack spans several hops). */
const ONSET_REFRACTORY_MS = 60;
/** Intervals (semitones) a decaying note can jump to when a harmonic takes over. */
const HARMONIC_JUMPS = [12, 19, 24];

type OnsetKind = 'level' | 'pitch';

/**
 * Turns detector frames into note events: one event per pluck, none while a note rings.
 */
export class Stabilizer {
  private readonly windowMs: number;
  private readonly hopMs: number;
  private readonly skipMs: number;
  private readonly riseDb: number;
  private readonly jump: number;
  private readonly need: number;
  private readonly cents: number;
  private readonly spread: number;

  private prevHopDb: number[] = [];
  private onsetTime: number | null = null;
  private onsetKind: OnsetKind = 'level';
  private emitted = false;
  private lastEmitted: number | null = null;
  private run: number[] = [];

  /** Optional gate so quiet rises above silence do not count as onsets. */
  gateDb = -Infinity;

  constructor(opts: StabilizerOptions) {
    this.windowMs = opts.windowMs;
    this.hopMs = opts.hopMs;
    this.skipMs = opts.transientSkipMs ?? 35;
    this.riseDb = opts.onsetRiseDb ?? 6;
    this.jump = opts.pitchJumpSemitones ?? 0.7;
    this.need = opts.agreeFrames ?? 3;
    this.cents = opts.agreeCents ?? 40;
    this.spread = opts.maxSpreadCents ?? 25;
  }

  reset(): void {
    this.prevHopDb = [];
    this.onsetTime = null;
    this.emitted = false;
    this.lastEmitted = null;
    this.run = [];
  }

  push(frame: DetectorFrame): NoteEvent | null {
    this.detectOnset(frame);
    this.prevHopDb.push(frame.hopRmsDb);
    if (this.prevHopDb.length > 2) this.prevHopDb.shift();

    if (this.onsetTime === null || this.emitted) return null;
    if (this.onsetKind === 'level' && frame.time - this.windowMs < this.onsetTime + this.skipMs) {
      return null;
    }
    if (!frame.voiced || frame.midi === null) {
      this.run = [];
      return null;
    }

    const semitone = Math.round(frame.midi);
    const off = (frame.midi - semitone) * 100;
    if (Math.abs(off) > this.cents) {
      this.run = [];
      return null;
    }
    const first = this.run[0];
    if (first !== undefined && Math.round(first) !== semitone) this.run = [];
    this.run.push(frame.midi);
    if (this.run.length > this.need) this.run.shift();
    if (this.run.length < this.need) return null;

    const sorted = [...this.run].sort((a, b) => a - b);
    if ((sorted[sorted.length - 1]! - sorted[0]!) * 100 > this.spread) return null;
    const median = sorted[Math.floor(sorted.length / 2)]!;
    this.emitted = true;
    this.run = [];
    // A pitch-change onset that lands back on the note already sounding is not a new note.
    if (this.onsetKind === 'pitch' && semitone === this.lastEmitted) return null;
    this.lastEmitted = semitone;
    return {
      midi: sounding(semitone),
      cents: (median - semitone) * 100,
      onsetTime: this.onsetTime,
      detectTime: frame.time,
    };
  }

  private detectOnset(frame: DetectorFrame): void {
    const recent =
      this.onsetTime !== null && frame.time - this.onsetTime < ONSET_REFRACTORY_MS + this.hopMs;
    if (this.prevHopDb.length > 0 && frame.hopRmsDb >= this.gateDb && !recent) {
      const minPrev = Math.min(...this.prevHopDb);
      if (frame.hopRmsDb - minPrev >= this.riseDb) {
        this.startOnset(frame.time - this.hopMs, 'level');
        return;
      }
    }
    if (this.emitted && frame.voiced && frame.midi !== null && this.lastEmitted !== null) {
      const diff = frame.midi - this.lastEmitted;
      const harmonic = HARMONIC_JUMPS.some((h) => Math.abs(Math.abs(diff) - h) <= this.jump);
      if (Math.abs(diff) > this.jump && !harmonic)
        this.startOnset(frame.time - this.hopMs, 'pitch');
    }
  }

  private startOnset(time: number, kind: OnsetKind): void {
    this.onsetTime = time;
    this.onsetKind = kind;
    this.emitted = false;
    this.run = [];
  }
}
