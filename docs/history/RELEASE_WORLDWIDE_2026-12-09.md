# Release: plain words about what reaches a member's land — 9 December 2026

**Deployed 9 December 2026 at 01:00:56 UTC**, on the owner's instruction (make sure the system works worldwide). The deployed commit is `b97af8c2d4e14ba4ef0193d197e41a9156342365`, the merge of [PR #204](https://github.com/jdhart81/verge-common/pull/204) on `main`.

## What changed

A walk-through as members in France and Kenya found four places that assumed the United States. `lib/coverage.mjs` (CV1 to CV6):

- **Scored field and yard plans** use United States data. Outside the planning engine's own box the choice says so in plain words, cannot be started, and points to woods sketches, which work anywhere. Before, a member answered the questions and then met the engine's own refusal. The server now refuses the same way before asking the planning services anything.
- **The aerial photo and the public stream lines** are asked of the US Geological Survey only where it has them. Elsewhere the member is told and no request is made. Before, the photo button showed blank tiles.
- **Sizes** read hectares first outside the United States and acres first inside, always with both.
- **The short start** no longer puts every new co-op in the United States in US dollars. Country and currency follow the land and the browser's region; when the browser says nothing useful they are left "Not set yet".
- `docs/WORLDWIDE.md` has a table of what works where.
- Also carried: #203 (the previous release's receipt). Design and Manage Pro stays switched off.

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `b97af8c2d4e14ba4ef0193d197e41a9156342365` on `main` |
| Previous production | `078e608ea8191acad16ebf3bf732d166878fe38e` on `main` |
| Source archive      | codeload tarball, SHA-256 `45369a8473c08847981e11c935184751f6b71e80a563e389ea70318379546e89`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261209-worldwide-b97af8c`, `sha256:3380439cff0653038df899144db7341c14fef2d55410e0c8223233e1e73318b3`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `b97af8c2d4e14ba4ef0193d197e41a9156342365` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-worldwide-20261209T010004Z` (the `078e608` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-09T01-00-06-892Z-poXD8h` at preparation, `/backups/2026-12-09T01-00-55-044Z-SdXeK1` just before the switch and `/backups/2026-12-09T01-01-36-208Z-j5kjAJ` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/worldwide-20261209T010004Z/` (root only) |
| Release script      | `/root/v0149-worldwide.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `078e608` and the run name changed; no other difference (checked with `diff`) |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 79% used. Each release keeps its predecessor's image for rollback |

## Checks

- Before release: CI `check` green on the pull request (the full suite, 806 tests), and the merge commit has the same tree as the checked branch. Locally the full suite ran with one failing expectation in `tests/draw-land.test.mjs`, which was corrected and that file rerun; lint and typecheck clean; the self-hosted build builds.
- In a browser on a local build, as members with French, Kenyan and US browser settings and land in each place: the photo note and no request to the Survey outside the United States; co-ops made as France and euros, Kenya and shillings, United States and dollars; field and yard choices closed with the note outside the United States; woods sketches offered and keepable in all three.
- Staging: network none, no host ports, no secrets, empty data.
- **On production, in a browser, signed out, with Kenyan and Indian browser settings:** the home page loads; `/try/` opens its map on the visitor's own region; pressing "Aerial photo" gives the note and makes no request to the Survey. No script error.

## Not checked

- The signed-in path on production (it needs an account there). It was run on a local build.
- Loading speed from other continents. The service runs on one server in the United States; from the build machine the home page arrives in under 0.2 seconds, which says nothing about Nairobi or Delhi.

## Still United States only

- Scored field and yard plans, their figures in acres, feet and dollars, the aerial photo and the public stream lines. Reaching further is planning-engine work: worldwide elevation, climate and soil sources and plant lists for each new region.
- The interface is English. A Hindi home page is written and stays off until a Hindi speaker has read it.

## Rollback

On the server: `bash /root/v0149-worldwide.sh rollback 20261209T010004Z`. It restores `vergecommon-pre-worldwide-20261209T010004Z`, which runs `078e608`.

## Production baseline

**Completed 9 December 2026 at 01:01:02 UTC, observed live (`2026-12-09T01:01:02.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `b97af8c2d4e14ba4ef0193d197e41a9156342365` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `b97af8c2d4e14ba4ef0193d197e41a9156342365` |
