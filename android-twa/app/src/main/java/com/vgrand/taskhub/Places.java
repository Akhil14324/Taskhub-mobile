package com.vgrand.taskhub;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofencingRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.tasks.OnFailureListener;
import com.google.android.gms.tasks.OnSuccessListener;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Collections;
import java.util.Map;

/** The places this phone watches: kept on the phone and registered with Android as geofences. */
final class Places {
    private static final String FILE = "places";

    private Places() { }

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    static JSONObject get(Context context, String id) {
        try {
            String text = store(context).getString(id, null);
            return text == null ? null : new JSONObject(text);
        } catch (JSONException e) {
            return null;
        }
    }

    static void save(Context context, String id, double lat, double lon, float radius, String title, String label, boolean here) {
        try {
            JSONObject place = new JSONObject()
                    .put("lat", lat).put("lon", lon).put("radius", radius)
                    .put("title", title).put("label", label).put("here", here);
            store(context).edit().putString(id, place.toString()).apply();
        } catch (JSONException ignored) {
            // Only plain numbers and text go in.
        }
    }

    static void remove(Context context, String id) {
        store(context).edit().remove(id).apply();
        LocationServices.getGeofencingClient(context).removeGeofences(Collections.singletonList(id));
    }

    private static PendingIntent arrival(Context context) {
        // Android fills in the details of the arrival, so the intent must be changeable.
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        return PendingIntent.getBroadcast(context, 0, new Intent(context, ArrivalReceiver.class), flags);
    }

    /** Ask Android to watch one saved place. The caller has already made sure location is allowed. */
    @SuppressLint("MissingPermission")
    static void watch(Context context, String id, OnSuccessListener<Void> done, OnFailureListener failed) {
        JSONObject place = get(context, id);
        if (place == null) return;
        Geofence fence = new Geofence.Builder()
                .setRequestId(id)
                .setCircularRegion(place.optDouble("lat"), place.optDouble("lon"), (float) place.optDouble("radius"))
                .setExpirationDuration(Geofence.NEVER_EXPIRE)
                .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_ENTER)
                .build();
        GeofencingRequest request = new GeofencingRequest.Builder()
                // Saved while standing there: ring only on the next arrival. Otherwise ring if already inside.
                .setInitialTrigger(place.optBoolean("here") ? 0 : GeofencingRequest.INITIAL_TRIGGER_ENTER)
                .addGeofence(fence)
                .build();
        LocationServices.getGeofencingClient(context).addGeofences(request, arrival(context))
                .addOnSuccessListener(done)
                .addOnFailureListener(failed);
    }

    /** Android forgets geofences on restart; put them all back. */
    static void watchAll(Context context) {
        for (Map.Entry<String, ?> entry : store(context).getAll().entrySet()) {
            try {
                watch(context, entry.getKey(), ok -> { }, error -> { });
            } catch (SecurityException ignored) {
                // Location was switched off for the app since.
            }
        }
    }
}
