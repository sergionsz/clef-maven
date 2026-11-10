<script lang="ts">
  import { onMount } from 'svelte';
  import type { EngineState } from '../../drill/engine';
  import {
    answerPositions,
    buildPool,
    type ModeId,
    type ModeSettings,
    type PoolItem,
  } from '../../drill/modes';
  import { displayName, type SoundingMidi } from '../../music/note';
  import { spellWritten, staffPosition, toWritten, TOP_LINE } from '../../music/staff';
  import type { Tuning } from '../../music/bass';
  import Staff, { type StaffNote } from '../Staff.svelte';
  import Fretboard, { type FretMark } from '../Fretboard.svelte';

  let {
    mode,
    view,
    settings,
    tuning,
    fretCount,
    leftHanded,
    names,
    keyboardOctave = null,
    onStop,
  }: {
    mode: ModeId;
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
  const answered = $derived(view.phase === 'correct' || view.phase === 'revealed');
  const range = $derived({ min: settings.fretMin, max: settings.fretMax });

  // Keep the staff a fixed height for the whole session: room for every note in the pool,
  // plus an octave either side so an octave-wrong ghost note does not move the staff.
  // Capped so the session still fits a laptop screen.
  const extent = $derived.by(() => {
    const pos = buildPool(mode, tuning, settings).flatMap((p) =>
      p.targets.map((t) => staffPosition(spellWritten(toWritten(t), p.pref))),
    );
    // In Find every octave a wrong note is never the same letter, so no octave margin.
    const pad = mode === 'octaves' ? 0 : 7;
    return {
      top: Math.min(18, Math.max(TOP_LINE + 3, ...pos.map((p) => p + 3 + pad))),
      bottom: Math.max(-9, Math.min(-4, ...pos.map((p) => p - 3 - pad))),
    };
  });

  const ghostNote = $derived(
    view.ghost !== null && view.phase !== 'correct'
      ? ({
          midi: toWritten(view.ghost),
          pref: item?.pref,
          kind: 'ghost',
          label: nameOf(view.ghost),
        } satisfies StaffNote)
      : null,
  );

  const notes = $derived.by((): StaffNote[] => {
    if (!item) return [];
    if (mode === 'octaves') {
      // Octaves found so far, then (on reveal) the ones missed.
      const shown = item.targets.filter((t) => view.found.includes(t) || view.phase === 'revealed');
      const out: StaffNote[] = shown.map((t) => ({
        midi: toWritten(t),
        pref: item.pref,
        kind: view.found.includes(t) ? 'good' : 'accent',
        label: nameOf(t),
      }));
      if (ghostNote) out.push(ghostNote);
      return out.length ? out : [{ midi: item.written, pref: item.pref, kind: 'hidden' }];
    }
    const hiddenUntilAnswered = mode === 'fret' && !answered;
    const target: StaffNote = {
      midi: item.written,
      pref: item.pref,
      kind: hiddenUntilAnswered
        ? 'hidden'
        : view.phase === 'correct'
          ? 'good'
          : view.phase === 'revealed'
            ? 'accent'
            : 'normal',
      label: answered ? nameOf(item.midi) : undefined,
    };
    return [target, ghostNote ?? { midi: item.written, pref: item.pref, kind: 'hidden' }];
  });

  function positionsOf(m: SoundingMidi, kindIn: FretMark['kind'], kindOut: FretMark['kind']) {
    return answerPositions(m, tuning, fretCount, settings).map((p): FretMark => ({
      string: p.string,
      fret: p.fret,
      label: String(p.fret),
      kind: p.inRange ? kindIn : kindOut,
    }));
  }

  const marks = $derived.by((): FretMark[] => {
    if (!item) return [];
    if (mode === 'fret') {
      const pos = item.position!;
      const prompt: FretMark = {
        ...pos,
        kind: view.phase === 'correct' ? 'found' : 'target',
        label: answered ? nameOf(item.midi) : '?',
      };
      if (!answered) return [prompt];
      // Other places to play the same pitch, then the prompted one on top.
      const others = positionsOf(item.midi, 'answer', 'answer').filter(
        (p) => p.string !== pos.string || p.fret !== pos.fret,
      );
      return [...others, prompt];
    }
    if (mode === 'octaves') {
      return item.targets.flatMap((t) =>
        view.found.includes(t)
          ? positionsOf(t, 'found', 'answer').filter((m) => m.kind === 'found')
          : view.phase === 'revealed'
            ? positionsOf(t, 'missed', 'answer').filter((m) => m.kind === 'missed')
            : [],
      );
    }
    if (!answered) return [];
    return positionsOf(item.midi, view.phase === 'correct' ? 'found' : 'target', 'answer');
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
  const stringNames = $derived(
    activeStrings.map((i) => displayName(tuning.strings[i]!, { names, octave: false })).join(' '),
  );

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') onStop();
  }
</script>

<svelte:window onkeydown={onKey} />

<div
  class="session mode-{mode}"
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

  {#if mode === 'octaves' && item}
    <div class="ask">
      <div class="name">{nameOf(item.midi)}</div>
      <div class="muted">
        in every octave · frets {settings.fretMin}–{settings.fretMax} · strings {stringNames}
      </div>
      <div class="found-count">
        {view.found.length} of {item.targets.length} found
      </div>
    </div>
  {/if}

  {#if mode === 'fret'}
    <div class="board prompt-board">
      <Fretboard {tuning} {fretCount} {leftHanded} {marks} {activeStrings} {range} stringGap={40} />
    </div>
  {/if}

  <div class="stage">
    <div class="staffbox" class:flash-good={view.phase === 'correct'}>
      <Staff
        {notes}
        scale={mode === 'read' ? 2.1 : mode === 'fret' ? 1.7 : 1.5}
        minTop={extent.top}
        minBottom={extent.bottom}
        reserveLabel
        title={mode === 'read' ? 'Note to play' : 'How it is written'}
      />
    </div>
    <div class="feedback" aria-live="polite">
      {#if view.phase === 'correct'}
        <span class="good big">✓ {item ? nameOf(item.midi) : ''}</span>
      {:else if view.phase === 'revealed'}
        <span class="accent big">
          {mode === 'octaves' ? 'Missing octaves shown' : `It was ${item ? nameOf(item.midi) : ''}`}
        </span>
      {:else if view.ghost !== null}
        <span class="ghost big">✗ that was {nameOf(view.ghost)}</span>
      {:else}
        <span class="muted">
          {mode === 'fret'
            ? 'Play the highlighted note'
            : mode === 'octaves'
              ? 'Play each octave, any order'
              : 'Play the note'}
        </span>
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

  {#if mode !== 'fret'}
    <div class="board">
      <Fretboard {tuning} {fretCount} {leftHanded} {marks} {activeStrings} {range} />
    </div>
  {/if}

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
  .ask {
    text-align: center;
  }
  .ask .name {
    font-size: clamp(3rem, 7vw, 4.5rem);
    font-weight: 800;
    line-height: 1;
  }
  .found-count {
    margin-top: 0.4rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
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
  .mode-octaves .staffbox {
    width: min(100%, 760px);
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
  .prompt-board {
    max-width: 1100px;
  }
  .kbd {
    text-align: center;
    margin: 0;
    font-size: 0.9rem;
  }
</style>
