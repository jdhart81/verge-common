# Release: how much of the kept ground works as one piece — 26 December 2026

**Deployed 26 December 2026 at 00:00:46 UTC.** The deployed commit is `bd860d061b43c21b28dc1ef71814befbc6f6cbcf` on `main`, which carries [#319](https://github.com/jdhart81/verge-common/pull/319). Built, merged and deployed by Claude in the owner's DFM project on his instruction ("keep building and merge/deploy as needed").

## What changed

- **A tenth spine reading for woodland projects: "See how much of the kept ground works as one piece"** (`lib/connected-area.mjs`, rules CN1 to CN6). It gives the equivalent connected area of the reviewed core areas, first alone and then with the retained corridors: the size of one unbroken patch that would be as well joined. The difference is what the corridors do. Every member sees the same result; it names no woodlot and changes nothing in a project.
- **Engine 0.4.17**, vendored and pinned by hash (was 0.4.15). 0.4.16 lets a whole watershed run; 0.4.17 adds `connectedArea`. Neither changes an answer of the readings that were already here: the existing tests pass unchanged apart from the pinned version.
- #311 (receipts for dendriticforest.com) is also in this commit; it changes documents only. No migration; the deploy changed no stored record.

## What was checked

- 1,050 unit tests (5 new), lint and typecheck; every CI check on #319 passed.
- Browser, locally on a self-hosted build of this code: context-parcels, with one new step (the reading is read for a steward, shown with its limits, and is the same for a member), and woodland-spine, 20 steps.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit three times; launch gate 25 pass, 0 fail, 9 manual; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` returned 200; the running container reports engine 0.4.17 with `dfm-connected-0.1.0`.

## Known and left

- Not checked on any signed-in page on production, and the reading has not been timed there. On the local fixture it takes under a second.
- It reads the reviewed layers only. A corridor is counted as kept ground because the layers are reviewed and every harvest plan is checked against them; nothing in it shows that a corridor is protected in law, that anything moves between pieces, or that kept ground is old.
- No certificate is issued from it yet.
- Eleven stopped rollback copies are on the server (disk 81% used); none was removed in this release.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `bd860d061b43c21b28dc1ef71814befbc6f6cbcf` on `main` |
| Previous production | `112f2df266ec569d06676fe115aa2d0129f3afd6` on `main` |
| Source archive | SHA-256 `166bdd31d9761d85a3ef803860dd6b8bb1d396458253d2eabc61f6308ced9e4b`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261225-connected-bd860d0`, `sha256:4e7559fa04bd1880652e3650a056afdc98bb72ec6e18bec432d02089853128b6` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-25T23-53-33-146Z-ufrozT`) and immediately before the switch (`/backups/2026-12-26T00-00-44-908Z-rjwXY9`) |
| Rollback container | `vergecommon-pre-connected-20261225T235332Z`, stopped, no restart policy |
| Release script | `/root/v0191-connected.sh` |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0191-connected.sh rollback 20261225T235332Z`.
