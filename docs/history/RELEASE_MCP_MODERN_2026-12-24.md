# Release: the hosted MCP endpoint speaks 2026-07-28 — 24 December 2026

**Deployed 24 December 2026 at 12:49:35 UTC.** The deployed commit is `c16ca64209acd4872ea783b6d57299a89e084d9e` on `main`, which carries [PR #281](https://github.com/jdhart81/verge-common/pull/281) and [PR #284](https://github.com/jdhart81/verge-common/pull/284). Deployed by Claude in the owner's Energy AI project on his instruction.

## What changed

- **MCP 2026-07-28** (`mcp/modern.mjs`, MP1 to MP5). OpenAI's plugin scan made one `server/discover` call and stopped, because the answer listed only older revisions. The hosted endpoint now answers that revision with the same tools and access. Older clients, and local stdio, are unchanged.
- **Drawing land** (#281): says to zoom in before the first tap, and a chosen corner can be removed on the map.

## What was checked

- 1010 unit tests, lint and typecheck; CI green on `main`.
- After the switch: `/healthz` ok at the new commit; `/`, `/woodland/`, `/try/`, `/network/`, `/privacy/` and `/mcp/stats` returned 200; the official TypeScript and Python clients listed the five public tools on 2026-07-28; launch gate 25 pass, 0 fail, 9 manual.

## Known and left

- #281 was not opened on a phone or signed in on production for this release.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `c16ca64209acd4872ea783b6d57299a89e084d9e` on `main` |
| Previous production | `f2da2700c2782638df4d866b1c8baa262384cbfe` on `main` |
| Source archive | SHA-256 `814828f614e564efbb66be7b91abe80ba4bf761ef1683a150dcaaa21b024cfde`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261224-mcp-c16ca64`, `sha256:8cc54a0e5fcda086cf160d07630a1c23aabe2c91052108a2faeb7ed74a492ef8` |
| Settings | Only the image and `VERGE_BUILD_COMMIT` changed |
| Rollback container | `vergecommon-pre-mcp-20261224T124830Z`, stopped, no restart policy |
| Backups | `/backups/2026-12-24T12-48-31-844Z-CDnBgs` and `/backups/2026-12-24T12-49-34-402Z-rSOpYd`; both restore checks passed |
| Release script | `/root/v0184-mcp.sh`, a copy of `/root/v0183-kept.sh` with the expected production commit and names changed |

## Rollback

On the server: `bash /root/v0184-mcp.sh rollback 20261224T124830Z`.
