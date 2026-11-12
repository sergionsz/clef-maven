# Ideas

Things worth trying later. Not planned yet.

## Recognise the string being played

Today a fretboard prompt ("F on the D string") accepts the right pitch on any string: F2 on the A string (fret 8) or the E string (fret 13) also counts.

**Why it might work.** The same pitch sounds different on each string:

- Inharmonicity: overtones sit slightly sharp of exact multiples, more so on thicker strings and shorter vibrating lengths (higher frets). F on the E string at fret 13 should differ clearly from F on the D string at fret 3. The most reliable cue.
- Tone colour: the balance of overtones changes with string, fret and plucking point.

Research on bass and guitar (Abeßer and others) reports around 90% accuracy with features like these, but on clean direct-input recordings, not through a laptop mic in a room.

**What it would take.**

- A longer analysis window (about 0.3 s of sustained note) to measure overtone spacing. Pitch stays instant; the string verdict follows a moment later.
- Per-instrument calibration: the player plays each note on each string a few times and the app learns their bass, strings, amp and mic.
- Expect strings far apart (E vs D) to separate well and adjacent strings (A fret 8 vs D fret 3) to be harder.

**Steps.**

1. Offline experiment: record the same pitches on two or three strings, several plucks each, with `#/dev/record`; measure how well the strings separate. Test code only.
2. If they separate well: soft feedback ("✓ F, but that sounded like the A string") that does not count as a miss.
3. Only if reliable: enforce it, or offer it as a setting.

## Sharps and flats

A layer of the course after the naturals (see `Course plan.md`).

## Polish (M6 of the original plan)

Offline and installable, keyboard navigation, contrast, performance.
