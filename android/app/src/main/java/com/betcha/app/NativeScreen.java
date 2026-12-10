package com.betcha.app;

import android.view.View;
import android.view.animation.DecelerateInterpolator;
import android.widget.Button;
import android.widget.TextView;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;

/**
 * A full-screen native message with one or two actions (layout: activity_native_message.xml).
 * Used when the web app can't run: no/outdated WebView, or the WebView crashed.
 */
final class NativeScreen {

    private NativeScreen() {}

    static void show(
        AppCompatActivity activity,
        CharSequence title,
        CharSequence body,
        CharSequence primaryLabel,
        Runnable primaryAction,
        @Nullable CharSequence secondaryLabel,
        @Nullable Runnable secondaryAction
    ) {
        activity.setContentView(R.layout.activity_native_message);

        TextView titleView = activity.findViewById(R.id.native_message_title);
        TextView bodyView = activity.findViewById(R.id.native_message_body);
        Button primary = activity.findViewById(R.id.native_message_primary);
        Button secondary = activity.findViewById(R.id.native_message_secondary);

        titleView.setText(title);
        bodyView.setText(body);
        primary.setText(primaryLabel);
        primary.setOnClickListener((v) -> primaryAction.run());

        if (secondaryLabel != null && secondaryAction != null) {
            secondary.setText(secondaryLabel);
            secondary.setOnClickListener((v) -> secondaryAction.run());
            secondary.setVisibility(View.VISIBLE);
        } else {
            secondary.setVisibility(View.GONE);
        }

        View content = activity.findViewById(R.id.native_message_content);
        float lift = 16 * activity.getResources().getDisplayMetrics().density;
        content.setAlpha(0f);
        content.setTranslationY(lift);
        content.animate().alpha(1f).translationY(0f).setDuration(280).setInterpolator(new DecelerateInterpolator()).start();
    }
}
