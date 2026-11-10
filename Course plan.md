# Course plan

Nov 10, 2026 (second version). Replaces the "Fretboard to staff" and "Find every octave" modes from the original plan (M5); "Read and play" stays as free practice. The first version (regions of 5 frets, notes added by letter, combined regions) was replaced the same day after use: levels were too long, and jumping by octave taught less than growing through neighbouring spots.

## Goal

Teach a bassist the fretboard first, then the bass clef, one note at a time, without forgetting earlier notes.

## Levels

Each level introduces exactly one new prompt. A session at level N draws from that prompt plus every prompt learned before it.

- **Fretboard stage.** One level per natural-note spot on the neck. The path starts at F on the D string (3rd fret) and grows as a patch: nearest spot first, where crossing a string counts as two frets, and ties go to the same string. So: F, E and G on the D string, then C on the A string, the open D, B on the A string, A and B on the G string, A on the D string... A 4-string with 20 frets has 50 spots.
- **Clef stage**, after the whole fretboard. One level per natural note the instrument can play, outward from the F between the clef's dots (written F3), alternating below then above: F, E, G, D, A, C, B... (21 notes on a 4-string with 20 frets).

## Prompts

- Fretboard: a note name and a string, e.g. "A on the G string". If the note occurs twice on that string (12 frets apart), the prompt also names the half of the neck ("frets 0–11" or "frets 12–20") and shades the other half.
- Clef: a note on the staff; that exact pitch anywhere on the neck counts.
- A correct answer stays on screen for 1.5 s (setting), showing where it was played.

## Spaced review

- About 4 in 10 prompts are the level's new note; the rest are earlier notes.
- Each earlier note has an interval in prompts: it doubles after a right answer and drops to 1 after a miss, so a missed note comes back within a few prompts and well-known notes come up rarely but never disappear. Intervals start from the note's history (mastered notes start at 6).
- Across sessions, notes not seen for days get a bonus, like the adaptive selector.
- Review continues into the clef stage, so fretboard spots keep coming back.

## Advancing

A level is complete when its new prompt is mastered: at least 5 tries, accuracy average at least 90%, response average under the player's target (default 2 s). The session then continues straight into the next level and says so.

The course page shows the level, the new note, maps of the fretboard and staff learned so far, a "review learned notes only" session, and a level picker to go back or skip ahead.

## Storage

- Course position: `course:v1` = { version: 2, level }. Version 1 (regions) is migrated: its stats are mapped onto spots and the course resumes at the first spot not yet mastered.
- Stats: `stats:v1:course:fb:<open string>:<fret>` and `stats:v1:course:clef:<written note>`.

## Later

Sharps and flats, as a layer after the naturals.
