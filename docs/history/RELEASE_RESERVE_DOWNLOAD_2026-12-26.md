# Release: the reserve record as one file — 26 December 2026

**Deployed 26 December 2026 at 02:53:28 UTC.** The deployed commit is `e30c1a57305b6524aa26e001d08f3c4e97ce7383` on `main`, which carries [#325](https://github.com/jdhart81/verge-common/pull/325). Built, merged and deployed by Claude in the owner's DFM project on his instruction ("continue the build as needed").

## What changed

- **A steward can download a project's reserve record** (`lib/reserve-record.mjs`, rule RR8; a button on the reserve record card once there is a reading). The file, `vergecommon-reserve-record/1`, holds the readings, where the record stands, the measure and the rule.
- **It carries a SHA-256 of its own contents**, over JSON with every object's keys in order, so a reader can tell if the file was altered after download.
- It holds no woodlot, member, map line, record id or project id.
- The file is made in the browser from what the steward already sees. No new server route, nothing new stored, no migration.
- #324 (a receipt) is also in this commit; it changes documents only.

## What was checked

- 1,057 unit tests (2 new), lint and typecheck; every CI check on #325 passed.
- Browser, locally on a self-hosted build of this code: context-parcels, 18 steps; the reserve step now downloads the file, recomputes its checksum and confirms a member is not offered the button.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit three times; launch gate 25 pass, 0 fail, 9 manual; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` returned 200.

## Known and left

- Not seen on a signed-in page on production. No co-op on production has recorded a reading, so no real file has been downloaded.
- The checksum shows the file was not changed after download. It does not show who made it: anyone can write a file in this form with a matching checksum. A reviewer who needs to know a record is the co-op's should be shown it on the co-op's own page.
- Not checked in Firefox or Safari.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `e30c1a57305b6524aa26e001d08f3c4e97ce7383` on `main` |
| Previous production | `c9ee07c24da5c5f8762be97841214ea6a3e45a40` on `main` |
| Source archive | SHA-256 `761f1db5a03d927b5134075c10bc92862b96dc004fa67259475da53ccfe1f9d1`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261226-download-e30c1a5`, `sha256:7d4051a2d07c1dbf1538bdfe70bf6de069a6987ef093c35862d039555c81497f` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-26T02-45-46-256Z-fDmcTu`) and immediately before the switch (`/backups/2026-12-26T02-53-27-857Z-mfRnOa`) |
| Rollback container | `vergecommon-pre-reserve-20261226T024545Z`, stopped, no restart policy |
| Release script | `/root/v0194-download.sh` (deployment folder `reserve-20261226T024545Z`; the script kept the earlier release's folder prefix) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0194-download.sh rollback 20261226T024545Z`. Nothing stored differs between the two versions.
