import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Native Android app: the Vite build (dist/) is bundled into the APK and served from
 * https://localhost inside a WebView, with native screens and plugins around it.
 * After changing web code, run `npm run android:sync` (or `npm run android:apk`).
 */
const config: CapacitorConfig = {
  appId: 'com.betcha.app',
  appName: 'Betcha',
  webDir: 'dist',
  // The app talks to Supabase directly; no server URL, so it starts instantly and works offline for practice.
  android: {
    // Tailwind v4 needs Chromium 111+. Older WebViews get a native "update WebView" screen (see MainActivity).
    minWebViewVersion: 111,
    // Logs only in debug builds.
    loggingBehavior: 'debug',
  },
  plugins: {
    SystemBars: {
      // Edge-to-edge: the page declares viewport-fit=cover and pads itself with env(safe-area-inset-*).
      // On WebViews older than 140 Capacitor pads the WebView instead (env() is then 0).
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      style: 'DARK',
    },
    SplashScreen: {
      // The web app hides it once the first screen is ready (src/native/index.ts), so there's no blank flash.
      // (Must be non-zero or the plugin skips the launch screen; with autoHide off it stays until hide().)
      launchAutoHide: false,
      launchShowDuration: 3000,
      launchFadeOutDuration: 220,
      backgroundColor: '#080a10',
      showSpinner: false,
    },
  },
};

export default config;
