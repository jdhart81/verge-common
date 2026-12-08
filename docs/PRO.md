# Design and Manage Pro

A paid plan for a landowner. It is **off** unless the three Stripe settings below are present; with them absent there is no route, no limit on a first plan, and no word about Pro on any screen.

## What a member gets

| | Every member | Pro |
|---|---|---|
| Sketches for woods, yards and fields | Not limited | Not limited |
| Scored field plans | The first one | Up to 10 scored layouts in a calendar month (UTC) |

The abuse limits in `lib/plan-allowance.mjs` (one scored plan at a time, three in 24 hours) apply to everyone on top of this. The design guide and plan documents are not built yet.

## How payment works

Payment is taken by Stripe on Stripe's own pages. The app never sees a card.

1. A signed-in member presses "See Design and Manage Pro" on their account page, or on the notice shown when a second scored plan is refused. Their browser posts to `/billing/checkout`.
2. The server asks Stripe for a Checkout session for the configured price and sends the member to `checkout.stripe.com`.
3. Stripe calls `/billing/stripe-webhook`. Only an event whose signature checks out under the webhook secret changes anything. That event is what makes the member Pro.
4. "Manage subscription" on the account page sends the member to Stripe's own subscription page (`billing.stripe.com`) to change or cancel.
5. Deleting an account cancels a live subscription at Stripe first. If that fails the account is not deleted and the member is told to cancel first.

Invariants BP1 to BP8 are in `self-hosted/billing.mjs`; tests in `tests/billing.test.mjs` run against a stood-in Stripe.

## Settings

| Name | What |
|---|---|
| `VERGE_STRIPE_PRICE_ID` | The recurring price, `price_…` |
| `VERGE_STRIPE_SECRET_KEY_FILE` | Path of a file holding a Stripe secret or restricted key. A restricted key needs write access to Checkout Sessions, Customer portal sessions and Subscriptions, and nothing else |
| `VERGE_STRIPE_WEBHOOK_SECRET_FILE` | Path of a file holding the signing secret (`whsec_…`) of a webhook endpoint at `https://<host>/billing/stripe-webhook` that sends `checkout.session.completed` and `customer.subscription.created`, `.updated` and `.deleted` |

The secrets are read from files, sent only to `api.stripe.com`, and never logged.

## Not built or not decided

- Sales tax. No tax code is set on the product; whether the subscription is taxable is a question for an accountant.
- No purchase inside the iOS app.
- A refund is made in the Stripe dashboard; the app has no refund action.
- The member's subscription state is what Stripe last told the server. If the webhook endpoint is unreachable for longer than Stripe retries, a paid member would not be marked Pro until the next event.
