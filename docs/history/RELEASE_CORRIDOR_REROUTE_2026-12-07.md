# Release: re-routing a corridor around land that said no — 7 December 2026

**Deployed 7 December 2026 at 01:08:07 UTC**, on the owner's instruction ("we should have a re rout DFM feature keep building as needed"). The deployed commit is `15fc2253d946d18b4399dc024ac7e8c7c15f3759`, the merge of [PR #173](https://github.com/jdhart81/verge-common/pull/173) on `main`.

## What changed

- **Re-route around land that said no.** A steward editing a woodland project's corridor layers gets this button when a landowner in the project has declined a proposed consent or revoked their own. Stream and link lines are cut back clear of that land, a line that passed through gets a detour (a `planned` link) the shorter way around, and the spine corridors are drafted again in the same step. It is a draft: nothing is saved until the usual new version and a second steward's review.
- `planned` joins the link kinds the corridor editor offers.
- Also carried: #172 (the previous release's receipt).

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `15fc2253d946d18b4399dc024ac7e8c7c15f3759` on `main` |
| Previous production | `836ed2ba8d0b1b7abf101072e73b2bece6b4d42c` on `main` |
| Source archive      | codeload tarball, SHA-256 `9b1223b06b704d7ec0fcfe0e8eba07423a05e121d493129bf60019b6484de93a`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261207-route-15fc225`, `sha256:607cc452194f0448a702b2657a18aa0ea96a0ccbdfcf93ff37d6f7775ea2e75a`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `15fc2253d946d18b4399dc024ac7e8c7c15f3759` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 28 environment names unchanged (`VERGE_WOODLAND_DFM=1` carried over). Mounts and networks identical |
| Rollback container  | `vergecommon-pre-route-20261207T010728Z` (the `836ed2b` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-07T01-07-28-906Z-9sRTDo` at preparation, `/backups/2026-12-07T01-08-06-307Z-4ozoUn` just before the switch and `/backups/2026-12-07T01-10-58-325Z-HV6r2k` after it; all three restore checks passed with production unchanged and database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/route-20261207T010728Z/` (root only) |
| Release script      | `/root/v0135-route.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `836ed2b` and the run name changed; no other difference. Preparation, staging and the switch ran as one chain, each step starting only if the one before passed |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 84% used after this release (13 GB free). Six releases since 6 December each left an image and a stopped rollback container; none was removed |

## Checks

- Before release: `npm test` 710 pass, 0 fail (new: `tests/corridor-reroute.test.mjs`, RR1 to RR6); lint and typecheck clean; CI green on the pull request, and the merge commit has the same tree as the checked branch.
- Staging: network none, no host ports, no secrets, empty data; healthy at `15fc225`; anonymous `tools/list` returned exactly the five public tools; `/woodland/` open.
- After the switch, from outside: `/healthz` ok at `15fc225` with `appleClientSecret` `ok`; `/`, `/woodland/` and `/privacy/` return 200; anonymous `tools/list` on `/mcp` returns five tools.

## Not checked

- The button was not used signed-in on production; it was used in a browser on a local build with a synthetic co-op (one stream, one piece of land that said no, one detour).
- It was not run on a real corridor map, so its behavior on a dense stream network is not measured.

## Rollback

On the server: `bash /root/v0135-route.sh rollback 20261207T010728Z`. It restores `vergecommon-pre-route-20261207T010728Z`, which runs `836ed2b`. A layers version saved with a `planned` link after the switch stays in the data; the older build's editor would ask for a different link kind before saving it again.

## Production baseline

**Completed 7 December 2026 at 01:10:58 UTC, observed live (`2026-12-07T01:10:58.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `15fc2253d946d18b4399dc024ac7e8c7c15f3759` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `15fc2253d946d18b4399dc024ac7e8c7c15f3759` |
