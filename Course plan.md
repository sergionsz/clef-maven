# Course plan

Nov 10, 2026 (second version). Replaces the "Fretboard to staff" and "Find every octave" modes from the original plan (M5); "Read and play" stays as free practice. The first version (regions of 5 frets, notes added by letter, combined regions) was replaced the same day after use: levels were too long, and jumping by octave taught less than growing through neighbouring spots.

Nov 11, 2026: split into two separate courses, Fretboard and Bass clef, each with its own level and its own review. A session never mixes fretboard and staff prompts. Both are open from the start; Home suggests the fretboard first.

## Goal

Teach a bassist the fretboard and the bass clef, one note at a time, without forgetting earlier notes.

## Levels

Each level introduces exactly one new prompt. A session at level N of a course draws from that prompt plus every prompt learned before it in the same course.

- **Fretboard course.** One level per natural-note spot on the neck, box by box (added Dec 9, 2026): frets 0–4 first, then 5–12, then 13 to the last fret. In frets 0–4 every pitch sits in exactly one place (fret 5 repeats the next open string), so early levels never ask to tell twins apart; before, A on the D string (7th fret) came right after A on the G string (2nd fret). Inside a box the path starts nearest F on the D string (3rd fret) and grows as a patch: nearest spot first, where crossing a string counts as two frets, and ties go to the same string. So: F and E on the D string, C on the A string, the open D, B on the A string, A and B on the G string... (12 spots in frets 0–4), then G on the D string (5th fret) opens frets 5–12. A 4-string with 20 frets has 50 spots.
- **Bass clef course.** One level per natural note the instrument can play, outward from the F between the clef's dots (written F3), alternating below then above: F, E, G, D, A, C, B... (21 notes on a 4-string with 20 frets).
- **Sharps and flats** (added Nov 11, 2026), in each course after its naturals:
  - Fretboard: one level per sharp/flat spot (34 on a 4-string with 20 frets), box by box and growing from F on the D string the same way (F♯/G♭ at fret 4 first). All naturals come before any sharp or flat. Each prompt names the spot as the sharp or the flat at random ("G♭ on the D string"); one stats record per spot.
  - Clef: each spelling is its own level, since F♯3 and G♭3 sit on different lines with different signs (30 levels). Pitches go outward from F by semitones, below first; for each pitch the sharp comes first, then the flat: F♯, G♭, D♯, E♭, G♯, A♭...

So on a 4-string with 20 frets the fretboard course has 84 levels (50 + 34) and the bass clef course 51 (21 + 30).

## Prompts

- Fretboard: a note name and a string, e.g. "A on the G string". If the note occurs twice on that string (12 frets apart), the prompt also names the half of the neck ("frets 0–11" or "frets 12–20") and shades the other half.
- Clef: a note on the staff; that exact pitch anywhere on the neck counts.
- A correct answer stays on screen for 1.5 s (setting), showing where it was played.

## Spaced review

- About 4 in 10 prompts are the level's new note; the rest are earlier notes.
- Each earlier note has an interval in prompts: it doubles after a right answer and drops to 1 after a miss, so a missed note comes back within a few prompts and well-known notes come up rarely but never disappear. Intervals start from the note's history (mastered notes start at 6).
- Across sessions, notes not seen for days get a bonus, like the adaptive selector.

## Advancing

A level is complete when its new prompt is mastered: at least 5 tries, accuracy average at least 90%, response average under the player's target (default 2 s). The session then continues straight into the next level and says so.

Each course has its own page (`#/course/fretboard`, `#/course/clef`) showing the level, the new note, progress through naturals and sharps/flats, a map of what is learned (the neck or the staff), a "review learned notes only" session, and a level picker to go back or skip ahead.

## Storage

- Course position: `course:v1` = { version: 4, fretboard, clef }, one level per course. Version 3 ordered the fretboard without boxes: its level becomes the first spot of the boxed order not yet introduced. Version 2 (one combined course: fretboard naturals, then clef naturals) is split: a level in the clef part becomes that clef level, with the fretboard course moved on to its sharps and flats. Version 1 (regions) is migrated: its stats are mapped onto spots and each course resumes at its first prompt not yet mastered.
- Stats: `stats:v1:course:fb:<open string>:<fret>` and `stats:v1:course:clef:<written note>` (spelled: `clef:F#3`, `clef:Gb3`).
