# Release receipt: the valley on tall screens (29 December 2026)

**Deployed 29 December 2026 at 00:15:42 UTC (7:15 pm on 28 December in Vermont).** The deployed commit is `1bafff6fe3c2dab5dc8b3e621634fc6645fa4b4d` on `main`, which carries [#361](https://github.com/jdhart81/verge-common/pull/361), the build number and listing drafts of the store packages (#359, #360) and one receipt (#358).

## After the switch

- Launch gate: 25 pass, 0 fail, 9 manual.
- Looked at on the live site at iPad size, held upright: the valley draws and the panel is clear of the land. The far edge of a long valley can still run past the left of the opening view.

## Checks before the merge

- 1,149 website tests. The view was drawn at six screen sizes before and after.
- The iPad walk and the large Android tablet walk passed on simulators with this version. Not tried on a real tablet.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `1bafff6fe3c2dab5dc8b3e621634fc6645fa4b4d` on `main` |
| Previous production | `da2241f1c7da3b11219385a7aee59843ad36caf0` on `main` |
| Source archive | SHA-256 `a13af99d2537c3ed00292bf3e5cdcbf4ac62d595eac4637afb71ef3838fcbae9`, computed independently and compared after the build, before the switch |
| Image | `vergecommon:20261229-tallview-1bafff6`, `sha256:f21b54816ed619ac5f4d8cf7783a7f57cc304c58748d4d54fff6059027bf6c78` |
| Backups | Restore checks passed at preparation and immediately before the switch (`/backups/2026-12-29T00-15-41-717Z-Y8qH9D`) |
| Stage | No network, empty data: healthy, anonymous tools unchanged, `/woodland/` open |
| Rollback container | `vergecommon-pre-tallview-20261229T001348Z`, stopped, no restart policy |
| Release script | `/root/v0206-tallview.sh` (the previous release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

`bash /root/v0206-tallview.sh rollback 20261229T001348Z`. No data format changed.
