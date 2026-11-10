<script lang="ts">
  import type { PoolItem } from '../../drill/modes';
  import type { ResultSummary } from '../../drill/results';
  import { displayName } from '../../music/note';
  import Staff from '../Staff.svelte';

  let {
    summary,
    bestStreak,
    stoppedEarly,
    mastered = 0,
    names,
    onAgain,
    onSetup,
  }: {
    summary: ResultSummary<PoolItem>;
    bestStreak: number;
    stoppedEarly: boolean;
    /** Share of the current note pool that is mastered. */
    mastered?: number;
    names: 'letters' | 'solfege';
    onAgain: () => void;
    onSetup: () => void;
  } = $props();

  const pct = $derived(Math.round(summary.accuracy * 100));
  const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const nameOf = (p: PoolItem) =>
    displayName(p.midi, { names, prefer: p.pref === 'flats' ? 'flat' : 'sharp', octave: false });
  // Missed notes, once each.
  const missed = $derived([...new Map(summary.missed.map((p) => [p.key, p])).values()]);

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') onAgain();
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="results">
  <h1>Results{stoppedEarly ? ' (stopped early)' : ''}</h1>

  <div class="stats">
    <div class="stat card">
      <div class="value" class:good={pct >= 90}>{pct}%</div>
      <div class="muted">{summary.correct} of {summary.total} right</div>
    </div>
    <div class="stat card">
      <div class="value">{summary.medianMs !== null ? sec(summary.medianMs) : '–'}</div>
      <div class="muted">median response</div>
    </div>
    <div class="stat card">
      <div class="value">{bestStreak}</div>
      <div class="muted">best streak</div>
    </div>
    <div class="stat card">
      <div class="value" class:warn={summary.octaveErrors + summary.octaveSlips > 0}>
        {summary.octaveErrors + summary.octaveSlips}
      </div>
      <div class="muted">
        octave {summary.octaveSlips ? 'slips' : 'errors'}
      </div>
    </div>
  </div>

  {#if mastered >= 0.8}
    <p class="card suggest">
      <strong>{Math.round(mastered * 100)}% of these notes are mastered.</strong>
      Ready for more? Try widening the fret range or adding a string.
      <a href="#/play/read" onclick={onSetup}>Change settings</a>
    </p>
  {/if}

  <div class="lists">
    {#if summary.slowest.length}
      <section class="card">
        <h2>Slowest notes</h2>
        <Staff
          notes={summary.slowest.map((s) => ({
            midi: s.item.written,
            pref: s.item.pref,
            label: sec(s.responseMs),
          }))}
          scale={1.3}
        />
      </section>
    {/if}
    {#if missed.length}
      <section class="card">
        <h2>Missed</h2>
        <Staff
          notes={missed.map((p) => ({
            midi: p.written,
            pref: p.pref,
            kind: 'bad',
            label: nameOf(p),
          }))}
          scale={1.3}
        />
      </section>
    {/if}
  </div>

  <div class="actions">
    <button class="primary" onclick={onAgain}>Play again</button>
    <button onclick={onSetup}>Change settings</button>
    <a href="#/">Home</a>
  </div>
</div>

<style>
  h1 {
    font-size: 1.6rem;
    margin: 0.5rem 0 1rem;
  }
  h2 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 1rem;
  }
  .stat {
    text-align: center;
  }
  .value {
    font-size: 2.2rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .lists {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
    gap: 1rem;
    margin-top: 1rem;
  }
  .suggest {
    margin: 1rem 0 0;
    border-color: var(--good);
  }
  .actions {
    display: flex;
    gap: 1rem;
    align-items: center;
    margin-top: 1.5rem;
  }
  .actions .primary {
    font-size: 1.1rem;
    min-width: 9rem;
  }
</style>
