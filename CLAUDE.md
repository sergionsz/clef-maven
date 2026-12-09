# Clef Maven (Bass Reading Trainer)

Browser app that shows a note, listens to a real bass, and scores what is played.
The original plan is in `Bass Reading Trainer — Implementation Plan.md`; the course that is now
the app's main path is in `Course plan.md` (it replaced two of the plan's M5 modes).
Ideas for later are in `Ideas.md`.

## Stack

Svelte 5 (runes) + strict TypeScript + Vite 8. Pitch detection with `pitchy` (MPM).
Storage in IndexedDB via `idb-keyval`. `vite-plugin-pwa` for offline. Vitest + Playwright.
No backend. Ask before adding dependencies beyond those in the plan.

## Commands

- `npm run dev`: dev server (localhost; mic works on localhost)
- `npm run dev:phone`: HTTPS dev server on the LAN for testing on a phone (self-signed cert)
- `npm test`: unit tests (music model, detector on synthetic tones, stabilizer, real recordings)
- `npm run test:e2e`: Playwright; Chrome's fake mic plays a generated WAV of A1 plucks
- `npm run lint` / `npm run format` / `npm run check` (svelte-check) / `npm run build`

## Layout

- `src/audio/`: plain TS, no Svelte. `capture.worklet.ts` posts 1024-sample blocks;
  `analyzer.ts` (ring buffer, 4096 window, 1024 hop) runs `detector.ts` (gate, pitchy,
  octave check) then `stabilizer.ts` (onsets to `NoteEvent`s). `mic.ts` wires the browser
  side and maps times onto `performance.now()`. `tuner.ts` smooths detector frames into a tuner
  reading (median of recent frames, nearest open string, held briefly after the note dies).
- `src/music/`: plain TS. `note.ts` (MIDI, names), `bass.ts` (tunings, positions),
  `staff.ts` (written pitch, staff position, ledger lines, VexFlow keys).
- `src/drill/`: plain TS. `input.ts` (`InputSource`; `Mic` and `KeyboardSource` implement it),
  `engine.ts` (session state machine; inject `EngineDeps` for a fake clock in tests),
  `course.ts` (two separate courses, `fretboard` and `clef`, each one prompt per level, naturals
  then sharps/flats; the fretboard goes box by box, frets 0–4, 5–12, then the rest (`fretBoxes`):
  `courseLevels(tuning, frets, id)`, `fretboardPath`, `clefPath`,
  `clefAccidentalPath`, `levelPool`, `advance`, `SpellingSelector`, v1/v2/v3 migration), `modes.ts` (free-practice
  mode `read`: settings, defaults, `buildReadPool`), `selector.ts` (`RandomSelector`,
  `AdaptiveSelector` which reads the stats object live), `results.ts` (session summary).
- `src/stats/item-stats.ts`: pure per-item maths (EMA update, mastery, selection weight,
  merging spellings). `src/stats/store.ts`: IndexedDB keys `settings:v1`, `sessions:v1`,
  `stats:v1:<mode>:<item>`; every object versioned with a migration; JSON export/import.
- `src/ui/`: Svelte screens; `app.svelte.ts` holds shared state. Hash routes:
  `#/`, `#/check`, `#/tune`, `#/course/fretboard`, `#/course/clef` (`#/course` opens the fretboard), `#/play/read`, `#/progress`, `#/settings`, `#/dev/record`, `#/dev/gallery`. `?debug` shows the detector overlay.
  `Staff.svelte` (VexFlow; takes `WrittenMidi`; colours read from CSS variables, re-rendered
  on theme change) and `Fretboard.svelte` (hand-written SVG; geometry in
  `fretboard-geometry.ts`; low string at the bottom; open-string marks left of the nut).
- `test/`: Vitest. `synth.ts` generates plucked tones; `fixtures/audio/*.wav` are real clips
  named `<note>_<position>_<input>[_n].wav` (sharps as `s`, e.g. `Fs1_E2_phone.wav`).

## Note-numbering conventions (most likely source of bugs)

- Every pitch is a MIDI number of the sound the bass makes (`SoundingMidi`). Open low E is
  28 (E1, 41.2 Hz); 5-string low B is 23 (B0).
- The staff shows it one octave higher (`WrittenMidi`). `toWritten(m) = m + 12` in
  `music/staff.ts` is the only conversion. Audio code never uses `WrittenMidi`; staff code
  never uses `SoundingMidi`.
- f = 440 × 2^((m − 69) / 12). Octave numbers are scientific pitch (C4 = 60).
- Tunings are arrays of open-string `SoundingMidi`, low string first (index 0).
- Staff position = diatonic steps above the bottom line (written G2 = 0): E2 = -2 (first
  ledger below), A3 = 8 (top line), C4 = 10 (first ledger above). Even = line, odd = space.

## Detection notes

- MPM with k = 0.9 already rejects octave-high readings unless odd harmonics are almost
  gone; the extra octave check needs spectral evidence at odd multiples of f/2
  (threshold 0.03) because a note at f is also periodic at 2T. See `detector.ts`.
- Stabilizer: an event needs a new onset (level rise ≥ 6 dB over two hops, or a non-harmonic
  pitch move > 0.7 semitone), then 3 frames on one semitone within ±40 cents and with
  ≤ 25 cents spread (rejects notes passed through in a slide).

## Drill rules (engine.ts)

- Every prompt has a list of target pitches; playing any one answers it.
- Stats keys: Read and play = written note ("F#3", namespace `read`); course =
  `fb:<open string>:<fret>` (one key for both names of a sharp/flat spot) or
  `clef:<written note>` (spelled, so `clef:F#3` and `clef:Gb3` differ) (namespace `course`). Course positions
  are stored under `course:v1` as `{ version: 4, fretboard, clef }`.

- Correct: the answer stays up for `settings.holdCorrectMs` (default 1.5 s). Wrong: ghost note, prompt stays; 2 misses or the time
  limit reveal the answer for 2 s and count as missed.
- Events whose onset is before the prompt appeared are ignored (late detection, ringing notes).
- Response time = prompt shown to the onset of the correct note.
- Keyboard source (testing): digits 0 to 4 set the sounding octave, letters a to g play,
  Shift = sharp. e2e tests read targets from `.session[data-target]` / `[data-targets]`.
- e2e specs import `test` from `e2e/helpers.ts`, which fails a test on any uncaught page error.
- A Screen Wake Lock is held during a session (`ui/wake-lock.ts`).

## Stats

- Read and play items are written notes keyed by spelled name ("F#3" and "Gb3" are separate
  items). When showing a pitch, merge over `spellingKeys(written)`; never list a natural's
  key twice (that double-counts attempts).
- Stats are updated after every attempt, so the adaptive selector reacts within a session.
