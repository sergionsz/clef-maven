import { sounding, type SoundingMidi } from './note';

export type TuningId = 'standard4' | 'dropD4' | 'standard5' | 'standard6';

export interface Tuning {
  id: TuningId;
  label: string;
  /** Open strings, low to high, as sounding MIDI numbers. */
  strings: readonly SoundingMidi[];
}

const t = (...ms: number[]) => ms.map(sounding);

export const TUNINGS: Record<TuningId, Tuning> = {
  standard4: { id: 'standard4', label: '4-string (E A D G)', strings: t(28, 33, 38, 43) },
  dropD4: { id: 'dropD4', label: '4-string, drop D (D A D G)', strings: t(26, 33, 38, 43) },
  standard5: { id: 'standard5', label: '5-string (B E A D G)', strings: t(23, 28, 33, 38, 43) },
  standard6: {
    id: 'standard6',
    label: '6-string (B E A D G C)',
    strings: t(23, 28, 33, 38, 43, 48),
  },
};

export interface Position {
  /** 0 = lowest string. */
  string: number;
  fret: number;
}

export interface FretRange {
  min: number;
  max: number;
}

export function noteAt(tuning: Tuning, pos: Position): SoundingMidi {
  const open = tuning.strings[pos.string];
  if (open === undefined) throw new Error(`No string ${pos.string} in ${tuning.id}`);
  return sounding(open + pos.fret);
}

/** Every (string, fret) within the range that plays this pitch, low string first. */
export function positionsFor(
  midi: SoundingMidi,
  tuning: Tuning,
  frets: FretRange,
  strings?: readonly number[],
): Position[] {
  const out: Position[] = [];
  tuning.strings.forEach((open, string) => {
    if (strings && !strings.includes(string)) return;
    const fret = midi - open;
    if (fret >= frets.min && fret <= frets.max) out.push({ string, fret });
  });
  return out;
}

export function lowestString(tuning: Tuning): SoundingMidi {
  return tuning.strings[0]!;
}

/** Ordinal string name for prompts, e.g. "E string". */
export function stringLabel(tuning: Tuning, index: number): string {
  const open = tuning.strings[index];
  if (open === undefined) return '?';
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const low = tuning.strings.findIndex((s) => s % 12 === open % 12) !== index ? ' (high)' : '';
  return `${names[open % 12]}${low}`;
}
