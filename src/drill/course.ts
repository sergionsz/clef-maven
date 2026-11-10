/**
 * The course: one new prompt per level, reviewed alongside everything learned before.
 * Fretboard stage: natural notes at specific spots, growing outward from F on the D string.
 * Clef stage: natural notes on the staff, growing outward from the F between the clef's dots.
 * Pure; see "Course plan.md".
 */
import type { Position, Tuning } from '../music/bass';
import { noteName, pitchClass, sounding, type Letter, type SoundingMidi } from '../music/note';
import { toWritten } from '../music/staff';
import { mastery, type ItemStats } from '../stats/item-stats';
import type { PoolItem } from './modes';

export type Stage = 'fretboard' | 'clef';

/** A course prompt. */
export interface CourseItem extends PoolItem {
  stage: Stage;
  letter: Letter;
  /** Fretboard stage: the string to play on. */
  string?: number;
  /**
   * Fretboard stage: set when the note occurs twice on the string (12 frets apart); names the
   * half of the neck the spot is in, so the prompt is unambiguous.
   */
  zone?: { min: number; max: number };
}

export interface Level {
  index: number;
  stage: Stage;
  /** The prompt this level introduces. */
  item: CourseItem;
}

export const stageLabel = (s: Stage) => (s === 'fretboard' ? 'Fretboard' : 'Bass clef');

/** Sounding F2: D string 3rd fret, written F3 (the line between the bass clef's dots). */
export const START_PITCH = 41;
const NATURAL_PCS = [0, 2, 4, 5, 7, 9, 11];
const isNatural = (m: number) => NATURAL_PCS.includes(pitchClass(m));
/** Crossing a string counts as two frets of distance: patches grow along strings first. */
const STRING_COST = 2;

/** The string the course starts on: open D2 if there is one, else the closest below F2. */
export function startString(tuning: Tuning): number {
  const d = tuning.strings.findIndex((m) => m === 38);
  if (d >= 0) return d;
  let best = 0;
  tuning.strings.forEach((m, i) => {
    if (m <= START_PITCH && m > tuning.strings[best]!) best = i;
  });
  return best;
}

/** Every natural-note spot on the neck, nearest to F on the start string first. */
export function fretboardPath(tuning: Tuning, fretCount: number): Position[] {
  const s0 = startString(tuning);
  const f0 = START_PITCH - tuning.strings[s0]!;
  const spots: Position[] = [];
  tuning.strings.forEach((open, string) => {
    for (let fret = 0; fret <= fretCount; fret++) {
      if (isNatural(open + fret)) spots.push({ string, fret });
    }
  });
  const key = (p: Position) => {
    const ds = Math.abs(p.string - s0);
    const df = Math.abs(p.fret - f0);
    return [df + STRING_COST * ds, ds === 0 ? 0 : 1, df, ds, p.string, p.fret];
  };
  return spots.sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! - kb[i]!;
    return 0;
  });
}

/** Natural index: C0 = 0, D0 = 1, ... one step per staff line or space. */
function diatonicIndex(m: number): number {
  const octave = Math.floor(m / 12) - 1;
  return octave * 7 + NATURAL_PCS.indexOf(pitchClass(m));
}

/** Every natural pitch the instrument can play, outward from F2, alternating below then above. */
export function clefPath(tuning: Tuning, fretCount: number): SoundingMidi[] {
  const lo = Math.min(...tuning.strings);
  const hi = Math.max(...tuning.strings) + fretCount;
  const start = diatonicIndex(START_PITCH);
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) if (isNatural(m)) out.push(m);
  return out
    .sort((a, b) => {
      const da = diatonicIndex(a) - start;
      const db = diatonicIndex(b) - start;
      return Math.abs(da) - Math.abs(db) || da - db;
    })
    .map(sounding);
}

const letterOf = (m: number) => noteName(m).replace(/-?\d+$/, '') as Letter;

export function fretboardItem(tuning: Tuning, p: Position, fretCount = 24): CourseItem {
  const m = sounding(tuning.strings[p.string]! + p.fret);
  const twin = p.fret + 12 <= fretCount || p.fret - 12 >= 0;
  return {
    key: `fb:${noteName(tuning.strings[p.string]!)}:${p.fret}`,
    stage: 'fretboard',
    letter: letterOf(m),
    string: p.string,
    position: p,
    zone: twin ? (p.fret < 12 ? { min: 0, max: 11 } : { min: 12, max: fretCount }) : undefined,
    midi: m,
    targets: [m],
    written: toWritten(m),
    pref: 'sharps',
  };
}

