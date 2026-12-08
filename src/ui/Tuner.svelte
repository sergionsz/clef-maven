<script lang="ts">
  import { IN_TUNE_CENTS, TunerSmoother, type TunerReading } from '../audio/tuner';
  import { TUNINGS, lowestString, type TuningId } from '../music/bass';
  import { displayName, midiToFreq } from '../music/note';
  import { app, startMic, stopMic, tuning, updateSettings } from './app.svelte';

  let reading = $state<TunerReading | null>(null);

  const strings = $derived(tuning().strings);
  const names = $derived(app.settings.noteNames);

  $effect(() => {
    const mic = app.mic;
    const smoother = new TunerSmoother(strings);
    reading = null;
    if (!mic) return;
    return mic.onFrame((f) => (reading = smoother.push(f)));
  });

  async function onTuning(e: Event) {
    const id = (e.currentTarget as HTMLSelectElement).value as TuningId;
    await updateSettings((s) => (s.tuning = id));
    if (app.mic) app.mic.analyzer.lowestStringHz = midiToFreq(lowestString(TUNINGS[id]));
  }

  const inTune = $derived(reading !== null && Math.abs(reading.cents) <= IN_TUNE_CENTS);
  const status = $derived(
    !reading ? 'idle' : inTune ? 'good' : Math.abs(reading.cents) <= 15 ? 'near' : 'far',
  );
  /** Needle angle in degrees: ±50 cents spans ±60°, clamped. */
  const angle = $derived(reading ? Math.max(-1, Math.min(1, reading.cents / 50)) * 60 : 0);
  const hint = $derived(
    !reading
      ? app.mic
        ? 'Pluck a string and let it ring'
        : ''
      : inTune
        ? 'In tune'
        : reading.cents < 0
          ? 'Too low: tune up'
          : 'Too high: tune down',
  );

  const rounded = $derived(reading ? Math.round(reading.cents) || 0 : 0);

  const TICKS = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50];
  const R = 100;
  function polar(cents: number, r: number): [number, number] {
    const a = ((cents / 50) * 60 * Math.PI) / 180;
    return [r * Math.sin(a), -r * Math.cos(a)];
  }
  const zone = (() => {
    const [x1, y1] = polar(-IN_TUNE_CENTS, R);
    const [x2, y2] = polar(IN_TUNE_CENTS, R);
    return `M0 0 L${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2} Z`;
  })();
  const [ax1, ay1] = polar(-50, R);
  const [ax2, ay2] = polar(50, R);
</script>

<h1>Tuner</h1>

