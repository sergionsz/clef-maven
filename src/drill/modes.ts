import { positionsFor, type Position, type Tuning } from '../music/bass';
import {
  noteName,
  pitchClass,
  pitchClassName,
  sounding,
  type SoundingMidi,
  type WrittenMidi,
} from '../music/note';
import {
  spellWritten,
  staffPosition,
  toWritten,
  withinLedgerLimit,
  type AccidentalPref,
} from '../music/staff';

export type ModeId = 'read' | 'fret' | 'octaves';
export const MODE_IDS: ModeId[] = ['read', 'fret', 'octaves'];
export type AccidentalSetting = 'naturals' | 'sharps' | 'flats';
export type SessionLength = 20 | 50 | 100 | 'time5';
/** Seconds per prompt; 0 = off. */
export type TimeLimit = 0 | 2 | 3 | 5 | 10 | 20 | 30;

export interface ModeSettings {
  /** String indices in play (0 = lowest). */
  strings: number[];
  fretMin: number;
  fretMax: number;
  accidentals: AccidentalSetting;
  /** Max ledger lines above or below the staff, 0 to 4 (Read and play only). */
  ledgerLimit: number;
  timeLimit: TimeLimit;
  length: SessionLength;
  octaveLenient: boolean;
}

export type SettingField = 'ledgerLimit' | 'octaveLenient';

export interface ModeInfo {
  id: ModeId;
  label: string;
  description: string;
  defaults: ModeSettings;
  /** Optional settings this mode shows. */
  fields: SettingField[];
  timeLimits: TimeLimit[];
  /** Max wrong notes before the answer is revealed. */
  maxMisses: number;
}

const ALL_STRINGS = [0, 1, 2, 3, 4, 5];

export const MODES: Record<ModeId, ModeInfo> = {
  read: {
    id: 'read',
    label: 'Read and play',
    description: 'A note appears on the bass staff. Play it.',
    defaults: {
      strings: ALL_STRINGS,
      fretMin: 0,
      fretMax: 4,
      accidentals: 'naturals',
      ledgerLimit: 4,
      timeLimit: 0,
      length: 20,
      octaveLenient: false,
    },
    fields: ['ledgerLimit', 'octaveLenient'],
    timeLimits: [0, 5, 3, 2],
    maxMisses: 2,
  },
  fret: {
    id: 'fret',
    label: 'Fretboard to staff',
    description: 'A string and fret light up. Play that note, then see how it is written.',
    defaults: {
      strings: ALL_STRINGS,
      fretMin: 0,
      fretMax: 4,
      accidentals: 'naturals',
      ledgerLimit: 4,
      timeLimit: 0,
      length: 20,
      octaveLenient: false,
    },
    fields: ['octaveLenient'],
    timeLimits: [0, 5, 3, 2],
    maxMisses: 2,
  },
  octaves: {
    id: 'octaves',
    label: 'Find every octave',
    description: 'A note name appears. Play it in every octave the fret range allows.',
    defaults: {
      strings: ALL_STRINGS,
      fretMin: 0,
      fretMax: 12,
      accidentals: 'naturals',
      ledgerLimit: 4,
      timeLimit: 0,
      length: 20,
      octaveLenient: false,
    },
    fields: [],
    timeLimits: [0, 30, 20, 10],
    maxMisses: 2,
  },
};

export const FRET_PRESETS: [number, number][] = [
  [0, 4],
  [5, 9],
  [0, 12],
  [12, 17],
];

/** One thing to practise. */
export interface PoolItem {
  /** Stats key: written note ("F#3"), position ("A1:5" = A string, fret 5) or pitch class ("F#"). */
  key: string;
  /** The pitch shown (the lowest target for Find every octave). */
  midi: SoundingMidi;
  /** Every pitch that must be played to answer. */
  targets: SoundingMidi[];
  written: WrittenMidi;
  pref: AccidentalPref;
  /** Fretboard to staff: the prompted position. */
  position?: Position;
}

