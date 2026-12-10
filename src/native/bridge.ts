import { registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { Clipboard } from '@capacitor/clipboard';
import { Browser } from '@capacitor/browser';
import { SplashScreen } from '@capacitor/splash-screen';
import { App } from '@capacitor/app';
import { isNativeApp } from './platform';

/** Betcha's own Android plugin (android/app/src/main/java/com/betcha/app/BetchaNativePlugin.java). */
interface BetchaNativePlugin {
  setKeepAwake(options: { enabled: boolean }): Promise<void>;
}
const BetchaNative = registerPlugin<BetchaNativePlugin>('BetchaNative');

const ignore = () => {};

/** Physical feedback. Native haptics in the app; a short vibration (where supported) on the web. */
export const haptics = {
  /** A light "click" for game controls and taps. */
  tap(strength: 'light' | 'medium' = 'light') {
    if (isNativeApp) {
      Haptics.impact({ style: strength === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light }).catch(ignore);
      return;
    }
    try {
      navigator.vibrate?.(strength === 'medium' ? 15 : 8);
    } catch {
      /* not supported */
    }
  },
  /** Moving between tabs/options (app only: too buzzy for the web). */
  select() {
    if (isNativeApp) Haptics.selectionChanged().catch(ignore);
  },
  /** Outcome of an action (app only). */
  notify(type: 'success' | 'warning' | 'error') {
    if (!isNativeApp) return;
    const map = { success: NotificationType.Success, warning: NotificationType.Warning, error: NotificationType.Error };
    Haptics.notification({ type: map[type] }).catch(ignore);
  },
};

/** Native share sheet. Resolves false if sharing isn't possible or the player closed the sheet. */
export async function nativeShare(options: { title: string; text: string; url: string }): Promise<boolean> {
  if (!isNativeApp) return false;
  try {
    await Share.share({ ...options, dialogTitle: 'Invite friends to Betcha' });
    return true;
  } catch {
    return false;
  }
}

/** Copies text. Uses the native clipboard in the app (the WebView's can be unreliable). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (isNativeApp) await Clipboard.write({ string: text });
    else await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Opens a page in the in-app browser (Chrome Custom Tab) in the app, or a new tab on the web. */
export async function openExternal(url: string): Promise<void> {
  if (isNativeApp) {
    await Browser.open({ url, toolbarColor: '#080a10' });
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

/** Keeps the screen on (during a game). App: native flag. Web: Screen Wake Lock where supported. */
let wakeLock: { release: () => Promise<void> } | null = null;
let wantAwake = false;
async function requestWebWakeLock() {
  try {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    if (nav.wakeLock && document.visibilityState === 'visible') wakeLock = await nav.wakeLock.request('screen');
  } catch {
    wakeLock = null;
  }
}
if (!isNativeApp && typeof document !== 'undefined') {
  // The browser drops the lock when the tab is hidden: take it again on return.
  document.addEventListener('visibilitychange', () => {
    if (wantAwake && document.visibilityState === 'visible') requestWebWakeLock();
  });
}
export function keepScreenAwake(enabled: boolean): void {
  wantAwake = enabled;
  if (isNativeApp) {
    BetchaNative.setKeepAwake({ enabled }).catch(ignore);
    return;
  }
  if (enabled) requestWebWakeLock();
  else {
    wakeLock?.release().catch(ignore);
    wakeLock = null;
  }
}

/** Sends the app to the background (Android's usual "back" on the first screen). */
export function leaveApp(): void {
  if (isNativeApp) App.minimizeApp().catch(ignore);
}

/** Fades out the native launch screen (it stays up until the first real screen is ready). */
let splashHidden = false;
export function hideSplash(): void {
  if (!isNativeApp || splashHidden) return;
  splashHidden = true;
  SplashScreen.hide({ fadeOutDuration: 220 }).catch(ignore);
}
