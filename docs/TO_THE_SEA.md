# Follow the water to the sea

From any landscape a person can follow where its rain goes: the rivers by name, the towns near them, and the sea. Everybody is on the map from the first second, with or without land.

| Rule | What it means | Kept by |
| --- | --- | --- |
| TS1 | The way is the US Geological Survey's own. Each small watershed names the one below it. Its river and outlet are those of the stream that drains the most land there | `scripts/us-map/read-region.py`, `lib/to-the-sea.mjs` |
| TS2 | It is asked for with the landscape's name alone and starts where the water leaves the landscape. The page adds a person's own spot on their device. A shared message names the town, not the spot | `self-hosted/to-the-sea.mjs`, `components/valley-page.tsx` |
| TS3 | The distance is the straight line between outlets, so it is "more than". Where the map ends at a border, or the water never reaches the sea, the words say so | `seaWords` |
| TS4 | It shows where water runs. It is not a sign that the land along it is joined up or that any animal travels it, and the page says that | the page |

The file is `<valley-plans>/ready/water.json`, made with the ready landscapes ([READY_LANDSCAPES.md](READY_LANDSCAPES.md)). Without it the page does not offer this.
