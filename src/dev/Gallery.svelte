<script lang="ts">
  import { TUNINGS, positionsFor, type TuningId } from '../music/bass';
  import { displayName, noteName, sounding, type SoundingMidi } from '../music/note';
  import {
    ledgerLines,
    spellWritten,
    staffPosition,
    toWritten,
    type AccidentalPref,
  } from '../music/staff';
  import { app, updateSettings } from '../ui/app.svelte';
  import Staff from '../ui/Staff.svelte';
  import Fretboard, { type FretMark } from '../ui/Fretboard.svelte';

  let pref = $state<AccidentalPref>('sharps');
  let naturalsOnly = $state(false);

  const tuning = $derived(TUNINGS[app.settings.tuning]);
  const frets = $derived(app.settings.fretCount);
  const names = $derived(app.settings.noteNames);
  const prefer = $derived(pref === 'sharps' ? ('sharp' as const) : ('flat' as const));

  const all = $derived.by(() => {
    const lo = tuning.strings[0]!;
    const hi = tuning.strings[tuning.strings.length - 1]! + frets;
    const out: SoundingMidi[] = [];
    for (let m = lo; m <= hi; m++) {
      if (naturalsOnly && noteName(m).includes('#')) continue;
      out.push(sounding(m));
    }
    return out;
  });

  const openStrings = $derived(
    tuning.strings.map((m) => ({
      midi: toWritten(m),
      label: displayName(m, { names, octave: false }),
    })),
  );

  function marksFor(m: SoundingMidi): FretMark[] {
    return positionsFor(m, tuning, { min: 0, max: frets }).map((p) => ({
      ...p,
      kind: 'target' as const,
      label: String(p.fret),
    }));
  }

  function describe(m: SoundingMidi): string {
    const w = toWritten(m);
    const p = staffPosition(spellWritten(w, pref));
    const l = ledgerLines(p);
    const ledger =
      l === 0
        ? 'on the staff'
        : `${Math.abs(l)} ledger line${Math.abs(l) > 1 ? 's' : ''} ${l < 0 ? 'below' : 'above'}`;
    return `sounds ${noteName(m, prefer)} · written ${noteName(w, prefer)} · ${ledger}`;
  }
</script>

<h1>Gallery</h1>
<p class="muted">
  Every note in range on the staff and the fretboard. Staff shows the written pitch (an octave above
  the sound); fretboard markers show the fret number of each position.
</p>

<div class="card controls">
  <label>
    Instrument
    <select
      value={app.settings.tuning}
      onchange={(e) =>
        updateSettings(
          (s) => (s.tuning = (e.currentTarget as HTMLSelectElement).value as TuningId),
        )}
    >
      {#each Object.values(TUNINGS) as t (t.id)}
        <option value={t.id}>{t.label}</option>
      {/each}
    </select>
  </label>
  <label>
    Frets
    <select
      value={frets}
      onchange={(e) =>
        updateSettings(
          (s) =>
            (s.fretCount = Number((e.currentTarget as HTMLSelectElement).value) as 20 | 21 | 24),
        )}
    >
      <option value={20}>20</option>
      <option value={21}>21</option>
      <option value={24}>24</option>
    </select>
  </label>
  <label>
    Accidentals
    <select bind:value={pref}>
      <option value="sharps">sharps</option>
      <option value="flats">flats</option>
    </select>
  </label>
  <label class="check">
    <input type="checkbox" bind:checked={naturalsOnly} /> Naturals only
  </label>
  <label class="check">
    <input
      type="checkbox"
      checked={app.settings.leftHanded}
      onchange={(e) =>
        updateSettings((s) => (s.leftHanded = (e.currentTarget as HTMLInputElement).checked))}
    /> Left-handed
  </label>
</div>

<section class="card">
  <h2>Open strings</h2>
  <Staff notes={openStrings} scale={1.4} title="Open strings on the bass staff" />
  <Fretboard
    {tuning}
    fretCount={frets}
    leftHanded={app.settings.leftHanded}
    marks={tuning.strings.map((_, s) => ({ string: s, fret: 0, kind: 'target' as const }))}
  />
</section>

<div class="grid">
  {#each all as m (m)}
    <section class="card note" data-midi={m}>
      <header>
        <strong>{displayName(m, { names, prefer })}</strong>
        <span class="muted">{describe(m)}</span>
      </header>
      <div class="pair">
        <div class="staffcell"><Staff notes={[{ midi: toWritten(m), pref }]} scale={1.2} /></div>
        <div class="fbcell">
          <Fretboard
            {tuning}
            fretCount={frets}
            leftHanded={app.settings.leftHanded}
            marks={marksFor(m)}
          />
        </div>
      </div>
    </section>
  {/each}
</div>

<style>
  h1 {
    font-size: 1.5rem;
    margin: 0.5rem 0;
  }
  h2 {
    margin: 0 0 0.5rem;
    font-size: 1.1rem;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1.25rem;
    align-items: end;
    margin: 1rem 0;
  }
  label {
    display: grid;
    gap: 0.25rem;
    font-size: 0.9rem;
    color: var(--muted);
  }
  .check {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    min-height: 44px;
    color: var(--text);
  }
  .grid {
    display: grid;
    gap: 1rem;
    margin-top: 1rem;
  }
  .pair {
    display: grid;
    grid-template-columns: minmax(200px, 260px) 1fr;
    gap: 1.5rem;
    align-items: center;
  }
  @media (max-width: 700px) {
    .pair {
      grid-template-columns: 1fr;
    }
  }
  .note header {
    display: grid;
    gap: 0.1rem;
    margin-bottom: 0.25rem;
  }
  .note strong {
    font-size: 1.4rem;
  }
  .note span {
    font-size: 0.85rem;
  }
</style>
