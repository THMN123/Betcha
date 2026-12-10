import { PUBLIC_WEB_URL, isNativeApp } from '../native/platform';
import { copyText, nativeShare } from '../native/bridge';

/** Formats a play-credit amount, e.g. 5 -> "5 cr", 4.75 -> "4.75 cr". */
export function cr(amount: number): string {
  const n = Number(amount) || 0;
  const text = Number.isInteger(n) ? n.toString() : n.toFixed(2);
  return `${text} cr`;
}

export function inviteUrl(code: string): string {
  // In the app the page lives at https://localhost: share the public site instead (it opens the app
  // for friends who have it installed, and the website for everyone else).
  const base = isNativeApp ? `${PUBLIC_WEB_URL}/` : `${window.location.origin}${window.location.pathname}`;
  return `${base}?room=${encodeURIComponent(code)}`;
}

/** Shares an invite with the native share sheet on phones, otherwise copies it. Returns what happened. */
export async function shareInvite(code: string, title: string): Promise<'shared' | 'copied' | 'failed'> {
  const url = inviteUrl(code);
  const text = `Join my Betcha match "${title}"`;
  if (isNativeApp) {
    if (await nativeShare({ title: 'Betcha challenge', text, url })) return 'shared';
    return (await copyText(url)) ? 'copied' : 'failed';
  }
  if (navigator.share && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try {
      await navigator.share({ title: 'Betcha challenge', text, url });
      return 'shared';
    } catch {
      // user cancelled the share sheet: fall through to copy
    }
  }
  return (await copyText(url)) ? 'copied' : 'failed';
}
