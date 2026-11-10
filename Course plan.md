# Course plan

Nov 10, 2026. Replaces the "Fretboard to staff" and "Find every octave" modes from the original plan (M5); "Read and play" stays as free practice.

## Goal

Teach a bassist the fretboard first, then the bass clef, one note and one region of the neck at a time. The app decides what comes next from the player's own mastery.

## Structure

The course is a list of levels. A level is a stage plus a region of the neck.

- **Fretboard stage.** The prompt is a note name and a string, for example "F, D string", with the region shaded on the fretboard. The player plays that note on that string. If the string has that note twice in the region (only possible in combined regions), either one counts.
- **Clef stage.** The prompt is a note on the bass staff (exact pitch). Any position of that pitch inside the region counts.

Regions, in order, for each stage: frets 0 to 4, 5 to 9, 10 to 14, then the combined regions 0 to 9 and 0 to 14, then the whole neck when it has more than 14 frets.

## Notes

- Notes are introduced stepwise from F, the note between the bass clef's dots: F, G, E, A, D, B, C.
- Single regions start with F alone. Combined regions start with all seven notes, since each part was already learned.
- A new note is added when every prompt in the current level is mastered. When all seven are mastered, the level is complete and the next level starts.
- The introduced-note count only goes up; a note that slips out of mastery stays in the pool and simply comes up more often (adaptive selector).
- Sharps and flats: a later layer, after the naturals.

## Mastery

Per prompt and per region (F on the D string at frets 0 to 4 is a different record from frets 10 to 14). Same rule as elsewhere: at least 5 tries, accuracy average at least 90%, response average under the player's target (default 2 s).

## Session behaviour

- A correct answer stays on screen for 1.5 s (setting), showing where it was played.
- When a note is added or a level completes, the session shows a short message and carries on with the new pool.
- The course page lists every level with its status and lets the player jump to any level (back for review, or ahead to skip).

## Storage

- Course position: `course:v1` = { version, level, introduced }. Included in export and import.
- Stats: `stats:v1:course:<item>`, item keys include stage and region.
