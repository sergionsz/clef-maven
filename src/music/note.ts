/**
 * Pitch conventions (see CLAUDE.md):
 * - SoundingMidi is the pitch the bass actually makes. Audio code uses only this.
 * - WrittenMidi is what the staff shows (one octave higher). Only staff code uses it,
 *   and music/staff.ts `toWritten` is the only conversion.
 */
export type SoundingMidi = number & { readonly __brand: 'SoundingMidi' };
export type WrittenMidi = number & { readonly __brand: 'WrittenMidi' };

export const sounding = (m: number): SoundingMidi => m as SoundingMidi;

export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export type Accidental = '' | '#' | 'b';
export interface SpelledNote {
  letter: Letter;
  accidental: Accidental;
  octave: number;
}

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const LETTER_PC: Record<Letter, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function midiToFreq(m: number): number {
  return 440 * 2 ** ((m - 69) / 12);
}

/** Fractional MIDI number for a frequency. */
export function freqToMidi(f: number): number {
  return 69 + 12 * Math.log2(f / 440);
}

export function pitchClass(m: number): number {
  return ((Math.round(m) % 12) + 12) % 12;
}

export function octaveOf(m: number): number {
  return Math.floor(Math.round(m) / 12) - 1;
}

/** Name like "E1" or "F#2". */
export function noteName(m: number, prefer: 'sharp' | 'flat' = 'sharp'): string {
  const names = prefer === 'sharp' ? SHARP_NAMES : FLAT_NAMES;
  return `${names[pitchClass(m)]}${octaveOf(m)}`;
}

/** Name without octave, like "F#". */
export function pitchClassName(m: number, prefer: 'sharp' | 'flat' = 'sharp'): string {
  const names = prefer === 'sharp' ? SHARP_NAMES : FLAT_NAMES;
  return names[pitchClass(m)]!;
}

export function spell(m: number, prefer: 'sharp' | 'flat' = 'sharp'): SpelledNote {
  const name = pitchClassName(m, prefer);
  const accidental = (name[1] ?? '') as Accidental;
  return { letter: name[0] as Letter, accidental, octave: octaveOf(m) };
}

/** Parses "E1", "F#2", "Bb0" (also "Fs2" as a filename-safe sharp). Returns null if invalid. */
export function parseNoteName(s: string): number | null {
  const match = /^([A-Ga-g])(#|s|b)?(-?\d)$/.exec(s.trim());
  if (!match) return null;
  const letter = match[1]!.toUpperCase() as Letter;
  const acc = match[2] === '#' || match[2] === 's' ? 1 : match[2] === 'b' ? -1 : 0;
  const octave = Number(match[3]);
  return (octave + 1) * 12 + LETTER_PC[letter] + acc;
}

/** Cents of a frequency away from the nearest semitone, in [-50, 50). */
export function centsOff(f: number): { midi: number; cents: number } {
  const exact = freqToMidi(f);
  const midi = Math.round(exact);
  return { midi, cents: (exact - midi) * 100 };
}

const SOLFEGE: Record<Letter, string> = {
  C: 'do',
  D: 're',
  E: 'mi',
  F: 'fa',
  G: 'sol',
  A: 'la',
  B: 'si',
};

/** Display name for the UI: letters ("F#2") or solfège ("fa#2"); octave optional. */
export function displayName(
  m: number,
  opts: { names?: 'letters' | 'solfege'; prefer?: 'sharp' | 'flat'; octave?: boolean } = {},
): string {
  const sp = spell(m, opts.prefer ?? 'sharp');
  const acc = sp.accidental === '#' ? '♯' : sp.accidental === 'b' ? '♭' : '';
  const base = opts.names === 'solfege' ? SOLFEGE[sp.letter] : sp.letter;
  return `${base}${acc}${opts.octave === false ? '' : sp.octave}`;
}
