# Ready landscapes

Every landscape of the lower 48 states, drawn before anybody asks. Today a drawing starts when somebody looks, and waits for the live map services of the US Geological Survey and the EPA. They are sometimes silent. Ready landscapes come from the same agencies' bulk files, so nobody waits.

Status: built and tested on sample regions. The whole country has not been drawn, and nothing is on the server.

| | What it does | Where |
|---|---|---|
| Read | The Survey's watersheds, stream lines and lakes of one region | `scripts/us-map/read-region.py` |
| Ecoregions | The EPA's map of what kind of country a place is, at every hundredth of a degree | `scripts/us-map/read-ecoregions.py` |
| Draw | The same engine, widths and rules as a live drawing | `scripts/us-map/draw-region.mjs` |
| One region | Download, read, draw, clean up. Safe to run again | `scripts/us-map/region.sh` |
| Gather | One index for the server | `scripts/us-map/gather.mjs` |
| Serve | Answers a place at once when a ready landscape holds it | `self-hosted/ready-landscapes.mjs` |

## Measured on four sample regions (1 January 2027)

- 71 landscapes drawn both ways: every path within 0.03% of the live drawing's acres, 63 of them exactly the same.
- About 2.3 seconds of processor time and 0.57 MB for each landscape.
- The lower 48 come to about 52,700 landscapes: about 30 GB and about 45 processor-hours, both worked out from the samples.

## Rules

- **RL1** Same public maps, same engine, same rules. Each is a living plan and says that nobody has reviewed it.
- **RL2** They lie in `<valley-plans>/ready/`. A server without that folder behaves as before.
- **RL3** A place inside one is answered at once: no outside service, no waiting line, no count against the day's drawings.
- **RL4** A ready landscape never replaces a plan the server has, so nobody's pick is put on hold.
- **RL5** A missing or broken file is passed over, and the place is drawn the old way.

## Limits

- The roads, trails, conserved land and "What lives here" around a landscape still come from live services, in the background (`self-hosted/landscape-around.mjs`).
- Watersheds too large to draw stay without a drawing: large lakes, bays and parts of the Everglades. People find their land on the map there, as now.
- The path widths are temperate forest ones. Elsewhere the page says they are only a place to begin and to ask a local ecologist.
- Canals, ditches, pipes and buried drains are not followed (LM9), so country drained by canals gets a small path or none.
- Structural connectivity only: what could join up on the land, not a sign that wildlife uses it.

## Drawing the country

Needs `curl`, `unzip`, Node, and Python with `pyogrio`, `shapely` and `numpy`.

1. Put `WBD_National_GDB.gdb`, the EPA's `us_eco_l3` and `vpu.txt` (the list of NHDPlus HR region files) in the work folder, and make `in/ecoregions.json`.
2. Run `region.sh` for each four-digit region from 0101 to 1810, several at a time.
3. Run `gather.mjs`, then copy the folder to `<valley-plans>/ready/`.

See `docs/WORLD_MAP.md` for landscapes outside the United States.
