package com.growza.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Shows the "focus session finished" notification when the Pomodoro timer ends in the background. */
public class FocusReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String title = i.getStringExtra("title");
        String body = i.getStringExtra("body");
        Notifier.show(c, 3, title != null ? title : "⏱️ Timer selesai", body != null ? body : "Buka Growza untuk melanjutkan.");
    }
}
