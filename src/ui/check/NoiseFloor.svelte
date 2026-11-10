<script lang="ts">
  import type { DetectorFrame } from '../../audio/detector';
  import { noiseFloorFrom } from '../../audio/calibration';
  import { app, calibration, updateCalibration } from '../app.svelte';

  let busy = $state(false);
  const floor = $derived(calibration().noiseFloorDb);

  async function measure() {
    const mic = app.mic;
    if (!mic) return;
    busy = true;
    const frames: DetectorFrame[] = [];
    const off = mic.onFrame((f) => frames.push(f));
    await new Promise((r) => setTimeout(r, 1000));
    off();
    const db = noiseFloorFrom(frames);
    mic.analyzer.noiseFloorDb = db;
    await updateCalibration((c) => (c.noiseFloorDb = db));
    busy = false;
  }
</script>

<div class="card">
  <h2>1. Noise floor</h2>
  <p class="muted">Mute the strings with your hand and keep quiet for one second.</p>
  <div class="row">
    <button class="primary" onclick={measure} disabled={!app.mic || busy}>
      {busy ? 'Listening… stay quiet' : floor === undefined ? 'Measure' : 'Measure again'}
    </button>
    <span>
      {#if floor !== undefined}
        Noise floor <strong>{floor.toFixed(0)} dB</strong>; notes must be 12 dB louder.
      {:else}
        <span class="warn">Not measured for this input yet.</span>
      {/if}
    </span>
  </div>
</div>

<style>
  h2 {
    margin: 0 0 0.25rem;
    font-size: 1.1rem;
  }
  p {
    margin: 0 0 0.75rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    align-items: center;
  }
</style>
