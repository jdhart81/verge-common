# Three layers of a landscape

The landscape page shows one place in three layers, each over the last. A person can go from one to another at any time, and the first look goes through them by itself.

| Layer | It says | It draws |
| --- | --- | --- |
| **The land** | what is here today | hills, contour lines, streams and lakes, woods, fields and towns, roads, railways, trails, high places, conserved land |
| **The plan** | what could connect it | the path, flat and see-through, with its streams thicker toward the river. What is under trees already is darker |
| **Growing** | what people have said yes to | trees, only on parts someone added and on land managed for nature, and the next link in gold |

Trees in the wide view mean a yes (VS4 in `lib/valley-scene.mjs`). Before this, the whole path was drawn as grown woods, which looked finished and hid the ground.

## Where things are

| Part | Rules |
| --- | --- |
| What is asked of the public maps, and what is kept | `lib/landscape-around.mjs`, AR1 to AR6 |
| Gathering, one landscape at a time beside the web process | `self-hosted/landscape-around.mjs`, AG1 to AG4 |
| Parts that become one, and the next link | `lib/path-pieces.mjs`, PC1 to PC4 |
| The words under each layer | `lib/layer-words.mjs` |
| The 3D view | `lib/valley-scene.mjs`, VS1 to VS6 |

A file for each landscape is kept in `<VERGE_DATA_DIR>/valley-plans/around/`, beside its plan and never in it, so a plan's version and everybody's picks stay as they are. `GET /api/valley/around?slug=` gives it, or answers 202 while it is being gathered. A page never waits for it. `VERGE_AROUND=0` turns gathering off.

## Sources

| What | From |
| --- | --- |
| Roads, railways | US Census Bureau, TIGERweb |
| Trails, high places | US Geological Survey, The National Map |
| Streams, lakes | US Geological Survey, NHDPlus High Resolution |
| Conserved and public land | US Geological Survey, Protected Areas Database |
| What grows now, and what would grow by itself | LANDFIRE existing vegetation 2024 and biophysical settings 2016. The class names are in `content/vegetation.json` |
| Plants and animals | People's research-grade sightings on iNaturalist: names and counts only, no photos |

## What it keeps to

- The box of a whole watershed is all that is sent. No co-op, person or piece of land (AR1).
- Plants and animals are a list for the whole landscape. No place is kept or shown for any of them. A list like this is not a survey (AR3).
- Land counts as conserved only at GAP status 1 or 2, and not when it is merely proposed or a river designation over private land. Easements are never named, because the public list holds families' names (AR4).
- The next link is worked out on the device, only from a person's own parts, parts neighbors agreed to show, and conserved land. It is a stretch of the plan, with no owner and no property line (PC1, PC3).
- It shows how land lies and whether the path joins. It does not say old growth, or that an animal uses the path (AR5).

## Limits

- The lower 48 states, like the drawings themselves.
- "What would grow here" is a national model at about 30 meters. It is a start for a talk with a local ecologist, not a planting list.
- iNaturalist lists some species as native to the country that were brought to the region. The page says so.
- The flat map has its own streets and names. It follows the layers for the path and the parts, not for woods or conserved land.
