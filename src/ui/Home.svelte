<script lang="ts">
  import { go, href } from './router.svelte';
  import { app, calibration, startMic, tuning } from './app.svelte';
  import { MODES } from '../drill/modes';

  const cal = $derived(calibration());
  const calibrated = $derived(cal.noiseFloorDb !== undefined && cal.openStrings !== undefined);
  const s = $derived(app.settings.modes.read);
  const strings = $derived(
    s.strings.filter((i) => i < tuning().strings.length).length === tuning().strings.length
      ? 'all strings'
      : `${s.strings.filter((i) => i < tuning().strings.length).length} strings`,
  );
  const summary = $derived(
    `${strings}, frets ${s.fretMin}–${s.fretMax}, ${s.accidentals === 'naturals' ? 'naturals' : s.accidentals}, ${s.length === 'time5' ? '5 minutes' : `${s.length} notes`}`,
  );

  async function quickStart() {
    // Start the mic inside the click so the browser allows audio.
    if (app.settings.practiceInput === 'mic') await startMic();
    app.autoStart = true;
    go('read');
  }
</script>

<section class="hero">
  <h1>Read bass clef by playing it</h1>
  <p class="muted">The app shows a note, listens to your bass, and checks what you play.</p>
  <div class="actions">
    <button class="primary cta" onclick={quickStart}>Start {MODES.read.label}</button>
    <a href={href('read')}>Settings</a>
  </div>
  <p class="muted small">{summary} · {tuning().label}</p>
  {#if app.micError}<p class="bad">{app.micError}</p>{/if}
</section>

<div class="cards">
  <a class="card mode" href={href('read')}>
    <h2>{MODES.read.label}</h2>
    <p class="muted">{MODES.read.description}</p>
  </a>
  <div class="card mode soon">
    <h2>Fretboard to staff</h2>
    <p class="muted">Coming soon.</p>
  </div>
  <div class="card mode soon">
    <h2>Find every octave</h2>
    <p class="muted">Coming soon.</p>
  </div>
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
  .soon {
    opacity: 0.55;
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
