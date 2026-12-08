# Capacity: what the hosted site can carry, and what to do in a surge

Measured 7 December 2026 on the hosted server (2 processors, 4 GB). Figures are from a throwaway copy of the app held to one processor, with no network and empty data, so they describe that hardware and nothing larger.

## What a visitor costs

| Request | Cost | One processor serves |
|---|---|---|
| Home page, rendered | about 45 ms | about 22 a second |
| Find a co-op, woodland page, rendered | about 16 ms | about 60 a second |
| Any of those from the public-page cache | a memory copy | hundreds a second (the measurement stopped at the per-visitor rate limit, not at the server) |
| Scripts, styles, images | served with a one-year immutable cache and compressed | the browser keeps them |
| A scored field plan | about 10 minutes of one processor, 624 MB at peak | one at a time |

The app renders pages on one processor. Before the cache, a shared link that brought more than about 20 new visitors a second would have queued them.

## The public-page cache

`self-hosted/public-page-cache.mjs` (tests PC1 to PC6). A signed-out visitor's request for a public page is answered from memory for up to 30 seconds. Signed-in members never touch it. Visitors arriving together for a page that is not cached wait for one render, not one each. Browsers are told exactly what they were told before. `VERGE_PAGE_CACHE=0` turns it off.

## Limits that hold under a surge, by design

| Limit | Value | Effect in a surge |
|---|---|---|
| Requests per visitor address | 1,200 a minute | one address cannot flood the site |
| Sign-in and sign-up, per address | 60 in 15 minutes | slows guessing |
| Sign-in and sign-up, whole site | 200 a minute | **new accounts are capped at about 12,000 an hour**; beyond that visitors are asked to try again |
| Commands per member | 40 a minute, 400 an hour | one member cannot flood a co-op |
| Anonymous agent calls | 600 a minute, whole site | agents wait |
| Scored plans waiting | 16 | **the seventeenth request is told the queue is full**; the sixteenth waits about two and a half hours |

## What a signed-in member costs

Measured 7 December 2026 with `scripts/signed-in-load.mjs` (SL1 to SL3) on the hosted server, against a throwaway copy of the live build (`2fa6aa9`) with no network, empty data and one processor that the measuring script also shared. The co-op was synthetic: one member, 12 drawn lots, an 18 KB record. A larger co-op costs more per request and was not measured.

| Request | Median | 95th percentile | One processor serves |
|---|---|---|---|
| The member's screen, rendered | 29 ms | 56 ms | about 35 a second |
| The co-op record | 18 ms | 31 ms | about 55 a second |
| A background refresh of an unchanged co-op | 15 ms | 24 ms | about 65 a second |
| A change saved (a lot recorded) | 35 ms | 56 ms | about 28 a second |
| The co-op record, 20 requests at a time | 280 ms | 462 ms | 64 a second measured |

Read plainly: one processor answers about 60 signed-in requests a second, and at 20 at once each waits about a third of a second. The unchanged refresh saves bytes but little time, because the record is still read and checked for membership first.

Sketches for woods, the percentage slider's preview of a woods corridor, the recruiting map and the re-route are worked out in the member's browser and cost the server nothing.

## What breaks first, in order

1. **Scored field plans.** One at a time, ten minutes each. This is the first thing a crowd would feel. The fix is processors: a larger server, or the two planning services on their own host (`planning-services.sh` runs anywhere the app can reach). While a plan waits, the member's screen says it is waiting its turn and, when the planning service reports it, how many plans are ahead and about how long until its turn, a full line is refused in plain words with when to try again, and a status answer that fails is asked again up to five times before the screen gives up (`lib/plan-wait.mjs`, PW1-PW5). One member cannot fill the line: a member may have one scored plan at a time, three in any 24 hours, three layouts a plan, and twenty land readings an hour (`lib/plan-allowance.mjs`, PA1-PA6). The record is held by the app process and starts empty when it restarts.
2. **Sign-ups past about 200 a minute.** A deliberate cap from the soft launch. Raising it is a one-line change once the server has the processors to hash that many passwords.
3. **Signed-in pages.** Every member's screen is rendered and their co-op read from one database file on one disk. About 60 requests a second on one processor with a small co-op (table above); not measured with large co-ops or many co-ops written at once. A co-op's whole record is one stored document, so a very active co-op writes more slowly as it grows; `lib/workspace-capacity.mjs` pauses growth before that hurts.
4. **One server.** No second copy. If it stops, the site stops until it restarts. Backups run and are restore-checked at every release.

## In a surge

1. Watch `/healthz` and the server's processor load.
2. If pages slow down: the server can be resized to more processors with a restart of a minute or two. That needs the hosting account.
3. If plans queue: move the planning services to their own host.
4. Put a content network in front of the site for the public pages if the traffic is mostly readers.

Not done: a load test with large co-ops or with many members writing at once; a second server.
