# The hosted plan

How a co-op pays for the hosted service, for co-ops that use it. Self-hosting stays free and
open source. The platform takes no percentage of credit sales; this plan does not change that.

The plan is **off** in this release. No price has been chosen and nothing is charged. It turns on
only when the operator sets both `VERGE_HOSTED_PLAN_MONTHLY_CENTS` and
`VERGE_HOSTED_PLAN_CURRENCY`.

## The rules

| | Rule |
|---|---|
| HP1 | A co-op that has not been paid owes nothing, however long it has existed. |
| HP2 | The plan starts the calendar month (UTC) after the co-op's first approved allocation. The start is read from the co-op's own record. |
| HP3 | The fee is one flat monthly amount. The size of a payout, the land and the number of members do not change it. |
| HP4 | The co-op pays from its treasury budget, the share its members voted for in their charter. A payment is an ordinary treasury receipt that names the month it covers, and a second steward reviews it like any other receipt. |
| HP5 | The plan never locks a co-op. No command is refused because a month is unpaid, and records, exports and account closure always work. |
| HP6 | With no configured fee there is no plan: nothing is due and no amount is shown. |

## Recording a payment

A steward records a treasury receipt with `record_disbursement` and adds `planMonth`, written
`YYYY-MM`. The receipt cannot exceed what the treasury budget of that allocation still holds. A
month can be named by one receipt; a rejected receipt frees its month.

`hostedPlan(state, now, config)` in `lib/hosted-plan.mjs` reads where a co-op stands: `free`,
`starting`, `due`, `recorded` (a receipt awaits review) or `paid`, with the months in each state.
It reads the record and changes nothing.

## What this is not

A receipt in a co-op's record is the co-op's own bookkeeping. It is not proof that the operator
received money, and it moves no money. Collecting payment is a separate step that this release
does not include.
