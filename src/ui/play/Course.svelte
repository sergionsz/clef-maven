<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { SessionEngine, type EngineState } from '../../drill/engine';
  import { KeyboardSource, type InputSource } from '../../drill/input';
  import { SpacedSelector } from '../../drill/selector';
  import { summarize, type ResultSummary } from '../../drill/results';
  import type { SessionLength, TimeLimit } from '../../drill/modes';
  import {
    advance,
    courseLabel,
    courseLevels,
    courseNoteName,
    firstUnmastered,
    isV1Course,
    levelPool,
    migrateCourse,
    migrateV1Stats,
    initialCourse,
    partLabel,
    levelPart,
    boxLabel,
    SpellingSelector,
    type CourseId,
    type CourseItem,
    type CourseState,
    type Level,
  } from '../../drill/course';
  import { loadCourseRaw, loadStats, saveCourse, saveSession, saveStats } from '../../stats/store';
  import { mastery, updateStats, type ItemStats } from '../../stats/item-stats';
  import { displayName } from '../../music/note';
  import { app, calibration, startMic, tuning, updateSettings } from '../app.svelte';
  import { href } from '../router.svelte';
  import { holdWakeLock } from '../wake-lock';
  import { HEAT_STAFF_KIND, heatOf, toneOf } from '../heat';
  import Session from './Session.svelte';
  import Results from './Results.svelte';
  import Fretboard, { type FretMark } from '../Fretboard.svelte';
  import Staff, { type StaffNote } from '../Staff.svelte';

  let { id }: { id: CourseId } = $props();

  type Screen = 'overview' | 'session' | 'results';
  let screen = $state<Screen>('overview');
  let error = $state('');
  let loaded = $state(false);

  /** Both courses' levels; this page shows and changes only `id`. */
  let course = $state<CourseState>(initialCourse());
  let stats: Record<string, ItemStats> = {};
  /** Bumped whenever stats change, so derived views recompute. */
  let statsTick = $state(0);
  /** True while reviewing learned notes only (no new note, no advancing). */
  let reviewing = $state(false);
  let jumpTarget = $state(0);

  let view = $state.raw<EngineState<CourseItem> | null>(null);
  let pool = $state.raw<CourseItem[]>([]);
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
  const fretCount = $derived(app.settings.fretCount);
  const levels = $derived(courseLevels(t, fretCount, id));
  const level = $derived(course[id]);
  const current = $derived(levels[level] ?? levels[0]!);
  const other = $derived<CourseId>(id === 'fretboard' ? 'clef' : 'fretboard');
  const opts = $derived(app.settings.courseOptions);
  const allStrings = $derived(t.strings.map((_, i) => i));
  /** Progress through each part of the course: naturals, then sharps and flats. */
  const parts = $derived(
    [false, true].map((acc) => {
      const ls = levels.filter((l) => l.accidentals === acc);
      return {
        label: partLabel(acc),
        unit: id === 'fretboard' ? 'spots' : 'notes',
        total: ls.length,
        done: ls.filter((l) => l.index < level).length,
      };
    }),
  );
  const learned = $derived(levels.slice(0, level));

  function setLevel(n: number) {
    course = { ...course, [id]: n };
    saveCourse(course);
  }

  onMount(async () => {
    const [raw, s] = await Promise.all([loadCourseRaw(), loadStats('course')]);
    stats = s;
    if (isV1Course(raw)) {
      // The region-based course stored stats per region; carry them over to spots.
      for (const [k, v] of Object.entries(migrateV1Stats(s, t))) {
        if (!stats[k] || stats[k]!.attempts < v.attempts) {
          stats[k] = v;
          saveStats('course', k, v);
        }
      }
      const resume = (c: CourseId) => firstUnmastered(courseLevels(t, fretCount, c), stats, rt);
      course = { version: 4, fretboard: resume('fretboard'), clef: resume('clef') };
      saveCourse(course);
    } else {
      course = migrateCourse(raw, t, fretCount);
      // Older versions are rewritten in the current shape.
      if ((raw as { version?: number } | null)?.version !== 4) saveCourse(course);
    }
    jumpTarget = course[id];
    statsTick++;
    loaded = true;
    if (app.autoStart) {
      app.autoStart = false;
      start(false);
    }
  });

  onDestroy(() => {
    engine?.stop();
    teardown();
    clearTimeout(messageTimer);
  });

  const nameOf = (m: number) => displayName(m, { names, octave: false });
  const stringName = (i: number) => nameOf(t.strings[i]!);

  /** "E on the D string (fret 2)", "F♯/G♭ on the D string (fret 4)" or "G♭3 on the staff". */
  function describe(item: CourseItem): string {
    if (item.stage === 'fretboard' && item.position) {
      const f = item.position.fret;
      return `${courseNoteName(item, names)} on the ${stringName(item.position.string)} string (${f === 0 ? 'open' : `fret ${f}`})`;
    }
    return `${courseNoteName(item, names)} on the staff`;
  }

  /** Announcement when the course moves from naturals to sharps and flats. */
  function partIntro(next: Level): string {
    const where = id === 'fretboard' ? 'on the fretboard' : 'on the staff';
    return `Every natural ${where} is learned! Now sharps and flats: ${describe(next.item)}`;
  }

  function announce(text: string) {
    message = text;
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => (message = ''), 5000);
  }

  function teardown() {
    for (const fn of cleanup) fn();
    cleanup = [];
    keyboard?.dispose();
    keyboard = null;
    keyboardOctave = null;
  }

  /** Starts a session on the current level, or a review of everything learned. */
  async function start(review: boolean) {
    error = '';
    reviewing = review && level > 0;
    const items = reviewing ? levelPool(levels, level - 1) : levelPool(levels, level);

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
    const selector = new SpacedSelector<CourseItem>(stats, rt, () =>
      reviewing ? null : (levels[course[id]]?.item.key ?? null),
    );
    let recorded = 0;
    const eng = new SessionEngine<CourseItem>({
      pool: items,
      selector: new SpellingSelector(selector),
      length: opts.length,
      timeLimitMs: opts.timeLimit * 1000,
      octaveLenient: false,
      nextDelayMs: app.settings.holdCorrectMs,
    });
    engine = eng;
    cleanup.push(source.onEvent((e) => eng.input(e)));
    cleanup.push(
      eng.onChange((s) => {
        for (; recorded < s.attempts.length; recorded++) {
          record(s.attempts[recorded]!, eng, selector);
        }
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

  function record(
    a: EngineState<CourseItem>['attempts'][number],
    eng: SessionEngine<CourseItem>,
    selector: SpacedSelector<CourseItem>,
  ) {
    const correct = a.result === 'correct';
    selector.result(a.item.key, correct);
    stats[a.item.key] = updateStats(
      stats[a.item.key],
      { correct, responseMs: a.responseMs, octaveSlip: a.octaveSlip },
      Date.now(),
    );
    saveStats('course', a.item.key, stats[a.item.key]!);
    statsTick++;
    if (reviewing) return;

    const r = advance(course[id], levels, stats, rt);
    if (!r.event) return;
    setLevel(r.level);
    jumpTarget = r.level;
    if (!r.event.next) {
      announce(`${courseLabel(id)} course complete: every note is learned!`);
      return;
    }
    announce(
      r.event.next.accidentals && !r.event.learned.accidentals
        ? partIntro(r.event.next)
        : r.event.next.box && r.event.next.box.min !== levels[r.event.next.index - 1]?.box?.min
          ? `Every spot in ${boxLabel(levels[r.event.next.index - 1]!.box!)} is learned! Moving up to ${boxLabel(r.event.next.box)}: ${describe(r.event.next.item)}`
          : `Learned: ${describe(r.event.learned)}. New: ${describe(r.event.next.item)}`,
    );
    pool = levelPool(levels, r.level);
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
        course: id,
        level,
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

  function jump() {
    setLevel(jumpTarget);
  }

  // ---- Overview maps ----

  const fbMarks = $derived.by((): FretMark[] => {
    void statsTick;
    const marks: FretMark[] = [];
    for (const l of levels) {
      if (!l.item.position || l.index > level) continue;
      const s = stats[l.item.key];
      const isNew = l.index === level;
      const heat = heatOf(s, rt);
      marks.push({
        ...l.item.position,
        kind: isNew
          ? 'target'
          : heat === 'mastered'
            ? 'heat-mastered'
            : heat === 'unseen'
              ? 'heat-new'
              : heat === 'new'
                ? `heat-new-${toneOf(s)}`
                : `heat-${heat}`,
        label: isNew ? '?' : nameOf(l.item.midi),
        title: describe(l.item),
      });
    }
    return marks;
  });

  const staffNotes = $derived.by((): StaffNote[] => {
    void statsTick;
    return levels
      .filter((l) => l.stage === 'clef' && l.index <= level)
      .map((l) => l.item)
      .sort((a, b) => a.midi - b.midi)
      .map((item) => ({
        midi: item.written,
        pref: item.pref,
        kind:
          item.key === current.item.key ? 'accent' : HEAT_STAFF_KIND[heatOf(stats[item.key], rt)],
      }));
  });

  const reviewCount = $derived(Math.max(0, level));
  const learnedMastered = $derived.by(() => {
    void statsTick;
    return learned.filter((l) => mastery(stats[l.item.key], rt) === 'mastered').length;
  });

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
      start(false);
    }
  }
</script>

<svelte:window onkeydown={onKey} />

{#if screen === 'session' && view}
  <Session
    prompt="auto"
    {view}
    {pool}
    tuning={t}
    range={{ min: 0, max: fretCount }}
    strings={allStrings}
    timeLimit={opts.timeLimit}
    {fretCount}
    leftHanded={app.settings.leftHanded}
    {names}
    {keyboardOctave}
    {message}
    onStop={stop}
  >
    {#snippet header()}
      <div class="lvl">
        {#if reviewing}
          <span class="lvl-name">Review · {pool.length} learned notes</span>
        {:else}
          <span class="lvl-name">{courseLabel(id)} · Level {level + 1} · {levelPart(current)}</span>
          <span class="muted">New: <strong>{describe(current.item)}</strong></span>
          {#if reviewCount}<span class="muted">+ {reviewCount} to review</span>{/if}
        {/if}
      </div>
    {/snippet}
  </Session>
{:else if screen === 'results' && summary}
  <Results
    display={id === 'fretboard' ? 'positions' : 'staff'}
    tuning={t}
    {fretCount}
    leftHanded={app.settings.leftHanded}
    {summary}
    {bestStreak}
    {stoppedEarly}
    {names}
    onAgain={() => start(reviewing)}
    onSetup={() => (screen = 'overview')}
  />
{:else if loaded}
  <div class="head">
    <div>
      <h1>{courseLabel(id)} course</h1>
      <p class="muted">
        {#if id === 'fretboard'}
          Learn where every note is on the neck: a note name and a string, play it.
        {:else}
          Learn to read the bass clef: a note on the staff, play it anywhere on the neck.
        {/if}
        One new note at a time, with everything you've learned coming back for review; naturals first,
        then sharps and flats.
        <a href={href(id === 'fretboard' ? 'course-clef' : 'course-fretboard')}
          >{courseLabel(other)} course</a
        >
      </p>
    </div>
    <button class="primary start" onclick={() => start(false)} disabled={app.starting}>
      {app.starting ? 'Starting…' : level === 0 ? 'Start' : 'Continue'}
    </button>
  </div>
  {#if error}<p class="bad">{error}</p>{/if}

  <section class="card now">
    <div class="now-head">
      <span class="lvl-name">Level {level + 1} of {levels.length}</span>
      <span class="muted">{levelPart(current)}</span>
    </div>
    <p class="new">New note: <strong>{describe(current.item)}</strong></p>
    <p class="muted small">
      {#if reviewCount}
        Sessions mix it with the {reviewCount} notes learned so far ({learnedMastered} currently mastered),
        on a spaced schedule.
      {/if}
      The next note opens once this one is mastered: 5 tries, 90% right, under {rt / 1000} s.
    </p>
    <div class="bars">
      {#each parts as p (p.label)}
        <div>
          <span class="muted small">{p.label}</span>
          <div class="bar"><div style:width="{(p.done / p.total) * 100}%"></div></div>
          <span class="small">{p.done} / {p.total} {p.unit}</span>
        </div>
      {/each}
    </div>
  </section>

  {#if id === 'fretboard'}
    <section class="card">
      <h2>Fretboard so far</h2>
      <Fretboard tuning={t} {fretCount} leftHanded={app.settings.leftHanded} marks={fbMarks} />
      <p class="muted small">
        Learned spots are coloured by how well you know them; the new one is marked "?".
      </p>
    </section>
  {:else}
    <section class="card">
      <h2>Bass clef so far</h2>
      <Staff notes={staffNotes} scale={1.3} />
      <p class="muted small">
        Learned notes are coloured by how well you know them; the new one is highlighted.
      </p>
    </section>
  {/if}

  <div class="layout">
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

    <section class="card options">
      <h2>Review and jump</h2>
      <div>
        <button onclick={() => start(true)} disabled={level === 0}>
          Review learned notes only
        </button>
        <p class="muted small">Practise what you know without a new note.</p>
      </div>
      <div class="jump">
        <label>
          Go to level
          <select bind:value={jumpTarget}>
            {#each levels as l (l.index)}
              <option value={l.index}>{l.index + 1}. {levelPart(l)}: {describe(l.item)}</option>
            {/each}
          </select>
        </label>
        <button onclick={jump} disabled={jumpTarget === level}>Go</button>
      </div>
      <p class="muted small">
        Jumping back makes that the new note again; jumping ahead treats every earlier note as
        learned (they join the review).
      </p>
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
    max-width: 52rem;
  }
  h2 {
    font-size: 1.1rem;
    margin: 0 0 0.75rem;
  }
  section {
    margin-bottom: 1rem;
  }
  .start {
    font-size: 1.2rem;
    min-width: 9rem;
    min-height: 52px;
  }
  .now-head {
    display: flex;
    gap: 1rem;
    align-items: baseline;
  }
  .lvl-name {
    font-weight: 700;
    font-size: 1.1rem;
  }
  .new {
    font-size: 1.3rem;
    margin: 0.4rem 0;
  }
  .small {
    font-size: 0.9rem;
  }
  .now p.small {
    margin: 0;
  }
  .bars {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.5rem;
    margin-top: 0.75rem;
  }
  .bars > div {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 0.6rem;
    align-items: center;
  }
  .bar {
    height: 8px;
    border-radius: 4px;
    background: var(--meter-bg);
    overflow: hidden;
  }
  .bar > div {
    height: 100%;
    background: var(--good);
  }
  .lvl {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1rem;
    align-items: baseline;
    justify-content: center;
  }
  .layout {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
    align-items: start;
  }
  @media (max-width: 860px) {
    .layout,
    .bars {
      grid-template-columns: 1fr;
    }
  }
  .options {
    display: grid;
    gap: 1rem;
  }
  .options p {
    margin: 0.35rem 0 0;
  }
  fieldset {
    border: none;
    margin: 0;
    padding: 0;
  }
  legend,
  label {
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
  .jump {
    display: flex;
    gap: 0.5rem;
    align-items: end;
  }
  .jump label {
    display: grid;
    gap: 0.25rem;
    flex: 1;
    min-width: 0;
  }
  .jump select {
    width: 100%;
  }
  .note {
    margin: 0.5rem 0 0;
    font-size: 0.9rem;
  }
</style>