<div class="card tuner" data-state={status}>
  <div class="strings" role="list" aria-label="Open strings">
    {#each strings as s, i (i)}
      <span
        role="listitem"
        class="string"
        class:active={reading?.string === i}
        class:intune={reading?.string === i && inTune}
        aria-current={reading?.string === i ? 'true' : undefined}
      >
        {displayName(s, { names })}
      </span>
    {/each}
  </div>

  <div
    class="note"
    class:dim={!reading || reading.stale}
    data-note={reading ? displayName(reading.target, { names: 'letters', prefer: 'sharp' }) : ''}
    data-string={reading?.string ?? ''}
  >
    {reading ? displayName(reading.target, { names }) : '–'}
  </div>

  <svg class="gauge" viewBox="-115 -112 230 124" aria-hidden="true">
    <path d={zone} class="zone" />
    <path d="M{ax1} {ay1} A{R} {R} 0 0 1 {ax2} {ay2}" class="arc" />
    {#each TICKS as c (c)}
      {@const [x1, y1] = polar(c, c === 0 ? R - 16 : c % 50 === 0 ? R - 12 : R - 7)}
      {@const [x2, y2] = polar(c, R)}
      <line {x1} {y1} {x2} {y2} class="tick" class:zero={c === 0} />
    {/each}
    <text x={ax1 - 4} y={ay1 + 14} class="flat">♭</text>
    <text x={ax2 + 4} y={ay2 + 14} class="sharp">♯</text>
    <g class="needle" style:transform="rotate({angle}deg)" class:off={!reading}>
      <line x1="0" y1="0" x2="0" y2={-(R - 4)} />
    </g>
    <circle r="5" class="hub" />
  </svg>

  <div class="readout">
    <span class="cents" data-cents={reading ? reading.cents.toFixed(1) : ''}>
      {reading ? `${rounded > 0 ? '+' : ''}${rounded} cents` : ' '}
    </span>
    <span class="hint" role="status">{hint}</span>
    <span class="muted hz">
      {reading
        ? `${reading.freq.toFixed(1)} Hz (target ${midiToFreq(reading.target).toFixed(1)} Hz)`
        : ' '}
    </span>
  </div>

  <div class="controls">
    {#if app.mic}
      <button onclick={stopMic}>Stop listening</button>
    {:else}
      <button class="primary" onclick={startMic} disabled={app.starting}>
        {app.starting ? 'Starting…' : 'Start listening'}
      </button>
    {/if}
    <label>
      <span class="muted">Instrument</span>
      <select value={app.settings.tuning} onchange={onTuning}>
        {#each Object.values(TUNINGS) as t (t.id)}
          <option value={t.id}>{t.label}</option>
        {/each}
      </select>
    </label>
  </div>
  {#if app.micError}<p class="bad">{app.micError}</p>{/if}
</div>

<style>
  h1 {
    font-size: 1.5rem;
    margin: 0.5rem 0 1rem;
  }
  .tuner {
    display: grid;
    gap: 0.75rem;
    justify-items: center;
    text-align: center;
    padding: 1.25rem 1rem;
  }
  .strings {
    display: flex;
    gap: 0.6rem;
  }
  .string {
    min-width: 3.2rem;
    padding: 0.35rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    font-weight: 600;
    color: var(--muted);
    transition:
      background 120ms,
      color 120ms;
  }
  .string.active {
    border-color: var(--warn);
    color: var(--warn);
  }
  .string.intune {
    background: var(--good);
    border-color: var(--good);
    color: var(--surface);
  }
  .note {
    font-size: clamp(3.5rem, 18vw, 6.5rem);
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    transition: color 120ms;
  }
  [data-state='good'] .note {
    color: var(--good);
  }
  [data-state='near'] .note {
    color: var(--warn);
  }
  [data-state='far'] .note {
    color: var(--bad);
  }
  .note.dim {
    opacity: 0.4;
  }
  .gauge {
    width: 100%;
    max-width: 440px;
    overflow: visible;
  }
  .arc {
    fill: none;
    stroke: var(--border);
    stroke-width: 2;
  }
  .zone {
    fill: var(--good);
    opacity: 0.18;
  }
  .tick {
    stroke: var(--muted);
    stroke-width: 1.5;
  }
  .tick.zero {
    stroke: var(--good);
    stroke-width: 3;
  }
  .flat,
  .sharp {
    fill: var(--muted);
    font-size: 16px;
  }
  .flat {
    text-anchor: end;
  }
  .needle {
    transition: transform 90ms linear;
  }
  .needle line {
    stroke: var(--text);
    stroke-width: 3;
    stroke-linecap: round;
  }
  [data-state='good'] .needle line {
    stroke: var(--good);
  }
  .needle.off {
    opacity: 0.25;
  }
  .hub {
    fill: var(--text);
  }
  .readout {
    display: grid;
    gap: 0.15rem;
    min-height: 4.5rem;
  }
  .cents {
    font-size: 1.3rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .hint {
    font-size: 1.05rem;
  }
  [data-state='good'] .hint {
    color: var(--good);
    font-weight: 600;
  }
  .hz {
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    align-items: end;
    justify-content: center;
  }
  label {
    display: grid;
    gap: 0.25rem;
    font-size: 0.9rem;
    text-align: left;
  }
  p {
    margin: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .needle,
    .string,
    .note {
      transition: none;
    }
  }
</style>
