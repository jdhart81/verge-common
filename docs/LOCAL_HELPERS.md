# Local helpers

Making conservation last takes local people: a land trust to hold an easement, an attorney to record it, a forester, a surveyor, a nursery. VergeCommon's part is to make them easy to find and to keep track of who a landowner asked. **VergeCommon is not a law service and not a carbon registry. It writes no easement, gives no legal advice and issues no credit; the landowner or the co-op hires a helper directly.**

**Status: the records and rules below are built and tested. No screen uses them yet.**

## What a co-op keeps

- **Helpers.** A directory of local organizations and offices, including carbon or stewardship programs and forest inventory or verification services: name, kind, what they do, where they serve, public contact details, and the public web page the listing came from. Any member can suggest one. Members see it once a steward other than the one who suggested it has reviewed it.
- **Help requests.** A landowner's private note that they asked a helper about their land, and how it is going: asked, in touch, hired, closed. Only the member who made a request sees it. Stewards do not.

Asking sends nothing. A plan, a boundary or a land packet reaches a helper only when the landowner sends it.

## Commands

| Command | Who | What it does |
|---|---|---|
| `suggest_helper` | any active member | adds a listing awaiting review |
| `review_helper` | a steward who did not suggest it | approves or rejects |
| `remove_helper` | a steward | removes a listing |
| `ask_helper` | any member; for a parcel, only the member who recorded it | records a request |
| `update_help_request`, `remove_help_request` | the member who asked | changes its status or deletes it |

## Invariants (`lib/local-helpers.mjs`)

| ID | Rule |
|---|---|
| LH1 | A helper is a business or public office with public contact details and the public page the listing came from. Nothing is listed without that page. |
| LH2 | Any active member may suggest a helper; members see it only after another steward reviews it. |
| LH3 | A listing is not an endorsement: no ratings, no ranking, and the notice says the landowner hires the helper directly. |
| LH4 | Asking about a parcel is the landowner's act: only the member who recorded the parcel may ask about it, and only that member sees the request. |
| LH5 | Asking sends nothing; a request holds no plan or boundary. |
| LH6 | A plan names its state, county and town and says its rules were not checked. It never says a plan is lawful, and it points the landowner to the co-op's helpers. |

Helpers are not shown on a co-op's public page. When a member's data is erased, their help requests and unreviewed suggestions go; a reviewed listing stays without their name on it.

## What remains

- The screens: a "Make it last" page with the directory, the notice, and "I asked" tracking.
- Inviting a helper to join the co-op, using the existing invitation flow, and showing which helpers are members.
- Sending a land packet (boundary, plan, records) to a helper the landowner chose.
- A starting list of helpers for the first co-ops; each co-op's members add their own.

## The screen

Inside a co-op, the **Make it last** tab shows the crew: five seats around the land, one next step, and a helper added one question at a time (`components/local-helpers-panel.tsx`).
What it shows is worked out in `lib/local-helpers-view.mjs`:

| | Rule |
|---|---|
| MS1 | The screen always carries the notice that the member hires a helper directly. Helpers are ordered by kind, then name, and by nothing else. |
| MS2 | Members see reviewed helpers. A suggestion waiting for review is shown apart, and a steward is offered the review only for one another member suggested. |
| MS3 | "I asked them" offers only the land the viewer recorded. |
| MS4 | A contact link is built only from the listing's public details and carries nothing else: no plan, no parcel, no member. |
| MS5 | An empty directory names the kinds of helper a co-op usually needs first. It names kinds, never a business. |
| MS6 | The crew is five seats, one per kind a co-op usually needs. Only a reviewed helper fills a seat; a waiting suggestion fills nothing. Progress counts real records. |
| MS7 | The next step names a kind of helper, never a business. A seat with several helpers shows how many, not one of them. |

A listing that is waiting for review tells the viewer whether they suggested it. A reviewed
listing carries no author.

## Business profiles

A helper may also list itself for the places it serves, for a flat monthly fee. This is **off** in
this release: no price is set, nothing is charged, nothing is stored and no screen shows it. The
rules are in `lib/helper-profile.mjs`.

| | Rule |
|---|---|
| HS1 | A profile carries the public facts every listing needs (LH1) and the places it serves. |
| HS2 | Paying buys no position and no endorsement. Offers are ordered by name alone, each says it was listed by the business, and a profile has no rating, rank or badge. |
| HS3 | A profile reaches a co-op's members only through the co-op's own review. It is offered to stewards for their place; from there it is an ordinary suggestion that a second steward reviews (LH2). |
| HS4 | Only a profile whose fee is paid up is offered. A listing a co-op has already reviewed is the co-op's record and stays when a profile lapses. |
| HS5 | A business learns nothing about members. A profile and an offer hold no member, parcel, request or co-op. |
| HS6 | The fee is one flat amount for every kind of helper. It is never a share of a job, and a profile has no field for a job's value. |

Not built yet: storing profiles, a sign-up for businesses, collecting the fee, and the steward's
screen. The fee turns on only when the operator sets `VERGE_HELPER_LISTING_MONTHLY_CENTS` and
`VERGE_HELPER_LISTING_CURRENCY`.
