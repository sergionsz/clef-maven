import { describe, expect, it } from 'vitest';
import {
  NOTE_ORDER,
  advance,
  courseLevels,
  initialCourse,
  levelItems,
  lettersFor,
  migrateCourse,
  startOfLevel,
} from '../src/drill/course';
import { TUNINGS } from '../src/music/bass';
import { noteName } from '../src/music/note';
import type { ItemStats } from '../src/stats/item-stats';

const t = TUNINGS.standard4;
const levels = courseLevels(20);
const mastered = (): ItemStats => ({
  version: 1,
  attempts: 6,
  correct: 6,
  octaveSlips: 0,
  acc: 1,
  rt: 800,
  lastSeen: 0,
});

describe('course levels', () => {
  it('fretboard stage first, then clef; single regions before combined ones', () => {
    expect(levels.map((l) => `${l.stage} ${l.region.min}-${l.region.max}`)).toEqual([
      'fretboard 0-4',
      'fretboard 5-9',
      'fretboard 10-14',
      'fretboard 0-9',
      'fretboard 0-14',
      'fretboard 0-20',
      'clef 0-4',
      'clef 5-9',
      'clef 10-14',
      'clef 0-9',
      'clef 0-14',
      'clef 0-20',
    ]);
    expect(courseLevels(14)).toHaveLength(10); // no whole-neck level beyond 0-14
  });

  it('notes are added stepwise from F', () => {
    expect(NOTE_ORDER).toEqual(['F', 'G', 'E', 'A', 'D', 'B', 'C']);
    expect(lettersFor(initialCourse())).toEqual(['F']);
  });
});

describe('level items', () => {
  it('fretboard 0-4, F: one prompt per string that has F (E string 1st fret, D string 3rd)', () => {
    const items = levelItems(levels[0]!, t, ['F']);
    expect(items.map((i) => [i.key, i.position, noteName(i.midi)])).toEqual([
      ['fb:0-4:F:E1', { string: 0, fret: 1 }, 'F1'],
      ['fb:0-4:F:D2', { string: 2, fret: 3 }, 'F2'],
    ]);
  });

  it('same note in another region is a separate record', () => {
    const items = levelItems(levels[2]!, t, ['F']); // frets 10-14
    // E string 13th fret and G string 10th fret.
    expect(items.map((i) => i.key)).toEqual(['fb:10-14:F:E1', 'fb:10-14:F:G2']);
    expect(items.map((i) => i.position!.fret)).toEqual([13, 10]);
  });

  it('combined region: a string with the note twice accepts either', () => {
    const items = levelItems(levels[5]!, t, ['F']); // frets 0-20
    const e = items.find((i) => i.key.endsWith(':E1'))!;
    expect(e.targets.map((m) => noteName(m))).toEqual(['F1', 'F2']);
  });

  it('clef stage: one prompt per written pitch in the region', () => {
    const clef04 = levels.find((l) => l.stage === 'clef' && l.region.max === 4)!;
    const items = levelItems(clef04, t, ['F']);
    expect(items.map((i) => i.key)).toEqual(['clef:0-4:F2', 'clef:0-4:F3']); // sounding F1, F2
    expect(items.every((i) => i.targets.length === 1)).toBe(true);
  });
});

describe('advancing', () => {
  it('adds the next note only when every prompt is mastered', () => {
    const s = initialCourse();
    const stats: Record<string, ItemStats> = { 'fb:0-4:F:E1': mastered() };
    expect(advance(s, levels, t, stats, 2000).event).toBeNull();
    stats['fb:0-4:F:D2'] = mastered();
    const r = advance(s, levels, t, stats, 2000);
    expect(r.event).toEqual({ kind: 'note-added', letter: 'G' });
    expect(r.state.introduced).toBe(2);
  });

  it('completes a level after all seven notes; combined regions start with all notes', () => {
    const stats: Record<string, ItemStats> = {};
    for (const i of levelItems(levels[2]!, t, NOTE_ORDER)) stats[i.key] = mastered();
    const r = advance({ version: 1, level: 2, introduced: 7 }, levels, t, stats, 2000);
    expect(r.event).toMatchObject({ kind: 'level-complete', next: { index: 3 } });
    expect(r.state).toEqual({ version: 1, level: 3, introduced: 7 });
    expect(startOfLevel(levels[1]!).introduced).toBe(1);
  });

  it('slow answers do not count as mastered', () => {
    const stats: Record<string, ItemStats> = {
      'fb:0-4:F:E1': { ...mastered(), rt: 2500 },
      'fb:0-4:F:D2': mastered(),
    };
    expect(advance(initialCourse(), levels, t, stats, 2000).event).toBeNull();
  });

  it('migration clamps bad data', () => {
    expect(migrateCourse(undefined, 12)).toEqual(initialCourse());
    expect(migrateCourse({ level: 99, introduced: 0 }, 12)).toEqual({
      version: 1,
      level: 11,
      introduced: 1,
    });
  });
});
