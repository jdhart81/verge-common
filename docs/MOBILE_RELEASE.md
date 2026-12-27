# Phone apps: release plan

Updated 26 December 2026. Nothing here has been uploaded to either store. Merging does not publish.

| | iPhone and iPad | Android |
| --- | --- | --- |
| Source | [`ios/`](../ios/README.md), SwiftUI | [`android/`](../android/README.md), Kotlin and Compose |
| Identifier | `org.vergecommon.app` | `org.vergecommon.app` |
| Version | 1.0.0 (1) | 1.0.0 (1) |
| Runs on | iOS and iPadOS 17 or later | Android 9 or later, built for Android 16 |
| Outside code | None | AndroidX and Kotlin libraries only; no analytics or advertising |

## What the apps do, and what stays on the website

In the apps: find co-ops, see and add your land on a live map, mark trees, places, lines and areas with no signal, save map areas, join the conversation in your co-ops, keep a field journal offline, submit observations and evidence, report and block, sign in with Apple, Google or a username, and make, recover and delete an account.

On the website: joining a co-op, invitations, mapping and corridors, governance, money records, Design and Manage Pro. **The apps do not sell or mention Pro.** Selling it inside them would bring in each store's own payment rules.

## Rules both apps keep

Each has a test in `ios/CoreTests` or `android/app/src/test`, or was walked on a simulator, as marked.

| | Rule | Checked by |
| --- | --- | --- |
| MA1 | Nothing leaves the phone until the person confirms it. No background sending. | Code review; device walk |
| MA2 | A retry is the same request, byte for byte, also after a restart. | Tests, both |
| MA3 | The same note, parcel and boundary give the same request ID on either phone. | One shared fixture, `ios/CoreTests/Fixtures/field-request.json`, both suites |
| MA4 | A failed or damaged save never replaces or empties existing records. | Tests, both |
| MA5 | One account's private records and queues are never shown to, or sent by, another. | Tests, both |
| MA6 | The sign-in goes only to the service's own address, never through a redirect, and is kept out of backups. | Tests, both |
| MA7 | Photo location and other metadata are removed before a photo is saved or sent. | Tests, both (Android on an emulator) |
| MA8 | No tracking, analytics, advertising, camera or contacts. Location only from the land map, while the map is on the screen, never in the background; the position is never sent or kept except as a mark the person makes with it and saves (LV2 in [LAND_MAP.md](LAND_MAP.md)). | Manifests, both; tests |
| MA9 | An account can be made and deleted in the app. | Tests; device walk |
| MA10 | A journal backup from one phone opens on the other. | Shared fixture |
| MA12 | Nothing is sent in the background. If the person asked to be told what is new, the phone asks the service for it now and then with their sign-in, and writes the notification itself (NT1 to NT5 in [GROWTH.md](GROWTH.md)). | Tests, both; device walk |
| MA11 | Google and Apple sign-in happens on the website, in the phone's own browser. The app sends only the digest of a secret, and gets back a one-time code that works once, for two minutes, with that secret (rules AS1 to AS5, `self-hosted/app-sign-in.mjs`). | Tests, all three; device walk |

## Before the first submission

Owner decisions and steps:

1. **Seller.** Both stores are in the name of Viridis North LLC. The store page shows that name.
2. **Apple:** a distribution certificate, an App Store Connect app record, the privacy and age answers in [APPLE_SUBMISSION_DRAFT.md](APPLE_SUBMISSION_DRAFT.md).
3. **Google:** a Play Console app record, an upload key kept in the owner's custody, the answers in [GOOGLE_PLAY_SUBMISSION_DRAFT.md](GOOGLE_PLAY_SUBMISSION_DRAFT.md).
4. **Website first:** deploy the child safety standards and phone app privacy wording that come with this change. The store forms link to them.
5. **Review account:** a synthetic co-op and member on the live service, with its password entered only in each store's private review field. Made 26 December 2026: a private co-op named "Sample co-op for app review" with two made-up accounts. The logins are kept by the owner, not here.
6. **Real phones:** one iPhone and one Android phone through sign-in, a photo, a lost connection, a restart and account deletion, plus VoiceOver and TalkBack. Simulators do not prove these.
7. **Someone to answer reports.** Both stores expect reports about people's posts to be handled promptly.

Then: TestFlight and Play internal testing, fix what testers find, submit for review.

## Later

Opening invitation links in the app, the shared project pages, and drawing land natively.
