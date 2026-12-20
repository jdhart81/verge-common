# Release: an owner's changes to their own node of the landscape plan — 20 December 2026

**Deployed 20 December 2026 at 23:18:55 UTC**, on the owner's standing instruction ("merge and deploy as needed keep building per spec") and his direction for this work ("the homeowner should be able to tweak their node but the whole map should already have the context"). The deployed commit is `d2f6fe3d3098a91ce6c7ba21161146e69f5aceb4`, the merge of [PR #262](https://github.com/jdhart81/verge-common/pull/262) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## What changed

- **In the landscape plan's card a member sees the branches that cross each woodlot they recorded, with "Leave it off my land" beside each** (`lib/node-changes.mjs`, invariants ND1 to ND6; command `set_node_change`). Only the member who recorded a woodlot can switch a branch off or back on on it; a steward cannot do it for them.
- **The plan is drawn again by the engine with the change, and the card shows what it costs the whole:** corridor taken out on that woodlot, corridor upstream cut off from the spine because of it, and the landscape's joined share beside the whole plan's. Every member sees those totals; stewards also see which woodlot left how many branches off.
- **A change alters no reviewed layer, corridor check or treatment plan.** It is the owner's stated position on the plan; the card says so. Whether a change should ever reach the reviewed layers is not decided.
- A change whose branch no longer crosses the woodlot (the layers or the boundary moved on) is set aside and named, never a failure of the plan.
- The record holds the woodlot, the branch and the time. No member's id is stored again: the owner is the woodlot's own record.
- Card wording: the woodlot table's column is now "The plan asks", with the share worked from it.

One new stored field, `nodeChanges`, in a co-op's record, counted against the corridor budget. No SQL migration, no environment change. The version stays 0.11.0. An older release would leave stored changes in place and unshown.

## What was measured

The landscape job with one change that applies and one stale change, on 61 real stream lines at Moretown with twelve placed woodlots, in a throwaway container from this release's image on the production server while the live service was running, one run: **5.8 s** (two engine passes). Deadline: 25 s. On that ground, leaving one branch off the placed woodlot that carries most of the plan takes 5.6 ha of corridor out and cuts off 88.8 ha in eleven branches upstream; the joined share goes from 11.1% to 9.4%. Not run: a change together with stored public outlines (estimated at 11 to 12 s from the two measurements).

## What was checked

- CI on PR #262 passed. 964 tests passed locally; typecheck and lint pass.
- `tests/browser-woodland-spine.mjs` on a local self-hosted build: 19 checks pass, three of them new (a member leaves a branch off their own woodlot and sees the cost, with the reviewed layers untouched; a steward sees the cost and which woodlot, is offered no change on it and is refused by the server; putting the branch back removes the record). `tests/browser-context-parcels.mjs`: 7 pass.
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` answered 200.
- **Not checked:** a signed-in page on the production service; a phone for the new buttons beyond the existing 390 px overflow check.

## Known and left

- On and off are the only tools. Narrowing or moving a branch within a woodlot is not built.
- Branches are named by their line's name or id; an owner cannot yet see on the map which line a row means.
- A project still holds 61 of the Moretown valley's 171 stream lines.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `d2f6fe3d3098a91ce6c7ba21161146e69f5aceb4` on `main` |
| Previous production | `ba98a1de5fc5cc41a860cd8c81f1de68cf59368d` on `main` |
| Source archive      | codeload tarball, SHA-256 `c33223666a8783061c054360c99320a313d8166f56db63361f0f788b25cc65e1`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261220-node-d2f6fe3`, `sha256:c762c8da782db772e790a9a7c8f0d924a9be76bde71e06572256fcc1e6b234bb`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `d2f6fe3d3098a91ce6c7ba21161146e69f5aceb4` |
| Stage               | Isolated stage passed before the switch |
| Switch              | New container started at 23:18:55 UTC; healthy at the new commit |
| Backups             | Before: `/backups/2026-12-20T23-12-33-766Z-9NKotZ`. After: `/backups/2026-12-20T23-20-13-779Z-1qgZWU`, restore check passed |
| Rollback            | Stopped copy `vergecommon-pre-node-20261220T231232Z` kept on the server; `/root/v0175-node.sh rollback 20261220T231232Z` |
| Not touched         | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |
