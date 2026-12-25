# Release: the end-to-end test of the apps — 25 December 2026

**Deployed 25 December 2026 at 16:43:34 UTC.** The deployed commit is `c53df0c1a04f5546c62a29ad2236c1f37b765aa7` on `main`, which carries [#307](https://github.com/jdhart81/verge-common/pull/307). Deployed by Claude in the owner's VergeCommon project on his instruction.

## What changed

On the service: the recovery code box is visible as it is typed, spaces in a code are ignored, and `create_task`, `create_event`, `submit_evidence`, `block_member` and `unblock_member` are saved after a neighbor's change (CR1). Everything else in #307 is in the phone apps, which are not in a store. No migration; the deploy changed no stored record.

## What was checked

- On #307: 1,038 website tests, 88 iOS core tests, 13 iPhone and 13 Android journeys on simulated phones, both acceptance suites in CI. Every CI check passed; one of two identical iOS jobs passed and the other was cancelled at the merge.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` ok at the new commit; launch gate 25 pass, 0 fail, 9 manual; the public pages answer 200; the recovery page shows the visible box.
- Not checked on production: the signed-in screens, because no account or record was made there.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `c53df0c1a04f5546c62a29ad2236c1f37b765aa7` on `main` |
| Previous production | `0612dad99f169473570eb4bfc122a95c6f13da56` on `main` |
| Source archive | SHA-256 `25dbc64fb4c47253fcf11f739e0757aa3a435f3cb2a4b446c3171d4126e14765`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261225-apptest-c53df0c`, `sha256:3fd06383a5124af0ed6b54df62c5071dd8b598e2ae8ecbdeaa25f21c45ffbcd5` |
| Backups | Restore checks passed at preparation and immediately before the switch |
| Rollback container | `vergecommon-pre-apptest-20261225T164221Z`, stopped, no restart policy |
| Release script | `/root/v0189-apptest.sh` |

## Rollback

On the server: `bash /root/v0189-apptest.sh rollback 20261225T164221Z`.
