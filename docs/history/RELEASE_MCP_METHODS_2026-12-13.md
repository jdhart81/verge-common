# Release: MCP stats count unimplemented standard methods — 13 December 2026

**Deployed 13 December 2026 at 13:47:25 UTC**, on the owner's instruction ("yes" to adding the method counter, with merge and deploy delegated the evening before). The deployed commit is `3c680357bcc4cf5f62afe37f233963007828e20b`, the merge of [PR #229](https://github.com/jdhart81/verge-common/pull/229) on `main`.

## What changed

- **`method_detail` counts seven more fixed names**: the standard MCP client requests this server answers with method not found (`completion/complete`, `resources/subscribe`, `resources/unsubscribe`, `tasks/get`, `tasks/result`, `tasks/list`, `tasks/cancel`). `method_not_found` rose from 12 on 12 December to 41 by 13:30 UTC on 13 December, after #225 let newer-protocol clients through. Only these exact names are counted; any other method string is still never kept.

No environment change and no schema change. The version stays 0.11.0. Counts from before the switch are kept; the new keys start at 0 for 13 December.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `3c680357bcc4cf5f62afe37f233963007828e20b` on `main` |
| Previous production | `ff4adf02a89c37f3000ceec7aeadd99e7fc6a98e` on `main` |
| Source archive      | codeload tarball, SHA-256 `80d7624a9eae0c541dad1459b4194694ec418a89407949a1911acfa4adff4319`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261213-methods-3c68035`, `sha256:a9fab254fcf3cc3ff915db32240c5c1a26f028004e65f9c8c513a509653136ef`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `3c680357bcc4cf5f62afe37f233963007828e20b` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-methods-20261213T134519Z` (the `ff4adf0` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-13T13-45-20-980Z-xvd6zQ` at prep and `/backups/2026-12-13T13-47-24-409Z-OSoWnp` just before the switch; its restore check passed |
| Server receipt      | `/opt/vergecommon/deployments/methods-20261213T134519Z/` (root only) |
| Release script      | `/root/v0160-methods.sh`, a copy of `/root/v0159-pubtools.sh` with the expected production commit set to `ff4adf0` and the run name changed |
| MCP Registry        | Not republished |

## Checks

- **Before release:** `npm test` 897 tests, all pass; lint and typecheck clean; CI green on #229.
- **Stage (isolated, no network):** healthy at `3c68035`; anonymous `tools/list` 200 with only the public tools; `/woodland/` open.
- **On production, from outside:** `/mcp/stats` shows the seven new `method_detail` keys at 0 and today's earlier counts kept (requests 895, `method_not_found` 41); anonymous `list_public_coops` still answers without error.

## Rollback

On the server: `bash /root/v0160-methods.sh rollback 20261213T134519Z`. It restores `vergecommon-pre-methods-20261213T134519Z`, which runs `ff4adf0`.

## Production baseline

**Completed 13 December 2026 at 13:47:38 UTC, observed live (`2026-12-13T13:47:38.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `3c680357bcc4cf5f62afe37f233963007828e20b` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `3c680357bcc4cf5f62afe37f233963007828e20b` |
