# Field designs

A member with a field can ask for an agroforestry layout: tree rows on the contour, a hedge around the field, or both. The layouts come from [Contour Alley Designer](https://github.com/viridisconservation/contour-alley-designer), the open design engine. This page describes how VergeCommon talks to it. **Status: the server side is built and tested, and off by default. No screen uses it yet and no design or site service is deployed.**

## How it fits together

The designer is Python, so it runs as a separate **design service** (one container; see the designer's `docs/DESIGN_SERVICE.md`). VergeCommon's server is its only caller.

1. The server builds a site bundle from the member's field: an elevation grid, climate normals, wind and soil. `siteBundle` moves the grid into a local frame and keeps the real position here. The design service never learns where the field is.
2. As the member picks a layout or moves a width, the server asks for a **preview**: tree share, hedge area and the lines to draw, in under a second.
3. When the member asks for the numbers, the server queues a **scored job**. Each layout takes about 17 minutes of one processor core on a 4,000-cell field, so the member is told when it is ready.
4. The server fetches the **receipt** when the job is done and imports it. Each layout carries a Land Package with its figures labelled derived, modelled or estimated, and a hedge arrives as a hedgerow link the woodland corridor tools can count as a connection.

## Code

| File | What it does |
|---|---|
| `lib/field-design.mjs` | Pure. Builds the bundle and job request, reads a preview and a status, checks and imports a receipt. Invariants FD1 to FD8 at the top of the file. |
| `server/design-host.mjs` | The client for the design service and the site service. Server side only. Invariants DH1 to DH4. |
| `server/field-design.mjs` | The steps for one parcel: who may design it, consent before the outline leaves, what each service is sent, what comes back. Invariants FS1 to FS6. Read-only, except that it prepares the record `save` keeps. |
| `app/api/field-design/route.ts` | `POST` with `action`: `start`, `site`, `preview`, `plan`, `status`, `result`. |
| `tests/field-design.test.mjs`, `tests/field-design-server.test.mjs` | One test per invariant, against a receipt the design service produced for a synthetic hillside, with both services faked. |

## Turning it on

Field designs are off unless all four settings are present on the server:

| Setting | Value |
|---|---|
| `VERGE_DESIGN_HOST_URL` | the design service's address (HTTPS, or HTTP on a private network the app shares with it) |
| `VERGE_SITE_HOST_URL` | the site service's address (the same rule) |
| `VERGE_DESIGN_HOST_TOKEN` | the bearer token both services were started with |
| `VERGE_DESIGN_ENGINE_VERSION` | the designer version the services run; jobs are pinned to it |

Both services are the designer's container image with two different commands. Deploying them is an owner decision.

### On the hosted site

Since 7 December 2026 vergecommon.com runs both services on the same server as the app (owner's decision: no extra hosting cost while use is small).

- Two containers from one image built from contour-alley-designer `dc49bb4` (engine 0.7.0, PyPy; rebuilt 7 December at 04:55 UTC from `fb26f35` plus the waiting-place count, SV10): `vergecommon-design` and `vergecommon-site`. They sit on the app's private container network with no published ports, read-only, with all capabilities dropped. Only the app can reach them, by name, so the addresses are `http://vergecommon-design:8080` and `http://vergecommon-site:8080`: plain HTTP that never leaves the server.
- The design service is held to one processor and 1.2 GB with one simulation worker, so a plan cannot starve the app. The site service is held to half a processor and 300 MB.
- The token is made on the server, kept root-only beside the other secrets and never printed.
- Measured on that server with a synthetic 10.7 ha field: the site read in 6 to 12 seconds, three ready layouts in 21 seconds, and one scored layout (a native hedge) in 10 minutes 5 seconds with a peak of 624 MB, ending `confirmed (model)`. The app answered in under 0.4 seconds throughout. Ten minutes is slow: the screen keeps a plan in progress and picks it up again, and the time falls with more processors.
- The first attempt, with two workers inside 800 MB, was stopped by the memory limit and the job reported `failed`; nothing else was affected.

Move the services to their own host when plans queue: one plan runs at a time, and a second waits.

## The six calls

Every call sends the workspace `id` and the `parcelId`. Only the member who drew the parcel, or a steward, gets an answer.

| `action` | Sends | Returns |
|---|---|---|
| `start` | `landCover`, `region`, `machineryM` | `buildId`. Needs the boundary's consent to external services, because elevation, climate and soil come from public agencies |
| `site` | `buildId` | `running`, `failed` with the source at fault, or `done` with `siteId`, the grid's `placement`, ready `options` with previews, and `jobLayouts` |
| `preview` | `siteId`, `layout` | one layout's geometry and figures |
| `plan` | `siteId`, `layouts` | `jobId`, `layoutIds` |
| `status` | `jobId` | progress per layout |
| `result` | `jobId`, `layoutIds` | the imported plan: each layout's verdict, labelled figures, hedgerow link and Land Package |
| `save` | `jobId`, `layoutIds`, `layoutId`, `requestId`, `version` | keeps one layout with the parcel and returns the updated workspace |

The services are sent a neutral name for the field, never the parcel's name, land reference or notes.

## Keeping a design

`save` is the only call that changes the workspace. The server fetches the receipt again, checks it, and builds the record itself; the request only says which layout. A `save_field_design` command sent any other way is refused, so a saved design always matches what the engine produced. The record holds the verdict, the labelled figures, the hedgerow link and the layout's Land Package. It holds no position.

A parcel keeps up to five designs. A design is seen by whoever can see its parcel: the member who recorded it and the stewards.

**It is the landowner's land.** A design the member who recorded the parcel saves is accepted at once. A design a steward saves for someone else's parcel is a proposal: it stays a proposal until that member accepts it (`accept_field_design`), and only that member can share it (`share_field_design`). A shared, accepted design shows other members its figures and labels but not which parcel it belongs to. The member or a steward can remove a design (`remove_field_design`).

The same holds one step earlier: the outline leaves the server only with the consent recorded on that boundary, and no steward review is needed on top of it.

## Rules a screen inherits

- A preview shows geometry only. Carbon, money and the verdict appear only from a scored receipt.
- Every figure keeps its label beside the number. Results are simulated; "confirmed (model)" means every success criterion held in every simulated draw, not that a planting will succeed.
- A failed or refused layout is shown with its reason. The others still import.
- The design service token stays on the server. A browser or phone never calls the design service.
- Field designs follow parcel privacy: only the parcel's submitting member and active stewards see them.

## What remains

- **Screens.** The member screens and the notice when a plan is ready.
- **Deployment.** Running a design service is an owner decision, recorded in STATUS.md when it happens.

## The screen

Inside a co-op, the **Plan my land** tab (`components/field-design-panel.tsx`) walks a member
through a plan for land they recorded: which land, what it is today, where it is, the layouts
that fit, then the worked-out plan. The tab appears only when field designs are turned on. What
it shows is worked out in `lib/field-design-flow.mjs`:

| | Rule |
|---|---|
| FX1 | Only the viewer's own land is offered. Land with no boundary, or whose boundary does not allow outside services, says what is missing and cannot be started. That permission is the landowner's to give. |
| FX2 | The screen asks one thing at a time, and the choices are exactly the ones the server accepts. |
| FX3 | Every figure is shown with its label, and a verdict is shown whole: "confirmed (model)" is never shortened. |
| FX4 | The engine's drawing is shown as a picture. It is never placed in the page as markup. |
| FX5 | A plan always carries the note that it is a model result, and the lines naming whose rules apply. The screen never says a plan is lawful. |
| FX6 | A saved design is offered to accept, share or remove only to those the commands allow. |

Timing on a two-processor development machine, one layout: the site was read in about 25
seconds. The 40-year plan took about 12 minutes with the designer's 0.7.0 service; with the faster
service that followed (simulations run together, on PyPy; designer `docs/DESIGN_SERVICE.md`,
Speed) the same plan takes about two and a half minutes, and less with more processors. The screen
no longer needs the page kept open: a plan in progress is remembered on the member's device and
picked up again (`lib/field-design-resume.mjs`):

| | Rule |
|---|---|
| RS1 | Only a plan in progress is remembered: reading the land, or working out the plan. A note holds ids and the lines naming whose rules apply. It never holds an outline, a figure, a drawing or a credential. |
| RS2 | A remembered plan resumes only in the same co-op, and only for land that is still the viewer's and still allowed. |
| RS3 | A note is forgotten after 24 hours, and a note that cannot be read resumes nothing. |
| RS4 | The note is dropped when the plan is kept or the member starts over. |

The note lives in the browser's storage on that device only. A plan started on a phone does not
resume on a laptop.

## Yards (YS1 to YS3)

"Yard or house lot" is one of the land choices. The engine answers a yard with one sketch, a native hedge along the edge of the lot (engine invariants YD1 to YD5), and never scores it. The screen shows the sketch and its share of the lot, says plainly that yards are not given carbon, money or a verdict, and offers nothing to work out. A sketch is not yet saved with the parcel.

## From above (AB1 to AB5)

On the layouts step the member can choose **See it on my land from above**. The layout is then drawn to scale over an aerial photo of their own land (`lib/land-overlay.mjs`, `components/land-from-above.tsx`, tests in `tests/land-overlay.test.mjs`).

- AB1. Nothing loads until the member asks, and the screen says who is contacted.
- AB2. What is drawn is the engine's own geometry, put on the ground with the private placement the site builder returned. Rows are clipped to the outline; a hedge is a band of its own width on the inner side of the outline.
- AB3. The outline and the layout stay in the browser. The only requests are for photo tiles, whose addresses carry a zoom, a column and a row.
- AB4. The photos are public-domain orthoimagery from the US Geological Survey's National Map, credited on the map. No key, no account, no paid service. United States only; detail is 6 inches to 1 metre and photos can be a few years old.
- AB5. Without a placement there is no map: only the person the server gave the placement to (FS4) sees their land from above.

Not built yet: moving a row or changing a width on the photo, and the photo view for a finished or saved plan.

## How much of my land (PE1 to PE5)

Under a picked layout the owner gets one slider: how much of the land goes to trees and shrubs (`lib/plan-share.mjs`, tests in `tests/plan-share.test.mjs`).

- PE1. The percentage is a request and the engine's preview is the answer. The figure shown after a change is the engine's own tree share.
- PE2. The steps are only layouts the engine can draw: hedge widths in whole 5 m steps, alleys in whole machinery passes and never fewer than the engine's minimum.
- PE3. No step asks for more than this land's tree-cover limit.
- PE4. The changed layout is the one that is scored.
- PE5. When only one step fits, as on a small yard, no slider is shown.

Fixed alongside: a late answer about the site could replace the layouts on screen a few seconds after they appeared.

## Woods (WO1 to WO5)

"Plan my land" now asks "What is it today?" with **Woods** beside the field choices. Woods get two ready corridor sketches from the DFM engine, along the length of the woods and across the middle, each with a width slider (`lib/woodlot-options.mjs`, tests in `tests/woodlot-options.test.mjs`).

- WO1. The corridor is the DFM engine's own draft (dfm-core `deriveSpine`, a `planned` link), clipped to the owner's outline. Its share of the woods is measured from that geometry.
- WO2. Two sketches, width in 5 m steps from 15 m, never over half the woods. The width is recorded as the owner's own choice, never as a reviewed minimum.
- WO3. The words say what the corridor is (crown trees never cut) and carry the standing limit: structural connectivity only.
- WO4. A sketch is geometry: no carbon, money or verdict; labelled derived.
- WO5. It is worked out in the browser from the owner's own outline. Nothing is sent anywhere; the aerial photo is the same opt-in as for fields.

Not built yet: a corridor that follows a stream; turning the corridor toward a neighbor's woods; keeping a woods sketch with the parcel and sharing it with the co-op; joining it to a co-op's reviewed woodland project.

## Keeping a sketch (SK1 to SK5)

A woods corridor, a yard hedge or a field layout that has not been scored can be kept with its land and shared with the co-op (`lib/land-sketch.mjs`, command `save_land_sketch`, tests in `tests/land-sketch.test.mjs`).

- SK1. Only the member who recorded the land keeps a sketch for it, and never for withdrawn land.
- SK2. A sketch holds no position and nothing free-typed: a kind, a width or spacing, a direction word and a share of the land.
- SK3. A sketch is never a result. It says "Sketch, not scored", its figures are labelled derived, and it carries no carbon, money or verdict.
- SK4. It is shared, shown and removed by the same rules as a saved plan: the owner shares it, and other members then see its figures without the land it belongs to. A shared hedge sketch joins the co-op's living picture.
- SK5. The same sketch is kept once, within the limits for saved plans.

## My woods on the corridor network (ON1 to ON5)

When a co-op has a reviewed corridor map (see `WOODLAND.md`), the woods flow shows the owner where their woods sit on it (`lib/woodlot-network.mjs`, tests in `tests/woodlot-network.test.mjs`).

- ON1. The network is the co-op's latest reviewed corridor layers and nothing else. A draft is never shown as the network.
- ON2. The share of the woods on the network is measured from the two shapes. The first ready sketch, "Follow your co-op's corridor", is exactly the network clipped to the owner's outline; the network beyond their land is drawn lighter around it.
- ON3. It is worked out in the owner's browser. Nothing is stored or sent, and no one else learns where a member's land sits unless the owner keeps and shares a sketch.
- ON4. The words say what was measured and carry the standing limit: structural connectivity only.
- ON5. A co-op with no reviewed network is told so plainly and still gets its own sketches.

Not built yet: drawing the network automatically from public stream data, so a co-op has one before a steward draws it; a shared map of the network's open stretches for recruiting; ranking stretches by what each would join.
