<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { SessionEngine, type EngineState } from '../../drill/engine';
  import { KeyboardSource, type InputSource } from '../../drill/input';
  import { MODES, buildPool, type ModeId, type PoolItem } from '../../drill/modes';
  import { AdaptiveSelector } from '../../drill/selector';
  import { summarize, type ResultSummary } from '../../drill/results';
  import { loadStats, saveSession, saveStats } from '../../stats/store';
  import { masteredShare, updateStats, type ItemStats } from '../../stats/item-stats';
  import { app, startMic, tuning, updateSettings } from '../app.svelte';
  import Setup from './Setup.svelte';
  import Session from './Session.svelte';
  import Results from './Results.svelte';
  import { holdWakeLock } from '../wake-lock';

  let { mode }: { mode: ModeId } = $props();

  type Screen = 'setup' | 'session' | 'results';
  let screen = $state<Screen>('setup');
  let error = $state('');
  let view = $state.raw<EngineState<PoolItem> | null>(null);
  let summary = $state.raw<ResultSummary<PoolItem> | null>(null);
  let bestStreak = $state(0);
  let stoppedEarly = $state(false);
  let keyboardOctave = $state<number | null>(null);
  /** Share of the pool mastered after the session (0 to 1). */
  let mastered = $state(0);
  let poolKeys: string[] = [];
  let stats: Record<string, ItemStats> = {};
  let currentPool = $state.raw<PoolItem[]>([]);

  let engine: SessionEngine<PoolItem> | null = null;
  let keyboard: KeyboardSource | null = null;
  let cleanup: (() => void)[] = [];

  function teardown() {
    for (const fn of cleanup) fn();
    cleanup = [];
    keyboard?.dispose();
    keyboard = null;
    keyboardOctave = null;
  }

  async function start() {
    error = '';
    const settings = app.settings.modes[mode];
    const pool = buildPool(mode, tuning(), settings);
    if (!pool.length) {
      error = 'Nothing matches these settings.';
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

    stats = await loadStats(mode);
    poolKeys = pool.map((p) => p.key);
    currentPool = pool;
    const rtTarget = app.settings.rtTargetMs;
    let recorded = 0;

    const eng = new SessionEngine<PoolItem>({
      pool,
      selector: new AdaptiveSelector(stats, rtTarget),
      length: settings.length,
      timeLimitMs: settings.timeLimit * 1000,
      octaveLenient: MODES[mode].fields.includes('octaveLenient') && settings.octaveLenient,
      maxMisses: MODES[mode].maxMisses,
      nextDelayMs: app.settings.holdCorrectMs,
    });
    engine = eng;
    cleanup.push(source.onEvent((e) => eng.input(e)));
    cleanup.push(
      eng.onChange((s) => {
        // Record each finished attempt at once, so the selector adapts within the session.
        for (; recorded < s.attempts.length; recorded++) {
          const a = s.attempts[recorded]!;
          const rec = updateStats(
            stats[a.item.key],
            {
              correct: a.result === 'correct',
              // Per note found, so one response-time target fits every mode.
              responseMs: a.responseMs === null ? null : a.responseMs / a.item.targets.length,
              octaveSlip: a.octaveSlip,
            },
            Date.now(),
          );
          stats[a.item.key] = rec;
          saveStats(mode, a.item.key, rec);
        }
        view = { ...s, attempts: [...s.attempts] };
        if (s.phase === 'done') finish(s);
      }),
    );
    stoppedEarly = false;
    await updateSettings((st) => (st.lastMode = mode));
    cleanup.push(holdWakeLock());
    screen = 'session';
    eng.start();
  }

  function finish(s: EngineState<PoolItem>) {
    teardown();
    engine = null;
    summary = summarize(s.attempts);
    bestStreak = s.bestStreak;
    mastered = masteredShare(poolKeys, stats, app.settings.rtTargetMs);
    screen = 'results';
    if (s.attempts.length > 0) {
      saveSession({
        version: 1,
        mode,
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

  onMount(() => {
    if (app.autoStart) {
      app.autoStart = false;
      start();
    }
  });

  onDestroy(() => {
    engine?.stop();
    teardown();
  });
</script>

{#if screen === 'session' && view}
  <Session
    prompt="staff"
    {view}
    pool={currentPool}
    range={{ min: app.settings.modes[mode].fretMin, max: app.settings.modes[mode].fretMax }}
    strings={app.settings.modes[mode].strings}
    timeLimit={app.settings.modes[mode].timeLimit}
    tuning={tuning()}
    fretCount={app.settings.fretCount}
    leftHanded={app.settings.leftHanded}
    names={app.settings.noteNames}
    {keyboardOctave}
    onStop={stop}
  />
{:else if screen === 'results' && summary}
  <Results
    display="staff"
    tuning={tuning()}
    fretCount={app.settings.fretCount}
    leftHanded={app.settings.leftHanded}
    {summary}
    {bestStreak}
    {stoppedEarly}
    {mastered}
    names={app.settings.noteNames}
    onAgain={start}
    onSetup={() => (screen = 'setup')}
  />
{:else}
  <Setup {mode} onStart={start} {error} />
{/if}
