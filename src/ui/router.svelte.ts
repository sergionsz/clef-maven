export type Route =
  'home' | 'check' | 'record' | 'gallery' | 'read' | 'fret' | 'octaves' | 'progress' | 'settings';

function parse(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  if (path === '/check') return 'check';
  if (path === '/dev/record') return 'record';
  if (path === '/dev/gallery') return 'gallery';
  if (path === '/play/read') return 'read';
  if (path === '/play/fret') return 'fret';
  if (path === '/play/octaves') return 'octaves';
  if (path === '/progress') return 'progress';
  if (path === '/settings') return 'settings';
  return 'home';
}

export const router = $state({
  route: parse(typeof location !== 'undefined' ? location.hash : ''),
});

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => (router.route = parse(location.hash)));
}

const PATHS: Record<Route, string> = {
  home: '#/',
  check: '#/check',
  record: '#/dev/record',
  gallery: '#/dev/gallery',
  read: '#/play/read',
  fret: '#/play/fret',
  octaves: '#/play/octaves',
  progress: '#/progress',
  settings: '#/settings',
};

export function href(route: Route): string {
  return PATHS[route];
}

export function go(route: Route): void {
  location.hash = PATHS[route];
}
