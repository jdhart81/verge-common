# Release: the plan for the whole landscape — 20 December 2026

**Deployed 20 December 2026 at 14:51:23 UTC**, on the owner's standing instruction ("merge and deploy as needed keep building per spec") and his direction for this work ("we are designing for the optimized old-growth corridor system over the landscape; the homeowner should be able to tweak their node but the whole map should already have the context"). The deployed commit is `72aa8d2ee34776716c096a738a88e6e5d6a2659c`, the merge of [PR #256](https://github.com/jdhart81/verge-common/pull/256) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

Until now a woodland project was built woodlot by woodlot and the corridor system was whatever the mapped woodlots added up to. The design is the other way round: the landscape's corridor plan comes first, and each owner's woodlot is a node in it. This release is the first step: a project can see the plan its reviewed lines would carry and what that plan asks of each woodlot.

## What changed

- **Engine 0.4.4** ([hdfm-framework PR #100](https://github.com/jdhart81/hdfm-framework/pull/100)), vendored as `vendor/viridisconservation-dfm-core-0.4.4.tgz` (SHA-256 `3bc5b369ee7606fb9641b46e4148ff17f76cbb5e686872d7a3e860d58c3d51f8`, pinned by test WS1). It adds `landscapePlan` (`dfm-landscape-0.1.0`); every existing analysis gives the same answer.
- **A new spine analysis, `landscape`** ("See the plan for the whole landscape"; invariants LA1 to LA5 in `lib/woodland-spine.mjs`, tests in `tests/woodland-landscape.test.mjs`): a corridor on every reviewed line at the reviewed widths, its share of the landscape against the method's 20 to 30 percent, the number of branches and outlets, and for each mapped woodlot the corridor on it, the share of the woodlot, its part of the plan and the branches crossing it.
- A woodlot reaches the engine as an outline and an id only. A member who is not a steward sees the landscape's numbers and the woodlots they recorded. No treatment plan applies; one is refused. The corridor outlines are not stored with the result.
- The MCP `woodland_analysis` tool accepts `landscape`.

No stored field, no SQL migration, no environment change. The version stays 0.11.0. Projects already saved are unaffected.

## What it does not do yet

- The share is measured inside the rectangle around the lines, because a project does not record its landscape's outline. The result says so.
- It reads the lines a project holds. On 7 km of the Mad River valley at Moretown that is 61 lines (stream order 3 and up), and the plan on them is 11.1% of the rectangle around them. The same ground with all 171 of the Survey's stream lines measured 20.25% in the engine's own run. A project cannot hold all 171 yet.
- Public parcel lines as context, an owner confirming a boundary, and an owner switching a branch off on their own land are not built. The engine can already work out what such a change removes and cuts off upstream; this screen does not offer it.

## What was measured

The landscape job on 61 real stream lines at Moretown with twelve placed woodlots (`packages/dfm-core/bench/mad-river-moretown-61-lines-full.json` in hdfm-framework), in a throwaway container from this release's image on the production server while the live service was running, one run: **3.3 s** (1.1 s on a development machine). Deadline: 25 s. The result's hash was the same in both places.

## What was checked

- CI on PR #256 passed. 941 tests passed locally; typecheck and lint pass.
- `tests/browser-woodland-spine.mjs` on a local self-hosted build: 16 checks pass, including a steward's landscape card with nine woodlots and a member's with only their own two.
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/` and `/network/` answered 200.
- **Not checked:** a signed-in page on the production service; the landscape job through the production worker itself; a project with real cores, woodlots or owners (the woodlots in the timing input are placed).

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `72aa8d2ee34776716c096a738a88e6e5d6a2659c` on `main` |
| Previous production | `7c0b4eb32a72703f7430412fd6afab2ad0926ab4` on `main` |
| Source archive      | codeload tarball, SHA-256 `c62b7a14db9dba1ca6531679529f11a30f1768919e8205e7dea74487a6ba3a67`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261220-land-72aa8d2`, `sha256:09acbccc817a1b70784fc5c8c60e9ad355eb75cc5f48b2640cd78dc2dad74c31`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `72aa8d2ee34776716c096a738a88e6e5d6a2659c` |
| Stage               | Isolated stage passed before the switch |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (mounts and networks identical). `VERGE_WOODLAND_DFM` carried over unchanged |
| Switch              | New container started at 14:51:23 UTC; healthy at the new commit |
| Backups             | Before: `/backups/2026-12-20T14-45-27-065Z-UGxGFA`. After: `/backups/2026-12-20T14-52-38-201Z-9nLB3r`, restore check passed (database integrity ok, 13 workspaces) |
| Rollback            | Stopped copy `vergecommon-pre-land-20261220T144525Z` kept on the server; `/root/v0172-land.sh rollback 20261220T144525Z` |
| Not touched         | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |
