/**
 * Two separate courses, each one new prompt per level, reviewed alongside everything learned
 * before in that course.
 * Fretboard: note spots on the neck, box by box (frets 0-4, 5-12, then the rest), growing
 * outward from F on the D string inside each box.
 * Bass clef: notes on the staff, growing outward from the F between the clef's dots.
 * Each teaches the naturals first, then sharps and flats.
 * Pure; see "Course plan.md".
 */
import type { Position, Tuning } from '../music/bass';
import { displayName, noteName, pitchClass, sounding, type SoundingMidi } from '../music/note';
import { toWritten, type AccidentalPref } from '../music/staff';
import { mastery, type ItemStats } from '../stats/item-stats';
import type { PoolItem } from './modes';
import type { Selector } from './selector';

export type CourseId = 'fretboard' | 'clef';
export const COURSE_IDS: CourseId[] = ['fretboard', 'clef'];
/** Kept as an alias: an item's `stage` is the course it belongs to. */
export type Stage = CourseId;

/** A course prompt. */
export interface CourseItem extends PoolItem {
  stage: Stage;
  /** True in the sharps-and-flats part of the course. */
  accidentals: boolean;
  /**
   * Spellings a prompt may use, picked at random each time it is shown (fretboard sharps and
   * flats: "F♯" or "G♭" for the same spot). See SpellingSelector.
   */
  spellings?: AccidentalPref[];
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
  accidentals: boolean;
  /** The prompt this level introduces. */
  item: CourseItem;
  /** Fretboard course: the fret box this level belongs to. */
  box?: FretBox;
}

/** A range of frets the fretboard course covers before moving up the neck. */
export interface FretBox {
  min: number;
  max: number;
}

export const boxLabel = (b: FretBox) => `frets ${b.min}–${b.max}`;

/** "Naturals", or on the fretboard "Naturals, frets 0–4". */
export const levelPart = (l: Level) =>
  l.box ? `${partLabel(l.accidentals)}, ${boxLabel(l.box)}` : partLabel(l.accidentals);

export const courseLabel = (id: CourseId) => (id === 'fretboard' ? 'Fretboard' : 'Bass clef');
/** Each course has two parts: naturals, then sharps and flats. */
export const partLabel = (accidentals: boolean) => (accidentals ? 'Sharps and flats' : 'Naturals');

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

/**
 * The fretboard course's boxes. Frets 0-4 first: with strings a fourth apart, every pitch in
 * that box sits in exactly one place, so no note has to be told apart from a twin (fret 5
 * repeats the next open string). Then up to the octave, then the rest of the neck.
 */
export function fretBoxes(fretCount: number): FretBox[] {
  return [
    { min: 0, max: 4 },
    { min: 5, max: 12 },
    { min: 13, max: fretCount },
  ]
    .map((b) => ({ min: b.min, max: Math.min(b.max, fretCount) }))
    .filter((b) => b.min <= b.max);
}

export const boxOf = (boxes: FretBox[], fret: number) =>
  boxes.find((b) => fret >= b.min && fret <= b.max)!;

/**
 * Every natural-note spot on the neck (or every sharp/flat spot): box by box (see fretBoxes),
 * and inside a box nearest to F on the start string first.
 */
export function fretboardPath(tuning: Tuning, fretCount: number, accidentals = false): Position[] {
  const boxes = fretBoxes(fretCount);
  const box = (p: Position) => boxes.indexOf(boxOf(boxes, p.fret));
  return nearestFirst(tuning, fretCount, accidentals).sort((a, b) => box(a) - box(b));
}

