# Release: forest blocks and where they join — 22 December 2026

**Deployed 22 December 2026 at 03:10:30 UTC.** The deployed commit is `36cbd884444f9a5c383616e20a7e5a393cd16d50` on `main`, which carries [PR #270](https://github.com/jdhart81/verge-common/pull/270). Built, merged and deployed by Claude in the owner's DFM project session, under his standing instruction of 19 December 2026 ("merge and deploy as needed keep building per spec") and his direction of 21 December ("getting the system right is the most important function conserving old growth corridors is the goal").

## Why

An honest review of the system on 21 December found that it planned corridors without knowing what they join. A corridor is worth what it joins. On the real ground at Moretown the engine then showed that the joins that matter are not the many links inside forest that is already connected, but the few narrow places where two forest blocks meet across a road. This release brings that reading to a co-op.

## What changed

- **A steward can store two public maps with a woodland project** (`lib/forest-layers.mjs`, rules FL1 to FL7; commands `save_forest_layers` and `remove_forest_layers`; card "Forest blocks and roads"): the State's habitat blocks (forest of any age unbroken by roads, development or farmland) and its road centre lines, fetched around the project's lines on one press. Vermont only so far. Outlines, lines and a highway flag are kept, cut to the box they were asked for; nothing else.
- **A new reading, "See where the forest blocks join"** (the `joins` analysis, rules JN1 to JN4): how many groups the stream lines already make of the blocks, the few joins that would make them one network and the roads each crosses, how much of the plan's corridor lies inside a block and how much between, and the places two blocks come within 150 m, with the stream passages among them. Each place links to a map. It is read on the plan's stream lines when a project has them.
- **It changes nothing in the project** and feeds no corridor check, share or other analysis. Every member sees the same result.
- **Engine 0.4.14** (hdfm-framework #104 to #111): the loop design, the tie-in for a member's node, barriers, cores, joins between cores and crossing places. No existing answer changes.
- **Page policy:** one more named host, the Vermont Agency of Natural Resources' open-data folder. The privacy page says what is asked for.

## What was measured

On the production server, in a throwaway container from this release's image, with the real public layers for the Mad River at Moretown (22 habitat blocks and 290 road lines inside the box; 161 KB stored; rebuilt by the server in 0.8 s):

| Case | Time | Reading |
| --- | --- | --- |
| On the 61 reviewed lines | **2.9 s** | 17 groups; 15 joins (0.8 km) make 2; 41% of the corridor inside a block |
| On the 246 stream lines stored for the plan | **11.4 s** | 6 groups; 4 joins (0.2 km) make 2, two of them across a road; 59% of the corridor inside a block; 56 places, 14 where a stream passes, 9 on a state highway |

The analysis deadline is 25 s. The fetched data was deleted from the server after the run.

## What was checked

- 984 unit tests, lint and typecheck; CI green on PR #270.
- Browser, locally, on this code: context-parcels 12 steps (three new: the layers fetched and stored on one press as outlines and lines only and cut to the box; the joins card for a steward and the same for a member; removal), woodland-spine 20 steps, parcel-lines 6 steps.
- After the switch: `/healthz` reported the commit three times; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` returned 200; the privacy page carries the new paragraph; the page policy names the new host.

## Known and left

- Not checked: a steward fetching the layers from the two Vermont services in a real browser on the live site (both answer with this site allowed as an origin); any signed-in page on production. No co-op has stored forest layers.
- A habitat block is forest of any age. This does not show where old growth is; no public map of forest age was found.
- A join is the narrowest place between two blocks, and two of the joins at Moretown lie on the edge of the box, where the layers end. Each is a place to look at, not a finding.
- The blocks, roads, joins and places are not drawn on the woodland map yet: the card lists them with a link to a map.
- The corridor widths in the Moretown figures are test values.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `36cbd884444f9a5c383616e20a7e5a393cd16d50` on `main` |
| Previous production | `02269cb2d418d37af3a3b91cfc3403fecf207163` on `main` |
| Source archive      | codeload tarball, SHA-256 `2e1c1005e7ff118c145e07e85015146f3a0a0521cde16027f2718caf6a09926f`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261222-forest-36cbd88`, `sha256:565bb7c7633044bafd8a72948c46c7e2eb30fbe4a1478a4fcac9d8716c7d612a`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `36cbd884444f9a5c383616e20a7e5a393cd16d50` |
| Stage               | Isolated stage passed before the switch |
| Switch              | New container started at 03:10:30 UTC; healthy at the new commit |
| Backups             | After: `/backups/2026-12-22T03-12-16-516Z-p7oqqn`, restore check passed (13 workspaces, 5 users, production unchanged). The switch takes its own backup first |
| Rollback            | Stopped copy `vergecommon-pre-forest-20261222T030043Z` kept on the server; `/root/v0179-forest.sh rollback 20261222T030043Z` |
| Removed             | The stopped rollback copy `vergecommon-pre-shares-20261220T235154Z`, on the owner's "clean up when needed" |
| Not touched         | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |
