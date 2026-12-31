# The living valley

A co-op with no reviewed valley plan gets a first one, free, as soon as it names a town that can be drawn. Nobody has to ask for it. Its members then build it: they find their land, pick the part they are open to adding, say yes to showing it, and mark what they know about their ground. What they make together is a page the co-op can take to its town.

| Part | What it does | Rules |
| --- | --- | --- |
| The maker | Asks public maps for a watershed, its streams, lakes and heights, and has dfm-core draw the path | `lib/valley-maker.mjs`, `self-hosted/valley-maker.mjs`, LM1 to LM7 |
| The drawing | Runs one drawing at a time in a worker and keeps the result | `self-hosted/valley-drawing.mjs`, VD1 to VD4 |
| Drawing ahead | Finds co-ops that name a town and has their valleys drawn, within about a minute of the co-op being made | `lib/valley-towns.mjs`, TW1 to TW3; `self-hosted/valley-ahead.mjs`, AV1 to AV4 |
| The record | Where a co-op's valley is, what owners marked, and whether the town page is open | `lib/living-valley.mjs`, LV1 to LV6 |
| Showing a part | An owner's separate yes | `lib/open-part.mjs`, OP7 |
| The page | The same valley page as for a reviewed plan ([PICK_YOUR_PART.md](PICK_YOUR_PART.md)), marked "First drawing" | `components/valley-page.tsx`, `valley-start.tsx` |
| The town page | `/valley/town/?coop=<id>`: the map, the counts, and what a full plan adds | `components/valley-town.tsx` |
| What is around | Roads, woods, conserved land, plants and animals, kept beside the drawing | [THREE_LAYERS.md](THREE_LAYERS.md) |

## What it keeps to

- **It never passes for a reviewed plan.** A plan file says it is reviewed, with a day, or that it is living, and never both (VP3). A reviewed design a steward sets always goes first.
- **The engine draws, nobody chooses.** Each corridor is dfm-core's own, on a stream line of the Survey, at the published standard widths (LM2). There are no second ways round, road breaks or habitat joins in it. Those belong to a reviewed plan.
- **Public questions only.** The public maps are asked about a place rounded to about a kilometer. No co-op, person or outline is sent (LM1).
- **The town, never the land.** A valley follows from the town a co-op wrote in its own region, with its state. Where a member's land lies is never used, because a public co-op's valley would then tell strangers where it is (TW2). A steward can choose another place.
- **Private until a yes.** A part is seen by its owner and the stewards. Its shape is drawn for others only after its owner says yes, and only from three such neighbors on (OP7). Where a mark lies is never shown to other members or the town (LV3).
- **Picks last.** A plan's version is a fingerprint of the path, so drawing the same valley again puts nobody's pick on hold (LM7).
- **The town page is the co-op's to open and close** (LV5). It names no owner and no land.

## Limits

- The lower 48 states (LM5). The widths were set for temperate forest. In country that is not forest, by the EPA's ecoregion map, the drawing is marked open country and says that they are only a place to begin (LM8). The Flathead's open valley floor is drawn as forest too, though the widths were not set for farmland. The draft town plan is made for forest country only. Property lines are read in the places listed in `lib/public-parcels.mjs`.
- A watershed over 60,000 hectares (85,000 in the Flathead) gives way to the smaller one inside it. Three of the 256 Vermont towns, all beside a very large lake, are still too large, and the page says to pick another.
- The public maps can take from half a minute to several minutes to answer, and some evenings they hardly answer at all. They are asked in small squares, every square that came is kept for three days (`self-hosted/kept-answers.mjs`, KA1 to KA3), and the server tries again by itself, so a valley may take hours on a bad day but is never given up.
- A steward opens the town page. There is no vote on it.
- A path around a "no" is not drawn on the living model. Stewards see the marks, and a reviewed plan is where the way round is worked out.

Try one on your own machine: `node self-hosted/valley-maker.mjs -72.59 44.52 plan.json`.

## Checked against a reviewed plan

On 28 December 2026 the maker drew a Vermont watershed with no hand steps and was compared with the plan reviewed two days earlier: 98.4% of the reviewed path is in the drawing, and 0.3 of the drawing's 9,618 hectares lies more than 20 m from it. Both come from the same engine, streams and widths, so this shows that the hand steps can be left out. It does not show that either is right on the ground.

The draft plan for the town that goes with it: [TOWN_PLAN.md](TOWN_PLAN.md).
