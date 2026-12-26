# Release: the Terms name Viridis North LLC from January 15, 2027 — 26 December 2026

**Deployed 26 December 2026 at 14:11:50 UTC.** The deployed commit is `c955917b1b18e8147ae0595bdab91e548a90fa12` on `main`, which carries [#320](https://github.com/jdhart81/verge-common/pull/320). The owner approved this deployment by commit on 26 December 2026. Deployed by Claude.

## What changed

- **Terms:** effective January 15, 2027, Viridis North LLC (Montana) operates VergeCommon. Until then Viridis LLC (Vermont) does, under the terms dated September 28, 2026.
- **Notice:** the public footers link to the change. It went up 20 days before the date; the Terms promise at least 14.
- New accounts are recorded against terms version `2027-01-15`. Members with an account are not asked to accept again.
- Privacy, support and trademark wording name the new company.
- #326 and #327 (receipts) are also in this commit; they change documents only. `main` had moved past it by #329, a history note, which did not ship.

## What was checked

- CI on the commit passed.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit three times; launch gate 25 pass, 0 fail, 9 manual.
- `/terms/` says "Effective January 15, 2027" and names Viridis North LLC. The notice is in the footer of `/` and `/privacy/` and links to the Terms.
- `/woodland/`, `/try/`, `/network/`, `/support/`, `/support-project/` and `/account` returned 200.

## Known and left

- The text assumes the owner signs an assignment from Viridis LLC to Viridis North LLC before January 15, 2027. The page does not transfer the agreements by itself.
- Workspace and account pages do not show the notice.
- Remove the footer notice after the change has applied.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `c955917b1b18e8147ae0595bdab91e548a90fa12` on `main` |
| Previous production | `e30c1a57305b6524aa26e001d08f3c4e97ce7383` on `main` |
| Source archive | SHA-256 `19f15c0b56e99358680ec0010a8e73dab36738043ea4b9ba1be1879bb6ab5822`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261226-operator-c955917`, `sha256:0f448d463c20c4e9f2ccde84cc1b83611bffa6f0fad5618a1a4e9edf1ab4a8c0` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-26T14-07-45-927Z-CCmySE`) and immediately before the switch (`/backups/2026-12-26T14-11-49-130Z-Zn5us7`) |
| Rollback container | `vergecommon-pre-operator-20261226T140745Z`, stopped, no restart policy |
| Release script | `/root/v0195-operator.sh` |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0195-operator.sh rollback 20261226T140745Z`. Nothing stored differs between the two versions, but going back after January 1, 2027 would break the 14-day notice, and the date would have to move.
