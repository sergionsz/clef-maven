import { describe, expect, it } from 'vitest';
import { parseNoteName, sounding, type WrittenMidi } from '../src/music/note';
import {
  ledgerLines,
  spellWritten,
  staffPosition,
  toWritten,
  vexKey,
  withinLedgerLimit,
} from '../src/music/staff';

const written = (name: string) => parseNoteName(name)! as WrittenMidi;
const pos = (name: string) => staffPosition(spellWritten(written(name)));

describe('staff', () => {
  it('toWritten adds an octave', () => {
    expect(toWritten(sounding(28))).toBe(40); // open E sounds E1, written E2
    expect(toWritten(sounding(23))).toBe(35); // low B sounds B0, written B1
  });

  it('staff positions from the plan', () => {
    expect(pos('E2')).toBe(-2); // first ledger line below
    expect(pos('G2')).toBe(0); // bottom line
    expect(pos('A3')).toBe(8); // top line
    expect(pos('C4')).toBe(10); // first ledger line above
    expect(pos('B2')).toBe(2);
    expect(pos('F3')).toBe(6);
  });

  it('open E string is drawn on the first ledger line below', () => {
    const p = staffPosition(spellWritten(toWritten(sounding(28))));
    expect(p).toBe(-2);
    expect(ledgerLines(p)).toBe(-1);
  });

  it('spelling: sharps and flats share a pitch but not a position', () => {
    const m = written('F#2');
    expect(spellWritten(m, 'sharps')).toEqual({ letter: 'F', accidental: '#', octave: 2 });
    expect(spellWritten(m, 'flats')).toEqual({ letter: 'G', accidental: 'b', octave: 2 });
    expect(staffPosition(spellWritten(m, 'sharps'))).toBe(-1);
    expect(staffPosition(spellWritten(m, 'flats'))).toBe(0);
  });

  it('ledger lines', () => {
    expect(ledgerLines(-1)).toBe(0); // F2, space under the staff
    expect(ledgerLines(-2)).toBe(-1); // E2
    expect(ledgerLines(-3)).toBe(-1); // D2, under the first ledger line
    expect(ledgerLines(-4)).toBe(-2); // C2
    expect(ledgerLines(-5)).toBe(-2); // B1 (low B string, written)
    expect(ledgerLines(9)).toBe(0); // B3, space above the staff
    expect(ledgerLines(10)).toBe(1); // C4
    expect(ledgerLines(12)).toBe(2); // E4
    // G4 sounds at the 24th fret of the G string, written G5.
    expect(ledgerLines(pos('G5'))).toBe(6);
    expect(withinLedgerLimit(pos('C2'), 2)).toBe(true);
    expect(withinLedgerLimit(pos('C2'), 1)).toBe(false);
    expect(withinLedgerLimit(pos('A2'), 0)).toBe(true);
  });

  it('vexflow keys', () => {
    expect(vexKey(spellWritten(written('E2')))).toBe('e/2');
    expect(vexKey(spellWritten(written('Bb2'), 'flats'))).toBe('bb/2');
    expect(vexKey(spellWritten(written('C#4')))).toBe('c#/4');
  });
});
