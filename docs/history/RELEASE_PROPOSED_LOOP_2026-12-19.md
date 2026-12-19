# Release: a proposed loop for the weakest point — 19 December 2026

**Deployed 19 December 2026 at 17:16:08 UTC**, on the owner's instruction ("merge and deploy as needed keep building per spec", then "continue"). The deployed commit is `0c379f73678293374305379371afb66e6bfe7c03`, the merge of [PR #241](https://github.com/jdhart81/verge-common/pull/241) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

"Test the network" told a steward where one disturbance would part core areas and suggested that a new loop would help. It did not say where. dfm-core 0.4.0 can.

## What changed

A sixth spine analysis, `loops`, for stewards: "Propose a loop for the weakest point" (LO1 to LO3, `lib/woodland-spine.mjs`; `tests/woodland-loops.test.mjs`).

- The engine (`placeLoops`) proposes one link for the worst weak point, adds it, runs the network analysis again, and offers it only if a weak point is gone or more core pairs survive any single disturbance.
- One link per run and at most two re-tests, to stay inside the analysis worker's 25-second deadline.
- Stewards only, and no treatment plan applies: a proposal names the woodlots it crosses and whether each has reviewed consent. A member is refused before the engine runs.
- The card gives the link's two end points. It is not drawn on the map or added to the draft.
- Offered through `analyze_woodland_spine` as `kind: "loops"`.

Nothing is stored. No SQL migration, no change to workspace JSON, no environment change. The version stays 0.11.0. An older writer reads everything this release writes.

## What was and was not checked

- CI on PR #241 passed. 927 tests passed locally; typecheck and lint pass.
- **Not checked:** the card in a browser; no signed-in page was exercised after the release.
- **Not measured:** how long a run takes on this server. On the fictional watershed a run takes 5 to 7 s on the build machine. If a run passes the deadline the worker answers 504 and nothing is lost.
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/` and `/network/` answered 200.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `0c379f73678293374305379371afb66e6bfe7c03` on `main` |
| Previous production | `8ce93df5e64c4d59b93ec1fa90d7a7a1e15442b0` on `main` |
| Source archive      | codeload tarball, SHA-256 `a13d04a159a7d53f021d20743c3b98fc4e1bf78a0fd8554e67ecdc3c632f4fe7` (5,842,363 bytes), computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261219-loops-0c379f7`, `sha256:7a53f090f0c36a12ec89fcd03a34a958ba8fee28190ead2f116810c15c4f36d9`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `0c379f73678293374305379371afb66e6bfe7c03` |
| Stage               | Isolated stage passed before the switch: network none, no host ports, no secrets, empty data; healthy at the new commit; anonymous tools list correct; `/woodland/` open |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (strict config check passed). `VERGE_WOODLAND_DFM` carried over unchanged (1) |
| Switch window       | Old container stopped and new one started at 17:16:08 UTC; healthy at the new commit. One writer before and after |
| Rollback container  | `vergecommon-pre-loops-20261219T171012Z` (the `8ce93df` image), stopped, restart policy `no` |
| Data backups        | `/backups/2026-12-19T17-10-13-585Z-QQ2aGv` at prep, `/backups/2026-12-19T17-16-07-287Z-yWX0bx` just before the switch and `/backups/2026-12-19T17-17-49-099Z-5ZztYU` after it; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/loops-20261219T171012Z/` (root only) |
| Release script      | `/root/v0165-loops.sh`, a copy of `/root/v0164-terrain.sh` with the expected production commit set to `8ce93df` and the run name changed to `loops` |
| Schema              | No migration |
| MCP Registry        | Not republished |
| Server disk         | 76% used before and after. Five stopped rollback copies and their images are on the server (`pre-loops`, `pre-terrain`, `pre-shares`, `pre-phonedraw`, `pre-discover`); none was removed. The three oldest can go once the owner agrees |

## Rollback

On the server: `bash /root/v0165-loops.sh rollback 20261219T171012Z`. It restores `vergecommon-pre-loops-20261219T171012Z`, which runs `8ce93df`. Nothing this release writes needs undoing.

## Production baseline

Not yet updated. `.github/production-baseline.json` still names `e3ed648`; launch gate BL-01 will fail on the next nightly run until a reviewed change records the day's last release.
