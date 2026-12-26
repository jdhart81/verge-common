# Release: a co-op points its members at its corridor design — 26 December 2026

**Deployed 26 December 2026 at 22:15:33 UTC.** The deployed commit is `10c02aea51f8e45eabe0fa600fde5fa0197c2afc` on `main`, which carries [#336](https://github.com/jdhart81/verge-common/pull/336). Built, merged and deployed by Claude on the owner's instruction (asked "Should I release the VergeCommon 'Corridor design' field to production now?", he answered "yes").

## What changed

- A steward can set a co-op's **Corridor design** under Profile (`set_design`): the address of the co-op's design on dendriticforest.com.
- Two kinds of address are accepted and nothing else: a published design page (`/designs/<name>/`), shown to members and on the co-op's public page once the profile has passed moderation; or a private share link (`/s/<token>/`), shown to members only and never in a public answer (`lib/design-link.mjs`, rules DL1 to DL5).
- VergeCommon stores the address and nothing of the design. The link opens in a new tab and sends no referrer.
- No migration. The only new stored thing is an optional `design` entry on a co-op that sets one. #333, #334 and #335 (documents) are also in the commit.

## What was checked

- 1,069 unit tests, lint and typecheck; every CI check on #336 passed.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings (36 environment names unchanged; mounts, network and limits identical).
- After the switch: `/healthz` reported the commit three times; launch gate 25 pass, 0 fail, 9 manual. `/` and `/woodland/` answer 200. The page code production serves contains the `set_design` command. dendriticforest.com, its Mad River design page and a share link answer 200.

## Known and left

- Nobody has set a design link in production, and the field has not been clicked through in a browser by a signed-in steward.
- A private share link is not a lock: anyone given the address can open it. The app says so beside the link.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `10c02aea51f8e45eabe0fa600fde5fa0197c2afc` on `main` |
| Previous production | `cd7c775260be6cfbdab606207b6ba1794329ad80` on `main` |
| Source archive | SHA-256 `6859ae5a8f3fe28f489fac1bc873c43225c3b54d1c62a0c0eb3541844bd90783`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261226-designlink-10c02ae`, `sha256:5c4cacb4d724deaf8199ecb785480f28a6c74242a76df25b2b048095b390855e` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-26T22-11-05-772Z-KC5ZBs`) and immediately before the switch (`/backups/2026-12-26T22-15-32-252Z-sQdmNF`) |
| Rollback container | `vergecommon-pre-designlink-20261226T221104Z`, stopped, no restart policy |
| Release script | `/root/v0197-designlink.sh` (the app sign-in release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0197-designlink.sh rollback 20261226T221104Z`. It returns to `cd7c775`. A design link a steward had set would stay in the co-op's stored record, unshown, until this version runs again.
