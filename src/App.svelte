<script lang="ts">
  import { onMount } from 'svelte';
  import { app, debugEnabled, initApp } from './ui/app.svelte';
  import { router, href } from './ui/router.svelte';
  import Home from './ui/Home.svelte';
  import InputCheck from './ui/InputCheck.svelte';
  import Record from './dev/Record.svelte';
  import Gallery from './dev/Gallery.svelte';
  import ReadAndPlay from './ui/play/ReadAndPlay.svelte';
  import DebugOverlay from './ui/DebugOverlay.svelte';

  onMount(() => {
    initApp();
  });
</script>

<header>
  <a class="brand" href={href('home')}>Bass Reading Trainer</a>
  {#if app.mic}
    <span class="live" title={app.mic.deviceLabel}>● listening</span>
  {/if}
</header>

<main class:wide={router.route === 'gallery' || router.route === 'read'}>
  {#if !app.loaded}
    <p class="muted">Loading…</p>
  {:else if router.route === 'check'}
    <InputCheck />
  {:else if router.route === 'record'}
    <Record />
  {:else if router.route === 'gallery'}
    <Gallery />
  {:else if router.route === 'read'}
    <ReadAndPlay />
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
