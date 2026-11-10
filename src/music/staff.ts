import { spell, type SoundingMidi, type SpelledNote, type WrittenMidi, type Letter } from './note';

/**
 * Bass guitar is written an octave above where it sounds. This is the only place a
 * sounding pitch becomes a written one.
 */
export function toWritten(m: SoundingMidi): WrittenMidi {
  return (m + 12) as WrittenMidi;
}

export type AccidentalPref = 'sharps' | 'flats';

/** Spelling of a written pitch on the staff. */
export function spellWritten(m: WrittenMidi, pref: AccidentalPref = 'sharps'): SpelledNote {
  return spell(m, pref === 'sharps' ? 'sharp' : 'flat');
}

const LETTER_STEP: Record<Letter, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
/** Diatonic index of written G2, the bottom line of the bass staff. */
const BOTTOM_LINE = 2 * 7 + LETTER_STEP.G;
/** Staff positions of the five lines: 0 (G2), 2, 4, 6, 8 (A3). */
export const TOP_LINE = 8;

/**
 * Diatonic steps above the bottom line: even = line, odd = space.
 * E2 = -2 (first ledger line below), G2 = 0, A3 = 8 (top line), C4 = 10 (first ledger above).
 */
export function staffPosition(n: SpelledNote): number {
  return n.octave * 7 + LETTER_STEP[n.letter] - BOTTOM_LINE;
}

/** Number of ledger lines a note needs; negative = below the staff, positive = above. */
export function ledgerLines(position: number): number {
  if (position <= -2) return -Math.floor(-position / 2);
  if (position >= TOP_LINE + 2) return Math.floor((position - TOP_LINE) / 2);
  return 0;
}

/** True if the note needs at most `limit` ledger lines above or below. */
export function withinLedgerLimit(position: number, limit: number): boolean {
  return Math.abs(ledgerLines(position)) <= limit;
}

/** VexFlow key string for a spelled note, e.g. "f#/3". */
export function vexKey(n: SpelledNote): string {
  return `${n.letter.toLowerCase()}${n.accidental}/${n.octave}`;
}
