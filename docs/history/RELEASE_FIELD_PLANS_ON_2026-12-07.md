# Release: field plans switched on — 7 December 2026

**Deployed 7 December 2026 at 01:55:31 UTC**, under the owner's instruction to keep building and his agreement to run the planning services on the existing server. The deployed commit is `f21964154776d8d872bcc4f00ab53a6c79045292`, the merge of [PR #175](https://github.com/jdhart81/verge-common/pull/175) on `main` (docs only).

## What changed

- **Scored field plans and yard hedge sketches are on.** The app container now carries the four field-design settings, so Plan my land offers fields and yards as well as woods.
- **Two new containers on the server**, both from one image built from contour-alley-designer `fb26f356db6d20086a565365f400947c67fbbeda` (engine 0.7.0, PyPy): `vergecommon-design` (one processor, 1.2 GB, one simulation worker) and `vergecommon-site` (half a processor, 300 MB). They are on the app's private container network with no published ports, read-only, all capabilities dropped. They are not reachable from outside the server.
- Also carried: #174 (the previous release's receipt). No change to the app's code.

Four environment names added to the app container: `VERGE_DESIGN_HOST_URL`, `VERGE_SITE_HOST_URL`, `VERGE_DESIGN_HOST_TOKEN`, `VERGE_DESIGN_ENGINE_VERSION`. The token was made on the server with `openssl rand`, is kept root-only at `/opt/vergecommon/secrets/design-service-token`, and was never printed. No schema change. The version stays 0.11.0.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `f21964154776d8d872bcc4f00ab53a6c79045292` on `main` |
| Previous production | `15fc2253d946d18b4399dc024ac7e8c7c15f3759` on `main` |
| Source archive      | codeload tarball, SHA-256 `975011222a06c926f3afc014b3e388f49e1cbc754b79073ed0006c045b50aa3b`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261207-plans-f219641`, `sha256:3a5893f374e3e13ce4a204e9ef59e36d40838254141041f86a0e9af5d5cef547`, built on the server; the container was started from the image ID |
| Planning image      | `contour-design-service:20261207-fb26f35`, `sha256:8f9d94426ca0a32891b75b7c48621a43d6cc06147e066e0a6b2a9499f39174b2`, built on the server from the codeload tarball of `fb26f35` (SHA-256 `cc51fd72dd919360a57ebe1c7351e868d1f3f58e4dddbbf935fce361a0c70edd`, matched against an independent download); CI was green on that commit |
| Version reported    | `/healthz` reports `0.11.0`, commit `f21964154776d8d872bcc4f00ab53a6c79045292` and `appleClientSecret.status` `ok` |
| Settings            | The image, `VERGE_BUILD_COMMIT` and the four added field-design settings changed; the other 28 environment names unchanged (`VERGE_WOODLAND_DFM=1` carried over). Mounts and networks identical. The config check allowed exactly those four names with the expected addresses and engine version |
| Rollback container  | `vergecommon-pre-plans-20261207T015445Z` (the `15fc225` image, without the four settings), stopped, no restart policy |
| Data backups        | `/backups/2026-12-07T01-54-46-292Z-aWt5mY` at preparation, `/backups/2026-12-07T01-55-29-777Z-SlFIO9` just before the switch and `/backups/2026-12-07T01-58-04-637Z-5G8rzl` after it; all three restore checks passed with production unchanged and database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/plans-20261207T015445Z/` (root only) |
| Release script      | `/root/v0136-plans.sh`, made by `/root/mk-plans.py` from `/root/v0110-shared.sh`: the expected production commit set to `15fc225`, the four settings added to the new container's environment, and the config check extended to require exactly them |
| Services script     | `/root/planning-services.sh` (`build`, `token`, `up`, `down`, `status`) |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |

## Checks

- Staging: network none, no host ports, no secrets, empty data; healthy at `f219641`; anonymous `tools/list` returned exactly the five public tools; `/woodland/` open.
- The two services, before the app was pointed at them, from a throwaway container on the same network with a synthetic 10.7 ha field: the site read from the public agencies in 6 to 12 seconds; three ready layouts in 21 seconds; one scored layout (a native hedge) in 10 minutes 5 seconds, ending `confirmed (model)`, with a peak of 624 MB in the design container. During that plan the app answered `/healthz` in 0.13 to 0.37 seconds from outside.
- A first attempt with two simulation workers inside 800 MB was stopped by the memory limit; the job reported `failed` and nothing else was affected. The limits above are the ones that passed. The synthetic test site, its jobs and the throwaway container were removed afterwards.
- After the switch: `/healthz` ok at `f219641` from outside; `/`, `/woodland/` and `/privacy/` return 200; anonymous `tools/list` returns five tools; from inside the app container both services answer `/healthz` with engine 0.7.0 and the app reads a complete field-design configuration; `POST /api/field-design` without a session returns 403; neither service answers from outside the server.

## Not checked

- No plan was run through the app's own screen on production; that needs a signed-in member with a field. The same path was run end to end on a local build on 5 and 6 December.
- Two plans asked for at once: the second waits for the first. The wait was not measured.
- Ten minutes for one layout is slow for a phone. The screen keeps a plan in progress and resumes it.

## Rollback

Field plans off, app unchanged otherwise: `bash /root/v0136-plans.sh rollback 20261207T015445Z` restores `vergecommon-pre-plans-20261207T015445Z` (commit `15fc225`, no field-design settings). Then `bash /root/planning-services.sh down` stops the two services. Plans kept after the switch stay in the data and stay visible.

## Production baseline

**Completed 7 December 2026 at 01:58:07 UTC, observed live (`2026-12-07T01:58:07.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `f21964154776d8d872bcc4f00ab53a6c79045292` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `f21964154776d8d872bcc4f00ab53a6c79045292` |
