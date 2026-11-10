<script lang="ts">
  import { onMount } from 'svelte';
  import { go, href } from './router.svelte';
  import { app, calibration, startMic, tuning } from './app.svelte';
  import { MODES } from '../drill/modes';
  import { courseLevels, migrateCourse, stageLabel, type CourseState } from '../drill/course';
  import { loadCourseRaw } from '../stats/store';
  import { displayName } from '../music/note';

  const cal = $derived(calibration());
  const calibrated = $derived(cal.noiseFloorDb !== undefined && cal.openStrings !== undefined);
  const levels = $derived(courseLevels(tuning(), app.settings.fretCount));
  let course = $state<CourseState | null>(null);

  onMount(async () => {
    course = migrateCourse(await loadCourseRaw(), levels.length);
  });

  const level = $derived(course ? levels[course.level] : undefined);
  const notes = $derived(
    level ? displayName(level.item.midi, { names: app.settings.noteNames, octave: false }) : '',
  );
  const fresh = $derived(!course || course.level === 0);

  async function quickStart() {
    // Start the mic inside the click so the browser allows audio.
    if (app.settings.practiceInput === 'mic') await startMic();
    app.autoStart = true;
    go('course');
  }
</script>

<section class="hero">
  <h1>Learn the fretboard, then the bass clef</h1>
  <p class="muted">
    Play notes on your bass and the app listens. You start with F on the D string; each time you
    master a note, a neighbouring one is added, and earlier notes keep coming back for review.
  </p>
  <div class="actions">
    <button class="primary cta" onclick={quickStart}>
      {fresh ? 'Start the course' : 'Continue the course'}
    </button>
    <a href={href('course')}>Course overview</a>
  </div>
  {#if level}
    <p class="muted small">
      Level {level.index + 1} of {levels.length} · {stageLabel(level.stage)} · new note: {notes}{level
        .item.position
        ? ` on the ${displayName(tuning().strings[level.item.position.string]!, { octave: false })} string`
        : ' on the staff'} · {tuning().label}
    </p>
  {/if}
  {#if app.micError}<p class="bad">{app.micError}</p>{/if}
</section>

<h2 class="section">Free practice</h2>
<div class="cards">
  <a class="card mode" href={href('read')}>
    <h2>{MODES.read.label}</h2>
    <p class="muted">{MODES.read.description} You choose the strings and frets.</p>
  </a>
  <a class="card mode" href={href('check')}>
    <h2>Input check</h2>
    <p class="muted">
      {calibrated ? 'Tuner, level meter and calibration.' : 'Not calibrated yet: start here.'}
    </p>
  </a>
</div>

<section class="dev">
  <a href={href('record')}>Record test clips</a>
  <a href={href('gallery')}>Staff and fretboard gallery</a>
  <a href="?debug#/check">Input check with debug overlay</a>
</section>

<style>
  .hero {
    margin: 1rem 0 2rem;
  }
  h1 {
    font-size: clamp(1.6rem, 6vw, 2.4rem);
    line-height: 1.15;
    margin: 0 0 0.5rem;
  }
  .actions {
    display: flex;
    gap: 1.25rem;
    align-items: center;
    margin-top: 1rem;
  }
  .cta {
    font-size: 1.15rem;
    padding: 0.9rem 1.4rem;
    border-radius: 12px;
  }
  .small {
    font-size: 0.9rem;
  }
  h2.section {
    font-size: 0.95rem;
    color: var(--muted);
    margin: 0 0 0.5rem;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 1rem;
  }
  .mode {
    text-decoration: none;
    color: var(--text);
  }
  a.mode:hover {
    border-color: var(--accent);
  }
  h2 {
    margin: 0 0 0.25rem;
    font-size: 1.1rem;
  }
  .mode p {
    margin: 0;
  }
  .dev {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    margin-top: 2rem;
    font-size: 0.95rem;
  }
</style>
