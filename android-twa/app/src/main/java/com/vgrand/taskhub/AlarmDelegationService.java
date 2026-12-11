package com.vgrand.taskhub;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;

import com.google.androidbrowserhelper.trusted.DelegationService;

/**
 * Shows the website's notifications as this app's, and rings like an alarm for "Today is your deadline".
 *
 * The notification itself is shown as usual and stays. Beside it a second one plays the alarm sound over and over
 * until the phone is touched (the notification shade opened, or it is swiped away), for 45 seconds at most.
 * Android 7 has no time limit for a notification, so it does not ring there.
 */
public class AlarmDelegationService extends DelegationService {
    private static final String CHANNEL = "deadline_alarm";
    private static final String RING_TAG = "deadline-ring";
    // What the server calls the notice for the person who has to do the task (jobs/todoReminders.js). The person who
    // gave it gets another title, so their phone does not ring.
    private static final String DEADLINE_TITLE = "Today is your deadline";
    private static final long RING_MS = 45_000;
    private static final long[] BUZZ = {0, 800, 400, 800, 400, 800};

    @Override
    public boolean onNotifyNotificationWithChannel(String platformTag, int platformId, Notification notification, String channelName) {
        boolean shown = super.onNotifyNotificationWithChannel(platformTag, platformId, notification, channelName);
        CharSequence title = notification.extras.getCharSequence(Notification.EXTRA_TITLE);
        if (shown && Build.VERSION.SDK_INT >= 26 && title != null && title.toString().endsWith(DEADLINE_TITLE)) {
            ring(platformId, title, notification);
        }
        return shown;
    }

    @Override
    public void onCancelNotification(String platformTag, int platformId) {
        super.onCancelNotification(platformTag, platformId);
        getSystemService(NotificationManager.class).cancel(RING_TAG, platformId);
    }

    @android.annotation.TargetApi(26)
    private void ring(int id, CharSequence title, Notification shown) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Deadline alarm", NotificationManager.IMPORTANCE_HIGH);
        // Alarm usage: it follows the alarm volume, so it is heard with the ringer on silent.
        channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
        channel.enableVibration(true);
        channel.setVibrationPattern(BUZZ);
        manager.createNotificationChannel(channel);

        Notification alarm = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle(title)
                .setContentText(shown.extras.getCharSequence(Notification.EXTRA_TEXT))
                .setCategory(Notification.CATEGORY_ALARM)
                .setContentIntent(shown.contentIntent) // tapping it opens the task, like the notification beside it
                .setAutoCancel(true)
                .setTimeoutAfter(RING_MS)
                .build();
        alarm.flags |= Notification.FLAG_INSISTENT;
        manager.notify(RING_TAG, id, alarm);
    }
}
