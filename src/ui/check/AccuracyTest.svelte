<script lang="ts">
  import { displayName, sounding } from '../../music/note';
  import { app, tuning } from '../app.svelte';

  const N = 20;
  let target = $state<number | null>(null);
  let heard = $state<number[]>([]);

  const strings = $derived(tuning().strings);
  const options = $derived(
    strings.flatMap((s, i) => [
      { midi: s, label: `open string ${i + 1}` },
      { midi: s + 5, label: `string ${i + 1}, 5th fret` },
      { midi: s + 12, label: `string ${i + 1}, 12th fret` },
    ]),
  );
  const names = $derived(app.settings.noteNames);
  const correct = $derived(heard.filter((m) => m === target).length);
  const octave = $derived(
    heard.filter((m) => target !== null && m !== target && (m - target) % 12 === 0).length,
  );
  const other = $derived(heard.length - correct - octave);

  $effect(() => {
    const mic = app.mic;
    if (!mic) return;
    return mic.onEvent((e) => {
      if (target === null || heard.length >= N) return;
      heard.push(e.midi);
    });
  });

  function pick(e: Event) {
    const v = (e.currentTarget as HTMLSelectElement).value;
    target = v === '' ? null : Number(v);
    heard = [];
  }
</script>

<div class="card">
  <h2>3. Accuracy check ({N} plucks)</h2>
  <p class="muted">
    Pick a note, then pluck it {N} times. The goal is at least {N - 1} of {N} right for open strings and
    12th-fret notes.
  </p>
  <div class="row">
    <select onchange={pick} value={target ?? ''} aria-label="Target note">
      <option value="">Choose a note…</option>
      {#each options as o (o.label)}
        <option value={o.midi}>{displayName(sounding(o.midi), { names })} ({o.label})</option>
      {/each}
    </select>
    <button onclick={() => (heard = [])} disabled={!heard.length}>Reset</button>
  </div>
  {#if target !== null}
    <div class="score">
      <span class="big" class:good={correct >= N - 1}>{correct}</span>
      <span class="muted">/ {heard.length} right</span>
      {#if octave}<span class="warn">· {octave} octave errors</span>{/if}
      {#if other}<span class="bad">· {other} wrong notes</span>{/if}
      {#if heard.length >= N}<strong>· done</strong>{/if}
    </div>
    <div class="dots" aria-hidden="true">
      {#each heard as m, i (i)}
        <span
          class="dot"
          class:ok={m === target}
          class:oct={m !== target && (m - target) % 12 === 0}
          title={displayName(m, { names })}
        ></span>
      {/each}
    </div>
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
  .row {
    display: flex;
    gap: 0.75rem;
    flex-wrap: wrap;
  }
  .score {
    margin-top: 0.75rem;
    display: flex;
    gap: 0.4rem;
    align-items: baseline;
    flex-wrap: wrap;
  }
  .big {
    font-size: 2rem;
    font-weight: 700;
  }
  .dots {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 0.5rem;
  }
  .dot {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--bad);
  }
  .dot.ok {
    background: var(--good);
  }
  .dot.oct {
    background: var(--warn);
  }
</style>
