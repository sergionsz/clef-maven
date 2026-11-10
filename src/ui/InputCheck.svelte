<script lang="ts">
  import InputPicker from './check/InputPicker.svelte';
  import LiveNote from './check/LiveNote.svelte';
  import NoiseFloor from './check/NoiseFloor.svelte';
  import OpenStringTest from './check/OpenStringTest.svelte';
  import AccuracyTest from './check/AccuracyTest.svelte';
  import EventLog from './check/EventLog.svelte';
</script>

<h1>Input check</h1>
<div class="stack">
  <InputPicker />
  <LiveNote />
  <NoiseFloor />
  <OpenStringTest />
  <AccuracyTest />
  <details class="card">
    <summary>Note events</summary>
    <EventLog />
  </details>
</div>

<style>
  h1 {
    font-size: 1.5rem;
    margin: 0.5rem 0 1rem;
  }
  .stack {
    display: grid;
    gap: 1rem;
  }
  summary {
    cursor: pointer;
    font-weight: 600;
    margin-bottom: 0.5rem;
  }
</style>
