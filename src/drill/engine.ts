import type { NoteEvent } from '../audio/stabilizer';
import type { SoundingMidi } from '../music/note';
import type { Selector } from './selector';
import type { SessionLength } from './modes';

export interface EngineDeps {
  now(): number;
  schedule(fn: () => void, ms: number): () => void;
}

export const browserDeps: EngineDeps = {
  now: () => performance.now(),
  schedule: (fn, ms) => {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
};

/** A prompt: answered once every target pitch has been played (any order). */
export interface Prompted {
  key: string;
  targets: readonly SoundingMidi[];
}

export interface EngineConfig<T extends Prompted> {
  pool: readonly T[];
  selector: Selector<T>;
  length: SessionLength;
  /** Per-note time limit, ms; 0 = none. */
  timeLimitMs: number;
  octaveLenient: boolean;
  maxMisses?: number;
  /** Pause after a correct answer before the next prompt. */
  nextDelayMs?: number;
  /** How long a revealed answer stays up. */
  revealMs?: number;
}

export type Phase = 'ready' | 'prompt' | 'correct' | 'revealed' | 'done';

export interface Attempt<T> {
  item: T;
  shownAt: number;
  result: 'correct' | 'missed';
  /** Prompt shown to the onset of the correct note, ms (null if missed). */
  responseMs: number | null;
  wrong: SoundingMidi[];
  /** Right letter, wrong octave, accepted under octave-lenient scoring. */
  octaveSlip: boolean;
  timedOut: boolean;
  /** Targets played before the prompt ended. */
  found: SoundingMidi[];
}

export interface EngineState<T> {
  phase: Phase;
  current: T | null;
  shownAt: number;
  /** When the per-note time limit runs out (null if none). */
  deadline: number | null;
  /** Last wrong note played for the current prompt. */
  ghost: SoundingMidi | null;
  /** Targets of the current prompt already played. */
  found: SoundingMidi[];
  misses: number;
  streak: number;
  bestStreak: number;
  attempts: Attempt<T>[];
  startedAt: number;
  /** For timed sessions, when the session ends. */
  endsAt: number | null;
  /** Number of prompts in a counted session (null for timed). */
  total: number | null;
}

export const TIMED_SESSION_MS = 5 * 60 * 1000;

export class SessionEngine<T extends Prompted> {
  state: EngineState<T>;
  private cfg: Required<EngineConfig<T>>;
  private deps: EngineDeps;
  private listeners = new Set<(s: EngineState<T>) => void>();
  private cancelTimer: (() => void) | null = null;
  private recent: string[] = [];
  private wrong: SoundingMidi[] = [];

  constructor(config: EngineConfig<T>, deps: EngineDeps = browserDeps) {
    if (config.pool.length === 0) throw new Error('No notes match these settings');
    this.cfg = { maxMisses: 2, nextDelayMs: 400, revealMs: 2000, ...config };
    this.deps = deps;
    this.state = {
      phase: 'ready',
      current: null,
      shownAt: 0,
      deadline: null,
      ghost: null,
      found: [],
      misses: 0,
      streak: 0,
      bestStreak: 0,
      attempts: [],
      startedAt: 0,
      endsAt: null,
      total: typeof config.length === 'number' ? config.length : null,
    };
  }

  onChange(fn: (s: EngineState<T>) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  start(): void {
    const now = this.deps.now();
    this.state.startedAt = now;
    this.state.endsAt = this.cfg.length === 'time5' ? now + TIMED_SESSION_MS : null;
    this.prompt();
  }

  /** Ends the session now; the current unanswered prompt is not counted. */
  stop(): void {
    this.clearTimer();
    this.state.phase = 'done';
    this.state.current = null;
    this.emit();
  }

  input(ev: NoteEvent): void {
    const s = this.state;
    if (s.phase !== 'prompt' || !s.current) return;
    // A note plucked before this prompt appeared (late detection, or still ringing) is not an answer.
    if (ev.onsetTime < s.shownAt) return;
    const targets = s.current.targets;
    if (targets.includes(ev.midi)) {
      // A target already found (e.g. plucked again) is neither progress nor a mistake.
      if (s.found.includes(ev.midi)) return;
      s.found = [...s.found, ev.midi];
      if (s.found.length === targets.length) {
        this.finish('correct', Math.max(0, ev.onsetTime - s.shownAt), false, false);
      } else this.emit();
      return;
    }
    const single = targets.length === 1 ? targets[0]! : null;
    if (single !== null && this.cfg.octaveLenient && (ev.midi - single) % 12 === 0) {
      s.found = [single];
      this.finish('correct', Math.max(0, ev.onsetTime - s.shownAt), true, false);
      return;
    }
    s.ghost = ev.midi;
    s.misses++;
    this.wrong.push(ev.midi);
    if (s.misses >= this.cfg.maxMisses) this.finish('missed', null, false, false);
    else this.emit();
  }

  private prompt(): void {
    const s = this.state;
    const now = this.deps.now();
    if (this.isOver(now)) {
      s.phase = 'done';
      s.current = null;
      this.emit();
      return;
    }
    const item = this.cfg.selector.next(this.cfg.pool, this.recent);
    this.recent.push(item.key);
    if (this.recent.length > 3) this.recent.shift();
    s.current = item;
    s.phase = 'prompt';
    s.shownAt = now;
    s.ghost = null;
    s.found = [];
    s.misses = 0;
    this.wrong = [];
    s.deadline = this.cfg.timeLimitMs > 0 ? now + this.cfg.timeLimitMs : null;
    this.clearTimer();
    if (this.cfg.timeLimitMs > 0) {
      this.cancelTimer = this.deps.schedule(
        () => this.finish('missed', null, false, true),
        this.cfg.timeLimitMs,
      );
    }
    this.emit();
  }

  private finish(
    result: 'correct' | 'missed',
    responseMs: number | null,
    octaveSlip: boolean,
    timedOut: boolean,
  ): void {
    const s = this.state;
    if (!s.current || s.phase !== 'prompt') return;
    this.clearTimer();
    s.attempts.push({
      item: s.current,
      shownAt: s.shownAt,
      result,
      responseMs,
      wrong: [...this.wrong],
      octaveSlip,
      timedOut,
      found: [...s.found],
    });
    if (result === 'correct') {
      s.streak++;
      s.bestStreak = Math.max(s.bestStreak, s.streak);
      s.phase = 'correct';
    } else {
      s.streak = 0;
      s.phase = 'revealed';
    }
    s.deadline = null;
    this.emit();
    const wait = result === 'correct' ? this.cfg.nextDelayMs : this.cfg.revealMs;
    this.cancelTimer = this.deps.schedule(() => this.prompt(), wait);
  }

  private isOver(now: number): boolean {
    const s = this.state;
    if (s.total !== null) return s.attempts.length >= s.total;
    return s.endsAt !== null && now >= s.endsAt;
  }

  private clearTimer(): void {
    this.cancelTimer?.();
    this.cancelTimer = null;
  }

  private emit(): void {
    for (const fn of this.listeners) fn(this.state);
  }
}
