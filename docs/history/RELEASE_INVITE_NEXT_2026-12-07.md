# Release: where to invite next — 7 December 2026

**Deployed 7 December 2026 at 00:11:40 UTC**, under the owner's standing instruction of 6 December ("keep building all of the functions and features as needed keep me updated") after the deploy go-ahead of the same day. The deployed commit is `176f79ad3bb345fa0f4c8e351977851c6fa0ecf7`, the merge of [PR #167](https://github.com/jdhart81/verge-common/pull/167) on `main`.

## What changed

- **Where to invite next.** On the "Bring in a neighbor" card a steward sees the co-op's mapped corridor network with the stretches no member's land lies on yet, numbered largest first. Worked out in the steward's browser from the latest reviewed corridor map and reviewed outlines; nothing stored or sent; not shown to other members; places, never people.
- An invitation may carry one fixed sentence saying why (the corridor). It names no place, size or person.
- Also carried: #166 (the previous release's receipt).

No environment change, no schema change, no new secret. `@turf/difference` and `@turf/union` are declared directly; both were already installed. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `176f79ad3bb345fa0f4c8e351977851c6fa0ecf7` on `main` |
| Previous production | `8ed483a8df5beceb24aed08ba19dacec201f2f78` on `main` |
| Source archive      | codeload tarball, SHA-256 `c584d7d2d0c8895be2852195bded2c04f62fcb4d8009faccc9266edac9556f45`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261207-next-176f79a`, `sha256:93cf9252b85fa1f5e88a43ae4f653731efc73ee941d3926628384a322fccb460`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `176f79ad3bb345fa0f4c8e351977851c6fa0ecf7` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 28 environment names unchanged (`VERGE_WOODLAND_DFM=1` carried over). Mounts and networks identical |
| Rollback container  | `vergecommon-pre-next-20261207T000826Z` (the `8ed483a` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-07T00-08-27-041Z-Vsamzb` at preparation, `/backups/2026-12-07T00-11-39-930Z-DHotAy` just before the switch and `/backups/2026-12-07T00-12-50-518Z-ri8liq` after it; all three restore checks passed with production unchanged and database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/next-20261207T000826Z/` (root only) |
| Release script      | `/root/v0133-next.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `8ed483a` and the run name changed; no other difference. Preparation, staging and the switch ran as one chain, each step starting only if the one before passed |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |

## Checks

- Before release: `npm test` 700 pass, 0 fail (new: `tests/open-stretches.test.mjs`, OS1 to OS5); lint and typecheck clean; CI green on the pull request, and the merge commit has the same tree as the checked branch.
- Staging: network none, no host ports, no secrets, empty data; healthy at `176f79a`; anonymous `tools/list` returned exactly the five public tools; `/woodland/` open.
- After the switch, from outside: `/healthz` ok at `176f79a` with `appleClientSecret` `ok`; `/`, `/woodland/` and `/privacy/` return 200; anonymous `tools/list` on `/mcp` returns five tools.

## Not checked

- The new card was not opened signed-in on production; it was run in a browser on a local build with a synthetic co-op.
- It was not run against a real co-op's corridor map, so its speed on a large map is not measured.

## Rollback

On the server: `bash /root/v0133-next.sh rollback 20261207T000826Z`. It restores `vergecommon-pre-next-20261207T000826Z`, which runs `8ed483a`.

## Production baseline

**Completed 7 December 2026 at 00:12:52 UTC, observed live (`2026-12-07T00:12:52.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `176f79ad3bb345fa0f4c8e351977851c6fa0ecf7` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `176f79ad3bb345fa0f4c8e351977851c6fa0ecf7` |
