# Release: a sign-in that ran out of time says so — 26 December 2026

**Deployed 26 December 2026 at 02:03:21 UTC.** The deployed commit is `371c3e16c8cbc0fd3b94db2ca2867b2a9c51c157` on `main`, which carries [#318](https://github.com/jdhart81/verge-common/pull/318). Deployed by Claude in the owner's VergeCommon project on his instruction.

## What changed

The sign-in service sends an expired Google or Apple sign-in to the home page with an error in the address, and the home page said nothing. The gateway now sends it to the sign-in page, which explains in fixed words (SR1, SR2 in `lib/sign-in-return.mjs`). No migration; the deploy changed no stored record.

## What was checked

- 1,051 website tests on the merged code; every CI check on #318 passed.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` ok at the new commit; launch gate 25 pass, 0 fail, 9 manual; the public pages answer. An address like the one the sign-in service sends leads to the sign-in page with the message; an invented code shows no message.
- Not checked: a real Google or Apple sign-in left to expire after this release.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `371c3e16c8cbc0fd3b94db2ca2867b2a9c51c157` on `main` |
| Previous production | `bd860d061b43c21b28dc1ef71814befbc6f6cbcf` on `main` |
| Source archive | SHA-256 `f409253b58005a276915b115d82a6e744331283a081f0fbe15b98d8ceb141f70`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261226-signin-371c3e1`, `sha256:e4ea7b33683a0a279a74a4bee62ebf17239664942199906127da99eb319a65ad` |
| Backups | Restore checks passed at preparation and immediately before the switch |
| Rollback container | `vergecommon-pre-signin-20261226T020117Z`, stopped, no restart policy |
| Release script | `/root/v0192-signin.sh` |

## Rollback

On the server: `bash /root/v0192-signin.sh rollback 20261226T020117Z`.
