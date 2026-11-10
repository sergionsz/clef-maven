import { describe, expect, it } from 'vitest';
import {
  advance,
  clefPath,
  courseLevels,
  firstUnmastered,
  fretboardPath,
  initialCourse,
  isV1Course,
  levelPool,
  migrateCourse,
  migrateV1Stats,
  startString,
} from '../src/drill/course';
import { SpacedSelector } from '../src/drill/selector';
import { TUNINGS } from '../src/music/bass';
import { noteName } from '../src/music/note';
import { toWritten } from '../src/music/staff';
import type { ItemStats } from '../src/stats/item-stats';
import { rng } from './synth';

const t = TUNINGS.standard4;
const mastered = (): ItemStats => ({
  version: 1,
  attempts: 6,
  correct: 6,
  octaveSlips: 0,
  acc: 1,
  rt: 800,
  lastSeen: Date.now(),
});
const label = (p: { string: number; fret: number }) =>
  `${noteName(t.strings[p.string]!).replace(/\d/, '')}${p.fret}:${noteName(t.strings[p.string]! + p.fret)}`;

describe('fretboard path', () => {
  const path = fretboardPath(t, 20);

  it('starts with F on the D string, then E and G on the same string', () => {
    expect(path.slice(0, 3).map(label)).toEqual(['D3:F2', 'D2:E2', 'D5:G2']);
  });

  it('grows as a patch: nearby strings before far up the neck', () => {
    const first10 = path.slice(0, 10);
    expect(first10.every((p) => p.fret <= 7)).toBe(true);
    expect(new Set(first10.map((p) => p.string)).size).toBeGreaterThan(1);
    // C on the A string (3rd fret) comes early.
    expect(path.slice(0, 5).map(label)).toContain('A3:C2');
  });

  it('covers every natural spot exactly once', () => {
    const keys = path.map((p) => `${p.string}:${p.fret}`);
    expect(new Set(keys).size).toBe(keys.length);
    let naturals = 0;
    for (const open of t.strings) {
      for (let f = 0; f <= 20; f++) if (!noteName(open + f).includes('#')) naturals++;
    }
    expect(path).toHaveLength(naturals);
  });

  it('starts on the D string in 5-string and drop-D tunings too', () => {
    expect(noteName(TUNINGS.standard5.strings[startString(TUNINGS.standard5)]!)).toBe('D2');
    expect(noteName(TUNINGS.dropD4.strings[startString(TUNINGS.dropD4)]!)).toBe('D2');
  });
});

describe('fretboard prompts with a twin 12 frets away', () => {
  it('name the half of the neck; unique spots do not', () => {
    const levels = courseLevels(t, 20);
    const byKey = (k: string) => levels.find((l) => l.item.key === k)!.item;
    expect(byKey('fb:G2:2').zone).toEqual({ min: 0, max: 11 }); // A also at fret 14
    expect(byKey('fb:G2:14').zone).toEqual({ min: 12, max: 20 });
    expect(byKey('fb:D2:10').zone).toBeUndefined(); // C: no twin within 20 frets
  });
});

describe('clef path', () => {
  it('outward from the F between the dots, below first', () => {
    const path = clefPath(t, 20).map((m) => noteName(toWritten(m)));
    expect(path.slice(0, 7)).toEqual(['F3', 'E3', 'G3', 'D3', 'A3', 'C3', 'B3']);
  });
  it('covers every natural the instrument can play', () => {
    const path = clefPath(t, 20);
    expect(new Set(path).size).toBe(path.length);
    expect(Math.min(...path)).toBe(28); // open E
    expect(Math.max(...path)).toBe(62); // D on the G string, 19th fret (20th is D#)
  });
});

