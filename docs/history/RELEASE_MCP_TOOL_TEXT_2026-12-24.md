# Release: plain descriptions for the public MCP tools — 24 December 2026

**Deployed 24 December 2026 at 14:46:58 UTC.** The deployed commit is `e957aa6a618984174f9b35beafaac34f3c1c143f` on `main`, which carries [PR #286](https://github.com/jdhart81/verge-common/pull/286). Deployed by Claude in the owner's Energy AI project on his instruction.

## What changed

Claude's plugin directory asks that tool descriptions carry no instructions about model behavior or other tools. The five public tools now state what they do, return and do not do, and carry the `title` annotation. Behavior and schemas are unchanged.

## What was checked

- 1010 unit tests; CI green on #286 apart from the iOS job, which was still queued for a runner. The change does not touch the iOS app.
- After the switch: `/healthz` ok at the new commit; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` returned 200; the official TypeScript client listed the five tools with their titles.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `e957aa6a618984174f9b35beafaac34f3c1c143f` on `main` |
| Previous production | `c16ca64209acd4872ea783b6d57299a89e084d9e` on `main` |
| Source archive | SHA-256 `1f9386cd1bd04e5076e6df6973b4959e75b615f03bbf0a22cdb75b6dcea52170`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261224-text-e957aa6`, `sha256:defc18140e6e46d9872a92c4e0ac09127fc2c226e267dbe963f5164129b27c1b` |
| Rollback container | `vergecommon-pre-text-20261224T144428Z`, stopped, no restart policy |
| Release script | `/root/v0185-text.sh` |

## Rollback

On the server: `bash /root/v0185-text.sh rollback 20261224T144428Z`.
