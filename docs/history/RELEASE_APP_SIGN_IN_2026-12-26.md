# Release: the phone apps sign in with Google and Apple — 26 December 2026

**Deployed 26 December 2026 at 14:43:35 UTC.** The deployed commit is `cd7c775260be6cfbdab606207b6ba1794329ad80` on `main`, which carries [#328](https://github.com/jdhart81/verge-common/pull/328). Built, merged and deployed by Claude on the owner's instruction ("merge and deploy as needed").

## What changed

- The service can hand a finished Google or Apple sign-in to the phone app as a one-time code (`self-hosted/app-sign-in.mjs`, rules AS1 to AS5).
- `/auth/native/me` also says whether the account has a password and which sign-ins are linked.
- An account with no password can be deleted from the app after verifying again.
- The apps' source is in the same commit. **No app is in a store.** #329 and #330 (documents) are also in it.
- No migration; nothing new is stored. Codes live in memory for two minutes, so a restart cancels a sign-in in progress.

## What was checked

- 1,065 unit tests, lint and typecheck; every CI check on #328 passed.
- The sign-in journeys on an iPhone simulator and an Android emulator, with a stand-in for Google and Apple.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit three times; launch gate 25 pass, 0 fail, 9 manual. The app's Google and Apple addresses lead to the providers' own sign-in pages. A request without a challenge got 400 and a made-up code got 401.

## Known and left

- Nobody has yet finished a real Google or Apple sign-in from an app against production.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `cd7c775260be6cfbdab606207b6ba1794329ad80` on `main` |
| Previous production | `c955917b1b18e8147ae0595bdab91e548a90fa12` on `main` |
| Source archive | SHA-256 `c8e9da550c75a0c444b43023497ef2d423251e5db32baa3bd71d758b4458e051`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261226-appsignin-cd7c775`, `sha256:eb3cdfb96365993c1d08450c8d2d3dcff69b22535e079615933a3473f63c8b1c` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-26T14-39-23-076Z-tWImSH`) and immediately before the switch (`/backups/2026-12-26T14-43-34-380Z-CT5ei3`) |
| Rollback container | `vergecommon-pre-appsignin-20261226T143922Z`, stopped, no restart policy |
| Release script | `/root/v0196-appsignin.sh` |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0196-appsignin.sh rollback 20261226T143922Z`. It returns to `c955917`, which keeps the Terms notice. Google and Apple sign-in in the apps would stop working.
