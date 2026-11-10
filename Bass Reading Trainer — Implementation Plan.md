# Bass Reading Trainer — Implementation Plan

Nov 10, 2026 · @Sergio

## Overview

Build a browser app that shows a note on the bass clef (or a spot on the fretboard), listens to a real bass guitar, and scores the answer by pitch, octave and speed. It replaces on-screen piano trainers: the player answers by playing, so reading, fretboard position and muscle memory are trained together.

Target: phone (iOS Safari, Android Chrome) and desktop browsers. No backend, no accounts; it runs offline as an installable PWA and keeps progress on the device.

**Success criteria**

- Detects every sounding note from B0 (30.9 Hz, 5-string low B) to G4 (392 Hz, 24th fret on the G string), through a phone mic or a USB audio interface.
- Registers a correctly played note within 250 ms of a clean attack, including the low E string.
- Never accepts a note one semitone or one octave away from the target in the fixture tests.
- A full drill session works on a phone propped on a music stand, without touching the screen between notes.

**How to work (for the implementing agent)**

1. Build milestone by milestone (see Milestones). Each one ends with its acceptance checks passing and the app deployable.
2. Pitch detection on low bass notes is the main risk. Finish Milestone 1 first and stop, so the owner can test it on his own bass before any drill UI is built.
3. Keep dependencies to those listed in this plan. Ask before adding others.
4. Put a short `CLAUDE.md` at the repo root covering the stack, commands and the note-numbering conventions from the Music model section.

## Tech stack and architecture

A static single-page app: Svelte 5 + TypeScript + Vite, with audio analysis in the browser and progress in IndexedDB. Audio flows one way, from the mic to note events; the drill engine only ever sees stable note events, never raw audio.

&#91;embedded content: audio pipeline and app modules · 9 parts\]

The fake key source emits the same note events as the mic path, so every drill can be built and tested without a bass in hand.

| Concern | Choice | Why |
| --- | --- | --- |
| UI | Svelte 5, TypeScript (strict), Vite | Small bundle, fast on phones |
| Pitch detection | `pitchy` (McLeod Pitch Method) | Handles weak fundamentals better than an FFT peak pick |
| Audio capture | Web Audio `AudioWorklet` | Steady frames off the main thread |
| Staff rendering | VexFlow | Correct ledger lines, clefs and accidentals |
| Fretboard | Hand-written SVG component | Simple geometry, full control |
| Storage | IndexedDB via `idb-keyval` | Per-note stats survive reloads |
| Offline | `vite-plugin-pwa` | Installable, works with no network |
| Tests | Vitest (unit), Playwright (smoke) | Fast loop on the music and audio logic |
| Hosting | Any static host over HTTPS (Cloudflare Pages, Netlify or GitHub Pages) | The mic requires HTTPS |

**Module layout**

- `src/audio/` — `mic.ts` (permission, `AudioContext`, input device choice), `capture.worklet.ts` (ring buffer, posts analysis frames), `detector.ts` (pitch + clarity per frame), `stabilizer.ts` (onset and note-event logic).
- `src/music/` — `note.ts` (MIDI numbers, names, frequencies), `bass.ts` (tunings, string and fret mapping), `staff.ts` (written pitch, staff position, accidentals).
- `src/drill/` — `engine.ts` (session state machine), `selector.ts` (adaptive note choice), `modes.ts` (one config object per practice mode).
- `src/stats/` — `store.ts` (read and write per-note records).
- `src/ui/` — `Staff.svelte`, `Fretboard.svelte`, `InputCheck.svelte` (tuner and level meter), `Session.svelte`, `Settings.svelte`, `Progress.svelte`.

The audio and music modules are plain TypeScript with no Svelte imports, so they can be unit-tested in Node.

## Pitch detection

Use the McLeod Pitch Method over an 85 ms window, then accept a note only after it holds steady for three frames. Low bass is hard for two reasons: a low B lasts 32 ms per cycle, so short windows cannot see it, and phone mics capture the fundamental weakly, so detectors tend to read the second harmonic an octave high.

**Capture**

