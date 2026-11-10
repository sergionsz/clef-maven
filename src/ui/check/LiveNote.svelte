<script lang="ts">
  import type { DetectorFrame } from '../../audio/detector';
  import type { NoteEvent } from '../../audio/stabilizer';
  import { centsOff, displayName } from '../../music/note';
  import { app } from '../app.svelte';

  let level = $state(-Infinity);
  let peak = $state(-Infinity);
  let gate = $state(-58);
  let live = $state<{ midi: number; cents: number } | null>(null);
  let lastVoiced = 0;
  let lastEvent = $state<NoteEvent | null>(null);
  let flash = $state(0);

  $effect(() => {
    const mic = app.mic;
    if (!mic) {
      live = null;
      level = -Infinity;
      return;
    }
    const offF = mic.onFrame((f: DetectorFrame) => {
      level = f.rmsDb;
      peak = Math.max(f.rmsDb, peak - 0.6);
      gate = mic.analyzer.detector.gateDb;
      if (f.voiced && f.freq) {
        live = centsOff(f.freq);
        lastVoiced = f.time;
      } else if (f.time - lastVoiced > 300) {
        live = null;
      }
    });
    const offE = mic.onEvent((e) => {
      lastEvent = e;
      flash++;
    });
    return () => {
      offF();
      offE();
    };
  });

  const pct = (db: number) => Math.max(0, Math.min(100, ((db + 90) / 90) * 100));
  const names = $derived(app.settings.noteNames);
</script>

<div class="card live">
  <div class="meter" aria-label="Input level">
    <div class="fill" style:width="{pct(level)}%" class:hot={level > -3}></div>
    <div class="peak" style:left="{pct(peak)}%"></div>
    <div class="gate" style:left="{pct(gate)}%" title="Detection gate"></div>
  </div>
  <div class="meter-labels muted">
    <span>{Number.isFinite(level) ? `${level.toFixed(0)} dB` : '–'}</span>
    <span>gate {gate.toFixed(0)} dB</span>
  </div>

  <div class="grid">
    <div class="now">
      <div class="label muted">Hearing</div>
      <div class="name" class:dim={!live}>
        {live ? displayName(live.midi, { names }) : '–'}
      </div>
      <svg class="needle" viewBox="-55 0 110 30" aria-label="Tuning">
        <line x1="-50" y1="20" x2="50" y2="20" class="axis" />
        {#each [-50, -25, 0, 25, 50] as c (c)}
          <line x1={c} y1={c === 0 ? 10 : 15} x2={c} y2="25" class="tick" />
        {/each}
        {#if live}
          <circle
            cx={live.cents}
            cy="20"
            r="5"
            class:intune={Math.abs(live.cents) <= 10}
            class="dot"
          />
        {/if}
      </svg>
      <div class="muted cents">
        {live ? `${live.cents > 0 ? '+' : ''}${live.cents.toFixed(0)} cents` : ' '}
      </div>
    </div>
    <div class="event">
      <div class="label muted">Last note event</div>
      {#key flash}
        <div class="name evname" class:dim={!lastEvent}>
          {lastEvent ? displayName(lastEvent.midi, { names }) : '–'}
        </div>
      {/key}
      <div class="muted small">
        {#if lastEvent}
          detected {(lastEvent.detectTime - lastEvent.onsetTime).toFixed(0)} ms after the pluck
        {:else}
          This is what a drill will receive.
        {/if}
      </div>
    </div>
  </div>
</div>

<style>
  .live {
    display: grid;
    gap: 0.5rem;
  }
  .meter {
    position: relative;
    height: 14px;
    border-radius: 7px;
    background: var(--meter-bg);
    overflow: hidden;
  }
  .fill {
    position: absolute;
    inset: 0 auto 0 0;
    background: var(--good);
    transition: width 40ms linear;
  }
  .fill.hot {
    background: var(--bad);
  }
  .peak,
  .gate {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--text);
    opacity: 0.6;
  }
  .gate {
    background: var(--accent);
    opacity: 1;
    width: 3px;
  }
  .meter-labels {
    display: flex;
    justify-content: space-between;
    font-size: 0.8rem;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
    text-align: center;
  }
  .label {
    font-size: 0.85rem;
  }
  .name {
    font-size: clamp(3rem, 16vw, 5.5rem);
    font-weight: 700;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
  }
  .evname {
    animation: pop 500ms ease-out;
  }
  @keyframes pop {
    from {
      color: var(--accent);
      transform: scale(1.08);
    }
  }
  .dim {
    opacity: 0.3;
  }
  .needle {
    width: 100%;
    max-width: 220px;
  }
  .axis,
  .tick {
    stroke: var(--muted);
    stroke-width: 1;
  }
  .dot {
    fill: var(--warn);
  }
  .dot.intune {
    fill: var(--good);
  }
  .cents,
  .small {
    font-size: 0.85rem;
  }
</style>
