<script lang="ts">
  import { onMount } from 'svelte';
  import type { EngineState } from '../../drill/engine';
  import {
    answerPositions,
    buildReadPool,
    type ModeSettings,
    type PoolItem,
  } from '../../drill/modes';
  import { displayName } from '../../music/note';
  import { spellWritten, staffPosition, toWritten, TOP_LINE } from '../../music/staff';
  import type { Tuning } from '../../music/bass';
  import Staff, { type StaffNote } from '../Staff.svelte';
  import Fretboard, { type FretMark } from '../Fretboard.svelte';

  let {
    view,
    settings,
    tuning,
    fretCount,
    leftHanded,
    names,
    keyboardOctave = null,
    onStop,
  }: {
    view: EngineState<PoolItem>;
    settings: ModeSettings;
    tuning: Tuning;
    fretCount: number;
    leftHanded: boolean;
    names: 'letters' | 'solfege';
    /** Set when the computer keyboard is the input. */
    keyboardOctave?: number | null;
    onStop: () => void;
  } = $props();

  const item = $derived(view.current);
  const prefer = $derived(item?.pref === 'flats' ? ('flat' as const) : ('sharp' as const));
  const nameOf = (m: number) => displayName(m, { names, prefer, octave: false });
  const activeStrings = $derived(settings.strings.filter((i) => i < tuning.strings.length));

  // Keep the staff a fixed height for the whole session: room for every note in the pool,
  // plus an octave either side so an octave-wrong ghost note does not move the staff.
  // Capped so the session still fits a laptop screen.
  const extent = $derived.by(() => {
    const pos = buildReadPool(tuning, settings).map((p) =>
      staffPosition(spellWritten(p.written, p.pref)),
    );
    return {
      top: Math.min(18, Math.max(TOP_LINE + 3, ...pos.map((p) => p + 3 + 7))),
      bottom: Math.max(-9, Math.min(-4, ...pos.map((p) => p - 3 - 7))),
    };
  });

  const notes = $derived.by((): StaffNote[] => {
    if (!item) return [];
    const done = view.phase === 'correct' || view.phase === 'revealed';
    const target: StaffNote = {
      midi: item.written,
      pref: item.pref,
      kind: view.phase === 'correct' ? 'good' : view.phase === 'revealed' ? 'accent' : 'normal',
      label: done ? nameOf(item.midi) : undefined,
    };
    const second: StaffNote =
      view.ghost !== null && view.phase !== 'correct'
        ? {
            midi: toWritten(view.ghost),
            pref: item.pref,
            kind: 'ghost',
            label: nameOf(view.ghost),
          }
        : { midi: item.written, pref: item.pref, kind: 'hidden' };
    return [target, second];
  });

  const marks = $derived.by((): FretMark[] => {
    if (!item || (view.phase !== 'correct' && view.phase !== 'revealed')) return [];
    return answerPositions(item.midi, tuning, fretCount, settings).map((p) => ({
      string: p.string,
      fret: p.fret,
      label: String(p.fret),
      kind: p.inRange ? (view.phase === 'correct' ? 'found' : 'target') : 'answer',
    }));
  });

  // Clock for the timed-session countdown.
  let now = $state(performance.now());
  onMount(() => {
    const id = setInterval(() => (now = performance.now()), 250);
    return () => clearInterval(id);
  });

  const done = $derived(view.attempts.length);
  const progress = $derived(
    view.total !== null
      ? done / view.total
      : view.endsAt
        ? Math.min(1, (now - view.startedAt) / (view.endsAt - view.startedAt))
        : 0,
  );
  const remaining = $derived(view.endsAt ? Math.max(0, Math.ceil((view.endsAt - now) / 1000)) : 0);
  const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') onStop();
  }
</script>

<svelte:window onkeydown={onKey} />

<div
  class="session"
  data-phase={view.phase}
  data-target={item?.midi ?? ''}
  data-shown={view.shownAt}
