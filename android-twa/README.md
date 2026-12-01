# TaskHub Android app (APK)

A thin Android wrapper (Trusted Web Activity) around the TaskHub website. It has no screens of its own: a website
deploy updates the app. A new APK is needed only when something in this folder changes. Android only.

## Get an APK

GitHub > **Actions** > **Android APK** > **Run workflow**. When it finishes, download **TaskHub-apk** from the run
page, unzip it and open the `.apk` on the phone (allow "install unknown apps" for the app you open it with).
The "Run workflow" button appears once the workflow file is on `main`.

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
