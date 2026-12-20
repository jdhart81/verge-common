# Release: public parcel outlines kept with a landscape — 20 December 2026

**Deployed 20 December 2026 at 20:16:14 UTC.** The deployed commit is `ba98a1de5fc5cc41a860cd8c81f1de68cf59368d`, the merge of [PR #260](https://github.com/jdhart81/verge-common/pull/260) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## The decision this release rests on

Until this release VergeCommon held nothing about land whose owner had not joined. On 20 December 2026 the owner was asked: "May I store public parcel outlines (shape and a number, no owner details) for land whose owners have not joined, so a landscape can show the plan across every parcel?" He answered "yes". This release does that and no more. Deployment followed his standing instruction ("merge and deploy as needed keep building per spec").

## What changed

- **A steward can fetch and store the public parcel outlines around a woodland project's reviewed lines** (`lib/context-parcels.mjs`, invariants CX1 to CX8; commands `save_context_parcels` and `remove_context_parcels`; screen `components/woodland-context-parcels.tsx`).
- **What is stored, and only this:** for each parcel a ring of coordinates, numbered by its place in the list; the source's name and credit, the box asked about, and the date. No owner name, address, value, tax id or service row number is requested or stored. No member's id is stored with the record. The server rebuilds every ring from numbers alone.
- **Limits:** 2,000 outlines and 450 KB a project; each ring at most 120 corners, rounded to about a metre; an answer that will not fit is refused whole. One record a project, replaced on a new fetch, removable by a steward at any time, counted against the co-op's corridor budget.
- **The landscape plan reports them apart from the woodlots:** how many public parcels the plan crosses, how much of the plan they carry, and for stewards the sixty it asks most of, by number. An outline that a member's reviewed woodlot covers is counted as that woodlot, never twice. No other analysis, check or plan reads them, and they never carry consent.
- **Who sees them:** members of the co-op, on the woodland map and as totals. They are in no public profile, invitation or agent tool.
- **Source:** Vermont's public parcel map only. The steward's own browser asks it, only on a press, with a box around the project's lines rounded outward to a hundredth of a degree.
- **Privacy page:** a paragraph says what is held about a non-member's parcel and how to have an outline removed. The page's "Updated" date was not changed; that is the owner's to set.
- **Also:** after a member chooses a public parcel line as their own outline, the boundary map now fits to it (noted as left in the previous receipt).

One new stored field, `contextParcels`, in a co-op's record. No SQL migration, no environment change. The version stays 0.11.0. An older release would leave a stored record in place, unshown and uncounted against the budget; it would publish nothing, so the rollback check was not changed.

## What was measured

On the real parcel map's answer for 7 km of the Mad River valley at Moretown (1,198 parcels, fetched for the measurement and deleted after; not committed): 1,313 outlines, stored in 289 KB. The landscape job on 61 real stream lines with all 1,313, in a throwaway container from this release's image on the production server while the live service was running, one run each: **8.9 s** with no woodlot mapped, 7.2 s with two placed woodlots (2.5 s on a development machine). Deadline: 25 s. On that ground the plan on the project's 61 lines crosses 333 public parcels, which carry 608 ha of it.

## What was checked

- CI on PR #260 passed. 957 tests passed locally; typecheck and lint pass.
- `tests/browser-context-parcels.mjs` on a local self-hosted build, on the synthetic watershed set down in Vermont's parcel-map area with the parcel map answered locally: 7 checks pass (nothing asked before the press; one request with the rounded box and only the row number; 11 outlines stored as shapes with the answer's owner fields dropped; the plan's public rows apart from the woodlot's; a member sees totals, no rows, no buttons, and is refused removal; a steward removes them). `tests/browser-parcel-lines.mjs`: 6 pass. `tests/browser-woodland-spine.mjs`: 16 pass.
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` answered 200; the privacy page carries the new paragraph.
- **Not checked:** a signed-in page on the production service, so no co-op on production has fetched or stored outlines yet; the fetch from a browser against the live parcel map for this screen (the same service and query shape answered the member's "Show public parcel lines" on production earlier the same day); parcel data outside Moretown.

## Known and left

- The public rows are numbered, and the map draws the outlines without numbers, so a steward cannot yet find "No. 656" on the map.
- An owner's change to their own land (switching a branch off) is still not built.
- A project holds 61 of that valley's 171 stream lines, so the plan there is 11.1% of the landscape, below the 20 to 30 percent.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `ba98a1de5fc5cc41a860cd8c81f1de68cf59368d` on `main` |
| Previous production | `290162fe04750d7dbc65baa35d532bd41a94c336` on `main` |
| Source archive      | codeload tarball, SHA-256 `a447eaf5f5d337dc5c9aa5af617aca963924c1e0e01d292b09c95f657f6da95f`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261220-context-ba98a1d`, `sha256:93ef62aabbb8471728dfc3e5648d13ff7ba528f4bacdca643f7dc46cb7370487`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `ba98a1de5fc5cc41a860cd8c81f1de68cf59368d` |
| Stage               | Isolated stage passed before the switch |
| Switch              | New container started at 20:16:14 UTC; healthy at the new commit |
| Backups             | Before: `/backups/2026-12-20T20-08-33-567Z-UpwxPE`. After: `/backups/2026-12-20T20-17-32-969Z-mnpyQW`, restore check passed |
| Rollback            | Stopped copy `vergecommon-pre-context-20261220T200832Z` kept on the server; `/root/v0174-context.sh rollback 20261220T200832Z` |
| Not touched         | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |
