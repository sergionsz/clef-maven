<script lang="ts">
  import type { ModeId, PoolItem } from '../../drill/modes';
  import type { Tuning } from '../../music/bass';
  import Fretboard from '../Fretboard.svelte';
  import type { ResultSummary } from '../../drill/results';
  import { displayName } from '../../music/note';
  import Staff from '../Staff.svelte';

  let {
    mode,
    tuning,
    fretCount,
    leftHanded,
    summary,
    bestStreak,
    stoppedEarly,
    mastered = 0,
    names,
    onAgain,
    onSetup,
  }: {
    mode: ModeId;
    tuning: Tuning;
    fretCount: number;
    leftHanded: boolean;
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
      <button class="linkish" onclick={onSetup}>Widen the range</button>
    </p>
  {/if}

  <div class="lists" class:wide={mode === 'fret'}>
    {#if summary.slowest.length}
      <section class="card">
        <h2>Slowest {mode === 'fret' ? 'positions' : 'notes'}</h2>
        {#if mode === 'fret'}
          <Fretboard
            {tuning}
            {fretCount}
            {leftHanded}
            marks={summary.slowest.map((x) => ({
              ...x.item.position!,
              kind: 'answer' as const,
              label: (x.responseMs / 1000).toFixed(1),
            }))}
          />
        {:else if mode === 'octaves'}
          <ul class="names">
            {#each summary.slowest as x, i (i)}
              <li>
                <strong>{nameOf(x.item)}</strong> <span class="muted">{sec(x.responseMs)}</span>
              </li>
            {/each}
          </ul>
        {:else}
          <Staff
            notes={summary.slowest.map((x) => ({
              midi: x.item.written,
              pref: x.item.pref,
              label: sec(x.responseMs),
            }))}
            scale={1.3}
          />
        {/if}
      </section>
    {/if}
    {#if missed.length}
      <section class="card">
        <h2>Missed</h2>
        {#if mode === 'fret'}
          <Fretboard
            {tuning}
            {fretCount}
            {leftHanded}
            marks={missed.map((p) => ({
              ...p.position!,
              kind: 'missed' as const,
              label: nameOf(p),
            }))}
          />
        {:else if mode === 'octaves'}
          <ul class="names">
            {#each missed as p (p.key)}
              <li><strong class="bad">{nameOf(p)}</strong></li>
            {/each}
          </ul>
        {:else}
          <Staff
            notes={missed.map((p) => ({
              midi: p.written,
              pref: p.pref,
              kind: 'bad',
              label: nameOf(p),
            }))}
            scale={1.3}
          />
        {/if}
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
  .linkish {
    background: none;
    border: none;
    padding: 0;
    min-height: 0;
    color: var(--accent);
    text-decoration: underline;
  }
  .lists.wide {
    grid-template-columns: 1fr;
  }
  .names {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
  }
  .names strong {
    font-size: 1.6rem;
    margin-right: 0.25rem;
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
