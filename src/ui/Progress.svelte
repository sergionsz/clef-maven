<script lang="ts">
  import { onMount } from 'svelte';
  import { loadSessions, loadStats, type SessionRecord } from '../stats/store';
  import { mergeStats, spellingKeys, weight, type ItemStats } from '../stats/item-stats';
  import { displayName, noteName, pitchClass, sounding, type WrittenMidi } from '../music/note';
  import { MODES } from '../drill/modes';
  import { toWritten } from '../music/staff';
  import { app, tuning } from './app.svelte';
  import { href } from './router.svelte';
  import {
    HEAT_LABEL,
    HEAT_STAFF_KIND,
    describeStats,
    heatOf,
    prettyKey,
    toneOf,
    type Heat,
  } from './heat';
  import Fretboard, { type FretMark } from './Fretboard.svelte';
  import Staff, { type StaffNote } from './Staff.svelte';

  type Tab = 'course' | 'read';
  const TABS: { id: Tab; label: string }[] = [
    { id: 'course', label: 'Course' },
    { id: 'read', label: MODES.read.label },
  ];

  let statsBy = $state.raw<Record<Tab, Record<string, ItemStats>>>({ course: {}, read: {} });
  let allSessions = $state.raw<SessionRecord[]>([]);
  let loaded = $state(false);
  let mode = $state<Tab>(app.settings.lastMode === 'read' ? 'read' : 'course');

  onMount(async () => {
    const [course, read, sessions] = await Promise.all([
      loadStats('course'),
      loadStats('read'),
      loadSessions(),
    ]);
    statsBy = { course, read };
    allSessions = sessions;
    loaded = true;
  });

  const stats = $derived(statsBy[mode]);
  const sessions = $derived(allSessions.filter((r) => (r.mode ?? 'read') === mode));

  /** Course keys: "fb:<min>-<max>:<letter>:<open string>" and "clef:<min>-<max>:<written>". */
  interface CourseKey {
    stage: 'fb' | 'clef';
    min: number;
    max: number;
    rest: string[];
  }
  function parseCourseKey(key: string): CourseKey | null {
    const [stage, range, ...rest] = key.split(':');
    const m = /^(\d+)-(\d+)$/.exec(range ?? '');
    if ((stage !== 'fb' && stage !== 'clef') || !m) return null;
    return { stage, min: Number(m[1]), max: Number(m[2]), rest };
  }

  const t = $derived(tuning());
  const rt = $derived(app.settings.rtTargetMs);
  const names = $derived(app.settings.noteNames);
  const fretCount = $derived(app.settings.fretCount);

  /** Stats for a written pitch, merging spellings (and, in the course, every region). */
  function pitchStats(w: WrittenMidi): ItemStats | undefined {
    const spellings = spellingKeys(w);
    if (mode === 'read') return mergeStats(spellings.map((k) => stats[k]));
    return mergeStats(
      Object.entries(stats)
        .filter(([k]) => {
          const c = parseCourseKey(k);
          return c?.stage === 'clef' && spellings.includes(c.rest[0] ?? '');
        })
        .map(([, v]) => v),
    );
  }

  /**
   * Stats behind one fretboard position. Course: fretboard-stage prompts for that note on
   * that string, from every region that includes the fret.
   */
  function positionStats(string: number, fret: number): ItemStats | undefined {
    const open = t.strings[string]!;
    const m = sounding(open + fret);
    if (mode === 'read') return pitchStats(toWritten(m));
    const name = noteName(m);
    if (name.includes('#')) return undefined;
    const letter = name.replace(/-?\d+$/, '');
    return mergeStats(
      Object.entries(stats)
        .filter(([k]) => {
          const c = parseCourseKey(k);
          return (
            c?.stage === 'fb' &&
            c.rest[0] === letter &&
            c.rest[1] === noteName(open) &&
            fret >= c.min &&
            fret <= c.max
          );
        })
        .map(([, v]) => v),
    );
  }

  /** Readable label for a stats key. */
  function labelKey(key: string): string {
    const c = parseCourseKey(key);
    if (!c) return prettyKey(key);
    const where = `frets ${c.min}–${c.max}`;
    if (c.stage === 'fb') {
      return `${c.rest[0]} on ${(c.rest[1] ?? '').replace(/-?\d+$/, '')} string, ${where}`;
    }
    return `${prettyKey(c.rest[0] ?? '')} on the staff, ${where}`;
  }

  const marks = $derived.by((): FretMark[] => {
    const out: FretMark[] = [];
    t.strings.forEach((open, string) => {
      for (let fret = 0; fret <= fretCount; fret++) {
        const m = sounding(open + fret);
        const s = positionStats(string, fret);
        const heat = heatOf(s, rt);
        if (heat === 'unseen') continue;
        out.push({
          string,
          fret,
          kind: heat === 'new' ? `heat-new-${toneOf(s)}` : `heat-${heat}`,
          title: `${displayName(m, { names })}: ${describeStats(s)}`,
        });
      }
    });
    return out;
  });

  /** Every natural in the instrument's range, plus any accidental that has been practised. */
  const staffRows = $derived.by((): StaffNote[][] => {
    const lo = t.strings[0]!;
    const hi = t.strings[t.strings.length - 1]! + fretCount;
    const notes: StaffNote[] = [];
    for (let m = lo; m <= hi; m++) {
      const w = toWritten(sounding(m));
      const natural = ![1, 3, 6, 8, 10].includes(pitchClass(m));
      const sharp = stats[noteName(w, 'sharp')];
      const flat = stats[noteName(w, 'flat')];
      if (!natural && !sharp && !flat) continue;
      const pref = !natural && flat && !sharp ? 'flats' : 'sharps';
      notes.push({ midi: w, pref, kind: HEAT_STAFF_KIND[heatOf(pitchStats(w), rt)] });
    }
    const rows: StaffNote[][] = [];
    for (let i = 0; i < notes.length; i += 14) rows.push(notes.slice(i, i + 14));
    return rows;
  });

  const seen = $derived(Object.entries(stats).filter(([, s]) => s.attempts > 0));
  const counts = $derived.by(() => {
    const c: Record<Heat, number> = { unseen: 0, new: 0, weak: 0, learning: 0, mastered: 0 };
    for (const [, s] of seen) c[heatOf(s, rt)]++;
    return c;
  });
  const weakest = $derived(
    seen
      .map(([key, s]) => ({ key, s, w: weight(s, rt) }))
      .filter((x) => x.s.attempts >= 2 && x.w >= 1.5)
      .sort((a, b) => b.w - a.w)
      .slice(0, 8),
  );
  const recent = $derived([...sessions].reverse().slice(0, 10));
  const fmtDate = (ms: number) =>
    new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  const LEGEND: Heat[] = ['mastered', 'learning', 'weak', 'new'];
