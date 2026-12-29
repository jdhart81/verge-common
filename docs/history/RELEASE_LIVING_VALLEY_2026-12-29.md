# Release receipt: the living valley (29 December 2026)

**Deployed 29 December 2026 at 14:01:24 UTC (9:01 am in Vermont)**, on the owner's instruction to test end to end first, then merge and deploy. The deployed commit is `1cebc4251467b0067ede1b86fa53a067f12108f3` on `main`, the merge of [#363](https://github.com/jdhart81/verge-common/pull/363).

## After the switch

- Launch gate: 25 pass, 0 fail, 9 manual.
- The public co-op that already named a Flathead town had its valley drawn within a minute, with nobody pressing anything. The co-op with a reviewed plan still shows that plan.
- Both valleys were looked at on the live site, signed out. Home, network, try, map, workspace and privacy pages answered 200. Signed-in screens were walked on a private copy, not on production.

## The nightly town plan job

`vergecommon-town-plans.timer` was installed and turned on (06:40 UTC). It runs in a container of its own: 2,200 MB of memory, one processor, the data folder only, no secrets. Its first run made one draft plan in under five minutes, while the site stayed healthy. The service file in this repository was changed after the deployed commit, to leave out the secrets and backup folders and the app's health check; the server runs the changed one.

## Checks before the merge

- 1,176 website tests, types, lint, build.
- A walk on a private copy: a steward opened a co-op and named the town; the valley was there after 60 seconds; three neighbors added land, were asked before anything was shown, and marked what they know; a visitor saw shapes and no names; a member could not open the town page and a steward could. A second co-op in Vermont beside it got its own valley.
- The draft plan files were searched for the co-ops' and members' names: none.
- The same image made the plan on the production server, apart from live data, before the switch.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `1cebc4251467b0067ede1b86fa53a067f12108f3` on `main` |
| Previous production | `1bafff6fe3c2dab5dc8b3e621634fc6645fa4b4d` on `main` |
| Source archive | SHA-256 `b5a7a7cf34b1ddd72d22ffe2bea79d16bc4a0dedb4d26aece8f07754527f43d6`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261229-living-1cebc42`, `sha256:6bdfdf046229c974c3cb6856279945a06f6d79f7006263e43398b72c3a0f4ba6` |
| Backups | Restore check passed at preparation (`/backups/2026-12-29T13-52-23-192Z-wIJdk6`); the release script checks another right before the switch |
| Stage | No network, empty data: healthy, anonymous tools unchanged, `/woodland/` open |
| Rollback container | `vergecommon-pre-living-20261229T135222Z`, stopped, no restart policy |
| Release script | `/root/v0207-living.sh` (the previous release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

`systemctl disable --now vergecommon-town-plans.timer`, then `bash /root/v0207-living.sh rollback 20261229T135222Z`. No database change. Valley drawings and draft plans are files beside the database; the version before leaves them alone.
