export type Route =
  | 'home'
  | 'check'
  | 'tune'
  | 'record'
  | 'gallery'
  | 'read'
  | 'course-fretboard'
  | 'course-clef'
  | 'progress'
  | 'settings';

function parse(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  if (path === '/check') return 'check';
  if (path === '/tune') return 'tune';
  if (path === '/dev/record') return 'record';
  if (path === '/dev/gallery') return 'gallery';
  if (path === '/play/read') return 'read';
  // '/course' was the single combined course; it now opens the fretboard course.
  if (path === '/course' || path === '/course/fretboard') return 'course-fretboard';
  if (path === '/course/clef') return 'course-clef';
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
  tune: '#/tune',
  record: '#/dev/record',
  gallery: '#/dev/gallery',
  read: '#/play/read',
  'course-fretboard': '#/course/fretboard',
  'course-clef': '#/course/clef',
  progress: '#/progress',
  settings: '#/settings',
};

export function href(route: Route): string {
  return PATHS[route];
}

export function go(route: Route): void {
  location.hash = PATHS[route];
}
