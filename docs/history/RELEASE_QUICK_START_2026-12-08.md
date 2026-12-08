# Release: a short start and a member's share of the planning line — 8 December 2026

**Deployed 8 December 2026 at 00:12:23 UTC**, on the owner's instruction ("build what is needed per your review ... design for heavy usage if it goes viral ... and security"). The deployed commit is `389d4ee35795fff278947be40433266220055ea8`, the merge of [PR #186](https://github.com/jdhart81/verge-common/pull/186) on `main`.

## What changed

- **The short start** (`lib/quick-start.mjs`, QS1 to QS6). A signed-in member with no co-op sees one screen: a name for the land, its outline, and a confirmation that it is their land or they have the owner's permission. It makes a private co-op, one place, one parcel and one outline through the existing commands and opens Plan my land. Leave to send the land's location to outside services is a separate choice, off unless chosen. The full form stays.
- **A member's share of the planning line** (`lib/plan-allowance.mjs`, PA1 to PA6). One scored plan per member at a time, three in any 24 hours, three layouts a plan, twenty land readings an hour. Before, one account could fill the sixteen-plan line. The record is held by the app process and starts empty on restart.
- **The privacy page** now says what a field or yard plan sends and to whom, where the aerial photo loads from, and what the public stream fetch sends.
- Also carried: #184 (the previous release's receipt) and #185, a footer link to the connector's directory listing, merged from another session between this change's review and its merge. It was read before release: one link and one word in each dictionary, with a test.

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `389d4ee35795fff278947be40433266220055ea8` on `main` |
| Previous production | `2bdf01a5b567a4d50a14365b120475224704b704` on `main` |
| Source archive      | codeload tarball, SHA-256 `5f5e37bb3cb3708355d3ed254218ea521e0721f4982d74a32e61b8da83677a9a`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261208-start-389d4ee`, `sha256:e05d91b16d4f5cc6925f5fc3d6baa09dafd9ed766d9217262aefff9ea85b9259`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `389d4ee35795fff278947be40433266220055ea8` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-start-20261208T001142Z` (the `2bdf01a` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-08T00-11-43-431Z-LS9Jmp` at preparation, `/backups/2026-12-08T00-12-22-578Z-sZjkPZ` just before the switch and `/backups/2026-12-08T00-12-50-332Z-vwbzE4` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/start-20261208T001142Z/` (root only) |
| Release script      | `/root/v0141-start.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `2bdf01a` and the run name changed; no other difference |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 75% used (20 GB free) |

## Checks

- Before release: `npm test` 737 pass, 0 fail on the branch; lint, typecheck and the self-hosted build clean; CI green on the pull request. Because #185 landed on `main` first, the merge commit's tree differs from the checked branch, so the release waited for CI to pass on the merge commit itself.
- The short start's four commands are run through the real domain code in `tests/quick-start.test.mjs`.
- In a browser on a local build of the branch: sign-up, the short start refused in words with an empty form and without the confirmation, then with both the co-op opened on Plan my land and the woods sketches appeared.
- Staging: network none, no host ports, no secrets, empty data; healthy at `389d4ee`; anonymous `tools/list` returned exactly the five public tools.
- After the switch, from outside: `/healthz` ok at `389d4ee`; `/`, `/woodland/`, `/privacy/` and `/network/` return 200 and `/workspace/` redirects a signed-out visitor to sign in; the privacy page carries the new paragraphs; anonymous `tools/list` returns five tools. From inside the app container the design service answers.

## Not checked

- The short start was not used on production, which needs an account there. The outline tool inside it is the existing one: the member loads the map and taps corners, or types coordinates.
- The planning limits were not driven to their refusals on production.
- Found and not changed: the app's pages carry no Content-Security-Policy header (the account pages do); `npm audit` reports ten advisories in build-time packages, one rated critical that applies to Windows only.

## Rollback

On the server: `bash /root/v0141-start.sh rollback 20261208T001142Z`. It restores `vergecommon-pre-start-20261208T001142Z`, which runs `2bdf01a`.

## Production baseline

**Completed 8 December 2026 at 00:12:40 UTC, observed live (`2026-12-08T00:12:40.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `389d4ee35795fff278947be40433266220055ea8` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `389d4ee35795fff278947be40433266220055ea8` |
