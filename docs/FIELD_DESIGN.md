# Field designs

A member with a field can ask for an agroforestry layout: tree rows on the contour, a hedge around the field, or both. The layouts come from [Contour Alley Designer](https://github.com/viridisconservation/contour-alley-designer), the open design engine. This page describes how VergeCommon talks to it. **Status: the libraries below are built and tested. No screen uses them yet and no design service is deployed.**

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
| `server/design-host.mjs` | The client for the design service. Server side only. Invariants DH1 to DH4. |
| `tests/field-design.test.mjs` | One test per invariant, against a receipt the design service produced for a synthetic hillside. |

## Rules a screen inherits

- A preview shows geometry only. Carbon, money and the verdict appear only from a scored receipt.
- Every figure keeps its label beside the number. Results are simulated; "confirmed (model)" means every success criterion held in every simulated draw, not that a planting will succeed.
- A failed or refused layout is shown with its reason. The others still import.
- The design service token stays on the server. A browser or phone never calls the design service.
- Field designs follow parcel privacy: only the parcel's submitting member and active stewards see them.

## What remains

- **Site builder.** Turning a drawn field into the elevation grid, climate normals, wind and soil the bundle needs. The designer ships this as a command-line tool; the server needs its own.
- **Storage and screens.** A workspace record for a design job and its imported layouts, the member screens, and the notice when a job is ready.
- **Deployment.** Running a design service is an owner decision, recorded in STATUS.md when it happens.
