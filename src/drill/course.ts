/**
 * The course: levels (stage + region of the neck), notes introduced one at a time
 * stepwise from F, advancing on mastery. Pure; see "Course plan.md".
 */
import type { Tuning } from '../music/bass';
import { noteName, pitchClass, sounding, type Letter, type SoundingMidi } from '../music/note';
import { toWritten } from '../music/staff';
import { mastery, type ItemStats } from '../stats/item-stats';
import type { PoolItem } from './modes';

/** Stepwise outward from F, the note between the bass clef's dots. */
export const NOTE_ORDER: Letter[] = ['F', 'G', 'E', 'A', 'D', 'B', 'C'];
const LETTER_PC: Record<Letter, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export type Stage = 'fretboard' | 'clef';

export interface Region {
  min: number;
  max: number;
  /** True for regions made of earlier ones; these start with every note. */
  combined: boolean;
}

export interface Level {
  index: number;
  stage: Stage;
  region: Region;
}

export function regionsFor(fretCount: number): Region[] {
  const r: Region[] = [
    { min: 0, max: 4, combined: false },
    { min: 5, max: 9, combined: false },
    { min: 10, max: 14, combined: false },
    { min: 0, max: 9, combined: true },
    { min: 0, max: 14, combined: true },
  ];
  if (fretCount > 14) r.push({ min: 0, max: fretCount, combined: true });
  return r;
}

export function courseLevels(fretCount: number): Level[] {
  const regions = regionsFor(fretCount);
  const stages: Stage[] = ['fretboard', 'clef'];
  return stages.flatMap((stage, si) =>
    regions.map((region, ri) => ({ index: si * regions.length + ri, stage, region })),
  );
}

export const regionLabel = (r: Region) => `frets ${r.min}–${r.max}`;
export const stageLabel = (s: Stage) => (s === 'fretboard' ? 'Fretboard' : 'Bass clef');

export interface CourseState {
  version: 1;
  /** Index into courseLevels(). */
  level: number;
  /** How many notes of NOTE_ORDER are in play (1 to 7). */
  introduced: number;
}

export const initialCourse = (): CourseState => ({ version: 1, level: 0, introduced: 1 });

export function startOfLevel(level: Level): CourseState {
  return {
    version: 1,
    level: level.index,
    introduced: level.region.combined ? NOTE_ORDER.length : 1,
  };
}

export function migrateCourse(raw: unknown, levelCount: number): CourseState {
  const r = (raw ?? {}) as Partial<CourseState>;
  const level = Number.isInteger(r.level) ? Math.min(Math.max(0, r.level!), levelCount - 1) : 0;
  const introduced = Number.isInteger(r.introduced)
    ? Math.min(Math.max(1, r.introduced!), NOTE_ORDER.length)
    : 1;
  return { version: 1, level, introduced };
}

/** A course prompt: the item plus what the session needs to draw it. */
export interface CourseItem extends PoolItem {
  letter: Letter;
  /** Fretboard stage: the string to play on. */
  string?: number;
}

const regionKey = (r: Region) => `${r.min}-${r.max}`;

/** Every prompt of a level for the given letters. */
export function levelItems(level: Level, tuning: Tuning, letters: readonly Letter[]): CourseItem[] {
  const { min, max } = level.region;
  const out: CourseItem[] = [];
  for (const letter of letters) {
    const pc = LETTER_PC[letter];
    if (level.stage === 'fretboard') {
      tuning.strings.forEach((open, string) => {
        const frets: number[] = [];
        for (let f = min; f <= max; f++) if (pitchClass(open + f) === pc) frets.push(f);
        if (!frets.length) return;
        const targets = frets.map((f) => sounding(open + f));
        out.push({
          key: `fb:${regionKey(level.region)}:${letter}:${noteName(open)}`,
          letter,
          string,
          midi: targets[0]!,
          targets,
          written: toWritten(targets[0]!),
          pref: 'sharps',
          position: { string, fret: frets[0]! },
        });
      });
    } else {
      const pitches = new Set<number>();
      for (const open of tuning.strings) {
        for (let f = min; f <= max; f++) if (pitchClass(open + f) === pc) pitches.add(open + f);
      }
      for (const m of [...pitches].sort((a, b) => a - b)) {
        const midi = sounding(m) as SoundingMidi;
        out.push({
          key: `clef:${regionKey(level.region)}:${noteName(toWritten(midi))}`,
          letter,
          midi,
          targets: [midi],
          written: toWritten(midi),
          pref: 'sharps',
        });
      }
    }
  }
  return out;
}

export function lettersFor(state: CourseState): Letter[] {
  return NOTE_ORDER.slice(0, state.introduced);
}

export type CourseEvent =
  { kind: 'note-added'; letter: Letter } | { kind: 'level-complete'; next: Level | null };

/**
 * After an attempt: if every prompt in the level is mastered, add the next note, or
 * complete the level. Returns the new state and what happened (null if nothing).
 */
export function advance(
  state: CourseState,
  levels: Level[],
  tuning: Tuning,
  stats: Record<string, ItemStats>,
  rtTargetMs: number,
): { state: CourseState; event: CourseEvent | null } {
  const level = levels[state.level];
  if (!level) return { state, event: null };
  const items = levelItems(level, tuning, lettersFor(state));
  const allMastered =
    items.length > 0 && items.every((i) => mastery(stats[i.key], rtTargetMs) === 'mastered');
  if (!allMastered) return { state, event: null };
  if (state.introduced < NOTE_ORDER.length) {
    const next = { ...state, introduced: state.introduced + 1 };
    return { state: next, event: { kind: 'note-added', letter: NOTE_ORDER[state.introduced]! } };
  }
  const nextLevel = levels[state.level + 1] ?? null;
  return {
    state: nextLevel ? startOfLevel(nextLevel) : state,
    event: { kind: 'level-complete', next: nextLevel },
  };
}

/** Per-letter status in a level, for the course page and session header. */
export function letterStatus(
  level: Level,
  tuning: Tuning,
  letter: Letter,
  stats: Record<string, ItemStats>,
  rtTargetMs: number,
): { mastered: number; total: number } {
  const items = levelItems(level, tuning, [letter]);
  return {
    mastered: items.filter((i) => mastery(stats[i.key], rtTargetMs) === 'mastered').length,
    total: items.length,
  };
}
