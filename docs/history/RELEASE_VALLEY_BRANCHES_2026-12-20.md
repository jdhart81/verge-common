# Release: engine 0.4.3, and a project holds a real valley's branches — 20 December 2026

**Deployed 20 December 2026 at 13:12:02 UTC**, on the owner's instruction ("yes keep building as needed let me know when you are done"). The deployed commit is `7c0b4eb32a72703f7430412fd6afab2ad0926ab4`, the merge of [PR #253](https://github.com/jdhart81/verge-common/pull/253) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

After the release before this one a valley's trunk ran every job inside the worker's 25 s deadline, but a project still could not hold the branches: the stream allowance kept one stream order, and with two levels of branches a loop proposal took 27 to 28.5 s.

## What changed

- **Engine 0.4.3** ([hdfm-framework PR #99](https://github.com/jdhart81/hdfm-framework/pull/99)), vendored as `vendor/viridisconservation-dfm-core-0.4.3.tgz` (SHA-256 `f3abddd830d8cc89a11aab603b3c833a1061064d0484bfe9df0550c8ac757292`, pinned by test WS1). No answer changes; results still carry `dfm-connectivity-0.4.0`.
- **Limits** (`lib/public-streams.mjs`, `lib/woodland.mjs`, `lib/woodland-editor.mjs`; test PS-limits): stream allowance 12 KB to 24 KB; layers per version 150 KB to 200 KB; layer history 450 KB to 600 KB. The same allowance applies to streams read from elevation.

No stored field, no SQL migration, no environment change. The version stays 0.11.0. Projects already saved are unaffected.

## What it does for a real project

Drafted with this build's own code from the Survey's streams, with six placed cores:

| Area | Before | Now |
| ---- | ------ | --- |
| 7 km of the Mad River valley at Moretown | 31 lines, stream order 5 only | 61 lines, stream order 3 and up; 157 KB stored |
| The whole valley, 13.5 by 14 km | 3 lines, stream order 6 only | 61 lines, stream order 5 and up; 161 KB stored |

## What was measured

Every job on 61 real stream lines at Moretown with placed cores, stand ages and twelve placed woodlots (166 KB; `packages/dfm-core/bench/` in hdfm-framework), in a throwaway container on the production server while the live service was running, one run each. Deadline: 25 s.

| Job | Engine 0.4.2 | Engine 0.4.3, mounted into the old image | This release's image |
| --- | ------------ | ---------------------------------------- | -------------------- |
| Corridor check | 8.5 s | 9.2 s | 7.6 s |
| Network test | 14.9 s | 6.3 s | 8.3 s |
| The years ahead | 9.2 s | 8.0 s | 8.6 s |
| Climate routes | 7.4 s | 6.5 s | 7.1 s |
| Next woodlot | 8.6 s | 8.9 s | 9.0 s |
| Loop proposal | **28.5 s** | 13.4 s | **12.8 s** |

Every job's result hash is the same in all three columns. Runs vary by a couple of seconds on this shared server.

**What bounds the new limit.** On 93 lines (stream order 2 and up, 238 KB) the corridor check took 6.3 CPU seconds on a development machine, where the 61-line check took 2.3 and ran 7.6 to 9.2 s on the server. That puts it at about 25 s on the server; it was not run there. 200 KB stays clear of it.

## What was checked

- CI on PR #253 passed. 936 tests passed locally; typecheck and lint pass. The engine's own suite has 200 tests, including one that pins the real valley's network result to the hash engine 0.4.0 produced.
- `tests/browser-woodland-spine.mjs` on a local self-hosted build: 14 checks pass; a proposed loop took 1.9 s end to end.
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/` and `/network/` answered 200.
- **Not checked:** a signed-in page on the production service; any job through the production worker itself; a valley with real cores, woodlots and stand ages (all placed in the timing inputs); the Survey's own response time, which was 2 min 41 s for the whole-valley box when measured on 19 December and is outside this service.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `7c0b4eb32a72703f7430412fd6afab2ad0926ab4` on `main` |
| Previous production | `a8b3fddbb75a40ef6a3f5bc6ba386e385e7a1b1a` on `main` |
| Source archive      | codeload tarball, SHA-256 `78eafd6b12ed04cde926ffb56ad62b5382359f5c86f4d85b17694c9a04b97201` (5,877,697 bytes), computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261220-branch-7c0b4eb`, `sha256:a52abb1e20c3ea234b5bc23e7fbc9112d8d040c0634ac6feccfdb47098872e8f`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `7c0b4eb32a72703f7430412fd6afab2ad0926ab4` |
| Stage               | Isolated stage passed before the switch |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (strict config check passed). `VERGE_WOODLAND_DFM` carried over unchanged (1) |
| Switch window       | Old container stopped and new one started at 13:12:02 UTC; healthy at the new commit |
| Rollback container  | `vergecommon-pre-branch-20261220T130411Z` (the `a8b3fdd` image), stopped |
| Data backups        | `/backups/2026-12-20T13-04-11-825Z-Ywcs4I` at prep, `/backups/2026-12-20T13-12-01-194Z-vIDFPH` just before the switch and `/backups/2026-12-20T13-13-35-680Z-cBQAjk` after it; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/branch-20261220T130411Z/` (root only) |
| Release script      | `/root/v0171-branch.sh`, a copy of `/root/v0170-valley.sh` with the expected production commit set to `a8b3fdd` and the run name changed to `branch` |
| Schema              | No migration and no new stored field |
| Server disk         | 79% used. On the owner's word two more old rollback copies (`elev`, `term`) and their images were removed before this release; three remain (`branch`, `valley`, `fast`) |

## Rollback

On the server: `bash /root/v0171-branch.sh rollback 20261220T130411Z`. A project saved with more than 150 KB of layers under this build would be refused on its next save by the earlier one; its stored data stays readable.

## Production baseline

Not yet updated. `.github/production-baseline.json` still names `e3ed648`.
