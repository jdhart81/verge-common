# Release: MCP serves newer protocol versions and a page for browser visits — 12 December 2026

**Deployed 12 December 2026 at 23:59:34 UTC**, on the owner's instruction ("you drive merge and deploy as needed"). The deployed commit is `2be60f6092b2a0996230f1408f02def922f88b6e`, the merge of [PR #225](https://github.com/jdhart81/verge-common/pull/225) on `main`.

## What changed

- **Newer protocol versions are served.** A well-formed `MCP-Protocol-Version` header (`YYYY-MM-DD`) later than the SDK's latest supported version (2025-11-25 with SDK 1.32.2) is settled to the latest one before the SDK sees it, and the response says so in `MCP-Protocol-Version`. Before, such clients were refused with 400 on every `tools/list` and `tools/call` (46 of 114 errors on 12 December). Malformed, over-long or too-old values are still refused.
- **A browser visit to `/mcp` gets a page.** `GET`/`HEAD` with `Accept: text/html` gets a short static page (no scripts or external resources, strict content security policy); `application/json`, `*/*` or no Accept gets the discovery JSON. `GET` with `Accept: text/event-stream` and `DELETE` still answer 405.
- **Counts.** `/mcp/stats` days gain `adjustments` (`protocol_version_settled`, `accept_completed`) and `method_detail.http_get_page` (a subset of `http_get`). Existing fields are unchanged.

No environment change and no schema change. The version stays 0.11.0.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `2be60f6092b2a0996230f1408f02def922f88b6e` on `main` |
| Previous production | `16743e1f19936071cb6f2aafbe5c919991a74b96` on `main` |
| Source archive      | codeload tarball, SHA-256 `bd5628a75212ef2add93cd83431e2099154aa9b021c60d1c333df2177399ff06`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261213-mcpver-2be60f6`, `sha256:d782d439b06a411640b7f0740f6f6db114417be80bd104eb8ca173ee6495b1a4`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `2be60f6092b2a0996230f1408f02def922f88b6e` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-mcpver-20261212T235807Z` (the `16743e1` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-12T23-58-08-311Z-YlSkcM` at prep and `/backups/2026-12-12T23-59-33-246Z-Z0WIP2` just before the switch; its restore check passed (database integrity ok) |
| Server receipt      | `/opt/vergecommon/deployments/mcpver-20261212T235807Z/` (root only) |
| Release script      | `/root/v0158-mcpver.sh`, a copy of `/root/v0157-itself.sh` with the expected production commit set to `16743e1` and the run name changed |
| MCP Registry        | Not republished |

## Checks

- **Before release:** `npm test` 896 tests, all pass; lint and typecheck clean. CI green on #225: `check`, `container`, `ios`, `imagery`, `gitleaks`.
- **Stage (isolated, no network):** healthy at `2be60f6`, version 0.11.0; anonymous `tools/list` 200 with only the public tools; `/woodland/` open.
- **On production, from outside:** `tools/list` with `MCP-Protocol-Version: 2026-06-30` → 200 and response header `2025-11-25`; `garbage` → 400; `2025-06-18` → 200 unchanged. `GET /mcp` with `text/html` → 200 page with the CSP; with `application/json` → 200 discovery JSON; with `text/event-stream` → 405; `DELETE` → 405. `/mcp/stats` shows the new `adjustments` and `http_get_page` fields.

## Not checked

- A real client on a newer protocol version (none was available to test with).
- Safari and Firefox rendering of the page.

## Rollback

On the server: `bash /root/v0158-mcpver.sh rollback 20261212T235807Z`. It restores `vergecommon-pre-mcpver-20261212T235807Z`, which runs `16743e1`.

## Production baseline

**Completed 13 December 2026 at 00:00:38 UTC, observed live (`2026-12-13T00:00:38.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `2be60f6092b2a0996230f1408f02def922f88b6e` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `2be60f6092b2a0996230f1408f02def922f88b6e` |
