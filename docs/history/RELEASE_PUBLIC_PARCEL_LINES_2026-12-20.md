# Release: public parcel lines as a starting outline — 20 December 2026

**Deployed 20 December 2026 at 17:32:10 UTC**, on the owner's standing instruction ("merge and deploy as needed keep building per spec") and his direction for this work ("when they join they can confirm their parcel boundaries; the system should be built on the landscape DFM functions"). The deployed commit is `290162fe04750d7dbc65baa35d532bd41a94c336`, the merge of [PR #258](https://github.com/jdhart81/verge-common/pull/258) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

The landscape's plan comes first and each owner's land is a node in it. An owner who joins should find their boundary already on the map and confirm or correct it, not draw it from nothing.

## What changed

- **"Show public parcel lines"** on the boundary map (`lib/public-parcels.mjs`, invariants PP1 to PP7; `components/boundary-map.tsx`), wherever a member draws their own land: the try page, the quick start, an invitation, and a parcel's boundary editor. It draws the public parcel outlines around the middle of the map; a tap inside one makes it the member's draft outline.
- **One source so far: Vermont's public parcel map** (Vermont Center for Geographic Information, hosted by Esri). Elsewhere the member is told so and nothing is asked.
- **What is asked and kept.** One request, only from a press of the button: a box about 2 km across, rounded outward to a hundredth of a degree. Only outlines and the service's row number are requested; owner names, addresses, values and tax ids are not. Nothing fetched is stored or sent to VergeCommon. A parcel exists in a co-op only once its owner saves it, as before.
- **What a chosen outline becomes.** The outer ring, thinned only as far as the 200-corner rule needs (the screen says by how much), offered only while the draft has no corners, and labelled a tax-map line, not a survey.
- **Page policy:** one new `connect-src` entry, `https://services1.arcgis.com/BkFxaEFNwHqX3tAw/` (that organisation's folder, not the whole shared host). The policy remains report-only on the hosted service.
- **Privacy page:** a paragraph says who is contacted and what they receive. The page's "Updated" date was not changed; that is the owner's to set.

No stored field, no SQL migration, no environment change. The version stays 0.11.0.

## What was checked

- CI on PR #258 passed. 949 tests passed locally; typecheck and lint pass.
- `tests/browser-parcel-lines.mjs` on a local self-hosted build, with the map style and the parcel map answered locally: 6 checks pass (nothing asked before the press; refused outside Vermont with no request; one request with the rounded box and only the row number; a tap makes a four-corner draft; not offered over placed corners; no other outside address contacted). `tests/browser-woodland-spine.mjs`: 16 checks pass.
- **On the production site, in a real browser,** after the switch: on `/try/`, with the map moved to Moretown, Vermont, the button drew 59 outlines from the live parcel map, and a tap inside one made a 15-corner draft that the editor reported as ready. No page errors. Nothing was saved.
- The live parcel service's answer for that box: 59 outlines, 58 usable as drafts; one (several thousand corners) is refused in words.
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` answered 200; the policy header names the new address.
- **Not checked:** a signed-in page on the production service; a phone; Firefox or Safari; parcel data outside one box at Moretown.

## Known and left

- After an outline is chosen the map does not move to fit it; "Fit boundary" does. To be changed in the next release.
- A neighbour's parcel is never stored, so the landscape plan cannot yet say what it asks of land whose owner has not joined. That needs a decision about storing public outlines (see `DFM_LANDSCAPE_SYSTEM.md`, open question 2).

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `290162fe04750d7dbc65baa35d532bd41a94c336` on `main` |
| Previous production | `72aa8d2ee34776716c096a738a88e6e5d6a2659c` on `main` |
| Source archive      | codeload tarball, SHA-256 `f7d12af1cd2076df480e4e28695710d1cecba2b314ea7871e1716c62b19b1210`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261220-parcel-290162f`, `sha256:e986b5919c58765f9a0c643c3da54724ff53f9a8df1df1628a920c6565603947`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `290162fe04750d7dbc65baa35d532bd41a94c336` |
| Stage               | Isolated stage passed before the switch |
| Switch              | New container started at 17:32:10 UTC; healthy at the new commit |
| Backups             | Before: `/backups/2026-12-20T17-26-16-559Z-D7RQ0F`. After: `/backups/2026-12-20T17-33-29-588Z-wjcmFM`, restore check passed |
| Rollback            | Stopped copy `vergecommon-pre-parcel-20261220T172615Z` kept on the server; `/root/v0173-parcel.sh rollback 20261220T172615Z` |
| Not touched         | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |
