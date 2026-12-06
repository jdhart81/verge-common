# Release: Plan my land for every member — 6 December 2026

**Deployed 6 December 2026 at 22:08:01 UTC**, on the owner's instruction ("Yes, deploy"). The deployed commit is `4d5eb1b3f4408c609e4d2d051d0d9ab0eec0b10e`, the merge of [PR #161](https://github.com/jdhart81/verge-common/pull/161) on `main`.

## What changed

- **Plan my land is open to every member.** A member draws their land and gets ready sketches: woods get corridor sketches from the DFM engine, shown against the co-op's corridor network where the co-op has reviewed one; a sketch can be drawn on a public-domain aerial photo, kept with the land and shared with the co-op. Sketches are labelled derived and are not scored.
- **Scored field plans and yard hedge sketches stay off in production.** They need the planning services, which are not deployed, and the four field-design settings were not set. The screen says so in plain words.
- **The living picture, one next step, bring in a neighbor, share this picture, and the sign-in story in four landscapes** (woodland, grassland, wetland, dryland).
- **Woodland: fetch public streams** (USGS NHDPlus HR) as the first corridor lines. Larger streams only; headwater streams do not yet fit the layer size limit.
- Carried, merged since the previous release: #143, #144, #145, #146, #147, #148, #150, #151, #152, #153, #154, #155, #156, #157, #158, #159, #160, #161.

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value                                                                                                                                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source commit       | `4d5eb1b3f4408c609e4d2d051d0d9ab0eec0b10e` on `main`                                                                                                                                                                                                                      |
| Previous production | `a7df64564037e5d3648dafd5cb7ceb6ab8847f17` on `main`                                                                                                                                                                                                                      |
| Source archive      | codeload tarball, SHA-256 `4378d33f66caac5717c64404bf86074f82adbff5b4dbaaa14c8b1b4d2ded9254`, computed independently and matched against the server's download before the image was built                                                                                 |
| Image               | `vergecommon:20261206-plan-4d5eb1b`, `sha256:a0ad9abd6523894828fe96ae5d9a621aa52f5c38bc186e1a2e9ccd2ba4af9a69`, built on the server; the container was started from the image ID                                                                                          |
| Version reported    | `/healthz` reports `0.11.0`, commit `4d5eb1b3f4408c609e4d2d051d0d9ab0eec0b10e` and `appleClientSecret.status` `ok`                                                                                                                                                        |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 28 environment names unchanged (`VERGE_WOODLAND_DFM=1` carried over). Mounts and networks identical                                                                                                            |
| Rollback container  | `vergecommon-pre-plan-20261206T220711Z` (the `a7df645` image), stopped, no restart policy                                                                                                                                                                                 |
| Data backups        | `/backups/2026-12-06T22-07-12-509Z-T6q7dt` at preparation, `/backups/2026-12-06T22-07-59-896Z-JPcxIi` just before the switch and `/backups/2026-12-06T22-08-43-618Z-FbzCeR` after it; all three restore checks passed with production unchanged and database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/plan-20261206T220711Z/` (root only)                                                                                                                                                                                                         |
| Release script      | `/root/v0130-plan.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `a7df645` and the run name changed; no other difference                                                                                                               |
| MCP Registry        | Not republished. The five public tools and their names are unchanged                                                                                                                                                                                                      |

## Checks

- Before release: `npm test` 681 pass, 0 fail; lint and typecheck clean; CI green on the commit (check, container, gitleaks, imagery, ios).
- Staging: network none, no host ports, no secrets, empty data; healthy at `4d5eb1b`; anonymous `tools/list` returned exactly the five public tools; `/woodland/` open.
- After the switch, from outside: `/healthz` ok at `4d5eb1b` with `appleClientSecret` `ok` (renewed at startup, valid until 2027-06-04 22:08:03 UTC); `/`, `/woodland/` and `/privacy/` return 200; anonymous `tools/list` on `/mcp` returns the same five tools.

## Not checked

- No signed-in click-through of Plan my land, the living picture or the invite card was run on production; they were exercised on a local build before merge.
- A full Apple sign-in round trip with a real Apple account was not run.
- The public streams fetch was not run from production.

## Rollback

On the server: `bash /root/v0130-plan.sh rollback 20261206T220711Z`. It restores `vergecommon-pre-plan-20261206T220711Z`, which runs `a7df645`. Sketches kept after the switch stay in the data; the older build does not show them.

## Production baseline

**Completed 6 December 2026 at 22:09:05 UTC, observed live (`2026-12-06T22:09:05.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `4d5eb1b3f4408c609e4d2d051d0d9ab0eec0b10e` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `4d5eb1b3f4408c609e4d2d051d0d9ab0eec0b10e` |
