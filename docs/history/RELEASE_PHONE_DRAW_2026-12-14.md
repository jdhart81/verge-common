# Release: phone drawing that works, and a count for every step — 14 December 2026

**Deployed 14 December 2026 at 23:38:08 UTC**, on the owner's instruction ("merge and deploy", then "do what is needed"). The deployed commit is `e3ed64867a06fb8c824fff8c23ac3b1d8bffc3a3`, the merge of [PR #233](https://github.com/jdhart81/verge-common/pull/233) on `main`.

## Why

- The weekly "tries" count (VG5) adds one on every GET of `/try/`, including link previews, crawlers and repeat loads. So "23 tries" means page loads, not 23 people drawing. Nothing counted any step after the page loaded.
- On a phone, the map opens at a region from the time zone (zoom 5), and every tap added a corner at any zoom. A tap to look around, or a double-tap to zoom in, dropped corners at continental scale, and the person was then told the shape was "far larger than one piece of land".
- Corner markers were 28 px, under a 44 px touch target. The map was 420 px tall, most of a phone screen, and one-finger pans moved the map, not the page.

## What changed

**Drawing on a phone (PH1 to PH7, `lib/draw-land.mjs`).**

- PH1: a tap adds a corner only at zoom 14 or closer (`DRAW_MIN_ZOOM`). Further out, the line under the map reads "Zoom in until you can see your own woods, then tap its corners."
- PH2: only a single tap adds a corner. A tap is held 300 ms and dropped if a second tap, a double-tap, a pinch or a second finger arrives first.
- PH3: a full-width "Go to my location" button under the map. The browser asks for the location only after it is pressed, and the map flies to zoom 16. The location is never sent or stored; only map pictures for that area load. If it is refused or unavailable: "Your location isn't available. Zoom in on the map instead."
- PH4: corner markers have a 44 x 44 px hit area around the same 28 px dot; Undo last corner and Start again are at least 44 px tall.
- PH5: the map is `min(420px, 60svh)` tall, so on a 390 x 844 phone at least 30% of the screen is outside it.
- PH6: on screens 720 px wide or less, a public co-op's page shows "Try it on your woods" before its projects and updates (CSS only).
- PH7: DP1 to DP5, MS1 to MS5, TP1 to TP5, QS1 to QS6 and VG1 to VG6 still hold; their tests are unchanged.

PH1 to PH3 apply where `DrawLand` is used (the try page, the short start and the invitation map). The member's parcel boundary editor keeps its tap-anywhere behavior; PH4 and PH5 apply to it too.

**Step counts (SC1 to SC7, `lib/step-counts.mjs`).**

- Nine fixed steps, in funnel order: `step:try-seen`, `step:map`, `step:zoom-hint`, `step:first-corner`, `step:too-big`, `step:shape-ready`, `step:keep`, `step:qs-shown`, `step:qs-done`.
- The browser sends each step once per page load, with `navigator.sendBeacon` (or `fetch` with keepalive). The body is the key and nothing else. Failures are silent.
- `POST /count/step` is answered by the gateway before authentication, behind the per-client request limit, and is never forwarded to the app. Other methods get 405, a body over 64 bytes gets 413, an unknown key gets 204 and is not stored, and at most 2,000 per key per day are stored.
- The server keeps only (key, day, count) in the existing `link_visits` table. No cookie is read or set, and no identity is used.
- `node self-hosted/weekly-counts.mjs` gains `steps`: this week's count for each step, in funnel order. Step keys never appear in `linkVisits` or `tries`.
- The VG5 count of GET `/try/` is unchanged, so week-on-week numbers still compare.

The drawing steps are counted on the try page only, so the short start's own drawing does not mix into the try funnel.

No SQL migration: this uses the existing `link_visits` table. No environment change. The version stays 0.11.0.

## Reading the numbers

