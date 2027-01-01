# Release receipt: an open door (1 January 2027, UTC)

**Deployed 1 January 2027 at 01:47:38 UTC (8:47 pm on 31 December in Vermont)**, on the owner's instruction to merge and deploy. The deployed commit is `9a091eff275c7e0e95842bb1038ba8a43ff0fac9` on `main`: [#374](https://github.com/jdhart81/verge-common/pull/374), [#377](https://github.com/jdhart81/verge-common/pull/377) and [#378](https://github.com/jdhart81/verge-common/pull/378).

## After the switch

- Launch gate: 25 pass, 0 fail, 9 manual.
- `/`, `/landscape/`, `/try/`, `/network/` and `/valley/` answered 200. On a phone-sized screen "Happening now" showed the public co-ops' own posts, all three layers opened, and "No land here? Join in anyway" opened. Nothing was submitted.
- No error in the server's log in the first minutes.

## Checks before the switch

- 1,239 website tests, types and lint on the merged commit. Its code checks on GitHub were green; GitHub's own package updater job failed there, which checks no code.
- On simulated phones, the new person's walk, the front door, a shared link and picking a part, on both; on iPhone also finding and reporting a co-op, and an account from start to deletion; on Android also a steward hearing of growth.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `9a091eff275c7e0e95842bb1038ba8a43ff0fac9` on `main` |
| Previous production | `4694428e59510c84fda2b4b425724692c3b641fa` on `main` |
| Source archive | SHA-256 `7c0629e3db438d9e743d07381dde854e4965bfda3b8402b8df04defa03ffcb72`, computed independently and matched on the server before the build |
| Image | `vergecommon:20270101-opendoor-9a091ef`, `sha256:7abcc8637f4b34bc2654305e5da84d8058717152d5d4fe503a66f31a16bbf43f` |
| Backups | Restore check passed at preparation and again right before the switch (`/backups/2027-01-01T01-47-37-931Z-vFUJBk`) |
| Stage | No network, empty data: healthy, anonymous tools unchanged, `/woodland/` open |
| Rollback container | `vergecommon-pre-opendoor-20270101T013714Z`, stopped, no restart policy |
| Release script | `/root/v0211-opendoor.sh` (the previous release's script with the release name and the expected previous commit; no setting changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

`bash /root/v0211-opendoor.sh rollback 20270101T013714Z`. No database change.
