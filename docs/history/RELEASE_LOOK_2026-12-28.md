# Release: a warmer look — 28 December 2026 (UTC)

**Deployed 28 December 2026 at 12:22:54 UTC (7:22 am in Vermont).** The deployed commit is `7c975dbd31dc7c7a37c68dd7f3c1bb6088d09291` on `main`, which carries [#354](https://github.com/jdhart81/verge-common/pull/354), one change to the code of conduct (#353) and one receipt (#352). Deployed by Claude after the owner approved it by message.

## What changed

- Home on the website shows the valley, neighbors' letters in color, date tiles and a green card for the next step and for a neighbor who joined.
- The progress picture has hills at its foot.
- The rules are LK1 to LK5 in [docs/LOOK.md](../LOOK.md). No database change, and nothing works differently.
- The same commit carries the look of both phone apps, which are not in a store.

## What was checked

- The pull request's last commit passed CI. `main` has the same files as that commit.
- 1,135 website tests. All 25 iPhone walks and all 29 Android device tests passed on simulated devices over several runs: walks that failed were fixed and run again, not the whole set in one go. iPhone was also walked in dark mode, with very large text and on iPad.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit; launch gate 25 pass, 0 fail, 9 manual.

## Known and left

- Home was looked at with a sample account on a test server, not with a real account in production. Not tried on a real phone.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `7c975dbd31dc7c7a37c68dd7f3c1bb6088d09291` on `main` |
| Previous production | `6299cb9f634ec3aa26258b40a5e7d2d00606df93` on `main` |
| Source archive | SHA-256 `78a691046056c28748092ed55a920e629caf1f8c58e03ce88d1b132cf57a53ef`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261228-warmth-7c975db`, `sha256:a3bc12cc4557793e43c7d4fcd687148fdbb0332e337939b548bba1a2a79abdfe` |
| Backups | Restore checks passed at preparation and immediately before the switch (`/backups/2026-12-28T12-22-52-906Z-P3PAUv`) |
| Rollback container | `vergecommon-pre-warmth-20261228T121826Z`, stopped, no restart policy |
| Release script | `/root/v0204-warmth.sh` (the previous release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0204-warmth.sh rollback 20261228T121826Z`. It returns to `6299cb9`. No data is affected.
