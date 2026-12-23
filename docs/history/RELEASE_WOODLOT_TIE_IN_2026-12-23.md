# Release: how a woodlot off the plan ties in — 23 December 2026

**Deployed 23 December 2026 at 00:55:58 UTC.** The deployed commit is `f03106ef4f15895e32f4beb55e497d2d95e2b47c` on `main`, which carries [PR #274](https://github.com/jdhart81/verge-common/pull/274). Built, merged and deployed by Claude in the owner's DFM project session, under his standing instruction of 19 December 2026 ("merge and deploy as needed keep building per spec").

## Why

The owner, 21 December 2026: "all conservation is good conservation" and "if the coop member creates a node the system should come up with a network plan to tie back into the backbone always species and forest genetic movement is the goal". On real ground about half the parcels of a landscape lie off the plan's corridors. Their owners need more than a blank map.

## What changed

- **A new reading, "See how woodlots off the plan tie in"** (the `tiein` analysis; `lib/node-tie.mjs`, rules TI1 to TI5): the engine's `nodeTieIn` on the plan's lines, with the co-op's mapped woodlots as the nodes. A woodlot the corridors already reach needs nothing. Every other woodlot gets the shortest link to a stream of the plan or to a nearer tied woodlot (stepping stones), and a second way out where there is one. A woodlot over 1.5 km from everything tied is reported as out of reach.
- **Roads:** where the project has stored public roads, a link that crosses fewer is chosen first and each link says how many it crosses. Without them the result says roads were not read.
- **Who sees what:** a steward sees every woodlot; a member sees the totals and the woodlots they recorded, and another member's woodlot is never named.
- **On the map:** the links are drawn on the background map; a second way out is dashed.
- It proposes nothing into the project and changes no layer, check or share.

## What was measured

On the production server, in a throwaway container from this release's image, with the Moretown test project (12 placed test woodlots): 1.7 s on the 61 reviewed lines; 4.0 s on the 246 plan lines with 290 public road lines. The deadline is 25 s. The fetched data was deleted from the server after the run.

## What was checked

- 988 unit tests (4 new: the engine's reading, stepping stones, roads, a member's view), lint and typecheck; CI green on PR #274.
- Browser, locally: context-parcels 13 steps (one new: the reading for a member and for a steward, with stored roads).
- After the switch: `/healthz` reported the commit three times; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` returned 200.

## Known and left

- A tied woodlot was not seen on a screen: the browser fixture's one woodlot lies on the plan. The tied, stepping-stone and member-view cases are covered by unit tests. Not checked on any signed-in page on production.
- The node is the whole mapped woodlot. A member cannot yet mark a smaller patch of ground they will keep inside it.
- The links are drawn only after the reading is run in that visit; they are not stored, and a steward cannot yet accept one into the plan.
- A link is a straight line on a map. It reads no elevation or ownership. Nothing is claimed for how any species moves.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `f03106ef4f15895e32f4beb55e497d2d95e2b47c` on `main` |
| Previous production | `1a4c1e0f4ed5e34ff5166ee9205a72da37801580` on `main` |
| Source archive      | codeload tarball, SHA-256 `e1c6547d17c3c8c7c1af9e8bf70d31f0cfba30b6ad23964bc49722697c4da91e`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261223-tie-f03106e`, `sha256:4463a3153828561f72539054df9e469b304aeab688d86baa35be43243c56c6bf`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `f03106ef4f15895e32f4beb55e497d2d95e2b47c` |
| Stage               | Isolated stage passed before the switch. A first preparation run stopped at its own preflight because the copied script still named an older production commit; nothing was built or changed, and the script was corrected |
| Switch              | New container started at 00:55:58 UTC; healthy at the new commit |
| Backups             | After: `/backups/2026-12-23T00-59-03-268Z-vdlv2H`, restore check passed. The switch takes its own backup first |
| Rollback            | Stopped copy `vergecommon-pre-tie-20261223T004808Z` kept on the server; `/root/v0181-tie.sh rollback 20261223T004808Z` |
| Removed             | The stopped rollback copy `vergecommon-pre-forest-20261222T030043Z`, on the owner's "clean up when needed" |
| Not touched         | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |
