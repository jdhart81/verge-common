# Release: first steps that can be finished — 7 December 2026

**Deployed 7 December 2026 at 13:12:46 UTC**, on the owner's instruction to review the user flow and make sure the app's functions, features and logic are built and working. The deployed commit is `2bdf01a5b567a4d50a14365b120475224704b704`, the merge of [PR #183](https://github.com/jdhart81/verge-common/pull/183) on `main`.

## What changed

Found in a click-through of the member journey on a local copy of the previous build, with two synthetic members and the planning services beside it.

- **The next step can always be finished** (`lib/next-step.mjs`, NS1 revised, NS5 new). The order is now: a first place when the co-op has none, your land, its outline, a first plan for it, a second neighbor, then the crew. Before, "Add my land" opened a form whose required Project list was empty, and after land the card went straight to "Invite a neighbor".
- **The land form says a place comes first** when the co-op has none, with a button to Projects.
- **The consent switch on an outline names both uses** of the land's location: its bounding box to Copernicus for satellite searches, and its outline to the planning services for a field or yard plan.
- **A steward is no longer offered a review of their own parcel** (the server already refused it).
- **Outline bounds are shown to five decimals.**
- **The home page's three steps follow the app**: add your land, plan your land, invite a neighbor (WS2).
- Also carried: #182 (the previous release's receipt).

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `2bdf01a5b567a4d50a14365b120475224704b704` on `main` |
| Previous production | `350f50fc6cdafef9e04a56bfcb659a4aafad8ec0` on `main` |
| Source archive      | codeload tarball, SHA-256 `6b241bdd891c9807fac3d0db69062e4a37793d4091ff7a55c133e6ebc45304be`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261207-steps-2bdf01a`, `sha256:cf1aafe072e0422ff67d3c3c9b8324e81c12ffc594de89d707b43e2790a01b71`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `2bdf01a5b567a4d50a14365b120475224704b704` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-steps-20261207T131204Z` (the `350f50f` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-07T13-12-05-213Z-7iWceA` at preparation, `/backups/2026-12-07T13-12-45-379Z-J8wiIN` just before the switch and `/backups/2026-12-07T13-13-10-662Z-NZyJVg` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/steps-20261207T131204Z/` (root only) |
| Release script      | `/root/v0140-steps.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `350f50f` and the run name changed; no other difference |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 75% used (20 GB free), after twenty stopped rollback containers from 4 October to 30 November and their images were removed earlier the same day on the owner's yes |

## Checks

- Before release: CI green on the pull request (the full suite, 725 tests, lint, typecheck, build), and the merge commit has the same tree as the checked branch. Locally the full suite ran once with one failure, WS2, which this change caused and the second commit corrects; the three affected test files then passed (26 of 26) and CI ran the whole suite.
- Staging: network none, no host ports, no secrets, empty data; healthy at `2bdf01a`; anonymous `tools/list` returned exactly the five public tools.
- After the switch, from outside: `/healthz` ok at `2bdf01a`; `/`, `/woodland/`, `/privacy/` and `/network/` return 200; the home page carries "Plan your land"; anonymous `tools/list` returns five tools. From inside the app container the design service answers.

## Not checked

- The new steps were not clicked through in a browser after the change, on a local build or on production; they are covered by tests of the step order and of the screen's source.
- No signed-in session has been run on production.

## Rollback

On the server: `bash /root/v0140-steps.sh rollback 20261207T131204Z`. It restores `vergecommon-pre-steps-20261207T131204Z`, which runs `350f50f`.

## Production baseline

**Completed 7 December 2026 at 13:12:59 UTC, observed live (`2026-12-07T13:12:59.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `2bdf01a5b567a4d50a14365b120475224704b704` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `2bdf01a5b567a4d50a14365b120475224704b704` |
