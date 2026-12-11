import { createClient } from '@supabase/supabase-js';
import { isNativeApp } from '../native/platform';

declare global {
  interface ImportMetaEnv {
    VITE_SUPABASE_URL?: string;
    VITE_SUPABASE_ANON_KEY?: string;
    /** Public website, used for invite links shared from the Android app. */
    VITE_PUBLIC_APP_URL?: string;
    VITE_RELEASES_REPO?: string;
    /** Set by Vite: true on the dev server. */
    readonly DEV: boolean;
  }
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ||
  'https://krhtlurqdfkzbxwrdowt.supabase.co';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_KhKwagFYjzyzh8fSg7mlEA_4ze5wKUw';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(
      supabaseUrl,
      supabaseAnonKey,
      // In the Android app, sign-in links come back through a deep link with a one-time code (PKCE)
      // that src/native/index.ts exchanges; the page URL never carries a session there.
      isNativeApp ? { auth: { flowType: 'pkce', detectSessionInUrl: false } } : undefined
    )
  : null;
