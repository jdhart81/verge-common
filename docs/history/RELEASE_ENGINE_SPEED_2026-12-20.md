# Release: engine 0.4.1 and lighter drafted corridors — 20 December 2026

**Deployed 20 December 2026 at 01:59:53 UTC**, on the owner's instruction ("merge and deploy as needed keep building per spec", then, on the scale finding, "thats why we test fix the issue"). The deployed commit is `9a3eb5b54a6d02bfaf2d1264dae4e010b95d7f2a`, the merge of [PR #249](https://github.com/jdhart81/verge-common/pull/249) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

Loading the first real valley showed two limits. The 12 KB stream allowance keeps only a valley's trunk (31 lines of one stream order for 7 km of the Mad River valley at Moretown; 3 lines for the whole valley). And on that trunk, with six placed test cores, the network analysis took 32 s on a development machine, past the worker's 25 s deadline before the slower server is counted.

## What changed

- **Engine 0.4.1** ([hdfm-framework PR #96](https://github.com/jdhart81/hdfm-framework/pull/96)). What remains of each core, and where it can be reached from, is worked out once per network analysis instead of once per exact re-test. No answer changes; results still carry `dfm-connectivity-0.4.0`. The vendored pack's SHA-256 is `45ed4e2fe63f276b9fb221b979b693026e57df1c12ee650eb5ce310d8995b209`, pinned by test WS1.
- **Lighter outlines for drafted corridors** (LT1 to LT3, `lib/woodland-editor.mjs`, `tests/woodland-lighten.test.mjs`). A drafted spine corridor drops corners within half a meter of the kept outline. On the test watershed: 2,657 corners to 817, the corridor check about 2 s to 1 s, the same links and the same robust pairs. Drawn features are never touched. Corridors already stored are unchanged until a steward drafts again.

No stored field, no SQL migration, no environment change. The version stays 0.11.0.

## What was measured

The same two inputs everywhere ([hdfm-framework PR #97](https://github.com/jdhart81/hdfm-framework/pull/97): public Survey streams at Moretown with six placed test cores), network analysis with the weak-point search:

| Where | Engine | 31 lines | 61 lines |
| ----- | ------ | -------- | -------- |
| Development machine | 0.4.0 | 32.1 s | 56 s |
| Development machine | 0.4.1 | 8.4 s | 15.7 to 19 s |
| Production server, throwaway container from the release image | 0.4.0 | 115.7 s | not run |
| Production server, throwaway container from the release image | 0.4.1 | 38.6 s | 66.2 s |

The result hash is the same on every row of a column.

**So this release is not enough.** On the production server the trunk of a real valley still takes 38.6 s against the 25 s deadline: "Test the network" and loop proposals will not finish for a project that size. Three times faster than before, and still short. The 12 KB stream allowance and the 150 KB layers limit are unchanged.

## What was checked

- CI on PR #249 passed. 935 tests passed locally; typecheck and lint pass.
- `tests/browser-woodland-spine.mjs` on a local self-hosted build: 14 checks pass; a proposed loop took 3.4 s end to end (5.4 to 7.0 s before).
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/` and `/network/` answered 200.
- **Not checked:** a signed-in page on the production service; any analysis through the production worker itself (the timings above ran in a separate container on the same server while the live service was running).

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `9a3eb5b54a6d02bfaf2d1264dae4e010b95d7f2a` on `main` |
| Previous production | `3e709f91c0671f7f6a6423cbe02601f7153db993` on `main` |
| Source archive      | codeload tarball, SHA-256 `de80eae637bce958612d846d126193795a4013f6f01ec1e523d004442ea0c1bb` (5,864,892 bytes), computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261220-fast-9a3eb5b`, `sha256:94487ecfd893609faaf80efb300277ceeb3ad98880a29b427abc7c724e664d56`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `9a3eb5b54a6d02bfaf2d1264dae4e010b95d7f2a` |
| Stage               | Isolated stage passed before the switch |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (strict config check passed). `VERGE_WOODLAND_DFM` carried over unchanged (1) |
| Switch window       | Old container stopped and new one started at 01:59:53 UTC; healthy at the new commit |
| Rollback container  | `vergecommon-pre-fast-20261220T015026Z` (the `3e709f9` image), stopped |
| Data backups        | `/backups/2026-12-20T01-50-27-381Z-suEaAu` at prep, `/backups/2026-12-20T01-59-52-125Z-tP6xi0` just before the switch and `/backups/2026-12-20T02-01-20-517Z-JjECPg` after it; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/fast-20261220T015026Z/` (root only) |
| Release script      | `/root/v0169-fast.sh`, a copy of `/root/v0168-elev.sh` with the expected production commit set to `3e709f9` and the run name changed to `fast` |
| Schema              | No migration and no new stored field |
| Server disk         | 77% used. On the owner's word the six oldest rollback copies and their images were removed on 19 December; three stopped rollback copies remain (`fast`, `elev`, `term`). Timing files are in `/root/bench/` |

## Rollback

On the server: `bash /root/v0169-fast.sh rollback 20261220T015026Z`. Corridors drafted with lighter outlines stay valid under the earlier build.

## Production baseline

Not yet updated. `.github/production-baseline.json` still names `e3ed648`.
