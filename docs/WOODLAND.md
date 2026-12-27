# Woodland (DFM) projects

Off by default. Set `VERGE_WOODLAND_DFM=1` on the server to enable it. With the flag off, woodland commands and analyses return 404, the project type is hidden, the analysis worker is not started, and the MCP tools are not registered.

Map the corridor where the crown trees are never cut, so it can grow back into old growth, and plan every harvest in the woods around it so the corridor stays whole. That corridor is the [old-growth spine](#the-old-growth-spine), and it is the core of a woodland project: every harvest plan is checked against it. Structural connectivity only; not a claim about species movement, genetics, regulatory compliance or old-growth condition. Age is reported, never condition.

Agents with an `mcp:read` token can use `check_woodland_plan` (the corridor check on proposed units) and `analyze_woodland_spine` (one spine analysis); both are read-only and follow the same membership and privacy rules as the website.

Woodland projects build the old-growth spine woodlot by woodlot and keep its retained corridors connected across working woodlots as harvests are planned. The engine is `@viridis/dfm-core` from the open-source [Dendritic Forest Management](https://github.com/jdhart81/hdfm-framework) repository (MIT), described at [dendriticforest.com](https://dendriticforest.com/). It is vendored as `vendor/viridisconservation-dfm-core-0.4.17.tgz`, the `npm pack` of `packages/dfm-core` at 0.4.17 (a test pins its SHA-256); npm has 0.4.0. 0.4.17 adds connected area (below); 0.4.15 adds the landscape plan and the reading of forest blocks and their joins, and gives the same answers as 0.4.0, so results still carry `dfm-connectivity-0.4.0`; it makes the network analysis about ten times faster on real ground. The package is named `@viridisconservation/dfm-core`; it is installed here under `@viridis/dfm-core`, the name this repository imports. 0.4.0 adds the engine's own refusal of crown-tree cuts in a corridor, commitment terms, [what the spine asks of each woodlot](#what-the-spine-asks-of-each-woodlot), lines read from elevation and loop proposals; only the shares analysis is used here so far. For every input without those records its results are the ones 0.3.0 gave, apart from the engine names (`dfm-connectivity-0.4.0`, `dfm-spine-0.4.0`, `dfm-outlook-0.4.0`); `tests/woodland-native.test.mjs` checks every earlier analysis and the corridor check against stored results. 0.3.0 added [native old growth](#native-old-growth-not-plantations): stand origin, native composition and native-only planting.

The public page [/woodland/](https://vergecommon.com/woodland/) explains woodland projects to visitors and says whether they are open on the service; dendriticforest.com links to it.

## Workflow

1. Create a project of type **Woodland (DFM corridors)**.
2. A steward uploads corridor layers as a DFM Landscape Package: core areas (old-growth candidates, riparian cores, reserves), retained habitat, roads, open water, road crossings, plus the minimum corridor width and its source. Another steward reviews them. Only reviewed layers are used.
3. Any member submits a treatment plan: GeoJSON polygons with `dfm_id` and `intensity`. The server runs the corridor check against the current reviewed layers and the co-op's parcel consents.
   - **pass**: the plan is `submitted` and waits for review by a steward other than its author.
   - **fail** or **incomplete**: the plan is stored as `blocked` with the reasons. It cannot be reviewed.
4. A failed plan stays blocked. There is no override vote: the units are drawn again outside the corridor and the plan is submitted again. See [The no-cut corridor](#the-no-cut-corridor).
5. If the layers change after a plan was checked, that plan must be submitted again before review.

Corridor sections count as **committed** only on parcels whose current consent has been reviewed and matches the reviewed boundary. Elsewhere they are **proposed**.

## The no-cut corridor

Inside the corridor the crown trees, the tall trees that make the canopy, are never cut. Light thinning beneath them and light removal of blowdown are allowed. The corridor is left to grow back into old growth, and every harvest in the woods around it is checked so the corridor stays whole. The rules are NC1 to NC5 in `lib/woodland-no-cut.mjs`, tested in `tests/woodland-no-cut.test.mjs`.

- **Blocked means blocked (NC1).** A plan that overlaps retained corridor or a core area without a permitted light treatment, or breaks a link between core areas, is stored as `blocked`. No vote, steward or agent can let it proceed.
- **Old override votes are history (NC2, NC3).** Before this rule a co-op could vote to let a failed plan proceed. Those records are kept. None can be opened or voted on, an open one can only be closed (as `ended`), and a plan is reviewable only when its own check passed.
- **Crown trees stay (NC4).** The engine lets a unit inside the corridor carry a "corridor permitted" light treatment with a reason. VergeCommon accepts that for `light-thinning`, which here means work beneath the canopy and light removal of blowdown, and for care that fells nothing: `invasive-removal`, `restoration-planting` (native species) and the grassland upkeep treatments. `single-tree-selection` takes crown trees and cannot be corridor permitted; a plan that asks for it is refused before the check runs. This is stricter than the engine, never looser.
- **Blowdown.** Fallen trees are part of an old-growth corridor and leaving them is the default. Light removal is a permitted light thinning. Salvage that clears a stand is a harvest and is blocked like any other.
- **Recorded as stated.** The software sees no trees. What a light thinning takes is what the member records and a second steward reviews.
- **What makes it binding (NC5).** This is the co-op's own rule: each owner agrees to it for their stretch, and the plan check enforces it inside VergeCommon. It is not a legal restriction on the land. A conservation easement, a deed covenant or ownership by a land trust is what makes it permanent, and VergeCommon records none of those.

A recreation use the co-op adopts (below) is the one way ground inside the corridor is cleared, and only where every link still holds.

## Bringing a design from dendriticforest.com

A design made on [dendriticforest.com](https://dendriticforest.com/studio/open/) downloads as a DFM Landscape Package and uploads here in **Draw corridor layers**. `tests/dfm-site-handoff.test.mjs` runs packages written by that page through this importer (AT1, HO1 to HO4).

- **Every terrain (AT1).** All link kinds the engine takes are offered and saved, so a package from plateau, coast, delta or lake country imports as one from hill country does.
- **Gaps a species will cross (AT2).** A package's gap-crossing distance comes across with its source: habitat patches, or shores, up to that far apart count as joined, and every result says so. This is how prairie stepping stones and a tidal inlet link. Without the setting nothing changes. There is no field for it on a screen yet; it arrives with an imported package.
- **Same answer (HO2).** The corridor check on the imported layers links the same core pairs as the engine does on the package.
- **Proposed loops (HO3).** Links the engine proposed arrive as `planned` links still marked `proposed`, named `loop-1` and so on. They are a line on a map to walk, not a route, and nothing is committed by importing them.
- **What does not come across (HO4).** Woodlots and their consent are recorded here, per holder, never imported. Treatment units are uploaded as a plan. A water polygon with a hole (a lake with an island) must be redrawn. The import notes name each of these.

### A file handed over by another tool

A field app or design site can open `/woodland/` and hand it a Landscape Package directly, so nobody has to save the file and find it again. `lib/file-arrival.mjs` holds the exchange and `lib/waiting-file.mjs` the wait; `tests/file-arrival.test.mjs` checks both.

- **FA1 to FA5.** The file passes between two windows on the person's device: never in an address, never to a server. It is taken only from the window that opened the page (or from an app showing the page). The page names the file and its sender and asks. What arrives has one shape and a 900 KB limit, and is untrusted.
- **WF1 to WF3.** The editor is behind sign-in, so the file waits in that browser tab alone, for an hour at most. **Map tools** opens for it, and a steward uses or discards it. Using it does what an upload does: it fills the draft, lists what was left out, and still needs submitting and a second steward's review.
- An email sign-in link opens another tab, where the file is not waiting. The page says so.


### Pointing a co-op at its design

The DFM site hosts a design; a co-op refers to it. Under **Profile**, a steward pastes the design's address in **Corridor design** (the `set_design` command). Two kinds of address are accepted and nothing else (DL1 to DL5 in `lib/design-link.mjs`, tested in `tests/design-link.test.mjs`):

- a published design page, `dendriticforest.com/designs/<name>/`, which members see and which also shows on the co-op's public page once the profile has passed moderation;
- a private share link, `dendriticforest.com/s/<token>/`, which only members see. It never appears on the public page, in the directory or in any public answer, and the app does not write the address out as text. Anyone given a share address can open it, and the app says so.

VergeCommon stores the address and nothing of the design. The link opens in a new tab and sends no referrer.

## A proposed loop for the weakest point

"Test the network" shows where one disturbance would part core areas. "Propose a loop for the weakest point", for stewards, asks the engine (dfm-core `placeLoops`) for one link that would fix the worst of them. Rules LO1 to LO3 are in `lib/woodland-spine.mjs`, tested in `tests/woodland-loops.test.mjs`.

- **Verified before it is shown (LO2).** The engine adds the link, runs the network analysis again, and offers it only if a weak point is gone or more core pairs survive any single disturbance.
- **One at a time (LO1).** Each run proposes at most one link and spends at most two re-tests, to stay inside the analysis worker's 25-second deadline. On a large or slow run the answer can still be "the analysis took too long"; nothing is lost by asking again later. A steward draws the link as kind `planned`, another steward reviews the layers, and the next run proposes the next one.
- **A line, not a route.** A proposal is the shortest straight link around the weak stretch. No terrain, land cover or ownership went into it. Walk it and redraw it. Nothing is committed by a proposal.
- **Stewards only (LO3).** A proposal names the woodlots it crosses and whether each has reviewed consent, which other members do not see. No treatment plan applies.
- **Not yet:** the link is not drawn on the map or added to the draft for you; the card gives its two end points to draw between.

## What the spine asks of each woodlot

"See what the spine asks of each woodlot" on the Woodland tab reports, for each woodlot, the ground the mapped corridor and core areas keep standing and its share of the woodlot, and the same for the co-op as a whole, against the method's design band of 20 to 30 percent. The figures are dfm-core's `parcelShares`; the rules are SH1 to SH3 in `lib/woodland-spine.mjs`, tested in `tests/woodland-shares.test.mjs`.

- **A target, not a rule (SH1).** The band comes from the [DFM definition](https://github.com/jdhart81/hdfm-framework/blob/main/docs/DFM_DEFINITION.md) and is named with that source in every result. A woodlot outside it is reported, never refused.
- **Ground, not value (SH2).** A share is hectares kept over hectares mapped. It says nothing of timber volume, access, or what keeping the ground costs or earns, and it is a share of the mapped woodlot, which may hold fields as well as forest. No treatment plan applies.
- **Uneven by design.** A spine follows the streams, so a woodlot on a stream keeps more than one on a hilltop. The table is there so a co-op can decide how members share what the corridor costs and earns.
- **Who sees what (SH3).** Stewards see every woodlot. Any other member sees the co-op total and the woodlots they recorded; another member's woodlot, its share and its consent are not shown.

## Old-growth care

The map says where the corridor runs. Old-growth care says what each owner will do with their stretch, who has confirmed it on the ground, and what makes it last. Each woodlot has one ladder, shown on the Woodland tab under **Old-growth care**:

1. **Owner joined.** The owner's consent is reviewed (as in Corridor progress).
2. **Care agreed.** The woodlot's recorder, or a steward, answers seven questions about the stretch: canopy, how the woods started, invasive plants, large dead wood, blowdown, blocked access, and native seedlings. The answers give one of three paths:
   - **Leave it alone.** A closed native canopy with dead wood and young trees needs time, not work.
   - **Light work beneath the canopy.** Pull scattered invasive plants, protect or plant native seedlings, clear only what blocks a trail or right-of-way.
   - **Restore first, with a forester.** A plantation, open ground or heavy invasive plants.
   Every path keeps the crown trees and leaves dead and fallen wood. Each action names the treatment a plan would record for it (`invasive-removal`, `restoration-planting`, `light-thinning`), so the care and the plan check use the same words.
3. **Forester confirmed.** A forester walks the stretch and confirms the care fits the ground, or asks for changes. A steward who is not the woodlot's recorder records it: the forester's name, the visit date and a source such as a letter or plan. New answers remove a confirmation of the old ones.
4. **Checked on the ground.** A dated check that says whether the crown trees are still standing. It is due again after 5 years.
5. **Protected.** What holds the land: a conservation easement, a deed covenant, ownership by a land trust, or Reserve Forestland enrollment in Vermont's Current Use program, with who holds it and a source. The owner can also state how long it lasts: for good, or a number of years from a start year. The ladder then reads "for good", "until 2056" or "how long it lasts is not recorded"; a protection whose term has ended no longer counts, and the step opens again (OG7). Enrollment programs and contracts usually run for a term, an easement usually for good, and the page does not guess which.

**What it is and is not.**

- The questions are version `draft-1`: a screening aid drafted from D'Amato and Catanzaro, *Restoring Old-Growth Characteristics to New England's and New York's Forests* (2022), and Vermont's Reserve Forestland standards. A forester has not yet reviewed them, and the page says so. They are no substitute for a forester on the ground.
- Everything is recorded as stated. VergeCommon verifies no licence, visit, deed or enrollment, and gives no legal advice. Reserve Forestland has its own eligibility rules; ask the county forester.
- These records change no corridor check, spine analysis or consent. A woodlot without them behaves exactly as before.
- They live on the woodlot record, so only its recorder and stewards see them. When a member deletes their account their woodlots go, with everything recorded on them.

The rules are OG1 to OG7 in `lib/woodland-care.mjs`, tested in `tests/woodland-care.test.mjs`. Commands: `record_woodlot_care`, `confirm_woodlot_care`, `record_woodlot_check`, `set_woodlot_protection`.

## Corridor progress

The Woodland tab opens on corridor progress. The aim is one old-growth corridor that branches along the streams, valleys and ridges and is joined one woodlot at a time; each woodlot is a node that connects when its owner agrees. The view shows five ordered steps with the next one marked:

1. **Map the corridor:** a reviewed layers version exists.
2. **Trace the branches:** the layers hold streams or valley, ridge or saddle links.
3. **Record the woodlots:** at least one woodlot has a reviewed boundary.
4. **Owners join:** at least one woodlot has the owner's current reviewed consent.
5. **The corridor is whole:** every recorded woodlot the mapped corridor touches has joined.

Below the steps a member sees their own woodlots, with what each needs next and whether the mapped corridor touches it. Stewards see every woodlot. Any other member sees four counts for the rest of the co-op and nothing else about a neighbour's woodlot.

Progress is derived for each view from the reviewed layers, the parcels, their latest boundary and their latest consent. Nothing is stored and no analysis runs. "Joined" is the same test the engine uses for a committed woodlot. "Touches" means only that a reviewed boundary meets a retained corridor or core area on the maps; it does not establish species movement, genetics, regulatory compliance or old-growth condition. The rules are CP1 to CP6 in `lib/woodland-progress.mjs`, tested in `tests/woodland-progress.test.mjs`.

## The old-growth spine

The spine is the dendritic network of retained forest along a landscape's streams, valleys and ridges: mapped whole, then committed woodlot by woodlot as holders consent, aging toward old growth while the woods around it are worked. It is optional; a project without spine lines works exactly as before.

1. **Lines.** In **Draw corridor layers**, a steward adds `streams` (lines with a Strahler `stream_order` from 1 to 12) and `connectors` (links that close loops: over a ridge or saddle, or along a shoreline, levee, escarpment, hedgerow or any other line the engine takes; the kind records what the line follows and changes no rule), or imports them in a Landscape Package. Optional settings, each with its source: corridor width by stream order (never narrower for a larger stream, never below the minimum), the link width, the year stand ages were recorded, the old-growth age threshold, milestone years, core temperatures and a warming target.
   - **Fetch public streams (PS1 to PS6).** Instead of drawing the streams, a steward can fetch them for the project's area from the US Geological Survey's National Hydrography Dataset (`lib/public-streams.mjs`). Nothing is fetched until the steward asks. The request carries only a box around the project's area, padded and rounded outward to a hundredth of a degree. Each line keeps the Survey's own Strahler order and is credited; a line without an order is left out, never guessed. Streams a steward drew are kept. Pieces of one stream of the same order are joined where exactly two meet, and each line is simplified to stay within 10 m of the Survey's line; ends and confluences never move (PS7). The lines get 12 KB of the 150 KB layers budget, because the corridors drafted along them weigh about eight times as much once stored. Measured on a 4 km Vermont box: streams of order 3 and larger fit (37 lines, 94 KB of corridors); adding order 2 would need 186 KB. First- and second-order headwaters therefore wait on lighter corridor shapes from the engine or a faster analysis, since the 150 KB limit is the measured bound of the slowest analysis; when the area holds more, the smallest streams are left out first and the screen says which. Fetched streams are a draft like any other: the width source, the spine draft and a second steward's review still apply. United States only.
   - **Read streams from elevation (EL1 to EL7).** Where no stream map covers the land, or to compare, a steward can have the lines read off public elevation (`lib/public-elevation.mjs`). The browser asks the Terrain Tiles bucket on the AWS Open Data registry for the map tiles over the project's padded box, at most 12 of them, each several kilometres across; the address names a zoom level and two tile numbers and nothing else. The engine's `linesFromElevation` reads the grid in the browser, at most 160,000 cells. The stream threshold is the smallest of 10 to 2,560 hectares whose lines fit the 12 KB stream budget; it is chosen to fit, not calibrated, and the note says so. Lines read before are replaced; drawn lines and the Survey's stay. Nothing is saved until the steward submits the layers, and another steward still reviews them. Measured on 19 December 2026 against real tiles: an 8 km box in the Mad River valley, Vermont gave 13 lines at a 320 ha threshold on 27 m cells, and 79% of the length of the Survey's order-5-and-larger streams had one of them within 40 m, while 47% of the read lines' length had a Survey line within 40 m (the rest are smaller tributaries the Survey's budgeted set leaves out, or misplaced). Boxes in the Black Forest and the Flathead valley read in under a second with 16 and 8 lines; nothing was compared there. Stream order counts only the lines read (order 3 at most in the Vermont box, where the Survey's main stem is order 5 or more), so widths drafted from it are narrower than from a stream map unless the steward corrects the orders. No field check has been made anywhere.
2. **Draft.** **Draft spine corridors** runs `deriveSpine` in the browser. The drafted corridors replace earlier ones marked `spine` in **Retained corridors**; other retained features stay, and a corridor keeps the name, stand age and origin and native-species records given to it under the same ID. Record stand ages and how each stand was established on corridors and cores, check the draft against the ground, then submit the layers. They take effect only after another steward reviews them (W1). Spine lines are saved only when the engine can draft them (WS5).
3. **Analyze.** The **Old-growth spine** section runs four read-only analyses on the current reviewed layers, in the server's analysis worker:
   - **Test the network** (`spineNetwork`): which core pairs the spine links, its loops, and where one disturbance up to the stated width would still cut a link (single points of failure, verified or not at nominal width). Robustness is reported only from a completed search, never assumed.
   - **Project the years ahead** (`projectSpine`): at each milestone, links through committed forest and through forest at old-growth age. A woodlot counts from the UTC year its current consent was reviewed; stand ages recorded as of the stand-age year (default: the year the layers were saved) are rolled forward to the current year.
   - **Find climate routes** (`climateRoutes`): for each core, the coolest core it can reach through links that hold, flagged when short of the warming target or unknown.
   - **Find the next woodlots** (`buildOutFrontier`): woodlots without current consent whose spine touches the committed spine, the links each would complete if it alone joined, and its direction. To commit one, record its holder's pooling consent and have another steward review it. Other members see this as **See the committed spine**: the co-op total only (see Privacy).
   Optionally apply a treatment plan to see its effect. Other members apply plans to the network and climate routes only (see Privacy).
4. **Plan the build-out.** A woodlot without consent can carry a **planned join year** (`plan_parcel_join`), set by whoever recorded it or a steward. It is a projection assumption only: it never counts as consent, and only a year after the current one is used.

Analyses are structural. They do not establish species movement, genetic viability, old-growth condition or regulatory compliance, and projections predict no fire, storm or new road.

### Native old growth, not plantations

The spine's aim is old growth of the place's own species. A plantation does not become old growth by standing long enough, and neither does a stand made up mostly of introduced species. Since dfm-core 0.3.0 a woodland project records how each stand was established and what it is made of, and the engine uses that in the old-growth projection and in the corridor check. All of it is optional and recorded as stated, each value with its source; the software does not identify species or survey a stand.

On a retained corridor or core area, under **Origin and native species**:

- **How the stand was established** (`stand_origin`, with `origin_source`): naturally regenerating, planted or seeded, or plantation (one or two species, even-aged, regularly spaced), as defined in FAO's Global Forest Resources Assessment. A plantation is never counted at old-growth age, whatever its recorded age. A planted stand that is not a plantation counts by its recorded age.
- **Never plowed or clear-cut** (`remnant`, with `remnant_source`): a remnant counts at old-growth age in every projection year. A stand cannot be both a remnant and a plantation.
- **Share in native species** (`native_share` from 0 to 1, with `composition_source`).

In the layer settings, under **Native old growth**:

- **Minimum native share** (`nativeShareMin`, with `nativeShareSource`): once set, a stand counts at old-growth age only where it records a share at or above the minimum. A stand without a recorded share never counts.
- **Native-status source for corridor planting** (`nativeStatusSource`, such as a state flora): the native-only planting policy. Once recorded, every restoration planting inside a corridor or core must list its species.

On a treatment unit that is a corridor-permitted `restoration-planting`, **Species planted** lists each species as native or not, with a native-status source. The planting stays permitted only when every species is native and a source is recorded, on the unit or in the layer settings. Otherwise the check treats it like any other unit: it removes the habitat it covers, the check names it and says why, and a plan that breaks a link is blocked. Without the policy setting, a planting that lists no species is checked as it was before 0.3.0; record a native-status source to require a species list for every corridor planting.

**Project the years ahead** then also shows, per milestone, how much committed forest is plantation and how much is below the minimum native share, and the panel says what the reviewed layers record. None of this changes whether a link holds today: origin and composition are read only by the projection, and the species list only by the corridor check. Age and origin are reported; old-growth condition is never claimed.

Layers, settings and units without these records are stored exactly as before and give the same results and checksums.

### Privacy (WS8)

Analyses need active membership, the woodland flag and a same-origin request. Network and climate results hold only reviewed-layer data, which every member already sees. Stewards see every woodlot in outlook and next-woodlot results. Any other member:

- gets an outlook projected with planned join years only for woodlots they recorded (someone else's planned year is an assumption on a record they cannot see, and a changed count would reveal it), naming only their woodlots, plus counts;
- gets the build-out as the co-op total (share of the spine committed, woodlot count, links held), without per-woodlot rows: a woodlot's place on that list, and the links it would complete, would show where neighbours have or have not consented;
- sees messages naming another member's woodlot reworded as "another woodlot"; core, line and unit names, which every member sees in the reviewed layers, are left alone;
- cannot apply a treatment plan to the outlook or build-out (403). Those results depend on woodlot consents, so a member could otherwise draw a unit anywhere and read, from the change in committed area, whether the land under it is committed. Network and climate results never use consents and take any plan.

Every member does see the co-op-level progress: the share of the spine committed and which links between core areas are held through committed forest. Where a link has a single route, that shows the woodlots along it have consented; this is the intended shared measure of the spine, and finer detail stays with stewards. No parcel geometry is ever part of a result. Planned join years live on the parcel record, which only its recorder and stewards see.

### Analysis worker (WS7)

The engine's network, projection, climate and build-out functions, and on a watershed the corridor check itself, take seconds and block the thread they run on. The self-hosted gateway therefore registers a worker-thread runner (`self-hosted/woodland-analysis.mjs`) when `VERGE_WOODLAND_DFM=1`, and all engine work on the server runs there: spine analyses, plan previews (browser and MCP), and the check on a submitted plan. For a submission the server first applies the command with the check deferred, so every refusal (name, period, units, plan limit, membership, archived co-op) is answered at no engine cost; then it checks the command's exact input in the worker and applies the command with that result, which is used only if its input checksum equals the input the command builds. A mismatch (the co-op changed in between) is refused with 409, never checked on the request thread.

- One job at a time, two queued at most: a full queue answers 503 at once.
- One job per account at a time: a second concurrent request from the same account answers 429.
- A deadline of `VERGE_WOODLAND_ANALYSIS_TIMEOUT_MS` (default 25,000 ms; clamped to 5,000–25,000) from the moment a request is queued, so every answer arrives before the gateway's 30-second proxy limit. A job that reaches its deadline answers 504 and its worker is replaced; a worker that cannot start answers 503.
- Analysis results are cached in memory by exact input (32 entries), then reduced for each viewer.
- Each account may run 12 analyses and 30 plan previews per 10 minutes, shared between the browser and MCP agents, and at most 60 worker jobs per 10 minutes whatever asked for them (plan submissions included). Agent commands share the browser's command budget (40 a minute, 400 an hour).

`vinext dev` runs engine work inline; a production build without the runner refuses it (503).

## Recreation along the corridor

By default the corridor is natural and ages toward old growth. A co-op can adopt a shared recreation use on a mapped stretch of it: a walking trail, a bike trail, disc golf or another use. Nothing changes for a project that adopts none (RC1). The rules are RC1 to RC9 in `lib/woodland-recreation.mjs`.

1. **Propose.** Any member draws the route on the corridor map, or uploads it as GeoJSON, in **Uses and facts along the corridor**: lines for trails, each with the width of ground cleared of trees (0 when only a tread is worn under standing trees), and polygons for cleared ground such as fairways. They name it, choose its kind and say whether it is meant for members or the public.
2. **The corridor comes first.** The cleared ground is removed from retained habitat and the corridor check runs on what is left, against the current reviewed layers, the co-op's consents and every use already adopted. If any link between core areas is lost or pinched below the minimum width, or the check is incomplete, the use is stored as blocked. There is no override vote for recreation: route it again. In practice a clearing down the middle of a corridor splits it into two strips that are each too narrow, and a clearing across a corridor cuts it; a trail along the corridor's edge, or a tread under standing trees, keeps it whole.
3. **Each holder agrees.** The use needs the recorded agreement of whoever recorded each woodlot it crosses, with an attestation that they may agree. Pooling consent is not agreement to people on the land. One refusal ends the proposal. A route that crosses no recorded woodlot with a reviewed boundary cannot be proposed.
4. **The co-op votes.** Once every holder has agreed, a steward opens a vote. The electorate is frozen to active members, the quorum is two thirds, and the use is adopted only with approval from a majority of the electorate. If the reviewed layers changed since the use was checked, it must be proposed again.
5. **An adopted use counts everywhere.** Its cleared ground is excluded from habitat in every later harvest-plan check and spine analysis, so it never counts as committed forest or toward old-growth age. A plan checked with adopted uses records the cleared ground it was checked with, and **Download check inputs** carries it in the package's `water` layer, marked `excluded: "recreation-clearing"`, so the stored result still reproduces.
6. **It can always end.** A steward, or the holder of any woodlot the use crosses, ends an adopted use, and the stretch is natural corridor again. Withdrawing a woodlot, or deleting the account that recorded it, ends the uses that cross it. A proposer can withdraw a proposal.

**Privacy.** Every member sees the whole route and the corridor result, because they vote on it. Which woodlots it crosses is shown to stewards and, for their own woodlots, to the members who recorded them; everyone else sees how many holders must agree and how many have. No parcel geometry is part of a use. When a member deletes their account, a use nobody else agreed to or voted on goes with them; one others acted on stays, without its description.

**What it does not establish.** A recorded use is the co-op's decision and the holders' agreement. It is not a right of way or an easement, does not open land to the public, and says nothing about liability, insurance, accessibility, trail safety, wetlands or any permit. The cleared width is as recorded; nobody measures it. The check is the same structural one as for harvests: it does not show that wildlife tolerates a trail.

**Limits.** 20 uses in progress or adopted per project, 20 features and 20 KB per use, lines of up to 500 points, cleared widths up to 30 m. **The corridor map.** **Show the corridor map** in this section draws every proposed or in-effect use and fact in orange over the reviewed corridor layers and the viewer's own woodlots. A member draws a trail line or an area on it (click for each point, drag a point to move it, finish the shape) and proposes or records the drawing; a route can still be uploaded as GeoJSON or downloaded. The map loads only when opened. It does not yet highlight the links a blocked proposal would break; the card lists them. Agents cannot propose, agree to or vote on a use, or record a fact.

`tests/woodland-recreation.test.mjs` covers RC1 to RC9 on the watershed co-op.

## Rights-of-way and blowdown

A corridor is shaped by three kinds of record: **treatments** a member plans (above), **uses** the co-op decides on (recreation) and **facts** it has to live with. Facts are CF1 to CF6 in `lib/woodland-recreation.mjs`, and they share the same section of the Woodland tab.

- **Recorded, not decided (CF1).** A steward records a right-of-way that exists on the land (a power line, a road or access easement) or a blowdown that has happened, with its source: a deed, a utility map, a field visit. It takes effect only after another steward reviews it. Nobody votes on a fact, and no holder is asked to agree to it.
- **Never blocked (CF2).** A right-of-way is checked against the corridor so the co-op sees which links it breaks or pinches, and it is recorded either way, because the map must show the ground as it is. Where a line breaks a link, a new loop such as a saddle or ridge link gives those core areas another route. On the test watershed a 20 m clearing straight across the main corridor breaks no link, because a saddle link already goes around it; the same clearing down the corridor's middle breaks four.
- **Cleared ground stops counting (CF3).** A reviewed right-of-way's cleared ground, at the width kept clear, is excluded from habitat in every later plan check and spine analysis, exactly like an adopted use.
- **Blowdown stays corridor (CF4).** Fallen trees are part of an old-growth corridor, and leaving them is the default. Recording a blowdown changes no check and no projection. Light removal inside the corridor is a permitted light thinning; salvage that clears a stand is a harvest and is blocked there (NC4). A stand-replacing blowdown does reset the stand's age, which the software cannot map for the co-op: every spine analysis carries a warning until a steward saves layers whose stand ages were recorded in or after the year of the blowdown. Gaps under a standing canopy do not warn.
- **Ending (CF5).** A steward ends a fact when it no longer holds, such as a line removed or an easement released. A woodlot leaving the co-op does not end a fact.
- **Privacy and limits (CF6).** As for a use: every member sees the fact, its source and what it does to the corridor; which woodlots it crosses is shown to stewards and their holders. Facts share the 20-record limit per project. A project with no reviewed fact and no adopted use is unchanged.

## Edge bands: agroforestry beside the corridor

The corridor itself is native forest evolving toward old growth, and it is never farmed. Where a field meets it, the woodlot's holder can plant an **edge band** of native tree crops, in the tradition of J. Russell Smith's *Tree Crops: A Permanent Agriculture* (1929): trees as the crop on ground that should not be plowed. The rules are AG1 to AG7 in `lib/woodland-recreation.mjs`.

| Kind | What it is |
| --- | --- |
| Tree-crop edge | Nut and fruit trees along the corridor's field side |
| Alley cropping | Tree rows with crops or hay between |
| Silvopasture | Trees with managed grazing, fenced out of the corridor |
| Windbreak or hedgerow | A linear planting from field edges toward the corridor |
| Planted riparian buffer | A planted buffer on a field's stream side |

- **Beside the corridor, never in it (AG1).** A band is drawn as one or more areas and may not overlap retained forest or a core area; the corridor check measures the overlap and the proposal is refused if there is any. No forest is converted to make a band.
- **A buffer, never corridor (AG2).** A band changes no check and no projection. It counts toward neither the corridor's minimum width, committed forest nor old-growth age.
- **Native tree crops only (AG3).** Every species is recorded native, with the source of that status. A band that lists an introduced species is refused. The software does not identify species or check a flora.
- **The holder decides (AG4).** A band lies only on woodlots its proposer recorded. A steward reviews the map and the species; there is no co-op vote, because no shared corridor ground changes.
- **It can grow into corridor (AG5).** When a band has matured and its holder consents, a steward adds the stand to the retained layers through the ordinary layers review, recording it as planted. It then counts by its recorded age; a one- or two-species plantation never counts as old growth. This is the path from field, to tree-crop edge, to native forest.
- **Ending (AG6).** The holder or a steward removes a band. Withdrawing its woodlot, or deleting its holder's account, removes it.
- **Privacy (AG7).** A band is on one holder's land. Its map, name and species are shown to stewards and its holder; other members see that a band exists, its kind and its area.

**Forest farming** (understorey crops under the standing native canopy) is inside the forest, so it is not a band: it is a kind of use, proposed with nothing cleared, agreed by the crossed holders and voted on by the co-op.

A band records what a holder says they planted. It is not a planting plan, a grazing plan or advice on what will grow. `tests/woodland-edge-bands.test.mjs` covers AG1 to AG4, AG6 and AG7.

A recorded right-of-way is the co-op's note of what is on the ground. It does not establish that an easement exists, who holds it or what it allows. `tests/woodland-corridor-facts.test.mjs` covers CF1 to CF6.

## What the check establishes

Structural connectivity at a minimum width: whether core areas stay linked by retained habitat after road surfaces, open water and the proposed units are removed. It does not establish species movement, genetic viability, regulatory compliance or old-growth condition. Calling a stand `old-growth-verified` requires an evidence reference; otherwise it is reported as a candidate.

## Exchanging packages and reproducing results (WS12)

The corridor check's input is the Landscape Package's canonical form: every package layer is present (`boundary` is empty, because co-op parcels stand in for it), spine layers only when they hold features, and treatment units rounded as stored. Checks stored from v0.10.0 on say so (`check.inputForm: "landscape-package-1.0"`). For those, a steward's **Download check inputs** on a plan gives the exact package the plan was checked against, so the open-source engine reproduces its result and input checksum (`checkConnectivity(fromLandscapePackage(pkg))`) while the co-op's woodlot consents are unchanged. Earlier checks used an input without the empty `boundary` layer, so they are not offered; submit such a plan again to check it in the new form.

The contract runs both ways. dfm-core's own tests read a package downloaded from a VergeCommon plan (written by `scripts/dfm-contract-fixture.mjs`) and must reproduce its stored result and checksum, so a change in the engine cannot silently break plans stored here.

Packages from the DFM mapping workspace or other tools import into the editor: non-UUID IDs become UUIDs and the original ID becomes the feature's name when it has none; spine lines keep their link to the corridors drafted from them; the planning `boundary` layer is not kept. An upload lists anything it leaves out, so nothing is dropped silently: the planning boundary, woodlots and treatment units (which have their own places here), and any layer, setting or feature property VergeCommon does not use yet, such as a newer DFM tool's stepping stones or exits. Stand origin, remnant status, native share, the native settings and a planting's species list are kept. With those, the check here can differ from the tool that wrote the package. `tests/woodland-interop.test.mjs` checks a package exported by the workspace: the same status, lost links and responsible units by name, and areas within 0.01% (records are stored at 1e-7 degrees, about 1 cm).

## Erasure and rollback

When a member deletes their account, their treatment plans go with them, because each describes work on their land. A plan another member acted on (a steward reviewed it, or members voted on its override) keeps only a pseudonymous structural record of that decision (status, review and vote), without its name, units, review note or mapped result. Such a record is inert (E1): it cannot be reviewed, voted on, put to an override or applied in an analysis, and an override vote still open on it is closed as withdrawn. Layer versions are shared co-op maps and stay, without the author's notes; an override reason goes with the steward who wrote it. Writers older than v0.10.0 do not apply these rules: `self-hosted/rollback-check.mjs` refuses a rollback once woodland records or planned join years exist.

## Limits

- Layers: 200 KB per version after rounding (about 8,000 corners), 400 features per layer, 5 versions with geometry per project and 600 KB of layer geometry in all (older superseded versions keep their record but drop their geometry; the reviewed version always keeps its own). Drafted spine corridors and spine lines may have up to 1,000 vertices; drawn features keep the 200-vertex limit. The DFM watershed on dendriticforest.com (2.8 × 2.6 km, 14 lines, 4 cores) uses about 79 KB. The request that saves layers may be up to 900 KB; every other command stays under 100 KB. The limit is set by analysis time on the production server, not storage; it was 150 KB (and 450 KB in all) until 20 December 2026, when engine 0.4.3 made room (next point). Measured there on 17 November 2026, with engine 0.3.0 (2 shared CPUs, the nine-woodlot test watershed), the slowest analysis (the years ahead) took 13 s at 79 KB, 17 s at 142 KB and 28 s at 264 KB, against the worker's 25 s deadline. The same runs on a 2.1 GHz development machine took 4 s, 6 s and 10 s, so a faster server would allow larger layers.
- **Stream lines for the plan (PL1 to PL6, `lib/plan-lines.mjs`).** A project's reviewed layers hold the lines its corridor checks run on, and they must stay few enough for the checks to finish (61 lines on the Mad River at Moretown: stream order 3 and up, where the plan is 11.1% of the landscape). The 20 to 30 percent is reached only with the small branches (246 lines there, 18.6%). So a steward may fetch the Survey's stream lines of every order around the project's lines and store them for the landscape plan alone: one press fetches, a second stores. What is stored for a line is its stream order and its coordinates. Limits: 600 lines, 400 points a line, 200 KB; a set that will not fit is refused whole. **Widths are never guessed:** the plan uses the reviewed widths, and for a stream order the reviewed widths do not reach down to, the steward states a width and its source when storing, or the lines are refused. With plan lines stored the landscape plan is drawn on them, on any reviewed stream line that did not come from the Survey, and on the reviewed links, and its card says so; an owner may leave a plan line off their own woodlot. **Nothing else reads them:** every corridor check, treatment plan and other analysis runs on the reviewed layers exactly as before. Public parcel outlines are asked of the engine for areas only (`areaOnly`, dfm-core 0.4.5), so the list of public parcels no longer shows how many branches cross each.
- **Shares drafted from the corridor each member carries (EA1 to EA6, `lib/corridor-shares.mjs`).** A member whose woodlot holds the corridor carries an ecological asset for the whole co-op. When a steward proposes an allocation charter (Governance), "Draft shares from the corridor each member carries" works out each active member's share of the member pool from the engine's shares analysis: hectares of reviewed retained corridor and core area on the woodlots that member recorded, counting only woodlots with a current reviewed consent. Shares are whole basis points that total exactly 100%. Woodlots without consent, and woodlots recorded by someone who is not an active member, are listed and counted as nothing. The basis is not timber, value, what the landscape plan asks, or a branch an owner has left off: protection does not depend on that position, so the share does not. **It is a draft.** It fills the charter form with the figures and writes the basis into the proposal's text; a steward may change anything; nothing is adopted until the members vote as for any charter. Programme income then follows the existing records (holding, settlement, allocation, payment). The software moves no money, certifies no credit and does not say a woodlot is eligible for any programme. A steward's shares rows now name the member who recorded each woodlot by member id so this can be worked out; other members' rows are unchanged.
- **An owner's changes to their own node (ND1 to ND6, `lib/node-changes.mjs`).** In the landscape plan's card, a member sees the branches whose corridor crosses each woodlot they recorded, with "Leave it off my land" beside each. Only the member who recorded a woodlot can switch a branch off or back on on it; a steward cannot do it for them. The plan is then drawn again by the engine with that change, and the card shows what it costs the whole: corridor taken out on that woodlot, corridor upstream that is cut off from the spine because of it, and the landscape's joined share beside the whole plan's. Every member sees those totals; stewards also see which woodlot left how many branches off. **A change is the owner's stated position on the plan and nothing more: it alters no reviewed layer, no corridor check and no treatment plan,** which stay as stewards reviewed them, and the card says so. This was decided by the owner on 20 December 2026: a change never lifts protection; what an owner gets for carrying the corridor is a share of the co-op's programme income (next paragraph). The record holds the woodlot, the branch and the time (the owner is the woodlot's own record). A change whose branch no longer crosses the woodlot, because the layers or the boundary moved on, is set aside and named rather than failing the plan. At most 200 changes a project. On and off are the only tools so far: narrowing or moving a branch within a woodlot is not built.
- **Public parcel outlines kept with a landscape (CX1 to CX8, `lib/context-parcels.mjs`).** The landscape's plan crosses land whose owners have not joined. So that a co-op can see what the plan asks of every parcel, a steward may fetch the public parcel map's outlines for the area around a project's reviewed lines and store them with the project. **This is the one place VergeCommon holds anything about land whose owner has not joined** (the owner's decision of 20 December 2026), and it holds only this: for each parcel a ring of coordinates, numbered by its place in the list; around them the source's name and credit, the box asked about and the date. No owner name, address, value, tax id or service row number is requested or stored, no member's id is stored with the record, and the server rebuilds every ring from numbers alone. Limits: 2,000 outlines and 450 KB a project, each ring thinned to 120 corners at most and rounded to about a metre; an answer that will not fit is refused whole. One record a project; a steward can fetch again or remove it at any time, and it counts against the co-op's corridor budget. The outlines are context: they never carry consent and never enter a corridor check, a treatment plan, the shares or any analysis but the landscape plan, which reports them apart from the woodlots (how many the plan crosses, how much of the plan they carry, and for stewards the sixty it asks most of, by number). An outline that a member's reviewed woodlot covers is counted as that woodlot, never twice. Members of the co-op see the outlines on the woodland map; they are in no public profile, invitation or agent tool. Vermont's parcel map is the only source so far. An older release would leave a stored record in place and unshown; it would not count it against the budget. `tests/browser-context-parcels.mjs` checks the screens in a browser with the parcel map answered locally.
- **Public parcel lines as a starting outline (PP1 to PP7, `lib/public-parcels.mjs`).** The landscape's plan comes first and each owner's land is a node in it, so an owner should find their boundary already on the map and only confirm or correct it. Wherever a member draws their own land (the try page, the quick start, an invitation, a parcel's boundary editor), "Show public parcel lines" asks the public parcel map for the outlines in a box about 2 km across around the middle of the map, draws them, and lets the member tap inside their own. That outline becomes their draft, with corners thinned only as far as the 200-corner rule needs, and the screen says it is a tax-map line and not a survey. Vermont's parcel map is the only source so far; elsewhere the member is told and nothing is asked. Only outlines are requested (no owner names, addresses, values or tax ids), nothing fetched is stored or sent to VergeCommon, and a public line never replaces corners a member placed. Nothing about a neighbour's parcel is kept: a parcel exists in a co-op only once its owner saves it. `tests/browser-parcel-lines.mjs` checks the screen in a browser with both outside services answered locally.
- **The landscape plan (LA1 to LA5, `lib/woodland-spine.mjs`).** "See the plan for the whole landscape" runs the engine's `landscapePlan` on the reviewed lines: a corridor on every line at the reviewed widths, its share of the landscape against the method's 20 to 30 percent, and what that plan asks of each mapped woodlot (corridor on it, share of the woodlot, its part of the plan, branches crossing it). It is what the lines could carry, not what is kept today (that is the shares analysis). The share is a landscape number, measured inside the rectangle around the lines until a project records its landscape's outline; the result says so. A woodlot reaches the engine as an outline and an id only. A member who is not a steward sees the landscape's numbers and the woodlots they recorded. The corridor outlines are not stored with the result. This is the first step of the landscape-first design (the plan first, each owner's node second): public parcel lines, an owner confirming a boundary and an owner's changes to their own land are described in the paragraphs above this one.
- **A real valley, measured 19 and 20 December 2026.** The first real ground put through a project was 7 km of the Mad River valley at Moretown, Vermont, from the Survey's streams. It showed two limits. The 12 KB stream allowance kept 31 lines, all of stream order 5 (140 smaller streams left out), and for the whole valley 3 lines of order 6: a trunk with no branches. And on that trunk, with six placed test cores, the network test took 115.7 s on the production server against the 25 s deadline. Engine 0.4.1 to 0.4.3 fixed the second without changing any answer (the result hash of every job is the same as 0.4.0 gave), and drafted corridors are stored with lighter outlines (LT1 to LT3 in `lib/woodland-editor.mjs`). Measured on the production server on 20 December with engine 0.4.3, in a container beside the live service, one run each, on 61 lines (stream order 3 and up) with stand ages and twelve placed woodlots, 166 KB in all: corridor check 9.2 s, network test 6.3 s (14.9 s with 0.4.2), the years ahead 8.0 s, climate routes 6.5 s, next woodlot 8.9 s, loop proposal 13.4 s (28.5 s with 0.4.2). On the trunk alone (31 lines, 89 KB) the slowest was the loop proposal at 11.8 s. That made room to fix the first limit: the stream allowance is now 24 KB and the layers limit 200 KB, so the Moretown project loads its trunk and two levels of branches. **What bounds it now:** on 93 lines (order 2 and up, 238 KB) the corridor check took 6.3 CPU seconds on a development machine, where the 61-line check took 2.3 and ran 9.2 s on the server, so it is estimated at about 25 s there; that size was not run on the server, and 200 KB was chosen to stay clear of it. Not measured: a valley with real cores, woodlots and ages (all placed here), or any of this through the live worker. The timing inputs and scripts are in hdfm-framework, `packages/dfm-core/bench/`.
- Plans: 50 treatment units and 40 KB each; 40 plans per project.
- Engine work runs in the analysis worker (WS7). For woodlot-scale layers the corridor check takes well under a second. On the watershed above, the check on drafted spine corridors takes about 2–6 seconds and each spine analysis 1–6 seconds, so plan previews and submissions there take seconds too. Analyze one watershed at a time; a landscape whose check cannot finish within the deadline cannot take plans until it is split.

## Draw our corridor: a first drawing without mapping tools

A steward of a co-op with no corridor map sees **Draw our corridor** first (`lib/corridor-start.mjs`, CG1 to CG9; `components/corridor-guide.tsx`). The map tools below it are folded.

1. **Which woods.** Members' woods in the project with an outline, except land whose owner said no. At least two.
2. **What kind.** Temperate forest uses the [DFM standard width](https://github.com/jdhart81/hdfm-framework/blob/main/docs/CORRIDOR_WIDTHS.md), 115 m for links, as the floor; the engine draws them 130 m wide. Anything else needs a width and who set it.
3. **The drawing.** The heart of each woods is a circle at its most inland point, at most a quarter of the woods, entered as a candidate to grow old. The fewest, shortest straight links join them all. The engine drafts the corridors and checks them.
4. **Roads and water.** The drawing knows neither. It can be sent only when the steward says nothing crosses it. Otherwise it opens in the map tools.

Sending it is the usual save: another steward reviews it, now with a picture. Nobody is committed. Hearts are circles, not copies of outlines, because every member receives the corridor and an owner may have chosen not to show their land.

It is a starting point, not a design. The links follow no stream, ridge or existing forest, and nothing here looks at who owns the land between. It is offered again only while the last map came from here, so it never replaces a map made another way.

## Drawing layers and treatment units

The Woodland tab is loaded only when the server exposes `features.woodland`.
Stewards can draw corridor layers in **Draw corridor layers**; members can draw
polygons in **Draw treatment plan** after another steward reviews the layers.
The layer editor starts with the current reviewed version, or the latest
submitted version if there is no reviewed version. Saving always creates a new
submitted version through the existing `save_woodland_layers` command.

Choose a layer, create a feature, name it, and add coordinates or enable drawing
by clicking on the optional map. Polygon rings close automatically; roads use
LineStrings and crossings use Points. Select a feature and vertex to update or
remove coordinates, drag its numbered map vertices, delete the feature, or use
undo/redo. Map fit includes reviewed parcel boundaries visible to the viewer. In plan mode
corridor layers and parcels are read-only. Each layer has a text label and its
own line pattern, and crossings use a ring symbol.

New and imported draft features have stable UUID `dfm_id` values. Core classes
are candidates, riparian cores or reserves; the editor does not offer verified
old growth. Crossings default to assumed passage. Treatment intensity can be
free text; corridor permission requires one of the engine's `LIGHT_INTENSITIES`
and a reason. Since dfm-core 0.2.0 that list also holds the upkeep that fire- and
grazing-dependent woodland needs: prescribed burn, prescribed grazing,
late-season mowing and brush management. Since dfm-core 0.3.0 a corridor-permitted
restoration planting can list the species it plants, and stays permitted only with
native species (see Native old growth). Invalid geometry and missing properties are listed with the
feature name/ID and prevent submission. Validation shares the boundary editor's
WGS84, self-crossing, closure and 200-corner rules, with 2–200 vertices for roads
and one coordinate for crossings. Polygon holes and antimeridian drawings are
outside this editor's scope.

**Preview corridor check** runs `@viridis/dfm-core` locally, loaded on demand,
using reviewed woodland layers and treatment units without parcel inputs. It
reports pass/fail/incomplete, reasons, warnings and responsible unit names/IDs;
lost functional corridor geometry appears in red with a dashed outline. Status,
lost links, pinch points and reasons match the server for the same layers and
units. Consent areas and the full input checksum are computed by the co-op on
submit. Private parcel boundaries are never projected to other members: reference
boundaries and downloaded packages include only parcels visible to the viewer
under the existing owner-or-steward rule.

**Preview with co-op inputs** calls the read-only `POST /api/woodland-preview`
endpoint. It requires active membership, the Woodland flag and a same-origin
request, enforces the existing treatment/body limits, and runs
`previewTreatmentCheck` on full server state. It returns check statistics and a
checksum, with no geometry, private parcel records, state changes or audit entry.
The server preview checksum is shown alongside the stored plan checksum for
comparison. **Check and submit plan** still calls `submit_treatment_plan` and
checks all inputs again on the server; failed or incomplete plans are blocked.
Changes to reviewed layers or consents before submission can change the checksum
and result. MCP projections and command semantics are unchanged.

Landscape Package and GeoJSON plan uploads remain alternatives to drawing: they
open editable drafts using the same validity and size gates. **Download
Landscape Package** exports the current draft with `toLandscapePackage`,
including authorized parcel references and parameters; an export may contain an incomplete
draft, so check its problems before sharing or importing it elsewhere.

**Download Land Package** (on a draft) and **Download as Land Package** (on a
checked plan, for stewards) write the same content as a
[Land Package](https://viridisconservation.com/ecosystem/land-package), the open
file format the other Viridis tools read. The conversion runs in the browser with
the vendored open-source converter (`lib/land-package.mjs`, from
[viridisconservation/land-package](https://github.com/viridisconservation/land-package));
nothing is sent to a server. The file converts back to a Landscape Package with
the same content (the written file sorts its keys, so key order can differ). It
declares its own privacy: a package with woodlot parcels is marked as
personal data, with consent `covered` only when every parcel is covered, so a
reader must treat it as not shareable. Because VergeCommon's Landscape Packages
record no data sources, each layer carries the source `unrecorded` and a warning.
Keep the file within the co-op, as with any parcel record.

The draft meter displays compact UTF-8 JSON bytes against 90,000 for layers or
40,000 for treatment units, plus the complete request envelope against the strict
100,000-byte ceiling. It also shows 400 features per corridor layer and 50 units
per plan. Oversized drafts stay editable but cannot be sent.

No map or tile request occurs until **Load background map** is explicitly
selected. The consent notice explains the area disclosure to OpenFreeMap.
Coordinate editing and private file download work without a basemap. No
geocoding is performed. Drafts and undo history live only in component state;
reload/navigation can discard unsaved work. Download a private draft to retain
it. Production configuration and the default-off flag are unchanged.

## Editor verification

`tests/woodland-editor.test.mjs` covers M1–M9: typed geometry, shared boundary
validation, UUID/default/property rules, exact byte/count limits, input cleaning,
consent shape, byte-identical persisted fixture results, gated dynamic loading,
state-only drafts, and keyboard control/legend structure. Existing
`tests/woodland.test.mjs` retains authoritative checks and independent review.

`tests/browser-woodland.mjs` uses three synthetic accounts on a disposable local
self-hosted instance. It covers drawing and coordinate controls, keyboard-only
crossing entry, map clicks/dragging, invalid-save prevention, independent steward
review, a parcel-free failed named-unit preview, the geometry-free full-state
server preview and blocked plan with the identical server checksum, file export/import, over-limit prevention, opted-in basemap requests,
flag-off client projection and bundle separation, 390px overflow and browser
errors. `tests/woodland-native.test.mjs` covers native old growth (NO1–NO5): a plantation
past the age threshold is not counted at old-growth age, a remnant counts in every
year, a corridor planting with an introduced species is blocked, and layers
without the new records give the results dfm-core 0.2.0 gave.
`tests/woodland-preview.test.mjs` covers membership/flag checks, plan
limits, non-mutation, privacy, structural local/server equality, and server
preview/stored checksum equality with private reviewed consents. Outputs: `outputs/woodland-editor-review/`.

## Re-routing around land that said no

The clearance is half the widest corridor the settings can draw, plus 5 m: the minimum with the engine's 10% margin, the link width, and every width by stream order. Before 25 December 2026 it counted only the minimum and the link width, so a detour could leave a strip of corridor on land that said no.

Built 7 December 2026 (`lib/corridor-reroute.mjs`, tests RR1 to RR6 in `tests/corridor-reroute.test.mjs`).

When a landowner declines a consent proposed for their land, or revokes their own consent, a steward editing the corridor layers gets a button, "Re-route around land that said no".

- Land counts as having said no only by its landowner's own act. Land with no consent yet is left alone: silence is not a no. Only reviewed outlines are used, and withdrawn land is not.
- Every stream and link line is cut back so it stays clear of that land by half the widest corridor width in the settings plus 5 m. A line that passed through gets a detour, a `planned` link named "Detour (draft)", that starts and ends on the original line and goes the shorter way around. Pieces of land that said no and lie close together are treated as one.
- A line that only ends in that land is cut back and the gap is reported. A line wholly on it is removed.
- The spine corridors are drafted again in the same step, so no drafted corridor is left lying across the land. If they cannot be drafted (a missing width source, for example), the old drafted corridors are removed and the reason is shown.
- It is a draft. Nothing is saved until the steward saves a new version, which a second steward reviews as always. Land a detour crosses needs its own owner's consent.
- A detour is geometry around an outline. It does not know where woods, roads, houses or wet ground are. Structural connectivity only.

A reviewed map that bends around a place shows that the corridor avoids it, never who owns it.

Not done: choosing a detour from terrain or land cover (the engine has no router yet); offering more than one way around; re-routing treatment plans.

## Forest blocks and where they join

A corridor is worth what it joins. A steward can fetch two public maps around a project's lines (Vermont so far): the State's habitat blocks (forest of any age unbroken by roads, development or farmland) and its road centre lines. They are stored with the project, cut to the box they were asked for, as outlines and lines only (`lib/forest-layers.mjs`, rules FL1 to FL7; commands `save_forest_layers` and `remove_forest_layers`).

The `joins` analysis ("See where the forest blocks join") reads them with the engine (`coreJoins` and `crossingPlaces` of dfm-core, rules JN1 to JN4): how many groups the stream lines already make of the blocks, the few joins that would make them one network with the roads each crosses, how much of the plan's corridor lies inside a block and how much between, and the places two blocks come within 150 m of each other, with the stream passages among them. It is read on the plan's stream lines when a project has them, otherwise on the reviewed lines.

The stored blocks and roads are drawn on the project's background map under the co-op's own layers, and once the reading has been run its joins (rings) and places (dots) are drawn there too.

It changes nothing in the project, feeds no corridor check, share or other analysis, and every member sees the same result. A block is forest of any age: this does not show where old growth is. Each join or place is a point on a map to go and look at.

## How a woodlot off the plan ties in

All conservation is good conservation, and it is worth more joined. The `tiein` analysis ("See how woodlots off the plan tie in") reads every mapped woodlot against the plan's corridors with the engine (`nodeTieIn` of dfm-core; `lib/node-tie.mjs`, rules TI1 to TI5). A woodlot the corridors already reach needs nothing. Every other woodlot gets a tie: the shortest straight link from its outline to a stream of the plan, or to a nearer woodlot that is already tied, so woodlots are stepping stones for one another. Where one exists it also gets a second way out in another direction. A woodlot more than 1.5 km from everything tied is reported as out of reach.

Where the project has stored public roads, a link that crosses fewer roads is chosen first and every link says how many it crosses; without them the result says roads were not read. A steward sees every woodlot; a member sees the totals and the woodlots they recorded. The links are drawn on the background map. Nothing is proposed into the project: a link is a straight line on a map for a person to walk, and nothing is claimed for how any species moves.

## Putting a proposed link into the plan

The readings propose; a co-op decides. After a steward runs the joins or tie-in reading, the links it returned are listed in "Draw corridor layers" under "Links the readings propose". "Add to the draft" puts that link in the draft as a link of kind "planned" (`lib/offered-links.mjs`, rules OF1 to OF4). Nothing is saved or committed by adding: the steward walks it, redraws it where the ground allows, saves the layers, and another steward reviews them, as for any link. Members are offered no links.


## Second ways round the network

A stream network is a tree: each line is the only way out for what lies upstream of it, so one break cuts a headwater off. The `backups` analysis ("Find second ways round the network") is the engine's own reading (`loopDesign` of dfm-core; `lib/loop-links.mjs`, rules LL1 to LL4) on the plan's lines. It proposes straight links between branches, the ones that remove most cut-off corridor per hectare of link first, and stops at 25% of the landscape, the middle of the 20 to 30 percent band. A plan already at or over 25% is asked once more with the top of the band, 30%, as the stop: a plan in the band still needs second ways. The card says how many lines are a single way out before and after, the corridor one break would cut off, and lists the links. Where public roads are stored, a link that crosses none is chosen first and each link says what it crosses.

Every member sees the same result; it names no woodlot. The links are drawn dashed on the background map. A steward is offered the first 12 under "Links the readings propose" and can add any to the draft. Nothing is proposed into the project by the reading. The widths behind the share are the project's parameters, which stay test values until a reviewer signs them.

## How much of the kept ground works as one piece

A co-op that keeps 100 ha in one block and one that keeps 100 ha in twenty scattered pieces keep the same area and not the same thing. "See how much of the kept ground works as one piece" (`lib/connected-area.mjs`, rules CN1 to CN6) gives the equivalent connected area of the reviewed core areas, first alone and then with the retained corridors: the size of one unbroken patch that would be as well joined. The difference is what the corridors do.

- It is the engine's own measure (`connectedArea` of dfm-core 0.4.17; Saura and Pascual-Hortal 2007, Saura and others 2011). Ground that touches or overlaps is first made one piece, so no hectare is counted twice. Pieces that do not touch are linked by the gap between them, out to 3 km; pairs farther apart are left unlinked and counted.
- Every member sees the same result. It is drawn from the reviewed layers, names no woodlot and changes nothing in the project.
- Structure only: it does not show that any plant or animal moves between pieces, kept is not the same as old, and nothing in it shows that a corridor is protected in law.

## The reserve record

One reading says how much kept ground works as one piece today. A record of readings says what has held. Once a year a steward can record the project's reading (`lib/reserve-record.mjs`, rules RR1 to RR7; `components/woodland-reserve-record.tsx`):

- The server takes the reading from the reviewed layers with the engine's `connectedArea`. No number comes from the person who records it.
- One reading a calendar year, and it stands: there is no command that changes, replaces or removes one, so a good year cannot be picked after the fact.
- **What has held** is the lower of this year's reading and last year's. A loss counts at once; a gain counts only when it is still there at the next year's reading; cutting and regrowing earns nothing. A first reading has not yet held a year. A missed year starts the run again.
- Every member sees the record. It holds no woodlot, owner, member or note.
- A steward can download the record as one file (`vergecommon-reserve-record/1`): the readings, where the record stands and the rule, with a SHA-256 of its own contents so a reader can tell if it was altered. It holds no woodlot, member or map line, and the checksum does not show who made it.
- It is a record, not a certificate. It is what a co-op can show a funder or a reviewer; it certifies nothing and promises no payment, and it shows the shape of kept ground only.

## Ground a member will keep

A member can mark a patch inside their own woodlot as the ground they mean to leave to grow old ("Ground you will keep"; `set_kept_ground`; `lib/kept-ground.mjs`, rules KG1 to KG5). Only the member who recorded the woodlot can mark, redraw or remove it; a steward cannot for them. The patch is one outline without holes that lies inside the woodlot's reviewed boundary. One a woodlot.

It is a statement of intent. It protects nothing by itself and changes no reviewed layer, corridor check, treatment plan or share. It does one thing: in the tie-in reading that patch, not the whole woodlot, is the ground tied to the plan, and the row says so (TI6). It is seen by its member and by stewards, and it is removed when the woodlot is withdrawn or the member's account is erased.
