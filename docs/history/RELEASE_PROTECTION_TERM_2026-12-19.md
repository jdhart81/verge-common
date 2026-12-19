# Release: how long a protection lasts — 19 December 2026

**Deployed 19 December 2026 at 18:36:59 UTC**, on the owner's instruction ("merge and deploy as needed keep building per spec", then "ok continue the build as needed"). The deployed commit is `ea79da87dd2a5258d3fbed63160c7bc8eb34e2cb`, the merge of [PR #245](https://github.com/jdhart81/verge-common/pull/245) on `main`. Built, merged and deployed by Claude in the owner's DFM project session.

## Why

The last step of the old-growth care ladder read "Protected for good" for any recorded protection. An enrollment or a contract usually runs for a term, and the record had nowhere to say so.

## What changed

OG7 in `lib/woodland-care.mjs`, tested in `tests/woodland-care.test.mjs`:

- A protection can record how long it lasts: for good, or a whole number of years (1 to 1,000) from a start year, as the owner states it.
- The ladder step is "Protected" and reads "For good.", "Until 2056." or "How long it lasts is not recorded." A protection whose term has ended reads as ended, no longer counts, and the step opens again.
- A record with no term stores and counts exactly as before. Saving a protection again without restating its term drops the term.

`parcel.protection.term` is a new optional field in workspace JSON: `{permanent: true}` or `{years, startYear}`. No SQL migration, no environment change. The version stays 0.11.0. An older writer reads these records and ignores the term; if it saves the protection again the term is dropped, so a rollback loses nothing but that.

Not done: the word "committed" still means reviewed consent here, and an instrument with a term on dendriticforest.com. `docs/SYSTEM_ALIGNMENT.md` says so.

## What was checked

- CI on PR #245 passed. 928 tests passed locally; typecheck and lint pass.
- `tests/browser-woodland-spine.mjs` on a local self-hosted build of this commit: 13 checks pass, including a member recording a 30-year protection on their own woodlot and the ladder reading its end year; no browser errors, no third-party requests.
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/` and `/network/` answered 200.
- **Not checked:** a signed-in page on the production service.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `ea79da87dd2a5258d3fbed63160c7bc8eb34e2cb` on `main` |
| Previous production | `2548822d3cb23ddf6227c8f1826458edd412d81c` on `main` |
| Source archive      | codeload tarball, SHA-256 `7891b954b3efd82c4796abe50ddfc40d62519185af65ab6f57ffb7b68e55eea3` (5,850,304 bytes), computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261219-term-ea79da8`, `sha256:30d9202062f4fb69e171367ac9378dc1447a7ab670abbbb8ed9e63f5512581d3`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `ea79da87dd2a5258d3fbed63160c7bc8eb34e2cb` |
| Stage               | Isolated stage passed before the switch |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed (strict config check passed). `VERGE_WOODLAND_DFM` carried over unchanged (1) |
| Switch window       | Old container stopped and new one started at 18:36:59 UTC; healthy at the new commit |
| Rollback container  | `vergecommon-pre-term-20261219T183104Z` (the `2548822` image), stopped, restart policy `no` |
| Data backups        | `/backups/2026-12-19T18-31-05-223Z-7cKnRK` at prep, `/backups/2026-12-19T18-36-58-865Z-RyoPHY` just before the switch and `/backups/2026-12-19T18-38-43-922Z-BntkE7` after it; all three restore checks passed (database integrity ok, production unchanged) |
| Server receipt      | `/opt/vergecommon/deployments/term-20261219T183104Z/` (root only) |
| Release script      | `/root/v0167-term.sh`, a copy of `/root/v0166-labels.sh` with the expected production commit set to `2548822` and the run name changed to `term` |
| Schema              | No migration; one optional field in workspace JSON |
| Server disk         | 76% used before and after. Seven stopped rollback copies and their images are on the server; none was removed |

## Rollback

On the server: `bash /root/v0167-term.sh rollback 20261219T183104Z`.

## Production baseline

Not yet updated. `.github/production-baseline.json` still names `e3ed648`.