/** Spots nearest to F on the start string first, over the whole neck (no boxes). */
function nearestFirst(tuning: Tuning, fretCount: number, accidentals: boolean): Position[] {
  const s0 = startString(tuning);
  const f0 = START_PITCH - tuning.strings[s0]!;
  const spots: Position[] = [];
  tuning.strings.forEach((open, string) => {
    for (let fret = 0; fret <= fretCount; fret++) {
      if (isNatural(open + fret) !== accidentals) spots.push({ string, fret });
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

/**
 * Every sharp/flat pitch the instrument can play, outward from F2 by semitones, below first;
 * each pitch as its sharp spelling, then its flat spelling (F♯ and G♭ look different on the staff).
 */
export function clefAccidentalPath(
  tuning: Tuning,
  fretCount: number,
): { midi: SoundingMidi; pref: AccidentalPref }[] {
  const lo = Math.min(...tuning.strings);
  const hi = Math.max(...tuning.strings) + fretCount;
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) if (!isNatural(m)) out.push(m);
  return out
    .sort((a, b) => {
      const da = a - START_PITCH;
      const db = b - START_PITCH;
      return Math.abs(da) - Math.abs(db) || da - db;
    })
    .flatMap((m) => [
      { midi: sounding(m), pref: 'sharps' as const },
      { midi: sounding(m), pref: 'flats' as const },
    ]);
}

const letterOf = (m: number) => noteName(m).replace(/-?\d+$/, '');

export function fretboardItem(tuning: Tuning, p: Position, fretCount = 24): CourseItem {
  const m = sounding(tuning.strings[p.string]! + p.fret);
  const twin = p.fret + 12 <= fretCount || p.fret - 12 >= 0;
  const accidentals = !isNatural(m);
  return {
    key: `fb:${noteName(tuning.strings[p.string]!)}:${p.fret}`,
    stage: 'fretboard',
    accidentals,
    ...(accidentals ? { spellings: ['sharps', 'flats'] as AccidentalPref[] } : {}),
    string: p.string,
    position: p,
    zone: twin ? (p.fret < 12 ? { min: 0, max: 11 } : { min: 12, max: fretCount }) : undefined,
    midi: m,
    targets: [m],
    written: toWritten(m),
    pref: 'sharps',
  };
}

export function clefItem(m: SoundingMidi, pref: AccidentalPref = 'sharps'): CourseItem {
  return {
    key: `clef:${noteName(toWritten(m), pref === 'flats' ? 'flat' : 'sharp')}`,
    stage: 'clef',
    accidentals: !isNatural(m),
    midi: m,
    targets: [m],
    written: toWritten(m),
    pref,
  };
}

/** A course's levels: its naturals, then its sharps and flats. */
export function courseLevels(tuning: Tuning, fretCount: number, id: CourseId): Level[] {
  const boxes = fretBoxes(fretCount);
  const spots = (acc: boolean) =>
    fretboardPath(tuning, fretCount, acc).map((p) => fretboardItem(tuning, p, fretCount));
  const items =
    id === 'fretboard'
      ? [...spots(false), ...spots(true)]
      : [
          ...clefPath(tuning, fretCount).map((m) => clefItem(m)),
          ...clefAccidentalPath(tuning, fretCount).map(({ midi, pref }) => clefItem(midi, pref)),
        ];
  return items.map((item, index) => ({
    index,
    stage: item.stage,
    accidentals: item.accidentals,
    item,
    ...(item.position ? { box: boxOf(boxes, item.position.fret) } : {}),
  }));
}

/**
 * The note a prompt asks for, without octave: "F", "F♯/G♭" (a fretboard spot with two names),
 * or "G♭3" on the staff.
 */
export function courseNoteName(item: CourseItem, names: 'letters' | 'solfege' = 'letters') {
  if (item.stage === 'clef') {
    return displayName(item.written, { names, prefer: item.pref === 'flats' ? 'flat' : 'sharp' });
  }
  const one = (prefer: 'sharp' | 'flat') =>
    displayName(item.midi, { names, prefer, octave: false });
  return item.spellings ? `${one('sharp')}/${one('flat')}` : one('sharp');
}

/**
 * Wraps a selector so prompts with several spellings show one of them at random each time
 * (same stats key either way).
 */
export class SpellingSelector<T extends CourseItem> implements Selector<T> {
  constructor(
    private inner: Selector<T>,
    private random: () => number = Math.random,
  ) {}

  next(pool: readonly T[], recent: readonly string[]): T {
    const item = this.inner.next(pool, recent);
    const sp = item.spellings;
    if (!sp?.length) return item;
    return { ...item, pref: sp[Math.min(sp.length - 1, Math.floor(this.random() * sp.length))]! };
  }
}

/** Everything in play at a level: its new prompt plus every earlier one (for review). */
export function levelPool(levels: Level[], index: number): CourseItem[] {
  return levels.slice(0, index + 1).map((l) => l.item);
}

/** Each course's level: an index into courseLevels() for that course. */
export interface CourseState {
  version: 4;
  fretboard: number;
  clef: number;
}

export const initialCourse = (): CourseState => ({ version: 4, fretboard: 0, clef: 0 });

const clampLevel = (n: unknown, count: number) =>
  Number.isInteger(n) ? Math.min(Math.max(0, n as number), Math.max(0, count - 1)) : 0;

/**
 * Version 3's fretboard level, in the order it used (no fret boxes), as a level of the boxed
 * order: the first spot the player had not been introduced to yet.
 */
function unboxedToBoxed(old: number, tuning: Tuning, fretCount: number): number {
  const legacy = [
    ...nearestFirst(tuning, fretCount, false),
    ...nearestFirst(tuning, fretCount, true),
  ];
  const seen = new Set(legacy.slice(0, old).map((p) => `${p.string}:${p.fret}`));
  const levels = courseLevels(tuning, fretCount, 'fretboard');
  const i = levels.findIndex(
    (l) => !seen.has(`${l.item.position!.string}:${l.item.position!.fret}`),
  );
  return i < 0 ? Math.max(0, levels.length - 1) : i;
}

/**
 * Validates stored state. Version 3 ordered the fretboard spots without fret boxes: the level
 * becomes the first spot not yet introduced in the boxed order. Version 2 was one combined
 * course (fretboard naturals, then clef naturals): a level in the clef part means the fretboard
 * naturals were done. Version 1 (regions and note sets) restarts at 0; see migrateV1Stats.
 */
export function migrateCourse(raw: unknown, tuning: Tuning, fretCount: number): CourseState {
  const r = (raw ?? {}) as Partial<{
    version: number;
    level: number;
    fretboard: number;
    clef: number;
  }>;
  const fbCount = courseLevels(tuning, fretCount, 'fretboard').length;
  const clefCount = courseLevels(tuning, fretCount, 'clef').length;
  const v4 = (fretboard: unknown, clef: unknown): CourseState => ({
    version: 4,
    fretboard: clampLevel(fretboard, fbCount),
    clef: clampLevel(clef, clefCount),
  });
  const fromV3 = (fretboard: unknown, clef: unknown) =>
    v4(unboxedToBoxed(clampLevel(fretboard, fbCount), tuning, fretCount), clef);
  if (r.version === 4) return v4(r.fretboard, r.clef);
  if (r.version === 3) return fromV3(r.fretboard, r.clef);
  if (r.version === 2 && Number.isInteger(r.level)) {
    const fbNat = fretboardPath(tuning, fretCount).length;
    const level = Math.max(0, r.level!);
    return level < fbNat ? fromV3(level, 0) : fromV3(fbNat, level - fbNat);
  }
  return initialCourse();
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
  current: number,
  levels: Level[],
  stats: Record<string, ItemStats>,
  rtTargetMs: number,
): { level: number; event: CourseEvent | null } {
  const level = levels[current];
  if (!level || mastery(stats[level.item.key], rtTargetMs) !== 'mastered') {
    return { level: current, event: null };
  }
  const next = levels[current + 1] ?? null;
  return {
    level: next ? next.index : current,
    event: { kind: 'level-complete', learned: level.item, next },
  };
}
