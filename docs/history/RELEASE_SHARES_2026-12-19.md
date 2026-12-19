# Release: the woodland engine at dfm-core 0.4.0, and what the spine asks of each woodlot — 19 December 2026

**Deployed 19 December 2026 at 15:15:06 UTC**, on the owner's instruction ("merge and deploy as needed keep building per spec"). The deployed commit is `b7b0efb6d8cdfc2f1e78db62608cd087929a63ae`, the merge of [PR #237](https://github.com/jdhart81/verge-common/pull/237) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

- VergeCommon ran the Dendritic Forest Management engine at 0.3.0 while dendriticforest.com ran 0.4.0, so the two halves of one product gave a visitor different capabilities. This release puts both on the same engine, pinned by hash.
- The alignment page listed "20 to 30 percent of the forest in no-cut backbone: not reported". It is now reported.

## What changed

**Engine.** `vendor/viridisconservation-dfm-core-0.4.0.tgz` replaces the 0.3.0 tarball. It is the `npm pack` of hdfm-framework `packages/dfm-core` at 0.4.0 (hdfm-framework `f840d5c`), SHA-256 `bbfda2404c016cd7887e4650f94a478f49755e2c5ed9a59f6fd149270ce1e226`, pinned by `tests/woodland-spine.test.mjs`. The package is named `@viridisconservation/dfm-core` and is installed under `@viridis/dfm-core`, so no import changed. Every earlier analysis and the corridor check give the results they gave, apart from the engine names (`dfm-connectivity-0.4.0`, `dfm-spine-0.4.0`, `dfm-outlook-0.4.0`); the stored 0.1.0 and 0.2.0 results still reproduce. The engine now refuses a crown-tree cut inside a corridor itself, as NC4 already did here.

**Shares (SH1 to SH3, `lib/woodland-spine.mjs`).** A fifth spine analysis, "See what the spine asks of each woodlot": each woodlot's kept ground and its share of the woodlot, and the co-op's, against the method's design band of 20 to 30 percent. A target, never a refusal. Ground, not timber or value. No treatment plan applies. Stewards see every woodlot; any other member sees the co-op total and the woodlots they recorded. Offered through `analyze_woodland_spine` as `kind: "shares"`.

Nothing is stored by the new analysis: results are computed on request and held only in the existing in-memory cache. No SQL migration, no change to workspace JSON, no environment change. The version stays 0.11.0. An older writer can read everything this release writes, so `rollback-check.mjs` has nothing new to refuse.

Not in this release: loop proposals, lines from elevation and commitment terms from 0.4.0 are in the engine and not yet offered here.

## What was and was not checked

- CI on PR #237 passed: check, container, imagery, ios, gitleaks. 921 tests passed locally.
- The new panel card was typechecked and linted. It was **not** opened in a browser before release, and no signed-in page was exercised after it; the server-side analysis, its privacy rule and the MCP path are covered by `tests/woodland-shares.test.mjs`.
- After the switch, from outside the server: `/healthz` reported the new commit on six consecutive requests; `/`, `/woodland/`, `/try/`, `/network/` and `/account` answered 200; `/woodland/` reports woodland projects open; anonymous `tools/list` on `/mcp` lists the five public tools and no private one.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `b7b0efb6d8cdfc2f1e78db62608cd087929a63ae` on `main` |
| Previous production | `e3ed64867a06fb8c824fff8c23ac3b1d8bffc3a3` on `main` |
| Source archive      | codeload tarball, SHA-256 `6a2bc26c5e9e94b1d3b748fed6e2a7553226704c24bf67c9ceba65731f3f6bbf` (5,750,613 bytes), computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261219-shares-b7b0efb`, `sha256:8841f426e24a1e0385325c958ab54b0b7f96ad9a1b5d4d36788b2dc62af02bf0`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `b7b0efb6d8cdfc2f1e78db62608cd087929a63ae` |
| Stage               | Isolated stage passed before the switch: network none, no host ports, no secrets, empty data; healthy at the new commit; anonymous tools list correct; `/woodland/` open |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (36 other env names unchanged). Mounts, networks and limits identical. `VERGE_WOODLAND_DFM` carried over unchanged (1) |
| Switch window       | Old container stopped and new one started at 15:15:06 UTC; healthy at the new commit. One writer before and after |
| Rollback container  | `vergecommon-pre-shares-20261219T151030Z` (the `e3ed648` image), stopped, restart policy `no` |
| Data backups        | `/backups/2026-12-19T15-10-31-314Z-WDskr3` at prep, `/backups/2026-12-19T15-15-03-457Z-zXXUOs` just before the switch and `/backups/2026-12-19T15-17-02-341Z-EzvVDo` after it; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/shares-20261219T151030Z/` (root only) |
| Release script      | `/root/v0163-shares.sh`, a copy of `/root/v0162-phonedraw.sh` with the expected production commit set to `e3ed648` and the run name changed to `shares` |
| Schema              | No migration |
| MCP Registry        | Not republished |
| Server disk         | 72% used before, 76% after. Nothing was removed: the `pre-phonedraw` and `pre-discover` rollback copies and their images are still on the server |

The same server also took two releases of the dendriticforest.com static site today (hdfm-framework `c69ac16`, then `f840d5c`); they share only the proxy and the private network with this app, and the proxy and its Caddyfile were not touched.

## Rollback

On the server: `bash /root/v0163-shares.sh rollback 20261219T151030Z`. It restores `vergecommon-pre-shares-20261219T151030Z`, which runs `e3ed648`. Nothing this release writes needs undoing first.

## Production baseline

Not yet updated. `.github/production-baseline.json` still names `e3ed648`, so launch gate BL-01 will fail on the next nightly run until a reviewed change records this release, as after the 14 December release.
