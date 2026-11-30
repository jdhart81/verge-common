# Release: Shared projects — 30 November 2026

**Deployed 30 November 2026 at 23:38:54 UTC**, on the owner's instruction ("ok merge the update"). The deployed commit is `3fab586bc6ff66d030044659917ff90023f64085`, the merge of [PR #121](https://github.com/jdhart81/verge-common/pull/121) on `main`.

## What changed

- The self-hosted gateway serves **shared projects**: a read-only page for one project, opened from a private link at `/share/<token>/` with no account. See [docs/SHARED_PROJECTS.md](../SHARED_PROJECTS.md).
- Projects are managed on the server with `self-hosted/share-project.mjs` (`add`, `share`, `revoke`, `list`). There is no web admin route.
- At release no `shared-projects` folder existed in the data volume, so every `/share/` path returned 404 and nothing else changed.

No environment change, no schema change, no dependency change. The version stays 0.11.0. Environment values and secrets are not recorded here.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `3fab586bc6ff66d030044659917ff90023f64085` on `main` |
| Previous production | `16d1450a169cbf5bad38ea0afc32c0b14580423b` on `main` |
| Source archive      | codeload tarball, SHA-256 `6d5ffe0226afef566e9227c21a41a61eb9c02f74e4a4a56595f6494b95a2c68b`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261130-main-3fab586`, `sha256:3ffbcad7511c20c906aba12dbbcab58d882b60283fc51559a8d382b87c2bb2c9`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `3fab586bc6ff66d030044659917ff90023f64085` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (27 environment names otherwise unchanged; `VERGE_WOODLAND_DFM=1` carried over). Mounts, networks, read-only root, memory, PID limit, dropped capabilities and restart policy identical |
| Rollback container  | `vergecommon-pre-shared-20261130T233731Z` (the `16d1450` image), stopped, no restart policy |
| Data backups        | `/backups/2026-11-30T23-37-32-186Z-gor7Y2` at preparation, `/backups/2026-11-30T23-38-53-999Z-0VBGfy` just before the switch and `/backups/2026-11-30T23-39-32-596Z-yitg3N` after it; all three restore checks passed with database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/shared-20261130T233731Z/` (root only) |
| Release script      | `/root/v0110-shared.sh`, a copy of `/root/v0110-gsv.sh` with the expected production commit set to `16d1450` and container names `vergecommon-pre-shared-*` |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |

## Checks

- Before release: `npm ci`; `npm test` 542 pass, 0 fail (10 new in `tests/shared-projects.test.mjs`); lint and typecheck clean; `build:selfhost`; the synthetic page checked in Chrome at 390, 820, 1180 and 1280 px with no sideways scroll; CI green on the PR.
- Staging on the server before the switch: the exact image, no network, no host ports, no secrets, empty data, `VERGE_WOODLAND_DFM=1`; `/healthz` at `3fab586`; anonymous `tools/list` returned the five public tools; `/woodland/` open.
- After the switch, from outside:
  - `/healthz` ok at `3fab586`;
  - `/`, `/woodland/` and `/privacy/` return 200;
  - anonymous MCP `tools/list` returns exactly `example_pooling_draft`, `get_public_coop`, `list_public_coops`, `prepare_pooling_draft`, `vergecommon_capabilities`;
  - a bad bearer token gets 401;
  - `/share/` and `/share/AAAAAAAAAAAAAAAAAAAAAA/` return 404 with `X-Robots-Tag: noindex, nofollow, noarchive`, `Cache-Control: private, max-age=300` and the share CSP;
  - `scripts/launch-gate.mjs --expect-commit 3fab586…`: 25 pass, 0 fail, 9 manual.
- After the release the container used 83 MB of its 1 GB and logged no errors.

## Note

Caddy adds `Referrer-Policy: same-origin` to every response, so `/share/` responses carry two `Referrer-Policy` headers (`same-origin`, then the gateway's `no-referrer`). Browsers apply the last valid value, so the effective policy on shared pages is `no-referrer`. Removing the duplicate would be a Caddy change and is left for a later release.

## Rollback

On the server: `bash /root/v0110-shared.sh rollback 20261130T233731Z`. It restores `vergecommon-pre-shared-20261130T233731Z`, which runs `16d1450`. Rolling back makes every `/share/` link return the app's normal not-found page; project files stay in the data volume.

## Production baseline

**Completed 30 November 2026 at 23:39:45 UTC, observed live (`2026-11-30T23:39:45.075Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0 and commit `3fab586bc6ff66d030044659917ff90023f64085`.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `3fab586bc6ff66d030044659917ff90023f64085` |
