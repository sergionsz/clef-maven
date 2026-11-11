<script lang="ts" module>
  export type MarkKind =
    | 'target'
    | 'answer'
    | 'found'
    | 'missed'
    | 'ghost'
    | 'heat-new'
    | 'heat-new-bad'
    | 'heat-new-warn'
    | 'heat-new-good'
    | 'heat-weak'
    | 'heat-learning'
    | 'heat-mastered';

  export interface FretMark {
    string: number;
    fret: number;
    kind: MarkKind;
    label?: string;
    /** Tooltip. */
    title?: string;
  }
</script>

<script lang="ts">
  import type { FretRange, Tuning } from '../music/bass';
  import { noteName } from '../music/note';
  import { DOUBLE_INLAYS, INLAYS, layout } from './fretboard-geometry';

  let {
    tuning,
    fretCount = 20,
    marks = [],
    range,
    activeStrings,
    leftHanded = false,
    stringGap = 30,
    focus,
    title,
  }: {
    tuning: Tuning;
    fretCount?: number;
    marks?: FretMark[];
    /** Frets outside this range are shaded. */
    range?: FretRange;
    /** Strings not in this list are drawn faint. */
    activeStrings?: readonly number[];
    leftHanded?: boolean;
    stringGap?: number;
    /**
     * A string to call out (a prompt): drawn thick and glowing in the accent colour along
     * frets min to max (open strings included when min is 0); the other strings fade out.
     */
    focus?: { string: number; min: number; max: number };
    title?: string;
  } = $props();

  const n = $derived(tuning.strings.length);
  const L = $derived(layout({ strings: n, fretCount, leftHanded, stringGap }));
  const frets = $derived(Array.from({ length: fretCount + 1 }, (_, f) => f));
  const strings = $derived(Array.from({ length: n }, (_, s) => s));
  const inlays = $derived(INLAYS.filter((f) => f <= fretCount));
  const x = (v: number) => L.mirror(v);
  const isActive = (s: number) =>
    focus ? s === focus.string : !activeStrings || activeStrings.includes(s);
  const focusSpan = $derived.by(() => {
    if (!focus) return null;
    const a = focus.min > 0 ? L.fretX(focus.min - 1) : L.nutX - 30;
    const b = L.fretX(Math.min(focus.max, fretCount));
    return { x1: x(a), x2: x(b), y: L.stringY(focus.string) };
  });
  // Low strings are drawn thicker, like real gauges.
  const gauge = (s: number) => 3.2 - (2 * s) / Math.max(1, n - 1);

  const shade = $derived.by(() => {
    if (!range) return [];
    const out: [number, number][] = [];
    const lo = range.min > 0 ? L.fretX(range.min - 1) : null;
    const hi = range.max < fretCount ? L.fretX(range.max) : null;
    if (lo !== null) out.push([L.nutX - 44, lo]);
    if (hi !== null) out.push([hi, L.endX]);
    return out;
  });
</script>

<svg
  class="fretboard"
  viewBox="0 0 {L.width} {L.height}"
  role="img"
  aria-label={title ?? `Fretboard, ${tuning.label}`}
