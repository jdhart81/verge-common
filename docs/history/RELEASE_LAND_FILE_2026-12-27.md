# Release: a corridor map straight from the tool that made it — 27 December 2026 (UTC)

**Deployed 27 December 2026 at 21:20:05 UTC (4:20 pm in Vermont).** The deployed commit is `54052f0bc7fbbae7c895303d1fee45954cb4bfbc` on `main`, which carries [#347](https://github.com/jdhart81/verge-common/pull/347) and one receipt (#349). Deployed by Claude after the owner approved it by message.

## What changed

- `/woodland/` and the woodland map editor can receive a corridor map from the tool that opened the page (`lib/file-arrival.mjs`).
- No database change.

The matching pages went live the same day on dendriticforest.com (hdfm-framework #143, `d25d58b`).

## What was checked

- CI on `main` at this commit was green.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit; launch gate 25 pass, 0 fail, 9 manual; `/woodland/` set `data-land-file="ready"` in a real browser, with no page errors.

## Known and left

- Handing a file from dendriticforest.com to a real co-op was not tried in production.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `54052f0bc7fbbae7c895303d1fee45954cb4bfbc` on `main` |
| Previous production | `877584106809cbb0c382463a2560e9eb889b0546` on `main` |
| Source archive | SHA-256 `ddfa3e6aeaf7f75671c3e61870da63118599f920a87d4096ce7c9c5555f10300`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261227-landfile-54052f0`, `sha256:9c9c92d1f8066c502f71a4f02b284750c5fb29eeb729201cf2032f0829a568bd` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-27T21-17-58-221Z-HwSe03`) and immediately before the switch (`/backups/2026-12-27T21-20-03-876Z-PQVU5G`) |
| Rollback container | `vergecommon-pre-landfile-20261227T211757Z`, stopped, no restart policy |
| Release script | `/root/v0202-landfile.sh` (the previous release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0202-landfile.sh rollback 20261227T211757Z`. It returns to `8775841`. No data is affected.
