import { Capacitor } from '@capacitor/core';

/** True inside the Android app (Capacitor WebView), false in a normal browser. */
export const isNativeApp: boolean = Capacitor.isNativePlatform();

/** The public website. Invite links always point here so they work for friends without the app. */
export const PUBLIC_WEB_URL: string = (import.meta.env.VITE_PUBLIC_APP_URL || 'https://betcha-theta.vercel.app').replace(/\/+$/, '');

/** Must match appId in capacitor.config.ts and the intent filter in AndroidManifest.xml. */
export const APP_SCHEME = 'com.betcha.app';

/**
 * Where Supabase sends the app back to after Google sign-in, email confirmation and password reset.
 * It has to be listed under Authentication > URL Configuration > Redirect URLs in Supabase.
 */
export const NATIVE_AUTH_CALLBACK = `${APP_SCHEME}://auth-callback`;

/** Redirect target for auth emails and OAuth: back into the app on Android, back to this page on the web. */
export function authRedirectUrl(): string {
  return isNativeApp ? NATIVE_AUTH_CALLBACK : `${window.location.origin}${window.location.pathname}`;
}
