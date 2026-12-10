package com.betcha.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;
import com.getcapacitor.WebViewListener;

/**
 * The app: Betcha's web app (bundled from dist/) running in a Capacitor WebView, plus native screens
 * for the cases the web app can't handle itself:
 *  - the phone's WebView is missing or too old to run it  -> native "update WebView" screen
 *  - the WebView's renderer crashes                        -> native "restart" screen (no app crash)
 *  - no internet                                           -> native connectivity banner
 */
public class MainActivity extends BridgeActivity {

    private WebViewHealth webViewHealth;
    private ConnectivityBanner connectivityBanner;
    private boolean showingWebViewScreen = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BetchaNativePlugin.class);
        webViewHealth = checkWebView();

        super.onCreate(savedInstanceState);
        // Draw behind the status and navigation bars, with light icons (the app is dark).
        EdgeToEdge.enable(this, SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT));

        if (bridge == null) {
            // The WebView is missing, too old, or failed to start: explain instead of showing a broken app.
            showWebViewScreen();
            return;
        }

        WebView webView = bridge.getWebView();
        tuneWebView(webView);
        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    return onWebViewGone(view, detail.didCrash());
                }
            }
        );

        connectivityBanner = new ConnectivityBanner(this, webView);
        connectivityBanner.start();
    }

    /**
     * Capacitor starts the WebView here; skip it when the WebView is known to be too old.
     * (If no WebView package is reported, Capacitor still tries: inflating it fails cleanly when it's really missing.)
     */
    @Override
    protected void load() {
        if (webViewHealth != null && !webViewHealth.ok && !webViewHealth.missing) return;
        super.load();
    }

    @Override
    public void onResume() {
        super.onResume();
        // Back from the Play Store after installing/updating the WebView: start the app.
        if (showingWebViewScreen && webViewHealth != null && !webViewHealth.ok && checkWebView().ok) {
            recreate();
        }
    }

    @Override
    public void onDestroy() {
        if (connectivityBanner != null) connectivityBanner.stop();
        super.onDestroy();
    }

    private WebViewHealth checkWebView() {
        CapConfig config = CapConfig.loadDefault(this);
        return WebViewHealth.check(config.getMinWebViewVersion(), config.getMinHuaweiWebViewVersion());
    }

    private void tuneWebView(WebView webView) {
        WebSettings settings = webView.getSettings();
        // The layout and game HUDs use a fixed type scale; the phone's font-size setting would break them.
        settings.setTextZoom(100);
        // No overscroll glow/stretch: the app scrolls like a native app, not a web page.
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        // Match the app background so there is never a white flash while a screen loads.
        webView.setBackgroundColor(ContextCompat.getColor(this, R.color.betcha_bg));
    }

    /**
     * The WebView's renderer died. If Android killed it to free memory (usually while in the background),
     * restart quietly; if it crashed, show a native restart screen instead of crashing the app.
     * Match runs are checkpointed on the device, so a run in progress can be resumed after the restart.
     */
    private boolean onWebViewGone(WebView view, boolean crashed) {
        if (connectivityBanner != null) connectivityBanner.detachWebView();
        ViewGroup parent = (ViewGroup) view.getParent();
        if (parent != null) parent.removeView(view);
        view.destroy();

        if (!crashed) {
            getWindow().getDecorView().post(this::recreate);
            return true;
        }
        NativeScreen.show(
            this,
            getString(R.string.crash_title),
            getString(R.string.crash_body),
            getString(R.string.crash_restart),
            this::recreate,
            null,
            null
        );
        return true;
    }

    private void showWebViewScreen() {
        showingWebViewScreen = true;
        WebViewHealth health = webViewHealth != null ? webViewHealth : checkWebView();
        boolean outdated = !health.missing && !health.ok;
        String title = getString(outdated ? R.string.webview_outdated_title : R.string.webview_missing_title);
        String body = outdated
            ? getString(
                R.string.webview_outdated_body,
                health.minMajor,
                health.versionName != null ? health.versionName : getString(R.string.webview_unknown_version)
            )
            : getString(R.string.webview_missing_body);
        NativeScreen.show(
            this,
            title,
            body,
            getString(R.string.webview_open_store),
            () -> openStore(health.packageName),
            getString(R.string.try_again),
            this::recreate
        );
    }

    private void openStore(String packageName) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + packageName)));
        } catch (ActivityNotFoundException noStore) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + packageName)));
            } catch (ActivityNotFoundException noBrowser) {
                Toast.makeText(this, R.string.no_store, Toast.LENGTH_LONG).show();
            }
        }
    }
}
