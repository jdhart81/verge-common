# Release: phone drawing that works, and a count for every step — 14 December 2026

**Not deployed.** This describes the draft pull request on branch `phone-draw-and-step-counts`. Merging does not deploy; deployment is an owner decision recorded in STATUS.md and here when it happens.

## Why

- The weekly "tries" count (VG5) adds one on every GET of `/try/`, including link previews, crawlers and repeat loads. So "23 tries" means page loads, not 23 people drawing. Nothing counted any step after the page loaded.
- On a phone, the map opens at a region from the time zone (zoom 5), and every tap added a corner at any zoom. A tap to look around, or a double-tap to zoom in, dropped corners at continental scale, and the person was then told the shape was "far larger than one piece of land".
- Corner markers were 28 px, under a 44 px touch target. The map was 420 px tall, most of a phone screen, and one-finger pans moved the map, not the page.

## What changed

**Drawing on a phone (PH1 to PH7, `lib/draw-land.mjs`).**

- PH1: a tap adds a corner only at zoom 14 or closer (`DRAW_MIN_ZOOM`). Further out, the line under the map reads "Zoom in until you can see your own woods, then tap its corners."
- PH2: only a single tap adds a corner. A tap is held 300 ms and dropped if a second tap, a double-tap, a pinch or a second finger arrives first.
- PH3: a full-width "Go to my location" button under the map. The browser asks for the location only after it is pressed, and the map flies to zoom 16. The location is never sent or stored; only map pictures for that area load. If it is refused or unavailable: "Your location isn't available. Zoom in on the map instead."
- PH4: corner markers have a 44 x 44 px hit area around the same 28 px dot; Undo last corner and Start again are at least 44 px tall.
- PH5: the map is `min(420px, 60svh)` tall, so on a 390 x 844 phone at least 30% of the screen is outside it.
- PH6: on screens 720 px wide or less, a public co-op's page shows "Try it on your woods" before its projects and updates (CSS only).
- PH7: DP1 to DP5, MS1 to MS5, TP1 to TP5, QS1 to QS6 and VG1 to VG6 still hold; their tests are unchanged.

PH1 to PH3 apply where `DrawLand` is used (the try page, the short start and the invitation map). The member's parcel boundary editor keeps its tap-anywhere behavior; PH4 and PH5 apply to it too.

**Step counts (SC1 to SC7, `lib/step-counts.mjs`).**

- Nine fixed steps, in funnel order: `step:try-seen`, `step:map`, `step:zoom-hint`, `step:first-corner`, `step:too-big`, `step:shape-ready`, `step:keep`, `step:qs-shown`, `step:qs-done`.
- The browser sends each step once per page load, with `navigator.sendBeacon` (or `fetch` with keepalive). The body is the key and nothing else. Failures are silent.
- `POST /count/step` is answered by the gateway before authentication, behind the per-client request limit, and is never forwarded to the app. Other methods get 405, a body over 64 bytes gets 413, an unknown key gets 204 and is not stored, and at most 2,000 per key per day are stored.
- The server keeps only (key, day, count) in the existing `link_visits` table. No cookie is read or set, and no identity is used.
- `node self-hosted/weekly-counts.mjs` gains `steps`: this week's count for each step, in funnel order. Step keys never appear in `linkVisits` or `tries`.
- The VG5 count of GET `/try/` is unchanged, so week-on-week numbers still compare.

The drawing steps are counted on the try page only, so the short start's own drawing does not mix into the try funnel.

No SQL migration: this uses the existing `link_visits` table. No environment change. The version stays 0.11.0.

## Reading the numbers

`try` (page loads) minus `step:try-seen` is roughly the previews, crawlers and script-less loads. From `step:try-seen` to `step:qs-done`, each drop shows where people stop. A large `step:zoom-hint` against a small `step:first-corner` would mean the zoom-in step itself is losing people.
