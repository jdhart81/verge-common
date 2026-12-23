# Release: an owner's change that cuts nothing off; proposed links into the draft — 23 December 2026

**Deployed 23 December 2026 at 02:02:56 UTC.** The deployed commit is `8e6fb81327726da01bf208f54453759f8d9e7baa` on `main`, which carries [PR #278](https://github.com/jdhart81/verge-common/pull/278). Built, merged and deployed by Claude in the owner's DFM project session, under his standing instruction of 19 December 2026 ("merge and deploy as needed keep building per spec").

## The fault this release fixes

From the release of 21 December 2026 at 01:48 UTC (engine 0.4.6) until this one, the landscape plan failed whenever an owner left off a branch that had nothing hanging upstream of it, such as a headwater stream. The member saw "The landscape plan could not be worked out: Cannot read properties of null (reading 'bbox')" in place of the cost of their change. The change itself was recorded correctly, and "Put it back" still worked. A change that did cut branches off upstream was not affected.

- **Cause:** engine 0.4.6 worked out the cut-off ground locally, and measured an empty shape when nothing was cut off.
- **Why it was missed:** the engine's tests and this repository's tests each used a change that cuts something off. The browser check leaves off the first branch listed on a member's woodlot, which is not a fixed branch, so it met the case only on some runs and passed on the runs before the releases of 21 and 22 December.
- **Who was affected:** not known. When the feature was released on 20 December no co-op on production had recorded an owner's change; whether a member recorded one in the two days the fault was live was not looked up, because that means reading co-ops' records. A member who did would have seen the message above, and their change stands.
- **Fix:** hdfm-framework #112 (dfm-core 0.4.15), vendored here and pinned by hash. A new test here leaves off every branch on every fixture woodlot in turn and requires the plan each time; the engine has a hand-checked test of a headwater change.

## What else changed

- **Proposed links into the layers draft** (`lib/offered-links.mjs`, rules OF1 to OF4): after a steward runs the joins or tie-in reading, the links it returned are listed in "Draw corridor layers". "Add to the draft" puts one in the draft as a link of kind "planned". Nothing is saved or committed by adding; the steward walks it, redraws it, saves, and another steward reviews, as for any link. Members are offered no links.

## What was checked

- 993 unit tests (5 new), lint and typecheck; CI green on PR #278.
- Browser, locally: woodland-spine 20 steps twice in a row on this code (it failed three runs of four before the fix); context-parcels 14 steps (one new: a join offered, added to the draft, not offered twice, nothing saved).
- After the switch: `/healthz` reported the commit three times; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` returned 200; the running container reports engine 0.4.15.

## Known and left

- Not checked on any signed-in page on production.
- A link added to a draft still has to be saved with a connector width and its source, as for any link.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `8e6fb81327726da01bf208f54453759f8d9e7baa` on `main` |
| Previous production | `f03106ef4f15895e32f4beb55e497d2d95e2b47c` on `main` |
| Source archive      | codeload tarball, SHA-256 `57fa02dba64a5ce37a97240fb7c1f9bb87f860546fc10aa6d4af761fd23cb70f`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261223-fix-8e6fb81`, `sha256:5e0082e352ead0eea6832f77eccc3b3c66546c39ec00a6d1b02907fc14c6ccc9`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `8e6fb81327726da01bf208f54453759f8d9e7baa` |
| Stage               | Isolated stage passed before the switch |
| Switch              | New container started at 02:02:56 UTC; healthy at the new commit |
| Backups             | After: `/backups/2026-12-23T02-07-31-027Z-yu3iXB`, restore check passed. The switch takes its own backup first |
| Rollback            | Stopped copy `vergecommon-pre-fix-20261223T015851Z` kept on the server; `/root/v0182-fix.sh rollback 20261223T015851Z` |
| Removed             | The stopped rollback copy `vergecommon-pre-map-20261222T232203Z`, on the owner's "clean up when needed" |
| Not touched         | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |
