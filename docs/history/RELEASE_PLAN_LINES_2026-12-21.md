# Release: stream lines of every order for the landscape plan — 21 December 2026

**Deployed 21 December 2026 at 01:48:56 UTC.** The deployed commit is `02269cb2d418d37af3a3b91cfc3403fecf207163` on `main`, which carries [PR #267](https://github.com/jdhart81/verge-common/pull/267) and [PR #268](https://github.com/jdhart81/verge-common/pull/268). Built, merged and deployed by Claude in the owner's DFM project session, on his standing instruction ("merge and deploy as needed keep building per spec").

## Why

The owner's complaint about the first real map was that it showed limited branching and nothing like 20 to 30 percent. A project's reviewed layers hold only the larger streams, so that the corridor checks can finish: 61 lines on the Mad River at Moretown, where the plan was 11.1% of the landscape. The small branches are where the rest is.

## What changed

- **A steward can store the Survey's stream lines of every order for the landscape plan alone** (`lib/plan-lines.mjs`, invariants PL1 to PL6; commands `save_plan_lines` and `remove_plan_lines`; card "Stream lines for the plan"). One press fetches them around the project's lines; a second stores them. Order and coordinates only; 600 lines, 400 points a line, 200 KB.
- **Widths are never guessed.** The plan uses the reviewed widths. For a stream order they do not reach down to, the steward states a width and its source when storing, or the lines are refused.
- **With plan lines stored the landscape plan is drawn on them,** on any reviewed stream line the Survey did not supply, and on the reviewed links, and the card says so. An owner may leave a plan line off their own woodlot.
- **Nothing else reads them.** Every corridor check, treatment plan and other analysis runs on the reviewed layers exactly as before.
- **Engine 0.4.6** ([hdfm-framework #102](https://github.com/jdhart81/hdfm-framework/pull/102) and [#103](https://github.com/jdhart81/hdfm-framework/pull/103)), vendored as `vendor/viridisconservation-dfm-core-0.4.6.tgz` (SHA-256 `e80b175a7bcd08c3cd387da90f7267bb56c16853d39f7a831337cf29eff902f2`, pinned by test WS1): identical answers, the landscape plan several times faster. Public parcel outlines are asked for areas only, so their rows no longer show a count of branches.
- Stale owners' changes are found by asking only the changed woodlot and branch.

One new stored field, `planLines`, counted against the corridor budget. No SQL migration, no environment change. The version stays 0.11.0. An older release would leave stored plan lines in place and unread.

## What was measured, and what the measuring caught

On the production server, in a throwaway container from the release image while the live service was running, one run each, on the real ground at Moretown: the Survey's 246 stream lines of every order (47.8 KB stored) with 1,313 real public parcel outlines and two placed woodlots. The Survey and parcel answers were fetched for the measurement and deleted after.

| Case | PR #267's image (engine 0.4.5) | This release (engine 0.4.6) |
| --- | --- | --- |
| The plan, no owner's change | 11.5 s | **11.2 s** |
| The plan with one change that applies and one stale | 27.9 s, over the 25 s deadline | **12.6 s** |

PR #267's image was never staged or switched. The second row is why: the engine was changed (0.4.6) and this release built from the result. Before either, the same case took 15.9 s on a development machine, which is about 55 s on this server.

On that ground the plan is **18.6% of the rectangle around the lines** (2,199 of 11,841 ha), against 11.1% on the 61 reviewed lines. It crosses 698 public parcels whose owners have not joined, which carry 1,874 ha of it. It is still below the 20 to 30 percent: ridge lines and saddle links are not drafted yet.

## What was checked

- CI on PR #267 and PR #268 passed. 979 tests passed locally; typecheck and lint pass.
- On a local self-hosted build of this commit: `tests/browser-context-parcels.mjs`, 9 checks pass, two new (stream lines fetched on one press, stored on a second with the Survey's other fields dropped, the landscape plan drawn on them and saying so, the reviewed layers untouched; a steward removes them). `tests/browser-woodland-spine.mjs`: 20 pass.
- Engine: identical summary, parcel rows and corridor pieces between 0.4.4, 0.4.5 and 0.4.6 on the real lines and outlines above, with no change and with one, two and six changes.
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` answered 200.
- **Not checked:** a signed-in page on the production service; the fetch from a browser against the live Survey for this card (the same request is the one "Fetch streams" already makes); a steward stating widths in a browser (unit-tested).

## Known and left

- The share is measured inside the rectangle around the lines, which grows when small branches reach beyond the reviewed ones. A project still cannot record its landscape's outline.
- Fetching every stream takes the Survey about a minute for this valley.
- The server's disk is at 84% with nine stopped rollback copies of this service. The owner has been asked twice about removing the oldest.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `02269cb2d418d37af3a3b91cfc3403fecf207163` on `main` |
| Previous production | `d1683fe72317c7aa3311e577cc3164883bfa1c79` on `main` |
| Source archive      | codeload tarball, SHA-256 `4f6d4d7a0e242d10f5d20d615aafa2d0580f35ad297cebde8e1342d8a1a3da0f`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261221-plan2-02269cb`, `sha256:e3b74166af4d8d32c1b21158fd96bd311e092c7bfebf5e819c9fbefbae408792`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `02269cb2d418d37af3a3b91cfc3403fecf207163` |
| Stage               | Isolated stage passed before the switch |
| Switch              | New container started at 01:48:56 UTC; healthy at the new commit |
| Backups             | Before: `/backups/2026-12-21T01-40-32-908Z-pcxWiR`. After: `/backups/2026-12-21T01-50-16-733Z-lZNEyb`, restore check passed |
| Rollback            | Stopped copy `vergecommon-pre-plan2-20261221T014031Z` kept on the server; `/root/v0178-plan2.sh rollback 20261221T014031Z` |
| Removed             | The unused image built from PR #267 alone (`vergecommon:20261221-plan-7909221`), which was never run |
| Not touched         | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |
