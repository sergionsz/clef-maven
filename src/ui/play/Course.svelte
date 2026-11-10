<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { SessionEngine, type EngineState } from '../../drill/engine';
  import { KeyboardSource, type InputSource } from '../../drill/input';
  import { AdaptiveSelector } from '../../drill/selector';
  import { summarize, type ResultSummary } from '../../drill/results';
  import type { SessionLength, TimeLimit } from '../../drill/modes';
  import {
    NOTE_ORDER,
    advance,
    courseLevels,
    letterStatus,
    levelItems,
    lettersFor,
    migrateCourse,
    regionLabel,
    stageLabel,
    startOfLevel,
    type CourseItem,
    type CourseState,
    type Level,
  } from '../../drill/course';
  import { loadCourseRaw, loadStats, saveCourse, saveSession, saveStats } from '../../stats/store';
  import { updateStats, type ItemStats } from '../../stats/item-stats';
  import { displayName } from '../../music/note';
  import { app, calibration, startMic, tuning, updateSettings } from '../app.svelte';
  import { href } from '../router.svelte';
  import { holdWakeLock } from '../wake-lock';
  import Session from './Session.svelte';
  import Results from './Results.svelte';

  type Screen = 'overview' | 'session' | 'results';
  let screen = $state<Screen>('overview');
  let error = $state('');
  let loaded = $state(false);

  let course = $state<CourseState>({ version: 1, level: 0, introduced: 1 });
  let stats: Record<string, ItemStats> = {};
  /** Bumped whenever stats change, so derived statuses recompute. */
  let statsTick = $state(0);
  /** Set while reviewing an earlier level (does not move the course position). */
  let review = $state<Level | null>(null);

  let view = $state.raw<EngineState<CourseItem> | null>(null);
  let pool = $state.raw<CourseItem[]>([]);
  let sessionLevel = $state<Level | null>(null);
  let summary = $state.raw<ResultSummary<CourseItem> | null>(null);
  let bestStreak = $state(0);
  let stoppedEarly = $state(false);
  let keyboardOctave = $state<number | null>(null);
  let message = $state('');
  let messageTimer: ReturnType<typeof setTimeout> | undefined;

  let engine: SessionEngine<CourseItem> | null = null;
  let keyboard: KeyboardSource | null = null;
  let cleanup: (() => void)[] = [];

  const t = $derived(tuning());
  const rt = $derived(app.settings.rtTargetMs);
  const names = $derived(app.settings.noteNames);
  const levels = $derived(courseLevels(app.settings.fretCount));
  const current = $derived(levels[course.level] ?? levels[0]!);
  const opts = $derived(app.settings.courseOptions);
  const allStrings = $derived(t.strings.map((_, i) => i));

  onMount(async () => {
    const [raw, s] = await Promise.all([loadCourseRaw(), loadStats('course')]);
    course = migrateCourse(raw, levels.length);
    stats = s;
    statsTick++;
    loaded = true;
    if (app.autoStart) {
      app.autoStart = false;
      start(null);
    }
  });

  onDestroy(() => {
    engine?.stop();
    teardown();
    clearTimeout(messageTimer);
  });

  function letterName(l: string): string {
    // Any pitch with that letter, displayed without octave (solfège aware).
    const m = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[l] ?? 0;
    return displayName(48 + m, { names, octave: false });
  }

  function status(level: Level, letter: (typeof NOTE_ORDER)[number]) {
    void statsTick;
    return letterStatus(level, t, letter, stats, rt);
  }

  function announce(text: string) {
    message = text;
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => (message = ''), 4000);
  }

  function teardown() {
    for (const fn of cleanup) fn();
    cleanup = [];
    keyboard?.dispose();
    keyboard = null;
    keyboardOctave = null;
  }

  /** Starts a session on the current level, or a review of `reviewLevel`. */
  async function start(reviewLevel: Level | null) {
    error = '';
    review = reviewLevel;
    const level = reviewLevel ?? current;
    const letters = reviewLevel ? NOTE_ORDER : lettersFor(course);
    const items = levelItems(level, t, letters);
    if (!items.length) {
      error = 'This level has no notes on your instrument.';
      return;
    }

    let source: InputSource;
    if (app.settings.practiceInput === 'keyboard') {
      keyboard = new KeyboardSource();
      keyboard.attach();
      keyboardOctave = keyboard.octave;
      keyboard.onOctaveChange = (o) => (keyboardOctave = o);
      source = keyboard;
    } else {
      await startMic();
      if (!app.mic) {
        error = app.micError || 'Could not start the microphone.';
        return;
      }
      source = app.mic;
    }

    pool = items;
    sessionLevel = level;
    let recorded = 0;
    const eng = new SessionEngine<CourseItem>({
      pool: items,
      selector: new AdaptiveSelector(stats, rt),
      length: opts.length,
      timeLimitMs: opts.timeLimit * 1000,
      octaveLenient: false,
      nextDelayMs: app.settings.holdCorrectMs,
    });
    engine = eng;
    cleanup.push(source.onEvent((e) => eng.input(e)));
    cleanup.push(
      eng.onChange((s) => {
        for (; recorded < s.attempts.length; recorded++) record(s.attempts[recorded]!, eng);
        view = { ...s, attempts: [...s.attempts] };
        if (s.phase === 'done') finish(s);
      }),
    );
    cleanup.push(holdWakeLock());
    stoppedEarly = false;
    message = '';
    await updateSettings((st) => (st.lastMode = 'course'));
    screen = 'session';
    eng.start();
  }

  function record(a: EngineState<CourseItem>['attempts'][number], eng: SessionEngine<CourseItem>) {
    stats[a.item.key] = updateStats(
      stats[a.item.key],
      { correct: a.result === 'correct', responseMs: a.responseMs, octaveSlip: a.octaveSlip },
      Date.now(),
    );
    saveStats('course', a.item.key, stats[a.item.key]!);
    statsTick++;
    if (review) return;

    const r = advance(course, levels, t, stats, rt);
    if (!r.event) return;
    course = r.state;
    saveCourse(course);
    const level = levels[course.level]!;
    if (r.event.kind === 'note-added') {
      announce(`Every note so far is mastered. New note: ${letterName(r.event.letter)}`);
    } else if (r.event.next) {
      const prev = sessionLevel!;
      announce(
        `${stageLabel(prev.stage)}, ${regionLabel(prev.region)} complete. Next: ${stageLabel(level.stage)}, ${regionLabel(level.region)}`,
      );
    } else {
      announce('Course complete. Everything is mastered!');
      return;
    }
    sessionLevel = level;
    pool = levelItems(level, t, lettersFor(course));
    eng.setPool(pool);
  }

  function finish(s: EngineState<CourseItem>) {
    teardown();
    engine = null;
    summary = summarize(s.attempts);
    bestStreak = s.bestStreak;
    screen = 'results';
    if (s.attempts.length > 0) {
      saveSession({
        version: 1,
        mode: 'course',
        level: sessionLevel?.index,
        at: Date.now(),
        durationMs: performance.now() - s.startedAt,
        total: summary.total,
        correct: summary.correct,
        medianMs: summary.medianMs,
        octaveSlips: summary.octaveSlips,
        input: app.settings.practiceInput,
      });
    }
  }

  function stop() {
    stoppedEarly = true;
    engine?.stop();
  }

  async function jumpTo(level: Level) {
    course = startOfLevel(level);
    await saveCourse(course);
  }

  function levelState(level: Level): 'done' | 'current' | 'ahead' {
    if (level.index < course.level) return 'done';
    return level.index === course.level ? 'current' : 'ahead';
  }

  const LENGTHS: [SessionLength, string][] = [
    [20, '20 notes'],
    [50, '50 notes'],
    [100, '100 notes'],
    ['time5', '5 minutes'],
  ];
  const TIME_LIMITS: [TimeLimit, string][] = [
    [0, 'Off'],
    [5, '5 s'],
    [3, '3 s'],
    [2, '2 s'],
  ];

  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (
      screen === 'overview' &&
      loaded &&
      e.key === 'Enter' &&
      !['BUTTON', 'SELECT', 'INPUT', 'A'].includes(el.tagName)
    ) {
      e.preventDefault();
      start(null);
    }
  }