export function clefItem(m: SoundingMidi): CourseItem {
  return {
    key: `clef:${noteName(toWritten(m))}`,
    stage: 'clef',
    letter: letterOf(m),
    midi: m,
    targets: [m],
    written: toWritten(m),
    pref: 'sharps',
  };
}

export function courseLevels(tuning: Tuning, fretCount: number): Level[] {
  const items = [
    ...fretboardPath(tuning, fretCount).map((p) => fretboardItem(tuning, p, fretCount)),
    ...clefPath(tuning, fretCount).map(clefItem),
  ];
  return items.map((item, index) => ({ index, stage: item.stage, item }));
}

/** Everything in play at a level: its new prompt plus every earlier one (for review). */
export function levelPool(levels: Level[], index: number): CourseItem[] {
  return levels.slice(0, index + 1).map((l) => l.item);
}

export interface CourseState {
  version: 2;
  /** Index into courseLevels(): the level whose prompt is being learned. */
  level: number;
}

export const initialCourse = (): CourseState => ({ version: 2, level: 0 });

/** Validates stored state. Version 1 (regions and note sets) restarts at 0; see migrateV1Stats. */
export function migrateCourse(raw: unknown, levelCount: number): CourseState {
  const r = (raw ?? {}) as Partial<{ version: number; level: number }>;
  if (r.version !== 2 || !Number.isInteger(r.level)) return initialCourse();
  return { version: 2, level: Math.min(Math.max(0, r.level!), Math.max(0, levelCount - 1)) };
}

export const isV1Course = (raw: unknown) =>
  !!raw && typeof raw === 'object' && (raw as { version?: number }).version === 1;

/**
 * Carries stats over from the region-based course (v1). A v1 fretboard record
 * "fb:<min>-<max>:<letter>:<open string>" maps to every spot of that letter on that string
 * inside the region; a v1 clef record "clef:<min>-<max>:<written>" maps to "clef:<written>".
 * Records landing on the same new key keep the one with more attempts.
 */
export function migrateV1Stats(
  old: Record<string, ItemStats>,
  tuning: Tuning,
): Record<string, ItemStats> {
  const out: Record<string, ItemStats> = {};
  const put = (key: string, s: ItemStats) => {
    if (!out[key] || out[key]!.attempts < s.attempts) out[key] = s;
  };
  for (const [key, s] of Object.entries(old)) {
    const parts = key.split(':');
    const range = /^(\d+)-(\d+)$/.exec(parts[1] ?? '');
    if (!range) continue;
    const [min, max] = [Number(range[1]), Number(range[2])];
    if (parts[0] === 'clef' && parts[2]) put(`clef:${parts[2]}`, s);
    if (parts[0] === 'fb' && parts[2] && parts[3]) {
      const string = tuning.strings.findIndex((m) => noteName(m) === parts[3]);
      if (string < 0) continue;
      for (let f = min; f <= max; f++) {
        if (
          letterOf(tuning.strings[string]! + f) === parts[2] &&
          isNatural(tuning.strings[string]! + f)
        ) {
          put(`fb:${parts[3]}:${f}`, s);
        }
      }
    }
  }
  return out;
}

/** First level whose prompt is not yet mastered (used after migrating stats). */
export function firstUnmastered(
  levels: Level[],
  stats: Record<string, ItemStats>,
  rtTargetMs: number,
): number {
  const i = levels.findIndex((l) => mastery(stats[l.item.key], rtTargetMs) !== 'mastered');
  return i < 0 ? Math.max(0, levels.length - 1) : i;
}

export type CourseEvent = { kind: 'level-complete'; learned: CourseItem; next: Level | null };

/** After an attempt: once the level's new prompt is mastered, move to the next level. */
export function advance(
  state: CourseState,
  levels: Level[],
  stats: Record<string, ItemStats>,
  rtTargetMs: number,
): { state: CourseState; event: CourseEvent | null } {
  const level = levels[state.level];
  if (!level || mastery(stats[level.item.key], rtTargetMs) !== 'mastered') {
    return { state, event: null };
  }
  const next = levels[state.level + 1] ?? null;
  return {
    state: next ? { version: 2, level: next.index } : state,
    event: { kind: 'level-complete', learned: level.item, next },
  };
}
