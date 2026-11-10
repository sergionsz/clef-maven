/**
 * Keeps the screen awake while a session runs (Screen Wake Lock API). The browser drops
 * the lock when the tab is hidden, so it is taken again when the tab comes back.
 * Silently does nothing where the API is missing or refused.
 */
export function holdWakeLock(): () => void {
  type Sentinel = { release(): Promise<void> };
  const nav = navigator as Navigator & {
    wakeLock?: { request(type: 'screen'): Promise<Sentinel> };
  };
  if (!nav.wakeLock) return () => {};
  let sentinel: Sentinel | null = null;
  let active = true;

  const acquire = async () => {
    if (!active || document.visibilityState !== 'visible') return;
    try {
      sentinel = await nav.wakeLock!.request('screen');
    } catch {
      sentinel = null;
    }
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') acquire();
  };
  document.addEventListener('visibilitychange', onVisible);
  acquire();

  return () => {
    active = false;
    document.removeEventListener('visibilitychange', onVisible);
    sentinel?.release().catch(() => {});
    sentinel = null;
  };
}
