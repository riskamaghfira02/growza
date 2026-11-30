package com.growza.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.view.WindowManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Methods the web app can call as window.GrowzaAndroid.* */
public class Bridge {
    private final MainActivity act;

    Bridge(MainActivity act) { this.act = act; }

    /** Stores the reminder settings + study state as JSON and re-arms the daily alarm. */
    @JavascriptInterface
    public void syncState(String json) {
        prefs(act).edit().putString("state", json).apply();
        ReminderScheduler.schedule(act);
    }

    @JavascriptInterface
    public void notify(String title, String body) {
        Notifier.show(act, 7, title, body);
    }

    @JavascriptInterface
    public boolean notificationsAllowed() {
        return Build.VERSION.SDK_INT < 33
                || act.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    @JavascriptInterface
    public void requestNotificationPermission() {
        act.runOnUiThread(act::requestNotificationPermission);
    }

    /** Schedules the focus-timer-finished notification at epoch millis {@code at}. */
    @JavascriptInterface
    public void scheduleFocus(double at, String title, String body) {
        AlarmManager am = (AlarmManager) act.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = focusIntent(title, body);
        long when = (long) at;
        try {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
        }
    }

    @JavascriptInterface
    public void cancelFocus() {
        AlarmManager am = (AlarmManager) act.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(focusIntent(null, null));
    }

    /** Keeps the screen awake while the focus timer runs. */
    @JavascriptInterface
    public void keepScreenOn(boolean on) {
        act.runOnUiThread(() -> {
            if (on) act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }

    private PendingIntent focusIntent(String title, String body) {
        Intent i = new Intent(act, FocusReceiver.class);
        if (title != null) i.putExtra("title", title);
        if (body != null) i.putExtra("body", body);
        return PendingIntent.getBroadcast(act, 3, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Saves text to the Downloads folder. Returns a short description of where, or "" on failure. */
    @JavascriptInterface
    public String saveFile(String name, String text, String mime) {
        byte[] data = text.getBytes(StandardCharsets.UTF_8);
        try {
            Uri uri;
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                v.put(MediaStore.Downloads.MIME_TYPE, mime);
                uri = act.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) return "";
                try (OutputStream o = act.getContentResolver().openOutputStream(uri)) { o.write(data); }
            } else {
                File dir = act.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                File f = new File(dir, name);
                try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
                return f.getAbsolutePath();
            }
            if ("text/calendar".equals(mime)) {
                final Uri u = uri;
                act.runOnUiThread(() -> {
                    try {
                        Intent i = new Intent(Intent.ACTION_VIEW);
                        i.setDataAndType(u, "text/calendar");
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        act.startActivity(i);
                    } catch (Exception ignored) { }
                });
            }
            return "Download/" + name;
        } catch (Exception e) {
            return "";
        }
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("growza", Context.MODE_PRIVATE);
    }
}
