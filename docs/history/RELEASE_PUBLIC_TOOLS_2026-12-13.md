# Release: hosted public MCP tools work again — 13 December 2026

**Deployed 13 December 2026 at 00:49:04 UTC**, on the owner's instruction ("you drive merge and deploy as needed", then "finish the needed tasks"). The deployed commit is `ff4adf02a89c37f3000ceec7aeadd99e7fc6a98e`, the merge of [PR #227](https://github.com/jdhart81/verge-common/pull/227) on `main`.

## What changed

- **`list_public_coops` and `get_public_coop` answer again on the hosted endpoint.** They read the public co-op list from `/api/network`. The gateway fetched it through the service's public address, which the app container cannot reach (connect timeout), so both tools failed after 10 seconds with every protocol version. Found while checking [#225](https://github.com/jdhart81/verge-common/pull/225) end to end. The gateway now sends that one public read straight to the in-container app: only `GET /api/network`, with no principal, cookie or authorization header, redirects refused, the caller's timeout kept.

No environment change and no schema change. The version stays 0.11.0.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `ff4adf02a89c37f3000ceec7aeadd99e7fc6a98e` on `main` |
| Previous production | `2be60f6092b2a0996230f1408f02def922f88b6e` on `main` |
| Source archive      | codeload tarball, SHA-256 `f1475a72f6280983c8cc68fd7eb5a84ce891a93917459b8c083de87efa0e6bc9`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261213-pubtools-ff4adf0`, `sha256:2dfe551c6af58c14abb64be241af3b36e8f2c9381f375baf827ef1b82c02c5f9`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `ff4adf02a89c37f3000ceec7aeadd99e7fc6a98e` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-pubtools-20261213T004709Z` (the `2be60f6` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-13T00-47-10-763Z-VzAHG3` at prep and `/backups/2026-12-13T00-49-03-258Z-MxqlcU` just before the switch; its restore check passed |
| Server receipt      | `/opt/vergecommon/deployments/pubtools-20261213T004709Z/` (root only) |
| Release script      | `/root/v0159-pubtools.sh`, a copy of `/root/v0158-mcpver.sh` with the expected production commit set to `2be60f6` and the run name changed |
| MCP Registry        | Not republished |

## Checks

- **Before release:** `npm test` 897 tests, all pass; the new gateway test PF1–PF2 fails without the change. Lint and typecheck clean. CI green on #227. Inside the production container, the internal app answered the exact request the fix sends (`GET /api/network`, forwarded-host headers, no Host) with 200 and the co-op list.
- **Stage (isolated, no network):** healthy at `ff4adf0`; anonymous `tools/list` 200 with only the public tools; `/woodland/` open.
- **On production, from outside:** anonymous `list_public_coops` → 200, not an error, Teakettle Woods and Mad River Valley Woods, 0.2–0.5 s (with `MCP-Protocol-Version` `2026-06-30` and `2025-11-25`); `get_public_coop` → 200, not an error; the `/mcp` browser page from #225 still 200.

## Not checked

- Whether other server-side reads of the service's own public address exist elsewhere; none were found in the MCP code.

## Rollback

On the server: `bash /root/v0159-pubtools.sh rollback 20261213T004709Z`. It restores `vergecommon-pre-pubtools-20261213T004709Z`, which runs `2be60f6`.

## Production baseline

**Completed 13 December 2026 at 00:49:19 UTC, observed live (`2026-12-13T00:49:19.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `ff4adf02a89c37f3000ceec7aeadd99e7fc6a98e` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `ff4adf02a89c37f3000ceec7aeadd99e7fc6a98e` |
