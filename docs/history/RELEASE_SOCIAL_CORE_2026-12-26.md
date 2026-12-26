# Release: Home, thanks and photos on posts — 26 December 2026

**Deployed 26 December 2026 at 22:47:26 UTC.** The deployed commit is `9cc3740257beac0e6ebb716b4f45d958f46d5c39` on `main`, which carries [#337](https://github.com/jdhart81/verge-common/pull/337). Built, merged and deployed by Claude on the owner's instruction (asked "Should I merge pull request #337 and deploy it to vergecommon.com?", he answered "merge merge and deploy continue the build as needed").

## What changed

- **Home** (`/home/`): posts, new neighbors and coming events from every co-op a member belongs to, with one next step and the words for inviting a neighbor.
- **Thanks** on a post, one per member, shown as a count.
- **Photos on posts.** The server keeps only the parts of a file that draw the picture, so no place, date or camera details are stored.
- A member can take their own post back.
- The page of a public post that belongs to no project opens.
- The privacy page describes photos, thanks and the 90-day access log.
- The apps' source is in the same commit. **No app is in a store.** #338 (a document) is also in it.
- **Migration `0003_post_thanks`:** one new table, two indexes and one trigger. Nothing existing is altered. Rules: [SOCIAL_CORE.md](../SOCIAL_CORE.md).

## What was checked

- 1,082 unit tests before the last merge from `main`, lint and typecheck; every CI check on #337 passed.
- All 19 iPhone and 22 Android journeys on simulated phones, and a browser walk as two neighbors, against a local server.
- **Rehearsal on a private, offline copy of the production database:** the new image migrated it and served it (14 co-ops, 7 accounts, integrity ok), then the previous image ran on the migrated copy. The copy was deleted.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit three times; launch gate 25 pass, 0 fail, 9 manual. `/home/` asks a signed-out visitor to sign in; `/api/feed` answers 401 and an unknown photo 404. Both co-ops' public posts open.

## Known and left

- Nobody has yet opened Home in production while signed in.
- Neither app has been tried on a real phone with these screens.
- A co-op pauses new activity at 4,500 saved changes; posts, replies and event answers count, thanks do not.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `9cc3740257beac0e6ebb716b4f45d958f46d5c39` on `main` |
| Previous production | `10c02aea51f8e45eabe0fa600fde5fa0197c2afc` on `main` |
| Source archive | SHA-256 `f82d7498ae68a5c399bb269703cbad7747ad237d65a03057153caed9c073b320`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261226-socialcore-9cc3740`, `sha256:c71fbaafb1930d973a0174fec5e4a1e98fad1bb6e09bf68176673108a8037748` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-26T22-43-05-007Z-XKOsjr`) and immediately before the switch (`/backups/2026-12-26T22-47-25-410Z-2op9Bu`) |
| Rollback container | `vergecommon-pre-socialcore-20261226T224304Z`, stopped, no restart policy |
| Release script | `/root/v0198-socialcore.sh` (the design link release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0198-socialcore.sh rollback 20261226T224304Z`. It returns to `10c02ae`, which runs on the migrated database. Thanks and photos stay stored and are not shown until this version runs again.
