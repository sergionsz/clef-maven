<script lang="ts">
  import type { Tuning } from '../music/bass';
  import { displayName } from '../music/note';

  /** A small tab-like diagram of the strings (highest on top) with one highlighted. */
  let {
    tuning,
    string,
    names = 'letters',
  }: { tuning: Tuning; string: number; names?: 'letters' | 'solfege' } = $props();

  const n = $derived(tuning.strings.length);
  const GAP = 16;
  const W = 92;
  const h = $derived(GAP * (n - 1) + 16);
  // Highest string on top, like tab and like looking down at the bass.
  const y = (s: number) => 8 + GAP * (n - 1 - s);
</script>

<svg
  class="string-icon"
  viewBox="0 0 {W} {h}"
  width={W}
  height={h}
  role="img"
  aria-label="{displayName(tuning.strings[string]!, { names, octave: false })} string"
>
  {#each tuning.strings as open, s (s)}
    <text x="10" y={y(s) + 4.5} class:on={s === string}>
      {displayName(open, { names, octave: false })}
    </text>
    <line x1="24" x2={W - 4} y1={y(s)} y2={y(s)} class:on={s === string} />
  {/each}
</svg>

<style>
  .string-icon {
    display: block;
    overflow: visible;
  }
  line {
    stroke: var(--muted);
    stroke-width: 1.5;
    opacity: 0.45;
  }
  line.on {
    stroke: var(--accent);
    stroke-width: 5;
    stroke-linecap: round;
    opacity: 1;
  }
  text {
    fill: var(--muted);
    font-size: 11px;
    font-weight: 600;
    text-anchor: middle;
    font-family: inherit;
    opacity: 0.6;
  }
  text.on {
    fill: var(--accent);
    font-size: 14px;
    font-weight: 800;
    opacity: 1;
  }
</style>