</script>

<h1>Progress</h1>
<p class="muted">{t.label}</p>

<div class="tabs" role="tablist" aria-label="Practice mode">
  {#each TABS as tab (tab.id)}
    <button
      role="tab"
      aria-selected={mode === tab.id}
      class:on={mode === tab.id}
      onclick={() => (mode = tab.id)}>{tab.label}</button
    >
  {/each}
</div>

{#if loaded && seen.length === 0}
  <div class="card empty">
    <p>No {mode === 'course' ? 'course' : MODES.read.label} practice recorded yet.</p>
    <a class="primary-link" href={href(mode)}
      >{mode === 'course' ? 'Start the course' : `Start ${MODES.read.label}`}</a
    >
  </div>
{:else if loaded}
  <div class="tiles">
    {#each LEGEND as h (h)}
      <div class="card tile">
        <div class="value heat-{h}">{counts[h]}</div>
        <div class="muted">{h === 'new' ? 'new (under 5 tries)' : HEAT_LABEL[h]}</div>
      </div>
    {/each}
    <div class="card tile">
      <div class="value">{sessions.length}</div>
      <div class="muted">sessions</div>
    </div>
  </div>

  <section class="card">
    <div class="sec-head">
      <h2>On the fretboard</h2>
      <ul class="legend">
        {#each LEGEND as h (h)}
          <li>
            <span class="dot heat-{h}"></span>{h === 'new'
              ? 'new (ring = accuracy so far)'
              : HEAT_LABEL[h]}
          </li>
        {/each}
      </ul>
    </div>
    <Fretboard tuning={t} {fretCount} leftHanded={app.settings.leftHanded} {marks} />
    <p class="muted small">
      {#if mode === 'course'}
        From the fretboard stage: each note on each string, across the regions you have practised.
        Hover a dot for details.
      {:else}
        The microphone cannot tell strings apart, so every position of the same pitch shares its
        colour. Hover a dot for details.
      {/if}
    </p>
  </section>

  <section class="card">
    <h2>On the staff</h2>
    {#if mode === 'course'}
      <p class="muted small top">From the clef stage.</p>
    {/if}
    {#each staffRows as row, i (i)}
      <Staff notes={row} scale={1.2} />
    {/each}
  </section>

  <div class="two">
    <section class="card">
      <h2>Needs work</h2>
      {#if weakest.length}
        <table>
          <tbody>
            {#each weakest as x (x.key)}
              <tr>
                <th>{labelKey(x.key)}</th>
                <td class="heat-{heatOf(x.s, rt)}">{HEAT_LABEL[heatOf(x.s, rt)]}</td>
                <td class="muted">{describeStats(x.s)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        <p class="muted small">These come up more often in your sessions.</p>
      {:else}
        <p class="muted">Nothing stands out yet.</p>
      {/if}
    </section>

    <section class="card">
      <h2>Recent sessions</h2>
      <table>
        <tbody>
          {#each recent as r (r.at)}
            <tr>
              <th class="date">{fmtDate(r.at)}</th>
              <td>{r.correct}/{r.total}</td>
              <td class:good={r.total > 0 && r.correct / r.total >= 0.9}>
                {r.total ? Math.round((r.correct / r.total) * 100) : 0}%
              </td>
              <td class="muted">
                {r.medianMs !== null ? `${(r.medianMs / 1000).toFixed(1)} s` : '–'}
              </td>
              <td class="muted">{r.input === 'keyboard' ? 'keyboard' : ''}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
  </div>
{/if}

<style>
  h1 {
    font-size: 1.6rem;
    margin: 0.5rem 0 0;
  }
  h1 + p {
    margin: 0.25rem 0 1rem;
  }
  h2 {
    font-size: 1.1rem;
    margin: 0 0 0.75rem;
  }
  section {
    margin-top: 1rem;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 1rem;
  }
  .tile {
    text-align: center;
  }
  .value {
    font-size: 2rem;
    font-weight: 700;
  }
  .sec-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.5rem;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 0.85rem;
    color: var(--muted);
  }
  .dot {
    display: inline-block;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    margin-right: 0.35rem;
    vertical-align: -1px;
    background: currentColor;
  }
  .dot.heat-new {
    background: var(--surface);
    border: 2px solid var(--text);
  }
  .heat-mastered {
    color: var(--good);
  }
  .heat-learning {
    color: var(--warn);
  }
  .heat-weak {
    color: var(--bad);
  }
  .heat-new {
    color: var(--text);
  }
  .top {
    margin: 0 0 0.5rem;
  }
  .small {
    font-size: 0.85rem;
    margin: 0.5rem 0 0;
  }
  .two {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
    gap: 1rem;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    text-align: left;
    padding: 0.3rem 0.5rem 0.3rem 0;
    border-bottom: 1px solid var(--border);
  }
  th {
    font-weight: 600;
  }
  .date {
    font-weight: normal;
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-bottom: 1rem;
  }
  .tabs button.on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text);
    font-weight: 600;
  }
  .empty {
    display: grid;
    gap: 0.75rem;
    justify-items: start;
  }
  .empty p {
    margin: 0;
  }
  .primary-link {
    background: var(--accent);
    color: var(--accent-text);
    padding: 0.6rem 1rem;
    border-radius: 10px;
    text-decoration: none;
    font-weight: 600;
  }
</style>
