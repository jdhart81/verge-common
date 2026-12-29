# Release receipt: the front door (29 December 2026)

**Deployed 29 December 2026 at 20:36:37 UTC (3:36 pm in Vermont)**, on the owner's instruction to merge and deploy. The deployed commit is `fac3726bc96cacb40c98a4c1c0ecca99f8330591` on `main`, the merge of [#368](https://github.com/jdhart81/verge-common/pull/368), with [#365](https://github.com/jdhart81/verge-common/pull/365) and [#366](https://github.com/jdhart81/verge-common/pull/366) before it. #368 replaced #367.

## After the switch

- Launch gate: 25 pass, 0 fail, 9 manual.
- The front door and a close look at one place were seen on the live site: the valley, the town names and the aerial photo all came.
- A town inside the reviewed valley, and a town of the Flathead co-op, each lead to the co-op that is there. No second co-op is offered.
- One setting was added: `VERGE_VALLEYS_AHEAD=all`, so the server draws every town it can, one at a time, while more than 6 GB of disk are free.
- Adding a part and starting a co-op were walked on a private copy, not on production.

## Checks before the merge

- 1,184 website tests, types, lint, build. The checks on the pull request were green.
- Both phone apps: all 31 Android journeys and every iPhone journey passed on simulated phones, some after fixes and a rerun.
- The same request to start a co-op sent twice at once made one co-op, and refused requests made nothing.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `fac3726bc96cacb40c98a4c1c0ecca99f8330591` on `main` |
| Previous production | `1cebc4251467b0067ede1b86fa53a067f12108f3` on `main` |
| Source archive | SHA-256 `b965ddc9a57b3bab5ba427a9a3af09061fe665acd83e16801d9e0599600ca594`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261229-frontdoor-fac3726`, `sha256:e1c2a55851c469f6c5cf680dfb034450e8448e86e8ce981467a504240aa2251b` |
| Backups | Restore check passed at preparation and again right before the switch (`/backups/2026-12-29T20-36-36-156Z-kS1tmn`) |
| Stage | No network, empty data: healthy, anonymous tools unchanged, `/woodland/` open |
| Rollback container | `vergecommon-pre-frontdoor-20261229T203251Z`, stopped, no restart policy |
| Release script | `/root/v0208-frontdoor.sh` (the previous release's script with the release name, the expected previous commit and the one new setting) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

`bash /root/v0208-frontdoor.sh rollback 20261229T203251Z`. No database change. Valley drawings are files beside the database; the version before leaves them alone.
