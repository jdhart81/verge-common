# Release: try without an account, a page policy on trial, five tabs — 8 December 2026

**Deployed 8 December 2026 at 01:41:23 UTC**, on the owner's instruction ("keep building as needed"). The deployed commit is `e2630915195592c8d775a3131354598afbd06ed7`, the merge of [PR #191](https://github.com/jdhart81/verge-common/pull/191) on `main`.

## What changed

- **Try it without an account** (`lib/try-plan.mjs`, `/try/`, TP1 to TP5). A visitor draws their woods and sees corridor sketches, worked out in the browser. Nothing is sent and nothing is stored unless they keep the sketch; then only the outline is held in the tab's session storage and offered once in the short start after sign-up. The home page's "Try a plan without an account" leads here instead of the older note-card planner, which stays at `/demo/`.
- **A Content-Security-Policy for the app's pages, on trial** (`self-hosted/page-policy.mjs`, SP1 to SP4). Report-only, so nothing can break. Scripts, frames, forms, plugins and the base address are held to this site; the only other hosts named are the three the maps already use. Inline scripts are still allowed, because the framework writes its start-up scripts inline.
- **Build tools updated**: cross-spawn 7.0.6 to 7.1.2 and terser 5.51.2 to 5.51.4 (`npm audit fix` without `--force`). Eight moderate advisories remain; each needs a breaking upgrade of a build tool.
- **The region question** (FX7) says plant lists exist for three regions and what works elsewhere.
- **Five tabs for a landowner alone** (`lib/coop-tabs.mjs`, TB1 to TB4): Plan my land, Parcels, Map & monitor, Members, Community. A co-op of two or more sees the working set as before. No tab is removed.
- Also carried: #190 (the previous release's receipt).

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `e2630915195592c8d775a3131354598afbd06ed7` on `main` |
| Previous production | `eec7b0b63eb9e5c5e1a117006f17dd3e8a076868` on `main` |
| Source archive      | codeload tarball, SHA-256 `77a0bd780c49cc31bb76243e4c32a298d5fbee6784cf889588df1e5b507c5896`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261208-batch-e263091`, `sha256:843b7f20132fa5df88fca8e8ee6902118b7bc32d8fe6f1d3fa56a51b3c7e0255`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `e2630915195592c8d775a3131354598afbd06ed7` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-batch-20261208T013819Z` (the `eec7b0b` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-08T01-38-19-907Z-51rAiG` at preparation, `/backups/2026-12-08T01-41-22-132Z-bKDpSp` just before the switch and `/backups/2026-12-08T01-41-40-176Z-Os1Lys` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/batch-20261208T013819Z/` (root only) |
| Release script      | `/root/v0143-batch.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `eec7b0b` and the run name changed; no other difference |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 79% used (17 GB free). Each release keeps its predecessor's image for rollback |

## Checks

- Before release: `npm test` 762 pass, 0 fail, after a clean `npm ci`; lint, typecheck and the self-hosted build clean; CI green on the pull request, and the merge commit has the same tree as the checked branch.
- Policy trial in a browser on a local build: nine public pages, sign-up, the short start with the map and the aerial photo, woods sketches with the photo, and five co-op tabs. No violation was reported.
- Staging: network none, no host ports, no secrets, empty data; healthy at `e263091`; anonymous `tools/list` returned exactly the five public tools.
- After the switch, from outside: `/healthz` ok at `e263091`; `/`, `/woodland/`, `/privacy/`, `/network/` and `/try/` return 200; the pages carry `content-security-policy-report-only`; anonymous `tools/list` returns five tools. From inside the app container the design service answers.
- **On production, in a browser, signed out:** five public pages, then the home page's link to `/try/`, the map, the aerial photo, four taps ("4 corners, about 61.1 acres (24.7 hectares)") and the corridor sketches. No script error, no policy report, no request other than GETs, and session storage stayed empty.

## Not checked

- "Keep this sketch" and the short start were not used on production; they need an account there. They were run on a local build.
- The policy reports only to the visitor's own browser console; there is no collection point, so a violation on a screen not visited in the trial would go unseen. It is not binding yet.

## Rollback

On the server: `bash /root/v0143-batch.sh rollback 20261208T013819Z`. It restores `vergecommon-pre-batch-20261208T013819Z`, which runs `eec7b0b`. The policy alone can be turned off with `VERGE_PAGE_POLICY=0`.

## Production baseline

**Completed 8 December 2026 at 01:41:29 UTC, observed live (`2026-12-08T01:41:29.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `e2630915195592c8d775a3131354598afbd06ed7` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `e2630915195592c8d775a3131354598afbd06ed7` |
