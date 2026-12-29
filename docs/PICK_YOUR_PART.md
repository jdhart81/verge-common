# Pick your part

A person sees the whole valley in 3D with the co-op's reviewed corridor on it, finds their own land, and taps the pieces they are open to adding. It is at `/valley/?coop=<id>` on the website, and `/valley/` alone is the [front door](FRONT_DOOR.md). Both phone apps show the same page, so all three stay the same.

| Part | What it does | Rules |
| --- | --- | --- |
| The plan | One file for a valley: the reviewed corridor, the watershed, heights and a picture of the ground | `lib/valley-plan.mjs`, VP1 to VP5 |
| The pieces | Cuts the plan on one piece of land into pieces of a few acres, and says whether the chosen ones join up | `lib/valley-part.mjs`, PK1 to PK5 |
| The record | What an owner is open to adding, kept with their land | `lib/open-part.mjs`, OP1 to OP6 |
| The words | Turns "keep it away from my house" into one of a few fixed actions | `lib/valley-words.mjs`, VW1 to VW4 |
| The outside model | Reads a sentence the device did not understand, only after the person agrees | `self-hosted/valley-guide.mjs`, GV1 to GV5 |
| The picture | The valley in 3D | `lib/valley-scene.mjs`, VS1 to VS3 |
| Inside the apps | The apps make the page's requests, and keep the sign-in to themselves | `lib/app-bridge.mjs`, AB1 and AB2 |

What the page keeps to:

- **See first.** The valley and its path show before any form, account or drawing. Signing in comes after the person has picked.
- **Nothing leaves early.** Looking, drawing and picking send nothing about the person's land. Public property lines are asked for only after the button beside the notice is pressed (PP1). The outline and the choice are kept on the device until the person adds them.
- **Open to it, no more.** Adding a part binds the owner to nothing and protects nothing by itself (OP1). It can be changed or taken back at any time.
- **Counted, not shown.** Other members learn how many neighbors have added a part, and the acres together, only from three neighbors on (OP4).
- **The map measures.** The guide can only choose an action. Every size comes from the reviewed plan and the outline (VW1, GV4).
- **One sentence at most.** The outside model gets the typed sentence and nothing else (GV3).
- **How woods lie, not who uses them.** Joining up is about ground that touches (PK3). The page says so, and says nothing about animals using it.
- **Every step without the 3D picture.** Pieces can also be chosen from a list, and the guide's actions are buttons.

## Giving a co-op its valley

1. Have the design reviewed and published. Only a file with a review date is served (VP3).
2. Put the plan file on the server, inside the app container:

   ```
   node self-hosted/valley-plans.mjs add <plan.json>
   ```

3. A steward sets the co-op's corridor design to that published design. The valley then shows on the co-op's page, on Home and in both apps.

A plan never goes into this repository (VP1). `node tests/helpers/example-valley.mjs plan.json` makes a made-up valley for trying it on your own machine. A co-op without a reviewed plan can have a first one drawn: see [LIVING_VALLEY.md](LIVING_VALLEY.md).

A new version of a plan puts every added part on hold until its owner picks again (OP6), because the pieces may have moved.

## The plan file

`schema` 1, `slug`, `version`, `reviewed` (a day; a living plan has `living` and `of` instead), `title`, `place`, `credit`, `acres`, `box` (west, south, east, north), `corridor` and `shed` (rings packed by `packRing`), `heights` (a PNG with metres times 50 in its red and green bytes) and `ground` (a JPEG or PNG). At most 6 MB. Any other field is dropped, so no owner or property line can come along (VP4).

## Limits

- Pieces are counted in 10 metre cells, larger on very large land, so sizes are "about". A property line from the tax map is not a survey.
- The 3D picture needs WebGL, which current phones and browsers have.
- Public property lines cover Vermont only so far. Elsewhere people draw their land.
- The guide understands about 60 sentences a person a month beyond the common ones, when a key is set (`VERGE_GUIDE_KEY_FILE`). Without a key it understands the common ones alone.
