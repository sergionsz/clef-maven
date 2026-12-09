import { describe, expect, it } from 'vitest';
import {
  advance,
  clefAccidentalPath,
  clefPath,
  courseNoteName,
  courseLevels,
  firstUnmastered,
  fretBoxes,
  fretboardPath,
  levelPart,
  initialCourse,
  isV1Course,
  levelPool,
  migrateCourse,
  migrateV1Stats,
  SpellingSelector,
  type CourseItem,
  startString,
} from '../src/drill/course';
import { RandomSelector, SpacedSelector } from '../src/drill/selector';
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

  it('starts with F on the D string, then E on the same string, then C on the A string', () => {
    expect(path.slice(0, 3).map(label)).toEqual(['D3:F2', 'D2:E2', 'A3:C2']);
  });

  it('covers frets 0-4 first, where every pitch sits in one place, then up to 12', () => {
    const boxes = fretBoxes(20);
    expect(boxes).toEqual([
      { min: 0, max: 4 },
      { min: 5, max: 12 },
      { min: 13, max: 20 },
    ]);
    const first = path.filter((p) => p.fret <= 4);
    expect(path.slice(0, first.length)).toEqual(first);
    expect(first).toHaveLength(12); // E F G, A B C, D E F, G A B
    const pitches = first.map((p) => t.strings[p.string]! + p.fret);
    expect(new Set(pitches).size).toBe(pitches.length);
    // A on the D string (7th fret) waits for the second box.
    expect(path.findIndex((p) => label(p) === 'D7:A2')).toBeGreaterThanOrEqual(12);
    const second = path.slice(12).filter((p) => p.fret <= 12);
    expect(path.slice(12, 12 + second.length)).toEqual(second);
    const levels = courseLevels(t, 20, 'fretboard');
    expect(levelPart(levels[0]!)).toBe('Naturals, frets 0–4');
    expect(levelPart(levels[12]!)).toBe('Naturals, frets 5–12');
  });

  it('fret boxes fit short necks', () => {
    expect(fretBoxes(12)).toEqual([
      { min: 0, max: 4 },
      { min: 5, max: 12 },
    ]);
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
    const levels = courseLevels(t, 20, 'fretboard');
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

describe('sharps and flats', () => {
  const fb = courseLevels(t, 20, 'fretboard');
  const clef = courseLevels(t, 20, 'clef');
  const fbNat = fretboardPath(t, 20).length;
  const clefNat = clefPath(t, 20).length;

  it('fretboard spots: every sharp/flat spot once, growing from F on the D string', () => {
    const path = fretboardPath(t, 20, true);
    expect(path).toHaveLength(4 * 21 - fbNat);
    expect(path.every((p) => noteName(t.strings[p.string]! + p.fret).includes('#'))).toBe(true);
    // F#/Gb (fret 4) and D#/Eb (fret 1) on the D string first.
    expect(path.slice(0, 2).map(label)).toEqual(['D4:F#2', 'D1:D#2']);
  });

  it('clef: each pitch as sharp then flat, outward from F, below first', () => {
    const path = clefAccidentalPath(t, 20).map(({ midi, pref }) =>
      noteName(toWritten(midi), pref === 'flats' ? 'flat' : 'sharp'),
    );
    expect(path.slice(0, 6)).toEqual(['F#3', 'Gb3', 'D#3', 'Eb3', 'G#3', 'Ab3']);
    expect(path).toHaveLength(2 * (63 - 28 + 1 - clefNat));
  });

  it('come after the naturals in each course', () => {
    expect(fb.slice(0, fbNat).every((l) => !l.accidentals)).toBe(true);
    const a = fb[fbNat]!;
    expect(a).toMatchObject({ stage: 'fretboard', accidentals: true });
    expect(a.item.key).toBe('fb:D2:4');
    expect(courseNoteName(a.item)).toBe('F♯/G♭');
    expect(clef.slice(0, clefNat).every((l) => !l.accidentals)).toBe(true);
    const c = clef[clefNat]!;
    expect(c).toMatchObject({ stage: 'clef', accidentals: true });
    expect(c.item.key).toBe('clef:F#3');
    expect(clef[c.index + 1]!.item.key).toBe('clef:Gb3');
    expect(courseNoteName(clef[c.index + 1]!.item)).toBe('G♭3');
    expect(new Set(clef.map((l) => l.item.key)).size).toBe(clef.length);
  });

  it('a fretboard spot is prompted as either spelling, with one stats key', () => {
    const item = fb[fbNat]!.item;
    const sel = new SpellingSelector(new RandomSelector<CourseItem>(), rng(3));
    const prefs = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const x = sel.next([item], []);
      expect(x.key).toBe('fb:D2:4');
      prefs.add(x.pref);
    }
    expect(prefs).toEqual(new Set(['sharps', 'flats']));
    // Naturals and clef items keep their own spelling.
    const gb = clef.find((l) => l.item.key === 'clef:Gb3')!.item;
    expect(sel.next([gb], []).pref).toBe('flats');
  });
});

describe('levels and advancing', () => {
  const levels = courseLevels(t, 20, 'fretboard');
  const clef = courseLevels(t, 20, 'clef');
  const fbNat = fretboardPath(t, 20).length;

  it('two separate courses; each level adds one prompt of its own kind', () => {
    expect(levels[0]!.item.key).toBe('fb:D2:3');
    expect(levels.every((l) => l.stage === 'fretboard')).toBe(true);
    expect(clef[0]!.item.key).toBe('clef:F3');
    expect(clef.every((l) => l.stage === 'clef')).toBe(true);
    expect(levelPool(levels, 2).map((i) => i.key)).toEqual(['fb:D2:3', 'fb:D2:2', 'fb:A1:3']);
    expect(levelPool(clef, 1).map((i) => i.key)).toEqual(['clef:F3', 'clef:E3']);
  });

  it('advances once the new prompt is mastered', () => {
    const stats: Record<string, ItemStats> = {};
    expect(advance(0, levels, stats, 2000).event).toBeNull();
    stats['fb:D2:3'] = mastered();
    const r = advance(0, levels, stats, 2000);
    expect(r.level).toBe(1);
    expect(r.event).toMatchObject({ kind: 'level-complete', learned: { key: 'fb:D2:3' } });
  });

  it('state migration: v1 or junk restarts, v4 is clamped', () => {
    expect(isV1Course({ version: 1, level: 3, introduced: 2 })).toBe(true);
    expect(migrateCourse({ version: 1, level: 3, introduced: 2 }, t, 20)).toEqual(initialCourse());
    expect(migrateCourse('junk', t, 20)).toEqual(initialCourse());
    expect(migrateCourse({ version: 4, fretboard: 999, clef: 4 }, t, 20)).toEqual({
      version: 4,
      fretboard: levels.length - 1,
      clef: 4,
    });
  });

  it('v3 (no fret boxes) resumes at the first spot not yet introduced', () => {
    // v3's first 7 levels: F, E, G (D string 5th fret), C, open D, B (A string), A (G string).
    const r = migrateCourse({ version: 3, fretboard: 7, clef: 2 }, t, 20);
    expect(r.clef).toBe(2);
    const before = levels.slice(0, r.fretboard).map((l) => l.item.key);
    expect(before).toEqual(['fb:D2:3', 'fb:D2:2', 'fb:A1:3', 'fb:D2:0', 'fb:A1:2', 'fb:G2:2']);
    expect(levels[r.fretboard]!.item.key).toBe('fb:G2:4'); // B on the G string: new
    // Every natural introduced: straight to the first sharp/flat spot.
    expect(migrateCourse({ version: 3, fretboard: fbNat, clef: 0 }, t, 20).fretboard).toBe(fbNat);
  });

  it('the combined course (v2) splits: a clef level means the fretboard naturals were done', () => {
    expect(migrateCourse({ version: 2, level: 7 }, t, 20)).toEqual(
      migrateCourse({ version: 3, fretboard: 7, clef: 0 }, t, 20),
    );
    expect(migrateCourse({ version: 2, level: fbNat + 3 }, t, 20)).toEqual({
      version: 4,
      fretboard: fbNat, // the first sharp/flat spot
      clef: 3,
    });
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
  const levels = courseLevels(t, 20, 'fretboard');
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
