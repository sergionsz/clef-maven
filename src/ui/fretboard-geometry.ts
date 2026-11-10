/**
 * Fretboard drawing geometry, in SVG user units. Fret spacing is a blend of real
 * (equal-tempered) and even spacing, so high frets stay wide enough to read and tap.
 */
export interface FretboardLayout {
  width: number;
  height: number;
  nutX: number;
  endX: number;
  stringY: (string: number) => number;
  /** x of the fret wire for fret f (f = 0 is the nut). */
  fretX: (fret: number) => number;
  /** x of a note marker for a fret (open strings sit left of the nut). */
  noteX: (fret: number) => number;
  /** Mirrors x for a left-handed view. */
  mirror: (x: number) => number;
  /** y of a single inlay dot, and the two y values of a double inlay (between strings). */
  inlayY: number;
  doubleInlayY: [number, number];
}

export const INLAYS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
export const DOUBLE_INLAYS = [12, 24];

const REAL_WEIGHT = 0.6;

export function fretFraction(fret: number, fretCount: number): number {
  const real = (1 - 2 ** (-fret / 12)) / (1 - 2 ** (-fretCount / 12));
  const even = fret / fretCount;
  return REAL_WEIGHT * real + (1 - REAL_WEIGHT) * even;
}

export function layout(opts: {
  strings: number;
  fretCount: number;
  leftHanded?: boolean;
  width?: number;
  stringGap?: number;
}): FretboardLayout {
  const width = opts.width ?? 1000;
  const gap = opts.stringGap ?? 30;
  const top = 22;
  const bottom = 30; // room for fret numbers
  const nutX = 74;
  const endX = width - 14;
  const height = top + bottom + gap * (opts.strings - 1);
  const fretX = (f: number) => nutX + (endX - nutX) * fretFraction(f, opts.fretCount);
  return {
    width,
    height,
    nutX,
    endX,
    // String 0 (lowest) at the bottom, as when looking down at the bass.
    stringY: (s) => top + gap * (opts.strings - 1 - s),
    fretX,
    noteX: (f) => (f === 0 ? nutX - 28 : (fretX(f - 1) + fretX(f)) / 2),
    mirror: (x) => (opts.leftHanded ? width - x : x),
    // With an odd string count the middle is on a string, so shift half a gap.
    inlayY: top + (gap * (opts.strings - 1)) / 2 + (opts.strings % 2 ? gap / 2 : 0),
    doubleInlayY: [top + gap / 2, top + gap * (opts.strings - 1.5)],
  };
}
