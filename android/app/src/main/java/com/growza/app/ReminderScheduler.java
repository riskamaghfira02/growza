package com.growza.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

import java.util.Calendar;

/** Arms one alarm for the next reminder time; the receiver re-arms it after firing. */
final class ReminderScheduler {
    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(c, 1, new Intent(c, ReminderReceiver.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.cancel(pi);

        int hour = 19, minute = 0;
        boolean enabled = true;
        try {
            JSONObject s = new JSONObject(Bridge.prefs(c).getString("state", "{}"));
            enabled = s.optBoolean("enabled", true);
            String[] t = s.optString("time", "19:00").split(":");
            hour = Integer.parseInt(t[0]);
            minute = Integer.parseInt(t[1]);
        } catch (Exception ignored) { }
        if (!enabled) return;

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 1000) cal.add(Calendar.DAY_OF_YEAR, 1);
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
    }

    private ReminderScheduler() { }
}
