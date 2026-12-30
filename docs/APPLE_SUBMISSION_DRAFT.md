# Apple submission draft

Sign-in, privacy and reviewer notes updated 26 December 2026 for Google and Apple sign-in. Earlier text: 19 September 2026, for the native evidence-queue candidate (68 Swift core tests and an unsigned simulator build passed), following the [beta readiness candidate](history/BETA_READINESS_2026-09-19.md) and the earlier `5aa1a5f` review packet. The final candidate commit and deployment receipt remain to be recorded by the release coordinator. This is not a completed App Store Connect declaration, upload or approval. Native release evidence and remaining gates belong in [APPLE_RELEASE.md](APPLE_RELEASE.md).

The coordinator verified access to an **individual** App Store Connect account, with no VergeCommon app record at the September 19 review. The owner identifies the project operator as **Viridis LLC**. Confirm the intended team and public seller identity before registering the app. Free Apps is active; Paid Apps is unaccepted, and EU trader status is incomplete.

## Listing fields

| Field | Draft value |
| --- | --- |
| App name | VergeCommon |
| Subtitle | Care for land together |
| Primary category | Lifestyle, subject to owner confirmation (the app is for looking after land; Google Play uses the same) |
| Secondary category | Social Networking |
| Language | English (U.S.) |
| Bundle identifier | `org.vergecommon.app`, registered September 20 under owner-approved team `ST9K746229` for web sign-in; no App Store app record created |
| Version / build | `1.0.0` / `4` (build 1 was the first private test, 26 December 2026) |
| Compatibility | iPhone and iPad; iOS 17 or later |
| Marketing URL | `https://vergecommon.com/` |
| Support URL | `https://vergecommon.com/support/` |
| Privacy policy URL | `https://vergecommon.com/privacy/` |
| Support contact | `justin@viridisconservation.com`, approved project contact; verify receipt and response operation |
| Keywords | `conservation,community,land,cooperative,field journal,habitat,restoration,neighbors` |
| Promotional text | Draw your land, see your neighbors' beside it, and bring in the next one. Field notes, marks and saved maps work with no signal. |
| Copyright | Confirm the actual copyright holder and year before entry; project operation alone does not settle contributor ownership |
| Price / storefronts | Not selected in this draft. TestFlight access must be free; a finished paid release is a separate decision |

Description:

> VergeCommon helps neighbors look after the places they share, one piece of land at a time.
>
> SEE YOUR LAND TOGETHER
> Open the map and draw your land by tapping its corners or walking its edge. See the land neighbors chose to show, and the corridor your co-op has agreed on. Your outline is private to you and your co-op's stewards unless you choose to show it to members.
>
> PICK YOUR PART
> Where a co-op has a planned path of woods, see the landscape in 3D. Tap your land, pick the pieces you are open to adding, and see whether the path still joins up. It binds you to nothing, and you can change it or take it back.
>
> TAKE THE MAP OUTSIDE
> Mark trees, places, lines and areas. Only you can see them. Save a part of the map for places with no signal. In the United States, add an aerial photo. Read the slope of your land and see where water would gather.
>
> KEEP UP WITH YOUR NEIGHBORS
> Home shows posts and photos from your co-ops, coming walks and work days, and one next step. Say thanks, reply, or share something you saw. If you like, your phone tells you when there is something new.
>
> BRING IN THE NEXT NEIGHBOR
> A corridor grows when the land next door joins. Send an invitation yourself, or share a picture of what your co-op has done so far. The app posts nothing for you.
>
> KEEP FIELD NOTES
> Write down where you were, how you checked and what you found, with no signal. It stays on your phone until you send it to a steward to review.
>
> YOUR RECORDS ARE YOURS
> Your position is used only while the map is open, and saved only in a mark or outline you save. No ads and no trackers. Where a photo was taken is removed before it is shared. You can report posts, block members, download your records, and delete your account in the app.
>
> You can look around, find a co-op and keep a journal with no account. Some co-ops ask a steward to approve new members. Map figures come from public data and are not a survey. VergeCommon is open source. It does not certify carbon credits or promise funding or payouts.

Do not add a price, TestFlight reward, unsupported superlative, verified conservation result or future feature to listing text. Use screenshots of the actual signed native build with synthetic records; include Discover, My co-ops, a member workspace, the local journal and the actual evidence preparation/queue screens on the supported devices.

## Privacy inventory for the final questionnaire

This inventory covers the native client and the shared self-hosted service. It is not a final selection of Apple's data categories. Data leaving the app for an account feature still counts in the review even when entered voluntarily. Use [Apple's privacy definitions](https://developer.apple.com/app-store/app-privacy-details/) when completing the live questionnaire.

| Data and source | Where it goes / purpose | Draft disclosure considerations |
| --- | --- | --- |
| Username, display name and opaque account ID (`NativeAccountAPI.swift`, `self-hosted/auth.mjs`) | HTTPS account service; account access and member identity. Stored in the service database | Name and User ID; linked to the account; app functionality |
| Google or Apple sign-in, if the person chooses it: the provider's account identifier, an optional name, and an encrypted token used to revoke it (`self-hosted/social-auth.mjs`) | Done on the website in the system's own sign-in sheet. Supabase, our sign-in processor, also receives the email address and basic profile; the co-op database does not store the email address. The app receives only a one-time code | **Declare Email Address**, Name and User ID; linked; app functionality. Not used for contact or advertising |
| Password and recovery-code input; hashed password/recovery records | Sent for the chosen authentication/deletion request; raw inputs are not persisted by the app. Service stores password/recovery hashes | Authentication/security inventory; do not describe the app as collecting no data. Review the appropriate category under the final form |
| Expiring bearer credential and token metadata (`WorkspaceAPI.swift`, `auth.mjs`) | Raw credential in device-only Keychain and HTTPS authorization; server stores a hash, label, scopes, expiry and account association | Account identifiers/access data; linked; app functionality. No advertising device identifier is used |
| Member updates; submitted observation date, method, finding, HTTPS reference and parcel ID (`WorkspaceCommand`) | Saved in the selected co-op under membership rules | Other User Content and associated identifiers; linked; app functionality. A submitted observation is associated with land |
| User-selected photos (`EvidencePreparation.swift`, `EvidenceClient`) | Only an explicit Send uploads the prepared JPEG to private evidence storage and attaches it to the chosen project; bound to the authenticated uploader | Photos or Videos; linked to the account; app functionality. Source GPS/author metadata is stripped, but visible people, places or document text can remain identifying |
| User-selected PDF/plain-text contents; evidence title, method, period, notes and destination IDs | Explicit Send uploads unchanged PDF/text content and submits the evidence record for steward review | Other User Content and associated identifiers; linked; app functionality. Document metadata and personal details in the selected content are not removed |
| Exact prepared bytes, owner ID, retry identities, destination/details and completed receipt (`EvidenceQueue.swift`) | Atomic, complete-protection device storage excluded from backups. Identity is confirmed online before a queued operation. The command/upload IDs and selected content go to the service only for an explicit operation | Prepared bytes remain local until Send. Completion removes the prepared bytes after the server result is durably saved; receipt details remain local until removal. These IDs are not advertising identifiers; authentication credentials are not stored in the queue |
| Safety report text, target identifiers and member block choices | Saved in the co-op; reports visible to reporter and stewards, personal block list to its owner | Other User Content / Customer Support where applicable; linked; safety and app functionality |
| Operator report text, category and referenced co-op/item (`PublicSafety.swift`, `safety.mjs`) | A deliberate native submission sends an anonymous HTTPS report to the operator queue. A random receipt retrieves only status; private-workspace escalation includes visible context in a general report | Other User Content / Customer Support; safety purpose. Native reports are not linked to the app account, but user text can contain identifying details. Signed-in web reports are account-linked and included in export/deletion |
| Operator receipt and report date | Protected device storage holds lookup access across sign-in changes; the server retains a hash of its secret | Local receipt is not complaint text. Possession permits general status lookup only; disclose server report retention and separately recorded operator decisions |
| Optional support email, if the person sends it | External mail app/contact route remains available as a fallback | Operator may receive sender address/name and support content. No automatic email transmission |
| Security actions and timestamps; hashed short-lived request-rate keys (`auth.mjs`, `server.mjs`) | Authentication abuse prevention and security audit. Rate limiting derives a key from the network address | Review identifiers/usage-data or other-data classification and provider processing. No product analytics purpose is implemented |
| Private land records, general regions and optional coordinates in the shared service | Website users can submit parcel geography and records. Native observations reference those parcels; private API responses can include already stored records | Review Coarse/Precise Location and Other User Content against the final app/service scope. No native GPS request does **not** establish that no location-related data is collected |
| Network request metadata | Hosting/reverse-proxy infrastructure necessarily receives requests, including IP information | Confirm actual host/log/retention practices. Source alone cannot prove what providers retain |
| Minimal opaque deletion identifier and time | Private deletion ledger prevents older backups from resurrecting erased data | Account-linked deletion/security record; disclose retention purpose consistently with the policy |

Local-only records are distinct: unsent prepared evidence, journal drafts, operator lookup receipts and the hidden-co-op display list stay in protected app storage until a chosen submission, export or status request. Operator receipts contain no report text and persist independently across account switches; removal loses lookup access without withdrawing the operator's received report. The journal, operator receipts and hidden-co-op preferences may be included in device backups according to device settings. Prepared evidence and its completed receipt/details are held in a separate directory explicitly excluded from device backups. Selecting an original from an external or cloud provider does not move or delete that original; the provider manages its own copy. Journal exports exclude the Keychain credential. Account deletion preserves the local journal and prepared evidence; **Journal tools → Delete all local drafts** and **My co-ops → Evidence queue → Erase all local evidence copies and receipts** are separate confirmed actions. Local evidence erasure works after sign-out/account deletion, loses unresolved retry identities, sends no server request and does not delete submitted co-op records. A deleted account cannot resume its old queue. Exported copies and other people's independent content are not under the app's automatic control.

Source has no ad SDK, analytics SDK, tracking identifier, native camera/microphone access, push notification service (local notifications are written by the phone, and only once asked for), contact-book access, StoreKit purchase or native payment-card entry. Do not select tracking or a payment-data category merely because the external website has an optional support page. Conversely, do not answer “Data Not Collected”: native accounts and shared contributions are transmitted and retained.

### Required-reason API and manifest inspection

**Since December 2026 the app bundles `ios/VergeCommon/PrivacyInfo.xcprivacy`**: no tracking; one required-reason API (the app's own settings, reason CA92.1, for the map agreement and "Tell me what's new"); and eight collected types for app functionality (name, email address for Google or Apple sign-in, user ID, photos, other user content, precise location in what a person saves, customer support, search text). The September finding follows. No `PrivacyInfo.xcprivacy` was bundled then. The evidence change adds PhotosUI/ImageIO selection and reencoding, a content-type resource lookup, backup exclusion, protected writes and POSIX-permission setting. Inspection of shipped Swift sources found no explicit covered timestamp keys/calls, disk-capacity calls, system-uptime calls, active-keyboard enumeration or UserDefaults use. The current unsigned simulator debug binary also had no matching imported symbols in the focused scan. Test-only filesystem setup is not a shipped app dependency. `contentTypeKey`, setting `posixPermissions` and setting `isExcludedFromBackup` are distinct from Apple's listed timestamp/disk-space APIs; the review did not invent a required-reason declaration for them. See [Apple's current API-category list](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitype).

This finding is limited to this source and unsigned simulator candidate. It does not establish that a signed release archive, future dependency or final privacy report is clear. Before upload, generate/review the archive's privacy report, inspect any actually linked SDK manifests, and add required-reason entries only for actual covered API use and valid purposes. Separately, complete a bundled data-collection manifest and App Store privacy answers covering the account-linked photo and other evidence collection above; a missing required-reason hit is not a “no data collected” declaration. Apple's [privacy manifest guidance](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files) and [data-use schema](https://developer.apple.com/documentation/bundleresources/describing-data-use-in-privacy-manifests) describe that work. No final manifest/declaration or signed-archive report was produced by this source review.

TLS, Keychain, file protection and CryptoKit SHA-256 are present; confirm the final encryption/export-compliance answers against the submitted binary instead of guessing.

## Age-rating facts

Complete Apple's current questionnaire from these facts; no numeric age rating is selected here.

- **User-generated content and communication:** yes. Members publish text updates, field observations and selected photo/document evidence; public co-ops can publish project/update/event text. There is no native private direct-message or live-chat feature.
- **Moderation:** reports, per-co-op blocks, direct operator reports with private status receipts, device-only public co-op hiding and a narrow English text filter are implemented. A report does not automatically hide content; human response must be operational. Hiding a co-op is not global author blocking.
- **Parental controls / age assurance:** no parental-control or verified-age system found. Signup does not collect a date of birth. This candidate is not designed as a Kids Category app.
- **Web access:** fixed website/support/source links and references can open external applications. There is no general-purpose embedded browser. Review the exact question wording and final navigation behavior.
- **Designed content:** conservation and community planning. No built-in gambling, simulated gambling, loot boxes, contests, mature sexual material, medical treatment guidance or intentional violence/horror content found. User text still requires frequency/content answers based on actual moderation and use, not a blanket assumption of “None.”
- **Commercial features:** no native purchases, subscriptions or advertising. Website financial records and hypothetical planning do not issue credits, trade investments or execute payouts.

## Draft reviewer notes

> VergeCommon is a native SwiftUI conservation companion using the live HTTPS service at vergecommon.com. It opens on a landscape in 3D: press Find my land and type a town, for example Elmore, Vermont or Columbia Falls, Montana, then tap the ground to look closely. The valley, the list of co-ops (Neighbors, Look at the co-ops) and the local field journal (Me) can be used without an account. Me offers Continue with Apple, Continue with Google, and a username and password. Apple and Google sign-in open the website's sign-in in the system sheet and return to the app. A new account shows a recovery code once, which must be acknowledged as saved. An account made with a username needs no email address.
>
> A dedicated synthetic review account and a populated co-op must be provided privately in App Store Connect before review. Its login, role and sample parcel must be confirmed with the submitted build. No real personal information or sensitive habitat coordinates should be used.
>
> In Me, open the review co-op to view projects and member updates. Post an update or choose Submit a field journal draft. Submission requires a locally saved draft and an accessible parcel with a reviewed current boundary. It records an observation for steward review, not a verified conservation result. The local draft is preserved.
>
> To review native evidence, open the co-op and choose Prepare a photo or evidence file. Choose a project, enter the required evidence details and select an existing synthetic photo, PDF or text file. Saving only creates a protected local copy. In Evidence queue, inspect the destination and details, then choose Send evidence for review. Selected photo source reads are bounded to 20 MB plus one overflow byte before preparation. Photos become capped JPEGs without source metadata; PDF/text contents are unchanged. No camera permission is requested, and the app does not upload in the background. An interrupted upload/submission resumes the same request after restart and verified sign-in to the same account. A local write failure requires Reload protected queue before further access. A denied retry keeps an earlier uncertain submission pending until its outcome can be confirmed. Completed receipts show that evidence was submitted, not approved.
>
> Under Me, Map of my land shows the reviewer's sample land. Press Show the map, pick the land, draw land by tapping four corners, or choose Mark to mark a tree. Location is asked for only when you press Walk the edge or Use my position, only while the app is in use, and tapping works without it.
>
> In the landscape, tap a property, choose the pieces, and move the slider to see the years ahead. Nothing is saved until Add my part. If you type a wish in your own words, the app first asks before sending that one sentence to Anthropic, which runs the AI model; your name, land and place are not sent, and tapping does everything without it.
>
> "Tell me what's new" on Neighbors is optional and off. When it is on, the app uses background app refresh to ask our service for news a few times a day and shows a local notification. There is no push service. Co-op links (vergecommon.com/v/...) open in the app.
>
> Report update sends a private report to the co-op's stewards. Member safety offers confirmed block/unblock controls. Public item reports and general escalation send to the private operator queue only after the person chooses Send. A private receipt is saved before submission and can be checked in Support, at the top of Me, under Report receipts. An uncertain response can retry the exact request without duplicating a saved report. Operator report text is not saved in the receipt file; received reports are not automatically hidden or resolved. Hiding a public co-op only changes this device's list.
>
> Account deletion is in Me; please make a new account to try it, so the review account stays. It requires DELETE and the password or, for an account made with Apple or Google, verifying with that sign-in again. Deletion also revokes the Apple or Google authorization. It erases authored personal content and credentials while preserving shared numeric/governance structures with attributable identity removed. A founder with other active members must transfer stewardship first. Local journal deletion is separately available in Journal tools. Evidence queue offers separate confirmed local copy/receipt erasure even after sign-out/account deletion. Removing local copies does not remove submitted online evidence or selected originals. Review the linked privacy policy for backup and independent-copy handling.
>
> The website handles membership approvals, parcel mapping, governance and detailed project administration. There are no in-app purchases, native donation checkout, automatic journal synchronization, background location collection (the land map uses the position only while it is open; precise location is declared because a saved outline shows a precise place) or carbon-credit issuance/payment execution in this build.

These notes are not ready to submit until the private review account and the exact navigation paths have been checked. Do not put review credentials, recovery codes, private access tokens or personal reviewer contact details into this repository.

## Qualification before upload

1. Resolve the intended seller/team, proposed bundle ID and signing setup. Current local verification is 68 Swift tests and an unsigned simulator build (local logs `/tmp/verge-native-capacity-review.log` and `/tmp/verge-ios-capacity-review.log`); the earlier license error is historical. Build and validate an archive from a recorded commit, then record version/build and archive checksum. Preserve the current CI evidence separately from device results.
2. On a physical iPhone and iPad, use a dedicated synthetic co-op with two accounts and a reviewed nonsensitive parcel. Verify registration, recovery-code acknowledgment, backgrounding during recovery, app relaunch, sign-out, failed sign-out/offline local removal, account switching, token revocation and recovery. Check the displayed account before each write.
3. Add/edit/save notes offline; relaunch; test locked storage and read failures; export/import a backup; delete one/all drafts with cancel and confirm. Confirm account deletion leaves drafts and the separate local-delete control removes them.
4. Prepare synthetic photos containing GPS/author metadata, PDF and UTF-8 text from the system pickers. Verify the prepared photo has capped dimensions and no copied source metadata, unchanged document warnings, no automatic request and correct destination/details. Save, force-quit and reopen; test data protection while locked, same-account token replacement, another account, upload/submission/cancellation connection loss, expired uploads, version conflict, failed receipt persistence and local erase after account deletion. Inspect retained server assets and records for duplicate prevention; submitted evidence should survive mere local receipt removal. Confirm external originals remain unchanged.
5. Submit the same observation through a simulated connection interruption and retry; verify only one server record. Repeat a member post with concurrent edits and confirm conflict recovery. Verify pending callbacks cannot write into another account's visible state.
6. Exercise co-op reports, block/unblock, public hide/unhide, direct operator submission, protected receipt persistence, exact retry and status lookup. Verify a human receives the queued report and records a decision, including escalation when a steward is reported. Check the optional mail fallback separately. Use controlled synthetic examples to exercise the filter; do not post abusive material into public discovery.
7. Delete the synthetic member account; verify revoked access, erased authored content and private files, preserved independent content and explicit incomplete-cleanup errors. Test founder-transfer prerequisites in the synthetic co-op. Rehearse deletion-ledger replay against an isolated restored backup, never the live database.
8. Check VoiceOver reading/focus order, largest practical Dynamic Type, landscape/iPad layouts, keyboard and touch targets, error messages and reduced-motion settings where relevant. Capture actual native screenshots with synthetic data.
9. Verify final policy/support links, operator-report availability, optional mail fallback, privacy report, declarations and private review credentials. Upload only the signed qualified candidate; record Apple's processing and review status. Use TestFlight for the beta without charging for access.

References: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/), [app privacy](https://developer.apple.com/app-store/app-privacy-details/), [app pricing](https://developer.apple.com/help/app-store-connect/manage-app-pricing/set-a-price/).
