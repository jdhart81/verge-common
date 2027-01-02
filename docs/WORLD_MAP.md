# The world map

The same landscape, path and page outside the United States. Somebody in Turrialba, Extrema or Sutton types their town and sees its watershed with the path drawn on it, as in Vermont.

Status: built and tested on 411 landscapes in Canada, Costa Rica (the whole country) and Brazil. Nothing is on the server.

| | What it does | Where |
|---|---|---|
| Cut | Every stream of a continent goes to one landscape, each small enough to draw | `scripts/world-map/cut-landscapes.py` |
| Read | One landscape's outline, streams, lakes, country and name | `scripts/world-map/read-landscapes.py`, `trace.py` |
| Towns | The towns a person can type | `scripts/world-map/read-towns.py`, `self-hosted/world-towns.mjs` |
| Draw and gather | The same programs as for the United States | `scripts/us-map/draw-region.mjs`, `gather.mjs` |
| Serve | The same ready landscapes | `self-hosted/ready-landscapes.mjs` |

## Sources

| Source | Used for | License |
|---|---|---|
| HydroSHEDS version 2 | Which way water runs, at about 30 m, and the river network | CC BY 4.0 |
| HydroLAKES | Lakes of 10 hectares or more, taken out of the path | CC BY 4.0 |
| RESOLVE Ecoregions 2017 | What kind of country it is | CC BY 4.0 |
| GeoNames | Names of towns and streams | CC BY 4.0 |
| Terrain Tiles on AWS | Heights for the 3D view, as in the US | Open data |

HydroSHEDS version 2 covers North and South America. Its authors plan the rest of the world for 2027.

## Rules

- **WM1** Every stream of the river network goes to exactly one landscape. From the headwaters down, what drains to a stream is gathered until it is too large for one drawing; then the largest branch becomes a landscape of its own. Short streams to the sea are put together along the shore.
- **WM2** A stream begins where 0.2 km² drain together. That was set against the US Survey's own lines.
- **WM3** The same engine, widths and limits as in the US. Each is a living plan and says that nobody has reviewed it. Its credit line says that streams were worked out from heights. Codes have thirteen digits, made from the place at the foot of the landscape.
- **WM4** Temperate and boreal forest is drawn as woods. Tropical forest is drawn as woods too, and the page says that the widths were set for temperate forest and to ask a local ecologist. Everywhere else is open country, as in the US.
- **WM5** A landscape is named for the stream at its foot, else its largest town, else a stream inside it. One with no name says so.
- **WM6** Outside the lower 48 states nothing is drawn on request. A ready landscape is the only answer; without one the map works as before, and nothing is kept, so a landscape that comes later is found.
- **WM7** Towns abroad are read from `<valley-plans>/ready/towns.json` when the server starts. Their names carry the province.
- **WM8** Sizes abroad are in hectares.

## Measured (2 January 2027)

- One Vermont watershed drawn both ways: 37,134 hectares of watershed from the worldwide maps, 37,173 from the US Survey.
- Share of the land in the path, before overlaps are taken out, worldwide maps against the US Survey: Vermont and around 21.5% against 22.8% (14 landscapes), northwest Montana 19.5% against 19.5% (12 landscapes). In south Florida, which is flat and drained by canals, 22% against 8%.
- 411 landscapes drawn, 2 left out for having no stream. About 0.75 MB each.
- The two continents, the United States included, come to about 123,000 landscapes.

## Limits

- Small streams are worked out from heights, not seen on the ground. In flat, wet or dry country they can be too many, or in the wrong place. Somebody who knows the land has to check.
- Lakes under 10 hectares are not taken out.
- Street addresses, conserved land, roads, "What lives here", aerial photos and "Follow the water" work in the United States only.
- Structural connectivity only: what could join up on the land, not a sign that wildlife uses it.

## Drawing a country

Needs Python with `numpy`, `numba`, `scipy`, `rasterio`, `pyogrio` and `shapely`, and Node.

1. Put the maps in one folder: `dir/` (flow direction tiles, renamed `n40w080.tif`), `lakes/`, `eco/`, `names/`, and the river network `.gdb` beside it.
2. `cut-landscapes.py` once for each continent (under a minute on a machine with 8 GB of memory).
3. `read-landscapes.py <cut.npz> <maps> <in/name.ndjson.gz> --box=w,s,e,n`, then `draw-region.mjs <in/name.ndjson.gz> <out> <tiles> -`.
4. `read-towns.py <maps>/names <out>/towns.json`, `gather.mjs <out>`, then copy the folder to `<valley-plans>/ready/`.
