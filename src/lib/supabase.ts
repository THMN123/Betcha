export { supabase, isSupabaseConfigured } from './supabaseClient';
import { Browser } from '@capacitor/browser';
import { supabase } from './supabaseClient';
import { NATIVE_AUTH_CALLBACK, isNativeApp } from '../native/platform';

/**
 * Starts Google sign-in. Requires the Google provider to be enabled in Supabase.
 * Web: redirects this page. Android app: opens Google in a Chrome Custom Tab (Google blocks sign-in
 * inside WebViews) and comes back through the com.betcha.app://auth-callback deep link.
 */
export async function signInWithProvider(provider: 'google' = 'google') {
  if (!supabase) throw new Error('Supabase is not configured');
  if (isNativeApp) {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: NATIVE_AUTH_CALLBACK, skipBrowserRedirect: true },
    });
    if (error) throw error;
    if (!data?.url) throw new Error('Could not start Google sign-in');
    await Browser.open({ url: data.url, toolbarColor: '#080a10' });
    return data;
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${window.location.origin}${window.location.pathname}` },
  });
  if (error) throw error;
  return data;
}

/** Signs in without an account. Requires "Anonymous sign-ins" to be enabled in Supabase. */
export async function signInAsGuest() {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) {
    if (/anonymous/i.test(error.message)) {
      throw new Error('Guest play is turned off. Enable "Anonymous sign-ins" in Supabase (Authentication > Sign In / Providers), or sign up with email.');
    }
    throw error;
  }
  return data;
}
