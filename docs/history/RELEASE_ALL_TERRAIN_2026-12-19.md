# Release: every terrain imports, and the handoff from dendriticforest.com — 19 December 2026

**Deployed 19 December 2026 at 16:22:33 UTC**, on the owner's instruction ("merge and deploy as needed keep building per spec", then "ok continue"). The deployed commit is `8ce93df5e64c4d59b93ec1fa90d7a7a1e15442b0`, the merge of [PR #239](https://github.com/jdhart81/verge-common/pull/239) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

dendriticforest.com now ends its design pages with "Take this design to your neighbors": download the Landscape Package and upload it here. Before telling visitors that, packages written by that site's own code were run through this importer. The fictional watershed, with or without engine-proposed loops, imported and checked the same. Two things did not:

- Packages from plateau, coast, delta and lake country were refused. Only four link kinds were offered here (ridge, valley, saddle, planned); the engine takes sixteen.
- The coast design linked one pair of core areas here and three on the DFM site, because the gap-crossing setting was dropped on import.

## What changed

- **AT1 (`lib/woodland-spine.mjs`).** Every link kind dfm-core takes is offered and saved. The engine reads no rule from a kind; it records what the line follows.
- **AT2.** The gap-crossing distance (`gapCrossingM`, with `gapCrossingSource`) is kept when a package brings it: habitat patches, or shores, up to that far apart count as joined, and every result names the gap and its source in its limitations. A source is required. Nothing changes for layers without it. This reverses an earlier choice not to use stepping stones in woodland projects. There is no field for it on a screen; it arrives only with an imported package.
- **Proposed links** (`proposed: true`, from dfm-core's loop proposals) keep that mark.
- **`tests/dfm-site-handoff.test.mjs`** (HO1 to HO4) runs four packages written by the DFM site through the importer, the save validation and the check.

No SQL migration, no environment change. The version stays 0.11.0.

**Rollback note.** Reviewed layers saved from now on can hold a link kind, a gap-crossing setting or a proposed mark that `b7b0efb` and earlier do not accept. Nothing guards this in `rollback-check.mjs`. A rollback is clean while no layers version holds any of the three; after that, an older writer would still read and check those layers through the engine but would refuse to save an edit of them.

## What was and was not checked

- CI on PR #239 passed: check, container, imagery, ios, gitleaks. 924 tests passed locally; typecheck and lint pass.
- **Not checked:** the editor's link-kind menu in a browser (sixteen options, was four), and no signed-in page was exercised after the release.
- **Known limit, tested:** a water polygon with a hole (a lake with an island) is refused by the editor and must be redrawn.
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/` and `/network/` answered 200.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `8ce93df5e64c4d59b93ec1fa90d7a7a1e15442b0` on `main` |
| Previous production | `b7b0efb6d8cdfc2f1e78db62608cd087929a63ae` on `main` |
| Source archive      | codeload tarball, SHA-256 `4ae4070d04dd75206f05992c5f372739dd18563cd5bb5098ed2869e086e6a594` (5,838,175 bytes), computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261219-terrain-8ce93df`, `sha256:8d3178830a2549cf215f4015f190fb90e1350a475f32467c11197a7fe357f7db`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `8ce93df5e64c4d59b93ec1fa90d7a7a1e15442b0` |
| Stage               | Isolated stage passed before the switch: network none, no host ports, no secrets, empty data; healthy at the new commit; anonymous tools list correct; `/woodland/` open |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed. Mounts, networks and limits identical. `VERGE_WOODLAND_DFM` carried over unchanged (1) |
| Switch window       | Old container stopped and new one started at 16:22:33 UTC; healthy at the new commit. One writer before and after |
| Rollback container  | `vergecommon-pre-terrain-20261219T161650Z` (the `b7b0efb` image), stopped, restart policy `no` |
| Data backups        | `/backups/2026-12-19T16-16-51-450Z-4RjV3L` at prep, `/backups/2026-12-19T16-22-32-632Z-vazgQV` just before the switch and `/backups/2026-12-19T16-24-14-831Z-2Vil0l` after it; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/terrain-20261219T161650Z/` (root only) |
| Release script      | `/root/v0164-terrain.sh`, a copy of `/root/v0163-shares.sh` with the expected production commit set to `b7b0efb` and the run name changed to `terrain` |
| Schema              | No migration |
| MCP Registry        | Not republished |
| Server disk         | 76% used before and after. Nothing was removed: the `pre-shares`, `pre-phonedraw` and `pre-discover` rollback copies and their images are still on the server |

## Rollback

On the server: `bash /root/v0164-terrain.sh rollback 20261219T161650Z`. It restores `vergecommon-pre-terrain-20261219T161650Z`, which runs `b7b0efb`. See the rollback note above first.

## Production baseline

Not yet updated. `.github/production-baseline.json` still names `e3ed648`; launch gate BL-01 will fail on the next nightly run until a reviewed change records this release.
