# Release: news, links and pictures that bring in the next neighbor — 27 December 2026 (UTC)

**Deployed 27 December 2026 at 21:35:49 UTC (4:35 pm in Vermont).** The deployed commit is `6299cb9f634ec3aa26258b40a5e7d2d00606df93` on `main`, which carries [#350](https://github.com/jdhart81/verge-common/pull/350) and one receipt (#351). Deployed by Claude after the owner approved it by message.

## What changed

- **Share our progress** on Home: a picture of a co-op's own totals.
- The map says which sides of a member's reviewed land the corridor runs on past, to that member only.
- `GET /api/news`, for the phone apps' own notifications.
- `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json`, so co-op links can open the apps. The apps are not in a store.
- A co-op pauses at 9,000 changes. It used to run out of bytes near 1,200.
- The privacy page describes the notifications. No database change.

## What was checked

- Every CI check on the pull request's last commit passed, and `main` has the same files as that commit.
- 1,130 website tests before the last merge of main; all 24 iPhone journeys and 29 Android device tests on simulated phones.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit; launch gate 25 pass, 0 fail, 9 manual; signed out, `/api/news`, `/api/share` and `/api/map` answer 401; both link files answer 200; Apple's own copy of its file is right.

## Known and left

- Minutes after the switch, Google's link checker still answered with the 404 from before the release. Check it again before the Android app is submitted.
- Not used in production with a real account. Links and notifications not tried on a real phone.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `6299cb9f634ec3aa26258b40a5e7d2d00606df93` on `main` |
| Previous production | `54052f0bc7fbbae7c895303d1fee45954cb4bfbc` on `main` |
| Source archive | SHA-256 `9fab8c93c68ed5e933673a6a5210a9e91ecb670ce9b2c8575822d7cdf69053c3`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261227-viralloop-6299cb9`, `sha256:cdac11c0eedaec7aaac144df6dbdcae6e8434ae2c707b7314516063deb9ff1c9` |
| Backups | Restore checks passed at preparation and immediately before the switch (`/backups/2026-12-27T21-35-48-850Z-7QFPlX`) |
| Rollback container | `vergecommon-pre-viralloop-20261227T213316Z`, stopped, no restart policy |
| Release script | `/root/v0203-viralloop.sh` (the previous release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0203-viralloop.sh rollback 20261227T213316Z`. It returns to `54052f0`. No data is affected.
