<script lang="ts">
  import type { DetectorFrame } from '../audio/detector';
  import { noteName } from '../music/note';
  import { app } from './app.svelte';
  import EventLog from './check/EventLog.svelte';

  let f = $state<DetectorFrame | null>(null);
  let fps = $state(0);
  let count = 0;
  let since = performance.now();
  let open = $state(true);

  $effect(() => {
    const mic = app.mic;
    if (!mic) return;
    return mic.onFrame((frame) => {
      f = frame;
      count++;
      const now = performance.now();
      if (now - since >= 1000) {
        fps = (count * 1000) / (now - since);
        count = 0;
        since = now;
      }
    });
  });

  const fmt = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : '–');
</script>

<aside class="debug" class:closed={!open}>
  <button class="toggle" onclick={() => (open = !open)}>{open ? 'debug ▾' : 'debug ▸'}</button>
  {#if open}
    {#if !app.mic}
      <div>mic off</div>
    {:else if f}
      {@const det = app.mic.analyzer.detector}
      <table>
        <tbody>
          <tr><th>freq</th><td>{f.freq ? `${fmt(f.freq, 2)} Hz` : '–'}</td></tr>
          <tr
            ><th>raw</th><td
              >{f.rawFreq ? `${fmt(f.rawFreq, 2)} Hz` : '–'}{f.octaveCorrected ? ' ½' : ''}</td
            ></tr
          >
          <tr><th>note</th><td>{f.midi !== null ? noteName(f.midi) : '–'}</td></tr>
          <tr><th>clarity</th><td>{fmt(f.clarity, 3)}</td></tr>
          <tr><th>rms</th><td>{fmt(f.rmsDb)} dB</td></tr>
          <tr><th>hop rms</th><td>{fmt(f.hopRmsDb)} dB</td></tr>
          <tr><th>gate</th><td>{fmt(det.gateDb)} dB</td></tr>
          <tr><th>window</th><td>{det.windowSize} @ {det.sampleRate}</td></tr>
          <tr><th>frames/s</th><td>{fmt(fps)}</td></tr>
        </tbody>
      </table>
      <EventLog limit={8} />
    {/if}
  {/if}
</aside>

<style>
  .debug {
    position: fixed;
    right: 8px;
    bottom: 8px;
    z-index: 100;
    background: rgba(0, 0, 0, 0.82);
    color: #e8e8e8;
    font:
      12px/1.35 ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
    padding: 6px 8px;
    border-radius: 8px;
    max-width: min(320px, calc(100vw - 16px));
    max-height: 60vh;
    overflow: auto;
  }
  .toggle {
    min-height: 0;
    padding: 0 4px;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
  }
  th {
    text-align: left;
    font-weight: normal;
    opacity: 0.7;
    padding-right: 8px;
  }
  :global(.debug .muted) {
    color: #aaa;
  }
</style>
