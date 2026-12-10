import { useSyncExternalStore, type MouseEvent } from 'react';

/**
 * The website's few real pages. Everything after sign-in stays one screen with tabs, so this is all the
 * routing the app needs. vercel.json serves index.html for these paths.
 */
export type WebPage = 'home' | 'login' | 'signup' | 'download';

const PATHS: Record<string, WebPage> = { '/': 'home', '/login': 'login', '/signup': 'signup', '/download': 'download' };

export function pathOf(page: WebPage): string {
  return page === 'home' ? '/' : `/${page}`;
}

function readPage(): WebPage {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  return PATHS[path] ?? 'home';
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
if (typeof window !== 'undefined') window.addEventListener('popstate', emit);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The page the address bar points at. */
export function usePage(): WebPage {
  return useSyncExternalStore(subscribe, readPage, () => 'home');
}

/** Go to a page (adds a history entry unless replace), keeping nothing of the old query string. */
export function navigate(page: WebPage, { replace = false }: { replace?: boolean } = {}) {
  const path = pathOf(page);
  if (window.location.pathname === path && !window.location.search && !window.location.hash) return;
  if (replace) window.history.replaceState(null, '', path);
  else {
    window.history.pushState(null, '', path);
    window.scrollTo({ top: 0 });
  }
  emit();
}

/** Click handler for <a href> links to our own pages: keeps ctrl/cmd-click opening a new tab. */
export function linkTo(page: WebPage) {
  return (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(page);
  };
}
