package com.betcha.app;

import android.app.Activity;
import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.AccelerateInterpolator;
import android.view.animation.DecelerateInterpolator;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

/**
 * A native pill at the top of the screen that says when the phone has no internet, and briefly
 * "Back online" when it returns. Also keeps the WebView's navigator.onLine in step, so the web app
 * retries unsent match runs the moment the connection is back.
 */
final class ConnectivityBanner {

    /** Ignore short drops (e.g. switching from Wi-Fi to mobile data). */
    private static final long OFFLINE_DELAY_MS = 1500;
    private static final long BACK_ONLINE_VISIBLE_MS = 1800;

    private final Activity activity;
    private final Handler main = new Handler(Looper.getMainLooper());
    @Nullable
    private final ConnectivityManager connectivity;
    private final TextView pill;
    private final FrameLayout.LayoutParams params;

    @Nullable
    private WebView webView;
    private boolean online = true;
    private boolean offlineShowing = false;
    private boolean registered = false;

    private final Runnable showOffline = () -> {
        offlineShowing = true;
        style(true);
        animateIn();
    };
    private final Runnable hide = this::animateOut;

    private final ConnectivityManager.NetworkCallback callback = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onAvailable(@NonNull Network network) {
            main.post(() -> setOnline(true));
        }

        @Override
        public void onLost(@NonNull Network network) {
            // The default network is gone; if another takes over, onAvailable follows.
            main.post(() -> setOnline(false));
        }

        @Override
        public void onCapabilitiesChanged(@NonNull Network network, @NonNull NetworkCapabilities caps) {
            final boolean hasInternet = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            main.post(() -> setOnline(hasInternet));
        }
    };

    ConnectivityBanner(Activity activity, @Nullable WebView webView) {
        this.activity = activity;
        this.webView = webView;
        this.connectivity = (ConnectivityManager) activity.getSystemService(Context.CONNECTIVITY_SERVICE);

        pill = new TextView(activity);
        pill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        pill.setTypeface(Typeface.DEFAULT_BOLD);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        pill.setCompoundDrawablePadding(dp(8));
        pill.setPadding(dp(14), dp(8), dp(16), dp(8));
        pill.setElevation(dp(8));
        pill.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        pill.setVisibility(View.GONE);

        params = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP | Gravity.CENTER_HORIZONTAL
        );
        params.topMargin = dp(10);
        FrameLayout content = activity.findViewById(android.R.id.content);
        content.addView(pill, params);

        // Sit just below the status bar / camera cutout.
        ViewCompat.setOnApplyWindowInsetsListener(pill, (v, insets) -> {
            int top = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()).top;
            if (params.topMargin != top + dp(10)) {
                params.topMargin = top + dp(10);
                v.setLayoutParams(params);
            }
            return insets;
        });
    }

    void start() {
        if (connectivity == null || registered) return;
        online = isOnlineNow();
        if (webView != null) webView.setNetworkAvailable(online);
        if (!online) main.postDelayed(showOffline, OFFLINE_DELAY_MS);
        try {
            connectivity.registerDefaultNetworkCallback(callback);
            registered = true;
        } catch (RuntimeException ignored) {
            // Too many callbacks registered app-wide (shouldn't happen): run without live updates.
        }
    }

    void stop() {
        main.removeCallbacksAndMessages(null);
        if (connectivity != null && registered) {
            try {
                connectivity.unregisterNetworkCallback(callback);
            } catch (RuntimeException ignored) {
                // already unregistered
            }
            registered = false;
        }
    }

    /** The WebView died (renderer crash): stop talking to it. */
    void detachWebView() {
        webView = null;
    }

    private boolean isOnlineNow() {
        if (connectivity == null) return true;
        Network network = connectivity.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities caps = connectivity.getNetworkCapabilities(network);
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void setOnline(boolean nowOnline) {
        if (nowOnline == online) return;
        online = nowOnline;
        if (webView != null) webView.setNetworkAvailable(nowOnline);
        main.removeCallbacks(showOffline);
        main.removeCallbacks(hide);
        if (!nowOnline) {
            main.postDelayed(showOffline, OFFLINE_DELAY_MS);
        } else if (offlineShowing) {
            offlineShowing = false;
            style(false);
            main.postDelayed(hide, BACK_ONLINE_VISIBLE_MS);
        }
    }

    private void style(boolean offline) {
        GradientDrawable background = new GradientDrawable();
        background.setCornerRadius(dp(999));
        background.setColor(color(offline ? R.color.banner_offline_bg : R.color.banner_online_bg));
        background.setStroke(dp(1), color(offline ? R.color.banner_offline_border : R.color.banner_online_border));
        pill.setBackground(background);

        int textColor = color(offline ? R.color.banner_offline_text : R.color.banner_online_text);
        pill.setTextColor(textColor);
        pill.setText(offline ? R.string.offline_banner : R.string.online_banner);

        Drawable icon = ContextCompat.getDrawable(activity, offline ? R.drawable.ic_cloud_off : R.drawable.ic_check_circle);
        if (icon != null) {
            icon = icon.mutate();
            icon.setTint(color(offline ? R.color.banner_offline_border : R.color.banner_online_border));
            icon.setBounds(0, 0, dp(18), dp(18));
        }
        pill.setCompoundDrawablesRelative(icon, null, null, null);
    }

    private void animateIn() {
        if (pill.getParent() == null) return;
        pill.animate().cancel();
        pill.setVisibility(View.VISIBLE);
        pill.setAlpha(0f);
        pill.setTranslationY(-dp(16));
        pill.animate().alpha(1f).translationY(0f).setDuration(240).setInterpolator(new DecelerateInterpolator()).start();
        ViewCompat.requestApplyInsets(pill);
    }

    private void animateOut() {
        if (pill.getParent() == null) return;
        pill.animate().cancel();
        pill
            .animate()
            .alpha(0f)
            .translationY(-dp(16))
            .setDuration(200)
            .setInterpolator(new AccelerateInterpolator())
            .withEndAction(() -> pill.setVisibility(View.GONE))
            .start();
    }

    private int color(int res) {
        return ContextCompat.getColor(activity, res);
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