describe('levels and advancing', () => {
  const levels = courseLevels(t, 20);

  it('fretboard levels first, then clef; each adds one prompt', () => {
    expect(levels[0]!.item.key).toBe('fb:D2:3');
    const firstClef = fretboardPath(t, 20).length;
    expect(levels[firstClef - 1]!.stage).toBe('fretboard');
    expect(levels[firstClef]!.stage).toBe('clef');
    expect(levels[firstClef]!.item.key).toBe('clef:F3');
    expect(levelPool(levels, 2).map((i) => i.key)).toEqual(['fb:D2:3', 'fb:D2:2', 'fb:D2:5']);
  });

  it('advances once the new prompt is mastered', () => {
    const stats: Record<string, ItemStats> = {};
    expect(advance(initialCourse(), levels, stats, 2000).event).toBeNull();
    stats['fb:D2:3'] = mastered();
    const r = advance(initialCourse(), levels, stats, 2000);
    expect(r.state.level).toBe(1);
    expect(r.event).toMatchObject({ kind: 'level-complete', learned: { key: 'fb:D2:3' } });
  });

  it('state migration: v1 or junk restarts, v2 is clamped', () => {
    expect(isV1Course({ version: 1, level: 3, introduced: 2 })).toBe(true);
    expect(migrateCourse({ version: 1, level: 3, introduced: 2 }, levels.length)).toEqual(
      initialCourse(),
    );
    expect(migrateCourse({ version: 2, level: 999 }, levels.length).level).toBe(levels.length - 1);
  });

  it('v1 stats carry over to spots, and the course resumes at the first unmastered level', () => {
    const v1 = {
      'fb:0-4:F:D2': mastered(), // F on D string, frets 0-4 -> fret 3
      'fb:0-4:F:E1': mastered(), // F on E string -> fret 1
      'clef:0-4:F3': mastered(),
    };
    const migrated = migrateV1Stats(v1, t);
    expect(Object.keys(migrated).sort()).toEqual(['clef:F3', 'fb:D2:3', 'fb:E1:1']);
    expect(firstUnmastered(levels, migrated, 2000)).toBe(1); // E on the D string is next
  });
});

describe('spaced selector', () => {
  const levels = courseLevels(t, 20);
  const pool = levelPool(levels, 9); // 10 prompts, the last is new
  const newKey = levels[9]!.item.key;
  const stats: Record<string, ItemStats> = {};
  for (const i of pool.slice(0, 9)) stats[i.key] = mastered();

  it('about 4 in 10 prompts are the new note; never the same prompt twice in a row', () => {
    const sel = new SpacedSelector(stats, 2000, () => newKey, rng(11));
    const recent: string[] = [];
    let fresh = 0;
    for (let i = 0; i < 2000; i++) {
      const it = sel.next(pool, recent);
      expect(it.key).not.toBe(recent[recent.length - 1]);
      if (it.key === newKey) fresh++;
      sel.result(it.key, true);
      recent.push(it.key);
    }
    expect(fresh / 2000).toBeGreaterThan(0.35);
    expect(fresh / 2000).toBeLessThan(0.55);
  });

  it('every earlier note keeps coming back, and a missed one returns soon', () => {
    const sel = new SpacedSelector(stats, 2000, () => newKey, rng(4));
    const recent: string[] = [];
    const seen = new Set<string>();
    const target = pool[0]!.key;
    let missedAt = -1;
    let backAfter = -1;
    for (let i = 0; i < 200; i++) {
      const it = sel.next(pool, recent);
      seen.add(it.key);
      const wrong = it.key === target && missedAt < 0 && i > 20;
      if (wrong) missedAt = i;
      else if (it.key === target && missedAt >= 0 && backAfter < 0) backAfter = i - missedAt;
      sel.result(it.key, !wrong);
      recent.push(it.key);
    }
    expect(seen.size).toBe(pool.length);
    expect(missedAt).toBeGreaterThan(0);
    expect(backAfter).toBeGreaterThan(0);
    expect(backAfter).toBeLessThanOrEqual(6);
  });

  it('intervals double on success and reset on a miss', () => {
    const sel = new SpacedSelector(stats, 2000, () => newKey);
    const k = pool[0]!.key;
    expect(sel.intervalOf(k)).toBe(6); // mastered items start spaced out
    sel.result(k, true);
    expect(sel.intervalOf(k)).toBe(12);
    sel.result(k, false);
    expect(sel.intervalOf(k)).toBe(1);
  });
});
