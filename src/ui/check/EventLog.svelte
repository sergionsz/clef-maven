<script lang="ts">
  import type { NoteEvent } from '../../audio/stabilizer';
  import { displayName } from '../../music/note';
  import { app } from '../app.svelte';

  let { limit = 12 }: { limit?: number } = $props();
  let events = $state<NoteEvent[]>([]);

  $effect(() => {
    const mic = app.mic;
    if (!mic) return;
    return mic.onEvent((e) => {
      events = [e, ...events].slice(0, limit);
    });
  });
</script>

<ol class="log">
  {#each events as e (e.detectTime)}
    <li>
      <strong>{displayName(e.midi, { names: app.settings.noteNames })}</strong>
      <span class="muted">
        {e.cents > 0 ? '+' : ''}{e.cents.toFixed(0)}¢ · {(e.detectTime - e.onsetTime).toFixed(0)} ms
      </span>
    </li>
  {:else}
    <li class="muted">No notes yet.</li>
  {/each}
</ol>

<style>
  .log {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.15rem;
    font-variant-numeric: tabular-nums;
  }
  strong {
    display: inline-block;
    min-width: 3rem;
  }
</style>
