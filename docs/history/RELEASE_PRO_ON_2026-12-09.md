# Release: Design and Manage Pro switched on — 9 December 2026

Two releases on the owner's instruction (finish the build, then run the final commands; the owner made the restricted Stripe key himself and ran the go-live script). Production now runs `3a9a02dff06b0deab01f479137955f0ef1cbd757`, the merge of [PR #210](https://github.com/jdhart81/verge-common/pull/210) on `main`.

## What changed

**1. Pro switched on (23:11:34 UTC, commit `9f5d94c9e66fa195020ae97dc1f4e2a4853b8e25`).** The same code as `11ba314` plus its receipt, released with four new settings: `VERGE_STRIPE_PRICE_ID`, `VERGE_STRIPE_SECRET_KEY_FILE`, `VERGE_STRIPE_WEBHOOK_SECRET_FILE` and `VERGE_GUIDE_KEY_FILE`. This turns on checkout, the scored-plan allowance, plan documents and the AI design guide (BP1 to BP8, PD1 to PD7, GD1 to GD10).

- The owner created a restricted key in the Viridis North Stripe account with four Write permissions (Checkout Sessions, Subscriptions, Customer Portal, Webhook Endpoints) and pasted it into `/root/pro-go-live.sh` on the server. That script saved it, created the webhook endpoint `we_1UktzjDTpwaqE8Ss5mFQ2CNb` (`https://vergecommon.com/billing/stripe-webhook`; checkout.session.completed and customer.subscription.created, updated, deleted) with the key, and saved the endpoint's signing secret. Neither secret was shown, printed or seen by anyone but the owner's paste.
- The script then stopped on a formatting fault in `/root/mk-pro.py` before changing production. The fault was fixed (an unescaped `%s` in a `%`-formatted string; nothing else) and the release was run with the unchanged procedure.

**2. The Pro button reaches Stripe (23:23:58 UTC, commit `3a9a02dff06b0deab01f479137955f0ef1cbd757`, PR #210, BP9).** On the first live try the account page's "See Design and Manage Pro" button did nothing: the page's policy allowed form posts only to this site and the sign-in providers, so the browser refused the redirect to `checkout.stripe.com`. Stripe's checkout and customer portal are now allowed as form destinations while billing is on (and in the app pages' report-only policy).

No schema change. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item | Pro switched on | Pro button fix |
| ---- | --------------- | -------------- |
| Source commit | `9f5d94c9e66fa195020ae97dc1f4e2a4853b8e25` | `3a9a02dff06b0deab01f479137955f0ef1cbd757` |
| Previous production | `11ba3141764116beb040dfe473b1967d99bfc5db` | `9f5d94c9e66fa195020ae97dc1f4e2a4853b8e25` |
| Source archive SHA-256 | `0c981f63fc62d1b4ff39c9dd0e6ab0dc7e01b0a71498c3e7c221d71646a9e3f0` | `173eb66f91e913e8e4762ac24759a9e35ce8ab8926102589643f349cce120fc1` |
| Image | `vergecommon:20261209-pro-9f5d94c`, `sha256:4523937d13c0328650ebd29478f747828f3a3aa8a1c08166eb204f9c53686c13` | `vergecommon:20261209-checkout-3a9a02d`, `sha256:8778a109ea4ff29059dc18cf49a3e7b96528e83dc9abe55b69e4b2448499d847` |
| Settings | Image, `VERGE_BUILD_COMMIT` and the four Pro settings changed; nothing else | Only the image and `VERGE_BUILD_COMMIT` changed (36 other names unchanged) |
| Rollback container | `vergecommon-pre-pro-20261209T231043Z` (runs `11ba314`, Pro off) | `vergecommon-pre-checkout-20261209T232313Z` (runs `9f5d94c`) |
| Data backups | `/backups/2026-12-09T23-10-44-410Z-3ezt6n`, `/backups/2026-12-09T23-11-33-306Z-wEkh4d`, after: `/backups/2026-12-09T23-11-42-608Z-sIxMVD` | `/backups/2026-12-09T23-23-14-419Z-1zf6bm`, `/backups/2026-12-09T23-23-57-321Z-E5f10X`, after: `/backups/2026-12-09T23-28-07-565Z-apgCgO` |
| Restore checks | All three passed | All three passed |
| Server receipt | `/opt/vergecommon/deployments/pro-20261209T231043Z/` | `/opt/vergecommon/deployments/checkout-20261209T232313Z/` |
| Release script | `/root/v0144-pro.sh` from `/root/mk-pro.py` | `/root/v0152-checkout.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit and run name changed |

Server disk 79%. MCP Registry not republished.

## Checks

- Before release: CI `check` green on #210 (full suite, lint, typecheck, builds); merge tree equals the checked branch tree. New test BP9 in `tests/selfhost-gateway.test.mjs`; SP3 in `tests/page-policy.test.mjs` updated.
- The go-live script's Stripe checks were run against stand-in answers before use (a refused key, an existing endpoint, a created endpoint, a failed create).
- **On production, signed in as the owner, in his browser:** the Pro button opened Stripe's checkout for $20.00 a month; the owner subscribed; the account page then said "You are a Pro member. 0 of 10 scored layouts used this month" with "Manage subscription", and `/pro/status` reported Pro, documents and the AI guide on. This shows the signed Stripe event reached the webhook and was accepted.
- An unsigned post to the webhook is refused (400); `/pro/status` without sign-in is refused (401).

## Not checked

- The AI guide answering on production, and a plan document opening: both need a kept scored plan in the owner's account.
- Cancelling through the customer portal.
- Safari and Firefox.

## Rollback

`bash /root/v0152-checkout.sh rollback 20261209T232313Z` restores `9f5d94c` (Pro on, button blocked). To switch Pro off: `bash /root/v0144-pro.sh rollback 20261209T231043Z`, which restores `11ba314` with no Pro settings. The webhook endpoint and key stay in Stripe until removed there.

## Production baseline

**Completed 9 December 2026 at 23:28:08 UTC, observed live (`2026-12-09T23:28:08.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `3a9a02dff06b0deab01f479137955f0ef1cbd757` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `3a9a02dff06b0deab01f479137955f0ef1cbd757` |