- Call `getUserMedia` with `echoCancellation`, `noiseSuppression` and `autoGainControl` all set to `false`. These filters are tuned for speech and damage low notes.
- Let the user pick the input device (`enumerateDevices`), so a USB audio interface can be chosen over the built-in mic.
- Create and resume the `AudioContext` on a user tap (required on iOS). Read the real `sampleRate` (44.1 or 48 kHz) rather than assuming one.

**Analysis**

- Window: the smallest power of two covering 2.5 periods of the lowest enabled string (4096 samples at 44.1 or 48 kHz for a 5-string). Hop: 1024 samples (about 21 ms).
- Gate each frame: RMS at least 12 dB over the measured noise floor, `pitchy` clarity at least 0.9, frequency between 28 and 420 Hz. Frames failing the gate count as silence.
- Octave check: when a frame reads frequency f, test the period at 1/(f/2). If the normalised autocorrelation there is at least 0.9 of the main peak, and f/2 is not below the lowest open string, report f/2.
- Decimating the signal before analysis is allowed only if profiling on a mid-range phone shows dropped frames.

**Turning frames into note events**

1. Onset: RMS rises by 6 dB or more within two hops, or the pitch moves by more than 0.7 semitone.
2. Skip the first 35 ms after an onset (the pluck transient).
3. Emit one `NoteEvent { midi, cents, onsetTime, detectTime }` once three consecutive frames agree on the same semitone within ±40 cents. Use the median of those frames.
4. A note that keeps ringing does not emit again. The next event needs a new onset, so a ringing open string never answers the next prompt.
5. Wrong notes emit events too, so the drill can score misses.

**Calibration**

On first run and from Settings, record 1 s of silence to set the noise floor. Then ask the player to pluck each open string; store whether each string's octave was read correctly. If a string fails on the current input, the app suggests an audio interface or turns on octave-lenient scoring for that input (see Practice modes).

## Music model

Every pitch is a MIDI number of the sound the bass actually makes; the staff shows it one octave higher, because bass guitar is written an octave above where it sounds. This one rule is the most likely source of bugs, so it lives in one function and is covered by tests.

**Conventions**

- `SoundingMidi` and `WrittenMidi` are separate branded types. Audio code uses only `SoundingMidi`; staff code uses only `WrittenMidi`. `toWritten(m) = m + 12` in `music/staff.ts` is the only conversion.
- Frequency: f = 440 × 2^((m − 69) / 12). Open low E sounds as MIDI 28 (E1, 41.2 Hz) and is written as E2, on the first ledger line below the bass staff.
- A spelled note is `{ letter, accidental, octave }`. Black-key notes are spelled with sharps or flats according to the drill setting. Scoring is by pitch, so either spelling of the same pitch is correct.
- Staff position = diatonic steps from the bottom line (written G2). Settings cap ledger lines at 0 to 4 above and below.

**Fretboard**

| Instrument | Open strings, low to high (sounding) |
| --- | --- |
| 4-string (default) | E1 A1 D2 G2 |
| 4-string, drop D | D1 A1 D2 G2 |
| 5-string | B0 E1 A1 D2 G2 |
| 6-string | B0 E1 A1 D2 G2 C3 |

- A tuning is an array of open-string MIDI numbers; the note at (string, fret) is open + fret. Fret count is 20, 21 or 24 (setting).
- `positionsFor(midi, tuning, fretRange)` returns every (string, fret) that plays a pitch. Most pitches have two to four positions.
- Audio cannot tell which string was played. Scoring is by pitch only; string-specific drills are on the honour system, and the answer reveal shows every position with the prompted one highlighted.
- A left-handed setting mirrors the fretboard view.

## Practice modes and screens

Three modes ship first; all share one session loop: show a prompt, listen, judge, give feedback, move on. Reading must work from a music stand about 1.5 m away, so prompts are large and feedback is colour plus an icon.

| Mode | Prompt | Player does | After the answer |
| --- | --- | --- | --- |
| Read and play (core) | One note on the bass staff | Plays it | Fretboard flashes every position of that note |
| Fretboard to staff | A highlighted string and fret | Plays it | Staff shows how that note is written |
| Find every octave | A note name, such as F♯, and a fret range | Plays that note in every octave the range allows, any order | Fretboard shows all positions found and missed |

