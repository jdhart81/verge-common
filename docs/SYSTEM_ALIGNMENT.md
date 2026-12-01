# How VergeCommon maps to the research

VergeCommon is the public end of one research programme: **bring key forest corridors back to old growth, in the branching (dendritic) pattern the land already has, by leaving their trees uncut.** This page traces each idea from the research to the engine to what a co-op sees, and lists where they do not yet match.

Three layers:

| Layer | What it is | Where |
| --- | --- | --- |
| Research | Hierarchical Dendritic Forest Management (HDFM): the manuscript and the experimental Python toolkit | [hdfm-framework](https://github.com/jdhart81/hdfm-framework), `HDFM_FINAL_With_Figures.docx`, `docs/RESEARCH_STATUS.md` |
| Engine | Dendritic Forest Management (DFM): `dfm-core`, the tested geometry engine | `packages/dfm-core` (vendored here at 0.3.0) |
| Product | VergeCommon woodland projects and shared project pages | this repository |

## The four sales points, and what backs each one

| Point | Research | Engine | VergeCommon | Honest limit |
| --- | --- | --- | --- | --- |
| **1. Trees in the corridor are not cut** | Corridors are retained forest, set apart from the units that are harvested | A unit that overlaps retained habitat or a core fails the check | [The no-cut corridor](WOODLAND.md#the-no-cut-corridor): blocked with no override; no corridor permission to fell trees (NC1 to NC4) | The co-op's own rule, enforced in the software. Not a legal restriction until an easement, covenant or land trust holds it (NC5) |
| **2. The corridor branches like a river** | Dendritic networks: tree-shaped, following the landscape, with a small budget of loops for resilience | `deriveSpine` drafts corridors from streams by order, plus ridge, valley and saddle links; `spineNetwork` reports loops and single points of failure | Draw or import stream and link lines, draft the spine, test the network | The spine follows mapped lines a steward reviews. The manuscript's entropy-optimal claim is not used anywhere in the product (see Gaps) |
| **3. It grows back into old growth** | Century-scale planning; old growth of the place's own species | `projectSpine`: links through forest at a recorded old-growth age; plantations and stands below a native share never count | "Project the years ahead"; origin and native-share records; native-only planting | Age and origin are reported as recorded. Old-growth condition is never claimed without field evidence |
| **4. Built one owner at a time, across property lines** | Multi-owner coordination named as a barrier to corridors | `buildOutFrontier`: the next parcels whose consent completes a link | Parcel-by-parcel consent, two-person review, corridor progress, private records | Consent is recorded in the co-op, and an owner can withdraw it |

Every result is **structural connectivity only**: not a claim about species movement, genetics, regulatory compliance or old-growth condition.

## Terms, one to one

| Research (HDFM) | Engine (DFM) | VergeCommon wording |
| --- | --- | --- |
| Patch | Core area (`old-growth-candidate`, `old-growth-verified`, `riparian-core`, `reserve`) | Core area |
| Corridor | Retained habitat | No-cut corridor |
| Dendritic network | Old-growth spine | The old-growth corridor, or spine |
| Corridor width `w` (m) | `minWidthM`, `spineWidthByOrderM`, each with a source | Minimum corridor width and its source |
| Loop budget | Loops and single points of failure (`spineNetwork`) | "Test the network" |
| Edge failure | One disk-shaped disturbance cutting a link | "Where one disturbance would break a link" |
| Harvest unit | Treatment unit | Treatment plan unit |
| Hierarchy (stream order sets branch size) | Width by Strahler order, never narrower downstream | Corridor width by stream order |

## Gaps between the layers

These are open, in order of how much they matter to a buyer.

1. **Binding protection.** The research assumes the corridor stays. The product can only block plans inside its own records. A link to a real easement or land-trust agreement per woodlot is not recorded yet.
2. **Monitoring.** The manuscript proposes GPS geofencing and satellite monitoring to watch the corridor. Neither is built. Today nothing checks that an approved plan was the one carried out on the ground.
3. **Widths.** The manuscript calibrates 150 m (small mammals) to 300 m (wide-ranging carnivores). The engine takes whatever width the co-op records with its source and does not compare it with those figures.
4. **Entropy optimisation.** The manuscript's claim that minimum spanning trees are entropy-optimal has a published [erratum](https://github.com/jdhart81/hdfm-framework/blob/main/docs/HDFM_MANUSCRIPT_ERRATUM.md) and is not peer reviewed. The product does not use it and no sales material should cite it.
5. **Genetics.** Reconnecting old-growth genetics is the aim. Whether genes flow along a spine is an open field question with a proposed test that has not started.
6. **Light treatments.** The engine permits single-tree selection and light thinning inside a corridor when recorded as permitted. VergeCommon is stricter and refuses them (NC4). The engine's own documentation still describes them as permitted.
7. **Wording of "cut".** Engine results call a break in the network a "cut" ("one cut splits linked cores"). On client pages that can read as logging. Prefer "break" or "disturbance" in anything a client reads.

## Rule for new work

A feature belongs in VergeCommon when it makes one of the four points above more true or easier to see. Anything that weakens point 1 needs the owner's decision first.
