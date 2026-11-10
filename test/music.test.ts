import { describe, expect, it } from 'vitest';
import {
  displayName,
  freqToMidi,
  midiToFreq,
  noteName,
  parseNoteName,
  sounding,
  spell,
} from '../src/music/note';
import { TUNINGS, noteAt, positionsFor } from '../src/music/bass';

describe('note', () => {
  it('open-string frequencies', () => {
    const expected: [number, number][] = [
      [23, 30.8677], // B0
      [26, 36.7081], // D1
      [28, 41.2034], // E1
      [33, 55.0], // A1
      [38, 73.4162], // D2
      [43, 97.9989], // G2
      [48, 130.8128], // C3
      [67, 391.9954], // G4, 24th fret on G
    ];
    for (const [m, f] of expected) expect(Math.abs(midiToFreq(m) - f)).toBeLessThan(0.01);
  });

  it('freqToMidi inverts midiToFreq', () => {
    for (let m = 20; m < 80; m++) expect(freqToMidi(midiToFreq(m))).toBeCloseTo(m, 9);
  });

  it('names and parsing', () => {
    expect(noteName(28)).toBe('E1');
    expect(noteName(23)).toBe('B0');
    expect(noteName(42)).toBe('F#2');
    expect(noteName(42, 'flat')).toBe('Gb2');
    expect(parseNoteName('E1')).toBe(28);
    expect(parseNoteName('F#2')).toBe(42);
    expect(parseNoteName('Fs2')).toBe(42);
    expect(parseNoteName('Bb0')).toBe(22);
    expect(parseNoteName('H2')).toBeNull();
    expect(spell(37, 'flat')).toEqual({ letter: 'D', accidental: 'b', octave: 2 });
    expect(displayName(42, { names: 'solfege' })).toBe('fa♯2');
    expect(displayName(42, { octave: false })).toBe('F♯');
  });
});

describe('bass', () => {
  it('tunings, low to high', () => {
    expect(TUNINGS.standard4.strings.map((m) => noteName(m))).toEqual(['E1', 'A1', 'D2', 'G2']);
    expect(TUNINGS.dropD4.strings.map((m) => noteName(m))).toEqual(['D1', 'A1', 'D2', 'G2']);
    expect(TUNINGS.standard5.strings.map((m) => noteName(m))).toEqual([
      'B0',
      'E1',
      'A1',
      'D2',
      'G2',
    ]);
    expect(TUNINGS.standard6.strings.map((m) => noteName(m))).toEqual([
      'B0',
      'E1',
      'A1',
      'D2',
      'G2',
      'C3',
    ]);
  });

  it('noteAt', () => {
    expect(noteAt(TUNINGS.standard4, { string: 0, fret: 5 })).toBe(33);
    expect(noteAt(TUNINGS.standard4, { string: 3, fret: 24 })).toBe(67);
  });

  it('positionsFor', () => {
    const t = TUNINGS.standard4;
    // A1: open A, or 5th fret on E.
    expect(positionsFor(sounding(33), t, { min: 0, max: 24 })).toEqual([
      { string: 0, fret: 5 },
      { string: 1, fret: 0 },
    ]);
    // D2 within frets 0-12: E string 10, A string 5, D string open.
    expect(positionsFor(sounding(38), t, { min: 0, max: 12 })).toEqual([
      { string: 0, fret: 10 },
      { string: 1, fret: 5 },
      { string: 2, fret: 0 },
    ]);
    expect(positionsFor(sounding(38), t, { min: 1, max: 12 }, [1, 2])).toEqual([
      { string: 1, fret: 5 },
    ]);
    expect(positionsFor(sounding(27), t, { min: 0, max: 24 })).toEqual([]);
  });
});
