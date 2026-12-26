# The land map

One live map of a member's own land and their co-ops' land: `/map/` on the website and the **Map** tab in both phone apps. All three draw the same answer (`GET /api/map`), add land the same way (`POST /api/land`), and read their colors, limits, map sources and words from one file, `content/land-map.json`.

| Part | What it does | Rules |
| --- | --- | --- |
| The answer | Own land, records a steward reviews, outlines neighbors chose to show, the reviewed corridor, and a count of the rest | `lib/land-map.mjs`, MP1 to MP3 |
| Adding land | Four answers and an outline, saved with the short start's own commands; one request ID for the whole | `lib/land-map.mjs`, MP4 to MP6 |
| Walking the edge | Positions in, corners out, the same on every device | `lib/walk-land.mjs`, WK1 to WK4 |

What the screens keep to:

- **LV1** Land is drawn under the outline being made, in the same colors everywhere. A draft corridor is never drawn.
- **LV2** The position is asked for only by a button, used only while the map is on the screen, and never in the background. Leaving the map pauses a walk; coming back goes on with it. It is never sent or stored. A refusal is explained, and tapping still works.
- **LV3** Saving asks for a name, woods or open, which co-op, and that it is the person's land or they have permission. Nothing is chosen for them. The choice about outside services is separate and off. When no answer comes back, the same request is sent again, so land is never added twice.
- **LV4** The aerial photo is asked for only after its button is pressed. The first map waits for a press, beside words on who will see what. Signing out of an app clears the map pictures it kept.

## Limits

- An outline has at most 200 corners and 20,000 hectares.
- A phone's position is usually good to a few metres and worse under trees. The outline is a sketch, not a survey, and the screen says so.
- Fixes worse than 25 m are left out. Under heavy trees a walk may collect few points.
- The aerial photo covers the United States only.
- A co-op pauses new activity at 4,500 saved changes. Adding land takes two or three.
- The map needs a connection. Offline maps are the next stage.

## Tests

`tests/land-map.test.mjs` and `tests/walk-land.test.mjs` write the fixtures (`VERGE_WRITE_FIXTURE=1`) that the iPhone and Android tests read from `ios/CoreTests/Fixtures/`.
