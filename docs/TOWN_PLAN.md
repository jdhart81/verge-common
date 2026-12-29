# The draft town plan

When a co-op names its town, its valley is drawn and the co-op gets the 3D model ([LIVING_VALLEY.md](LIVING_VALLEY.md)). That night the engine also works out a draft plan for the town. Viridis Conservation keeps it, reviews it, and can then take it to the town.

| Part | What it does | Rules |
| --- | --- | --- |
| The plan | Path, road breaks, second ways round, whose ground it is on, where it falls short | `lib/town-plan.mjs`, TP1 to TP6 |
| The job | Makes one for each valley a co-op is in, and keeps the files | `self-hosted/town-plan.mjs`, TR1 to TR3 |
| The clock | Once a night, in a container of its own | `self-hosted/vergecommon-town-plans.timer` |

Each plan is a folder in `town-plans/` beside the database: `town-plan.html` (print it, or save it as a PDF), the outlines and links as GeoJSON, `road-breaks.csv`, `figures.json`, and `valley-3d.json`, the 3D model.

## What it keeps to

- **Public maps only.** It holds nothing of a co-op, a member or their land (TP1). What members agreed to show is on the co-op's own town page, which the co-op opens.
- **A draft until a person has reviewed it,** and it says so at the head of each part (TP2).
- **It says where it falls short** (TP5): in some valleys streams alone do not reach 20% of the ground.
- **No web address.** Only the people who run the server can read it.

## Use

On any machine, with no database: `node self-hosted/town-plan.mjs make "Elmore, Vermont" some-folder`. A large valley takes up to about 2.5 GB of memory and a few minutes.

On the server: copy the service and timer to `/etc/systemd/system/`, then `systemctl daemon-reload && systemctl enable --now vergecommon-town-plans.timer`. To run it now: `systemctl start vergecommon-town-plans.service`.

## Checked against a reviewed plan

On 28 December 2026 the same steps were run on the watershed of a plan reviewed two days earlier. The path covers 24.7% of the valley before links (24.4% in the reviewed plan) and 25.0% after (25.0%). The links differ, 83 against 138, probably because stream lines are joined end to end first here. Road breaks are not comparable: this reads the Survey's national roads, the reviewed plan the State's.
