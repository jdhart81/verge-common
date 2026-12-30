# Release receipt: landscape anywhere (30 December 2026, UTC)

**Deployed 30 December 2026 at 01:25:14 UTC (8:25 pm on 29 December in Vermont)**, on the owner's instruction to merge and deploy. The deployed commit is `bc9f986bb1677d9e641377c51ca98e840642c9e2` on `main`, the merge of [#370](https://github.com/jdhart81/verge-common/pull/370).

## After the switch

- Launch gate: 25 pass, 0 fail, 9 manual.
- On the live site: 3D and the map both opened; two towns with a co-op each led to it; Honolulu, which cannot be drawn, offered the map; Ames, Iowa, asked for the first time, was drawn within a minute.
- `/valley/`, which the phone apps already out use, still opens the page.
- Starting and joining a co-op from the map were walked on a private copy, not on production.

## Checks before the merge

- 1,197 website tests, types, lint, build. The checks on the pull request were green.
- On simulated phones: the front door, the map and photo, a town with no drawing, no signal and picking a part, on both. Three more iPhone journeys. The other journeys were not run again.
- The same request to start a co-op sent twice at once made one co-op, refused requests made nothing, and no private land name or exact place was in a public answer.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `bc9f986bb1677d9e641377c51ca98e840642c9e2` on `main` |
| Previous production | `fac3726bc96cacb40c98a4c1c0ecca99f8330591` on `main` |
| Source archive | SHA-256 `c105228bfe8af94e7cebf1097a381f0d6c7d2ab6069496fc7eebe6ef9dca0ee5`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261230-landscape-bc9f986`, `sha256:0a8d99224f2f97afab64b7a96d7493fde5bdf862ccf0657816c4e680fb29053c` |
| Backups | Restore check passed at preparation and again right before the switch (`/backups/2026-12-30T01-25-13-019Z-TZHwQs`) |
| Stage | No network, empty data: healthy, anonymous tools unchanged, `/woodland/` open |
| Rollback container | `vergecommon-pre-landscape-20261230T012358Z`, stopped, no restart policy |
| Release script | `/root/v0209-landscape.sh` (the previous release's script with the release name and the expected previous commit; no setting changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

`bash /root/v0209-landscape.sh rollback 20261230T012358Z`. No database change. Drawings are files beside the database; the version before leaves them alone.
