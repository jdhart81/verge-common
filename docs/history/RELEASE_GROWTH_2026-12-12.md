# Release: neighbors bring neighbors, and MCP error kinds — 12 December 2026

**Deployed 12 December 2026 at 01:56:17 UTC**, on the owner's instruction ("merge and deploy as needed"). The deployed commit is `7017eb135c2468334c38efd4c001df071405f6bc`, the merge of [PR #216](https://github.com/jdhart81/verge-common/pull/216) on `main`, which also carries [PR #217](https://github.com/jdhart81/verge-common/pull/217).

## What changed

**Self-serve growth (#216):**
- **Open joins (OJ1 to OJ11).** Stewards of a public co-op choose **Who can join**: a steward approves each request (the default), or anyone joins straight away, up to 20 a day. Past that, requests wait. Private, archived and restricted co-ops always ask. Stewards are told "{name} joined" and can remove anyone. MCP cannot change it.
- **Invite on join (WJ1 to WJ4).** Right after joining a public co-op, a member's next step is to invite the neighbors next to their land. The message tells the truth about the join policy and uses the short link. Where both the corridor map and the member's own outline are reviewed, the card names which sides of their land the corridor runs on past. That is computed in the browser from those two shapes only.
- **Member card (PC5) and town post (TP1 to TP4).** Any member of a public co-op prints a card or copies a ready post for their own town forum. The app posts nothing.

**MCP (#217):**
- Clients that send `Accept: application/json` only, `*/*` or no Accept are answered (before: 406). `text/html` still gets 406.
- The server declares resources and prompts and lists none.
- `/mcp/stats` days gain `error_kinds` (fixed keys that sum to `errors`) and `method_detail`. Existing fields are unchanged.
- A token refused by the gateway is counted as `unauthorized` (closes #80). A 429 passes through as 429.

No environment change and no schema change: the join policy lives in each co-op's versioned state, and every existing co-op stays on approval. The version stays 0.11.0.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `7017eb135c2468334c38efd4c001df071405f6bc` on `main` |
| Previous production | `c205ab76f44a70178496328d0e6b9d392568d477` on `main` |
| Source archive      | codeload tarball, SHA-256 `7434afbc92cfa074c3dd9c8c58e0844f60a7648cdba3d02d45c75750a65f2db8`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261212-growth-7017eb1`, `sha256:86059ca33c4db894852ed2f1bd5f2eda0a3065d1efbc29b9d7d58b52468d31ad`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `7017eb135c2468334c38efd4c001df071405f6bc` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the four Pro settings and every other name (36) unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-growth-20261212T015535Z` (the `c205ab7` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-12T01-55-35-853Z-SleP7q` at preparation, `/backups/2026-12-12T01-56-16-707Z-iTo3uY` just before the switch and `/backups/2026-12-12T01-58-30-900Z-G3bxCF` after it; restore checks passed (after the switch: database integrity ok, 12 workspaces, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/growth-20261212T015535Z/` (root only) |
| Release script      | `/root/v0154-growth.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `c205ab7` and the run name changed |
| MCP Registry        | Not republished |
| Server disk         | 80% used |

## Checks

- Before release: `npm test` on the merged `main` 870 pass, 0 fail; lint and typecheck clean; CI green on `main` (`check`, `container`, `ios`, `imagery`, `gitleaks`).
- Isolated stage: no network, no ports, no secrets, empty data; health ok on `7017eb1`; anonymous `tools/list` 200 with the five public tools; `/woodland/` open.
- **On production, from outside:**
  - `initialize` with `Accept: application/json` gave 200, with no Accept 200, and with `Accept: text/html` 406.
  - `resources/list` returned `{"resources":[]}` and `prompts/list` returned `{"prompts":[]}`.
  - `GET /mcp` gave 405, and a made-up bearer token gave 401.
  - In `/mcp/stats` for the day, the `error_kinds` sum (12) equals `errors` (12). The bad token counted as `unauthorized`, and today's errors from before the switch folded into `other`. `method_detail` counts `notifications/initialized`, `resources/list`, `prompts/list` and `http_get`.
- Mad River Valley Woods' public page has no `joinPolicy` (approval, the default), and its short link is unchanged.

## Not checked

- An open join on a real co-op; no co-op has chosen it yet.
- The invite-on-join step and corridor sides with a real member's reviewed outline.
- Printing the member card from Safari and Firefox.

## Rollback

On the server: `bash /root/v0154-growth.sh rollback 20261212T015535Z`. It restores `vergecommon-pre-growth-20261212T015535Z`, which runs `c205ab7`. A co-op that chose open joins keeps the setting in its state, and the older build ignores it (every join waits for approval).

## Production baseline

**Completed 12 December 2026 at 01:56:22 UTC, observed live (`2026-12-12T01:56:22.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `7017eb135c2468334c38efd4c001df071405f6bc` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `7017eb135c2468334c38efd4c001df071405f6bc` |
