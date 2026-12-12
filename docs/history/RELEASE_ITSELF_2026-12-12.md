# Release: the app grows itself — 12 December 2026

**Deployed 12 December 2026 at 20:04:05 UTC**, on the owner's instruction ("the app needs to grow itself", with the standing "merge and deploy as needed"). The deployed commit is `16743e1f19936071cb6f2aafbe5c919991a74b96`, the merge of [PR #223](https://github.com/jdhart81/verge-common/pull/223) on `main`.

## What changed

- **Every landowner can start their town's co-op (GS1–GS4).** A landowner starting alone now chooses, with neither answer picked for them, between a public co-op for their town or valley and keeping it private. Public makes "<Town> Woods": public, open to neighbors straight away, with a short link `/v/<town>-woods` when that name is free. Their land and name stay private. A taken link is skipped; a failed public step says the co-op is still private, and the land stays saved.
- **The founder invites first (GS5).** A founder with land in a public co-op is offered "Invite the neighbors next to your land".
- **Public co-ops can be found (GS6, GS7).** Each public co-op page has its own title, description and canonical address, made only from its public name, region and introduction. `/sitemap-coops.xml` lists public co-ops whose profile passed moderation and that have no operator restriction. `robots.txt` and `llms.txt` point to it, and `llms.txt` names the no-account try as a landowner's first step.

No environment change and no schema change. The version stays 0.11.0.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `16743e1f19936071cb6f2aafbe5c919991a74b96` on `main` |
| Previous production | `8f133492219372b976ead89536e5fa9cb0f0b3b5` on `main` |
| Source archive      | codeload tarball, SHA-256 `6d76aa5eef0d9ebf63563921e211f21c644a93b5cf99e5873fd7933feb502e6c`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261212-itself-16743e1`, `sha256:e8423da85e467c046f9f6e1bfd2894feb1628abe99ea2141a486e25511bb3966`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `16743e1f19936071cb6f2aafbe5c919991a74b96` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-itself-20261212T200320Z` (the `8f13349` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-12T20-04-03-307Z-d9jova` just before the switch and `/backups/2026-12-12T20-09-01-095Z-2feepO` after it; the restore check after the switch passed (database integrity ok, 12 workspaces, 3 accounts) |
| Server receipt      | `/opt/vergecommon/deployments/itself-20261212T200320Z/` (root only) |
| Release script      | `/root/v0157-itself.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `8f13349` and the run name changed |
| MCP Registry        | Not republished |

## Checks

- **Before release:** `npm test` 890 tests, all pass after three earlier assertions were updated on purpose for the new choice; lint and typecheck clean; self-host build. CI green on #223: `check`, `container`, `ios`, `imagery`, `gitleaks`.
- **Walked on a local build with a synthetic landowner:** the start button stayed off until a choice was made; choosing public with "Moretown" made Moretown Woods, public, open, `/v/moretown-woods`, with the land saved and private; the next step was the invite; the public page's title and description were its own; the sitemap listed it.
- **On production, from outside:** `/sitemap-coops.xml` lists the two public co-ops; the Teakettle Woods page title is "Teakettle Woods: a conservation co-op in Columbia Falls and Teakettle Mountain, Montana · VergeCommon".

## Not checked

- Safari and Firefox.
- A real landowner choosing public on production.
- Search engine pickup of the new sitemap.

## Rollback

On the server: `bash /root/v0157-itself.sh rollback 20261212T200320Z`. It restores `vergecommon-pre-itself-20261212T200320Z`, which runs `8f13349`.

## Production baseline

**Completed 12 December 2026 at 20:04:09 UTC, observed live (`2026-12-12T20:04:09.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `16743e1f19936071cb6f2aafbe5c919991a74b96` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `16743e1f19936071cb6f2aafbe5c919991a74b96` |
