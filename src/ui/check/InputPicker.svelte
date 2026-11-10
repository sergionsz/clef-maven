<script lang="ts">
  import { onMount } from 'svelte';
  import { listInputs, type InputChannel } from '../../audio/mic';
  import { TUNINGS, type TuningId } from '../../music/bass';
  import { midiToFreq } from '../../music/note';
  import { lowestString } from '../../music/bass';
  import { app, restartMic, startMic, stopMic, updateSettings } from '../app.svelte';

  let devices = $state<MediaDeviceInfo[]>([]);

  async function refresh() {
    devices = await listInputs();
  }

  onMount(() => {
    refresh();
    navigator.mediaDevices?.addEventListener?.('devicechange', refresh);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refresh);
  });

  // Labels appear after permission is granted.
  $effect(() => {
    if (app.mic) refresh();
  });

  async function onDevice(e: Event) {
    const id = (e.currentTarget as HTMLSelectElement).value;
    await updateSettings((s) => (s.deviceId = id || undefined));
    await restartMic();
  }

  async function onChannel(e: Event) {
    const ch = (e.currentTarget as HTMLSelectElement).value as InputChannel;
    await updateSettings((s) => (s.channel = ch));
    app.mic?.setChannel(ch);
  }

  async function onTuning(e: Event) {
    const id = (e.currentTarget as HTMLSelectElement).value as TuningId;
    await updateSettings((s) => (s.tuning = id));
    if (app.mic) app.mic.analyzer.lowestStringHz = midiToFreq(lowestString(TUNINGS[id]));
  }
</script>

<div class="card picker">
  <div class="row">
    {#if app.mic}
      <button onclick={stopMic}>Stop listening</button>
      <span class="muted">{app.mic.deviceLabel} · {app.mic.sampleRate} Hz</span>
    {:else}
      <button class="primary" onclick={startMic} disabled={app.starting}>
        {app.starting ? 'Starting…' : 'Start listening'}
      </button>
    {/if}
  </div>
  {#if app.micError}
    <p class="bad">{app.micError}</p>
  {/if}

  <div class="fields">
    <label>
      Input
      <select value={app.settings.deviceId ?? ''} onchange={onDevice}>
        <option value="">System default</option>
        {#each devices.filter((d) => d.deviceId && d.deviceId !== 'default') as d, i (d.deviceId)}
          <option value={d.deviceId}>{d.label || `Input ${i + 1}`}</option>
        {/each}
      </select>
    </label>
    <label>
      Channel
      <select value={app.settings.channel} onchange={onChannel}>
        <option value="mix">Mix (mono)</option>
        <option value="left">Left / input 1</option>
        <option value="right">Right / input 2</option>
      </select>
    </label>
    <label>
      Instrument
      <select value={app.settings.tuning} onchange={onTuning}>
        {#each Object.values(TUNINGS) as t (t.id)}
          <option value={t.id}>{t.label}</option>
        {/each}
      </select>
    </label>
  </div>
</div>

<style>
  .picker {
    display: grid;
    gap: 0.75rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 0.75rem;
  }
  label {
    display: grid;
    gap: 0.25rem;
    font-size: 0.9rem;
    color: var(--muted);
  }
  p {
    margin: 0;
  }
</style>
