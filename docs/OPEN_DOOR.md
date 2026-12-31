# An open door: look first, join with or without land

A person should see life here before they are asked for anything, and should not need land to belong.

| Rule | What | Where |
| --- | --- | --- |
| OD1 | **Anyone can look.** "Happening now" shows what public co-ops chose to show everyone: posts, coming events and new co-ops. It is on Find a co-op on the website, and under Neighbors in both apps for someone who is signed out or in no co-op yet. It shows nothing when there is nothing | `lib/commons-feed.mjs` (CF1 to CF5), `GET /api/commons` |
| OD2 | **No land needed.** A public co-op's landscape has "No land here? Join in anyway". It is the same request to join as anywhere else, by the co-op's own join policy | `do: 'join'` in `server/valley.ts` |
| OD3 | **"I am on my land now"** works in the apps too. The position is asked for only by a press, given once to our own page, and neither kept nor sent. Looking up the nearest town sends it rounded to about 10 km, as on the website | `lib/app-bridge.mjs` (AB3, AB4) |
| OD4 | An app says what it can do. One that does not say so gets the page without that button, so the versions already out keep working | `appCan` in `lib/app-bridge.mjs` |
| OD6 | **First words for a post.** An empty box offers four openers. A press only fills the box, never over something written, and nothing is posted until the person posts it | `lib/post-starters.mjs` |
| OD5 | Joining and adding land are felt: the phone gives one short tap | `cheer` |

## The try page leads to the real map

The sketch on `/try/` reads only the outline a person draws. Measured on 400 made-up lots in each of two real plans, its band lay on the planned path no more often than a band placed blindly. So:

- TM1 `/try/` opens with "See your land on the real map": a town, then that landscape. From a co-op it leads to that co-op's landscape;
- TM2 the sketch stays below it, unchanged, with its example, its notes and its counts. It serves places with no drawing;
- TM3 a public co-op's page offers its landscape first and the sketch second.
