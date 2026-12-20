# Release: engine 0.4.2, the network test finishes on a real valley — 20 December 2026

**Deployed 20 December 2026 at 02:57:40 UTC**, on the owner's instruction ("thats why we test fix the issue", then "continue the build as needed"). The deployed commit is `a8b3fddbb75a40ef6a3f5bc6ba386e385e7a1b1a`, the merge of [PR #251](https://github.com/jdhart81/verge-common/pull/251) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

The release before this one (engine 0.4.1) left the trunk of a real valley at 38.6 s on the production server against the worker's 25 s deadline.

## What changed

Engine 0.4.2 ([hdfm-framework PR #98](https://github.com/jdhart81/hdfm-framework/pull/98)), vendored as `vendor/viridisconservation-dfm-core-0.4.2.tgz` (SHA-256 `2977daa2be59cc3d00f20c4e0b7a1cc534b57c82fa6fd300d6049f2fdeea1c32`, pinned by test WS1). No answer changes; results still carry `dfm-connectivity-0.4.0`.

- A test disturbance links only its own rows of the raster against saved summaries of the rows above and below.
- A polygon is cut by a box by walking its rings, without the general clipper; the general clipper is used when a box edge meets a vertex exactly.
- Exact re-tests of one weak zone are done locally (corridors only; stepping-stone projects keep the whole-habitat re-test).

Nothing else changed: no stored field, no SQL migration, no environment change. The version stays 0.11.0. The 12 KB stream allowance and the 150 KB layers limit are unchanged.

## What was measured

Network analysis with the weak-point search, on the two real-valley inputs kept in hdfm-framework (`packages/dfm-core/bench/`: public Survey streams for 7 km of the Mad River valley at Moretown, six placed test cores). Production figures are from a throwaway container started from each release image on the production server, while the live service was running.

| Where | Engine | 31 lines (trunk) | 61 lines (trunk and two levels of branches) |
| ----- | ------ | ---------------- | ------------------------------------------- |
| Development machine | 0.4.0 | 32.1 s | 56 s |
| Development machine | 0.4.1 | 8.4 s | 15.7 s |
| Development machine | 0.4.2 | 3.0 s | 3.9 s |
| Production server | 0.4.0 | 115.7 s | not run |
| Production server | 0.4.1 | 38.6 s | 66.2 s |
| Production server | 0.4.2 | **10.6 s** | **12.3 s** |

The result hash is the same on every row of a column (`b597030df9fabd85` and `3f77ef4a8bbb923b`).

Every woodland job on the same two inputs, in a throwaway container from this release's image on the production server (one run each; the network figure varied between 10.6 s and 14.0 s across runs):

| Job | 31 lines | 61 lines |
| --- | -------- | -------- |
| Corridor check | 3.8 s | 7.4 s |
| Network test | 14.0 s | 12.7 s |
| Climate routes | 3.3 s | 7.2 s |
| Propose a loop | 17.7 s | **27.0 s, over the deadline** |

So a valley's trunk now runs every job inside the deadline. With two levels of branches everything finishes but the loop proposal, and those layers (162 KB with these corridor widths) are also over the 150 KB limit. The allowance stays where it is until both are dealt with. The years-ahead and next-woodlot analyses were not timed: the inputs have no stand ages or woodlots.

## What was checked

- CI on PR #251 passed. 935 tests passed locally; typecheck and lint pass. The engine's own suite has 199 tests, five of them comparing each new fast path with the slow one it replaces.
- `tests/browser-woodland-spine.mjs` on a local self-hosted build: 14 checks pass; a proposed loop took 2.4 s end to end (5.4 to 7.0 s two releases ago).
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/` and `/network/` answered 200.
- **Not checked:** a signed-in page on the production service; an analysis through the production worker itself; a real valley with real cores (the cores in the timing inputs are placed circles).

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `a8b3fddbb75a40ef6a3f5bc6ba386e385e7a1b1a` on `main` |
| Previous production | `9a3eb5b54a6d02bfaf2d1264dae4e010b95d7f2a` on `main` |
| Source archive      | codeload tarball, SHA-256 `8e5be83b9187b3b5d53ffe5a26f474fdc8f15cfe4ecba58973572b62344301dc` (5,876,413 bytes), computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261220-valley-a8b3fdd`, `sha256:0935fa73ab3789e0481c75fc62037742a8d935ce114a10134024de1abe09c365`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `a8b3fddbb75a40ef6a3f5bc6ba386e385e7a1b1a` |
| Stage               | Isolated stage passed before the switch |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (strict config check passed). `VERGE_WOODLAND_DFM` carried over unchanged (1) |
| Switch window       | Old container stopped and new one started at 02:57:40 UTC; healthy at the new commit |
| Rollback container  | `vergecommon-pre-valley-20261220T025010Z` (the `9a3eb5b` image), stopped |
| Data backups        | `/backups/2026-12-20T02-50-11-352Z-JhxB5W` at prep, `/backups/2026-12-20T02-57-39-330Z-oOXcyh` just before the switch and `/backups/2026-12-20T02-59-10-364Z-JNTVOc` after it; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/valley-20261220T025010Z/` (root only) |
| Release script      | `/root/v0170-valley.sh`, a copy of `/root/v0169-fast.sh` with the expected production commit set to `9a3eb5b` and the run name changed to `valley` |
| Schema              | No migration and no new stored field |
| Server disk         | 80% used. Four stopped rollback copies and their images are on the server (`valley`, `fast`, `elev`, `term`); none was removed in this release |

## Rollback

On the server: `bash /root/v0170-valley.sh rollback 20261220T025010Z`.

## Production baseline

Not yet updated. `.github/production-baseline.json` still names `e3ed648`.
