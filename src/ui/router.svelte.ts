export type Route = 'home' | 'check' | 'record';

function parse(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  if (path === '/check') return 'check';
  if (path === '/dev/record') return 'record';
  return 'home';
}

export const router = $state({
  route: parse(typeof location !== 'undefined' ? location.hash : ''),
});

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => (router.route = parse(location.hash)));
}

export function href(route: Route): string {
  return route === 'home' ? '#/' : route === 'check' ? '#/check' : '#/dev/record';
}
