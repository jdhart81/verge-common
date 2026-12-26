# Release: the reserve record — 26 December 2026

**Deployed 26 December 2026 at 02:18:49 UTC.** The deployed commit is `c9ee07c24da5c5f8762be97841214ea6a3e45a40` on `main`, which carries [#323](https://github.com/jdhart81/verge-common/pull/323). Built, merged and deployed by Claude in the owner's DFM project on his instruction ("keep building as needed").

## What changed

- **The reserve record for woodland projects** (`lib/reserve-record.mjs`, rules RR1 to RR7; a card in the woodland panel). Once a year a steward records how much of the kept ground works as one piece. The server takes the reading from the reviewed layers with the engine's `connectedArea`; no number comes from the person who records it.
- **A reading stands.** One a calendar year, and no command changes, replaces or removes one.
- **What has held** is the lower of this year's reading and last year's: a loss counts at once, a gain counts only when it is still there at the next reading, and cutting and regrowing earns nothing. A first reading has not yet held a year; a missed year starts the run again.
- Every member sees the record. It holds no woodlot, owner, member or note, and a visitor sees none of it.
- It is a record, not a certificate: it certifies nothing and promises no payment.
- #322 (a receipt) is also in this commit; it changes documents only. No migration; the deploy changed no stored record.

## What was checked

- 1,055 unit tests (5 new), lint and typecheck; every CI check on #323 passed.
- Browser, locally on a self-hosted build of this code: context-parcels, 18 steps, one new (a steward records the year's reading, the button goes, a member sees the record and has no button).
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit three times; launch gate 25 pass, 0 fail, 9 manual; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` returned 200.

## Known and left

- Not seen on a signed-in page on production. No co-op on production has recorded a reading.
- A reading cannot be undone, by design. A steward who records one before the layers are as they should be keeps that reading for the year.
- The reading runs inside the command (0.2 s on the test valley). It has not been timed on a project at the 200 KB layer limit.
- A person's review and signature on top of the record (a certificate) is not built, and neither is any link to a funder's pledge.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `c9ee07c24da5c5f8762be97841214ea6a3e45a40` on `main` |
| Previous production | `371c3e16c8cbc0fd3b94db2ca2867b2a9c51c157` on `main` |
| Source archive | SHA-256 `f69876006d069aa8730683c780b1d8d799056f26a556e10cd3dad89c0d84877b`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261226-reserve-c9ee07c`, `sha256:ea81b9389c09c1e7f49d8d6b4064dc4515ce8fb0847f03db7097e1169b3b4032` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-26T02-11-26-918Z-9pj4Bn`) and immediately before the switch (`/backups/2026-12-26T02-18-48-931Z-T5D1ND`) |
| Rollback container | `vergecommon-pre-reserve-20261226T021126Z`, stopped, no restart policy |
| Release script | `/root/v0193-reserve.sh` |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0193-reserve.sh rollback 20261226T021126Z`. A reading recorded after the switch would stay in the data and be ignored by the older code.
