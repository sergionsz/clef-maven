<script lang="ts">
  import { encodeWav } from '../audio/wav';
  import { noteName } from '../music/note';
  import { noteAt } from '../music/bass';
  import { app, startMic, stopMic, tuning } from '../ui/app.svelte';
  import InputPicker from '../ui/check/InputPicker.svelte';

  const LEAD_MS = 600;

  let string = $state(0);
  let fret = $state(0);
  let input = $state<'phone' | 'interface' | 'laptop'>('phone');
  let seconds = $state(3);
  let phase = $state<'idle' | 'wait' | 'pluck' | 'saving'>('idle');
  let takes = $state<{ name: string; url: string }[]>([]);

  const t = $derived(tuning());
  const midi = $derived(noteAt(t, { string: Math.min(string, t.strings.length - 1), fret }));
  const stringName = $derived(
    noteName(t.strings[Math.min(string, t.strings.length - 1)]!)
      .replace(/\d/g, '')
      .replace('#', 's'),
  );
  const fileBase = $derived(
    `${noteName(midi).replace('#', 's')}_${fret === 0 ? 'open' : `${stringName}${fret}`}_${input}`,
  );

  function nextName(): string {
    const n = takes.filter(
      (k) => k.name.startsWith(fileBase + '.') || k.name.startsWith(fileBase + '_'),
    ).length;
    return n === 0 ? `${fileBase}.wav` : `${fileBase}_${n + 1}.wav`;
  }

  async function record() {
    const mic = app.mic;
    if (!mic) return;
    const chunks: Float32Array[] = [];
    const off = mic.onRaw((b) => chunks.push(b.slice()));
    phase = 'wait';
    setTimeout(() => (phase = 'pluck'), LEAD_MS);
    await new Promise((r) => setTimeout(r, LEAD_MS + seconds * 1000));
    off();
    phase = 'saving';
    const total = chunks.reduce((s, c) => s + c.length, 0);
    const all = new Float32Array(total);
    let o = 0;
    for (const c of chunks) {
      all.set(c, o);
      o += c.length;
    }
    const blob = new Blob([encodeWav(all, mic.sampleRate)], { type: 'audio/wav' });
    const name = nextName();
    const url = URL.createObjectURL(blob);
    takes = [{ name, url }, ...takes];
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    phase = 'idle';
  }
</script>

<h1>Record test clips</h1>
<p class="muted">
  Records raw input as WAV files named for the test fixtures (for example
  <code>E1_open_phone.wav</code>). Press record, wait for “Pluck now”, pluck the note once and let
  it ring. Put the files in <code>test/fixtures/audio/</code> and run <code>npm test</code>.
</p>

<div class="stack">
  <InputPicker />

  <div class="card form">
    <label>
      String
      <select bind:value={string}>
        {#each t.strings as s, i (i)}
          <option value={i}>{noteName(s)}</option>
        {/each}
      </select>
    </label>
    <label>
      Fret
      <select bind:value={fret}>
        {#each Array.from({ length: 25 }, (_, i) => i) as f (f)}
          <option value={f}>{f === 0 ? 'open' : f}</option>
        {/each}
      </select>
    </label>
    <label>
      Input type
      <select bind:value={input}>
        <option value="phone">phone mic</option>
        <option value="laptop">laptop mic</option>
        <option value="interface">audio interface</option>
      </select>
    </label>
    <label>
      Length
      <select bind:value={seconds}>
        <option value={2}>2 s</option>
        <option value={3}>3 s</option>
        <option value={5}>5 s</option>
      </select>
    </label>
  </div>

  <div class="card go">
    <div class="target">{noteName(midi)}</div>
    <div class="muted">{nextName()}</div>
    {#if !app.mic}
      <button class="primary" onclick={startMic}>Start listening</button>
    {:else}
      <button class="primary big" onclick={record} disabled={phase !== 'idle'}>
        {phase === 'idle'
          ? 'Record'
          : phase === 'wait'
            ? 'Wait…'
            : phase === 'pluck'
              ? 'Pluck now'
              : 'Saving…'}
      </button>
      <button onclick={stopMic}>Stop listening</button>
    {/if}
  </div>

  {#if takes.length}
    <div class="card">
      <h2>This session</h2>
      <ul>
        {#each takes as k (k.url)}
          <li>
            <a href={k.url} download={k.name}>{k.name}</a>
            <audio src={k.url} controls preload="none"></audio>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</div>

<style>
  h1 {
    font-size: 1.5rem;
    margin: 0.5rem 0;
  }
  .stack {
    display: grid;
    gap: 1rem;
    margin-top: 1rem;
  }
  .form {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 0.75rem;
  }
  label {
    display: grid;
    gap: 0.25rem;
    font-size: 0.9rem;
    color: var(--muted);
  }
  .go {
    display: grid;
    gap: 0.5rem;
    justify-items: center;
    text-align: center;
  }
  .target {
    font-size: 4rem;
    font-weight: 700;
    line-height: 1;
  }
  .big {
    font-size: 1.3rem;
    min-width: 12rem;
    min-height: 56px;
  }
  ul {
    list-style: none;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }
  li {
    display: grid;
    gap: 0.25rem;
  }
  audio {
    width: 100%;
  }
  h2 {
    margin: 0;
    font-size: 1.1rem;
  }
</style>
