<script lang="ts" module>
  import type { WrittenMidi } from '../music/note';
  import type { AccidentalPref } from '../music/staff';

  export interface StaffNote {
    /** Written pitch (use toWritten on a sounding pitch). */
    midi: WrittenMidi;
    pref?: AccidentalPref;
    /** 'hidden' keeps the note's space without drawing it (avoids layout jumps). */
    kind?: 'normal' | 'ghost' | 'good' | 'bad' | 'warn' | 'accent' | 'hidden';
    /** Text under the note, e.g. its name. */
    label?: string;
  }

  let fontsReady: Promise<unknown> | null = null;
  /** VexFlow's music font is embedded; wait for it before measuring glyphs. */
  function loadFonts(): Promise<unknown> {
    fontsReady ??= Promise.all([
      document.fonts.load('30px Bravura'),
      document.fonts.load('12px Academico'),
    ]).catch(() => {});
    return fontsReady;
  }
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import {
    Accidental,
    Annotation,
    Formatter,
    Renderer,
    Stave,
    StaveNote,
    Voice,
  } from 'vexflow/bravura';
  import { TOP_LINE, spellWritten, staffPosition, vexKey } from '../music/staff';

  let {
    notes,
    scale = 1.5,
    /** Staff positions always kept in view, so prompts do not jump around. */
    minTop = TOP_LINE + 4,
    minBottom = -6,
    reserveLabel = false,
    title,
  }: {
    notes: StaffNote[];
    scale?: number;
    minTop?: number;
    minBottom?: number;
    /** Always leave room for labels under the notes. */
    reserveLabel?: boolean;
    title?: string;
  } = $props();

  let host: HTMLDivElement;
  let width = $state(0);
  let ready = $state(false);
  let scheme = $state(0);

  const SPACE = 10; // VexFlow units between two staff lines

  function cssVar(name: string): string {
    return getComputedStyle(host).getPropertyValue(name).trim() || '#000';
  }

  function render() {
    if (!host || !ready || width <= 0) return;
    // The host div has no Svelte children; VexFlow owns its contents.
    // eslint-disable-next-line svelte/no-dom-manipulating
    host.replaceChildren();
    const spelled = notes.map((n) => spellWritten(n.midi, n.pref ?? 'sharps'));
    const positions = spelled.map(staffPosition);
    const hasLabels = reserveLabel || notes.some((n) => n.label);
    const top = Math.max(minTop, ...positions.map((p) => p + 3));
    const bottom = Math.min(minBottom, ...positions.map((p) => p - 3)) - (hasLabels ? 5 : 0);
    const staffTopY = ((top - TOP_LINE) / 2) * SPACE;
    const h = ((top - bottom) / 2) * SPACE;
    const w = width / scale;

    const renderer = new Renderer(host, Renderer.Backends.SVG);
    renderer.resize(width, h * scale);
    const ctx = renderer.getContext();
    ctx.scale(scale, scale);

    const ink = cssVar('--text');
    const colours = {
      normal: ink,
      ghost: cssVar('--muted'),
      good: cssVar('--good'),
      bad: cssVar('--bad'),
      accent: cssVar('--accent'),
      warn: cssVar('--warn'),
      hidden: 'transparent',
    };
    ctx.setFillStyle(ink);
    ctx.setStrokeStyle(ink);

    const stave = new Stave(0, staffTopY, w - 1, { spaceAboveStaffLn: 0, spaceBelowStaffLn: 0 });
    stave.addClef('bass');
    stave.setStyle({ fillStyle: ink, strokeStyle: ink });
    stave.setContext(ctx).draw();

    if (notes.length === 0) return;
    const staveNotes = notes.map((n, i) => {
      const sp = spelled[i]!;
      const colour = colours[n.kind ?? 'normal'];
      const style = { fillStyle: colour, strokeStyle: colour };
      const note = new StaveNote({ keys: [vexKey(sp)], duration: 'w', clef: 'bass' });
      if (sp.accidental) note.addModifier(new Accidental(sp.accidental).setStyle(style), 0);
      if (n.label) {
        note.addModifier(
          new Annotation(n.label)
            .setVerticalJustification(Annotation.VerticalJustify.BOTTOM)
            .setStyle(style),
          0,
        );
      }
      note.setStyle(style);
      note.setLedgerLineStyle(style);
      return note;
    });
    const voice = new Voice({ numBeats: notes.length * 4, beatValue: 4 }).setMode(Voice.Mode.SOFT);
    voice.addTickables(staveNotes);
    new Formatter().joinVoices([voice]).format([voice], w - stave.getNoteStartX() - 20);
    voice.draw(ctx, stave);
  }

  onMount(() => {
    const ro = new ResizeObserver(([entry]) => {
      width = Math.floor(entry?.contentRect.width ?? 0);
    });
    ro.observe(host);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => scheme++;
    mq.addEventListener('change', onScheme);
    loadFonts().then(() => (ready = true));
    return () => {
      ro.disconnect();
      mq.removeEventListener('change', onScheme);
    };
  });

  $effect(() => {
    // Re-render when notes, size, scale, ready state or colour scheme change.
    void [notes, width, scale, ready, scheme, minTop, minBottom, reserveLabel];
    render();
  });
</script>

<div class="staff" bind:this={host} role="img" aria-label={title ?? 'Bass staff'}></div>

<style>
  .staff {
    width: 100%;
    color: var(--text);
  }
  .staff :global(svg) {
    display: block;
  }
</style>
