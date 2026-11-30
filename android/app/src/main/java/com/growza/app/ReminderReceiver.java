package com.growza.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

/** Fires at the reminder time: nudges if nothing was logged today, and lists targets due soon. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        try {
            JSONObject s = new JSONObject(Bridge.prefs(c).getString("state", "{}"));
            if (!s.optBoolean("enabled", true)) return;
            Calendar now = Calendar.getInstance();
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            String today = f.format(now.getTime());
            Calendar t = (Calendar) now.clone();
            t.add(Calendar.DAY_OF_YEAR, 1);
            String tomorrow = f.format(t.getTime());

            boolean dayOn = true;
            JSONArray days = s.optJSONArray("days");
            if (days != null) {
                dayOn = false;
                int dow = now.get(Calendar.DAY_OF_WEEK) - 1; // 0 = Sunday, same as JS
                for (int i = 0; i < days.length(); i++) if (days.optInt(i, -1) == dow) dayOn = true;
            }

            if (dayOn && !today.equals(s.optString("lastLog", ""))) {
                int streak = s.optInt("streak", 0);
                String name = s.optString("name", "");
                String hi = name.isEmpty() ? "" : name + ", ";
                String body = streak > 0
                        ? hi + "streak " + streak + " hari-mu menunggu. Yuk lanjutkan! 🔥"
                        : hi + "belum ada catatan belajar hari ini. 15 menit saja, yuk! 🌱";
                Notifier.show(c, 1, "⏰ Waktunya belajar!", body);
            }

            JSONArray due = s.optJSONArray("due");
            if (due != null) {
                StringBuilder sb = new StringBuilder();
                int n = 0, late = 0;
                for (int i = 0; i < due.length(); i++) {
                    JSONObject d = due.optJSONObject(i);
                    if (d == null) continue;
                    String date = d.optString("date");
                    if (date.compareTo(tomorrow) > 0) continue;
                    if (date.compareTo(today) < 0) late++;
                    if (n < 3) sb.append(n == 0 ? "" : ", ").append(d.optString("title"));
                    n++;
                }
                if (n > 0) {
                    String body = n + " target " + (late > 0 ? "(" + late + " terlewat) " : "") + "jatuh tempo: " + sb;
                    Notifier.show(c, 2, "📌 Tenggat belajar", body);
                }
            }
        } catch (Exception ignored) {
        } finally {
            ReminderScheduler.schedule(c);
        }
    }
}
