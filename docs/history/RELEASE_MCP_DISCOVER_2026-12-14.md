# Release: MCP answers server/discover; SSE probes counted as visits — 14 December 2026

**Deployed 14 December 2026 at 01:44:09 UTC**, on the owner's instruction ("merge and deploy", then "finish the task"). The deployed commit is `3f98c4031ec5e6ad03fa5e2179b2e637d26f5393`, the merge of [PR #231](https://github.com/jdhart81/verge-common/pull/231) on `main`.

## What changed

- **`server/discover` is answered.** Clients on MCP revision 2026-07-28 ask it first and previously got method not found, so they stopped before using any tool. It now returns the versions this server speaks (the SDK's `SUPPORTED_PROTOCOL_VERSIONS`, 2025-11-25 down to 2024-10-07), `tools`/`resources`/`prompts` capabilities without `listChanged`, short instructions, `ttlMs` 300000 and `cacheScope` `public`, with or without a token, under the same Origin check, token rules and anonymous limit as `tools/list`. `subscriptions/listen` stays method not found.
- **SSE probes are counted as visits, not errors.** A `GET /mcp` asking for `text/event-stream` is still answered 405 with `Allow: POST`, unchanged, but counts under `method_detail.http_get` and the new `http_get_sse_probe`. `DELETE` and other methods stay `method_not_allowed` errors.
- **New fixed `method_detail` keys:** `server/discover`, `subscriptions/listen`, `http_get_sse_probe`.

**Meaning change:** from 14 December 2026, SSE probes are not in `errors` or `error_kinds.method_not_allowed`. 14 December includes the probes counted before 01:44 UTC under the old meaning. Earlier days are not rewritten. No environment change and no schema change; the version stays 0.11.0.

| Item                | Value                                                                                                                                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source commit       | `3f98c4031ec5e6ad03fa5e2179b2e637d26f5393` on `main`                                                                                                                                                                          |
| Previous production | `3c680357bcc4cf5f62afe37f233963007828e20b` on `main`                                                                                                                                                                          |
| Source archive      | codeload tarball, SHA-256 `7f85aeddc17488a1a20a69aef2022dbe4bfa80137d999c0a1507cc710dd2c495`, computed independently and matched against the server's download before the image was built                                     |
| Image               | `vergecommon:20261214-discover-3f98c40`, `sha256:095dea2fd56ada52c7503032c7f2b1cbc401ea85c915ac701ab8bb8496241b06`, built on the server; the container was started from the image ID                                          |
| Version reported    | `/healthz` reports `0.11.0`, commit `3f98c4031ec5e6ad03fa5e2179b2e637d26f5393` and `appleClientSecret.status` `ok`                                                                                                            |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (36 other env names unchanged). Mounts, networks and limits identical. `VERGE_WOODLAND_DFM` carried over unchanged                                                            |
| Rollback container  | `vergecommon-pre-discover-20261214T014038Z` (the `3c68035` image), stopped, no restart policy                                                                                                                                 |
| Data backups        | `/backups/2026-12-14T01-40-39-828Z-VvzArW` at prep, `/backups/2026-12-14T01-44-08-335Z-mWGhwU` just before the switch and one after the switch; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/discover-20261214T014038Z/` (root only)                                                                                                                                                         |
| Release script      | `/root/v0161-discover.sh`, a copy of `/root/v0160-methods.sh` with the expected production commit set to `3c68035` and the run name changed to `discover`                                                                     |
| Housekeeping        | Removed `vergecommon-pre-pubtools-20261213T004709Z` (`2be60f6`) and its image after the checks passed. Kept the two newest rollback copies                                                                                    |
| MCP Registry        | Not republished                                                                                                                                                                                                               |

## Checks

- **Before release:** `npm test` 904 tests, all pass; lint and typecheck clean; CI green on #231.
- **Stage (isolated, no network, empty data):** healthy at `3f98c40`; anonymous `tools/list` 200 with only the five public tools; `/woodland/` open.
- **On production, from outside:** `server/discover` with `MCP-Protocol-Version: 2026-07-28` returns the five supported versions, the three capabilities, `ttlMs` 300000 and `cacheScope` `public`; `subscriptions/listen` returns -32601; a `GET` with `Accept: text/event-stream` returns 405 and is counted under `http_get_sse_probe`, not as an error; `DELETE` returns 405 and is still a `method_not_allowed` error; `error_kinds` sums to `errors`; `/woodland/` reports open, as before.
- **Launch gate:** `node scripts/launch-gate.mjs --expect-commit 3f98c4031ec5e6ad03fa5e2179b2e637d26f5393`: 25 pass, 0 fail, 9 manual, 0 skipped.

## Rollback

On the server: `bash /root/v0161-discover.sh rollback 20261214T014038Z`. It restores `vergecommon-pre-discover-20261214T014038Z`, which runs `3c68035`. The earlier `bash /root/v0160-methods.sh rollback 20261213T134519Z` (to `ff4adf0`) still works.