const BLACK = [1, 3, 6, 8, 10];
const isNatural = (m: number) => !BLACK.includes(pitchClass(m));
const prefOf = (s: ModeSettings): AccidentalPref =>
  s.accidentals === 'flats' ? 'flats' : 'sharps';
const nameStyle = (p: AccidentalPref) => (p === 'flats' ? 'flat' : 'sharp');

function activeStrings(tuning: Tuning, s: ModeSettings): number[] {
  return s.strings.filter((i) => i < tuning.strings.length);
}

/** Distinct pitches reachable on the active strings within the fret range, low to high. */
function pitchesInRange(tuning: Tuning, s: ModeSettings): number[] {
  const seen = new Set<number>();
  for (const i of activeStrings(tuning, s)) {
    for (let f = s.fretMin; f <= s.fretMax; f++) seen.add(tuning.strings[i]! + f);
  }
  return [...seen]
    .sort((a, b) => a - b)
    .filter((m) => s.accidentals !== 'naturals' || isNatural(m));
}

/** Read and play: every written note playable with these settings, low to high. */
export function buildReadPool(tuning: Tuning, s: ModeSettings): PoolItem[] {
  const pref = prefOf(s);
  return pitchesInRange(tuning, s)
    .map((m) => ({ m, written: toWritten(sounding(m)) }))
    .filter(({ written }) =>
      withinLedgerLimit(staffPosition(spellWritten(written, pref)), s.ledgerLimit),
    )
    .map(({ m, written }) => ({
      key: noteName(written, nameStyle(pref)),
      midi: sounding(m),
      targets: [sounding(m)],
      written,
      pref,
    }));
}

/** Stats key for a fretboard position, stable across tunings: open string name + fret. */
export function positionKey(tuning: Tuning, p: Position): string {
  return `${noteName(tuning.strings[p.string]!)}:${p.fret}`;
}

/** Fretboard to staff: every (string, fret) in range. Scoring is by pitch only. */
export function buildFretPool(tuning: Tuning, s: ModeSettings): PoolItem[] {
  const pref = prefOf(s);
  const out: PoolItem[] = [];
  for (const string of activeStrings(tuning, s)) {
    for (let fret = s.fretMin; fret <= s.fretMax; fret++) {
      const m = sounding(tuning.strings[string]! + fret);
      if (s.accidentals === 'naturals' && !isNatural(m)) continue;
      out.push({
        key: positionKey(tuning, { string, fret }),
        midi: m,
        targets: [m],
        written: toWritten(m),
        pref,
        position: { string, fret },
      });
    }
  }
  return out;
}

/**
 * Find every octave: one item per pitch class, targets = each octave of it in range.
 * Pitch classes with a single octave in range are left out when others have two or more.
 */
export function buildOctavePool(tuning: Tuning, s: ModeSettings): PoolItem[] {
  const pref = prefOf(s);
  const byPc = new Map<number, SoundingMidi[]>();
  for (const m of pitchesInRange(tuning, s)) {
    const pc = pitchClass(m);
    byPc.set(pc, [...(byPc.get(pc) ?? []), sounding(m)]);
  }
  const all = [...byPc.entries()].sort(([a], [b]) => a - b);
  const multi = all.filter(([, t]) => t.length >= 2);
  return (multi.length ? multi : all).map(([, targets]) => ({
    key: pitchClassName(targets[0]!, nameStyle(pref)),
    midi: targets[0]!,
    targets,
    written: toWritten(targets[0]!),
    pref,
  }));
}

export function buildPool(mode: ModeId, tuning: Tuning, s: ModeSettings): PoolItem[] {
  if (mode === 'fret') return buildFretPool(tuning, s);
  if (mode === 'octaves') return buildOctavePool(tuning, s);
  return buildReadPool(tuning, s);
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
