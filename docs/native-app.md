# Native apps

Overview of the Android, iOS, macOS, Windows, and desktop wrappers under `app/`. Full historical design notes are preserved in Git history (`git log docs/native-app.md`).

## The app carries its client

The phone and desktop store apps bundle their own copy of the web client. Servers remain backward-compatible down to `MIN_SUPPORTED_CLIENT_VERSION` (`server/relay/client-floor.ts`).

## The bundled shell (Android)

The Android Capacitor wrapper (`app/android/`) bundles the hosted shell assets and bridges native auth, direct-LAN checks, and push registration.

In this fork, each window is a separate Android task (`singleInstancePerTask` and `PROPERTY_SUPPORTS_MULTI_INSTANCE_SYSTEM_UI`). It saves its own PC, and reopening recreates it in place. Changing PCs in one window leaves others alone. A live call belongs to the window that started it.

`LiveCallService` keeps the microphone active when the app is hidden or the screen locks, under an ongoing notification. The page starts it when the call acquires the microphone and stops it when the call releases it. Reloading, destroying the activity, or swiping the app away also stops it. On Android 12 and later it uses the loudspeaker when no headset is connected.

The fork's main manifest declares `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_MICROPHONE` for calls, alongside `INTERNET`, `RECORD_AUDIO`, and `MODIFY_AUDIO_SETTINGS`. The push module asks for `POST_NOTIFICATIONS` and the preview flavor for `REQUEST_INSTALL_PACKAGES`. Google Play requires a declaration for the microphone service on upload. The QR scanner requires Android 8 or later.

## The shell inside the app (iOS)

The iOS Capacitor wrapper (`app/ios/`) embeds the hosted shell assets inside the app bundle and handles native auth, direct connections, and APNs push delivery.

## The app (app)

Platform wrappers, store metadata, and packaging scripts live in `app/` (`app/android`, `app/ios`, `app/electron`, `app/mac`, `app/windows`, `app/store`).

## Direct on the same network

Native wrappers probe direct LAN / Tailscale reachability before falling back to the end-to-end encrypted relay (`docs/relay.md`).

## Notifications

Native push notifications route through `push-relay/` and `server/push.ts`, delivering encrypted payloads without exposing terminal or chat content to the relay.

## Push in the app

The native wrappers lack Web Push service workers, so `src/lib/push.ts` and `src/lib/notifications.ts` ask the Capacitor `OvisPush` plugin for a `PushSubscription.toJSON()`-shaped registration and hand it to `server/push.ts` unchanged.

## Nightly Android APK (GitHub)

Daily signed Android APKs of `main` (`sh.ovis.app.nightly`, **Ovis Nightly**) are built and signed by `.github/workflows/beta.yml` (using the `nightly-signing` environment, separate from Google Play's upload key) and published on the `android-nightly` GitHub prerelease. Direct download and Obtainium tracking instructions live in [guide.md](guide.md#android-apk-without-google-play).