**Session loop rules**

- Correct note: green flash, next prompt after 400 ms.
- Wrong note: show what was played as a grey ghost note with its name, and keep the prompt. After two misses or the time limit, reveal the answer and move on; the note counts as missed.
- Octave-lenient scoring (off by default): the right letter in the wrong octave counts as correct but is logged as an octave slip. Meant for phone mics that fail the open-string test.
- The app makes no sounds by default. If a sound option is added later, ignore detection for 150 ms after each sound so the app never hears itself.
- Hold a Screen Wake Lock during a session so the phone does not dim.

**Settings (saved per mode)**

- Strings in play, fret range (e.g. 0–4, 5–9, 0–12), sharps/flats/naturals only, ledger-line limit.
- Time limit per note (off, 5 s, 3 s, 2 s) and session length (20, 50 or 100 notes, or 5 min).
- Note names as letters (C D E) or solfège (do re mi).
- Instrument (string count, tuning, fret count), left-handed view, input device, octave-lenient scoring.

**Screens**

1. Home: start the last session in one tap, or pick a mode.
2. Input check: level meter, live note name with a cents needle, open-string test, noise-floor calibration.
3. Session: large staff or fretboard prompt, a progress bar and the current streak; nothing else. Portrait and landscape.
4. Results: accuracy, median response time, the five slowest notes, octave slips.
5. Progress: a fretboard heatmap coloured by mastery of each position, plus the same on a staff.
6. Settings.

## Adaptive practice and stats

Pick each next note by weighted random, weighting notes the player gets wrong or answers slowly. Drills run in seconds, so this adapts within one session; a day-scale scheduler such as SM-2 would react too slowly.

**Per-item record**

An item is a written note in Read and play and Find every octave, and a (string, fret) pair in Fretboard to staff. Each record holds: attempts, correct, octave slips, accuracy as an exponential moving average (α = 0.3), response time as an exponential moving average, and when it was last seen.

Response time runs from the prompt appearing to the onset of the correct note, not to its detection, so detector delay is not counted against the player.

**Selection weight**

```latex
w = 1 + 3(1 - \text{acc}) + 2\,\min\!\left(\max\!\left(\frac{\text{rt}}{\text{rt}_{target}} - 1,\ 0\right),\ 2\right) + b_{new} + b_{stale}
```

- b\_new = 2 for an item never seen; b\_stale grows by 0.25 per day since last seen, up to 1.
- rt\_target defaults to 2 s and is a setting.
- Never show the same item twice in a row; when the pool has six or more items, skip anything shown in the last three prompts.

**Mastery**

- New: fewer than 5 attempts. Mastered: accuracy average at least 0.9 and response average at most rt\_target. Learning: everything else.
- When 80% of the current pool is mastered, suggest (do not force) widening the fret range or adding a string.

**Persistence**

- IndexedDB keys: `stats:v1:<mode>:<item>`, `settings:v1`, `sessions:v1` (the last 200 session summaries).
- Every stored object carries a schema version; `store.ts` has a migration function from the start.
- Settings offers JSON export and import, so progress can move between devices by hand.

## Milestones

Seven milestones, each shippable; the agent stops after Milestone 1 for a hands-on detection test before building any drill UI.

**M0 — Scaffold**

- [ ] Vite + Svelte 5 + strict TypeScript, ESLint, Prettier, Vitest, Playwright, `vite-plugin-pwa`, `CLAUDE.md`.
- [ ] CI runs lint and tests on every push; main deploys to a static host over HTTPS.

Done when: an empty app loads from its HTTPS URL on a phone, and CI is green.

**M1 — Audio input and Input check (then stop)**

- [ ] `mic.ts`, capture worklet, `detector.ts`, `stabilizer.ts`, calibration, Input check screen.
- [ ] A debug overlay (frequency, clarity, RMS, event log), shown with `?debug`.

