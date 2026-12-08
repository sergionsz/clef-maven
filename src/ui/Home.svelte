<script lang="ts">
  import { onMount } from 'svelte';
  import { go, href } from './router.svelte';
  import { app, calibration, startMic, tuning } from './app.svelte';
  import { MODES } from '../drill/modes';
  import {
    COURSE_IDS,
    courseLabel,
    courseLevels,
    courseNoteName,
    migrateCourse,
    partLabel,
    type CourseId,
    type CourseState,
  } from '../drill/course';
  import { loadCourseRaw } from '../stats/store';
  import { displayName } from '../music/note';

  const cal = $derived(calibration());
  const calibrated = $derived(cal.noiseFloorDb !== undefined && cal.openStrings !== undefined);
  let course = $state<CourseState | null>(null);

  onMount(async () => {
    course = migrateCourse(await loadCourseRaw(), tuning(), app.settings.fretCount);
  });

  const BLURB: Record<CourseId, string> = {
    fretboard:
      'A note name and a string: play it. Starts with F on the D string and grows to the whole neck.',
    clef: "A note on the staff: play it anywhere on the neck. Starts with the F between the clef's dots.",
  };

  const cards = $derived(
    COURSE_IDS.map((id) => {
      const levels = courseLevels(tuning(), app.settings.fretCount, id);
      const level = course ? levels[course[id]] : undefined;
      let next = '';
      if (level) {
        const p = level.item.position;
        next = `${courseNoteName(level.item, app.settings.noteNames)}${
          p
            ? ` on the ${displayName(tuning().strings[p.string]!, { octave: false })} string`
            : ' on the staff'
        }`;
      }
      return { id, levels, level, next, fresh: !course || course[id] === 0 };
    }),
  );

  async function quickStart(id: CourseId) {
    // Start the mic inside the click so the browser allows audio.
    if (app.settings.practiceInput === 'mic') await startMic();
    app.autoStart = true;
    go(id === 'fretboard' ? 'course-fretboard' : 'course-clef');
  }
</script>

<section class="hero">
  <h1>Learn the fretboard and the bass clef</h1>
  <p class="muted">
    Play notes on your bass and the app listens. Two courses, practised separately: each adds one
    note at a time as you master the last, and earlier notes keep coming back for review. The
    fretboard is a good place to start.
  </p>
  {#if app.micError}<p class="bad">{app.micError}</p>{/if}
</section>

<div class="cards courses">
  {#each cards as c (c.id)}
    <section class="card course" data-course={c.id}>
      <h2>{courseLabel(c.id)} course</h2>
      <p class="muted">{BLURB[c.id]}</p>
      <div class="actions">
        <button
          class="cta"
          class:primary={c.id === 'fretboard'}
          onclick={() => quickStart(c.id)}
          disabled={app.starting}
          aria-label="{c.fresh ? 'Start' : 'Continue'} the {courseLabel(c.id).toLowerCase()} course"
        >
          {c.fresh ? 'Start' : 'Continue'}
        </button>
        <a href={href(c.id === 'fretboard' ? 'course-fretboard' : 'course-clef')}>Overview</a>
      </div>
      {#if c.level}
        <p class="muted small">
          Level {c.level.index + 1} of {c.levels.length} · {partLabel(c.level.accidentals)} · new note:
          {c.next}
        </p>
      {/if}
    </section>
  {/each}
</div>
<p class="muted small tuning">{tuning().label}</p>

<h2 class="section">Free practice</h2>
<div class="cards">
  <a class="card mode" href={href('read')}>
    <h2>{MODES.read.label}</h2>
    <p class="muted">{MODES.read.description} You choose the strings and frets.</p>
  </a>
  <a class="card mode" href={href('tune')}>
    <h2>Tuner</h2>
    <p class="muted">
      Tune your bass before you practise, with the same microphone the drills use.
    </p>
  </a>
  <a class="card mode" href={href('check')}>
    <h2>Input check</h2>
    <p class="muted">
      {calibrated ? 'Level meter and calibration.' : 'Not calibrated yet: start here.'}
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
    margin: 1rem 0 1.25rem;
  }
  .courses {
    grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  }
  .course p {
    margin: 0.25rem 0 0;
  }
  .tuning {
    margin: 0.5rem 0 2rem;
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
    min-width: 9rem;
    font-size: 1.05rem;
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
