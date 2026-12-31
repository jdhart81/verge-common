# Release receipt: three layers, the second neighbor, the try example (31 December 2026, UTC)

**Deployed 31 December 2026 at 02:20:08 UTC (9:20 pm on 30 December in Vermont)**, on the owner's instruction to merge and deploy. The deployed commit is `4694428e59510c84fda2b4b425724692c3b641fa` on `main`: [#372](https://github.com/jdhart81/verge-common/pull/372), [#373](https://github.com/jdhart81/verge-common/pull/373) and [#375](https://github.com/jdhart81/verge-common/pull/375).

## After the switch

- Launch gate: 25 pass, 0 fail, 9 manual.
- `/`, `/landscape/`, `/try/` and `/valley/` (which the phone apps already out use) answered 200. On the live landscape page all three layers opened.
- The server began gathering what lies around each landscape from public maps, one at a time in the background. Until a landscape is done its page works with plainer words. `VERGE_AROUND=0` turns this off.

## Checks before the merge

- 1,225 website tests, types, lint and build on exactly the content that was merged. The checks on every pull request were green.
- On simulated phones: the front door, a shared link and picking a part, on both; on Android also a steward hearing of growth.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `4694428e59510c84fda2b4b425724692c3b641fa` on `main` |
| Previous production | `bc9f986bb1677d9e641377c51ca98e840642c9e2` on `main` |
| Source archive | SHA-256 `d8a9077ae0e017e1a13e3ba64ed3a0ff89aba53d0ce201508c20ae9b1ba31011`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261231-threelayers-4694428`, `sha256:aa724eaf9983570bfa2d020ed78e15c258fb4abb4e7b0da10d902047af861fda` |
| Backups | Restore check passed at preparation and again right before the switch (`/backups/2026-12-31T02-20-06-879Z-T9pann`) |
| Stage | No network, empty data: healthy, anonymous tools unchanged, `/woodland/` open |
| Rollback container | `vergecommon-pre-threelayers-20261231T021651Z`, stopped, no restart policy |
| Release script | `/root/v0210-threelayers.sh` (the previous release's script with the release name and the expected previous commit; no setting changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

`bash /root/v0210-threelayers.sh rollback 20261231T021651Z`. No database change. What was gathered is files beside the drawings; the version before leaves them alone.
