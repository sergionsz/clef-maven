import type { NoteEvent } from '../audio/stabilizer';
import { sounding } from '../music/note';

/** Anything that produces note events: the mic, the computer keyboard, later Web MIDI. */
export interface InputSource {
  readonly kind: 'mic' | 'keyboard';
  onEvent(fn: (e: NoteEvent) => void): () => void;
}

const LETTER_PC: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/**
 * Development input: digits 0 to 4 choose the octave (sounding, sticky), letters a to g
 * play a note in that octave, Shift adds a sharp. "E" with octave 1 is the open low E.
 */
export class KeyboardSource implements InputSource {
  readonly kind = 'keyboard';
  octave = 2;
  onOctaveChange: ((octave: number) => void) | null = null;
  private listeners = new Set<(e: NoteEvent) => void>();
  private detach: (() => void) | null = null;
  private now: () => number;

  constructor(now: () => number = () => performance.now()) {
    this.now = now;
  }

  attach(target: Window = window): void {
    if (this.detach) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (this.handleKey(e.key, e.shiftKey)) e.preventDefault();
    };
    target.addEventListener('keydown', onKey);
    this.detach = () => target.removeEventListener('keydown', onKey);
  }

  dispose(): void {
    this.detach?.();
    this.detach = null;
    this.listeners.clear();
  }

  /** Returns true if the key was used. */
  handleKey(key: string, shift: boolean): boolean {
    if (/^[0-4]$/.test(key)) {
      this.octave = Number(key);
      this.onOctaveChange?.(this.octave);
      return true;
    }
    const pc = LETTER_PC[key.toLowerCase()];
    if (pc === undefined) return false;
    this.emit((this.octave + 1) * 12 + pc + (shift ? 1 : 0));
    return true;
  }

  emit(midi: number): void {
    const t = this.now();
    const ev: NoteEvent = { midi: sounding(midi), cents: 0, onsetTime: t, detectTime: t };
    for (const fn of this.listeners) fn(ev);
  }

  onEvent(fn: (e: NoteEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
