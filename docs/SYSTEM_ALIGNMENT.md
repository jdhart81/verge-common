# How VergeCommon maps to the research

VergeCommon is the public end of one research programme: **build connected old-growth nodes across any landscape, by bringing key corridors back to old growth in the branching (dendritic) pattern the land already has and never cutting their crown trees.** This page traces each idea from the research to the engine to what a co-op sees, and lists where they do not yet match.

The governing definition of the method is [What Dendritic Forest Management is](https://github.com/jdhart81/hdfm-framework/blob/main/docs/DFM_DEFINITION.md). Where this page and that one differ, that one is right and this page needs fixing.

Three layers:

| Layer | What it is | Where |
| --- | --- | --- |
| Research | Hierarchical Dendritic Forest Management (HDFM): the manuscript and the experimental Python toolkit | [hdfm-framework](https://github.com/jdhart81/hdfm-framework), `HDFM_FINAL_With_Figures.docx`, `docs/RESEARCH_STATUS.md` |
| Engine | Dendritic Forest Management (DFM): `dfm-core`, the tested geometry engine | `packages/dfm-core` (vendored here at 0.4.0) |
| Product | VergeCommon woodland projects and shared project pages | this repository |

## The five sales points, and what backs each one

| Point | Research | Engine | VergeCommon | Honest limit |
| --- | --- | --- | --- | --- |
| **1. Crown trees in the corridor are never cut** | Corridors are retained forest, set apart from the units that are harvested; light treatments are allowed in them | A unit that overlaps retained habitat or a core fails the check unless it is a permitted light treatment | [The no-cut corridor](WOODLAND.md#the-no-cut-corridor): blocked with no override; light thinning beneath the canopy and light blowdown removal allowed; no corridor permission for single-tree selection (NC1 to NC4) | The co-op's own rule, enforced in the software. Not a legal restriction until an easement, covenant or land trust holds it (NC5) |
| **2. The corridor branches like a river** | Dendritic networks: tree-shaped, following the landscape, with a small budget of loops for resilience | `deriveSpine` drafts corridors from streams by order, plus ridge, valley and saddle links; `spineNetwork` reports loops and single points of failure | Draw or import stream and link lines, draft the spine, test the network | The spine follows mapped lines a steward reviews. The manuscript's entropy-optimal claim is not used anywhere in the product (see Gaps) |
| **3. It grows back into old growth** | Century-scale planning; old growth of the place's own species | `projectSpine`: links through forest at a recorded old-growth age; plantations and stands below a native share never count | "Project the years ahead"; origin and native-share records; native-only planting | Age and origin are reported as recorded. Old-growth condition is never claimed without field evidence |
| **4. Built one owner at a time, across property lines** | Multi-owner coordination named as a barrier to corridors | `buildOutFrontier`: the next parcels whose consent completes a link | Parcel-by-parcel consent, two-person review, corridor progress, private records | Consent is recorded in the co-op, and an owner can withdraw it |
| **5. Any landscape** | Corridor networks over varying terrain | No rule reads a biome: links follow ridges, swales, escarpments, shorelines, hedgerows; never-plowed prairie and savanna count as old growth | The same woodland project works in forest, farm and prairie country | Sample widths and gap distances must come from the place, with a source |

Every result is **structural connectivity only**: not a claim about species movement, genetics, regulatory compliance or old-growth condition.

## What the definition adds, and where VergeCommon stands

| In the definition | In VergeCommon today |
| --- | --- |
| The dendritic pattern is the design philosophy; streams are one of six sources of a branch | The corridor is drafted from streams by order. The engine also accepts ridge, valley, saddle, hedgerow and other links. No route is suggested |
| A tree-shaped backbone does not divide the land around it; each loop encloses one piece ([*Trees Cannot Cut*](https://doi.org/10.5281/zenodo.21708530), a preprint) | "Test the network" reports loops and weak points. The pieces of land a layout encloses are not counted |
| 20 to 30 percent of the forest in no-cut backbone | Reported per woodlot and for the co-op as the share of mapped woodlot ground kept standing, against the band ([shares](WOODLAND.md#what-the-spine-asks-of-each-woodlot)). It is a share of mapped ground, which may hold fields, not of forest |
| Never routed through buildings, yards, road surfaces or open water; avoid ground near homes and prime farmland | Roads and open water are removed by the engine. Buildings, yards and farmland are not inputs |
| An owner's "no" re-routes the backbone | Consent is recorded parcel by parcel and progress is shown. Nothing is re-routed; a steward redraws by hand |
| Hedges, alley crops and trail corridors carry the connection near settlement | Hedge and windbreak projects exist. They are not yet joined to a woodland project's network |

## One ladder per woodlot

The product ties the points together as a ladder each woodlot climbs: **mapped → owner joined → care agreed → forester confirmed → checked on the ground → protected for good.** The first two come from the corridor map and consent; the rest from [Old-growth care](WOODLAND.md#old-growth-care).

## Terms, one to one

| Research (HDFM) | Engine (DFM) | VergeCommon wording |
| --- | --- | --- |
| Patch | Core area (`old-growth-candidate`, `old-growth-verified`, `riparian-core`, `reserve`) | Core area |
| Corridor | Retained habitat | Old-growth corridor (crown trees never cut) |
| Dendritic network | Old-growth spine | The old-growth corridor, or spine |
| Corridor width `w` (m) | `minWidthM`, `spineWidthByOrderM`, each with a source | Minimum corridor width and its source |
| Loop budget | Loops and single points of failure (`spineNetwork`) | "Test the network" |
| Edge failure | One disk-shaped disturbance cutting a link | "Where one disturbance would break a link" |
| Harvest unit | Treatment unit | Treatment plan unit |
| Hierarchy (stream order sets branch size) | Width by Strahler order, never narrower downstream | Corridor width by stream order |

## Gaps between the layers

These are open, in order of how much they matter to a buyer.

1. **Binding protection.** The research assumes the corridor stays. Each woodlot can now record what protects it (easement, covenant, land trust, Reserve Forestland), as the owner states it. The product verifies none of it. Since 19 December 2026 the record can also say how long the protection lasts (for good, or a term of years), and a protection whose term has run out no longer counts as protected. On dendriticforest.com the engine calls a stretch "committed" only with an instrument and a term; here "committed" still means reviewed consent. The two words are not yet reconciled: doing so renames a term the engine itself uses in two senses, and is the owner's call.
2. **Monitoring.** The manuscript proposes GPS geofencing and satellite monitoring to watch the corridor. Neither is built. A dated field check per woodlot and a recorded forester confirmation stand in for them ([Old-growth care](WOODLAND.md#old-growth-care)); both are recorded as stated.
3. **The care questions are a draft.** The decision tree behind "care agreed" has not been reviewed by a forester.
4. **Widths.** The manuscript calibrates 150 m (small mammals) to 300 m (wide-ranging carnivores). The engine takes whatever width the co-op records with its source and does not compare it with those figures.
5. **Entropy optimisation.** The manuscript's claim that minimum spanning trees are entropy-optimal has a published [erratum](https://github.com/jdhart81/hdfm-framework/blob/main/docs/HDFM_MANUSCRIPT_ERRATUM.md) and is not peer reviewed. The product does not use it and no sales material should cite it.
6. **Genetics.** Reconnecting old-growth genetics is the aim. Whether genes flow along a spine is an open field question with a proposed test that has not started.
7. **Crown trees.** dfm-core 0.4.0, vendored here, refuses single-tree selection inside a corridor itself, as VergeCommon's own rule does (NC4); both now hold. The engine has no way to record which trees a thinning takes, so "beneath the canopy" is a recorded statement, not a measurement.
8. **Suggested routes.** The definition routes the backbone where habitat value is highest and cost to people is lowest. dfm-core 0.4.0 can read stream, ridge and saddle lines off an elevation grid and can propose loops for weak points, each re-tested before it is offered. Stewards can ask for [one proposed loop at a time](WOODLAND.md#a-proposed-loop-for-the-weakest-point); lines from elevation are not offered in VergeCommon yet. Neither weighs habitat value or cost. The research has a least-cost prototype on synthetic data only.
9. **Scale.** The engine has been run on one town at a time. Across several towns the connection test and the weak-point search do not yet finish with every stream included.
10. **Wording of "cut".** Engine results call a break in the network a "cut" ("one cut splits linked cores"). On client pages that can read as logging. Prefer "break" or "disturbance" in anything a client reads.

## Rule for new work

A feature belongs in VergeCommon when it makes one of the five points above more true or easier to see. Anything that weakens point 1 needs the owner's decision first.
