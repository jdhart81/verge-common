# Apple release review — 19 September 2026

**Status: native development candidate; not uploaded, submitted, or approved.** The website's public beta and an Apple distribution release are separate milestones. Viridis LLC is the project operator identified by the owner. Authenticated App Store Connect access is verified, but the available enrolled seller is an individual account; no Viridis LLC team is available in its account menu. The owner must choose the intended seller before a VergeCommon app record is created.

This source review now includes the [beta readiness candidate](history/BETA_READINESS_2026-09-19.md). Historical CI and account observations are retained below; they do not identify a newly uploaded release.

## Current candidate and evidence

| Item | Observed state |
| --- | --- |
| Xcode project / scheme | `ios/VergeCommon.xcodeproj` / `VergeCommon` |
| Bundle identifier | `org.vergecommon.app`; registered September 20 under owner-approved team `ST9K746229` for Sign in with Apple web authentication |
| Version / build | `1.0.0` / `1` (set 5 December 2026 for the first store submission; `0.8.0` at the time of this review) |
| Platforms | iPhone and iPad; iOS 17 or later |
| Backend | `https://vergecommon.com` |
| Native features | Native registration/sign-in/recovery, one-time recovery-code acknowledgement, account deletion, public co-op search/additional pages and direct operator reporting with saved private status receipts, device-only co-op hiding, member workspaces/posts/reports/blocking, explicit field submission, offline journal and separate local-draft deletion/export; selected photo/PDF/text evidence with a protected manual upload queue, durable retry receipts and local evidence-copy deletion |
| Website handoffs | Membership, mapping, governance, steward moderation and financial recordkeeping |
| App icon | Present, 1024 × 1024 PNG, no alpha channel |
| Local toolchain | Xcode 27.0, build 27A266a; selected at `/Applications/Xcode.app/Contents/Developer` |
| Local candidate checks | 68 Swift tests and unsigned iOS Simulator build passed; the earlier Xcode-license exit 69 no longer blocks these local checks |
| Local signing | `security find-identity -v -p codesigning` reports zero valid identities; project has no development team |
| App Store Connect access | Authenticated Apps and Business pages verified; no VergeCommon App Store app record was created; the bundle identifier is now registered for web authentication |
| Seller and agreements | Individual seller; Free Apps Agreement active, Paid Apps Agreement not accepted; EU trader-status declaration remains outstanding |
| Distribution proof | No signed archive, App Store Connect app record, upload receipt, approved TestFlight build or App Store listing verified in this review |

[Historical macOS CI for 5aa1a5f](https://github.com/jdhart81/verge-common/actions/runs/35462710257) passed 44 Swift tests and the unsigned iPhone/iPad simulator build. The intermediate launch candidate passed 55 local Swift tests, adding calendar-date/time-zone behavior and legacy retries, directory search/cursor continuity, and operator reporting with protected receipts, exact retries and status lookup. The current evidence-queue candidate passes 68 local Swift tests and an unsigned simulator build using the current Xcode toolchain. Its 13 additional tests cover exact upload/command retries across restart, ownership, failed-write preservation, image GPS/author metadata removal, image and queue limits, cancellation, matching server receipts and explicit local erasure after account deletion. Independent review added bounded selected-photo reads, a repository that refuses further access after a write failure until reloaded, and preservation of an uncertain submission after a denied retry. Final local receipt logs are `/tmp/verge-native-capacity-review.log` and `/tmp/verge-ios-capacity-review.log`; these are local verification artifacts, not distribution receipts. The earlier local license error is historical. Signing, physical-device acceptance and an Apple upload receipt remain absent. Final consolidated validation and the recorded release commit belong in the [candidate checklist](history/BETA_READINESS_2026-09-19.md).

## Implemented account and safety changes

- Native account forms send origin-bound JSON directly to the HTTPS gateway and receive a scoped, expiring Keychain token. They do not require a browser token-paste flow. Recovery codes are acknowledged once and kept only in memory; passwords are never persisted. Sign-out revokes the device token on the server.
- Password-confirmed deletion removes authored personal records and credentials atomically, drains private file cleanup, and records a minimal durable deletion ledger for older-backup replay. Shared governance/numeric structures retain identity fields removed, and other members' independent content is separate. Failed cleanup is visibly incomplete; native completion requires explicit server confirmation. Local journal deletion is a separate confirmed control. See [privacy](../PRIVACY.md) and [Apple's deletion requirements](https://developer.apple.com/support/offering-account-deletion-in-your-app/).
- Member reports and blocks use the shared co-op service. Native public reports now submit directly to the private operator queue after the user chooses Send, with a saved device receipt for status checks and exact-request retry after uncertain responses. Private-workspace escalation is a general operator report with visible co-op context. It is independent of the co-op's stewards and does not require an email app; native requests are anonymous. Operator decisions remain a human responsibility, performed through the private host CLI. Device-only hiding of a public co-op has an undo list and is clearly distinguished from member blocking. The approved private contact is **justin@viridisconservation.com**.
- A narrow shared text filter rejects matched direct threats, personal abuse and explicit sexual promotion before social/profile text is saved. It preserves legitimate ecology terms and permits incident quotations in report reasons. Legacy matching public content is screened from discovery. This English-language baseline is not comprehensive moderation, a staffed response service or proof of Apple compliance.

## Implemented native evidence preparation

- A person chooses an existing photo through the system Photos picker or an image/PDF/plain-text file through the Files picker. The form previews its destination co-op/project, title, method, period, notes and prepared image before saving. This flow requests no camera, microphone or GPS access and does not enumerate the photo library.
- Images are rebuilt as JPEG pixels with normalized orientation, a maximum 2,048-pixel edge and a 4 MB prepared-file limit. The picker transfers a file representation; source reads stop after 20 MB plus one overflow byte, rather than loading an arbitrarily large selected photo into memory. Source image metadata, including GPS and author tags, is not copied. Identifying details visible in the picture can still remain. PDF and UTF-8 text contents, including document metadata, remain unchanged; the form tells the person to check them before sharing. Selected originals are unchanged.
- Up to 10 prepared items/receipts live in atomic, complete-protection local storage excluded from device backups. An item retains its exact prepared bytes and upload/command identities until confirmed submission is durably recorded. Owner identity is checked through `/auth/native/me` before each explicit operation. Another account cannot view or send its items; the same account can resume after token replacement and app restart. First opening after restart needs online identity verification. No background upload is implemented.
- Send uploads an owned file and attaches it to the selected project for steward review. Lost responses retry the original identities; a version conflict requires another explicit confirmation. A terminal upload rejection offers a separately confirmed new attempt. Cancellation preserves its intent across restart and discards only an unattached upload; an unknown submission outcome must be resolved first. Successful submission saves the receipt and removes prepared bytes atomically. Receipt details persist until locally removed. Any queue write failure invalidates further repository reads and mutations until reload, including a failure after a disk rename. A denied retry does not clear a previously uncertain submission outcome or enable unsafe cancellation.
- Account deletion and local evidence erasure are separate. Evidence queue has a confirmed erase-all-local control available after sign-out/deletion. It warns that unresolved retry information is lost, does not send requests or delete submitted co-op evidence, and leaves selected originals untouched. Server-side account deletion and evidence retention follow the shared privacy policy.

These capabilities are source- and simulator-tested. Physical-device picker, protected-data, interruption, account-switch and accessibility acceptance is still required. Apple's final data declarations must include selected photo uploads and other user-submitted evidence; metadata stripping does not turn an identifiable photo into anonymous data.

## Remaining release blockers

1. **Build and signing.** Resolve the seller choice (current individual account or Viridis LLC organization enrollment), register the identifier under that confirmed team, configure signing, build a release archive and validate it. Enrollment, certificate and provisioning changes must use the owner's authorized account. Do not commit certificates, credentials or profiles.
2. **Device acceptance.** Run the exact release build on physical iPhone and iPad hardware, including VoiceOver, larger text, offline journaling, locked storage, app relaunch, failed/repeated submission, concurrent edits, recovery acknowledgement, token expiry/revocation, account switching and deletion. Include Photos/Files selection, metadata stripping, selected PDF/text warnings, restart during upload/submission/cancellation, queue ownership after sign-out/account switch, local deletion after account closure, 24-hour unattached-upload expiration and interrupted receipt writes. Capture actual screenshots with synthetic records.
3. **Moderation operation.** Exercise public reports, private reports and blocks with the final native build and establish a timely human response process, including receipt lookup, lost-response retries and escalation when the founding steward is the subject of a report. The candidate implements the submission/queue/decision path; it does not establish response staffing or completed device acceptance. Public co-op hiding does not establish a global author block. Qualify the full scope against [App Review Guidelines 1.2 and 1.5](https://developer.apple.com/app-store/review/guidelines/); a keyword filter alone is not a release guarantee.
4. **Submission declarations and review access.** Confirm reachable privacy/support destinations, the enrolled seller, age-rating answers, required-reason API/privacy manifest review (the focused source/simulator scan is recorded in the submission draft, not a signed-archive privacy report), export compliance, content rights and territorial availability. Prepare a dedicated synthetic review account with appropriate sample records; never publish its password/token. Declare actual collection by both the app and its service. See [Apple's privacy details guidance](https://developer.apple.com/app-store/app-privacy-details/).
5. **Upload and review.** Obtain a signed archive, upload it, verify processing and submit for TestFlight beta review. No build has yet been uploaded or submitted by this work.

## Public beta and paid app decision

Use TestFlight for the native beta. Apple does not allow selling TestFlight access or giving access as a crowdfunding reward. External beta review remains required where applicable; calling a build a beta does not bypass the review requirements. See [App Review Guidelines 2.2](https://developer.apple.com/app-store/review/guidelines/).

A completed App Store app can have an upfront download price configured in App Store Connect. That purchase is processed by Apple; a Stripe account does not configure App Store pricing. Confirm the desired price and storefronts before changing them. The Account Holder must have accepted the Paid Apps Agreement, with the business's tax and banking setup complete. See [Apple's pricing instructions](https://developer.apple.com/help/app-store-connect/manage-app-pricing/set-a-price/) and [agreement instructions](https://developer.apple.com/help/app-store-connect/manage-agreements/sign-and-update-agreements/).

There is no StoreKit purchase, subscription or entitlement implementation in this candidate. If paid digital features are added, scope and test purchases, restoration, refunds and access separately. Rules for outside purchase links vary by storefront; do not add an unrestricted native Stripe checkout as a substitute. Review [App Review Guidelines 3.1](https://developer.apple.com/app-store/review/guidelines/) for the chosen distribution model.

Voluntary website support for Viridis LLC must state its recipient and purpose accurately. It must not imply charitable tax deductibility, Apple beta access, carbon-credit ownership, a financial return or a guaranteed future feature. Native fundraising is a separate review question; no fundraising button is added to the native app in this candidate.

## Prepared metadata (review before entry)

The [submission draft](APPLE_SUBMISSION_DRAFT.md) adds a source-derived privacy inventory, age-rating facts, reviewer notes and the device qualification checklist. It is not a completed Apple declaration.

| Field | Draft |
| --- | --- |
| Name | VergeCommon |
| Subtitle | Care for land together |
| Suggested category | Social Networking; confirm final classification in App Store Connect |
| Marketing URL | `https://vergecommon.com/` |
| Support URL | `https://vergecommon.com/support/`; verify deployed content and reachable operator contact before submission |
| Privacy URL | `https://vergecommon.com/privacy/`; verify deployed policy matches the submitted app and services |
| Seller | Confirm the enrolled Apple entity; owner identifies project as operated by Viridis LLC |
| Age rating | Complete Apple's current questionnaire for the actual social and user-content features; do not guess |
| Price / availability | Not selected or changed in this review |

Draft description:

> Work with your neighbors to care for the places you share. VergeCommon connects a local field journal with community conservation workspaces.
>
> Search public conservation co-ops, load more communities, follow their projects and events, and connect to your member workspaces. Write field notes offline, keep a private journal backup, and choose when to submit an observation for steward review. Prepare a selected photo, PDF or text file in a protected evidence queue, review its destination, and choose when to send it for steward review. Share updates with co-op members and follow the review status of your records.
>
> The shared website provides membership, land mapping, governance and detailed project tools. VergeCommon helps communities organize evidence and decisions; it does not certify carbon credits or guarantee conservation funding or payouts.

Verify these descriptions against the signed release build before submission. Screenshots must show implemented native screens using synthetic data. Never use website mockups as evidence of native features.

## Handoff once blockers are resolved

1. Run core tests, a simulator build and the device acceptance checklist against a recorded commit.
2. Archive and validate the signed release with the confirmed team and identifier. Record commit, version/build, archive checksum and validation result.
3. Complete the App Store Connect record, declarations, private review credentials, support contact and screenshots.
4. Upload the build, verify processing, and submit the beta for TestFlight review. Record the actual upload/build identifier and review status.
5. Use tester feedback to qualify a finished App Store release. Apply an approved price and release configuration only for that finished release; retain a record of Apple's review decision.

An unsigned CI build, a working website, or an installed Xcode version is not an Apple release receipt.

September 20 authentication follow-up: the owner approved using the current Apple Developer team for login registration. The App ID, web Services ID and dedicated Sign in with Apple key are registered; see [provider setup status](../self-hosted/SOCIAL_SIGN_IN.md). This does not select or publish an App Store seller, sign the native app, or distribute a build.
