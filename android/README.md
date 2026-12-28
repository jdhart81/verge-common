# VergeCommon for Android

A native Kotlin and Compose app for Android 9 (API 28) and later, built for Android 16 (API 36). It offers what the [iPhone and iPad app](../ios/README.md) offers, on the same service: Home (posts with photos, thanks, events, invitations), public co-op discovery and joining, accounts, member co-ops, posts and replies, a field journal that works offline, photo and file evidence, reports and blocking. Mapping, governance and money records use the website. The release plan for both apps is in [docs/MOBILE_RELEASE.md](../docs/MOBILE_RELEASE.md).

It has not been published on Google Play.

## Build and test

Needs JDK 17 or later and the Android SDK (platform 36). Put `sdk.dir=` in `local.properties` or set `ANDROID_HOME`.

```sh
cd android
./gradlew :app:testDebugUnitTest :app:lintDebug   # core rules, no device needed
./gradlew :app:assembleDebug
```

To walk the app on a device or emulator, start a local self-hosted build on port 3100 (see the [repository README](../README.md)), then:

```sh
node tests/helpers/example-valley.mjs /tmp/valley.json sample && node self-hosted/valley-plans.mjs add /tmp/valley.json   # with the test server's VERGE_DATA_DIR
VERGE_TEST_ORIGIN=http://127.0.0.1:3100 node scripts/mobile-demo.mjs /tmp/demo.json
adb reverse tcp:3100 tcp:3100
cd android
./gradlew -PvergeOrigin=http://127.0.0.1:3100 :app:connectedDebugAndroidTest \
  -Pandroid.testInstrumentationRunnerArguments.username=<member username> \
  -Pandroid.testInstrumentationRunnerArguments.password=<member password>
```

The awkward cases (a lost reply, no connection, a refused post, lost access) also need the server on port 3110 with `scripts/mobile-fault-proxy.mjs` in front of it on 3100, `adb reverse tcp:3199 tcp:3199`, and two more arguments from `/tmp/demo.json`: `steward` (the steward's token) and `coopId`. Without them those tests are skipped.

Only a debug build accepts `vergeOrigin`, and only a `127.0.0.1` address. A release build talks to `https://vergecommon.com` over HTTPS and nothing else. Self-hosters change `ORIGIN` in `app/build.gradle.kts`.

## Release bundle

The upload key stays outside the repository. Keep a private file such as:

```properties
storeFile=/private/path/upload.jks
storePassword=…
keyAlias=upload
keyPassword=…
```

```sh
VERGE_KEYSTORE_PROPERTIES=/private/path/keystore.properties ./gradlew :app:bundleRelease
```

The bundle is `app/build/outputs/bundle/release/app-release.aab`. Without the key it is unsigned and Google Play refuses it. Raise `versionCode` for every upload.

## How it is laid out

| Path | What it holds |
| --- | --- |
| `core/` | Requests, records and local files. No Android imports, so all of it is unit tested. |
| `Stores.kt`, `Navigator.kt` | What the screens show, and what is kept when the phone turns. |
| `TokenStore.kt` | The sign-in, encrypted by a key that cannot leave the device. |
| `ui/` | Screens. |

**Google and Apple sign-in.** The app opens the website's sign-in in the phone's own browser and gets a one-time code back (`self-hosted/app-sign-in.mjs`, rules AS1 to AS5). To try it with no real account, start the local server with `node --import ./scripts/mobile-sign-in-demo.mjs self-hosted/server.mjs` and pass `-e social 1` to the journeys.

The permissions are internet access, location while the map is on the screen, and notifications once the person asks for them. Photos come from the system picker and are rebuilt from their pixels, so location and other metadata are left behind. The sign-in, prepared evidence and saved replies are kept out of device backups.
