# The front door

VergeCommon opens on a living valley: the website at `/valley/`, and both phone apps on their first tab. A person sees the woods grow, finds their own town and their own land, and adds it. Signing in comes last. It is the same page as a co-op's valley ([PICK_YOUR_PART.md](PICK_YOUR_PART.md)), so there is one thing to learn.

| Rule | What it means | Kept by |
| --- | --- | --- |
| FD1 | See first. The first screen is a valley in 3D with one button. No account, form or explanation stands before it | `app/valley/page.tsx`, `components/valley-door.tsx` |
| FD2 | It opens on this person's own valley, else on a reviewed one, else on the one with the most neighbors. A device comes back to the valley it looked at last | `frontDoor` in `server/valley.ts`, TW4 in `lib/valley-towns.mjs` |
| FD3 | Any town that can be drawn shows its valley, whether or not a co-op is there. One valley has one public co-op: a town that shares its valley leads to the co-op that is there | `valleyOfTown`, TW4 |
| FD4 | The first piece starts the co-op. The page says before the button that it is public and that the land's name and outline stay private. All of it is checked before anything is written, and one request ID covers every step | `startTown` |
| FD5 | Up close there is a real aerial photo and the towns have names, so a person can recognize their own place. The words on who sends the photo are on the screen before the first tap. Only whole tiles are asked for | `lib/valley-photo.mjs`, PH1 to PH3 |
| FD6 | Nobody is turned away. Land beside the path joins as well, with no part to pick | `beside` in `savePart` |
| FD7 | It moves like any map: one finger moves, two fingers zoom and turn. With a mouse, drag to move, scroll to zoom, right-drag to turn | `lib/valley-scene.mjs` |

"Use where I am now" is matched to a town on the device. The position is not sent.

## In the phone apps

Three tabs: **Valley** (this page), **Neighbors** (posts, walks, the list of co-ops) and **Me** (sign-in, your co-ops, the map of your land, the field journal). Tapping a tab a second time leads back to its first page. The page stays loaded behind the other tabs, and is opened anew when a person signs in or out. With no signal it says so and points to the journal, which works without one.

The apps let the page ask for one co-op or one town by name and state, and nothing else (AB1 in `lib/app-bridge.mjs`).

## Drawing every town ahead

With `VERGE_VALLEYS_AHEAD=all` the server draws every town it can, one at a time, when no co-op is waiting (AV5 in `self-hosted/valley-ahead.mjs`). Without it, a town is drawn when the first person asks for it, which takes a minute or two. Set it to `0` to draw nothing ahead.

## Limits

- Vermont and 17 towns in the Flathead in Montana. Elsewhere the page says that more places are coming.
- The trees on the whole valley are drawn far larger than life. They show where the path runs, not how many trees there are.
- Aerial photos cover the United States only, and some are a few years old.
