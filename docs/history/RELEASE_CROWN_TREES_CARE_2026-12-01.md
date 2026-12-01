# Release: crown trees never cut, and old-growth care — 1 December 2026

**Deployed 1 December 2026 at 02:05:34 UTC**, on the owner's instruction ("yes finish the build"). The deployed commit is `2a41735e9db3117eb782790693d7ff7fbee55bf1`, the merge of [PR #123](https://github.com/jdhart81/verge-common/pull/123) on `main`.

## What changed

- **Crown trees in the corridor are never cut.** A plan that fails the corridor check stays blocked: the override vote is removed, and a plan is reviewable only when its own check passed. Single-tree selection cannot be corridor permitted. Light thinning beneath the canopy, light removal of blowdown, invasive removal and native planting stay permitted with a reason. See [The no-cut corridor](../WOODLAND.md#the-no-cut-corridor).
- **Old-growth care, one ladder per woodlot:** owner joined, care agreed (a seven-question decision tree, version `draft-1`, not yet forester reviewed), forester confirmed, checked on the ground, protected for good. See [Old-growth care](../WOODLAND.md#old-growth-care).
- `/woodland/`, the woodland panel, README, `llms.txt` and `AGENTS.md` state the rule and say it is the co-op's own rule, not a legal restriction on the land.
- [docs/SYSTEM_ALIGNMENT.md](../SYSTEM_ALIGNMENT.md) maps research to engine to product.

No environment change, no schema change, no dependency change. The version stays 0.11.0. Environment values and secrets are not recorded here.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `2a41735e9db3117eb782790693d7ff7fbee55bf1` on `main` |
| Previous production | `3fab586bc6ff66d030044659917ff90023f64085` on `main` |
| Source archive      | codeload tarball, SHA-256 `ba4d68e75ea6e6cc6484c0d6e0831d6862e85ce6ce4c72a352248096ae0b1dd1`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261201-main-2a41735`, `sha256:f8833ec8a5e13caaf1ac3521ba8640b39270eaa0c3e2b5a2fb7af853cba39684`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `2a41735e9db3117eb782790693d7ff7fbee55bf1` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (27 environment names otherwise unchanged; `VERGE_WOODLAND_DFM=1` carried over). Mounts and networks identical |
| Rollback container  | `vergecommon-pre-nocut-20261201T020209Z` (the `3fab586` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-01T02-02-10-192Z-aXp0O0` at preparation, `/backups/2026-12-01T02-05-32-856Z-LPObpu` just before the switch and `/backups/2026-12-01T02-06-02-794Z-MDzs5y` after it; all three restore checks passed with database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/nocut-20261201T020209Z/` (root only) |
| Release script      | `/root/v0110-nocut.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `3fab586` |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |

## Checks

- Before release: `npm test` 553 pass, 0 fail (12 new in `tests/woodland-no-cut.test.mjs` and `tests/woodland-care.test.mjs`); lint and typecheck clean; `build:selfhost`; `tests/woodland_acceptance.py` passed against a local build, including the new no-override, crown-tree and old-growth care steps; CI green on the PR.
- Live data before the switch, read-only: 10 co-ops, 4 with a woodland project, 0 treatment plans and 0 override votes. No existing record is affected by the removed override.
- Staging on the server before the switch: the exact image, no network, no host ports, no secrets, empty data, `VERGE_WOODLAND_DFM=1`; `/healthz` at `2a41735`; the five public tools; `/woodland/` open.
- After the switch, from outside: `/healthz` ok at `2a41735`; `/`, `/woodland/` and `/privacy/` return 200; `/woodland/` shows "The crown trees are never cut"; anonymous MCP `tools/list` returns exactly the five public tools; a bad bearer token gets 401; `/share/` returns 404 and a shared project page and its PDF return 200; `scripts/launch-gate.mjs --expect-commit 2a41735…`: 25 pass, 0 fail, 9 manual.
- After the release the container used 74 MB of its 1 GB and logged no errors.

## Not done

- The old-growth care forms were exercised over HTTP by the acceptance script, not clicked through in a browser on production.
- The care decision tree has not been reviewed by a forester.

## Rollback

On the server: `bash /root/v0110-nocut.sh rollback 20261201T020209Z`. It restores `vergecommon-pre-nocut-20261201T020209Z`, which runs `3fab586`. Rolling back brings the override vote back and hides the Old-growth care section; care records already saved stay on their woodlots, unused until the release returns.

## Production baseline

**Completed 1 December 2026 at 02:05:56 UTC, observed live (`2026-12-01T02:05:56.007Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0 and commit `2a41735e9db3117eb782790693d7ff7fbee55bf1`.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `2a41735e9db3117eb782790693d7ff7fbee55bf1` |