</script>

<svelte:window onkeydown={onKey} />

{#snippet levelHeader(level: Level, letters: readonly (typeof NOTE_ORDER)[number][])}
  <div class="lvl">
    <span class="lvl-name">
      {review ? 'Review · ' : ''}{stageLabel(level.stage)} · {regionLabel(level.region)}
    </span>
    <span class="chips">
      {#each letters as l (l)}
        {@const st = status(level, l)}
        <span
          class="chip"
          class:mastered={st.mastered === st.total}
          title="{st.mastered} of {st.total} prompts mastered"
        >
          {letterName(l)}<small>{st.mastered}/{st.total}</small>
        </span>
      {/each}
    </span>
  </div>
{/snippet}

{#if screen === 'session' && view && sessionLevel}
  {@const lv = sessionLevel}
  <Session
    prompt={lv.stage === 'fretboard' ? 'name' : 'staff'}
    {view}
    {pool}
    tuning={t}
    range={{ min: lv.region.min, max: lv.region.max }}
    strings={allStrings}
    timeLimit={opts.timeLimit}
    fretCount={app.settings.fretCount}
    leftHanded={app.settings.leftHanded}
    {names}
    {keyboardOctave}
    {message}
    onStop={stop}
  >
    {#snippet header()}
      {@render levelHeader(lv, review ? NOTE_ORDER : lettersFor(course))}
    {/snippet}
  </Session>
{:else if screen === 'results' && summary}
  <Results
    display={sessionLevel?.stage === 'fretboard' ? 'positions' : 'staff'}
    tuning={t}
    fretCount={app.settings.fretCount}
    leftHanded={app.settings.leftHanded}
    {summary}
    {bestStreak}
    {stoppedEarly}
    {names}
    onAgain={() => start(review)}
    onSetup={() => (screen = 'overview')}
  />
{:else if loaded}
  <div class="head">
    <div>
      <h1>Course</h1>
      <p class="muted">
        Learn the fretboard one note and one region at a time, then the bass clef the same way.
      </p>
    </div>
    <button class="primary start" onclick={() => start(null)} disabled={app.starting}>
      {app.starting
        ? 'Starting…'
        : course.level === 0 && course.introduced === 1
          ? 'Start'
          : 'Continue'}
    </button>
  </div>
  {#if error}<p class="bad">{error}</p>{/if}

  <section class="card now">
    <div class="muted small">Now</div>
    {@render levelHeader(current, lettersFor(course))}
    <p class="muted small">
      {#if current.stage === 'fretboard'}
        You'll see a note name and a string; play it on that string within {regionLabel(
          current.region,
        )}.
      {:else}
        You'll see a note on the staff; play that exact pitch anywhere within {regionLabel(
          current.region,
        )}.
      {/if}
      A new note is added once every prompt so far is mastered (5 tries, 90% right, under {rt /
        1000} s).
    </p>
  </section>

  <div class="layout">
    <section class="card">
      <h2>Levels</h2>
      {#each ['fretboard', 'clef'] as stage (stage)}
        <h3>{stageLabel(stage as Level['stage'])}</h3>
        <ol class="levels">
          {#each levels.filter((l) => l.stage === stage) as level (level.index)}
            {@const ls = levelState(level)}
            <li class={ls}>
              <span class="mark">{ls === 'done' ? '✓' : ls === 'current' ? '▶' : ''}</span>
              <span class="lname">
                {regionLabel(level.region)}{level.region.combined ? ' (combined)' : ''}
              </span>
              {#if ls === 'done'}
                <button class="small-btn" onclick={() => start(level)}>Review</button>
              {:else if ls === 'ahead'}
                <button class="small-btn" onclick={() => jumpTo(level)}>Skip to here</button>
              {:else}
                <span class="muted small">current</span>
              {/if}
            </li>
          {/each}
        </ol>
      {/each}
    </section>

    <section class="card options">
      <h2>Session</h2>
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
        {#if app.settings.practiceInput === 'mic' && calibration().noiseFloorDb === undefined}
          <p class="note warn">
            This input is not calibrated yet. <a href={href('check')}>Run the input check</a> first.
          </p>
        {/if}
      </fieldset>
      <fieldset>
        <legend>Length</legend>
        <div class="seg">
          {#each LENGTHS as [v, label] (v)}
            <button
              class:on={opts.length === v}
              aria-pressed={opts.length === v}
              onclick={() => updateSettings((st) => (st.courseOptions.length = v))}>{label}</button
            >
          {/each}
        </div>
      </fieldset>
      <fieldset>
        <legend>Time per note</legend>
        <div class="seg">
          {#each TIME_LIMITS as [v, label] (v)}
            <button
              class:on={opts.timeLimit === v}
              aria-pressed={opts.timeLimit === v}
              onclick={() => updateSettings((st) => (st.courseOptions.timeLimit = v))}
              >{label}</button
            >
          {/each}
        </div>
      </fieldset>
    </section>
  </div>
{/if}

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
  h2 {
    font-size: 1.1rem;
    margin: 0 0 0.75rem;
  }
  h3 {
    font-size: 0.95rem;
    margin: 0.75rem 0 0.25rem;
    color: var(--muted);
  }
  .start {
    font-size: 1.2rem;
    min-width: 9rem;
    min-height: 52px;
  }
  .now {
    margin-bottom: 1rem;
  }
  .now p {
    margin: 0.5rem 0 0;
  }
  .small {
    font-size: 0.9rem;
  }
  .lvl {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    align-items: center;
    justify-content: center;
  }
  .now .lvl {
    justify-content: flex-start;
    margin-top: 0.25rem;
  }
  .lvl-name {
    font-weight: 700;
    font-size: 1.1rem;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .chip {
    display: inline-flex;
    align-items: baseline;
    gap: 0.25rem;
    padding: 0.15rem 0.6rem;
    border-radius: 999px;
    border: 2px solid var(--border);
    font-weight: 700;
  }
  .chip small {
    font-weight: 500;
    color: var(--muted);
    font-size: 0.75rem;
  }
  .chip.mastered {
    border-color: var(--good);
    color: var(--good);
  }
  .layout {
    display: grid;
    grid-template-columns: 1fr minmax(300px, 400px);
    gap: 1rem;
    align-items: start;
  }
  @media (max-width: 860px) {
    .layout {
      grid-template-columns: 1fr;
    }
  }
  .levels {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.25rem;
  }
  .levels li {
    display: grid;
    grid-template-columns: 1.5rem 1fr auto;
    align-items: center;
    gap: 0.5rem;
    padding: 0.3rem 0.5rem;
    border-radius: 8px;
  }
  .levels li.current {
    background: color-mix(in srgb, var(--accent) 15%, transparent);
    font-weight: 600;
  }
  .levels li.done .mark {
    color: var(--good);
  }
  .levels li.ahead .lname {
    color: var(--muted);
  }
  .small-btn {
    min-height: 32px;
    padding: 0.2rem 0.7rem;
    font-size: 0.85rem;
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
  .note {
    margin: 0.5rem 0 0;
    font-size: 0.9rem;
  }
</style>
