# Release: a new co-op says it is new — 25 December 2026

**Deployed 25 December 2026 at 22:37:33 UTC.** The deployed commit is `112f2df266ec569d06676fe115aa2d0129f3afd6` on `main`, which carries [#316](https://github.com/jdhart81/verge-common/pull/316). Deployed by Claude in the owner's VergeCommon project on his instruction.

## What changed

On the website, a public co-op page with no public project, event or update shows how many neighbors have joined and the season's activity with its steps, instead of empty lists. #312 is also in this commit; it changes only the phone apps, which are not in a store. No migration; the deploy changed no stored record.

## What was checked

- 1,045 website tests; every CI check on #316 passed; the page was looked at in a browser at phone and desktop width on a private copy.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` ok at the new commit; launch gate 25 pass, 0 fail, 9 manual; the public pages answer 200; a real co-op page shows the new section with no page errors.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `112f2df266ec569d06676fe115aa2d0129f3afd6` on `main` |
| Previous production | `c53df0c1a04f5546c62a29ad2236c1f37b765aa7` on `main` |
| Source archive | SHA-256 `707bd14e7b393e396a256d84645653212e1350f2048900b5260e7512fa58a024`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261225-webquiet-112f2df`, `sha256:00eba6a44da70b65a33cb40ae20f3b64defdf0227887f7af3e6fb4f45e7cad6f` |
| Backups | Restore checks passed at preparation and immediately before the switch |
| Rollback container | `vergecommon-pre-webquiet-20261225T223610Z`, stopped, no restart policy |
| Release script | `/root/v0190-webquiet.sh` |

## Rollback

On the server: `bash /root/v0190-webquiet.sh rollback 20261225T223610Z`.
