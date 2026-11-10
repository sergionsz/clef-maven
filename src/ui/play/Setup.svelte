<script lang="ts">
  import {
    FRET_PRESETS,
    MODES,
    buildPool,
    type ModeId,
    type AccidentalSetting,
    type ModeSettings,
    type SessionLength,
    type TimeLimit,
  } from '../../drill/modes';
  import { displayName } from '../../music/note';
  import { app, calibration, tuning, updateSettings } from '../app.svelte';
  import { href } from '../router.svelte';
  import Fretboard from '../Fretboard.svelte';
  import Staff from '../Staff.svelte';

  let {
    mode,
    onStart,
    error = '',
  }: { mode: ModeId; onStart: () => void; error?: string } = $props();

  const info = $derived(MODES[mode]);
  const s = $derived(app.settings.modes[mode]);
  const t = $derived(tuning());
  const fretCount = $derived(app.settings.fretCount);
  const names = $derived(app.settings.noteNames);
  const pool = $derived(buildPool(mode, t, s));
  const noun = $derived(
    mode === 'fret'
      ? pool.length === 1
        ? 'position'
        : 'positions'
      : pool.length === 1
        ? 'note'
        : 'notes',
  );
  const activeStrings = $derived(s.strings.filter((i) => i < t.strings.length));
  const cal = $derived(calibration());
  const octaveTrouble = $derived(cal.openStrings?.results.some((r) => r !== 'ok') ?? false);

  function set(fn: (m: ModeSettings) => void) {
    updateSettings((st) => fn(st.modes[mode]));
  }

  function toggleString(i: number) {
    set((m) => {
      const has = m.strings.includes(i);
      if (has && activeStrings.length === 1) return; // keep at least one
      m.strings = has ? m.strings.filter((x) => x !== i) : [...m.strings, i].sort((a, b) => a - b);
    });
  }

  function setRange(min: number, max: number) {
    set((m) => {
      m.fretMin = Math.min(min, max);
      m.fretMax = Math.max(min, max);
    });
  }

  const frets = $derived(Array.from({ length: fretCount + 1 }, (_, i) => i));

  const ACCIDENTALS: [AccidentalSetting, string][] = [
    ['naturals', 'Naturals only'],
    ['sharps', 'With sharps'],
    ['flats', 'With flats'],
  ];
  const timeLimits = $derived(
    info.timeLimits.map((v): [TimeLimit, string] => [v, v === 0 ? 'Off' : `${v} s`]),
  );
  const LENGTHS: [SessionLength, string][] = [
    [20, '20 notes'],
    [50, '50 notes'],
    [100, '100 notes'],
    ['time5', '5 minutes'],
  ];

  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (e.key === 'Enter' && !['BUTTON', 'SELECT', 'INPUT', 'A'].includes(el.tagName)) {
      e.preventDefault();
      if (pool.length) onStart();
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="head">
  <div>
    <h1>{info.label}</h1>
    <p class="muted">{info.description}</p>
  </div>
  <button class="primary start" onclick={onStart} disabled={!pool.length || app.starting}>
    {app.starting ? 'Starting…' : 'Start'}
  </button>
</div>
{#if error}<p class="bad">{error}</p>{/if}

<div class="layout">
  <div class="card options">
    <fieldset>
      <legend>Listen to</legend>
      <div class="seg">
        <button
          class:on={app.settings.practiceInput === 'mic'}
          aria-pressed={app.settings.practiceInput === 'mic'}
          onclick={() => updateSettings((st) => (st.practiceInput = 'mic'))}>My bass (mic)</button
        >
        <button
          class:on={app.settings.practiceInput === 'keyboard'}
          aria-pressed={app.settings.practiceInput === 'keyboard'}
          onclick={() => updateSettings((st) => (st.practiceInput = 'keyboard'))}
          >Computer keyboard</button
        >
      </div>
      {#if app.settings.practiceInput === 'mic' && cal.noiseFloorDb === undefined}
        <p class="note warn">
          This input is not calibrated yet. <a href={href('check')}>Run the input check</a> first for
          the best results.
        </p>
      {:else if app.settings.practiceInput === 'keyboard'}
        <p class="note muted">
          For trying the app without a bass: number keys pick the octave, A to G play a note, Shift
          adds a sharp.
        </p>
      {/if}
    </fieldset>

    <fieldset>
      <legend>Strings</legend>
      <div class="seg">
        {#each t.strings as m, i (i)}
          <button
            class:on={activeStrings.includes(i)}
            aria-pressed={activeStrings.includes(i)}
            onclick={() => toggleString(i)}
          >
            {displayName(m, { names, octave: false })}
          </button>
        {/each}
      </div>
    </fieldset>

    <fieldset>
      <legend>Frets</legend>
      <div class="seg">
        {#each FRET_PRESETS.filter(([, b]) => b <= fretCount) as [a, b] (a + '-' + b)}
          <button
            class:on={s.fretMin === a && s.fretMax === b}
            aria-pressed={s.fretMin === a && s.fretMax === b}
            onclick={() => setRange(a, b)}>{a}–{b}</button
          >
        {/each}
      </div>
      <div class="range">
        <label
          >from <select
            value={s.fretMin}
            onchange={(e) => setRange(Number(e.currentTarget.value), s.fretMax)}
          >
            {#each frets as f (f)}<option value={f}>{f}</option>{/each}
          </select></label
        >
        <label
          >to <select
            value={s.fretMax}
            onchange={(e) => setRange(s.fretMin, Number(e.currentTarget.value))}
          >
            {#each frets as f (f)}<option value={f}>{f}</option>{/each}
          </select></label
        >
      </div>
    </fieldset>

    <fieldset>
      <legend>Notes</legend>
      <div class="seg">
        {#each ACCIDENTALS as [v, label] (v)}
          <button
            class:on={s.accidentals === v}
            aria-pressed={s.accidentals === v}
            onclick={() => set((m) => (m.accidentals = v))}>{label}</button
          >
        {/each}
      </div>
    </fieldset>

    {#if info.fields.includes('ledgerLimit')}
      <fieldset>
        <legend>Ledger lines, at most</legend>
        <div class="seg">
          {#each [0, 1, 2, 3, 4] as n (n)}
            <button
              class:on={s.ledgerLimit === n}
              aria-pressed={s.ledgerLimit === n}
              onclick={() => set((m) => (m.ledgerLimit = n))}>{n}</button
            >
          {/each}
        </div>
      </fieldset>
    {/if}

    <fieldset>
      <legend>{mode === 'octaves' ? 'Time per note name' : 'Time per note'}</legend>
      <div class="seg">
        {#each timeLimits as [v, label] (v)}
          <button
            class:on={s.timeLimit === v}
            aria-pressed={s.timeLimit === v}
            onclick={() => set((m) => (m.timeLimit = v))}>{label}</button
          >
        {/each}
      </div>
    </fieldset>

    <fieldset>
      <legend>Session</legend>
      <div class="seg">
        {#each LENGTHS as [v, label] (v)}
          <button
            class:on={s.length === v}
            aria-pressed={s.length === v}
            onclick={() => set((m) => (m.length = v))}>{label}</button
          >
        {/each}
      </div>
    </fieldset>

    {#if info.fields.includes('octaveLenient')}
      <label class="check">
        <input
          type="checkbox"
          checked={s.octaveLenient}
          onchange={(e) => set((m) => (m.octaveLenient = e.currentTarget.checked))}
        />
        <span>
          Octave-lenient scoring
          <span class="muted"
            >: the right note in the wrong octave counts, logged as an octave slip.{#if octaveTrouble}
              Recommended: the input check found octave errors on this input.{/if}</span
          >
        </span>
      </label>
    {/if}
  </div>

  <div class="preview">
    <div class="card">
      <h2>{pool.length} {noun} in play</h2>
      {#if !pool.length}
        <p class="bad">Nothing matches. Widen the fret range or add strings.</p>
      {:else if mode === 'octaves'}
        <ul class="pcs">
          {#each pool as p (p.key)}
            <li>
              <strong
                >{displayName(p.midi, {
                  names,
                  prefer: p.pref === 'flats' ? 'flat' : 'sharp',
                  octave: false,
                })}</strong
              >
              <span class="muted">{p.targets.length} octaves</span>
            </li>
          {/each}
        </ul>
      {:else if mode === 'read'}
        <Staff notes={pool.map((p) => ({ midi: p.written, pref: p.pref }))} scale={1.1} />
      {/if}
      <Fretboard
        tuning={t}
        {fretCount}
        leftHanded={app.settings.leftHanded}
        range={{ min: s.fretMin, max: s.fretMax }}
        {activeStrings}
        marks={mode === 'fret'
          ? pool.map((p) => ({ ...p.position!, kind: 'answer' as const }))
          : []}
      />
    </div>
  </div>
</div>

<style>
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    margin: 0.5rem 0 1rem;
  }
  h1 {
    font-size: 1.6rem;
    margin: 0;
  }
  .head p {
    margin: 0.25rem 0 0;
  }
  .start {
    font-size: 1.2rem;
    min-width: 9rem;
    min-height: 52px;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(320px, 420px) 1fr;
    gap: 1rem;
    align-items: start;
  }
  @media (max-width: 860px) {
    .layout {
      grid-template-columns: 1fr;
    }
  }
  .options {
    display: grid;
    gap: 1rem;
  }
  fieldset {
    border: none;
    margin: 0;
    padding: 0;
  }
  legend {
    font-size: 0.9rem;
    color: var(--muted);
    margin-bottom: 0.35rem;
  }
  .seg {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .seg button {
    padding: 0.4rem 0.8rem;
    min-height: 40px;
  }
  .seg button.on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text);
    font-weight: 600;
  }
  .range {
    display: flex;
    gap: 1rem;
    margin-top: 0.5rem;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .range select {
    margin-left: 0.3rem;
    min-height: 36px;
  }
  .note {
    margin: 0.5rem 0 0;
    font-size: 0.9rem;
  }
  .check {
    display: flex;
    gap: 0.6rem;
    align-items: flex-start;
    font-size: 0.95rem;
  }
  .check input {
    margin-top: 0.25rem;
  }
  .preview .card {
    display: grid;
    gap: 1rem;
  }
  h2 {
    margin: 0;
    font-size: 1.1rem;
  }
  .preview p {
    margin: 0;
  }
  .pcs {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.25rem;
  }
  .pcs strong {
    font-size: 1.4rem;
    margin-right: 0.3rem;
  }
</style>
