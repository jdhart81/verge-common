# Release: slope, contours and where water gathers — 27 December 2026 (UTC)

**Deployed 27 December 2026 at 19:43:51 UTC (2:43 pm in Vermont).** The deployed commit is `877584106809cbb0c382463a2560e9eb889b0546` on `main`, which carries [#348](https://github.com/jdhart81/verge-common/pull/348) and one receipt (#346). Deployed by Claude after the owner answered "yes merge and deploy as needed" to "Want me to merge #348 and deploy it to vergecommon.com?".

## What changed

- **Slope and water** on the map (`/map/`): for land the member recorded, contours, where water would gather, the average and steepest slope and the heights. Read off a public terrain model, not a survey.
- `GET /api/land/terrain`, for the website and the phone apps. The apps are not in a store.
- The privacy page says what is asked of Amazon's public elevation map, and that no name, internet address or outline is sent.
- No database change.

## What was checked

- Every CI check on the pull request's last commit passed (one Android job was run again after a public download site answered "too many requests"), and `main` has the same files as that commit.
- On simulated phones before the merge: the map, marks, saved area and slope walks on Android, and the map, marks and slope walks on iPhone.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit; launch gate 25 pass, 0 fail, 9 manual; signed out, `/api/land/terrain` answers 401. The production container could read an elevation tile (checked before this release).

## Known and left

- Slope and water was not used in production with a real account, or compared with a survey on the ground. Nine points on one hillside were within 4.5 metres of the US Geological Survey's point service.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `877584106809cbb0c382463a2560e9eb889b0546` on `main` |
| Previous production | `960c8c7fdea9a27df1b45ca8d3bfce4dc70ff4cb` on `main` |
| Source archive | SHA-256 `0e54853194779a25b6cb0f3e440ffe20e911baade7afee1041be1e8257131703`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261227-slopewater-8775841`, `sha256:29e7a66ea1756f7484d192b2deb89ad91025ebb19bc99b6e3fb54c13a3729b76` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-27T19-40-47-043Z-YQptQy`) and immediately before the switch (`/backups/2026-12-27T19-43-50-862Z-4PY8gb`) |
| Rollback container | `vergecommon-pre-slopewater-20261227T194046Z`, stopped, no restart policy |
| Release script | `/root/v0201-slopewater.sh` (the previous release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0201-slopewater.sh rollback 20261227T194046Z`. It returns to `960c8c7`. No data is affected.
