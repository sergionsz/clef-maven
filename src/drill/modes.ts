import { positionsFor, type Tuning } from '../music/bass';
import { noteName, pitchClass, sounding, type SoundingMidi, type WrittenMidi } from '../music/note';
import {
  spellWritten,
  staffPosition,
  toWritten,
  withinLedgerLimit,
  type AccidentalPref,
} from '../music/staff';

export type ModeId = 'read';
export type AccidentalSetting = 'naturals' | 'sharps' | 'flats';
export type SessionLength = 20 | 50 | 100 | 'time5';
export type TimeLimit = 0 | 5 | 3 | 2;

export interface ModeSettings {
  /** String indices in play (0 = lowest). */
  strings: number[];
  fretMin: number;
  fretMax: number;
  accidentals: AccidentalSetting;
  /** Max ledger lines above or below the staff, 0 to 4. */
  ledgerLimit: number;
  /** Seconds per note; 0 = off. */
  timeLimit: TimeLimit;
  length: SessionLength;
  octaveLenient: boolean;
}

export interface ModeInfo {
  id: ModeId;
  label: string;
  description: string;
  defaults: ModeSettings;
}

export const MODES: Record<ModeId, ModeInfo> = {
  read: {
    id: 'read',
    label: 'Read and play',
    description: 'A note appears on the bass staff. Play it.',
    defaults: {
      strings: [0, 1, 2, 3, 4, 5],
      fretMin: 0,
      fretMax: 4,
      accidentals: 'naturals',
      ledgerLimit: 4,
      timeLimit: 0,
      length: 20,
      octaveLenient: false,
    },
  },
};

export const FRET_PRESETS: [number, number][] = [
  [0, 4],
  [5, 9],
  [0, 12],
  [12, 17],
];

/** One thing to practise in Read and play: a written note. */
export interface PoolItem {
  /** Stats key, e.g. "F#3" (written pitch, spelled). */
  key: string;
  midi: SoundingMidi;
  written: WrittenMidi;
  pref: AccidentalPref;
}

const isNatural = (m: number) => ![1, 3, 6, 8, 10].includes(pitchClass(m));

/** Every written note playable with these settings, low to high. */
export function buildReadPool(tuning: Tuning, s: ModeSettings): PoolItem[] {
  const pref: AccidentalPref = s.accidentals === 'flats' ? 'flats' : 'sharps';
  const strings = s.strings.filter((i) => i < tuning.strings.length);
  const seen = new Set<number>();
  for (const i of strings) {
    for (let f = s.fretMin; f <= s.fretMax; f++) seen.add(tuning.strings[i]! + f);
  }
  return [...seen]
    .sort((a, b) => a - b)
    .filter((m) => s.accidentals !== 'naturals' || isNatural(m))
    .map((m) => {
      const written = toWritten(sounding(m));
      return { m, written, pos: staffPosition(spellWritten(written, pref)) };
    })
    .filter(({ pos }) => withinLedgerLimit(pos, s.ledgerLimit))
    .map(({ m, written }) => ({
      key: noteName(written, pref === 'flats' ? 'flat' : 'sharp'),
      midi: sounding(m),
      written,
      pref,
    }));
}

/** Positions of a pitch on the whole neck, and which of them are inside the practice range. */
export function answerPositions(
  midi: SoundingMidi,
  tuning: Tuning,
  fretCount: number,
  s: Pick<ModeSettings, 'strings' | 'fretMin' | 'fretMax'>,
) {
  return positionsFor(midi, tuning, { min: 0, max: fretCount }).map((p) => ({
    ...p,
    inRange: s.strings.includes(p.string) && p.fret >= s.fretMin && p.fret <= s.fretMax,
  }));
}