Done when: the detector fixture tests pass (see Testing), and on the owner's bass through a phone mic, open strings and 12th-fret notes give the right note and octave in at least 19 of 20 plucks each. Any string that falls short is flagged by the open-string test.

**M2 — Music model and rendering**

- [ ] `note.ts`, `bass.ts`, `staff.ts`, `Staff.svelte`, `Fretboard.svelte`.
- [ ] A `/dev/gallery` page draws every note in range on both the staff and the fretboard.

Done when: conversion tests pass and the gallery matches the conventions in Music model.

**M3 — Read and play session**

- [ ] Session engine reading from an `InputSource` interface, with two sources: the mic, and a fake keyboard source for development (keys emit note events).
- [ ] Plain random note choice, Results screen, settings for strings, fret range, accidentals and time limit.

Done when: a 20-note session runs hands-free on a phone, and a Playwright test completes a session with the fake source.

**M4 — Adaptive practice and progress**

- [ ] `selector.ts` weights, per-item stats in IndexedDB, mastery levels, Progress screen, JSON export and import.

Done when: selector unit tests show weak and unseen items picked more often, and stats survive a reload.

**M5 — More modes and options**

- [ ] Fretboard to staff and Find every octave modes.
- [ ] Octave-lenient scoring, solfège names, left-handed view, Screen Wake Lock.

Done when: each mode completes a session with the fake source in Playwright.

**M6 — Polish**

- [ ] Offline after first load and installable, keyboard navigation, contrast checked in light and dark themes.
- [ ] Performance pass on a mid-range Android phone: no dropped analysis frames during a 5-minute session.

## Testing

Test the detector with generated bass tones before any real recordings exist, then add the owner's own recordings as fixtures. Every layer below the UI runs in Vitest without a browser.

| Layer | What to test | Pass condition |
| --- | --- | --- |
| Music model | Frequency of each open string; `toWritten`; staff positions (written E2 = first ledger line below, G2 = bottom line, A3 = top line, C4 = first ledger line above); `positionsFor`; spelling | Exact values; frequencies within 0.01 Hz |
| Detector, synthetic | Every MIDI 23–67, 500 ms plucked tone (harmonics 1–8, decaying), at 44.1 and 48 kHz; variants with the fundamental 20 dB below the 2nd harmonic, white noise at 20 dB SNR, and ±30 cents detune | Right semitone and octave, detected within 250 ms of onset; never a neighbouring semitone |
| Detector, silence | Silence, noise only, and a muted string thump | No note events |
| Stabilizer | Frame sequences: a ringing note; the same note plucked again; a slide of more than one semitone | One event per pluck; a re-pluck emits again; no event while ringing |
| Selector | Seeded random, 10,000 draws over a fixed set of stats | Pick rates within 5% of their weights; no immediate repeats |
| Real recordings | WAV clips in `test/fixtures/audio/` (each open string, 5th and 12th fret, by phone mic and by interface) | Same as synthetic |
| End to end | Playwright with the fake keyboard source; plus one run with Chrome's fake audio capture fed a WAV file | A full session completes; the WAV run reaches the right first note |

Add a `/dev/record` page in M1 that records labelled clips straight into the fixture naming scheme (e.g. `E1_open_phone.wav`), so the owner can supply real-bass fixtures in a few minutes.

## Scope and open questions

The first release trains single-note reading and fretboard position only; anything involving rhythm, chords or other people's devices waits.

**Out of scope**

- Accounts, cloud sync or any backend.
- Rhythm reading, chords and double stops, tab notation, instruments other than bass guitar.

**Stretch goals (after M6)**

- A Web MIDI input source, so a pitch-to-MIDI converter can replace the mic. The `InputSource` interface makes this small; note that Safari has no Web MIDI.
- Read-ahead mode: a line of 4 to 8 notes played in order, for sight-reading.
- Key-signature drills, scale and interval drills, treble and tenor clef.

**Open questions for the owner**

- [ ] Svelte, as planned, or React to match other projects?
- [ ] Default instrument: 4-string in E, or 5-string?
- [ ] Main phone: iPhone or Android? iOS Safari needs its own test pass for mic setup.
- [ ] Preferred static host, and a name for the app.
