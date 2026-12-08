# Design and Manage Pro

A paid plan for a landowner. It is **off** unless the three Stripe settings below are present; with them absent there is no route, no limit on a first plan, and no word about Pro on any screen.

## What a member gets

| | Every member | Pro |
|---|---|---|
| Sketches for woods, yards and fields | Not limited | Not limited |
| Scored field plans | The first one | Up to 10 scored layouts in a calendar month (UTC) |
| A kept plan as a document to print or save as a PDF | No | Yes |
| The AI design guide, when a guide key is set | No | Up to 300 questions in a calendar month (UTC) |

The abuse limits in `lib/plan-allowance.mjs` (one scored plan at a time, three in 24 hours) apply to everyone on top of this.

## How payment works

Payment is taken by Stripe on Stripe's own pages. The app never sees a card.

1. A signed-in member presses "See Design and Manage Pro" on their account page, or on the notice shown when a second scored plan is refused. Their browser posts to `/billing/checkout`.
2. The server asks Stripe for a Checkout session for the configured price and sends the member to `checkout.stripe.com`.
3. Stripe calls `/billing/stripe-webhook`. Only an event whose signature checks out under the webhook secret changes anything. That event is what makes the member Pro.
4. "Manage subscription" on the account page sends the member to Stripe's own subscription page (`billing.stripe.com`) to change or cancel.
5. Deleting an account cancels a live subscription at Stripe first. If that fails the account is not deleted and the member is told to cancel first.

Invariants BP1 to BP8 are in `self-hosted/billing.mjs`; tests in `tests/billing.test.mjs` run against a stood-in Stripe.

## Plan documents

`/pro/plan-document?coop=…&design=…` returns one kept plan as a plain page with no script, for the browser's Print and "Save as PDF". It is made only for a Pro member and only for a plan that member's own view of the co-op holds. It carries every figure with its label, the verdict whole, the model note or the sketch note, the structural-connectivity limit where there is a hedge or a corridor, and the engine, date and checksums kept with the plan. Invariants PD1 to PD7 are in `self-hosted/plan-document.mjs`.

## The AI design guide

Off unless `VERGE_GUIDE_KEY_FILE` holds an Anthropic API key **and** billing is on. A Pro member opens it under a kept plan, reads the consent text and agrees; only then is anything sent. Each question goes to Anthropic's Messages API with the figures of that one plan, read on the server from the kept record. Never sent: a name, an email, an account id, the co-op, the land's name, any position.

What the server enforces rather than asks of the model:

- the "AI guide" label, the note under it and the consent text are fixed text;
- a number in an answer that is in neither the plan's figures nor the member's own words is listed back as unchecked (whole numbers up to 10 pass; a number written as a word is not caught);
- an answer using "certified" or "proven" is withheld;
- 300 questions a member a month, one at a time, and a site-wide monthly ceiling (30,000 unless `VERGE_GUIDE_SITE_MESSAGES_PER_MONTH` says otherwise);
- no question and no answer is stored or logged.

Invariants GD1 to GD10 are in `self-hosted/guide.mjs`; tests run against a stood-in model.

## Settings

| Name | What |
|---|---|
| `VERGE_STRIPE_PRICE_ID` | The recurring price, `price_…` |
| `VERGE_STRIPE_SECRET_KEY_FILE` | Path of a file holding a Stripe secret or restricted key. A restricted key needs write access to Checkout Sessions, Customer portal sessions and Subscriptions, and nothing else |
| `VERGE_STRIPE_WEBHOOK_SECRET_FILE` | Path of a file holding the signing secret (`whsec_…`) of a webhook endpoint at `https://<host>/billing/stripe-webhook` that sends `checkout.session.completed` and `customer.subscription.created`, `.updated` and `.deleted` |
| `VERGE_GUIDE_KEY_FILE` | Optional. Path of a file holding an Anthropic API key (`sk-ant-…`). Without it there is no guide |
| `VERGE_GUIDE_MODEL` | Optional. The model the guide uses; `claude-haiku-5-5` when unset |
| `VERGE_GUIDE_SITE_MESSAGES_PER_MONTH` | Optional. The most questions the whole site may ask in a month |

The secrets are read from files, sent only to `api.stripe.com` (the guide key only to `api.anthropic.com`), and never logged.

## Not built or not decided

- Sales tax. No tax code is set on the product; whether the subscription is taxable is a question for an accountant.
- No purchase inside the iOS app.
- A refund is made in the Stripe dashboard; the app has no refund action.
- The member's subscription state is what Stripe last told the server. If the webhook endpoint is unreachable for longer than Stripe retries, a paid member would not be marked Pro until the next event.
