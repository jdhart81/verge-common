# Release: draw our corridor — 25 December 2026

**Deployed 25 December 2026 at 12:48:05 UTC.** The deployed commit is `0612dad99f169473570eb4bfc122a95c6f13da56` on `main`, which carries [#300](https://github.com/jdhart81/verge-common/pull/300), [#301](https://github.com/jdhart81/verge-common/pull/301) and [#302](https://github.com/jdhart81/verge-common/pull/302). Deployed by Claude in the owner's VergeCommon project on his instruction.

## What changed

See the first two entries of the [release notes](../RELEASE_NOTES.md). Updated components (#300), the guided corridor drawing and the detour clearance fix (#301), and the co-op map in the phone apps (#302, no change to the website's behaviour). No migration; the deploy changed no stored record. The app was installed on the owner's own iPhone; neither app is in a store.

## What was checked

- 1,038 unit tests on the three changes merged together; both acceptance suites on the updated components and on the corridor drawing, separately; types, lint and the self-hosted build.
- CI passed on #300 and #301. On #302 every check passed except the iOS job, still queued at the merge; it had passed on `4b4cef2`, whose iPhone and Android code is identical.
- `tests/browser-woodland.mjs` and `tests/browser-woodland-spine.mjs` were run in full after the merge of #301 and pass, once their old tab names were corrected (in this change).
- After the switch: `/healthz` ok at the new commit; `/`, `/try/`, `/woodland/`, `/support/`, `/privacy/` and `/workspace/` opened in a browser with no page errors; launch gate 25 pass, 0 fail, 9 manual.
- Not checked on production: the signed-in screens, because no account or record was made there. Not checked at all: a real steward drawing a corridor, screen readers, an Android phone.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `0612dad99f169473570eb4bfc122a95c6f13da56` on `main` |
| Previous production | `f228a275868b3572c00a88e338773013cf6f283c` on `main` |
| Source archive | SHA-256 `fb9b78fe89f0fa16cb697c6d17652e514224af9e4497cc52bf3c9fb32fb75aad`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261225-corridor-0612dad`, `sha256:693c3985b4b7c6c789f741a1631508bdbec5c3f4ad37a27b6ee8c54f0efc83c2` |
| Backups | Restore checks passed at preparation and immediately before the switch |
| Rollback container | `vergecommon-pre-corridor-20261225T124335Z`, stopped, no restart policy |
| Release script | `/root/v0188-corridor.sh` |

## Rollback

On the server: `bash /root/v0188-corridor.sh rollback 20261225T124335Z`.
