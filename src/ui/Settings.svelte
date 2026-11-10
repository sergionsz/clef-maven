<script lang="ts">
  import { TUNINGS, type TuningId } from '../music/bass';
  import { exportAll, importAll, parseImport, type ExportFile } from '../stats/store';
  import { app, updateSettings } from './app.svelte';
  import { href } from './router.svelte';

  let pending = $state.raw<ExportFile | null>(null);
  let message = $state('');
  let problem = $state('');

  async function doExport() {
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `clef-maven-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    message = `Exported ${Object.keys(data.stats).length} note records and ${data.sessions.length} sessions.`;
  }

  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    message = '';
    problem = '';
    pending = null;
    if (!file) return;
    const res = parseImport(await file.text());
    if (res.ok) pending = res.data;
    else problem = res.error;
  }

  async function confirmImport() {
    if (!pending) return;
    const data = pending;
    app.settings = await importAll(data);
    pending = null;
    message = `Imported ${Object.keys(data.stats).length} note records and ${data.sessions.length} sessions.`;
  }

  const RT_TARGETS = [1500, 2000, 3000, 4000];
</script>

<h1>Settings</h1>

<div class="stack">
  <section class="card">
    <h2>Instrument</h2>
    <div class="fields">
      <label>
        Strings and tuning
        <select
          value={app.settings.tuning}
          onchange={(e) => updateSettings((s) => (s.tuning = e.currentTarget.value as TuningId))}
        >
          {#each Object.values(TUNINGS) as t (t.id)}
            <option value={t.id}>{t.label}</option>
          {/each}
        </select>
      </label>
      <label>
        Frets
        <select
          value={app.settings.fretCount}
          onchange={(e) =>
            updateSettings((s) => (s.fretCount = Number(e.currentTarget.value) as 20 | 21 | 24))}
        >
          <option value={20}>20</option>
          <option value={21}>21</option>
          <option value={24}>24</option>
        </select>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={app.settings.leftHanded}
          onchange={(e) => updateSettings((s) => (s.leftHanded = e.currentTarget.checked))}
        />
        Left-handed fretboard
      </label>
    </div>
  </section>

  <section class="card">
    <h2>Practice</h2>
    <div class="fields">
      <label>
        Note names
        <select
          value={app.settings.noteNames}
          onchange={(e) =>
            updateSettings((s) => (s.noteNames = e.currentTarget.value as 'letters' | 'solfege'))}
        >
          <option value="letters">Letters (C D E)</option>
          <option value="solfege">Solfège (do re mi)</option>
        </select>
      </label>
      <label>
        Mastered when answered within
        <select
          value={app.settings.rtTargetMs}
          onchange={(e) => updateSettings((s) => (s.rtTargetMs = Number(e.currentTarget.value)))}
        >
          {#each RT_TARGETS as ms (ms)}
            <option value={ms}>{ms / 1000} s</option>
          {/each}
        </select>
      </label>
    </div>
    <div class="fields">
      <label>
        Keep a correct answer on screen for
        <select
          value={app.settings.holdCorrectMs}
          onchange={(e) => updateSettings((s) => (s.holdCorrectMs = Number(e.currentTarget.value)))}
        >
          {#each [800, 1500, 2500, 4000] as ms (ms)}
            <option value={ms}>{ms / 1000} s</option>
          {/each}
        </select>
      </label>
    </div>
    <p class="muted small">
      A note counts as mastered after 5 tries with 90% accuracy and a typical response time under
      this target. Slower notes come up more often.
    </p>
  </section>

  <section class="card">
    <h2>Input</h2>
    <p>
      Microphone choice, calibration and the tuner are on the
      <a href={href('check')}>input check</a> page.
    </p>
  </section>

  <section class="card">
    <h2>Progress data</h2>
    <p class="muted small">
      Progress is stored only in this browser. Export it to a file to keep a backup or move it to
      another computer.
    </p>
    <div class="row">
      <button onclick={doExport}>Export progress</button>
      <label class="filebtn">
        Import progress…
        <input type="file" accept="application/json,.json" onchange={pick} />
      </label>
    </div>
    {#if pending}
      <div class="confirm">
        <p>
          This file has {Object.keys(pending.stats).length} note records and {pending.sessions
            .length}
          sessions{pending.exportedAt
            ? `, exported ${new Date(pending.exportedAt).toLocaleString()}`
            : ''}. Importing replaces the progress and settings in this browser (microphone
          calibration on this computer is kept).
        </p>
        <div class="row">
          <button class="primary" onclick={confirmImport}>Replace my progress</button>
          <button onclick={() => (pending = null)}>Cancel</button>
        </div>
      </div>
    {/if}
    {#if message}<p class="good" role="status">{message}</p>{/if}
    {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
  </section>
</div>

<style>
  h1 {
    font-size: 1.6rem;
    margin: 0.5rem 0 1rem;
  }
  h2 {
    font-size: 1.1rem;
    margin: 0 0 0.75rem;
  }
  .stack {
    display: grid;
    gap: 1rem;
  }
  .fields {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem 1.5rem;
    align-items: end;
  }
  label {
    display: grid;
    gap: 0.25rem;
    font-size: 0.9rem;
    color: var(--muted);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    color: var(--text);
    font-size: 1rem;
  }
  .small {
    font-size: 0.9rem;
  }
  p {
    margin: 0.5rem 0 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.75rem;
  }
  .filebtn {
    display: inline-flex;
    align-items: center;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 0.6rem 1rem;
    min-height: 44px;
    cursor: pointer;
    color: var(--text);
    font-size: 1rem;
  }
  .filebtn:focus-within {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .filebtn input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }
  .confirm {
    margin-top: 1rem;
    padding: 1rem;
    border: 1px solid var(--warn);
    border-radius: 10px;
  }
  .confirm p {
    margin: 0;
  }
</style>