`try` (page loads) minus `step:try-seen` is roughly the previews, crawlers and script-less loads. From `step:try-seen` to `step:qs-done`, each drop shows where people stop. A large `step:zoom-hint` against a small `step:first-corner` would mean the zoom-in step itself is losing people.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `e3ed64867a06fb8c824fff8c23ac3b1d8bffc3a3` on `main` |
| Previous production | `3f98c4031ec5e6ad03fa5e2179b2e637d26f5393` on `main` |
| Source archive      | codeload tarball, SHA-256 `f5f37c20541af933b1ae6f28c4ad45c22609b5e4a3263c87b969037df12a6b5c` (5,717,395 bytes), computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261214-phonedraw-e3ed648`, `sha256:600ed54125cd302bc3d30ba37c5fd44f993cd5ba9ff2c7674b2f8e4d8af90aab`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `e3ed64867a06fb8c824fff8c23ac3b1d8bffc3a3` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (36 other env names unchanged). Mounts, networks and limits identical. `VERGE_WOODLAND_DFM` carried over unchanged |
| Switch window       | Old container stopped and new one started at 23:38:08 UTC; healthy at the new commit within seconds. One writer before and after |
| Rollback container  | `vergecommon-pre-phonedraw-20261214T233650Z` (the `3f98c40` image), stopped, restart policy `no` |
| Data backups        | `/backups/2026-12-14T23-36-51-821Z-a1kFkO` at prep, `/backups/2026-12-14T23-38-07-488Z-Sjq50z` just before the switch and `/backups/2026-12-14T23-39-10-089Z-3udK3u` after it; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/phonedraw-20261214T233650Z/` (root only) |
| Release script      | `/root/v0162-phonedraw.sh`, a copy of `/root/v0161-discover.sh` with the expected production commit set to `3f98c40` and the run name changed to `phonedraw` |
| Schema              | No migration; step counts use the existing `link_visits` table |
| MCP Registry        | Not republished |
| Server disk         | 71% used before and after; the `pre-methods` rollback copy and its image were removed after the checks passed |

## Checks

- **Before release:** `npm test` 918 tests, all pass; lint and typecheck clean; `build:selfhost` builds; CI green on #233 (head `9288edc`).
- **Stage (isolated, no network, empty data):** healthy at `e3ed648`; anonymous `tools/list` 200 with only the five public tools; `/woodland/` open.
- **On production, from outside:** `POST /count/step` with an unknown key returns 204 and stores nothing; `GET /count/step` returns 405; an 80-byte body returns 413; no `Set-Cookie` on the answer; `/try/` returns 200; `/woodland/` reports `data-woodland-open="yes"`, as before the switch.
- **Weekly counts, read-only in the new container:** `steps` lists the nine `step:*` keys in funnel order, all 0 at the switch.
- **Launch gate:** `node scripts/launch-gate.mjs --expect-commit e3ed64867a06fb8c824fff8c23ac3b1d8bffc3a3`: 25 pass, 0 fail, 9 manual, 0 skipped.

## Rollback

On the server: `bash /root/v0162-phonedraw.sh rollback 20261214T233650Z`. It restores `vergecommon-pre-phonedraw-20261214T233650Z`, which runs `3f98c40`. The earlier `bash /root/v0161-discover.sh rollback 20261214T014038Z` (to `3c68035`) still works; the `pre-methods` copy (`ff4adf0`) was removed.

## Production baseline

**Completed 15 December 2026 at 03:45:41 UTC, observed live (`2026-12-15T03:45:41.963Z`).** Observed from outside the server by the nightly monitor ([run 49457546083](https://github.com/jdhart81/verge-common/actions/runs/49457546083)): `/healthz` reported status ok, version 0.11.0, commit `e3ed64867a06fb8c824fff8c23ac3b1d8bffc3a3` and `appleClientSecret` status ok. In the same run the full launch gate gave 24 pass and 9 manual; its one failure, BL-01, was the stale baseline (`3c68035`) that this section replaces ([issue 235](https://github.com/jdhart81/verge-common/issues/235)).

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `e3ed64867a06fb8c824fff8c23ac3b1d8bffc3a3` |
