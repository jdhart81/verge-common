# Release: second ways round the network; ground a member will keep — 24 December 2026

**Deployed 24 December 2026 at 00:35:49 UTC.** The deployed commit is `f2da2700c2782638df4d866b1c8baa262384cbfe` on `main`, which carries [PR #282](https://github.com/jdhart81/verge-common/pull/282). Built, merged and deployed by Claude in the owner's DFM project under his standing instruction to merge and deploy as needed.

## What changed

- **Second ways round the network** (`backups` analysis; `lib/loop-links.mjs`, rules LL1 to LL4). A stream network is a tree, so each line is the only way out for what lies upstream. The reading is the engine's `loopDesign` on the plan's lines: links between branches, the ones that remove most cut-off corridor first, stopping at 25% of the landscape (30% where the plan is already over 25%). With stored public roads, a link crossing none is chosen first. Every member sees the same result. The links are drawn dashed on the map, and a steward is offered the first 12 for the layers draft. The reading proposes nothing into the project.
- **Ground a member will keep** (`set_kept_ground`; `lib/kept-ground.mjs`, rules KG1 to KG5). A member marks a patch inside their own woodlot as the ground they mean to leave to grow old. Only that member can mark, redraw or remove it. It is a statement of intent: it changes no reviewed layer, corridor check, treatment plan or share. In the tie-in reading that patch, not the whole woodlot, is the ground tied to the plan (TI6). Seen by its member and by stewards.
- **Erasure and withdrawal.** Kept ground is removed when its woodlot is withdrawn. On account erasure, kept ground and owner's changes that hung on a deleted woodlot are now removed with it; before this release an owner's change could outlive its woodlot as an orphan record naming a branch.

## What was checked

- 999 unit tests (6 new), lint and typecheck; CI green on PR #282.
- Browser, locally: context-parcels 16 steps (two new: a member marks kept ground, the tie-in reads it, a steward is refused, the member removes it; second ways read with stored roads, the same for a member, offered to the steward only).
- Sandbox timing on real Moretown lines (246 lines, 427 road segments): 5.1 s for the second-ways reading. Production is about 3.4 times slower, so about 17 s against the 25 s worker limit. Not timed on the production server.
- After the switch: `/healthz` reported the commit three times; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` returned 200.

## Known and left

- Not checked on any signed-in page on production.
- The second-ways reading on a landscape much larger than Moretown may exceed the worker limit; it then reports that it took too long and changes nothing.
- The kept-ground patch is drawn with the boundary editor; the drawing itself was not exercised in the browser check (the check saved a patch through the same command the editor sends).
- The server's deployment directory for this release is named `fix-20261224T003137Z`: the copied script kept the previous release's directory prefix. Container names carry `kept`.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `f2da2700c2782638df4d866b1c8baa262384cbfe` on `main` |
| Previous production | `8e6fb81327726da01bf208f54453759f8d9e7baa` on `main` |
| Source archive      | codeload tarball, SHA-256 `72af854e432397586757e5ddfe88164c94836b5075078e30e48bc37d17ada067`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261224-kept-f2da270`, `sha256:462616bbdc66700dc3f1ad8488fb61c0caa998a425bd1ec2383ade887447fc92`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `f2da2700c2782638df4d866b1c8baa262384cbfe` |
| Stage               | Isolated stage passed before the switch |
| Switch              | New container started at 00:35:49 UTC; healthy at the new commit |
| Backups             | After: `/backups/2026-12-24T00-38-28-636Z-FA6Rjq`, restore check passed. The switch takes its own backup first |
| Proxy               | Not changed, not restarted |
