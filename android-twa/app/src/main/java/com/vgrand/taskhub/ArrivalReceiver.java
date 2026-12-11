package com.vgrand.taskhub;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofencingEvent;

import org.json.JSONObject;

/** Android says the phone reached a watched place: ring once, in its own colour and sound, and forget the place. */
public class ArrivalReceiver extends BroadcastReceiver {
    private static final String CHANNEL = "places";
    private static final int RED = 0xFFD32F2F;
    private static final long[] BUZZ = {0, 500, 200, 500, 200, 900};

    @Override
    public void onReceive(Context context, Intent intent) {
        GeofencingEvent event = GeofencingEvent.fromIntent(intent);
        if (event == null || event.hasError() || event.getGeofenceTransition() != Geofence.GEOFENCE_TRANSITION_ENTER
                || event.getTriggeringGeofences() == null) {
            return;
        }
        for (Geofence fence : event.getTriggeringGeofences()) {
            String id = fence.getRequestId();
            JSONObject place = Places.get(context, id);
            if (place == null) continue;
            show(context, id, place.optString("title"), place.optString("label"));
            Places.remove(context, id);
        }
    }

    @SuppressWarnings("deprecation") // The old builder calls are for Android 7, which has no channels.
    private void show(Context context, String id, String title, String label) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Reminders at a place", NotificationManager.IMPORTANCE_HIGH);
            channel.setSound(sound, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
            channel.enableVibration(true);
            channel.setVibrationPattern(BUZZ);
            channel.enableLights(true);
            channel.setLightColor(RED);
            manager.createNotificationChannel(channel);
            builder = new Notification.Builder(context, CHANNEL);
        } else {
            builder = new Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH).setSound(sound).setVibrate(BUZZ);
        }
        Uri page = Uri.parse("https://" + context.getString(R.string.host_name) + "/");
        Intent open = new Intent(Intent.ACTION_VIEW, page).setPackage(context.getPackageName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        builder.setSmallIcon(android.R.drawable.ic_dialog_map)
                .setColor(RED)
                .setContentTitle("⏰ " + (label.isEmpty() ? "You are there" : "You are at " + label))
                .setContentText(title)
                .setStyle(new Notification.BigTextStyle().bigText(title))
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(context, Integer.parseInt(id.length() > 9 ? id.substring(0, 9) : id), open,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager.notify("place", id.hashCode(), builder.build());
    }
}
