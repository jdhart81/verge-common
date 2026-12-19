# Release: stream lines read from public elevation — 19 December 2026

**Deployed 19 December 2026 at 22:19:29 UTC**, on the owner's instruction ("merge and deploy as needed keep building per spec", then "continue building as needed"). The deployed commit is `3e709f91c0671f7f6a6423cbe02601f7153db993`, the merge of [PR #247](https://github.com/jdhart81/verge-common/pull/247) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

A corridor map starts from stream lines. The only source a steward could fetch was the US Geological Survey, which covers the United States. Everywhere else the lines were drawn by hand.

## What changed

EL1 to EL7 in `lib/public-elevation.mjs`, tested in `tests/public-elevation.test.mjs`:

- **Read streams from elevation** in the layers editor. The steward's browser asks the Terrain Tiles bucket on the AWS Open Data registry for the elevation map tiles over the project's padded box, at most 12, each several kilometres across. The address names a zoom level and two tile numbers and nothing else.
- dfm-core's `linesFromElevation` reads the grid in the browser. The stream threshold is the smallest of 10 to 2,560 hectares whose lines fit the 12 KB stream budget.
- The lines are a draft. The note says they were read off a terrain model, how coarse the grid was, that the threshold was chosen to fit and not calibrated, and that stream order runs lower than a stream map's. Nothing is saved until the steward submits the layers, and another steward still reviews them.
- The page policy names one more host, `https://elevation-tiles-prod.s3.amazonaws.com`. The policy is still report-only unless `VERGE_PAGE_POLICY=enforce`.
- The privacy page says what Amazon receives. `docs/WOODLAND.md` and `docs/WORLDWIDE.md` describe the feature and what was measured.

No stored field, no SQL migration, no environment change. The version stays 0.11.0.

## What was checked

- CI on PR #247 passed. 932 tests passed locally; typecheck and lint pass.
- `tests/browser-woodland-spine.mjs` on a local self-hosted build: 14 checks pass, including the new one with synthetic tiles (3 lines read from 4 tiles, replaced on a second read, nothing saved); no browser errors and no request outside the site other than the tile addresses.
- A real tile fetched and decoded in Chromium gave the same pixel values as an independent decoder.
- Real tiles, read outside the browser: an 8 km box in the Mad River valley, Vermont gave 13 lines at a 320 ha threshold on 27 m cells. 79% of the length of the Survey's order-5-and-larger streams had a read line within 40 m; 47% of the read lines' length had a Survey line within 40 m. Boxes in the Black Forest and the Flathead valley read in under a second (16 and 8 lines) and were not compared with anything.
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` answered 200; the privacy page carries the new sentence and the policy header names the tile host.
- **Not checked:** the button on the production service (it needs a signed-in steward); any field visit; Firefox or Safari.

## Known limits

- Stream order counts only the lines read. In the Vermont box the highest order read was 3 where the Survey's main stem is 5 or more, so corridors drafted from these orders are narrower than from a stream map unless the steward corrects the orders.
- On flat ground, and for brooks smaller than the grid can see, the lines are unreliable.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `3e709f91c0671f7f6a6423cbe02601f7153db993` on `main` |
| Previous production | `ea79da87dd2a5258d3fbed63160c7bc8eb34e2cb` on `main` |
| Source archive      | codeload tarball, SHA-256 `05c838e6d075395b9b3b9f007e94ff425365dc12840abcce11e9c0ad92b47e07` (5,860,792 bytes), computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261219-elev-3e709f9`, `sha256:9986890f3369d0ab9a41db7546f313dfc04b59a4a06ca6a8fb4bc5a0977ce112`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `3e709f91c0671f7f6a6423cbe02601f7153db993` |
| Stage               | Isolated stage passed before the switch |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (strict config check passed). `VERGE_WOODLAND_DFM` carried over unchanged (1) |
| Switch window       | Old container stopped and new one started at 22:19:29 UTC; healthy at the new commit |
| Rollback container  | `vergecommon-pre-elev-20261219T221315Z` (the `ea79da8` image), stopped |
| Data backups        | `/backups/2026-12-19T22-13-16-077Z-V04GKA` at prep, `/backups/2026-12-19T22-19-28-477Z-r4uHYL` just before the switch and `/backups/2026-12-19T22-20-59-993Z-ZsJ52k` after it; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/elev-20261219T221315Z/` (root only) |
| Release script      | `/root/v0168-elev.sh`, a copy of `/root/v0167-term.sh` with the expected production commit set to `ea79da8` and the run name changed to `elev` |
| Schema              | No migration and no new stored field |
| Server disk         | 76% used before and after. Eight stopped rollback copies and their images are on the server; none was removed |

## Rollback

On the server: `bash /root/v0168-elev.sh rollback 20261219T221315Z`.

## Production baseline

Not yet updated. `.github/production-baseline.json` still names `e3ed648`.
