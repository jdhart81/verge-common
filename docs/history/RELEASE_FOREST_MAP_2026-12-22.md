# Release: forest blocks, roads and joins on the woodland map — 22 December 2026

**Deployed 22 December 2026 at 23:28:19 UTC.** The deployed commit is `1a4c1e0f4ed5e34ff5166ee9205a72da37801580` on `main`, which carries [PR #272](https://github.com/jdhart81/verge-common/pull/272). Built, merged and deployed by Claude in the owner's DFM project session, under his standing instruction of 19 December 2026 ("merge and deploy as needed keep building per spec").

## Why

The release earlier the same day listed the joins between forest blocks with a link to another site's map. A co-op should see them on its own map, with its own lines and woodlots.

## What changed

- The public forest blocks and roads stored with a woodland project are drawn on its background map, under the co-op's own layers: blocks as a light green tint, roads as thin grey lines, state highways darker.
- Once "See where the forest blocks join" has been run, its joins are drawn as rings labelled with the gap and the roads on it, and the places two blocks come close as dots.
- No stored data, command or analysis changes.

## What was checked

- 984 unit tests, lint and typecheck; CI green on PR #272.
- Browser, locally: context-parcels 12 steps; with `VERGE_MAP_SHOT=1` the map carried 4 blocks, 2 roads, 1 join and 5 places and a screenshot showed them drawn; woodland-spine 20 steps.
- After the switch: `/healthz` reported the commit three times; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` returned 200.

## Known and left

- The drawing was seen on an empty background style, because the tile host cannot be reached from the build machine. It was not seen over real tiles, and not on the live site, where it sits behind sign-in. No co-op has stored forest layers.
- The joins are drawn only after the reading has been run in that visit; they are not stored.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `1a4c1e0f4ed5e34ff5166ee9205a72da37801580` on `main` |
| Previous production | `36cbd884444f9a5c383616e20a7e5a393cd16d50` on `main` |
| Source archive      | codeload tarball, SHA-256 `dd5db2e8b84e3a421da73e78d8950e73686cbd8cc5dadca40bc75457c440f88a`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261222-map-1a4c1e0`, `sha256:1ce430412c065f6baaea7babc4f39aab0375ec8f9d3f41c7e3772d4ed3c4232f`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `1a4c1e0f4ed5e34ff5166ee9205a72da37801580` |
| Stage               | Isolated stage passed before the switch |
| Switch              | New container started at 23:28:19 UTC; healthy at the new commit |
| Backups             | After: `/backups/2026-12-22T23-30-05-811Z-bznHTU`, restore check passed. The switch takes its own backup first |
| Rollback            | Stopped copy `vergecommon-pre-map-20261222T232203Z` kept on the server; `/root/v0180-map.sh rollback 20261222T232203Z` |
| Removed             | The stopped rollback copy `vergecommon-pre-plan2-20261221T014031Z`, on the owner's "clean up when needed" |
| Not touched         | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |
