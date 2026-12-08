<script lang="ts">
  import { onMount } from 'svelte';
  import { app, debugEnabled, initApp } from './ui/app.svelte';
  import { router, href } from './ui/router.svelte';
  import Home from './ui/Home.svelte';
  import InputCheck from './ui/InputCheck.svelte';
  import Tuner from './ui/Tuner.svelte';
  import Record from './dev/Record.svelte';
  import Gallery from './dev/Gallery.svelte';
  import Drill from './ui/play/Drill.svelte';
  import Course from './ui/play/Course.svelte';
  import Progress from './ui/Progress.svelte';
  import Settings from './ui/Settings.svelte';
  import DebugOverlay from './ui/DebugOverlay.svelte';

  onMount(() => {
    initApp();
  });
</script>

<header>
  <a class="brand" href={href('home')}>Clef Maven</a>
  <nav>
    {#if app.mic}
      <span class="live" title={app.mic.deviceLabel}>● listening</span>
    {/if}
    <a href={href('tune')} aria-current={router.route === 'tune' ? 'page' : undefined}>Tuner</a>
    <a href={href('progress')} aria-current={router.route === 'progress' ? 'page' : undefined}
      >Progress</a
    >
    <a href={href('settings')} aria-current={router.route === 'settings' ? 'page' : undefined}
      >Settings</a
    >
  </nav>
</header>

<main
  class:wide={['gallery', 'read', 'course-fretboard', 'course-clef', 'progress'].includes(
    router.route,
  )}
>
  {#if !app.loaded}
    <p class="muted">Loading…</p>
  {:else if router.route === 'check'}
    <InputCheck />
  {:else if router.route === 'tune'}
    <Tuner />
  {:else if router.route === 'record'}
    <Record />
  {:else if router.route === 'gallery'}
    <Gallery />
  {:else if router.route === 'read'}
    <Drill mode="read" />
  {:else if router.route === 'course-fretboard' || router.route === 'course-clef'}
    {#key router.route}
      <Course id={router.route === 'course-clef' ? 'clef' : 'fretboard'} />
    {/key}
  {:else if router.route === 'progress'}
    <Progress />
  {:else if router.route === 'settings'}
    <Settings />
  {:else}
    <Home />
  {/if}
</main>

{#if debugEnabled}
  <DebugOverlay />
{/if}

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 16px;
    border-bottom: 1px solid var(--border);
    padding-top: max(0.75rem, env(safe-area-inset-top));
  }
  .brand {
    color: var(--text);
    text-decoration: none;
    font-weight: 700;
  }
  nav {
    display: flex;
    gap: 1.25rem;
    align-items: center;
  }
  nav a {
    color: var(--muted);
    text-decoration: none;
  }
  nav a:hover,
  nav a[aria-current='page'] {
    color: var(--text);
  }
  .live {
    color: var(--good);
    font-size: 0.9rem;
  }
  main {
    max-width: 760px;
    margin: 0 auto;
    padding: 1rem 16px 4rem;
  }
  main.wide {
    max-width: 1200px;
  }
</style>
