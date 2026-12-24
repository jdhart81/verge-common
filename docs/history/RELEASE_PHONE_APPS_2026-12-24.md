# Release: website wording for the phone apps — 24 December 2026

**Deployed 24 December 2026 at 18:13:18 UTC.** The deployed commit is `5be33c68f6ea067fc679be4ba7d8be2728fd3e3e` on `main`, which carries [PR #293](https://github.com/jdhart81/verge-common/pull/293). Deployed by Claude in the owner's VergeCommon project on his instruction.

## What changed

The support page has child safety standards (`/support/#child-safety`), which the Google Play forms link to. The privacy page covers the iPhone and Android apps, and the field draft import names the phone app rather than the iPhone. The same pull request adds the Android app and finishes the iPhone app; neither runs on the server and **neither has been published to a store** ([release plan](../MOBILE_RELEASE.md)).

## What was checked

- 1010 unit tests; CI green on #293 for every check. The iOS job ran and passed once; its duplicate for the same commit was not given a runner.
- After the switch: `/healthz` ok at the new commit; `/`, `/support/`, `/privacy/`, `/terms/`, `/try/`, `/network/`, `/woodland/` and `/report/` returned 200; the new sections are present; launch gate 25 pass, 0 fail, 9 manual.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `5be33c68f6ea067fc679be4ba7d8be2728fd3e3e` on `main` |
| Previous production | `e957aa6a618984174f9b35beafaac34f3c1c143f` on `main` |
| Source archive | SHA-256 `8c3c7d0f7b0f240db0d9e5e1e738a22edde7aa6c976ab3f6f265945093045551`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261224-phones-5be33c6`, `sha256:eb7b1f6755a3b732948651d020a2b297cbd115c4142acef8f23880bf54142b96` |
| Backups | Restore checks passed at preparation and immediately before the switch |
| Rollback container | `vergecommon-pre-phones-20261224T180936Z`, stopped, no restart policy |
| Release script | `/root/v0186-phones.sh` |

## Rollback

On the server: `bash /root/v0186-phones.sh rollback 20261224T180936Z`.
