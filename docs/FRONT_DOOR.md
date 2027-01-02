# The front door

VergeCommon opens on a living landscape: the website at `/landscape/`, and both phone apps on their first tab. A person sees the path come alive, finds their own town and their own land, and adds it. Signing in comes last. It is the same page as a co-op's landscape ([PICK_YOUR_PART.md](PICK_YOUR_PART.md)), so there is one thing to learn.

| Rule | What it means | Kept by |
| --- | --- | --- |
| FD1 | See first. The first screen is a landscape in 3D with one button. No account, form or explanation stands before it | `app/valley/page.tsx`, `components/valley-door.tsx` |
| FD2 | It opens on this person's own landscape, else on a reviewed one, else on the one with the most neighbors. A device comes back to the landscape it looked at last. An address that names a co-op or a town goes before both | `frontDoor` in `server/valley.ts`, TW4 in `lib/valley-towns.mjs` |
| FD3 | Any town shows its landscape, whether or not a co-op is there. One landscape has one public co-op: a town that shares it leads to the co-op that is there | `valleyOfTown`, TW4 |
| FD4 | The first piece starts the co-op. The page says before the button that it is public and that the land's name and outline stay private. All of it is checked before anything is written, and one request ID covers every step | `startTown` |
| FD5 | Up close there is a real aerial photo and the towns have names, so a person can recognize their own place. The words on who sends the photo are on the screen before the first tap. Only whole tiles are asked for | `lib/valley-photo.mjs`, PH1 to PH3 |
| FD6 | Nobody is turned away. Land beside the path joins as well, with no part to pick | `beside` in `savePart` |
| FD7 | It moves like any map: one finger moves, two fingers zoom and turn. With a mouse, drag to move, scroll to zoom, right-drag to turn | `lib/valley-scene.mjs` |

## Anywhere

People do not all live in a valley, in a forest, or where there is a drawing. The page never ends at "not here yet".

| Rule | What it means | Kept by |
| --- | --- | --- |
| AN1 | Every town in the United States can be found by typing it, about 38,500 of them. The server looks names up, so no page carries the list. "Use where I am now" and a tap far from home send only the place rounded to about 10 km; the device picks the nearest town by itself. Nothing is kept | `lib/us-towns.mjs`, `placesLike`, `placesNear` in `server/valley.ts` |
| AN2 | The map works without a drawing. While one is being made, when the public maps are quiet, and where none can be made, a person still finds their land, draws it, and starts or joins the co-op. The drawing takes its place when it is there, at the step they are at. Quiet maps are asked again without anyone pressing anything | `components/valley-page.tsx`, `plain` in `savePart`, AV5 |
| AN3 | A place in no list, in any country, starts from the map alone. Its founder writes the town and country. A co-op with the same words is never made twice. Its map opens on the area to a tenth of a degree, and the page says so first | `startElsewhere`, `setMapArea` |
| AN4 | 3D and the map show the same plan, land and pieces, and a person can change between them at any step. The map has streets or aerial photos. A tap outside the landscape says which town it is near and leads there | `lib/landscape-map.mjs`, MV1 to MV5 |
| AN5 | Forest country and open country are told apart by the EPA's ecoregion map (LM8). In open country nothing is called woods, no tree is drawn, and the page says that the widths were set for forest and a local ecologist should set them | `lib/landscape-words.mjs`, VS5 |

## A street address

| Rule | What it means | Kept by |
| --- | --- | --- |
| AD1 | Words with a number in them offer "Find this address". It is looked up only when pressed for, never while typing | `TownSearch` in `components/valley-door.tsx` |
| AD2 | The address travels in the body of a request, so it is in no address bar and no access log. Our server asks the US Census Bureau where it is and keeps nothing. The Bureau sees our server, not the person. The page says so beside the button | `self-hosted/address-search.mjs` |
| AD3 | The answer names the town whose landscape holds the address, and the page opens there on that spot | `townFor` |
| AD4 | When the Bureau is quiet, towns and the map still work, and the page says so | same |
| AD5 | On a spot, the page says how far the path is and draws the shortest way to it in gold. It is worked out on the device and shown to nobody else. It is a straight line: it knows nothing of who owns the land between | `lib/path-link.mjs` |

`/valley/` and `/valley/town/` keep working for links already shared and for phone apps already out. In the code the page is still called "valley".

### Why the map is not Google's

Google's terms do not allow tracing outlines from its maps, or showing them next to another map, and drawing land by tapping its corners is what this page is for ([Google Maps Platform terms](https://cloud.google.com/maps-platform/terms), section 3.2.3 c and e, as of October 2026). The map here comes from OpenFreeMap and the US Geological Survey, which allow it and need no key. A link opens the chosen place in Google Maps.

## In the phone apps

Three tabs: **Landscape** (this page), **Neighbors** (posts, walks, the list of co-ops) and **Me** (sign-in, your co-ops, the map of your land, the field journal). Tapping a tab a second time leads back to its first page. The page stays loaded behind the other tabs, and is opened anew when a person signs in or out. With no signal it says so and points to the journal, which works without one.

The apps let the page ask for one co-op or one town by name and state, and nothing else (AB1 in `lib/app-bridge.mjs`).

## Drawing every town ahead

With `VERGE_VALLEYS_AHEAD=all` the server draws every town of Vermont and the Flathead, one at a time, when no co-op is waiting (AV5 in `self-hosted/valley-ahead.mjs`). Without it, a town is drawn when the first person asks for it, which takes a minute or two. Set it to `0` to draw nothing ahead.

## Limits

- Drawings cover the lower 48 states. Alaska, Hawaii, Puerto Rico and other countries have the map alone. A place that drains straight to a very large river or lake cannot be drawn either.
- A server draws at most 200 places a day because people asked (VD5), one at a time. With the public maps awake one takes from under a minute to a few minutes.
- Aerial photos cover the United States only, and some are a few years old. Property lines cover the places in `lib/public-parcels.mjs`.
- The trees on the whole landscape are drawn far larger than life. They show where the path runs, not how many trees there are.
