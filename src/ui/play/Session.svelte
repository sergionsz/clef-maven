<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import type { EngineState } from '../../drill/engine';
  import { answerPositions, type PoolItem } from '../../drill/modes';
  import { displayName, type SoundingMidi } from '../../music/note';
  import { spellWritten, staffPosition, toWritten, TOP_LINE } from '../../music/staff';
  import type { FretRange, Tuning } from '../../music/bass';
  import Staff, { type StaffNote } from '../Staff.svelte';
  import Fretboard, { type FretMark } from '../Fretboard.svelte';
  import StringIcon from '../StringIcon.svelte';

  type Item = PoolItem & { string?: number; zone?: { min: number; max: number } };

  let {
    prompt,
    view,
    pool,
    tuning,
    range,
    strings,
    fretCount,
    leftHanded,
    names,
    timeLimit = 0,
    keyboardOctave = null,
    header,
    message = '',
    onStop,
  }: {
    /**
     * 'staff': a note on the staff. 'name': a note name on a given string.
     * 'auto': per item (items with a string are named, the rest go on the staff).
     */
    prompt: 'staff' | 'name' | 'auto';
    view: EngineState<Item>;
    /** Every item that can come up; sizes the staff so it never jumps. */
    pool: readonly Item[];
    tuning: Tuning;
    range: FretRange;
    /** Strings in play. */
    strings: readonly number[];
    fretCount: number;
    leftHanded: boolean;
    names: 'letters' | 'solfege';
    /** Seconds per prompt, 0 = off. */
    timeLimit?: number;
    /** Set when the computer keyboard is the input. */
    keyboardOctave?: number | null;
    /** Extra line above the prompt (the course's level and notes). */
    header?: Snippet;
    /** Short announcement, e.g. a note was added. */
    message?: string;
    onStop: () => void;
  } = $props();

  const item = $derived(view.current);
  const kind = $derived(
    prompt === 'auto' ? (item?.string !== undefined ? 'name' : 'staff') : prompt,
  );
  const prefer = $derived(item?.pref === 'flats' ? ('flat' as const) : ('sharp' as const));
  const nameOf = (m: number) => displayName(m, { names, prefer, octave: false });
  const answered = $derived(view.phase === 'correct' || view.phase === 'revealed');
  const stringName = (i: number) => displayName(tuning.strings[i]!, { names, octave: false });

  // Fixed staff height for the session: every note in the pool plus an octave either side,
  // so an octave-wrong ghost note does not move the staff. Capped to fit a laptop screen.
  const extent = $derived.by(() => {
    const pos = pool.flatMap((p) =>
      p.targets.map((t) => staffPosition(spellWritten(toWritten(t), p.pref))),
    );
    return {
      top: Math.min(18, Math.max(TOP_LINE + 3, ...pos.map((p) => p + 3 + 7))),
      bottom: Math.max(-9, Math.min(-4, ...pos.map((p) => p - 3 - 7))),
    };
  });

  const notes = $derived.by((): StaffNote[] => {
    if (!item) return [];
    const target: StaffNote = {
      midi: item.written,
      pref: item.pref,
      kind: view.phase === 'correct' ? 'good' : view.phase === 'revealed' ? 'accent' : 'normal',
      label: answered ? nameOf(item.midi) : undefined,
    };
    const ghost: StaffNote =
      view.ghost !== null && view.phase !== 'correct'
        ? { midi: toWritten(view.ghost), pref: item.pref, kind: 'ghost', label: nameOf(view.ghost) }
        : { midi: item.written, pref: item.pref, kind: 'hidden' };
    return [target, ghost];
  });

  function positionsOf(m: SoundingMidi, kindIn: FretMark['kind'], kindOut: FretMark['kind']) {
    return answerPositions(m, tuning, fretCount, {
      strings: [...strings],
      fretMin: range.min,
      fretMax: range.max,
    }).map((p): FretMark => ({
      string: p.string,
      fret: p.fret,
      label: String(p.fret),
      kind: p.inRange ? kindIn : kindOut,
    }));
  }

  const marks = $derived.by((): FretMark[] => {
    if (!item || !answered) return [];
    if (kind === 'name' && item.string !== undefined) {
      const open = tuning.strings[item.string]!;
      // Where it was played (correct), or every place on that string it could be (revealed).
      const shown = view.phase === 'correct' ? view.found : item.targets;
      return shown.map((m) => ({
        string: item.string!,
        fret: m - open,
        kind: view.phase === 'correct' ? 'found' : 'target',
        label: nameOf(m),
      }));
    }
    return positionsOf(item.midi, view.phase === 'correct' ? 'found' : 'target', 'answer');
  });

  // Fretboard prompts light up only the string to play.
  const boardStrings = $derived(
    kind === 'name' && item?.string !== undefined ? [item.string] : strings,
  );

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
  class="session prompt-{kind}"
  data-phase={view.phase}
  data-target={item?.midi ?? ''}
  data-targets={item?.targets.join(',') ?? ''}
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

  {#if header}<div class="header">{@render header()}</div>{/if}
  <div class="message" aria-live="polite">
    {#if message}<span class="msg">{message}</span>{/if}
  </div>

  <div class="stage">
    {#if kind === 'name' && item}
      <div class="ask" class:good={view.phase === 'correct'}>
        <div class="row">
          <div class="name">{nameOf(item.midi)}</div>
          {#if item.string !== undefined}
            <StringIcon {tuning} string={item.string} {names} />
          {/if}
        </div>
        {#if item.string !== undefined}
          <div class="where">
            on the <strong>{stringName(item.string)}</strong> string{#if item.zone}, frets
              <strong>{item.zone.min}–{item.zone.max}</strong>{/if}
          </div>
        {/if}
      </div>
    {:else}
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
    {/if}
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
        <div class="timer" style:animation-duration="{timeLimit}s"></div>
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
      range={kind === 'name' && item?.zone ? item.zone : range}
      activeStrings={boardStrings}
      focus={kind === 'name' && item?.string !== undefined
        ? {
            string: item.string,
            min: item.zone?.min ?? range.min,
            max: item.zone?.max ?? range.max,
          }
        : undefined}
      stringGap={kind === 'name' ? 36 : 30}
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
    gap: 1rem;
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
  .header {
    text-align: center;
  }
  .message {
    min-height: 1.6rem;
    text-align: center;
  }
  .msg {
    display: inline-block;
    padding: 0.2rem 0.9rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--good) 20%, transparent);
    color: var(--good);
    font-weight: 700;
    animation: pop 600ms ease-out;
  }
  @keyframes pop {
    from {
      transform: scale(1.15);
    }
  }
  .stage {
    display: grid;
    justify-items: center;
    gap: 0.5rem;
  }
  .ask {
    text-align: center;
    padding: 1rem 2.5rem;
    border-radius: 16px;
    transition: background-color 150ms;
  }
  .ask.good {
    background: color-mix(in srgb, var(--good) 18%, transparent);
    color: var(--text);
  }
  .ask .row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1.5rem;
  }
  .ask .name {
    font-size: clamp(4rem, 10vw, 7rem);
    font-weight: 800;
    line-height: 1;
  }
  .where {
    font-size: 1.4rem;
    color: var(--muted);
    margin-top: 0.4rem;
  }
  .where strong {
    color: var(--text);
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
