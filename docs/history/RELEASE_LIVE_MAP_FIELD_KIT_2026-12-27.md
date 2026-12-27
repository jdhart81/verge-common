# Release: the live land map and the field kit — 27 December 2026 (UTC)

**Deployed 27 December 2026 at 13:59:12 UTC (8:59 am in Vermont).** The deployed commit is `960c8c7fdea9a27df1b45ca8d3bfce4dc70ff4cb` on `main`, which carries [#341](https://github.com/jdhart81/verge-common/pull/341), [#345](https://github.com/jdhart81/verge-common/pull/345) and one receipt (#344). Deployed by Claude after the owner answered "yes continue as needed" to "Want me to merge #341 and #345 and deploy them to vergecommon.com?".

## What changed

- **Map** (`/map/`): a member's own land, land neighbors chose to show, the reviewed corridor, a street map or aerial photo, and adding land by tapping its corners.
- **Marks**: a member can mark trees, places, lines and areas. Only they can see them.
- `GET /api/map`, `POST /api/land`, `GET` and `POST /api/marks`, for the website and the phone apps. The apps are not in a store.
- Migration `0004_land_marks`: one new table. Erasure of an account removes its marks.
- The privacy page says what the map, a position and marks keep.

## What was checked

- Every CI check on the pull request's last commit passed, and `main` has the same files as that commit.
- On simulated phones before the merge: 21 iPhone journeys and 25 Android tests.
- Rehearsal on an offline copy of that day's backup: the new release added the table with every record kept and integrity `ok`, and the previous release then started and answered on the changed database.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit; launch gate 25 pass, 0 fail, 9 manual; signed out, `/map/` asks for a sign-in, `/api/map` and `/api/marks` answer 401, and a save is refused.

## Known and left

- The map and marks were not used in production with a real account, or on real land.
- The launch gate's certificate line was run from behind a proxy and shows the proxy's certificate. Read directly, the site's own runs to 16 February 2027.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `960c8c7fdea9a27df1b45ca8d3bfce4dc70ff4cb` on `main` |
| Previous production | `dc33d8f2b38b8df2066cd921065ebb687d45137f` on `main` |
| Source archive | SHA-256 `cee50a29ccf5df77c534ab1547146844e73979b02cfeda199d5776e4f6b410e9`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261227-fieldkit-960c8c7`, `sha256:e4b665193e53085764ff27f2469e81118bc8d95b847183c137dbd7f5dedc2df9` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-27T13-54-50-957Z-Zwlu9b`) and immediately before the switch (`/backups/2026-12-27T13-59-11-160Z-Wf8lmN`) |
| Rollback container | `vergecommon-pre-fieldkit-20261227T135450Z`, stopped, no restart policy |
| Release script | `/root/v0200-fieldkit.sh` (the previous release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0200-fieldkit.sh rollback 20261227T135450Z`. It returns to `dc33d8f`, which starts on the changed database. Marks saved since then stay in the table, unread.