>
  <!-- neck -->
  <rect
    class="neck"
    x={Math.min(x(L.nutX), x(L.endX))}
    y={L.stringY(n - 1) - stringGap / 2}
    width={Math.abs(x(L.endX) - x(L.nutX))}
    height={L.stringY(0) - L.stringY(n - 1) + stringGap}
    rx="4"
  />

  {#each inlays as f (f)}
    {@const cx = x((L.fretX(f - 1) + L.fretX(f)) / 2)}
    {#if DOUBLE_INLAYS.includes(f) && n > 2}
      <circle class="inlay" {cx} cy={L.doubleInlayY[0]} r="6" />
      <circle class="inlay" {cx} cy={L.doubleInlayY[1]} r="6" />
    {:else}
      <circle class="inlay" {cx} cy={L.inlayY} r="6" />
    {/if}
    <text class="fretnum" x={cx} y={L.height - 6}>{f}</text>
  {/each}

  {#each frets as f (f)}
    <line
      class={f === 0 ? 'nut' : 'fret'}
      x1={x(L.fretX(f))}
      x2={x(L.fretX(f))}
      y1={L.stringY(n - 1) - stringGap / 2}
      y2={L.stringY(0) + stringGap / 2}
    />
  {/each}

  {#each shade as [a, b], i (i)}
    <rect
      class="shade"
      x={Math.min(x(a), x(b))}
      y={L.stringY(n - 1) - stringGap / 2}
      width={Math.abs(x(b) - x(a))}
      height={L.stringY(0) - L.stringY(n - 1) + stringGap}
    />
  {/each}

  {#each strings as s (s)}
    <line
      class="string"
      class:faint={!isActive(s)}
      class:veryfaint={!!focus && !isActive(s)}
      x1={x(L.nutX)}
      x2={x(L.endX)}
      y1={L.stringY(s)}
      y2={L.stringY(s)}
      stroke-width={gauge(s)}
    />
    <text
      class="stringname"
      x={x(L.nutX - 60)}
      y={L.stringY(s) + 5}
      class:faint={!isActive(s)}
      class:focused={focus?.string === s}
    >
      {noteName(tuning.strings[s]!).replace(/-?\d+$/, '')}
    </text>
  {/each}

  {#if focusSpan}
    <line
      class="focus-glow"
      x1={focusSpan.x1}
      x2={focusSpan.x2}
      y1={focusSpan.y}
      y2={focusSpan.y}
      stroke-width={stringGap * 0.55}
    />
    <line
      class="focus-line"
      x1={focusSpan.x1}
      x2={focusSpan.x2}
      y1={focusSpan.y}
      y2={focusSpan.y}
      stroke-width="5"
    />
  {/if}

  {#each marks as m, i (i)}
    {@const cx = x(L.noteX(m.fret))}
    {@const cy = L.stringY(m.string)}
    <g class="mark {m.kind}">
      <circle {cx} {cy} r={stringGap * 0.42}>
        {#if m.title}<title>{m.title}</title>{/if}
      </circle>
      {#if m.label}
        <text x={cx} y={cy + 4.5}>{m.label}</text>
      {/if}
    </g>
  {/each}
</svg>

<style>
  .fretboard {
    width: 100%;
    height: auto;
    display: block;
    color: var(--text);
  }
  .neck {
    fill: var(--fb-wood, var(--meter-bg));
  }
  .fret {
    stroke: var(--muted);
    stroke-width: 2;
  }
  .nut {
    stroke: var(--text);
    stroke-width: 6;
  }
  .string {
    stroke: var(--text);
    opacity: 0.85;
  }
  .faint {
    opacity: 0.25;
  }
  .veryfaint {
    opacity: 0.12;
  }
  .focus-glow {
    stroke: var(--accent);
    opacity: 0.3;
    stroke-linecap: round;
  }
  .focus-line {
    stroke: var(--accent);
    stroke-linecap: round;
  }
  .stringname.focused {
    fill: var(--accent);
    font-size: 18px;
    font-weight: 800;
  }
  .inlay {
    fill: var(--muted);
    opacity: 0.35;
  }
  .shade {
    fill: var(--bg);
    opacity: 0.65;
  }
  .fretnum,
  .stringname {
    fill: var(--muted);
    font-size: 14px;
    text-anchor: middle;
    font-family: inherit;
  }
  .stringname {
    font-weight: 600;
  }
  .mark circle {
    stroke-width: 3;
  }
  .mark text {
    font-size: 13px;
    font-weight: 700;
    text-anchor: middle;
    font-family: inherit;
  }
  .target circle {
    fill: var(--accent);
    stroke: var(--accent);
  }
  .target text {
    fill: var(--accent-text);
  }
  .answer circle {
    fill: var(--surface);
    stroke: var(--accent);
  }
  .answer text {
    fill: var(--text);
  }
  .found circle {
    fill: var(--good);
    stroke: var(--good);
  }
  .found text {
    fill: var(--bg);
  }
  .missed circle {
    fill: var(--surface);
    stroke: var(--bad);
    stroke-dasharray: 5 4;
  }
  .missed text {
    fill: var(--bad);
  }
  .ghost circle {
    fill: var(--muted);
    stroke: var(--muted);
    opacity: 0.6;
  }
  .ghost text {
    fill: var(--bg);
  }
  .heat-new circle {
    fill: var(--surface);
    stroke: var(--text);
    stroke-width: 2;
  }
  .heat-weak circle {
    fill: var(--bad);
    stroke: var(--bad);
  }
  .heat-learning circle {
    fill: var(--warn);
    stroke: var(--warn);
  }
  .heat-mastered circle {
    fill: var(--good);
    stroke: var(--good);
  }
  .heat-new-bad circle,
  .heat-new-warn circle,
  .heat-new-good circle {
    fill: var(--surface);
    stroke-width: 4;
  }
  .heat-new-bad circle {
    stroke: var(--bad);
  }
  .heat-new-warn circle {
    stroke: var(--warn);
  }
  .heat-new-good circle {
    stroke: var(--good);
  }
  .heat-new text {
    fill: var(--text);
  }
  .heat-weak text,
  .heat-learning text,
  .heat-mastered text {
    fill: var(--bg);
  }
</style>
