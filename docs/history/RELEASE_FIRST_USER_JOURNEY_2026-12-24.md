# Release: a new user can see the network — 24 December 2026

**Deployed 24 December 2026 at 21:38:34 UTC.** The deployed commit is `f228a275868b3572c00a88e338773013cf6f283c` on `main`, which carries [PR #296](https://github.com/jdhart81/verge-common/pull/296). Deployed by Claude in the owner's VergeCommon project on his instruction.

## What changed

See the first entry of the [release notes](../RELEASE_NOTES.md). The rules are SL1 to SL7 in `lib/shared-land.mjs` and LM1 to LM6 in `lib/coop-land-map.mjs`. No migration; the deploy changed no stored record. The phone apps are unchanged.

## What was checked

- 1,028 unit tests, types, lint, the self-hosted build, and both acceptance suites against that build. The walk of two new neighbors was repeated in a browser on a private copy.
- CI on #296: every check passed. The iOS job ran and passed once; its duplicate for the same commit was cancelled.
- After the switch: `/healthz` ok at the new commit; `/`, `/network/`, `/v/mad-river`, `/woodland/`, `/app/`, `/privacy/`, `/support/` and `/account` returned 200; the directory and a co-op page were opened at phone and desktop size with no page errors; launch gate 25 pass, 0 fail, 9 manual.
- Not checked on production: the signed-in screens, because no account or record was made there. Not checked at all: real first-time users, screen readers, and the phone apps against a post with no project.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `f228a275868b3572c00a88e338773013cf6f283c` on `main` |
| Previous production | `5be33c68f6ea067fc679be4ba7d8be2728fd3e3e` on `main` |
| Source archive | SHA-256 `d748621255cd653d48344e7ef9fec144cb11255c35908ddbc44b782e4964ca77`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261224-journey-f228a27`, `sha256:241f45da791ced68234a424e930e4619ce67ffad9e9092974ec80ac11930c10d` |
| Backups | Restore checks passed at preparation and immediately before the switch |
| Rollback container | `vergecommon-pre-journey-20261224T213600Z`, stopped, no restart policy |
| Release script | `/root/v0187-journey.sh` |

## Rollback

On the server: `bash /root/v0187-journey.sh rollback 20261224T213600Z`.