>
  <div class="bar">
    <div class="progress" aria-label="Progress">
      <div class="fill" style:width="{progress * 100}%"></div>
    </div>
    <span class="count">
      {view.total !== null ? `${done} / ${view.total}` : fmtTime(remaining)}
    </span>
    <span class="streak" title="Current streak">
      {#if view.streak > 1}<strong>{view.streak}</strong> in a row{/if}
    </span>
    <button class="stop" onclick={onStop} title="Stop (Esc)">Stop</button>
  </div>

  <div class="stage">
    <div class="staffbox" class:flash-good={view.phase === 'correct'}>
      <Staff
        {notes}
        scale={2.1}
        minTop={extent.top}
        minBottom={extent.bottom}
        reserveLabel
        title="Note to play"
      />
    </div>
    <div class="feedback" aria-live="polite">
      {#if view.phase === 'correct'}
        <span class="good big">✓ {item ? nameOf(item.midi) : ''}</span>
      {:else if view.phase === 'revealed'}
        <span class="accent big">It was {item ? nameOf(item.midi) : ''}</span>
      {:else if view.ghost !== null}
        <span class="ghost big">✗ that was {nameOf(view.ghost)}</span>
      {:else}
        <span class="muted">Play the note</span>
      {/if}
    </div>
    {#key view.shownAt}
      {#if view.deadline !== null && view.phase === 'prompt'}
        <div class="timer" style:animation-duration="{settings.timeLimit}s"></div>
      {:else}
        <div class="timer-space"></div>
      {/if}
    {/key}
  </div>

  <div class="board">
    <Fretboard
      {tuning}
      {fretCount}
      {leftHanded}
      {marks}
      {activeStrings}
      range={{ min: settings.fretMin, max: settings.fretMax }}
    />
  </div>

  {#if keyboardOctave !== null}
    <p class="kbd muted">
      Keyboard input · octave <strong>{keyboardOctave}</strong> (keys 0–4) · A–G play · Shift = sharp
      · Esc stops
    </p>
  {/if}
</div>

<style>
  .session {
    display: grid;
    gap: 1.25rem;
  }
  .bar {
    display: grid;
    grid-template-columns: 1fr auto auto auto;
    gap: 1rem;
    align-items: center;
  }
  .progress {
    height: 10px;
    border-radius: 5px;
    background: var(--meter-bg);
    overflow: hidden;
  }
  .progress .fill {
    height: 100%;
    background: var(--accent);
    transition: width 300ms ease;
  }
  .count {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .streak {
    min-width: 6rem;
    color: var(--muted);
  }
  .streak strong {
    color: var(--good);
    font-size: 1.2rem;
  }
  .stop {
    min-height: 36px;
    padding: 0.3rem 0.9rem;
  }
  .stage {
    display: grid;
    justify-items: center;
    gap: 0.5rem;
  }
  .staffbox {
    width: min(100%, 620px);
    border-radius: 16px;
    padding: 0.5rem 1rem;
    transition: background-color 150ms;
  }
  .flash-good {
    background: color-mix(in srgb, var(--good) 18%, transparent);
  }
  .feedback {
    min-height: 2.5rem;
    display: flex;
    align-items: center;
  }
  .big {
    font-size: 1.8rem;
    font-weight: 700;
  }
  .accent {
    color: var(--accent);
  }
  .ghost {
    color: var(--muted);
  }
  .timer,
  .timer-space {
    width: min(100%, 620px);
    height: 6px;
    border-radius: 3px;
  }
  .timer {
    background: var(--warn);
    transform-origin: left;
    animation-name: drain;
    animation-timing-function: linear;
    animation-fill-mode: forwards;
  }
  @keyframes drain {
    from {
      transform: scaleX(1);
    }
    to {
      transform: scaleX(0);
    }
  }
  .board {
    max-width: 1000px;
    width: 100%;
    margin: 0 auto;
  }
  .kbd {
    text-align: center;
    margin: 0;
    font-size: 0.9rem;
  }
</style>
