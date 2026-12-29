# The land map

One live map of a member's own land and their co-ops' land: `/map/` on the website and **Map of my land** under **Me** in both phone apps. All three draw the same answer (`GET /api/map`), add land the same way (`POST /api/land`), and read their colors, limits, map sources and words from one file, `content/land-map.json`.

| Part | What it does | Rules |
| --- | --- | --- |
| The answer | Own land, records a steward reviews, outlines neighbors chose to show, the reviewed corridor, and a count of the rest | `lib/land-map.mjs`, MP1 to MP3 |
| Adding land | Four answers and an outline, saved with the short start's own commands; one request ID for the whole | `lib/land-map.mjs`, MP4 to MP6 |
| Walking the edge | Positions in, corners or a line out, the same on every device | `lib/walk-land.mjs`, WK1 to WK4 |
| Field marks | A person's own trees, places, lines and areas (`/api/marks`), seen by nobody else | `lib/land-marks.mjs`, FM1 to FM6 |
| Marks with no signal | The phone's own book: saved on the phone first, sent once, conflicts shown | `FieldBook.swift` and `core/FieldBook.kt`, FB1 to FB6 |
| Slope and water | Average and steepest slope, contours and where water would gather on the person's own land (`GET /api/land/terrain`), worked out once on the server and kept on the phone | `lib/land-terrain.mjs`, LT1 to LT7 |
| Save this area | Map pictures kept on the phone by MapLibre's downloader | `lib/offline-area.mjs`, OA1 to OA3 |

What the screens keep to:

- **LV1** Land is drawn under the outline being made, in the same colors everywhere. A draft corridor is never drawn.
- **LV2** The position is asked for only by a button, used only while the map is on the screen, and never in the background. Leaving the map pauses a walk; coming back goes on with it. It is never sent or stored, except as the place of a mark the person makes with **Use my position** and saves. A refusal is explained, and tapping still works.
- **LV3** Saving asks for a name, woods or open, which co-op, and that it is the person's land or they have permission. Nothing is chosen for them. The choice about outside services is separate and off. When no answer comes back, the same request is sent again, so land is never added twice.
- **MP7** A person's own reviewed land also says which sides of it the reviewed corridor runs on past, beside **Invite that neighbor** in the apps and **Invite a neighbor** on the website. It is worked out from the corridor and that person's own outline alone, nobody else is told, and the invitation says nothing about whose land is next.
- **LV4** The aerial photo is asked for only after its button is pressed. The first map waits for a press, beside words on who will see what. Signing out of an app deletes the map pictures it kept, saved areas included.

## Limits

- An outline has at most 200 corners and 20,000 hectares.
- A phone's position is usually good to a few metres and worse under trees. The outline is a sketch, not a survey, and the screen says so.
- Fixes worse than 25 m are left out. Under heavy trees a walk may collect few points.
- The aerial photo covers the United States only.
- A co-op pauses new activity at 9,000 saved changes. Adding land takes two or three.
- Adding land needs a connection. Marking does not, once the map has been opened with signal on that phone.
- A saved area holds at most 1,200 map tiles and 50 MB, ten areas to a phone, within what [OpenFreeMap allows](https://openfreemap.org/tos). The website does not save areas.
- A person can keep 2,000 marks.
- Slope and water come from [public elevation tiles](https://registry.opendata.aws/terrain-tiles/) with about one height every 10 metres, in many countries every 30. Nine points on a steep Vermont hillside came out within 4.5 metres of the US Geological Survey's own point service, about 2 metres low on average. They show the lie of the land, not a ditch, a ledge or a wet spot, and no stream or slope is confirmed by them.

## Tests

`tests/land-map.test.mjs`, `tests/walk-land.test.mjs` and `tests/land-marks.test.mjs` write the fixtures (`VERGE_WRITE_FIXTURE=1`) that the iPhone and Android tests read from `ios/CoreTests/Fixtures/`.
