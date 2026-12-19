# Release: link kinds read in words; the browser check covers the day's three cards — 19 December 2026

**Deployed 19 December 2026 at 17:52:57 UTC**, on the owner's instruction ("merge and deploy as needed keep building per spec", then "continue"). The deployed commit is `2548822d3cb23ddf6227c8f1826458edd412d81c`, the merge of [PR #243](https://github.com/jdhart81/verge-common/pull/243) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

Three releases went out earlier today (shares, all-terrain import, proposed loop) with their screens typechecked but never opened in a browser, and each receipt said so. This release closes that.

## What was checked

`tests/browser-woodland-spine.mjs` was extended to the three new screens and run against a local self-hosted build of this commit with three synthetic identities (Playwright's bundled Chromium). All 12 checks passed, with no browser errors and no third-party requests:

- the link-kind menu offers all sixteen kinds, in words (AT1);
- a steward sees every woodlot's kept share and the co-op's against 20 to 30 percent (SH1, SH2);
- a steward gets one proposed loop with its end points; it took 7.0 s end to end on the build machine, against the worker's 25 s deadline (LO1, LO2);
- a member sees the total and their own two woodlots, no other woodlot's name, and is not offered loop proposals (SH3, LO3);
- the earlier checks (WS5 to WS9, 390 px width) still pass.

**Still not checked:** a signed-in page on the production service, and how long a proposed loop takes on this server.

## What it found, and what changed

- **A label on the wrong menu.** The 16:22 UTC release meant link kinds to read in words ("right of way"). The change landed on the core-class menu instead, so core classes read "old growth candidate" and link kinds read "right-of-way". Stored values were never affected, only option labels, for about ninety minutes. Core classes read as before; link kinds read in words.
- A weak point the run did not reach now reads "not tried in this run. Ask again once this link is in the reviewed layers." in place of the engine's sentence about a limit of one proposed link.
- The browser test runs where Chrome is not installed (`VERGE_BROWSER_CHANNEL=bundled`).

No SQL migration, no change to stored data, no environment change. The version stays 0.11.0.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `2548822d3cb23ddf6227c8f1826458edd412d81c` on `main` |
| Previous production | `0c379f73678293374305379371afb66e6bfe7c03` on `main` |
| Source archive      | codeload tarball, SHA-256 `58ae0eb80029426861f470ef493a8f9b74ada949f909fa0a29951a61a691bd7d` (5,845,339 bytes), computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261219-labels-2548822`, `sha256:b30d902c4dc6e8595db3e56dfbf63a4bdcccd2ab331d475643d649c230a6f5fd`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `2548822d3cb23ddf6227c8f1826458edd412d81c` |
| Stage               | Isolated stage passed before the switch |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (strict config check passed). `VERGE_WOODLAND_DFM` carried over unchanged (1) |
| Switch window       | Old container stopped and new one started at 17:52:57 UTC; healthy at the new commit |
| Rollback container  | `vergecommon-pre-labels-20261219T174719Z` (the `0c379f7` image), stopped, restart policy `no` |
| Data backups        | `/backups/2026-12-19T17-47-20-928Z-FagUxX` at prep, `/backups/2026-12-19T17-52-56-466Z-OrTsA1` just before the switch and `/backups/2026-12-19T17-56-01-579Z-8AlGUQ` after it; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/labels-20261219T174719Z/` (root only) |
| Release script      | `/root/v0166-labels.sh`, a copy of `/root/v0165-loops.sh` with the expected production commit set to `0c379f7` and the run name changed to `labels` |
| Schema              | No migration |
| Server disk         | 76% used before and after. Six stopped rollback copies and their images are on the server; none was removed |

## Rollback

On the server: `bash /root/v0166-labels.sh rollback 20261219T174719Z`.

## Production baseline

Not yet updated. `.github/production-baseline.json` still names `e3ed648`.
