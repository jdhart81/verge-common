# Release: the regeneration story stays below the skyline — 8 December 2026

**Deployed 8 December 2026 at 23:19:23 UTC**, on the owner's instruction (the last frame showed the vein system past the mountains and into the air; fix it). The deployed commit is `7a36a10e2a73be6f457cdd79be4bd8bdaff908cc`, the merge of [PR #198](https://github.com/jdhart81/verge-common/pull/198) on `main`.

## What changed

- **The upper veins are on the land.** One branch of the vein network ran above the far ridge, so its glow and its old trees stood in the sky. The upper veins and the head of the creek are moved below the ridge.
- **RS8, a new invariant**: every vein edge and the crown of every old tree lies below the skyline. The ridge is now data shared by the drawing and the check (`skyline(x)` in `self-hosted/regeneration-story.mjs`), so the two cannot disagree.
- Also carried: #197 (the previous release's receipt). Design and Manage Pro stays switched off.

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `7a36a10e2a73be6f457cdd79be4bd8bdaff908cc` on `main` |
| Previous production | `2dbb43f839543bc501f1fc7ee2eada68474675d1` on `main` |
| Source archive      | codeload tarball, SHA-256 `d566de1a686322ab4a926c6713d50fe131cceabb9d826b5ab9660c904f0852c0`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261208-skyline-7a36a10`, `sha256:fafd0c7263902cc46977de4b47ab69b1748e4d37bba89a865faa501a83ac4fad`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `7a36a10e2a73be6f457cdd79be4bd8bdaff908cc` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-skyline-20261208T231841Z` (the `2dbb43f` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-08T23-18-42-039Z-azjTzs` at preparation, `/backups/2026-12-08T23-19-22-075Z-D50HDa` just before the switch and `/backups/2026-12-08T23-20-14-789Z-D3dyRd` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/skyline-20261208T231841Z/` (root only) |
| Release script      | `/root/v0146-skyline.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `2dbb43f` and the run name changed; no other difference (checked with `diff`) |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 79% used. Each release keeps its predecessor's image for rollback |

## Checks

- Before release: `npm test` 803 pass, 0 fail; lint and typecheck clean; CI `check` green on the pull request, and the merge commit has the same tree as the checked branch.
- Staging: network none, no host ports, no secrets, empty data.
- **On production, in a browser, signed out:** the home page band and the sign-in page were each left to play to the end and looked at. No vein and no old tree stands above the ridge. No script error.

## Not checked

- Safari and Firefox.

## Rollback

On the server: `bash /root/v0146-skyline.sh rollback 20261208T231841Z`. It restores `vergecommon-pre-skyline-20261208T231841Z`, which runs `2dbb43f`.

## Production baseline

**Completed 8 December 2026 at 23:19:30 UTC, observed live (`2026-12-08T23:19:30.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `7a36a10e2a73be6f457cdd79be4bd8bdaff908cc` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `7a36a10e2a73be6f457cdd79be4bd8bdaff908cc` |
