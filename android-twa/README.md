# TaskHub Android app (APK)

A thin Android wrapper (Trusted Web Activity) around the TaskHub website. Its only screen of its own is the question
for a reminder at a place: a website deploy updates the app. A new APK is needed only when something in this folder changes. Android only.

## Reminders at a place

The one thing the website cannot do while closed. In a task, "Remind me at a place" hands the spot to the app
(`taskhub://place`, `PlaceActivity`), which asks first, then asks for location "all the time" and registers a
geofence. `ArrivalReceiver` rings once (alarm sound, red) and forgets the place; `BootReceiver` restores places
after a restart. Finishing or deleting the task does not remove the place from the phone: use "Remove" in the task.

## Deadline alarm

On the morning of a task's deadline, the phone of the person who has to do it rings with the alarm sound
(`AlarmDelegationService`), until the phone is touched, for 45 seconds at most. It needs notifications allowed for the
app, Android 8 or later, and the release build (the website's pushes reach the app only when `assetlinks.json` matches).
It does not ring while TaskHub is open on screen; the in-app banner shows instead.

## Get an APK

GitHub > **Actions** > **Android APK** > **Run workflow**. When it finishes, download **TaskHub-apk** from the run
page, unzip it and open the `.apk` on the phone (allow "install unknown apps" for the app you open it with).
The "Run workflow" button appears once the workflow file is on `main`.

## For the Play Store

Every run also makes **TaskHub-aab** (an .aab file, signed like the release APK when the secrets exist). The Play Store takes
this file, not the APK. A debug .aab cannot be uploaded; use the release one. The version number is the run number, so each
new build is accepted as an update.

## Debug and release builds

| | Debug (no secrets) | Release (with secrets) |
|---|---|---|
| Opens TaskHub | yes | yes |
| Address bar | shown | hidden, once `assetlinks.json` is live |
| Update over an installed app | no, uninstall first | yes |

## One-time setup for release builds

1. On your computer: `node android-twa/make-signing-key.js`
2. Add the two secrets it names (needs admin rights on the repository).
3. Commit `public/.well-known/assetlinks.json` and deploy the website.
4. Run the workflow again.

The app opens `https://vgrand-task-hub.vercel.app/`. Change `appHost` / `startPath` in `app/build.gradle` to open
another address (for example `/todos` to start on the to-do screen).
