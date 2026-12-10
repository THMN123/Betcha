package com.betcha.app;

import android.content.pm.PackageInfo;
import android.webkit.WebView;
import androidx.annotation.Nullable;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Can this phone's WebView (the engine the app's screens run in) run Betcha?
 * The minimum versions come from capacitor.config.ts (android.minWebViewVersion).
 */
final class WebViewHealth {

    static final String GOOGLE_WEBVIEW = "com.google.android.webview";
    private static final String HUAWEI_WEBVIEW = "com.huawei.webview";

    /** Present and new enough. */
    final boolean ok;
    /** No WebView at all (uninstalled or turned off). */
    final boolean missing;
    /** The package to update in the store. */
    final String packageName;
    @Nullable
    final String versionName;
    final int minMajor;

    private WebViewHealth(boolean ok, boolean missing, String packageName, @Nullable String versionName, int minMajor) {
        this.ok = ok;
        this.missing = missing;
        this.packageName = packageName;
        this.versionName = versionName;
        this.minMajor = minMajor;
    }

    static WebViewHealth check(int minMajor, int minHuaweiMajor) {
        PackageInfo info = null;
        try {
            info = WebView.getCurrentWebViewPackage();
        } catch (Throwable ignored) {
            // Some ROMs throw while the WebView is being updated: treat as missing.
        }
        if (info == null) {
            return new WebViewHealth(false, true, GOOGLE_WEBVIEW, null, minMajor);
        }
        boolean huawei = HUAWEI_WEBVIEW.equals(info.packageName);
        int min = huawei ? minHuaweiMajor : minMajor;
        int major = majorVersion(info.versionName);
        // An unreadable version (unusual OEM builds) gets the benefit of the doubt.
        boolean ok = major == 0 || major >= min;
        return new WebViewHealth(ok, false, info.packageName, info.versionName, min);
    }

    private static int majorVersion(@Nullable String versionName) {
        if (versionName == null) return 0;
        Matcher m = Pattern.compile("(\\d+)").matcher(versionName);
        if (!m.find()) return 0;
        try {
            return Integer.parseInt(m.group(1));
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
