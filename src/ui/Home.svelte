<script lang="ts">
  import { href } from './router.svelte';
  import { calibration, tuning } from './app.svelte';

  const cal = $derived(calibration());
  const calibrated = $derived(cal.noiseFloorDb !== undefined && cal.openStrings !== undefined);
</script>

<section class="hero">
  <h1>Read bass clef by playing it</h1>
  <p class="muted">
    The app shows a note, listens to your bass, and checks what you play. Start by checking that
    your input hears every string in the right octave.
  </p>
  <a class="cta" href={href('check')}>{calibrated ? 'Input check' : 'Set up your input'}</a>
  <p class="muted small">Instrument: {tuning().label}</p>
</section>

<section class="card">
  <h2>Practice modes</h2>
  <ul>
    <li>Read and play</li>
    <li>Fretboard to staff</li>
    <li>Find every octave</li>
  </ul>
  <p class="muted">Coming next (milestone 3).</p>
</section>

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
  .cta {
    display: inline-block;
    margin-top: 0.5rem;
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 700;
    padding: 0.9rem 1.4rem;
    border-radius: 12px;
    text-decoration: none;
    font-size: 1.15rem;
  }
  .small {
    font-size: 0.9rem;
  }
  h2 {
    margin-top: 0;
    font-size: 1.1rem;
  }
  ul {
    margin: 0 0 0.5rem;
    padding-left: 1.2rem;
  }
  .dev {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    margin-top: 2rem;
    font-size: 0.95rem;
  }
</style>
