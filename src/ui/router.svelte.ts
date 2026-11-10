export type Route =
  'home' | 'check' | 'record' | 'gallery' | 'read' | 'course' | 'progress' | 'settings';

function parse(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  if (path === '/check') return 'check';
  if (path === '/dev/record') return 'record';
  if (path === '/dev/gallery') return 'gallery';
  if (path === '/play/read') return 'read';
  if (path === '/course') return 'course';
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
  course: '#/course',
  progress: '#/progress',
  settings: '#/settings',
};

export function href(route: Route): string {
  return PATHS[route];
}

export function go(route: Route): void {
  location.hash = PATHS[route];
}
