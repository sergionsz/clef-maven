<script lang="ts">
  import { judgeOpenString, type OpenStringResult } from '../../audio/calibration';
  import { displayName } from '../../music/note';
  import { app, calibration, tuning, updateCalibration } from '../app.svelte';

  const PLUCKS = 3;
  const TIMEOUT_MS = 20000;

  let active = $state(false);
  let index = $state(0);
  let heard = $state<number[][]>([]);
  let results = $state<OpenStringResult[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const strings = $derived(tuning().strings);
  const saved = $derived(calibration().openStrings);
  const shown = $derived(
    active ? results : saved?.tuning === app.settings.tuning ? saved.results : [],
  );
  const failed = $derived(shown.some((r) => r !== 'ok'));
  const names = $derived(app.settings.noteNames);

  function start() {
    active = true;
    index = 0;
    heard = strings.map(() => []);
    results = [];
    arm();
  }

  function arm() {
    clearTimeout(timer);
    timer = setTimeout(next, TIMEOUT_MS);
  }

  function next() {
    results[index] = judgeOpenString(strings[index]!, heard[index] ?? []);
    if (index + 1 < strings.length) {
      index++;
      arm();
    } else finish();
  }

  async function finish() {
    clearTimeout(timer);
    active = false;
    const final = [...results];
    await updateCalibration(
      (c) => (c.openStrings = { tuning: app.settings.tuning, results: final, at: Date.now() }),
    );
  }

  $effect(() => {
    const mic = app.mic;
    if (!mic) return;
    return mic.onEvent((e) => {
      if (!active) return;
      heard[index]!.push(e.midi);
      if (heard[index]!.length >= PLUCKS) setTimeout(next, 300);
    });
  });

  $effect(() => {
    if (!app.mic && active) {
      clearTimeout(timer);
      active = false;
    }
  });

  const LABEL: Record<OpenStringResult, string> = {
    ok: 'right note and octave',
    octave: 'octave error',
    wrong: 'wrong note',
    none: 'not heard',
  };
</script>

<div class="card">
  <h2>2. Open-string test</h2>
  <p class="muted">
    Pluck each open string {PLUCKS} times, letting it ring for a moment each time.
  </p>

  {#if active}
    <div class="prompt">
      Pluck the open <strong>{displayName(strings[index]!, { names })}</strong> string
      <span class="muted">({heard[index]?.length ?? 0} / {PLUCKS})</span>
    </div>
    <div class="heard">
      {#each heard[index] ?? [] as m, i (i)}
        <span class:good={m === strings[index]} class:bad={m !== strings[index]}>
          {displayName(m, { names })}
        </span>
      {/each}
    </div>
    <div class="row">
      <button onclick={next}>Skip string</button>
      <button onclick={finish}>Stop</button>
    </div>
  {:else}
    <button class="primary" onclick={start} disabled={!app.mic}>
      {shown.length ? 'Run again' : 'Start'}
    </button>
  {/if}

  {#if shown.length}
    <ul>
      {#each shown as r, i (i)}
        <li>
          <span class="string">{displayName(strings[i]!, { names })}</span>
          <span class:good={r === 'ok'} class:bad={r !== 'ok'}>
            {r === 'ok' ? '✓' : '✗'}
            {LABEL[r]}
          </span>
        </li>
      {/each}
    </ul>
    {#if !active && failed}
      <p class="warn">
        Some strings were not read correctly on this input. A USB audio interface usually fixes
        octave errors; otherwise drills can use octave-lenient scoring for this input.
      </p>
    {/if}
  {/if}
</div>

<style>
  h2 {
    margin: 0 0 0.25rem;
    font-size: 1.1rem;
  }
  p {
    margin: 0 0 0.75rem;
  }
  .prompt {
    font-size: 1.5rem;
    margin-bottom: 0.5rem;
  }
  .heard {
    display: flex;
    gap: 0.75rem;
    font-size: 1.4rem;
    min-height: 2rem;
    font-weight: 600;
  }
  .row {
    display: flex;
    gap: 0.75rem;
    margin-top: 0.5rem;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0.75rem 0 0;
    display: grid;
    gap: 0.25rem;
  }
  .string {
    display: inline-block;
    width: 3rem;
    font-weight: 700;
  }
</style>
