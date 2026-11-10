import { describe, expect, it } from 'vitest';
import { fretFraction, layout } from '../src/ui/fretboard-geometry';

describe('fretboard geometry', () => {
  it('frets run from nut to end and get narrower', () => {
    expect(fretFraction(0, 24)).toBe(0);
    expect(fretFraction(24, 24)).toBeCloseTo(1, 9);
    const widths = Array.from(
      { length: 24 },
      (_, f) => fretFraction(f + 1, 24) - fretFraction(f, 24),
    );
    for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeLessThan(widths[i - 1]!);
    // Readable at the top: last fret at least 40% of the first.
    expect(widths[23]! / widths[0]!).toBeGreaterThan(0.4);
  });

  it('low string at the bottom; open notes left of the nut; left-handed mirrors', () => {
    const l = layout({ strings: 4, fretCount: 20 });
    expect(l.stringY(0)).toBeGreaterThan(l.stringY(3));
    expect(l.noteX(0)).toBeLessThan(l.nutX);
    expect(l.noteX(1)).toBeGreaterThan(l.nutX);
    expect(l.noteX(1)).toBeLessThan(l.fretX(1));
    const left = layout({ strings: 4, fretCount: 20, leftHanded: true });
    expect(left.mirror(l.nutX)).toBe(l.width - l.nutX);
  });
});

describe('inlays sit between strings', () => {
  for (const strings of [4, 5, 6]) {
    it(`${strings} strings`, () => {
      const l = layout({ strings, fretCount: 24, stringGap: 30 });
      const ys = Array.from({ length: strings }, (_, s) => l.stringY(s));
      for (const y of [l.inlayY, ...l.doubleInlayY]) {
        expect(ys.every((sy) => Math.abs(sy - y) >= 14)).toBe(true);
      }
    });
  }
});
