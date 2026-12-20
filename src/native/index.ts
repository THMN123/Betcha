import { App } from '@capacitor/app';
import { supabase } from '../lib/supabaseClient';
import { NATIVE_AUTH_CALLBACK, PUBLIC_WEB_URL, isNativeApp } from './platform';
import { handleBack } from './backButton';
import { hideSplash, openExternal } from './bridge';

/** Same key AppContext reads on start, so an invite that cold-starts the app is never lost. */
const PENDING_INVITE_KEY = 'betcha_pending_invite';

export type NativeToast = { message: string; type: 'success' | 'info' | 'warning' | 'error' };

/** Shows a toast through AppContext (it listens for this event). */
function toast(message: string, type: NativeToast['type']) {
  window.dispatchEvent(new CustomEvent<NativeToast>('betcha:toast', { detail: { message, type } }));
}

function splitUrl(raw: string): { base: string; query: URLSearchParams; hash: URLSearchParams } {
  const h = raw.indexOf('#');
  const beforeHash = h >= 0 ? raw.slice(0, h) : raw;
  const q = beforeHash.indexOf('?');
  return {
    base: q >= 0 ? beforeHash.slice(0, q) : beforeHash,
    query: new URLSearchParams(q >= 0 ? beforeHash.slice(q + 1) : ''),
    hash: new URLSearchParams(h >= 0 ? raw.slice(h + 1) : ''),
  };
}

/**
 * Finishes Google sign-in / an email link: Supabase sent the browser back to the app with a code.
 * The sign-in tab is already gone: the app's activity is singleTask, so Android removes the tab
 * that sat above it as soon as the link arrives. (Calling Browser.close() here races that teardown
 * and can reopen the sign-in page.)
 */
async function completeAuth(query: URLSearchParams, hash: URLSearchParams) {
  if (!supabase) return;
  const error = query.get('error_description') || hash.get('error_description');
  if (error) {
    toast(error.replace(/\+/g, ' '), 'error');
    return;
  }
  const code = query.get('code');
  if (code) {
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) {
      toast(
        /verifier|expired|invalid/i.test(exchangeError.message)
          ? 'That sign-in link has expired or was opened on another device. Please sign in again.'
          : exchangeError.message,
        'error'
      );
    }
    return;
  }
  // Older/implicit links carry the session in the hash.
  const access_token = hash.get('access_token');
  const refresh_token = hash.get('refresh_token');
  if (access_token && refresh_token) {
    const { error: sessionError } = await supabase.auth.setSession({ access_token, refresh_token });
    if (sessionError) toast(sessionError.message, 'error');
    else if (hash.get('type') === 'recovery') window.dispatchEvent(new Event('betcha:password-recovery'));
  }
}

/**
 * Sign-in links already used. Kept across restarts: Android replays the link that launched the app
 * whenever the screen is rebuilt, and a sign-in code only works once.
 */
const USED_AUTH_LINKS_KEY = 'betcha_used_auth_links';
function authLinkUsed(raw: string): boolean {
  let list: string[] = [];
  try {
    list = JSON.parse(localStorage.getItem(USED_AUTH_LINKS_KEY) || '[]');
  } catch {
    /* corrupt or unavailable */
  }
  if (list.includes(raw)) return true;
  try {
    localStorage.setItem(USED_AUTH_LINKS_KEY, JSON.stringify([...list, raw].slice(-10)));
  } catch {
    /* storage unavailable */
  }
  return false;
}

const handled = new Set<string>();

/** A link opened the app: an auth callback, a match invite (?room=CODE) or a party game invite (?party=CODE, ?mafia=CODE). */
async function handleOpenUrl(raw: string) {
  if (!raw || handled.has(raw)) return;
  handled.add(raw);
  const { base, query, hash } = splitUrl(raw);

  if (base.startsWith(NATIVE_AUTH_CALLBACK)) {
    if (authLinkUsed(raw)) return;
    await completeAuth(query, hash);
    return;
  }
  // Party game invite: https://<site>/?party=CODE (Survey Showdown) or ?mafia=CODE (Midnight Mafia)
  const mafia = query.get('mafia');
  const party = mafia ? `mafia:${mafia}` : query.get('party');
  if (party) {
    try {
      localStorage.setItem('betcha_pending_party', JSON.stringify(party));
    } catch {
      /* storage unavailable */
    }
    window.dispatchEvent(new CustomEvent<string>('betcha:party', { detail: party }));
    return;
  }
  const room = query.get('room');
  if (room) {
    try {
      localStorage.setItem(PENDING_INVITE_KEY, room);
    } catch {
      /* storage unavailable */
    }
    window.dispatchEvent(new CustomEvent<string>('betcha:invite', { detail: room }));
  }
}

/** Links to other sites (and the legal pages) open in the in-app browser instead of replacing the app. */
function interceptLinks() {
  document.addEventListener(
    'click',
    (e) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
      let url: URL;
      try {
        url = new URL(a.href);
      } catch {
        return;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return; // mailto:, tel: -> handled by Android
      if (url.origin !== window.location.origin) {
        e.preventDefault();
        openExternal(url.href);
      } else if (/\.html?$/i.test(url.pathname)) {
        // Privacy policy / terms: show the live web version.
        e.preventDefault();
        openExternal(`${PUBLIC_WEB_URL}${url.pathname}${url.search}${url.hash}`);
      }
    },
    true
  );
}

/** Wires the web app to Android. Call once, before rendering. Does nothing in a normal browser. */
export function initNativeApp(): void {
  if (!isNativeApp) return;
  document.documentElement.classList.add('native-app');

  const ignore = () => {};
  App.addListener('appUrlOpen', ({ url }) => {
    handleOpenUrl(url);
  }).catch(ignore);

  App.addListener('backButton', ({ canGoBack }) => {
    if (handleBack()) return;
    if (canGoBack) window.history.back();
    else App.minimizeApp().catch(ignore);
  }).catch(ignore);

  // Coming back to the app: refresh data (AppContext listens for focus) and retry unsent runs (online).
  App.addListener('resume', () => {
    window.dispatchEvent(new Event('focus'));
    if (navigator.onLine) window.dispatchEvent(new Event('online'));
  }).catch(ignore);

  interceptLinks();

  // Safety net: never leave the launch screen up if the app fails to signal it's ready.
  setTimeout(hideSplash, 6000);
}
