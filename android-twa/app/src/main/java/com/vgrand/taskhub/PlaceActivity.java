package com.vgrand.taskhub;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.widget.Toast;

/**
 * The website hands a place over with taskhub://place?id=..&lat=..&lon=..&radius=..&title=..
 * Any web page could write such a link, so nothing happens until the person says yes here.
 */
public class PlaceActivity extends Activity {
    private static final int ASK_LOCATION = 1;
    private static final int ASK_ALWAYS = 2;
    private static final int ASK_NOTIFY = 3;

    private String id;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Uri link = getIntent().getData();
        id = link == null ? null : link.getQueryParameter("id");
        if (id == null || !id.matches("\\d{1,10}")) {
            finish();
            return;
        }
        if (saved != null) return; // Turned around while a question was open; its answer still arrives.

        if ("1".equals(link.getQueryParameter("remove"))) {
            ask("Stop reminding you at this place?", () -> {
                Places.remove(this, id);
                finish();
            });
            return;
        }

        final double lat;
        final double lon;
        final float radius;
        try {
            lat = Double.parseDouble(link.getQueryParameter("lat"));
            lon = Double.parseDouble(link.getQueryParameter("lon"));
            radius = Float.parseFloat(link.getQueryParameter("radius"));
        } catch (NullPointerException | NumberFormatException e) {
            finish();
            return;
        }
        if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && radius >= 100 && radius <= 2000)) {
            finish();
            return;
        }
        String title = cut(link.getQueryParameter("title"), 100);
        String label = cut(link.getQueryParameter("label"), 60);
        boolean here = "1".equals(link.getQueryParameter("here"));

        ask("Remind you \"" + title + "\" when you reach " + (label.isEmpty() ? "this place" : label) + "?\n\n"
                + "For this to work with TaskHub closed, choose \"Allow all the time\" for location.", () -> {
            Places.save(this, id, lat, lon, radius, title, label, here);
            next();
        });
    }

    private static String cut(String text, int max) {
        if (text == null) return "";
        return text.length() > max ? text.substring(0, max) : text;
    }

    private void ask(String message, Runnable yes) {
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Light_Dialog_Alert)
                .setTitle("TaskHub")
                .setMessage(message)
                .setPositiveButton("Yes", (dialog, which) -> yes.run())
                .setNegativeButton("No", (dialog, which) -> finish())
                .setOnCancelListener(dialog -> finish())
                .show();
    }

    private boolean has(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    /** Ask for what is still missing, one question at a time (Android insists on this order), then watch. */
    private void next() {
        if (!has(Manifest.permission.ACCESS_FINE_LOCATION)) {
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, ASK_LOCATION);
        } else if (Build.VERSION.SDK_INT >= 29 && !has(Manifest.permission.ACCESS_BACKGROUND_LOCATION)) {
            requestPermissions(new String[]{Manifest.permission.ACCESS_BACKGROUND_LOCATION}, ASK_ALWAYS);
        } else if (Build.VERSION.SDK_INT >= 33 && !has(Manifest.permission.POST_NOTIFICATIONS)) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
        } else {
            watch();
        }
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        boolean granted = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (!granted) {
            fail(request == ASK_NOTIFY ? "Notifications are off, so no reminder can show" : "Location is not allowed all the time, so no reminder");
        } else {
            next();
        }
    }

    private void watch() {
        Places.watch(this, id, ok -> {
            Toast.makeText(this, "You will be reminded there", Toast.LENGTH_LONG).show();
            finish();
        }, error -> fail("Could not set the reminder. Is location switched on?"));
    }

    private void fail(String why) {
        Places.remove(this, id);
        Toast.makeText(this, why, Toast.LENGTH_LONG).show();
        finish();
    }
}
